import * as T from 'three'
import { V, type Vec } from './art'
import type { AIState, SquadOrder, ThreatTier } from './ai'
import type { ArchetypeId } from './archetypes'
import type { GrenadeKind } from './grenades'
import type { SectorId } from './sector'
import type { SoldierRole, SoldierTeam } from './soldier'
import type { WeaponId } from './weapons'

export type RocketRejectReason =
  | 'range'
  | 'shoulder_clip'
  | 'close_wall'
  | 'blocked_short'
  | 'tube_margin'
  | 'ally_corridor'
  | 'ally_blast'
  | 'barrel_ally'

export type GrenadeRejectReason =
  | 'target_ally'
  | 'wall_bounce'
  | 'ally_flight'
  | 'off_target'
  | 'self_close'
  | 'ally_blast'
  | 'ally_shrapnel'
  | 'barrel_ally'

export type CombatEventKind =
  | 'rocket_fire'
  | 'rocket_hold'
  | 'rocket_abort'
  | 'grenade_fire'
  | 'grenade_hold'
  | 'grenade_abort'
  | 'enemy_ff_block'
  | 'player_throw'
  | 'kill'

export type Vec3Tuple = [number, number, number]

export type CombatEvent = {
  time: number
  kind: CombatEventKind
  detail: string
  from?: Vec3Tuple
  to?: Vec3Tuple
}

export type TacticalLane = {
  kind: 'rocket' | 'grenade'
  safe: boolean
  reason: string
  from: Vec
  to: Vec
  expiresAt: number
}

export type PlayerThrowRecord = {
  time: number
  kind: GrenadeKind
  origin: Vec3Tuple
  predicted: Vec3Tuple
  actual: Vec3Tuple
  range: number
  error: number
  path: Vec3Tuple[]
}

const MAX_EVENTS = 128
const MAX_LANES = 24
const MAX_THROW_TRACES = 5
const MAX_TRACE_POINTS = 48

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function toTuple(v: Vec): Vec3Tuple {
  return [round2(v.x), round2(v.y), round2(v.z)]
}

/**
 * Lightweight bounded combat & ballistics telemetry collector.
 * Always cheap to update (counters + tiny bounded ring buffers); exposes structured summaries
 * for the [F3] Debug HUD, `?dev=1` bridge (`window.__OSO__.getTelemetry()`), and soak tests.
 */
export class CombatTelemetry {
  rocketsFired = 0
  rocketsHeld = 0
  rocketsAborted = 0
  grenadesFired = 0
  grenadesHeld = 0
  grenadesAborted = 0
  enemyFfBlocks = 0
  playerThrowsCompleted = 0
  killsByWeapon: Record<string, number> = {}
  rocketHoldReasons: Record<string, number> = {}
  grenadeHoldReasons: Record<string, number> = {}
  events: CombatEvent[] = []
  lanes: TacticalLane[] = []
  playerThrows: PlayerThrowRecord[] = []

  reset() {
    this.rocketsFired = 0
    this.rocketsHeld = 0
    this.rocketsAborted = 0
    this.grenadesFired = 0
    this.grenadesHeld = 0
    this.grenadesAborted = 0
    this.enemyFfBlocks = 0
    this.playerThrowsCompleted = 0
    this.killsByWeapon = {}
    this.rocketHoldReasons = {}
    this.grenadeHoldReasons = {}
    this.events.length = 0
    this.lanes.length = 0
    this.playerThrows.length = 0
  }

  private pushEvent(ev: CombatEvent) {
    if (this.events.length >= MAX_EVENTS) this.events.shift()
    this.events.push(ev)
  }

  private pushLane(
    kind: 'rocket' | 'grenade',
    safe: boolean,
    reason: string,
    from: Vec,
    to: Vec,
    worldTime: number,
  ) {
    if (this.lanes.length >= MAX_LANES) this.lanes.shift()
    this.lanes.push({
      kind,
      safe,
      reason,
      from: from.clone(),
      to: to.clone(),
      expiresAt: worldTime + (safe ? 2.8 : 2.2),
    })
  }

  recordRocketFire(worldTime: number, role: SoldierRole, from: Vec, to: Vec) {
    this.rocketsFired++
    this.pushLane('rocket', true, 'clear', from, to, worldTime)
    this.pushEvent({
      time: round2(worldTime),
      kind: 'rocket_fire',
      detail: `${role} rocket clear (${round2(from.distanceTo(to))}m)`,
      from: toTuple(from),
      to: toTuple(to),
    })
  }

  recordRocketHold(
    worldTime: number,
    role: SoldierRole,
    reason: RocketRejectReason,
    aborted: boolean,
    from: Vec,
    to: Vec,
  ) {
    if (aborted) this.rocketsAborted++
    else this.rocketsHeld++
    this.rocketHoldReasons[reason] = (this.rocketHoldReasons[reason] ?? 0) + 1
    this.pushLane('rocket', false, reason, from, to, worldTime)
    this.pushEvent({
      time: round2(worldTime),
      kind: aborted ? 'rocket_abort' : 'rocket_hold',
      detail: `${role} rocket ${aborted ? 'aborted' : 'held'}: ${reason}`,
      from: toTuple(from),
      to: toTuple(to),
    })
  }

  recordGrenadeFire(worldTime: number, role: SoldierRole, from: Vec, landing: Vec) {
    this.grenadesFired++
    this.pushLane('grenade', true, 'clear', from, landing, worldTime)
    this.pushEvent({
      time: round2(worldTime),
      kind: 'grenade_fire',
      detail: `${role} frag clear (${round2(from.distanceTo(landing))}m)`,
      from: toTuple(from),
      to: toTuple(landing),
    })
  }

  recordGrenadeHold(
    worldTime: number,
    role: SoldierRole,
    reason: GrenadeRejectReason,
    aborted: boolean,
    from: Vec,
    to: Vec,
  ) {
    if (aborted) this.grenadesAborted++
    else this.grenadesHeld++
    this.grenadeHoldReasons[reason] = (this.grenadeHoldReasons[reason] ?? 0) + 1
    this.pushLane('grenade', false, reason, from, to, worldTime)
    this.pushEvent({
      time: round2(worldTime),
      kind: aborted ? 'grenade_abort' : 'grenade_hold',
      detail: `${role} frag ${aborted ? 'aborted' : 'held'}: ${reason}`,
      from: toTuple(from),
      to: toTuple(to),
    })
  }

  recordEnemyFfBlock(worldTime: number, kind: 'rocket' | 'frag', pos: Vec) {
    this.enemyFfBlocks++
    this.pushEvent({
      time: round2(worldTime),
      kind: 'enemy_ff_block',
      detail: `friendly ${kind} edge brace`,
      to: toTuple(pos),
    })
  }

  recordPlayerThrow(
    worldTime: number,
    kind: GrenadeKind,
    origin: Vec,
    predicted: Vec,
    actual: Vec,
    path: readonly Vec[],
  ) {
    const range = Math.hypot(actual.x - origin.x, actual.z - origin.z)
    const error = actual.distanceTo(predicted)
    this.playerThrowsCompleted++
    const sampled: Vec3Tuple[] = []
    if (path.length > 0) {
      const count = Math.min(MAX_TRACE_POINTS, path.length)
      for (let i = 0; i < count; i++) {
        const idx = count > 1 ? Math.round((i * (path.length - 1)) / (count - 1)) : 0
        sampled.push(toTuple(path[idx]))
      }
    }
    const rec: PlayerThrowRecord = {
      time: round2(worldTime),
      kind,
      origin: toTuple(origin),
      predicted: toTuple(predicted),
      actual: toTuple(actual),
      range: round2(range),
      error: round2(error),
      path: sampled,
    }
    if (this.playerThrows.length >= MAX_THROW_TRACES) this.playerThrows.shift()
    this.playerThrows.push(rec)
    this.pushEvent({
      time: round2(worldTime),
      kind: 'player_throw',
      detail: `${kind.toUpperCase()} ${rec.range.toFixed(1)}m (err ${rec.error.toFixed(2)}m)`,
      from: rec.origin,
      to: rec.actual,
    })
  }

  recordKill(worldTime: number, weapon: string, zone: string, pos: Vec) {
    this.killsByWeapon[weapon] = (this.killsByWeapon[weapon] ?? 0) + 1
    this.pushEvent({
      time: round2(worldTime),
      kind: 'kill',
      detail: `${weapon} · ${zone}`,
      to: toTuple(pos),
    })
  }

  pruneLanes(worldTime: number) {
    let write = 0
    for (let i = 0; i < this.lanes.length; i++) {
      if (this.lanes[i].expiresAt > worldTime) {
        this.lanes[write++] = this.lanes[i]
      }
    }
    this.lanes.length = write
  }

  lastPlayerThrow(): PlayerThrowRecord | null {
    return this.playerThrows.length ? this.playerThrows[this.playerThrows.length - 1] : null
  }
}

export type DebugBotSnapshot = {
  pos: Vec
  alive: boolean
  extracted: boolean
  state: AIState
  order: SquadOrder
  coverId: number
  coverPos: Vec
  rocketWindup: number
  grenadeWindup: number
  isHvt: boolean
}

export type DebugGrenadeSnapshot = {
  pos: Vec
  predictedLanding?: Vec
  blastRadius: number
  fromPlayer: boolean
}

const MAX_BOT_MARKERS = 24
const MAX_GRENADE_MARKERS = 8

function stateColorHex(b: DebugBotSnapshot): number {
  if (b.isHvt) return 0xffd244
  if (b.rocketWindup > 0 || b.grenadeWindup > 0) return 0xff3b28
  switch (b.state) {
    case 'evade':
      return 0xff52d4
    case 'inCover':
    case 'seekCover':
    case 'peek':
      return 0x46e6ff
    case 'flank':
    case 'bound':
    case 'advance':
      return 0xffa828
    case 'reload':
      return 0x6288ff
    case 'telegraph':
      return 0xff2848
    case 'escort':
    case 'vipBunker':
    case 'vipBreakout':
    case 'vipHoldout':
      return 0xffe066
    default:
      return 0x6cf274
  }
}

type ThrowTraceVisual = {
  line: T.Line
  positions: Float32Array
  predRing: T.Mesh
  actualDot: T.Mesh
  errLine: T.Line
  errPositions: Float32Array
}

/**
 * Toggleable 3D Tactical & Ballistics Debug Overlay ([F3] or Esc Dev checkbox).
 * Attaches one single empty Group to `scene` at construction and lazily allocates pooled visual
 * primitives on first activation so normal gameplay has zero GPU/scene overhead and zero leaks.
 */
export class DebugOverlay {
  readonly root = new T.Group()
  private enabled = false
  private initialized = false

  private botRings: T.Mesh[] = []
  private botRingMats: T.MeshBasicMaterial[] = []
  private coverLines: T.Line[] = []
  private coverLinePositions: Float32Array[] = []

  private laneLines: T.Line[] = []
  private laneMats: T.LineBasicMaterial[] = []
  private lanePositions: Float32Array[] = []

  private grenadeRings: T.Mesh[] = []
  private grenadeRingMats: T.MeshBasicMaterial[] = []

  private throwTraces: ThrowTraceVisual[] = []

  constructor(scene: T.Scene) {
    this.root.name = 'debugOverlay'
    this.root.visible = false
    scene.add(this.root)
  }

  isEnabled(): boolean {
    return this.enabled
  }

  setEnabled(on: boolean) {
    this.enabled = on
    if (on && !this.initialized) {
      this.buildPools()
    }
    this.root.visible = on
  }

  reset() {
    if (!this.initialized) return
    for (const m of this.botRings) m.visible = false
    for (const l of this.coverLines) l.visible = false
    for (const l of this.laneLines) l.visible = false
    for (const m of this.grenadeRings) m.visible = false
    for (const tr of this.throwTraces) {
      tr.line.visible = false
      tr.predRing.visible = false
      tr.actualDot.visible = false
      tr.errLine.visible = false
    }
  }

  private buildPools() {
    this.initialized = true
    const ringGeo = new T.RingGeometry(0.55, 0.72, 24)
    ringGeo.rotateX(-Math.PI / 2)
    const hazardRingGeo = new T.RingGeometry(0.92, 1.0, 32)
    hazardRingGeo.rotateX(-Math.PI / 2)
    const predRingGeo = new T.RingGeometry(0.22, 0.36, 20)
    predRingGeo.rotateX(-Math.PI / 2)
    const dotGeo = new T.SphereGeometry(0.14, 10, 8)

    for (let i = 0; i < MAX_BOT_MARKERS; i++) {
      const mat = new T.MeshBasicMaterial({
        color: 0x6cf274,
        transparent: true,
        opacity: 0.75,
        side: T.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      })
      const ring = new T.Mesh(ringGeo, mat)
      ring.visible = false
      ring.frustumCulled = false
      this.root.add(ring)
      this.botRings.push(ring)
      this.botRingMats.push(mat)

      const covPos = new Float32Array(6)
      const covGeo = new T.BufferGeometry()
      covGeo.setAttribute('position', new T.BufferAttribute(covPos, 3))
      const covLine = new T.Line(
        covGeo,
        new T.LineBasicMaterial({
          color: 0x46e6ff,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      covLine.visible = false
      covLine.frustumCulled = false
      this.root.add(covLine)
      this.coverLines.push(covLine)
      this.coverLinePositions.push(covPos)
    }

    for (let i = 0; i < MAX_LANES; i++) {
      const pos = new Float32Array(6)
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.BufferAttribute(pos, 3))
      const mat = new T.LineBasicMaterial({
        color: 0x38ff7a,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      })
      const line = new T.Line(geo, mat)
      line.visible = false
      line.frustumCulled = false
      this.root.add(line)
      this.laneLines.push(line)
      this.laneMats.push(mat)
      this.lanePositions.push(pos)
    }

    for (let i = 0; i < MAX_GRENADE_MARKERS; i++) {
      const mat = new T.MeshBasicMaterial({
        color: 0xff8a24,
        transparent: true,
        opacity: 0.52,
        side: T.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      })
      const ring = new T.Mesh(hazardRingGeo, mat)
      ring.visible = false
      ring.frustumCulled = false
      this.root.add(ring)
      this.grenadeRings.push(ring)
      this.grenadeRingMats.push(mat)
    }

    for (let i = 0; i < MAX_THROW_TRACES; i++) {
      const positions = new Float32Array(MAX_TRACE_POINTS * 3)
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.BufferAttribute(positions, 3))
      geo.setDrawRange(0, 0)
      const line = new T.Line(
        geo,
        new T.LineBasicMaterial({
          color: 0x72f8ff,
          transparent: true,
          opacity: 0.68,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      line.visible = false
      line.frustumCulled = false

      const predRing = new T.Mesh(
        predRingGeo,
        new T.MeshBasicMaterial({
          color: 0x5cf4ff,
          transparent: true,
          opacity: 0.88,
          side: T.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      predRing.visible = false
      predRing.frustumCulled = false

      const actualDot = new T.Mesh(
        dotGeo,
        new T.MeshBasicMaterial({
          color: 0xa6ff4c,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      actualDot.visible = false
      actualDot.frustumCulled = false

      const errPositions = new Float32Array(6)
      const errGeo = new T.BufferGeometry()
      errGeo.setAttribute('position', new T.BufferAttribute(errPositions, 3))
      const errLine = new T.Line(
        errGeo,
        new T.LineBasicMaterial({
          color: 0xffe44c,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      errLine.visible = false
      errLine.frustumCulled = false

      this.root.add(line, predRing, actualDot, errLine)
      this.throwTraces.push({ line, positions, predRing, actualDot, errLine, errPositions })
    }
  }

  update(
    worldTime: number,
    bots: readonly DebugBotSnapshot[],
    grenades: readonly DebugGrenadeSnapshot[],
    telemetry: CombatTelemetry,
  ) {
    if (!this.enabled || !this.initialized) return
    telemetry.pruneLanes(worldTime)

    // 1. Bot AI state rings & cover tethers
    for (let i = 0; i < MAX_BOT_MARKERS; i++) {
      const ring = this.botRings[i]
      const line = this.coverLines[i]
      const b = bots[i]
      if (!b || !b.alive || b.extracted) {
        ring.visible = false
        line.visible = false
        continue
      }
      ring.visible = true
      ring.position.set(b.pos.x, b.pos.y - 0.93, b.pos.z)
      this.botRingMats[i].color.setHex(stateColorHex(b))

      if (b.coverId >= 0) {
        const arr = this.coverLinePositions[i]
        arr[0] = b.pos.x
        arr[1] = b.pos.y - 0.65
        arr[2] = b.pos.z
        arr[3] = b.coverPos.x
        arr[4] = b.coverPos.y - 0.65
        arr[5] = b.coverPos.z
        line.geometry.attributes.position.needsUpdate = true
        line.visible = true
      } else {
        line.visible = false
      }
    }

    // 2. Enemy rocket/grenade safety lane rays (green = clear launch, red = held/aborted!)
    for (let i = 0; i < MAX_LANES; i++) {
      const line = this.laneLines[i]
      const lane = telemetry.lanes[i]
      if (!lane) {
        line.visible = false
        continue
      }
      const arr = this.lanePositions[i]
      arr[0] = lane.from.x
      arr[1] = lane.from.y
      arr[2] = lane.from.z
      arr[3] = lane.to.x
      arr[4] = lane.to.y
      arr[5] = lane.to.z
      line.geometry.attributes.position.needsUpdate = true
      const mat = this.laneMats[i]
      mat.color.setHex(lane.safe ? (lane.kind === 'rocket' ? 0x38ff7a : 0xa6ff4c) : 0xff3028)
      const rem = Math.max(0, Math.min(1, (lane.expiresAt - worldTime) / 1.4))
      mat.opacity = 0.2 + 0.72 * rem
      line.visible = true
    }

    // 3. Active grenade predicted landing & blast rings
    for (let i = 0; i < MAX_GRENADE_MARKERS; i++) {
      const ring = this.grenadeRings[i]
      const gr = grenades[i]
      if (!gr) {
        ring.visible = false
        continue
      }
      const anchor = gr.predictedLanding ?? gr.pos
      ring.position.set(anchor.x, Math.max(-9.4, anchor.y + 0.08), anchor.z)
      ring.scale.setScalar(Math.max(1.2, gr.blastRadius))
      this.grenadeRingMats[i].color.setHex(gr.fromPlayer ? 0x5cf4ff : 0xff5a24)
      ring.visible = true
    }

    // 4. Persistent last-5 player throw accuracy traces (trajectory + predicted ring vs actual dot)
    for (let i = 0; i < MAX_THROW_TRACES; i++) {
      const vis = this.throwTraces[i]
      const rec = telemetry.playerThrows[i]
      if (!rec) {
        vis.line.visible = false
        vis.predRing.visible = false
        vis.actualDot.visible = false
        vis.errLine.visible = false
        continue
      }
      const ptCount = Math.min(MAX_TRACE_POINTS, rec.path.length)
      if (ptCount >= 2) {
        for (let p = 0; p < ptCount; p++) {
          vis.positions[p * 3] = rec.path[p][0]
          vis.positions[p * 3 + 1] = rec.path[p][1]
          vis.positions[p * 3 + 2] = rec.path[p][2]
        }
        vis.line.geometry.attributes.position.needsUpdate = true
        vis.line.geometry.setDrawRange(0, ptCount)
        vis.line.visible = true
      } else {
        vis.line.visible = false
      }
      vis.predRing.position.set(rec.predicted[0], Math.max(-9.4, rec.predicted[1] + 0.07), rec.predicted[2])
      vis.predRing.visible = true
      vis.actualDot.position.set(rec.actual[0], Math.max(-9.35, rec.actual[1] + 0.14), rec.actual[2])
      vis.actualDot.visible = true
      vis.errPositions[0] = rec.predicted[0]
      vis.errPositions[1] = Math.max(-9.35, rec.predicted[1] + 0.14)
      vis.errPositions[2] = rec.predicted[2]
      vis.errPositions[3] = rec.actual[0]
      vis.errPositions[4] = Math.max(-9.35, rec.actual[1] + 0.14)
      vis.errPositions[5] = rec.actual[2]
      vis.errLine.geometry.attributes.position.needsUpdate = true
      vis.errLine.visible = rec.error > 0.02
    }
  }
}

export type DevScenarioId =
  'rocket_corridor' | 'rocket_danger_close' | 'grenade_bounce' | 'grenade_range' | 'squad_skirmish'

export type DevBridgeSandbox = {
  mode: SectorId
  worldTime: number
  time: number
  yaw: number
  pitch: number
  eye: Vec
  velocity: Vec
  kills: number
  vitalKills: number
  dismemberments: number
  grenadesThrown: number
  grenadesIntercepted: number
  rocketsIntercepted: number
  rocketsDeflected: number
  rocketsHeldForSafety: number
  grenadesHeldForSafety: number
  grenadePreviewRange: number
  grenadePreviewLanding: Vec
  settings: {
    god: boolean
    hostile: boolean
    respawn: boolean
    debugOverlay: boolean
    threatTier: ThreatTier
    archetype: ArchetypeId
    aiLevel: string
  }
  player: {
    translation(): { x: number; y: number; z: number }
    setTranslation(v: Vec, wake: boolean): void
  }
  world: {
    propagateModifiedBodyPositionsToColliders(): void
    bodies: { len(): number }
    colliders: { len(): number }
  }
  scene: { children: readonly unknown[] }
  bots: readonly {
    role: SoldierRole
    team: SoldierTeam
    hp: number
    maxHp: number
    isReinforcement: boolean
    fire: number
    anatomy: { alive: boolean }
    body: {
      translation(): { x: number; y: number; z: number }
      setTranslation(v: Vec, wake: boolean): void
    }
    ai: {
      state: AIState
      squadOrder: SquadOrder
      callTag: string
      extracted: boolean
      isHvt: boolean
      rocketCooldown: number
      grenadeCooldown: number
      lkp: Vec
      lkpAge: number
    }
  }[]
  rockets: readonly unknown[]
  grenades: readonly unknown[]
  friendlyKills: number
  friendlyCasualties: number
  reinforcements: {
    friendlyDropsCalled: number
    enemyQrfDispatched: number
    activePodCount: number
    activeCoverPlinthCount: number
    getPodPhases(): readonly string[]
    activeGunshipCount: number
  }
  mission: {
    qrfIntercepts: number
    dynamicQrfWavesSent: number
    baseLost: boolean
    baseLostReason: string
  }
  telemetry: CombatTelemetry
  activeFriendlyCount(): number
  activeEnemyCount(): number
  callFriendlyReinforcements(target?: Vec): boolean
  callEnemyQrf(): boolean
  setSeed(seed: number | null): void
  getSeed(): number | null
  setDebugOverlay(enabled: boolean): void
  setMode(mode: SectorId): void
  setThreatTier(tier: ThreatTier): void
  setArchetype(id: ArchetypeId, syncTint?: boolean): void
  selectWeapon(id: WeaponId): void
  selectGrenade(kind: GrenadeKind): void
  toggleHostile(force?: boolean): void
  rebuildSquad(preset: 'mixed' | SoldierRole): void
  reset(): void
  tick(): void
  sync(alpha?: number): void
  look(): void
}

export type OsoDevBridge = {
  version: number
  g: DevBridgeSandbox
  setSeed: (seed: number | null) => number | null
  getSeed: () => number | null
  setOverlay: (enabled: boolean) => boolean
  getOverlay: () => boolean
  pauseSim: (paused: boolean) => boolean
  isSimPaused: () => boolean
  step: (ticks?: number) => number
  teleport: (x: number, y: number, z: number, yaw?: number, pitch?: number) => void
  lookAt: (x: number, y: number, z: number) => void
  setMode: (sector: SectorId) => void
  setThreatTier: (tier: ThreatTier) => void
  setArchetype: (id: ArchetypeId) => void
  setWeapon: (id: WeaponId) => void
  setGrenade: (kind: GrenadeKind) => void
  setGod: (enabled: boolean) => void
  setHostile: (enabled: boolean) => void
  callFriendlyReinforcements: (x?: number, z?: number) => boolean
  callEnemyQrf: () => boolean
  getTelemetry: () => Record<string, unknown>
  clearTelemetry: () => void
  spawnScenario: (scenario: DevScenarioId) => string
}

declare global {
  interface Window {
    __OSO__?: OsoDevBridge
  }
}

export function installDevBridge(
  g: DevBridgeSandbox,
  hooks: {
    getSimPaused: () => boolean
    setSimPaused: (paused: boolean) => void
    onStep: (ticks: number) => void
    onSyncHud: () => void
  },
): OsoDevBridge {
  const parkBotsExcept = (keep: number[]) => {
    const keepSet = new Set(keep)
    g.bots.forEach((b, idx) => {
      if (keepSet.has(idx)) return
      b.body.setTranslation(new V(-17 + idx * 2.1, 0.99, -18), true)
      b.fire = 99
      b.ai.rocketCooldown = 99
      b.ai.grenadeCooldown = 99
    })
    g.world.propagateModifiedBodyPositionsToColliders()
  }

  const bridge: OsoDevBridge = {
    version: 1,
    g,
    setSeed: (seed) => {
      g.setSeed(seed)
      hooks.onSyncHud()
      return g.getSeed()
    },
    getSeed: () => g.getSeed(),
    setOverlay: (enabled) => {
      g.setDebugOverlay(enabled)
      hooks.onSyncHud()
      return g.settings.debugOverlay
    },
    getOverlay: () => g.settings.debugOverlay,
    pauseSim: (paused) => {
      hooks.setSimPaused(paused)
      return hooks.getSimPaused()
    },
    isSimPaused: () => hooks.getSimPaused(),
    step: (ticks = 1) => {
      const n = Math.max(1, Math.min(3600, Math.floor(ticks)))
      hooks.onStep(n)
      hooks.onSyncHud()
      return n
    },
    teleport: (x, y, z, yaw, pitch) => {
      g.player.setTranslation(new V(x, y, z), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.velocity.setScalar(0)
      if (yaw !== undefined) g.yaw = yaw
      if (pitch !== undefined) g.pitch = pitch
      g.look()
      hooks.onSyncHud()
    },
    lookAt: (x, y, z) => {
      g.look()
      const dx = x - g.eye.x
      const dy = y - g.eye.y
      const dz = z - g.eye.z
      const len = Math.hypot(dx, dy, dz) || 1
      g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, dy / len)))
      g.yaw = Math.atan2(-dx / len, -dz / len)
      g.look()
    },
    setMode: (sector) => {
      g.setMode(sector)
      hooks.onSyncHud()
    },
    setThreatTier: (tier) => {
      g.setThreatTier(tier)
      hooks.onSyncHud()
    },
    setArchetype: (id) => {
      g.setArchetype(id, true)
      hooks.onSyncHud()
    },
    setWeapon: (id) => {
      g.selectWeapon(id)
      hooks.onSyncHud()
    },
    setGrenade: (kind) => {
      g.selectGrenade(kind)
      hooks.onSyncHud()
    },
    setGod: (enabled) => {
      g.settings.god = enabled
      hooks.onSyncHud()
    },
    setHostile: (enabled) => {
      g.toggleHostile(enabled)
      hooks.onSyncHud()
    },
    callFriendlyReinforcements: (x, z) => {
      const ok = g.callFriendlyReinforcements(x !== undefined && z !== undefined ? new V(x, 0, z) : undefined)
      hooks.onSyncHud()
      return ok
    },
    callEnemyQrf: () => {
      const ok = g.callEnemyQrf()
      hooks.onSyncHud()
      return ok
    },
    getTelemetry: () => {
      const p = g.player.translation()
      const stateCounts: Record<string, number> = {}
      const bots = g.bots.map((b, index) => {
        if (b.anatomy.alive && !b.ai.extracted) {
          stateCounts[b.ai.state] = (stateCounts[b.ai.state] ?? 0) + 1
        }
        const bp = b.body.translation()
        return {
          index,
          role: b.role,
          team: b.team,
          hp: b.hp,
          maxHp: b.maxHp,
          isReinforcement: b.isReinforcement,
          alive: b.anatomy.alive,
          state: b.ai.state,
          order: b.ai.squadOrder,
          callTag: b.ai.callTag,
          isHvt: b.ai.isHvt,
          pos: [round2(bp.x), round2(bp.y), round2(bp.z)],
        }
      })
      return {
        sector: g.mode,
        seed: g.getSeed(),
        worldTime: round2(g.worldTime),
        debugOverlay: g.settings.debugOverlay,
        playerPos: [round2(p.x), round2(p.y), round2(p.z)],
        aliveBots: g.bots.filter((b) => b.anatomy.alive && !b.ai.extracted).length,
        aliveEnemies: g.activeEnemyCount(),
        aliveFriendlies: g.activeFriendlyCount(),
        totalBots: g.bots.length,
        activePods: g.reinforcements.activePodCount,
        activeCoverPlinths: g.reinforcements.activeCoverPlinthCount,
        podPhases: g.reinforcements.getPodPhases(),
        activeGunships: g.reinforcements.activeGunshipCount,
        activeRockets: g.rockets.length,
        activeGrenades: g.grenades.length,
        resources: {
          bodies: g.world.bodies.len(),
          colliders: g.world.colliders.len(),
          sceneChildren: g.scene.children.length,
        },
        counters: {
          kills: g.kills,
          vitalKills: g.vitalKills,
          friendlyKills: g.friendlyKills,
          friendlyCasualties: g.friendlyCasualties,
          friendlyDropsCalled: g.reinforcements.friendlyDropsCalled,
          enemyQrfDispatched: g.reinforcements.enemyQrfDispatched,
          qrfIntercepts: g.mission.qrfIntercepts,
          dynamicQrfWavesSent: g.mission.dynamicQrfWavesSent,
          baseLost: g.mission.baseLost,
          baseLostReason: g.mission.baseLostReason,
          dismemberments: g.dismemberments,
          rocketsFired: g.telemetry.rocketsFired,
          rocketsHeld: g.telemetry.rocketsHeld,
          rocketsAborted: g.telemetry.rocketsAborted,
          rocketsHeldForSafety: g.rocketsHeldForSafety,
          rocketsIntercepted: g.rocketsIntercepted,
          rocketsDeflected: g.rocketsDeflected,
          grenadesFired: g.telemetry.grenadesFired,
          grenadesHeld: g.telemetry.grenadesHeld,
          grenadesAborted: g.telemetry.grenadesAborted,
          grenadesHeldForSafety: g.grenadesHeldForSafety,
          grenadesThrown: g.grenadesThrown,
          grenadesIntercepted: g.grenadesIntercepted,
          enemyFfBlocks: g.telemetry.enemyFfBlocks,
          playerThrowsCompleted: g.telemetry.playerThrowsCompleted,
        },
        rocketHoldReasons: { ...g.telemetry.rocketHoldReasons },
        grenadeHoldReasons: { ...g.telemetry.grenadeHoldReasons },
        killsByWeapon: { ...g.telemetry.killsByWeapon },
        aiStateCounts: stateCounts,
        lastPlayerThrow: g.telemetry.lastPlayerThrow(),
        playerThrows: g.telemetry.playerThrows.map((t) => ({ ...t })),
        recentEvents: g.telemetry.events.slice(-24),
        bots,
      }
    },
    clearTelemetry: () => {
      g.telemetry.reset()
      hooks.onSyncHud()
    },
    spawnScenario: (scenario) => {
      g.setDebugOverlay(true)
      if (scenario === 'grenade_range') {
        g.setMode('airstrike')
        g.settings.god = true
        g.toggleHostile(false)
        g.selectGrenade('frag')
        bridge.teleport(0, 4.2 + 0.93, 46.0, 0, 0.35)
        return 'Ironspire Overlook grenade range setup (Frag selected, clear 100m valley)'
      }
      g.setMode('sandbox')
      g.reset()
      g.setThreatTier('supersoldier')
      g.settings.god = true
      if (scenario === 'rocket_corridor') {
        g.rebuildSquad('heavy')
        parkBotsExcept([0, 1])
        g.bots[0].body.setTranslation(new V(0, 0.99, -4.0), true)
        g.bots[1].body.setTranslation(new V(0, 0.99, 2.5), true)
        g.world.propagateModifiedBodyPositionsToColliders()
        g.bots[0].ai.rocketCooldown = 0.05
        g.bots[0].fire = 10
        g.bots[1].ai.rocketCooldown = 99
        g.bots[1].fire = 10
        bridge.teleport(0, 0.93, 14.3, 0, 0)
        g.toggleHostile(true)
        return 'Heavy rocket corridor test (ally directly between Heavy and player)'
      }
      if (scenario === 'rocket_danger_close') {
        g.rebuildSquad('heavy')
        parkBotsExcept([0, 1])
        g.bots[0].body.setTranslation(new V(0, 0.99, -4.0), true)
        g.bots[1].body.setTranslation(new V(2.4, 0.99, 13.4), true)
        g.world.propagateModifiedBodyPositionsToColliders()
        g.bots[0].ai.rocketCooldown = 0.05
        g.bots[0].fire = 10
        g.bots[1].ai.rocketCooldown = 99
        g.bots[1].fire = 10
        bridge.teleport(0, 0.93, 14.3, 0, 0)
        g.toggleHostile(true)
        return 'Heavy rocket danger-close test (ally brawling 2.5m from player)'
      }
      if (scenario === 'grenade_bounce') {
        g.rebuildSquad('grenadier')
        parkBotsExcept([0])
        g.bots[0].body.setTranslation(new V(11.4, 0.99, -1.3), true)
        g.bots[0].ai.lkp.set(11.4, 1.4, 8.5)
        g.bots[0].ai.lkpAge = 0.2
        g.bots[0].ai.grenadeCooldown = 0.05
        g.bots[0].ai.rocketCooldown = 99
        g.bots[0].fire = 10
        bridge.teleport(11.4, 0.93, 8.5, 0, 0)
        g.toggleHostile(true)
        return 'Grenadier container bounce-back guard test'
      }
      // squad_skirmish
      g.setThreatTier('citadel')
      g.rebuildSquad('grenadier')
      g.settings.respawn = false
      bridge.teleport(0, 0.93, 14.3, 0, 0)
      g.toggleHostile(true)
      return 'Citadel Grenadier squad skirmish with 3D tactical overlay active'
    },
  }

  window.__OSO__ = bridge
  return bridge
}
