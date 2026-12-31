import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Vec } from './art'
import { glow, orbitalDropPod, qrfGunship } from './models'
import type { Effects } from './effects'
import type { TacticalNav } from './nav'
import type { BotSpawnSpec } from './sector'
import type { SoldierRole } from './soldier'

export const MAX_DROP_SALVO = 8
export const MAX_POD_POOL = 24
export const MAX_GUNSHIP_POOL = 2
export const FRIENDLY_MISSION_COOLDOWN_SEC = 0
export const FRIENDLY_SANDBOX_DEBOUNCE_SEC = 0
export const POD_COVER_HOLD_SEC = 32.0
export const QRF_CALL_DURATION_SEC = 3.2

export type FriendlyDropPreview = {
  active: boolean
  valid: boolean
  snapped: boolean
  center: Vec
  distance: number
  podCount: number
}

export type PodImpactEvent = {
  pos: Vec
  radius: number
}

export type PodDeployEvent = {
  spawnPos: Vec
  groundY: number
  yaw: number
  role: SoldierRole
  slotIndex: number
}

export type QrfDeployEvent = {
  spawnPos: Vec
  groundY: number
  ropeStartY: number
  yaw: number
  role: SoldierRole
  zone: NonNullable<BotSpawnSpec['zone']>
}

type PodPhase = 'idle' | 'beacon' | 'reentry' | 'retro' | 'hatch' | 'hold' | 'retract'

type DropPodSlot = {
  mesh: ReturnType<typeof orbitalDropPod>
  phase: PodPhase
  age: number
  stagger: number
  startPos: Vec
  targetPos: Vec
  spawnPos: Vec
  groundY: number
  yaw: number
  role: SoldierRole
  slotIndex: number
  entrySoundPlayed: boolean
  impacted: boolean
  deployed: boolean
  trailAccum: number
  dustAccum: number
  collider?: R.Collider
  shockRing: T.Mesh
  shockRingMat: T.MeshBasicMaterial
  shockAge: number
}

type GunshipPhase = 'idle' | 'approach' | 'hover' | 'egress'

type QrfTrooperOrder = {
  role: SoldierRole
  zone: NonNullable<BotSpawnSpec['zone']>
  ropeIdx: number
  spawned: boolean
  releaseAt: number
}

type GunshipSlot = {
  mesh: ReturnType<typeof qrfGunship>
  phase: GunshipPhase
  age: number
  lz: Vec
  approachStart: Vec
  egressEnd: Vec
  approachYaw: number
  egressYaw: number
  hoverPos: Vec
  approachAudioPlayed: boolean
  hoverAudioPlayed: boolean
  egressAudioPlayed: boolean
  dustAccum: number
  troopers: QrfTrooperOrder[]
}

type SignalFlare = {
  active: boolean
  age: number
  maxAge: number
  pos: Vec
  vel: Vec
  smokeAccum: number
  sprite: T.Sprite
  core: T.Mesh
}

const ROPE_OFFSETS: readonly [number, number][] = [
  [-1.25, -0.35],
  [1.25, -0.35],
  [-1.25, 0.55],
  [1.25, 0.55],
]

const _tmpA = new V()
const _tmpB = new V()
const _tmpC = new V()
const _up = new V(0, 1, 0)

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

/**
 * Pooled Friendly Orbital Drop Pod + Enemy Armored QRF Gunship Controller.
 * Zero per-frame allocations & strict single-root scene ownership (zero scene.children leaks!).
 */
export class ReinforcementController {
  root = new T.Group()
  friendlyCooldown = 0
  friendlyDropsCalled = 0
  enemyQrfDispatched = 0
  preview: FriendlyDropPreview = {
    active: false,
    valid: false,
    snapped: false,
    center: new V(),
    distance: 0,
    podCount: 4,
  }

  // Live cyan orbital LZ preview reticle (shown while holding [X])
  private previewGroup = new T.Group()
  private previewRing: T.Mesh
  private previewRingMat: T.MeshBasicMaterial
  private previewInnerRing: T.Mesh
  private previewInnerMat: T.MeshBasicMaterial
  private previewShaft: T.Mesh
  private previewShaftMat: T.MeshBasicMaterial
  private previewPips: T.Mesh[] = []
  private previewPipMat: T.MeshBasicMaterial
  private previewPodPositions: Vec[] = Array.from({ length: MAX_DROP_SALVO }, () => new V())

  // Active LZ cyan drop beacon (stays lit while pods descend)
  private lzBeaconGroup = new T.Group()
  private lzBeaconShaft: T.Mesh
  private lzBeaconShaftMat: T.MeshBasicMaterial
  private lzBeaconRing: T.Mesh
  private lzBeaconRingMat: T.MeshBasicMaterial
  private lzBeaconFlare: T.Sprite
  private lzBeaconTimer = 0
  private lzBeaconSmokeAccum = 0

  // Pooled Orbital Drop Pods (up to 8)
  private pods: DropPodSlot[] = []

  // Pooled Armored QRF Gunships (up to 2)
  private gunships: GunshipSlot[] = []

  // Rising crimson QRF caller signal flare
  private flare: SignalFlare

  constructor(
    private scene: T.Scene,
    private world: R.World,
  ) {
    scene.add(this.root)

    // 1. Live Orbital Drop Zone Preview Reticle
    this.previewRingMat = new T.MeshBasicMaterial({
      color: new T.Color(0x4cf4ff).multiplyScalar(2.0),
      transparent: true,
      opacity: 0.65,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewRing = new T.Mesh(new T.RingGeometry(3.45, 3.8, 40), this.previewRingMat)
    this.previewRing.rotation.x = -Math.PI / 2
    this.previewRing.position.y = 0.08
    this.previewGroup.add(this.previewRing)

    this.previewInnerMat = new T.MeshBasicMaterial({
      color: new T.Color(0x7af8ff).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.8,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewInnerRing = new T.Mesh(new T.RingGeometry(0.95, 1.18, 28), this.previewInnerMat)
    this.previewInnerRing.rotation.x = -Math.PI / 2
    this.previewInnerRing.position.y = 0.1
    this.previewGroup.add(this.previewInnerRing)

    this.previewShaftMat = new T.MeshBasicMaterial({
      color: new T.Color(0x4cf4ff).multiplyScalar(1.8),
      transparent: true,
      opacity: 0.24,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewShaft = new T.Mesh(new T.CylinderGeometry(0.14, 0.72, 24, 16, 1, true), this.previewShaftMat)
    this.previewShaft.position.y = 12
    this.previewGroup.add(this.previewShaft)

    this.previewPipMat = new T.MeshBasicMaterial({
      color: new T.Color(0x88fbff).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.84,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const pipGeo = new T.RingGeometry(0.55, 0.74, 18)
    for (let i = 0; i < MAX_DROP_SALVO; i++) {
      const pip = new T.Mesh(pipGeo, this.previewPipMat)
      pip.rotation.x = -Math.PI / 2
      pip.visible = false
      this.root.add(pip)
      this.previewPips.push(pip)
    }
    this.previewGroup.visible = false
    this.root.add(this.previewGroup)

    // 2. Active Cyan Orbital Drop Beacon
    this.lzBeaconShaftMat = new T.MeshBasicMaterial({
      color: new T.Color(0x3cf4ff).multiplyScalar(2.6),
      transparent: true,
      opacity: 0.42,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.lzBeaconShaft = new T.Mesh(
      new T.CylinderGeometry(0.18, 1.15, 42, 16, 1, true),
      this.lzBeaconShaftMat,
    )
    this.lzBeaconShaft.position.y = 21
    this.lzBeaconRingMat = new T.MeshBasicMaterial({
      color: new T.Color(0x52f8ff).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.78,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.lzBeaconRing = new T.Mesh(new T.RingGeometry(2.6, 3.1, 36), this.lzBeaconRingMat)
    this.lzBeaconRing.rotation.x = -Math.PI / 2
    this.lzBeaconRing.position.y = 0.08
    this.lzBeaconFlare = glow(this.lzBeaconGroup, 0x56f4ff, 0, 0.55, 0, 3.6)
    this.lzBeaconGroup.add(this.lzBeaconShaft, this.lzBeaconRing)
    this.lzBeaconGroup.visible = false
    this.root.add(this.lzBeaconGroup)

    // 3. Pre-allocated Orbital Drop Pod Pool
    const shockGeo = new T.RingGeometry(0.55, 1.0, 28)
    for (let i = 0; i < MAX_POD_POOL; i++) {
      const podMesh = orbitalDropPod()
      podMesh.root.visible = false
      this.root.add(podMesh.root)
      const shockRingMat = new T.MeshBasicMaterial({
        color: new T.Color(0x88f4ff).multiplyScalar(2.2),
        transparent: true,
        opacity: 0,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      const shockRing = new T.Mesh(shockGeo, shockRingMat)
      shockRing.rotation.x = -Math.PI / 2
      shockRing.visible = false
      this.root.add(shockRing)
      this.pods.push({
        mesh: podMesh,
        phase: 'idle',
        age: 0,
        stagger: 0,
        startPos: new V(),
        targetPos: new V(),
        spawnPos: new V(),
        groundY: 0,
        yaw: 0,
        role: 'rifleman',
        slotIndex: i,
        entrySoundPlayed: false,
        impacted: false,
        deployed: false,
        trailAccum: 0,
        dustAccum: 0,
        shockRing,
        shockRingMat,
        shockAge: -1,
      })
    }

    // 4. Pre-allocated Armored QRF Gunship Pool
    for (let i = 0; i < MAX_GUNSHIP_POOL; i++) {
      const ship = qrfGunship()
      ship.root.visible = false
      this.root.add(ship.root)
      this.gunships.push({
        mesh: ship,
        phase: 'idle',
        age: 0,
        lz: new V(),
        approachStart: new V(),
        egressEnd: new V(),
        approachYaw: 0,
        egressYaw: 0,
        hoverPos: new V(),
        approachAudioPlayed: false,
        hoverAudioPlayed: false,
        egressAudioPlayed: false,
        dustAccum: 0,
        troopers: [],
      })
    }

    // 5. Rising Crimson QRF Caller Signal Flare
    const flareGroup = new T.Group()
    const flareCore = new T.Mesh(
      new T.SphereGeometry(0.14, 10, 8),
      new T.MeshBasicMaterial({ color: new T.Color(0xff3020).multiplyScalar(3.4), toneMapped: false }),
    )
    flareCore.castShadow = false
    flareGroup.add(flareCore)
    const flareSprite = glow(flareGroup, 0xff2818, 0, 0, 0, 2.8)
    flareGroup.visible = false
    this.root.add(flareGroup)
    this.flare = {
      active: false,
      age: 0,
      maxAge: 2.8,
      pos: new V(),
      vel: new V(),
      smokeAccum: 0,
      sprite: flareSprite,
      core: flareCore,
    }
    this.flare.core.parent!.visible = false
  }

  get hasActiveDropPods(): boolean {
    for (const p of this.pods) {
      if (p.phase !== 'idle' && p.phase !== 'hold' && p.phase !== 'retract') return true
    }
    return false
  }

  get hasActiveGunship(): boolean {
    for (const g of this.gunships) {
      if (g.phase !== 'idle') return true
    }
    return false
  }

  get activePodCount(): number {
    let n = 0
    for (const p of this.pods) if (p.phase !== 'idle') n++
    return n
  }

  get pendingFriendlyDeployCount(): number {
    let n = 0
    for (const p of this.pods) {
      if (p.phase !== 'idle' && p.phase !== 'hold' && p.phase !== 'retract' && !p.deployed) n++
    }
    return n
  }

  get activeGunshipCount(): number {
    let n = 0
    for (const g of this.gunships) if (g.phase !== 'idle') n++
    return n
  }

  get inboundGunshipCount(): number {
    let n = 0
    for (const g of this.gunships) if (g.phase === 'approach' || g.phase === 'hover') n++
    return n
  }

  getActiveGunshipLzs(): Vec[] {
    const out: Vec[] = []
    for (const g of this.gunships) {
      if (g.phase !== 'idle' && g.phase !== 'egress') {
        out.push(g.lz.clone())
      }
    }
    return out
  }

  getActiveGunshipCoords(): readonly { x: number; z: number; phase: string }[] {
    const out: { x: number; z: number; phase: string }[] = []
    for (const g of this.gunships) {
      if (g.phase !== 'idle') {
        out.push({ x: g.mesh.root.position.x, z: g.mesh.root.position.z, phase: g.phase })
      }
    }
    return out
  }

  getActiveDropPodCoords(): readonly { x: number; z: number; phase: string }[] {
    const out: { x: number; z: number; phase: string }[] = []
    for (const p of this.pods) {
      if (p.phase !== 'idle' && p.phase !== 'hold' && p.phase !== 'retract') {
        out.push({ x: p.targetPos.x, z: p.targetPos.z, phase: p.phase })
      }
    }
    return out
  }

  private removePodCollider(pod: DropPodSlot) {
    if (pod.collider) {
      try {
        this.world.removeCollider(pod.collider, true)
      } catch {}
      pod.collider = undefined
    }
  }

  clear() {
    this.friendlyCooldown = 0
    this.lzBeaconTimer = 0
    this.lzBeaconGroup.visible = false
    this.previewGroup.visible = false
    this.preview.active = false
    this.preview.valid = false
    for (const pip of this.previewPips) pip.visible = false
    for (const pod of this.pods) {
      this.removePodCollider(pod)
      pod.phase = 'idle'
      pod.age = 0
      pod.shockAge = -1
      pod.shockRing.visible = false
      pod.mesh.root.visible = false
      pod.mesh.reentryShield.visible = false
      pod.mesh.retroGroup.visible = false
      pod.mesh.hatchPivot.rotation.x = 0
    }
    for (const g of this.gunships) {
      g.phase = 'idle'
      g.age = 0
      g.troopers.length = 0
      g.mesh.root.visible = false
      g.mesh.fastRopes.visible = false
    }
    this.flare.active = false
    if (this.flare.core.parent) this.flare.core.parent.visible = false
  }

  /**
   * Resolve a clean open-sky walkable LZ center and per-pod touchdown slots.
   * Works on any open-world terrain, canyons, rooftops, or crater rims!
   */
  resolveDropLayout(
    rawTarget: Vec,
    count: number,
    nav: TacticalNav,
    boundsLimit: number,
    hasOpenSky: (x: number, y: number, z: number) => boolean,
    craterCheck?: { center: Vec; radius: number },
  ): { valid: boolean; snapped: boolean; center: Vec; slots: Vec[] } {
    const lim = Math.max(4, boundsLimit - 1.5)
    const cx0 = T.MathUtils.clamp(rawTarget.x, -lim, lim)
    const cz0 = T.MathUtils.clamp(rawTarget.z, -lim, lim)
    const cy0 = nav.elevationAt(cx0, cz0)

    const isGoodSpot = (x: number, z: number): boolean => {
      if (Math.abs(x) > lim || Math.abs(z) > lim) return false
      if (!nav.isWalkable(x, z)) return false
      const y = nav.elevationAt(x, z)
      if (!hasOpenSky(x, y, z)) return false
      if (craterCheck) {
        const d = Math.hypot(x - craterCheck.center.x, z - craterCheck.center.z)
        if (d < craterCheck.radius * 0.45) return false
      }
      return true
    }

    let centerX = cx0
    let centerZ = cz0
    let snapped = false
    let foundCenter = isGoodSpot(cx0, cz0)
    if (!foundCenter) {
      snapped = true
      outer: for (let r = 2.0; r <= 24.0; r += 2.2) {
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2
          const tx = T.MathUtils.clamp(cx0 + Math.cos(a) * r, -lim, lim)
          const tz = T.MathUtils.clamp(cz0 + Math.sin(a) * r, -lim, lim)
          if (isGoodSpot(tx, tz)) {
            centerX = tx
            centerZ = tz
            foundCenter = true
            break outer
          }
        }
      }
    }

    if (!foundCenter) {
      return { valid: false, snapped: false, center: new V(cx0, cy0, cz0), slots: [] }
    }

    const centerY = nav.elevationAt(centerX, centerZ)
    const center = new V(centerX, centerY, centerZ)
    const clampedCount = Math.max(1, Math.min(MAX_DROP_SALVO, Math.round(count)))
    const slots: Vec[] = []

    const tryAddSlot = (sx: number, sz: number): boolean => {
      if (!isGoodSpot(sx, sz)) return false
      for (const prev of slots) {
        if (Math.hypot(prev.x - sx, prev.z - sz) < 1.75) return false
      }
      slots.push(new V(sx, nav.elevationAt(sx, sz), sz))
      return true
    }

    if (clampedCount === 1) {
      slots.push(center.clone())
    } else {
      const innerCount = Math.min(4, clampedCount)
      const innerR = innerCount === 2 ? 2.1 : 2.55
      for (let i = 0; i < innerCount; i++) {
        const a = (i / innerCount) * Math.PI * 2 + Math.PI / 4
        if (!tryAddSlot(centerX + Math.cos(a) * innerR, centerZ + Math.sin(a) * innerR)) {
          // Spiral fallback for tight canyons/courtyards
          let placed = false
          for (let r = 1.8; r <= 7.5 && !placed; r += 1.3) {
            for (let k = 0; k < 12; k++) {
              const aa = a + (k / 12) * Math.PI * 2
              if (tryAddSlot(centerX + Math.cos(aa) * r, centerZ + Math.sin(aa) * r)) {
                placed = true
                break
              }
            }
          }
          if (!placed) slots.push(center.clone())
        }
      }
      const outerCount = clampedCount - innerCount
      for (let i = 0; i < outerCount; i++) {
        const a = (i / outerCount) * Math.PI * 2
        const outerR = 4.35
        if (!tryAddSlot(centerX + Math.cos(a) * outerR, centerZ + Math.sin(a) * outerR)) {
          let placed = false
          for (let r = 3.0; r <= 9.5 && !placed; r += 1.4) {
            for (let k = 0; k < 12; k++) {
              const aa = a + (k / 12) * Math.PI * 2
              if (tryAddSlot(centerX + Math.cos(aa) * r, centerZ + Math.sin(aa) * r)) {
                placed = true
                break
              }
            }
          }
          if (!placed) slots.push(center.clone())
        }
      }
    }

    return { valid: true, snapped, center, slots }
  }

  /**
   * Update live [X] Orbital Drop Zone ground reticle preview while player holds [X].
   */
  updatePreview(
    active: boolean,
    rawTarget: Vec | null,
    playerPos: Vec,
    podCount: number,
    nav: TacticalNav,
    boundsLimit: number,
    hasOpenSky: (x: number, y: number, z: number) => boolean,
    time: number,
  ) {
    this.preview.active = active
    this.preview.podCount = Math.max(1, Math.min(MAX_DROP_SALVO, Math.round(podCount)))
    if (!active || !rawTarget) {
      this.previewGroup.visible = false
      this.preview.valid = false
      for (const pip of this.previewPips) pip.visible = false
      return
    }

    const layout = this.resolveDropLayout(rawTarget, this.preview.podCount, nav, boundsLimit, hasOpenSky)
    this.preview.valid = layout.valid
    this.preview.snapped = layout.snapped
    this.preview.center.copy(layout.center)
    this.preview.distance = playerPos.distanceTo(layout.center)
    this.previewGroup.visible = layout.valid

    if (!layout.valid) {
      for (const pip of this.previewPips) pip.visible = false
      return
    }

    this.previewGroup.position.copy(layout.center)
    const pulse = 0.86 + 0.14 * Math.sin(time * 7.5)
    const hex = layout.snapped ? 0xffb838 : 0x4cf4ff
    this.previewRingMat.color.setHex(hex).multiplyScalar(1.9)
    this.previewInnerMat.color.setHex(hex).multiplyScalar(2.1)
    this.previewShaftMat.color.setHex(hex).multiplyScalar(1.6)
    this.previewPipMat.color.setHex(hex).multiplyScalar(2.2)
    this.previewRing.rotation.z = time * 0.65
    this.previewInnerRing.scale.setScalar(pulse)
    this.previewShaftMat.opacity = 0.18 + 0.08 * Math.sin(time * 5.2)

    for (let i = 0; i < MAX_DROP_SALVO; i++) {
      const pip = this.previewPips[i]
      if (i < layout.slots.length) {
        const sl = layout.slots[i]
        this.previewPodPositions[i].copy(sl)
        pip.position.set(sl.x, sl.y + 0.09, sl.z)
        pip.scale.setScalar(0.92 + 0.12 * Math.sin(time * 8 + i * 1.1))
        pip.visible = true
      } else {
        pip.visible = false
      }
    }
  }

  /**
   * Launch an Orbital Drop Pod salvo for `roles.length` friendly reinforcements!
   */
  callFriendlyDrop(
    centerTarget: Vec,
    roles: readonly SoldierRole[],
    faceTarget: Vec,
    nav: TacticalNav,
    boundsLimit: number,
    hasOpenSky: (x: number, y: number, z: number) => boolean,
    isSandbox: boolean,
    fx: Effects,
    cooldownOverride?: number,
  ): { ok: boolean; snapped: boolean; center: Vec; count: number } {
    const layout = this.resolveDropLayout(centerTarget, roles.length, nav, boundsLimit, hasOpenSky)
    if (!layout.valid || layout.slots.length === 0) {
      return { ok: false, snapped: false, center: centerTarget.clone(), count: 0 }
    }

    this.friendlyCooldown =
      cooldownOverride !== undefined
        ? Math.max(0, cooldownOverride)
        : isSandbox
          ? FRIENDLY_SANDBOX_DEBOUNCE_SEC
          : FRIENDLY_MISSION_COOLDOWN_SEC
    this.friendlyDropsCalled++
    this.lzBeaconGroup.position.copy(layout.center)
    this.lzBeaconGroup.visible = true
    this.lzBeaconTimer = 3.6
    this.lzBeaconSmokeAccum = 0

    const toFaceX = faceTarget.x - layout.center.x
    const toFaceZ = faceTarget.z - layout.center.z
    const baseYaw = Math.hypot(toFaceX, toFaceZ) > 0.5 ? Math.atan2(toFaceX, toFaceZ) : 0

    const usedSlots = new Set<DropPodSlot>()
    const pickPodSlot = (): DropPodSlot => {
      const idle = this.pods.find((p) => p.phase === 'idle' && !usedSlots.has(p))
      if (idle) return idle
      let best: DropPodSlot | null = null
      let bestRank = -1
      for (const p of this.pods) {
        if (usedSlots.has(p)) continue
        const phaseScore = p.phase === 'retract' ? 3000 : p.phase === 'hold' ? 2000 : p.deployed ? 1000 : 0
        const rank = phaseScore + p.age
        if (rank > bestRank) {
          bestRank = rank
          best = p
        }
      }
      return best ?? this.pods[0]
    }

    const deployed = Math.min(roles.length, layout.slots.length, MAX_DROP_SALVO)
    for (let i = 0; i < deployed; i++) {
      // Preserve in-flight descending pods across rapid back-to-back drops; recycle idle -> retract -> oldest landed cover!
      const slot = pickPodSlot()
      usedSlots.add(slot)
      this.removePodCollider(slot)

      const lz = layout.slots[i]
      // Hatch faces outward toward target/base; verify spawn spot in front of hatch is walkable!
      const yaw = baseYaw + (i % 2 === 0 ? 1 : -1) * 0.22
      let spawnX = lz.x + Math.sin(yaw) * 1.18
      let spawnZ = lz.z + Math.cos(yaw) * 1.18
      if (!nav.isWalkable(spawnX, spawnZ)) {
        // Check 8 angles around pod so friendly never spawns inside a wall!
        let foundExit = false
        for (let k = 0; k < 8; k++) {
          const a = yaw + (k / 8) * Math.PI * 2
          const tx = lz.x + Math.sin(a) * 1.18
          const tz = lz.z + Math.cos(a) * 1.18
          if (nav.isWalkable(tx, tz)) {
            spawnX = tx
            spawnZ = tz
            foundExit = true
            break
          }
        }
        if (!foundExit) {
          spawnX = lz.x
          spawnZ = lz.z
        }
      }
      const spawnY = nav.elevationAt(spawnX, spawnZ)

      // Steep orbital streak from high altitude (offset 16m back so streaks read dramatically against canyon sky!)
      const entryAngle = baseYaw + Math.PI + (i - (deployed - 1) * 0.5) * 0.14
      slot.startPos.set(lz.x + Math.sin(entryAngle) * 16, lz.y + 92, lz.z + Math.cos(entryAngle) * 16)
      slot.targetPos.set(lz.x, lz.y, lz.z)
      slot.spawnPos.set(spawnX, spawnY, spawnZ)
      slot.groundY = lz.y
      slot.yaw = yaw
      slot.role = roles[i]
      slot.slotIndex = i
      slot.phase = 'beacon'
      slot.age = 0
      slot.stagger = 0.14 * i
      slot.entrySoundPlayed = false
      slot.impacted = false
      slot.deployed = false
      slot.trailAccum = 0
      slot.dustAccum = 0
      slot.shockAge = -1
      slot.shockRing.visible = false
      slot.mesh.root.position.copy(slot.startPos)
      slot.mesh.root.rotation.set(0, yaw, 0)
      slot.mesh.hatchPivot.rotation.x = 0
      slot.mesh.reentryShield.visible = false
      slot.mesh.retroGroup.visible = false
      slot.mesh.root.visible = false
    }

    fx.audio.uiCue('reinforceCall')
    return { ok: true, snapped: layout.snapped, center: layout.center.clone(), count: deployed }
  }

  /**
   * Pick an open-world enemy QRF Gunship LZ: prefers intact sector helipads/courtyard hints
   * outside any crater, and falls back dynamically to walkable open-sky terrain around the base!
   */
  resolveEnemyQrfLz(
    hints: readonly Vec[] | undefined,
    fallbackCenter: Vec,
    playerPos: Vec,
    nav: TacticalNav,
    boundsLimit: number,
    hasOpenSky: (x: number, y: number, z: number) => boolean,
    craterZone?: { center: Vec; radius: number },
    opts?: { focusPos?: Vec; avoidLzs?: readonly Vec[] },
  ): Vec {
    const lim = Math.max(6, boundsLimit - 2.2)
    const focus = opts?.focusPos ?? playerPos
    const avoidLzs = opts?.avoidLzs
    const isClearLz = (p: Vec): boolean => {
      if (Math.abs(p.x) > lim || Math.abs(p.z) > lim) return false
      if (!nav.isWalkable(p.x, p.z)) return false
      const y = nav.elevationAt(p.x, p.z)
      if (!hasOpenSky(p.x, y, p.z)) return false
      if (
        craterZone &&
        Math.hypot(p.x - craterZone.center.x, p.z - craterZone.center.z) < craterZone.radius * 0.65
      ) {
        return false
      }
      return true
    }

    if (hints && hints.length > 0) {
      // Score hints: prefer uncratered open-sky pads near active battlefront (10m..46m from focus),
      // not directly on top of the player, and spread apart from any concurrently hovering gunship!
      let best: Vec | null = null
      let bestScore = -Infinity
      for (const h of hints) {
        if (!isClearLz(h)) continue
        const dP = Math.hypot(h.x - playerPos.x, h.z - playerPos.z)
        const dF = Math.hypot(h.x - focus.x, h.z - focus.z)
        let score = dP < 7 ? -24 + dP : dF > 50 ? 50 - dF : 34 - Math.abs(dF - 22)
        if (avoidLzs && avoidLzs.length > 0) {
          for (const al of avoidLzs) {
            const dAl = Math.hypot(h.x - al.x, h.z - al.z)
            if (dAl < 14) score -= 55 - dAl * 2.5
            else score += Math.min(12, dAl * 0.25)
          }
        }
        if (score > bestScore) {
          bestScore = score
          best = h
        }
      }
      if (best) return new V(best.x, nav.elevationAt(best.x, best.z), best.z)
    }

    // Dynamic open-world radial search around fallbackCenter
    for (let r = 4; r <= 28; r += 3.5) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2
        const tx = T.MathUtils.clamp(fallbackCenter.x + Math.cos(a) * r, -lim, lim)
        const tz = T.MathUtils.clamp(fallbackCenter.z + Math.sin(a) * r, -lim, lim)
        const cand = new V(tx, nav.elevationAt(tx, tz), tz)
        const tooCloseToOther =
          !!avoidLzs && avoidLzs.some((al) => Math.hypot(tx - al.x, tz - al.z) < 12)
        if (!tooCloseToOther && isClearLz(cand) && Math.hypot(tx - playerPos.x, tz - playerPos.z) > 8) {
          return cand
        }
      }
    }
    return new V(
      T.MathUtils.clamp(fallbackCenter.x, -lim, lim),
      nav.elevationAt(fallbackCenter.x, fallbackCenter.z),
      T.MathUtils.clamp(fallbackCenter.z, -lim, lim),
    )
  }

  /**
   * Dispatch an Armored Syndicate QRF Transport Gunship to fast-rope hostile reinforcements onto `lz`!
   */
  dispatchEnemyQrf(
    lz: Vec,
    troopers: readonly { role: SoldierRole; zone?: BotSpawnSpec['zone'] }[],
    fx: Effects,
  ): boolean {
    if (troopers.length === 0) return false
    let slot = this.gunships.find((g) => g.phase === 'idle')
    if (!slot) slot = this.gunships.find((g) => g.phase === 'egress') ?? this.gunships[0]

    this.enemyQrfDispatched++
    const activeOther = this.gunships.some((g) => g !== slot && g.phase !== 'idle')
    const approachAng =
      -Math.PI * 0.65 + (this.enemyQrfDispatched % 3) * 0.42 + (activeOther ? Math.PI * 0.55 : 0)
    const egressAng = approachAng + Math.PI * 0.78

    slot.phase = 'approach'
    slot.age = 0
    slot.lz.copy(lz)
    slot.hoverPos.set(lz.x, lz.y + 7.4, lz.z)
    slot.approachStart.set(lz.x + Math.cos(approachAng) * 105, lz.y + 34, lz.z + Math.sin(approachAng) * 105)
    slot.egressEnd.set(lz.x + Math.cos(egressAng) * 118, lz.y + 40, lz.z + Math.sin(egressAng) * 118)
    // Gunship model nose points along -Z, so atan2(-dx, -dz) aligns nose with velocity vector
    slot.approachYaw = Math.atan2(
      -(slot.hoverPos.x - slot.approachStart.x),
      -(slot.hoverPos.z - slot.approachStart.z),
    )
    slot.egressYaw = Math.atan2(-(slot.egressEnd.x - slot.hoverPos.x), -(slot.egressEnd.z - slot.hoverPos.z))
    slot.approachAudioPlayed = false
    slot.hoverAudioPlayed = false
    slot.egressAudioPlayed = false
    slot.dustAccum = 0
    slot.troopers = troopers.map((tr, i) => ({
      role: tr.role,
      zone: tr.zone ?? 'courtyard',
      ropeIdx: i % ROPE_OFFSETS.length,
      spawned: false,
      releaseAt: 0.14 + i * 0.24,
    }))
    slot.mesh.root.position.copy(slot.approachStart)
    slot.mesh.root.rotation.set(0, slot.approachYaw, 0)
    slot.mesh.fastRopes.visible = false
    slot.mesh.root.visible = true

    fx.audio.uiCue('qrfInbound')
    return true
  }

  /** Fire a rising crimson signal flare over an enemy caller during their 3.2s QRF call window! */
  launchQrfFlare(origin: Vec, fx: Effects) {
    this.flare.active = true
    this.flare.age = 0
    this.flare.maxAge = QRF_CALL_DURATION_SEC + 0.4
    this.flare.pos.set(origin.x, origin.y + 1.45, origin.z)
    this.flare.vel.set((Math.random() - 0.5) * 1.4, 11.8, (Math.random() - 0.5) * 1.4)
    this.flare.smokeAccum = 0
    const parent = this.flare.core.parent!
    parent.position.copy(this.flare.pos)
    parent.visible = true
    fx.audio.qrfFlarePop(origin)
  }

  cancelQrfFlare() {
    this.flare.active = false
    if (this.flare.core.parent) this.flare.core.parent.visible = false
  }

  /**
   * Step all active Orbital Drop Pods, QRF Gunships, LZ beacons, and signal flares (scales cleanly in Bullet Time!).
   */
  update(
    worldDt: number,
    realDt: number,
    fx: Effects,
    nav: TacticalNav,
    callbacks: {
      onPodImpact: (ev: PodImpactEvent) => void
      onPodDeploy: (ev: PodDeployEvent) => void
      onQrfDeploy: (ev: QrfDeployEvent) => void
    },
  ) {
    if (this.friendlyCooldown > 0) {
      this.friendlyCooldown = Math.max(0, this.friendlyCooldown - realDt)
    }

    // 1. Update Active LZ Cyan Drop Beacon
    if (this.lzBeaconTimer > 0) {
      this.lzBeaconTimer -= worldDt
      const pulse = 0.65 + 0.35 * Math.sin(this.lzBeaconTimer * 12)
      const fade = Math.min(1, Math.max(0, this.lzBeaconTimer / 0.7))
      this.lzBeaconShaftMat.opacity = 0.34 * pulse * fade
      this.lzBeaconRingMat.opacity = 0.72 * pulse * fade
      this.lzBeaconRing.scale.setScalar(0.95 + 0.1 * Math.sin(this.lzBeaconTimer * 9))
      this.lzBeaconFlare.scale.setScalar(3.2 * pulse * fade)
      this.lzBeaconSmokeAccum += worldDt
      if (this.lzBeaconSmokeAccum >= 0.14 && this.lzBeaconTimer > 0.5) {
        this.lzBeaconSmokeAccum = 0
        _tmpA
          .copy(this.lzBeaconGroup.position)
          .add(new V((Math.random() - 0.5) * 0.4, 0.35, (Math.random() - 0.5) * 0.4))
        fx.smoke(_tmpA, new V((Math.random() - 0.5) * 0.6, 1.8, (Math.random() - 0.5) * 0.6), {
          color: 0x52d8f0,
          size: 0.72,
          grow: 1.4,
          life: 1.25,
          opacity: 0.34,
          rise: 0.9,
        })
      }
      if (this.lzBeaconTimer <= 0) {
        this.lzBeaconGroup.visible = false
      }
    }

    // 2. Update Orbital Drop Pods
    for (const pod of this.pods) {
      // Expanding impact shockwave ring animation
      if (pod.shockAge >= 0) {
        pod.shockAge += worldDt
        const u = pod.shockAge / 0.55
        if (u >= 1) {
          pod.shockAge = -1
          pod.shockRing.visible = false
        } else {
          pod.shockRing.scale.setScalar(0.8 + u * 5.2)
          pod.shockRingMat.opacity = (1 - u) * (1 - u) * 0.72
        }
      }

      if (pod.phase === 'idle') continue
      pod.age += worldDt

      if (pod.phase === 'beacon') {
        if (pod.age >= pod.stagger) {
          pod.phase = 'reentry'
          pod.age = 0
          pod.mesh.root.visible = true
          pod.mesh.reentryShield.visible = true
          pod.mesh.retroGroup.visible = false
          if (!pod.entrySoundPlayed) {
            pod.entrySoundPlayed = true
            fx.audio.dropPodEntry(pod.targetPos)
          }
        }
      } else if (pod.phase === 'reentry') {
        // Steep blazing atmospheric plunge from 92m -> 15m (1.15s)
        const dur = 1.15
        const u = Math.min(1, pod.age / dur)
        const ease = u * u * 0.65 + u * 0.35
        const retroY = pod.groundY + 15.5
        _tmpA.set(
          T.MathUtils.lerp(pod.startPos.x, pod.targetPos.x, ease * 0.88),
          T.MathUtils.lerp(pod.startPos.y, retroY, ease),
          T.MathUtils.lerp(pod.startPos.z, pod.targetPos.z, ease * 0.88),
        )
        pod.mesh.root.position.copy(_tmpA)
        // Tilt slightly along descent trajectory
        const dx = pod.targetPos.x - pod.startPos.x
        const dz = pod.targetPos.z - pod.startPos.z
        pod.mesh.root.rotation.set(-dz * 0.008, pod.yaw, dx * 0.008)
        pod.mesh.reentryMat.opacity = 0.65 + 0.25 * Math.sin(pod.age * 38)

        pod.trailAccum += worldDt
        if (pod.trailAccum >= 0.032) {
          pod.trailAccum = 0
          fx.burst(_tmpA, 0x76f4ff, 3, 2.2)
          fx.smoke(_tmpA, new V((Math.random() - 0.5) * 1.2, 2.8, (Math.random() - 0.5) * 1.2), {
            color: 0xc8f4ff,
            size: 0.95,
            grow: 1.8,
            life: 0.95,
            opacity: 0.42,
            rise: 0.7,
          })
        }
        if (u >= 1) {
          pod.phase = 'retro'
          pod.age = 0
          pod.mesh.reentryShield.visible = false
          pod.mesh.retroGroup.visible = true
        }
      } else if (pod.phase === 'retro') {
        // Terminal retro-thruster braking burn: 15.5m -> ground (0.48s)
        const dur = 0.48
        const u = Math.min(1, pod.age / dur)
        const decel = 1 - Math.pow(1 - u, 2.15)
        const startX = T.MathUtils.lerp(pod.startPos.x, pod.targetPos.x, 0.88)
        const startZ = T.MathUtils.lerp(pod.startPos.z, pod.targetPos.z, 0.88)
        pod.mesh.root.position.set(
          T.MathUtils.lerp(startX, pod.targetPos.x, decel),
          T.MathUtils.lerp(pod.groundY + 15.5, pod.groundY, decel),
          T.MathUtils.lerp(startZ, pod.targetPos.z, decel),
        )
        // Right pod upright as retro-thrusters stabilize landing
        pod.mesh.root.rotation.x *= Math.max(0, 1 - worldDt * 9)
        pod.mesh.root.rotation.z *= Math.max(0, 1 - worldDt * 9)
        pod.mesh.retroMat.opacity = 0.78 + 0.22 * Math.sin(pod.age * 54)
        pod.mesh.retroGroup.scale.set(1, 0.85 + 0.3 * Math.sin(pod.age * 46), 1)

        pod.dustAccum += worldDt
        if (pod.dustAccum >= 0.045) {
          pod.dustAccum = 0
          _tmpB.set(
            pod.targetPos.x + (Math.random() - 0.5) * 1.4,
            pod.groundY + 0.2,
            pod.targetPos.z + (Math.random() - 0.5) * 1.4,
          )
          fx.smoke(_tmpB, new V((Math.random() - 0.5) * 4.2, 1.2, (Math.random() - 0.5) * 4.2), {
            color: 0xd9b384,
            size: 1.05,
            grow: 1.8,
            life: 0.9,
            opacity: 0.44,
            drag: 2.2,
          })
        }

        if (u >= 1) {
          pod.mesh.root.position.set(pod.targetPos.x, pod.groundY, pod.targetPos.z)
          pod.mesh.root.rotation.set(0, pod.yaw, 0)
          pod.mesh.retroGroup.visible = false
          pod.phase = 'hatch'
          pod.age = 0
          if (!pod.impacted) {
            pod.impacted = true
            // Touchdown impact shockwave, dust burst, cover collider & crush check!
            pod.shockRing.position.set(pod.targetPos.x, pod.groundY + 0.09, pod.targetPos.z)
            pod.shockRing.scale.setScalar(0.8)
            pod.shockRing.visible = true
            pod.shockAge = 0
            fx.audio.dropPodSlam(pod.targetPos)
            fx.burst(pod.targetPos, 0x8ef4ff, 16, 7.5)
            fx.burst(pod.targetPos, 0xdcb482, 18, 6.2)
            for (let k = 0; k < 5; k++) {
              const a = (k / 5) * Math.PI * 2
              _tmpB.set(
                pod.targetPos.x + Math.cos(a) * 1.15,
                pod.groundY + 0.35,
                pod.targetPos.z + Math.sin(a) * 1.15,
              )
              fx.smoke(_tmpB, new V(Math.cos(a) * 4.8, 1.65, Math.sin(a) * 4.8), {
                color: 0xdcb686,
                size: 1.3,
                grow: 2.1,
                life: 1.35,
                opacity: 0.54,
                drag: 2.4,
                rise: 0.5,
              })
            }
            // Register temporary solid waist-high cover collider for the landed drop pod!
            this.removePodCollider(pod)
            pod.collider = this.world.createCollider(
              R.ColliderDesc.cylinder(0.74, 0.64).setTranslation(
                pod.targetPos.x,
                pod.groundY + 0.74,
                pod.targetPos.z,
              ),
            )
            callbacks.onPodImpact({ pos: pod.targetPos.clone(), radius: 2.35 })
          }
        }
      } else if (pod.phase === 'hatch') {
        // Blow blast door open outward (~0.24s) and deploy friendly trooper!
        const u = Math.min(1, pod.age / 0.24)
        pod.mesh.hatchPivot.rotation.x = smoothstep(u) * (Math.PI * 0.48)
        if (!pod.deployed && pod.age >= 0.14) {
          pod.deployed = true
          fx.audio.dropPodHatch(pod.targetPos)
          fx.smoke(pod.spawnPos, new V(Math.sin(pod.yaw) * 1.8, 1.1, Math.cos(pod.yaw) * 1.8), {
            color: 0x9ceeff,
            size: 0.72,
            grow: 1.3,
            life: 0.7,
            opacity: 0.35,
          })
          callbacks.onPodDeploy({
            spawnPos: pod.spawnPos.clone(),
            groundY: pod.spawnPos.y,
            yaw: pod.yaw,
            role: pod.role,
            slotIndex: pod.slotIndex,
          })
        }
        if (pod.age >= 0.3) {
          pod.phase = 'hold'
          pod.age = 0
        }
      } else if (pod.phase === 'hold') {
        // Pulse top cyan beacon while standing as temporary battlefield cover
        const blink = 0.7 + 0.3 * Math.sin(pod.age * 4.2 + pod.slotIndex)
        pod.mesh.beaconGlow.scale.setScalar(0.95 * blink)
        if (pod.age >= POD_COVER_HOLD_SEC) {
          pod.phase = 'retract'
          pod.age = 0
          this.removePodCollider(pod)
        }
      } else if (pod.phase === 'retract') {
        // Cleanly sink pod below sand so old pods vanish smoothly without popping
        const u = Math.min(1, pod.age / 1.1)
        pod.mesh.root.position.y = pod.groundY - smoothstep(u) * 2.65
        if (u >= 1) {
          pod.phase = 'idle'
          pod.mesh.root.visible = false
        }
      }
    }

    // 3. Update Armored QRF Gunships
    for (const ship of this.gunships) {
      if (ship.phase === 'idle') continue
      ship.age += worldDt

      // Always spin twin rotors fast and flash crimson wingtip strobes!
      const rotorSpin = worldDt * 34
      ship.mesh.rotorHubs[0].rotation.y += rotorSpin
      ship.mesh.rotorHubs[1].rotation.y -= rotorSpin
      const strobeOn = Math.sin(ship.age * 14) > 0.25
      for (const st of ship.mesh.strobes) st.scale.setScalar(strobeOn ? 2.4 : 0.7)

      if (ship.phase === 'approach') {
        const dur = 1.85
        const u = Math.min(1, ship.age / dur)
        const ease = 1 - Math.pow(1 - u, 2.35)
        ship.mesh.root.position.lerpVectors(ship.approachStart, ship.hoverPos, ease)
        // Slight vertical swoop + dramatic nose-up flare brake in the final 40%
        ship.mesh.root.position.y += Math.sin(u * Math.PI) * 3.8
        const flarePitch = u < 0.55 ? -0.14 * (1 - u / 0.55) : Math.sin(((u - 0.55) / 0.45) * Math.PI) * 0.26
        const bankRoll = (1 - u) * 0.22
        ship.mesh.root.rotation.set(flarePitch, ship.approachYaw, bankRoll)
        ship.mesh.searchlightMat.opacity = 0.1 + u * 0.14

        if (!ship.approachAudioPlayed) {
          ship.approachAudioPlayed = true
          fx.audio.qrfGunshipAudio('approach', ship.lz)
        }
        if (u >= 1) {
          ship.phase = 'hover'
          ship.age = 0
          ship.mesh.fastRopes.visible = true
          if (!ship.hoverAudioPlayed) {
            ship.hoverAudioPlayed = true
            fx.audio.qrfGunshipAudio('hover', ship.lz)
          }
        }
      } else if (ship.phase === 'hover') {
        // Low hover (~7.4m above LZ) with rotor wash sandstorm & staggered fast-rope troop drops!
        const hoverBob = Math.sin(ship.age * 3.4) * 0.16
        const swayX = Math.cos(ship.age * 1.9) * 0.22
        const swayZ = Math.sin(ship.age * 2.3) * 0.22
        ship.mesh.root.position.set(
          ship.hoverPos.x + swayX,
          ship.hoverPos.y + hoverBob,
          ship.hoverPos.z + swayZ,
        )
        ship.mesh.root.rotation.set(
          Math.sin(ship.age * 2.1) * 0.04,
          ship.approachYaw + Math.sin(ship.age * 0.8) * 0.08,
          Math.cos(ship.age * 1.7) * 0.04,
        )
        ship.mesh.searchlightMat.opacity = 0.2 + 0.06 * Math.sin(ship.age * 11)

        // Continuous radial desert rotor-wash sand plumes!
        ship.dustAccum += worldDt
        if (ship.dustAccum >= 0.085) {
          ship.dustAccum = 0
          const a = Math.random() * Math.PI * 2
          const rad = 1.6 + Math.random() * 2.4
          _tmpC.set(ship.lz.x + Math.cos(a) * rad, ship.lz.y + 0.25, ship.lz.z + Math.sin(a) * rad)
          fx.smoke(_tmpC, new V(Math.cos(a) * 6.2, 1.1, Math.sin(a) * 6.2), {
            color: 0xd8b282,
            size: 1.45,
            grow: 2.4,
            life: 1.05,
            opacity: 0.42,
            drag: 2.3,
            rise: 0.35,
          })
        }

        // Release fast-roping QRF troopers down the ropes
        let allSpawned = true
        const cosY = Math.cos(ship.mesh.root.rotation.y)
        const sinY = Math.sin(ship.mesh.root.rotation.y)
        for (const tr of ship.troopers) {
          if (!tr.spawned) {
            if (ship.age >= tr.releaseAt) {
              tr.spawned = true
              const [rx, rz] = ROPE_OFFSETS[tr.ropeIdx]
              const wx = ship.mesh.root.position.x + rx * cosY + rz * sinY
              const wz = ship.mesh.root.position.z - rx * sinY + rz * cosY
              // Ensure landing spot is walkable on TacticalNav
              let finalX = wx
              let finalZ = wz
              if (!nav.isWalkable(finalX, finalZ)) {
                finalX = ship.lz.x + (Math.random() - 0.5) * 1.5
                finalZ = ship.lz.z + (Math.random() - 0.5) * 1.5
              }
              const groundY = nav.elevationAt(finalX, finalZ)
              callbacks.onQrfDeploy({
                spawnPos: new V(finalX, groundY, finalZ),
                groundY,
                ropeStartY: ship.mesh.root.position.y - 1.1,
                yaw: ship.approachYaw + Math.PI,
                role: tr.role,
                zone: tr.zone,
              })
            } else {
              allSpawned = false
            }
          }
        }

        const minHover = Math.max(1.55, 0.55 + ship.troopers.length * 0.24)
        if (allSpawned && ship.age >= minHover) {
          ship.phase = 'egress'
          ship.age = 0
          ship.mesh.fastRopes.visible = false
          if (!ship.egressAudioPlayed) {
            ship.egressAudioPlayed = true
            fx.audio.qrfGunshipAudio('egress', ship.lz)
          }
        }
      } else if (ship.phase === 'egress') {
        const dur = 2.6
        const u = Math.min(1, ship.age / dur)
        const accel = u * u
        ship.mesh.root.position.lerpVectors(ship.hoverPos, ship.egressEnd, accel)
        // Smooth yaw turn toward egress heading + nose-down climb acceleration
        const dYaw = Math.atan2(
          Math.sin(ship.egressYaw - ship.approachYaw),
          Math.cos(ship.egressYaw - ship.approachYaw),
        )
        ship.mesh.root.rotation.set(
          -0.24 * Math.min(1, u * 2.2),
          ship.approachYaw + dYaw * smoothstep(Math.min(1, u * 1.7)),
          -0.28 * Math.sin(u * Math.PI),
        )
        ship.mesh.searchlightMat.opacity = Math.max(0, 0.18 * (1 - u * 1.8))
        if (u >= 1) {
          ship.phase = 'idle'
          ship.mesh.root.visible = false
          ship.troopers.length = 0
        }
      }
    }

    // 4. Update Rising Crimson QRF Caller Signal Flare
    if (this.flare.active) {
      this.flare.age += worldDt
      this.flare.vel.y = Math.max(1.6, this.flare.vel.y - worldDt * 4.4)
      this.flare.pos.addScaledVector(this.flare.vel, worldDt)
      const parent = this.flare.core.parent!
      parent.position.copy(this.flare.pos)
      const u = this.flare.age / this.flare.maxAge
      const pulse = (0.85 + 0.3 * Math.sin(this.flare.age * 28)) * Math.max(0, 1 - Math.max(0, u - 0.7) / 0.3)
      this.flare.sprite.scale.setScalar(3.1 * pulse)
      this.flare.smokeAccum += worldDt
      if (this.flare.smokeAccum >= 0.065) {
        this.flare.smokeAccum = 0
        fx.smoke(this.flare.pos, new V((Math.random() - 0.5) * 0.7, 0.85, (Math.random() - 0.5) * 0.7), {
          color: 0xff4632,
          size: 0.65,
          grow: 1.5,
          life: 1.25,
          opacity: 0.54,
          rise: 0.6,
        })
      }
      if (this.flare.age >= this.flare.maxAge) {
        this.cancelQrfFlare()
      }
    }
  }

  dispose() {
    this.clear()
    this.scene.remove(this.root)
    const disposedGeos = new Set<T.BufferGeometry>()
    this.root.traverse((o) => {
      if (
        o instanceof T.Mesh &&
        o.geometry &&
        !o.geometry.userData?.shared &&
        !disposedGeos.has(o.geometry)
      ) {
        disposedGeos.add(o.geometry)
        o.geometry.dispose()
      }
    })
  }
}

export { _up }
