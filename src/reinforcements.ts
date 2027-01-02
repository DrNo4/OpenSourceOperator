import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Vec } from './art'
import { glow, orbitalDropPod, qrfGunship } from './models'
import { createDropPodSonarMaterial } from './shaders'
import type { CoverObstacle } from './ai'
import type { Effects } from './effects'
import type { TacticalNav } from './nav'
import type { BotSpawnSpec } from './sector'
import type { SoldierRole } from './soldier'

export const MAX_DROP_SALVO = 8
export const MAX_POD_POOL = 24
export const MAX_GUNSHIP_POOL = 2
export const MAX_ACTIVE_HARD_LIGHT_PLINTHS = 12
export const FRIENDLY_MISSION_COOLDOWN_SEC = 0
export const FRIENDLY_SANDBOX_DEBOUNCE_SEC = 0
export const POD_COVER_HOLD_SEC = 24.0
export const POD_MIN_COVER_HOLD_SEC = 6.5
export const POD_VACATE_RECLAIM_SEC = 2.0
export const POD_COVER_ID_BASE = 10000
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
  garrisonBaseId?: string
  virtualSquadId?: string
  poiId?: string
  garrisonHome?: Vec
}

export type QrfDeployEvent = {
  spawnPos: Vec
  groundY: number
  ropeStartY: number
  yaw: number
  role: SoldierRole
  zone: NonNullable<BotSpawnSpec['zone']>
  baseId?: string
  raidTargetBaseId?: string
}

export type PodPhase =
  'idle' | 'beacon' | 'reentry' | 'retro' | 'hatch' | 'boost_prep' | 'boost_back' | 'plinth_hold' | 'reclaim'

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
  garrisonBaseId?: string
  virtualSquadId?: string
  poiId?: string
  garrisonHome?: Vec
  entrySoundPlayed: boolean
  boostAudioPlayed: boolean
  shieldAudioPlayed: boolean
  reclaimAudioPlayed: boolean
  impacted: boolean
  deployed: boolean
  trailAccum: number
  dustAccum: number
  cryoVentTimer: number
  cryoAccum: number
  naniteAccum: number
  legDeploy: number
  suspensionAge: number
  heatLevel: number
  pylonDeploy: number
  shieldDeploy: number
  shieldImpactFlash: number
  vacantTimer: number
  reclaimSpeed: number
  capsuleOffsetY: number
  collider?: R.Collider
  coverEntry: CoverObstacle
  sonarMesh: T.Mesh
  sonarMat: T.ShaderMaterial
  sonarAge: number
}

type GunshipPhase = 'idle' | 'approach' | 'hover' | 'egress'

type QrfTrooperOrder = {
  role: SoldierRole
  zone: NonNullable<BotSpawnSpec['zone']>
  baseId?: string
  raidTargetBaseId?: string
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

type QrfPrepBeacon = {
  active: boolean
  progress: number
  age: number
  sparkAccum: number
  pos: Vec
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
const _heatColorHot = new T.Color(0xffbd59)
const _heatColorMid = new T.Color(0xff4a10)
const _heatColorCool = new T.Color(0x6e1004)
const _heatColorTmp = new T.Color()

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

function setPodLegs(mesh: ReturnType<typeof orbitalDropPod>, deploy: number, compress = 0) {
  // deploy 0: stowed flush (+0.04 rad), deploy 1: extended down (+0.56 rad), compress splays further (+0.18 rad)
  const hipAng = 0.04 + deploy * 0.52 + compress * 0.18
  for (let i = 0; i < mesh.legs.length; i++) {
    const leg = mesh.legs[i]
    leg.hipPivot.rotation.z = hipAng
    leg.footPivot.rotation.z = -hipAng * deploy
  }
}

function setPodPylons(mesh: ReturnType<typeof orbitalDropPod>, deploy: number) {
  const d = Math.max(0, Math.min(1, deploy))
  const visible = d > 0.01
  mesh.pylonLeft.visible = visible
  mesh.pylonRight.visible = visible
  const sy = 0.12 + d * 0.88
  const tilt = (1 - d) * 0.24
  mesh.pylonLeft.scale.set(1, sy, 1)
  mesh.pylonRight.scale.set(1, sy, 1)
  mesh.pylonLeft.rotation.z = tilt
  mesh.pylonRight.rotation.z = -tilt
}

function setPlinthShadowCasting(plinthGroup: T.Group, cast: boolean) {
  plinthGroup.traverse((o) => {
    if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial) {
      o.castShadow = cast
    }
  })
}

/**
 * Pooled Friendly Aegis Mk-IV Two-Stage Orbital Drop Pod + Enemy Armored QRF Gunship Controller.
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

  private simTime = 0

  // Live cyan orbital LZ preview reticle (shown while holding [X])
  private previewGroup = new T.Group()
  private previewRing: T.Mesh
  private previewRingMat: T.MeshBasicMaterial
  private previewInnerRing: T.Mesh
  private previewInnerMat: T.MeshBasicMaterial
  private previewBracketGroup = new T.Group()
  private previewBracketMat: T.MeshBasicMaterial
  private previewShaft: T.Mesh
  private previewShaftMat: T.MeshBasicMaterial
  private previewScanRings: T.Mesh[] = []
  private previewPips: T.Group[] = []
  private previewPipMat: T.MeshBasicMaterial
  private previewPodPositions: Vec[] = Array.from({ length: MAX_DROP_SALVO }, () => new V())

  // Active LZ cyan drop beacon (stays lit while pods descend)
  private lzBeaconGroup = new T.Group()
  private lzBeaconShaft: T.Mesh
  private lzBeaconShaftMat: T.MeshBasicMaterial
  private lzBeaconRing: T.Mesh
  private lzBeaconRingMat: T.MeshBasicMaterial
  private lzBeaconScanRings: T.Mesh[] = []
  private lzBeaconFlare: T.Sprite
  private lzBeaconTimer = 0
  private lzBeaconSmokeAccum = 0

  // Pooled Aegis Mk-IV Two-Stage Orbital Drop Pods (up to 8)
  private pods: DropPodSlot[] = []
  private colliderToPod = new Map<number, DropPodSlot>()

  // Pooled Armored QRF Gunships (up to 2)
  private gunships: GunshipSlot[] = []

  // Rising crimson QRF caller signal flare (launched when QRF call commits!)
  private flare: SignalFlare
  // On-caller crimson priming beacon during the pre-launch interceptable QRF windup
  private prepBeacon: QrfPrepBeacon

  constructor(
    private scene: T.Scene,
    private world: R.World,
    private rand: () => number = Math.random,
  ) {
    scene.add(this.root)

    // 1. Live Holographic Orbital Drop Zone Preview Reticle
    this.previewRingMat = new T.MeshBasicMaterial({
      color: new T.Color(0x4cf4ff).multiplyScalar(2.0),
      transparent: true,
      opacity: 0.68,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewRing = new T.Mesh(new T.RingGeometry(3.48, 3.82, 48), this.previewRingMat)
    this.previewRing.rotation.x = -Math.PI / 2
    this.previewRing.position.y = 0.08
    this.previewGroup.add(this.previewRing)

    this.previewInnerMat = new T.MeshBasicMaterial({
      color: new T.Color(0x7af8ff).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.82,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewInnerRing = new T.Mesh(new T.RingGeometry(0.92, 1.16, 32), this.previewInnerMat)
    this.previewInnerRing.rotation.x = -Math.PI / 2
    this.previewInnerRing.position.y = 0.1
    this.previewGroup.add(this.previewInnerRing)

    // 4 rotating corporate orbital lock brackets around LZ perimeter
    this.previewBracketMat = new T.MeshBasicMaterial({
      color: new T.Color(0x96fbff).multiplyScalar(2.3),
      transparent: true,
      opacity: 0.85,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const brkGeo = new T.PlaneGeometry(0.95, 0.16)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const arm = new T.Mesh(brkGeo, this.previewBracketMat)
      arm.rotation.x = -Math.PI / 2
      arm.rotation.z = -a
      arm.position.set(Math.cos(a) * 4.25, 0.11, Math.sin(a) * 4.25)
      this.previewBracketGroup.add(arm)
    }
    this.previewGroup.add(this.previewBracketGroup)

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

    // 3 descending telemetry scan-rings sliding down the orbital targeting beam
    const scanRingGeo = new T.RingGeometry(0.55, 0.78, 24)
    for (let i = 0; i < 3; i++) {
      const sr = new T.Mesh(scanRingGeo, this.previewInnerMat)
      sr.rotation.x = -Math.PI / 2
      sr.position.y = 2 + i * 6
      this.previewGroup.add(sr)
      this.previewScanRings.push(sr)
    }

    // Per-pod pips with forward facing chevron arrow showing hard-light barricade / deploy orientation!
    this.previewPipMat = new T.MeshBasicMaterial({
      color: new T.Color(0x88fbff).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.86,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const pipRingGeo = new T.RingGeometry(0.56, 0.75, 20)
    const pipArrowGeo = new T.ConeGeometry(0.24, 0.44, 3)
    for (let i = 0; i < MAX_DROP_SALVO; i++) {
      const pipGrp = new T.Group()
      const ring = new T.Mesh(pipRingGeo, this.previewPipMat)
      ring.rotation.x = -Math.PI / 2
      pipGrp.add(ring)
      const arrow = new T.Mesh(pipArrowGeo, this.previewPipMat)
      arrow.rotation.x = Math.PI / 2
      arrow.position.set(0, 0.02, 0.96)
      pipGrp.add(arrow)
      pipGrp.visible = false
      this.root.add(pipGrp)
      this.previewPips.push(pipGrp)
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
    for (let i = 0; i < 2; i++) {
      const bsr = new T.Mesh(scanRingGeo, this.lzBeaconRingMat)
      bsr.rotation.x = -Math.PI / 2
      bsr.scale.setScalar(1.6)
      this.lzBeaconGroup.add(bsr)
      this.lzBeaconScanRings.push(bsr)
    }
    this.lzBeaconFlare = glow(this.lzBeaconGroup, 0x56f4ff, 0, 0.55, 0, 3.6)
    this.lzBeaconGroup.add(this.lzBeaconShaft, this.lzBeaconRing)
    this.lzBeaconGroup.visible = false
    this.root.add(this.lzBeaconGroup)

    // 3. Pre-allocated Aegis Mk-IV Two-Stage Orbital Drop Pod Pool
    const sonarGeo = new T.PlaneGeometry(2, 2)
    for (let i = 0; i < MAX_POD_POOL; i++) {
      const podMesh = orbitalDropPod(i)
      podMesh.root.visible = false
      setPodLegs(podMesh, 0)
      setPodPylons(podMesh, 0)
      this.root.add(podMesh.root)

      const sonarMat = createDropPodSonarMaterial()
      const sonarMesh = new T.Mesh(sonarGeo, sonarMat)
      sonarMesh.rotation.x = -Math.PI / 2
      sonarMesh.castShadow = sonarMesh.receiveShadow = false
      sonarMesh.visible = false
      this.root.add(sonarMesh)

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
        boostAudioPlayed: false,
        shieldAudioPlayed: false,
        reclaimAudioPlayed: false,
        impacted: false,
        deployed: false,
        trailAccum: 0,
        dustAccum: 0,
        cryoVentTimer: 0,
        cryoAccum: 0,
        naniteAccum: 0,
        legDeploy: 0,
        suspensionAge: -1,
        heatLevel: 0,
        pylonDeploy: 0,
        shieldDeploy: 0,
        shieldImpactFlash: 0,
        vacantTimer: 0,
        reclaimSpeed: 1,
        capsuleOffsetY: 0,
        coverEntry: {
          id: POD_COVER_ID_BASE + i,
          x: 0,
          z: 0,
          halfW: 0.72,
          halfD: 0.26,
          yaw: 0,
          low: true,
          y: 0,
        },
        sonarMesh,
        sonarMat,
        sonarAge: -1,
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

    // 6. On-Caller Crimson Flare-Prep Beacon (visible during pre-launch intercept window!)
    const prepGroup = new T.Group()
    const prepCore = new T.Mesh(
      new T.SphereGeometry(0.11, 8, 6),
      new T.MeshBasicMaterial({ color: new T.Color(0xff3824).multiplyScalar(2.9), toneMapped: false }),
    )
    prepCore.castShadow = false
    prepGroup.add(prepCore)
    const prepSprite = glow(prepGroup, 0xff2c1a, 0, 0, 0, 1.8)
    prepGroup.visible = false
    this.root.add(prepGroup)
    this.prepBeacon = {
      active: false,
      progress: 0,
      age: 0,
      sparkAccum: 0,
      pos: new V(),
      sprite: prepSprite,
      core: prepCore,
    }
  }

  get hasActiveDropPods(): boolean {
    for (const p of this.pods) {
      if (p.phase === 'beacon' || p.phase === 'reentry' || p.phase === 'retro' || p.phase === 'hatch') {
        return true
      }
    }
    return false
  }

  hasPendingPodsForSquad(squadId: string): boolean {
    for (const p of this.pods) {
      if (p.virtualSquadId === squadId && !p.deployed && p.phase !== 'idle') {
        return true
      }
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

  get activeCoverPlinthCount(): number {
    let n = 0
    for (const p of this.pods) {
      if (p.collider && (p.phase === 'plinth_hold' || (p.phase === 'boost_back' && p.shieldDeploy > 0.2))) {
        n++
      }
    }
    return n
  }

  get pendingFriendlyDeployCount(): number {
    let n = 0
    for (const p of this.pods) {
      if (p.phase !== 'idle' && !p.deployed) n++
    }
    return n
  }

  getPodPhases(): PodPhase[] {
    return this.pods.map((p) => p.phase)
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

  get hasAvailableGunshipSlot(): boolean {
    for (const g of this.gunships) {
      if (g.phase === 'idle' || g.phase === 'egress') return true
    }
    return false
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
      if (p.phase === 'beacon' || p.phase === 'reentry' || p.phase === 'retro' || p.phase === 'hatch') {
        out.push({ x: p.targetPos.x, z: p.targetPos.z, phase: p.phase })
      }
    }
    return out
  }

  /**
   * Look up whether a struck Rapier collider belongs to a landed Aegis drop pod / hard-light cover plinth.
   * Returns `'shield'` if the hard-light energy barrier is active, `'capsule'` if docked armored hull, or `null`.
   */
  lookupPodCollider(collider: R.Collider): 'shield' | 'capsule' | null {
    const pod = this.colliderToPod.get(collider.handle)
    if (!pod) return null
    return pod.shieldDeploy > 0.2 ? 'shield' : 'capsule'
  }

  /**
   * Trigger reactive white-cyan hex-shield impact ripple, sparks, pooled light flash & electric ping
   * when gunfire strikes an active Aegis Hard-Light Cover Plinth!
   */
  registerPodColliderImpact(
    collider: R.Collider,
    hitPt: Vec,
    fx: Effects,
    playAudio = true,
  ): 'shield' | 'capsule' | null {
    const pod = this.colliderToPod.get(collider.handle)
    if (!pod) return null

    if (pod.shieldDeploy > 0.2) {
      // Transform hit point into plinth local space to center the expanding hex ripple right on impact!
      const dx = hitPt.x - pod.targetPos.x
      const dz = hitPt.z - pod.targetPos.z
      const cos = Math.cos(pod.yaw)
      const sin = Math.sin(pod.yaw)
      const lx = dx * cos - dz * sin
      const ly = hitPt.y - pod.groundY
      const u = T.MathUtils.clamp(0.5 + lx / 1.36, 0.06, 0.94)
      const v = T.MathUtils.clamp((ly - 0.22) / 0.84, 0.06, 0.94)
      pod.shieldImpactFlash = 1.0
      pod.mesh.shieldMat.uniforms.uImpactUv.value.set(u, v)
      pod.mesh.shieldMat.uniforms.uImpactFlash.value = 1.0
      fx.burst(hitPt, 0x72fbff, 12, 6.4)
      fx.flashLight(hitPt, 0x52f6ff, 3.6, 4.8, 0.07)
      if (playAudio) fx.audio.dropPodShieldHit(hitPt)
      return 'shield'
    }

    fx.burst(hitPt, 0xd8eef8, 7, 5.2)
    return 'capsule'
  }

  /**
   * Check whether a dynamic pod plinth cover ID (>= POD_COVER_ID_BASE) is still intact & providing hard-light cover.
   */
  isPodCoverIntact(coverId: number): boolean {
    const idx = coverId - POD_COVER_ID_BASE
    if (idx < 0 || idx >= this.pods.length) return false
    const pod = this.pods[idx]
    return (
      !!pod.collider &&
      (pod.phase === 'plinth_hold' || (pod.phase === 'boost_back' && pod.shieldDeploy > 0.35))
    )
  }

  /**
   * Merge active Aegis Hard-Light Cover Plinths into a caller-owned scratch cover list with ZERO allocations.
   * Returns `baseCover` directly when no plinth shields are active.
   */
  fillActiveCoverObstacles(
    baseCover: readonly CoverObstacle[],
    out: CoverObstacle[],
  ): readonly CoverObstacle[] {
    let anyActive = false
    for (let i = 0; i < this.pods.length; i++) {
      const p = this.pods[i]
      if (p.collider && (p.phase === 'plinth_hold' || (p.phase === 'boost_back' && p.shieldDeploy > 0.35))) {
        anyActive = true
        break
      }
    }
    if (!anyActive) return baseCover
    out.length = 0
    for (let i = 0; i < baseCover.length; i++) out.push(baseCover[i])
    for (let i = 0; i < this.pods.length; i++) {
      const p = this.pods[i]
      if (p.collider && (p.phase === 'plinth_hold' || (p.phase === 'boost_back' && p.shieldDeploy > 0.35))) {
        out.push(p.coverEntry)
      }
    }
    return out
  }

  private removePodCollider(pod: DropPodSlot) {
    if (pod.collider) {
      this.colliderToPod.delete(pod.collider.handle)
      try {
        this.world.removeCollider(pod.collider, true)
      } catch {}
      pod.collider = undefined
    }
  }

  private resetPodVisuals(pod: DropPodSlot) {
    pod.mesh.root.visible = false
    pod.mesh.root.rotation.set(0, pod.yaw, 0)
    pod.mesh.plinthGroup.visible = true
    pod.mesh.plinthGroup.position.set(0, 0, 0)
    setPlinthShadowCasting(pod.mesh.plinthGroup, true)
    pod.mesh.capsuleGroup.visible = true
    pod.mesh.capsuleGroup.position.set(0, 0, 0)
    pod.mesh.capsuleGroup.rotation.set(0, 0, 0)
    pod.mesh.doorLeftPivot.rotation.y = 0
    pod.mesh.doorRightPivot.rotation.y = 0
    pod.mesh.reentryShield.visible = false
    pod.mesh.retroGroup.visible = false
    pod.mesh.cabinGlow.visible = false
    pod.mesh.shieldMesh.visible = false
    pod.mesh.plinthGlow.visible = false
    pod.mesh.shieldMat.uniforms.uDeploy.value = 0
    pod.mesh.shieldMat.uniforms.uOpacity.value = 1
    pod.mesh.shieldMat.uniforms.uImpactFlash.value = 0
    pod.mesh.plinthEmitterMat.opacity = 0.95
    pod.mesh.heatShieldMat.emissiveIntensity = 0
    pod.mesh.naniteUniforms.uDissolve.value = 0
    pod.mesh.naniteUniforms.uBaseY.value = pod.groundY
    setPodLegs(pod.mesh, 0, 0)
    setPodPylons(pod.mesh, 0)
    pod.sonarAge = -1
    pod.sonarMesh.visible = false
  }

  hidePreview() {
    this.previewGroup.visible = false
    this.preview.active = false
    this.preview.valid = false
    for (const pip of this.previewPips) pip.visible = false
  }

  clear() {
    this.friendlyCooldown = 0
    this.lzBeaconTimer = 0
    this.lzBeaconGroup.visible = false
    this.hidePreview()
    for (const pod of this.pods) {
      this.removePodCollider(pod)
      pod.phase = 'idle'
      pod.age = 0
      pod.legDeploy = 0
      pod.suspensionAge = -1
      pod.heatLevel = 0
      pod.pylonDeploy = 0
      pod.shieldDeploy = 0
      pod.shieldImpactFlash = 0
      pod.vacantTimer = 0
      pod.capsuleOffsetY = 0
      pod.garrisonBaseId = undefined
      pod.virtualSquadId = undefined
      pod.poiId = undefined
      pod.garrisonHome = undefined
      this.resetPodVisuals(pod)
    }
    this.colliderToPod.clear()
    for (const g of this.gunships) {
      g.phase = 'idle'
      g.age = 0
      g.troopers.length = 0
      g.mesh.root.visible = false
      g.mesh.fastRopes.visible = false
    }
    this.flare.active = false
    if (this.flare.core.parent) this.flare.core.parent.visible = false
    this.clearQrfPrepBeacon()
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
        if (Math.hypot(prev.x - sx, prev.z - sz) < 1.95) return false
      }
      slots.push(new V(sx, nav.elevationAt(sx, sz), sz))
      return true
    }

    if (clampedCount === 1) {
      slots.push(center.clone())
    } else {
      const innerCount = Math.min(4, clampedCount)
      const innerR = innerCount === 2 ? 2.25 : 2.75
      for (let i = 0; i < innerCount; i++) {
        const a = (i / innerCount) * Math.PI * 2 + Math.PI / 4
        if (!tryAddSlot(centerX + Math.cos(a) * innerR, centerZ + Math.sin(a) * innerR)) {
          // Spiral fallback for tight canyons/courtyards
          let placed = false
          for (let r = 1.95; r <= 7.8 && !placed; r += 1.3) {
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
        const outerR = 4.6
        if (!tryAddSlot(centerX + Math.cos(a) * outerR, centerZ + Math.sin(a) * outerR)) {
          let placed = false
          for (let r = 3.2; r <= 9.8 && !placed; r += 1.4) {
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
    faceTarget?: Vec,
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
    this.previewBracketMat.color.setHex(hex).multiplyScalar(2.2)
    this.previewShaftMat.color.setHex(hex).multiplyScalar(1.6)
    this.previewPipMat.color.setHex(hex).multiplyScalar(2.2)
    this.previewRing.rotation.z = time * 0.65
    this.previewBracketGroup.rotation.y = -time * 0.52
    this.previewInnerRing.scale.setScalar(pulse)
    this.previewShaftMat.opacity = 0.18 + 0.08 * Math.sin(time * 5.2)

    // Animate descending orbital telemetry rings along the targeting shaft
    for (let i = 0; i < this.previewScanRings.length; i++) {
      const sr = this.previewScanRings[i]
      const frac = 1 - ((time * 0.55 + i / this.previewScanRings.length) % 1)
      sr.position.y = 0.35 + frac * 18.5
      sr.scale.setScalar(0.55 + (1 - frac) * 0.95)
    }

    const baseYaw =
      faceTarget && Math.hypot(faceTarget.x - layout.center.x, faceTarget.z - layout.center.z) > 0.5
        ? Math.atan2(faceTarget.x - layout.center.x, faceTarget.z - layout.center.z)
        : Math.atan2(layout.center.x - playerPos.x, layout.center.z - playerPos.z)

    for (let i = 0; i < MAX_DROP_SALVO; i++) {
      const pip = this.previewPips[i]
      if (i < layout.slots.length) {
        const sl = layout.slots[i]
        this.previewPodPositions[i].copy(sl)
        pip.position.set(sl.x, sl.y + 0.09, sl.z)
        pip.rotation.y = baseYaw + (i % 2 === 0 ? 1 : -1) * 0.2
        pip.scale.setScalar(0.92 + 0.12 * Math.sin(time * 8 + i * 1.1))
        pip.visible = true
      } else {
        pip.visible = false
      }
    }
  }

  /**
   * Launch an Aegis Mk-IV Two-Stage Orbital Drop Pod salvo for `roles.length` friendly reinforcements!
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
    garrisonBaseId?: string,
    preResolvedLayout?: { valid: boolean; snapped: boolean; center: Vec; slots: Vec[] },
    extra?: { virtualSquadId?: string; poiId?: string; garrisonHome?: Vec },
  ): { ok: boolean; snapped: boolean; center: Vec; count: number } {
    const layout =
      preResolvedLayout ?? this.resolveDropLayout(centerTarget, roles.length, nav, boundsLimit, hasOpenSky)
    if (!layout.valid || layout.slots.length === 0) {
      return { ok: false, snapped: false, center: centerTarget.clone(), count: 0 }
    }

    const deployed = Math.min(roles.length, layout.slots.length, MAX_DROP_SALVO)

    // Gracefully trigger IP-denial nanite reclamation on any existing plinth directly overlapped by the new LZ,
    // plus oldest surplus plinths only when total active hard-light barricades would exceed battlefield budget!
    const triggerFastReclaim = (pod: DropPodSlot, speed: number) => {
      pod.phase = 'reclaim'
      pod.age = 0
      pod.reclaimSpeed = speed
      this.removePodCollider(pod)
      setPlinthShadowCasting(pod.mesh.plinthGroup, false)
    }
    const activePlinths: DropPodSlot[] = []
    for (const pod of this.pods) {
      if (pod.phase !== 'plinth_hold') continue
      let overlapped = false
      for (let i = 0; i < deployed; i++) {
        const sl = layout.slots[i]
        if (Math.hypot(pod.targetPos.x - sl.x, pod.targetPos.z - sl.z) < 2.4) {
          overlapped = true
          break
        }
      }
      if (overlapped) triggerFastReclaim(pod, 2.2)
      else activePlinths.push(pod)
    }
    if (activePlinths.length + deployed > MAX_ACTIVE_HARD_LIGHT_PLINTHS) {
      activePlinths.sort((a, b) => b.age - a.age)
      const excess = activePlinths.length + deployed - MAX_ACTIVE_HARD_LIGHT_PLINTHS
      for (let i = 0; i < excess && i < activePlinths.length; i++) {
        triggerFastReclaim(activePlinths[i], 1.65)
      }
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
        const phaseScore =
          p.phase === 'reclaim'
            ? 4000
            : p.phase === 'plinth_hold'
              ? 3000
              : p.phase === 'boost_back'
                ? 2000
                : p.phase === 'boost_prep'
                  ? 1500
                  : p.deployed
                    ? 1000
                    : 0
        const rank = phaseScore + p.age
        if (rank > bestRank) {
          bestRank = rank
          best = p
        }
      }
      return best ?? this.pods[0]
    }

    for (let i = 0; i < deployed; i++) {
      // Preserve in-flight descending pods across rapid back-to-back drops; recycle idle -> reclaim -> oldest plinth!
      const slot = pickPodSlot()
      usedSlots.add(slot)
      this.removePodCollider(slot)

      const lz = layout.slots[i]
      // Doors & hard-light cover orient toward target/enemy; verify exit spot in front of doors is walkable!
      const yaw = baseYaw + (i % 2 === 0 ? 1 : -1) * 0.2
      let spawnX = lz.x + Math.sin(yaw) * 1.28
      let spawnZ = lz.z + Math.cos(yaw) * 1.28
      if (!nav.isWalkable(spawnX, spawnZ)) {
        let foundExit = false
        for (let k = 0; k < 8; k++) {
          const a = yaw + (k / 8) * Math.PI * 2
          const tx = lz.x + Math.sin(a) * 1.28
          const tz = lz.z + Math.cos(a) * 1.28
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

      // Steep orbital streak from high altitude (offset 17m back so molten-amber trails blaze dramatically across the sky!)
      const entryAngle = baseYaw + Math.PI + (i - (deployed - 1) * 0.5) * 0.14
      slot.startPos.set(lz.x + Math.sin(entryAngle) * 17, lz.y + 94, lz.z + Math.cos(entryAngle) * 17)
      slot.targetPos.set(lz.x, lz.y, lz.z)
      slot.spawnPos.set(spawnX, spawnY, spawnZ)
      slot.groundY = lz.y
      slot.yaw = yaw
      slot.role = roles[i]
      slot.garrisonBaseId = garrisonBaseId
      slot.virtualSquadId = extra?.virtualSquadId
      slot.poiId = extra?.poiId
      slot.garrisonHome = extra?.garrisonHome ? extra.garrisonHome.clone() : undefined
      slot.slotIndex = i
      slot.phase = 'beacon'
      slot.age = 0
      slot.stagger = 0.14 * i
      slot.entrySoundPlayed = false
      slot.boostAudioPlayed = false
      slot.shieldAudioPlayed = false
      slot.reclaimAudioPlayed = false
      slot.impacted = false
      slot.deployed = false
      slot.trailAccum = 0
      slot.dustAccum = 0
      slot.cryoVentTimer = 0
      slot.cryoAccum = 0
      slot.naniteAccum = 0
      slot.legDeploy = 0
      slot.suspensionAge = -1
      slot.heatLevel = 0
      slot.pylonDeploy = 0
      slot.shieldDeploy = 0
      slot.shieldImpactFlash = 0
      slot.vacantTimer = 0
      slot.reclaimSpeed = 1
      slot.capsuleOffsetY = 0
      slot.coverEntry.x = lz.x + Math.sin(yaw) * 0.38
      slot.coverEntry.z = lz.z + Math.cos(yaw) * 0.38
      slot.coverEntry.yaw = yaw
      slot.coverEntry.y = lz.y

      this.resetPodVisuals(slot)
      slot.mesh.root.position.copy(slot.startPos)
      slot.mesh.root.rotation.set(0, yaw, 0)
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

    for (let r = 4; r <= 28; r += 3.5) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2
        const tx = T.MathUtils.clamp(fallbackCenter.x + Math.cos(a) * r, -lim, lim)
        const tz = T.MathUtils.clamp(fallbackCenter.z + Math.sin(a) * r, -lim, lim)
        const cand = new V(tx, nav.elevationAt(tx, tz), tz)
        const tooCloseToOther = !!avoidLzs && avoidLzs.some((al) => Math.hypot(tx - al.x, tz - al.z) < 12)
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
    troopers: readonly {
      role: SoldierRole
      zone?: BotSpawnSpec['zone']
      baseId?: string
      raidTargetBaseId?: string
    }[],
    fx: Effects,
  ): boolean {
    if (troopers.length === 0) return false
    const slot =
      this.gunships.find((g) => g.phase === 'idle') ??
      this.gunships.find((g) => g.phase === 'egress')
    if (!slot) return false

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
      baseId: tr.baseId,
      raidTargetBaseId: tr.raidTargetBaseId,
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

  /** Position & pulse the on-caller crimson flare-priming beacon during the pre-launch intercept window! */
  updateQrfPrepBeacon(origin: Vec, progress01: number) {
    this.prepBeacon.active = true
    this.prepBeacon.progress = T.MathUtils.clamp(progress01, 0, 1)
    this.prepBeacon.pos.set(origin.x, origin.y + 1.48, origin.z)
    const parent = this.prepBeacon.core.parent!
    parent.position.copy(this.prepBeacon.pos)
    parent.visible = true
  }

  /** Clear the pre-launch flare-priming beacon (caller intercepted, aborted, or flare just launched). */
  clearQrfPrepBeacon() {
    this.prepBeacon.active = false
    this.prepBeacon.age = 0
    this.prepBeacon.sparkAccum = 0
    if (this.prepBeacon.core.parent) this.prepBeacon.core.parent.visible = false
  }

  /** Fire a rising crimson signal flare into the sky once the enemy caller commits QRF! */
  launchQrfFlare(origin: Vec, fx: Effects) {
    this.clearQrfPrepBeacon()
    this.flare.active = true
    this.flare.age = 0
    this.flare.maxAge = QRF_CALL_DURATION_SEC + 0.6
    this.flare.pos.set(origin.x, origin.y + 1.5, origin.z)
    this.flare.vel.set((Math.random() - 0.5) * 1.4, 12.2, (Math.random() - 0.5) * 1.4)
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
   * Step all active Orbital Drop Pods, Hard-Light Cover Plinths, Nanite Reclamations, QRF Gunships,
   * LZ beacons, and signal flares (scales cleanly in Bullet Time!).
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
      isCoverZoneOccupied?: (x: number, z: number, radius: number) => boolean
    },
  ) {
    this.simTime += worldDt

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
      for (let i = 0; i < this.lzBeaconScanRings.length; i++) {
        const bsr = this.lzBeaconScanRings[i]
        const frac = 1 - ((this.simTime * 0.9 + i * 0.5) % 1)
        bsr.position.y = 0.5 + frac * 34
        bsr.scale.setScalar(1.1 + (1 - frac) * 1.4)
      }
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

    // 2. Update Aegis Mk-IV Two-Stage Orbital Drop Pods
    for (const pod of this.pods) {
      // Touchdown Holographic Tactical Sonar Pulse Sweep (1.05s, radius 13.5m!)
      if (pod.sonarAge >= 0) {
        pod.sonarAge += worldDt
        const su = pod.sonarAge / 1.05
        if (su >= 1) {
          pod.sonarAge = -1
          pod.sonarMesh.visible = false
        } else {
          pod.sonarMat.uniforms.uProgress.value = su
          pod.sonarMat.uniforms.uTime.value = this.simTime
        }
      }

      if (pod.phase === 'idle') continue
      pod.age += worldDt

      // Shared per-pod live thermal heat-shield cooling, shield shader time/impact decay, & cryo steam vents
      if (pod.heatLevel > 0) {
        pod.heatLevel = Math.max(0, pod.heatLevel - worldDt * 0.18)
        const h = pod.heatLevel
        if (h > 0.5) {
          _heatColorTmp.lerpColors(_heatColorMid, _heatColorHot, (h - 0.5) * 2)
        } else {
          _heatColorTmp.lerpColors(_heatColorCool, _heatColorMid, h * 2)
        }
        pod.mesh.heatShieldMat.emissive.copy(_heatColorTmp)
        pod.mesh.heatShieldMat.emissiveIntensity = h * h * 4.4
      }
      if (pod.shieldImpactFlash > 0) {
        pod.shieldImpactFlash = Math.max(0, pod.shieldImpactFlash - worldDt * 4.6)
        pod.mesh.shieldMat.uniforms.uImpactFlash.value = pod.shieldImpactFlash
      }
      if (pod.mesh.shieldMesh.visible) {
        pod.mesh.shieldMat.uniforms.uTime.value = this.simTime
      }
      if (pod.suspensionAge >= 0) {
        pod.suspensionAge += worldDt
        const su = pod.suspensionAge / 0.3
        if (su >= 1) {
          pod.suspensionAge = -1
          if (pod.phase === 'hatch' || pod.phase === 'boost_prep') {
            pod.mesh.capsuleGroup.position.y = 0
            setPodLegs(pod.mesh, 1, 0)
          }
        } else if (pod.phase === 'hatch' || pod.phase === 'boost_prep') {
          // Damped aerospace landing-gear compression & rebound
          const comp = Math.sin(su * Math.PI) * Math.exp(-su * 1.8)
          pod.mesh.capsuleGroup.position.y = -comp * 0.09
          setPodLegs(pod.mesh, 1, comp)
        }
      }
      if (pod.cryoVentTimer > 0 && (pod.phase === 'hatch' || pod.phase === 'boost_prep')) {
        pod.cryoVentTimer = Math.max(0, pod.cryoVentTimer - worldDt)
        pod.cryoAccum += worldDt
        if (pod.cryoAccum >= 0.065) {
          pod.cryoAccum = 0
          const cosY = Math.cos(pod.yaw)
          const sinY = Math.sin(pod.yaw)
          for (const side of [-1, 1]) {
            const lx = side * 0.62
            const lz = -0.22
            const wx = pod.targetPos.x + lx * cosY + lz * sinY
            const wz = pod.targetPos.z - lx * sinY + lz * cosY
            _tmpA.set(wx, pod.groundY + 1.05, wz)
            const vx = (side * 2.2 * cosY - 0.8 * sinY) * (0.85 + Math.random() * 0.3)
            const vz = (-side * 2.2 * sinY - 0.8 * cosY) * (0.85 + Math.random() * 0.3)
            fx.smoke(_tmpA, new V(vx, 0.8 + Math.random() * 0.5, vz), {
              color: 0xd8f8ff,
              size: 0.42,
              grow: 1.55,
              life: 0.62,
              opacity: 0.38,
              drag: 3.1,
              rise: 0.65,
            })
          }
        }
      }

      // -----------------------------------------------------------------------
      // PHASE 1: BEACON STAGGER
      // -----------------------------------------------------------------------
      if (pod.phase === 'beacon') {
        if (pod.age >= pod.stagger) {
          pod.phase = 'reentry'
          pod.age = 0
          pod.mesh.root.visible = true
          pod.mesh.plinthGroup.visible = true
          pod.mesh.capsuleGroup.visible = true
          pod.mesh.reentryShield.visible = true
          pod.mesh.retroGroup.visible = false
          setPodLegs(pod.mesh, 0, 0)
          setPodPylons(pod.mesh, 0)
          if (!pod.entrySoundPlayed) {
            pod.entrySoundPlayed = true
            fx.audio.dropPodEntry(pod.targetPos)
          }
        }
      }
      // -----------------------------------------------------------------------
      // PHASE 2: MOLTEN-AMBER ATMOSPHERIC RE-ENTRY PLUNGE
      // -----------------------------------------------------------------------
      else if (pod.phase === 'reentry') {
        const dur = 1.12
        const u = Math.min(1, pod.age / dur)
        const ease = u * u * 0.65 + u * 0.35
        const retroY = pod.groundY + 15.8
        _tmpA.set(
          T.MathUtils.lerp(pod.startPos.x, pod.targetPos.x, ease * 0.88),
          T.MathUtils.lerp(pod.startPos.y, retroY, ease),
          T.MathUtils.lerp(pod.startPos.z, pod.targetPos.z, ease * 0.88),
        )
        pod.mesh.root.position.copy(_tmpA)
        const dx = pod.targetPos.x - pod.startPos.x
        const dz = pod.targetPos.z - pod.startPos.z
        pod.mesh.root.rotation.set(-dz * 0.008, pod.yaw, dx * 0.008)

        pod.mesh.reentryMat.uniforms.uTime.value = this.simTime
        pod.mesh.reentryMat.uniforms.uIntensity.value = 0.92 + 0.35 * Math.sin(u * Math.PI)
        pod.mesh.reentryMat.uniforms.uCyanShift.value = Math.max(0, (u - 0.72) / 0.28)
        // Pre-heat ablative heat shield during atmospheric friction!
        pod.heatLevel = Math.max(pod.heatLevel, 0.4 + u * 0.6)

        pod.trailAccum += worldDt
        if (pod.trailAccum >= 0.03) {
          pod.trailAccum = 0
          // Molten-amber plasma sparks + superheated atmospheric smoke wake
          fx.burst(_tmpA, u > 0.8 ? 0x76f4ff : 0xff9a38, 3, 2.8)
          fx.smoke(_tmpA, new V((Math.random() - 0.5) * 1.4, 3.2, (Math.random() - 0.5) * 1.4), {
            color: u > 0.82 ? 0xbef4ff : 0xffcfa0,
            size: 1.05,
            grow: 1.95,
            life: 0.98,
            opacity: 0.44,
            rise: 0.7,
          })
        }
        if (u >= 1) {
          pod.phase = 'retro'
          pod.age = 0
          pod.mesh.reentryShield.visible = false
          pod.mesh.retroGroup.visible = true
          fx.flashLight(_tmpA, 0x6ef6ff, 7.5, 16, 0.22)
        }
      }
      // -----------------------------------------------------------------------
      // PHASE 3: ELECTRIC-CYAN MACH-DIAMOND RETRO-THRUSTER BRAKING + LEG DEPLOY
      // -----------------------------------------------------------------------
      else if (pod.phase === 'retro') {
        const dur = 0.46
        const u = Math.min(1, pod.age / dur)
        const decel = 1 - Math.pow(1 - u, 2.15)
        const startX = T.MathUtils.lerp(pod.startPos.x, pod.targetPos.x, 0.88)
        const startZ = T.MathUtils.lerp(pod.startPos.z, pod.targetPos.z, 0.88)
        _tmpA.set(
          T.MathUtils.lerp(startX, pod.targetPos.x, decel),
          T.MathUtils.lerp(pod.groundY + 15.8, pod.groundY, decel),
          T.MathUtils.lerp(startZ, pod.targetPos.z, decel),
        )
        pod.mesh.root.position.copy(_tmpA)
        pod.mesh.root.rotation.x *= Math.max(0, 1 - worldDt * 9.5)
        pod.mesh.root.rotation.z *= Math.max(0, 1 - worldDt * 9.5)

        // Snap 4 articulated hydraulic landing legs outward & lock down prior to impact!
        pod.legDeploy = smoothstep(Math.min(1, u / 0.42))
        setPodLegs(pod.mesh, pod.legDeploy, 0)

        // Animate custom GLSL Mach-diamond cyan plumes + subtle pulse
        pod.mesh.thrusterMat.uniforms.uTime.value = this.simTime
        pod.mesh.thrusterMat.uniforms.uThrottle.value = 1.05 + 0.25 * (1 - u)
        pod.mesh.retroGroup.scale.set(1, 0.9 + 0.24 * Math.sin(pod.age * 48), 1)

        pod.dustAccum += worldDt
        if (pod.dustAccum >= 0.042) {
          pod.dustAccum = 0
          _tmpB.set(
            pod.targetPos.x + (Math.random() - 0.5) * 1.5,
            pod.groundY + 0.22,
            pod.targetPos.z + (Math.random() - 0.5) * 1.5,
          )
          fx.smoke(_tmpB, new V((Math.random() - 0.5) * 4.8, 1.35, (Math.random() - 0.5) * 4.8), {
            color: 0xd9b384,
            size: 1.15,
            grow: 1.9,
            life: 0.95,
            opacity: 0.46,
            drag: 2.2,
          })
        }

        if (u >= 1) {
          pod.mesh.root.position.set(pod.targetPos.x, pod.groundY, pod.targetPos.z)
          pod.mesh.root.rotation.set(0, pod.yaw, 0)
          pod.mesh.retroGroup.visible = false
          pod.legDeploy = 1
          pod.suspensionAge = 0
          pod.heatLevel = 1.0
          pod.cryoVentTimer = 0.95
          pod.mesh.naniteUniforms.uBaseY.value = pod.groundY
          pod.phase = 'hatch'
          pod.age = 0

          if (!pod.impacted) {
            pod.impacted = true
            // 1. Touchdown Holographic Tactical Sonar Sweep
            pod.sonarMesh.position.set(pod.targetPos.x, pod.groundY + 0.075, pod.targetPos.z)
            pod.sonarMesh.scale.setScalar(13.5)
            pod.sonarMesh.visible = true
            pod.sonarAge = 0
            pod.sonarMat.uniforms.uProgress.value = 0.01

            // 2. Persistent smoldering circular impact scorch decal + pooled flash + debris + dust wall!
            fx.audio.dropPodSlam(pod.targetPos)
            fx.addSurfaceDecal(pod.targetPos, _up, {
              tile: 'blast_crater',
              scaleX: 2.35,
              scaleY: 2.35,
              tint: 0xd0c2b6,
              glow: {
                startColor: 0xff8c2e,
                midColor: 0xa4280a,
                intensity: 1.6,
                duration: 4.8,
                flicker: true,
              },
            })
            _tmpC.set(pod.targetPos.x, pod.groundY + 0.85, pod.targetPos.z)
            fx.flashLight(_tmpC, 0x76f4ff, 8.8, 15, 0.24)
            fx.burst(pod.targetPos, 0xffa84c, 12, 7.2)
            fx.burst(pod.targetPos, 0x8ef4ff, 14, 7.8)
            fx.spawnDebris(pod.targetPos, _up, 0xb88e62, 10, 6.2, 0.95, pod.groundY + 0.03)
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * Math.PI * 2
              _tmpB.set(
                pod.targetPos.x + Math.cos(a) * 1.25,
                pod.groundY + 0.35,
                pod.targetPos.z + Math.sin(a) * 1.25,
              )
              fx.smoke(_tmpB, new V(Math.cos(a) * 5.4, 1.7, Math.sin(a) * 5.4), {
                color: 0xdcb686,
                size: 1.38,
                grow: 2.2,
                life: 1.4,
                opacity: 0.56,
                drag: 2.4,
                rise: 0.5,
              })
            }

            // 3. Register slim oriented crouch-height hard-light cover collider facing enemy threat (+Z)!
            //    Thin 0.44m depth & 1.06m waist-high height eliminates pathing jams while delivering real cover.
            this.removePodCollider(pod)
            const halfYaw = pod.yaw * 0.5
            const colX = pod.targetPos.x + Math.sin(pod.yaw) * 0.38
            const colZ = pod.targetPos.z + Math.cos(pod.yaw) * 0.38
            pod.collider = this.world.createCollider(
              R.ColliderDesc.cuboid(0.68, 0.53, 0.22)
                .setTranslation(colX, pod.groundY + 0.53, colZ)
                .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }),
            )
            this.colliderToPod.set(pod.collider.handle, pod)
            callbacks.onPodImpact({ pos: pod.targetPos.clone(), radius: 2.35 })
          }
        }
      }
      // -----------------------------------------------------------------------
      // PHASE 4: SPLIT-CLAMSHELL BLAST DOORS OPEN + FRIENDLY TROOPER DEPLOY
      // -----------------------------------------------------------------------
      else if (pod.phase === 'hatch') {
        const u = Math.min(1, pod.age / 0.24)
        const openAngle = smoothstep(u) * (Math.PI * 0.62) // ~112 deg clean side swing!
        pod.mesh.doorLeftPivot.rotation.y = -openAngle
        pod.mesh.doorRightPivot.rotation.y = openAngle
        pod.mesh.cabinGlow.visible = u > 0.15
        pod.mesh.cabinGlow.scale.setScalar(1.65 * Math.min(1, u * 1.4))

        if (!pod.deployed && pod.age >= 0.12) {
          pod.deployed = true
          fx.audio.dropPodHatch(pod.targetPos)
          fx.smoke(pod.spawnPos, new V(Math.sin(pod.yaw) * 2.0, 1.1, Math.cos(pod.yaw) * 2.0), {
            color: 0x9ceeff,
            size: 0.72,
            grow: 1.35,
            life: 0.72,
            opacity: 0.36,
          })
          callbacks.onPodDeploy({
            spawnPos: pod.spawnPos.clone(),
            groundY: pod.spawnPos.y,
            yaw: pod.yaw,
            role: pod.role,
            slotIndex: pod.slotIndex,
            garrisonBaseId: pod.garrisonBaseId,
            virtualSquadId: pod.virtualSquadId,
            poiId: pod.poiId,
            garrisonHome: pod.garrisonHome ? pod.garrisonHome.clone() : undefined,
          })
        }
        if (pod.age >= 0.3) {
          pod.phase = 'boost_prep'
          pod.age = 0
        }
      }
      // -----------------------------------------------------------------------
      // PHASE 5: BRIEF HOT-LZ CLEARANCE -> SPLIT DOORS SEAL & THRUSTERS SPOOL UP
      // -----------------------------------------------------------------------
      else if (pod.phase === 'boost_prep') {
        // Hold open ~0.62s so trooper clears cleanly, then snap doors shut & spool boosters!
        if (pod.age < 0.62) {
          const blink = 0.75 + 0.25 * Math.sin(this.simTime * 8 + pod.slotIndex)
          pod.mesh.beaconGlow.scale.setScalar(0.95 * blink)
        } else {
          const closeU = Math.min(1, (pod.age - 0.62) / 0.32)
          const openAngle = (1 - smoothstep(closeU)) * (Math.PI * 0.62)
          pod.mesh.doorLeftPivot.rotation.y = -openAngle
          pod.mesh.doorRightPivot.rotation.y = openAngle
          pod.mesh.cabinGlow.visible = closeU < 0.85
          pod.mesh.cabinGlow.scale.setScalar(1.65 * (1 - closeU))

          // Pre-ignite cyan thruster nozzles & play magnetic unlatch + turbine spool-up audio
          if (!pod.boostAudioPlayed && pod.age >= 0.72) {
            pod.boostAudioPlayed = true
            fx.audio.dropPodBoostBack(pod.targetPos)
          }
          if (pod.age >= 0.82) {
            const spU = Math.min(1, (pod.age - 0.82) / 0.28)
            pod.mesh.retroGroup.visible = true
            pod.mesh.thrusterMat.uniforms.uTime.value = this.simTime
            pod.mesh.thrusterMat.uniforms.uThrottle.value = 0.25 + spU * 0.75
            pod.mesh.retroGroup.scale.set(0.85, 0.35 + spU * 0.65, 0.85)
          }
        }
        if (pod.age >= 1.1) {
          pod.phase = 'boost_back'
          pod.age = 0
          pod.mesh.doorLeftPivot.rotation.y = 0
          pod.mesh.doorRightPivot.rotation.y = 0
          pod.mesh.cabinGlow.visible = false
          pod.mesh.capsuleGroup.position.y = 0
          pod.mesh.retroGroup.visible = true
          // Liftoff flash & tight desert dust ring!
          _tmpC.set(pod.targetPos.x, pod.groundY + 1.1, pod.targetPos.z)
          fx.flashLight(_tmpC, 0x5cf6ff, 7.2, 14, 0.26)
          fx.burst(_tmpC, 0x76f6ff, 12, 6.2)
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2 + 0.3
            _tmpB.set(
              pod.targetPos.x + Math.cos(a) * 0.95,
              pod.groundY + 0.28,
              pod.targetPos.z + Math.sin(a) * 0.95,
            )
            fx.smoke(_tmpB, new V(Math.cos(a) * 4.4, 0.95, Math.sin(a) * 4.4), {
              color: 0xd9b589,
              size: 1.05,
              grow: 1.85,
              life: 1.05,
              opacity: 0.44,
              drag: 2.3,
            })
          }
        }
      }
      // -----------------------------------------------------------------------
      // PHASE 6: TWO-STAGE SEPARATION!
      //   - Upper Reusable Stealth Capsule rockets skyward into orbital recovery!
      //   - Lower Tactical Plinth raises emitter pylons & projects curved Hard-Light Cover!
      // -----------------------------------------------------------------------
      else if (pod.phase === 'boost_back') {
        const dur = 1.48
        const u = Math.min(1, pod.age / dur)
        // Smooth aerospace climb acceleration (hover-clear -> blistering orbital climb to +118m!)
        const climb = Math.pow(u, 2.35) * 118 + u * 5.2
        pod.capsuleOffsetY = climb
        pod.mesh.capsuleGroup.position.set(0, climb, -Math.pow(u, 2.6) * 18)
        // Graceful slight orbital pitch-over as capsule clears atmosphere
        pod.mesh.capsuleGroup.rotation.set(-smoothstep(Math.max(0, (u - 0.18) / 0.82)) * 0.24, 0, 0)

        // Smoothly retract landing legs back into flight stowage right after liftoff!
        pod.legDeploy = 1 - smoothstep(Math.min(1, u / 0.32))
        setPodLegs(pod.mesh, pod.legDeploy, 0)

        // Blazing cyan Mach-diamond boost-back plumes
        pod.mesh.thrusterMat.uniforms.uTime.value = this.simTime
        pod.mesh.thrusterMat.uniforms.uThrottle.value = 1.38 * (1 - Math.max(0, (u - 0.78) / 0.22))
        pod.mesh.retroGroup.scale.set(1.08, 1.15 + 0.28 * Math.sin(pod.age * 54), 1.08)

        pod.trailAccum += worldDt
        if (pod.trailAccum >= 0.04 && u < 0.86) {
          pod.trailAccum = 0
          _tmpA.set(
            pod.targetPos.x - Math.sin(pod.yaw) * Math.pow(u, 2.6) * 18,
            pod.groundY + climb + 0.4,
            pod.targetPos.z - Math.cos(pod.yaw) * Math.pow(u, 2.6) * 18,
          )
          fx.smoke(_tmpA, new V((Math.random() - 0.5) * 1.4, -2.4, (Math.random() - 0.5) * 1.4), {
            color: 0xc2f6ff,
            size: 0.92,
            grow: 1.85,
            life: 0.95,
            opacity: 0.38,
            rise: 0.4,
          })
        }

        // Simultaneously deploy Lower Plinth's twin hard-light emitter pylons & curved ballistic shield once capsule clears!
        if (pod.age >= 0.16) {
          if (!pod.shieldAudioPlayed) {
            pod.shieldAudioPlayed = true
            fx.audio.dropPodShieldDeploy(pod.targetPos)
          }
          pod.pylonDeploy = smoothstep(Math.min(1, (pod.age - 0.16) / 0.32))
          setPodPylons(pod.mesh, pod.pylonDeploy)

          const sU = smoothstep(Math.min(1, Math.max(0, (pod.age - 0.26) / 0.42)))
          pod.shieldDeploy = sU
          pod.mesh.shieldMesh.visible = sU > 0.01
          pod.mesh.shieldMat.uniforms.uDeploy.value = sU
          pod.mesh.shieldMat.uniforms.uOpacity.value = 1
          pod.mesh.plinthGlow.visible = sU > 0.1
          pod.mesh.plinthGlow.scale.setScalar(1.35 * sU)
        }

        if (u >= 1) {
          pod.mesh.capsuleGroup.visible = false
          pod.mesh.retroGroup.visible = false
          pod.pylonDeploy = 1
          pod.shieldDeploy = 1
          setPodPylons(pod.mesh, 1)
          pod.mesh.shieldMesh.visible = true
          pod.mesh.shieldMat.uniforms.uDeploy.value = 1
          pod.mesh.plinthGlow.visible = true
          pod.phase = 'plinth_hold'
          pod.age = 0
          pod.vacantTimer = 0
        }
      }
      // -----------------------------------------------------------------------
      // PHASE 7: SMART LOW HARD-LIGHT COVER PLINTH HOLD (with Adaptive Early Reclamation!)
      // -----------------------------------------------------------------------
      else if (pod.phase === 'plinth_hold') {
        const pulse = 0.84 + 0.16 * Math.sin(this.simTime * 4.4 + pod.slotIndex)
        pod.mesh.plinthGlow.scale.setScalar(1.3 * pulse)

        // Smart corporate LZ hygiene: once guaranteed min hold passes, if squad & player have pushed away, reclaim early!
        if (pod.age >= POD_MIN_COVER_HOLD_SEC && callbacks.isCoverZoneOccupied) {
          const occupied = callbacks.isCoverZoneOccupied(pod.targetPos.x, pod.targetPos.z, 7.0)
          if (occupied) {
            pod.vacantTimer = 0
          } else {
            pod.vacantTimer += worldDt
          }
        }

        if (pod.age >= POD_COVER_HOLD_SEC || pod.vacantTimer >= POD_VACATE_RECLAIM_SEC) {
          pod.phase = 'reclaim'
          pod.age = 0
          pod.reclaimSpeed = 1
          this.removePodCollider(pod)
          setPlinthShadowCasting(pod.mesh.plinthGroup, false)
        }
      }
      // -----------------------------------------------------------------------
      // PHASE 8: AEGIS IP-DENIAL NANITE RECLAMATION (GLSL hex-grid dissolve + rising nanite swarm!)
      // -----------------------------------------------------------------------
      else if (pod.phase === 'reclaim') {
        if (!pod.reclaimAudioPlayed) {
          pod.reclaimAudioPlayed = true
          fx.audio.dropPodReclaim(pod.targetPos)
        }
        const scaledAge = pod.age * pod.reclaimSpeed
        // 0..0.28s: collapse hard-light shield cleanly downward & dim emitters
        const shieldDown = Math.min(1, scaledAge / 0.28)
        pod.shieldDeploy = Math.max(0, 1 - smoothstep(shieldDown))
        pod.mesh.shieldMat.uniforms.uDeploy.value = pod.shieldDeploy
        pod.mesh.shieldMat.uniforms.uOpacity.value = pod.shieldDeploy
        pod.mesh.shieldMesh.visible = pod.shieldDeploy > 0.01
        pod.mesh.plinthGlow.visible = pod.shieldDeploy > 0.05
        pod.mesh.plinthGlow.scale.setScalar(1.25 * pod.shieldDeploy)
        pod.mesh.plinthEmitterMat.opacity = Math.max(0, 1 - scaledAge / 0.45)

        // 0.14..1.34s: sweep unified-height glowing cyan hex-grid nanite dissolve down the armored plinth!
        const disU = Math.max(0, Math.min(1, (scaledAge - 0.14) / 1.2))
        pod.mesh.naniteUniforms.uDissolve.value = disU
        pod.mesh.naniteUniforms.uTime.value = this.simTime
        pod.mesh.naniteUniforms.uBaseY.value = pod.groundY

        // Emit streams of shimmering cyan nanite motes & ionized vapor lifting skyward!
        pod.naniteAccum += worldDt * pod.reclaimSpeed
        if (pod.naniteAccum >= 0.055 && disU > 0.02 && disU < 0.96) {
          pod.naniteAccum = 0
          const scanY = pod.groundY + (1 - disU) * 0.92 + 0.06
          const ang = Math.random() * Math.PI * 2
          const rad = 0.25 + Math.random() * 0.52
          _tmpA.set(pod.targetPos.x + Math.cos(ang) * rad, scanY, pod.targetPos.z + Math.sin(ang) * rad)
          fx.burst(_tmpA, 0x62f8ff, 3, 2.2)
          fx.smoke(
            _tmpA,
            new V((Math.random() - 0.5) * 0.55, 2.8 + Math.random() * 1.4, (Math.random() - 0.5) * 0.55),
            {
              color: 0x6cf6ff,
              size: 0.34,
              grow: 0.85,
              life: 0.78,
              opacity: 0.42,
              drag: 1.2,
              rise: 1.9,
            },
          )
        }

        if (disU >= 1) {
          pod.phase = 'idle'
          pod.age = 0
          this.resetPodVisuals(pod)
        }
      }
    }

    // 3. Update Armored QRF Gunships
    for (const ship of this.gunships) {
      if (ship.phase === 'idle') continue
      ship.age += worldDt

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
              let finalX = wx
              let finalZ = wz
              if (!nav.isWalkable(finalX, finalZ)) {
                finalX = ship.lz.x + (this.rand() - 0.5) * 1.5
                finalZ = ship.lz.z + (this.rand() - 0.5) * 1.5
              }
              const groundY = nav.elevationAt(finalX, finalZ)
              callbacks.onQrfDeploy({
                spawnPos: new V(finalX, groundY, finalZ),
                groundY,
                ropeStartY: ship.mesh.root.position.y - 1.1,
                yaw: ship.approachYaw + Math.PI,
                role: tr.role,
                zone: tr.zone,
                baseId: tr.baseId,
                raidTargetBaseId: tr.raidTargetBaseId,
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

    // 4. Update On-Caller Crimson Flare-Prep Beacon (pulsing faster as flare launch nears!)
    if (this.prepBeacon.active) {
      this.prepBeacon.age += worldDt
      const freq = 10 + this.prepBeacon.progress * 26
      const pulse = 0.65 + 0.45 * Math.sin(this.prepBeacon.age * freq)
      const growth = 0.72 + this.prepBeacon.progress * 0.75
      this.prepBeacon.sprite.scale.setScalar(1.9 * growth * pulse)
      this.prepBeacon.core.scale.setScalar(0.8 + this.prepBeacon.progress * 0.55)
      this.prepBeacon.sparkAccum += worldDt
      if (this.prepBeacon.sparkAccum >= 0.16) {
        this.prepBeacon.sparkAccum = 0
        fx.smoke(this.prepBeacon.pos, new V((Math.random() - 0.5) * 0.5, 1.35, (Math.random() - 0.5) * 0.5), {
          color: 0xff4632,
          size: 0.28,
          grow: 0.65,
          life: 0.55,
          opacity: 0.45,
          rise: 0.8,
        })
      }
    }

    // 5. Update Rising Crimson QRF Caller Signal Flare (stays burning in the sky until burnout!)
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
    const disposedMats = new Set<T.Material>()
    const disposeOwnedMat = (mat: T.Material | null | undefined) => {
      if (mat && !disposedMats.has(mat)) {
        disposedMats.add(mat)
        mat.dispose()
      }
    }
    disposeOwnedMat(this.previewRingMat)
    disposeOwnedMat(this.previewInnerMat)
    disposeOwnedMat(this.previewBracketMat)
    disposeOwnedMat(this.previewShaftMat)
    disposeOwnedMat(this.previewPipMat)
    disposeOwnedMat(this.lzBeaconShaftMat)
    disposeOwnedMat(this.lzBeaconRingMat)
    disposeOwnedMat(this.flare.core.material as T.Material)
    disposeOwnedMat(this.prepBeacon.core.material as T.Material)
    for (const p of this.pods) {
      for (const m of p.mesh.ownedMaterials) disposeOwnedMat(m)
      disposeOwnedMat(p.sonarMat)
    }
    for (const g of this.gunships) {
      for (const m of g.mesh.ownedMaterials) disposeOwnedMat(m)
    }
  }
}

export { _up }
