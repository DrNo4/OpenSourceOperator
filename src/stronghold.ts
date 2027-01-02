import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import {
  V,
  bake,
  box,
  cylinder,
  decal,
  freezeStatic,
  glass,
  group,
  label,
  lit,
  metal,
  polymer,
  surface,
  texture,
  type Vec,
} from './art'
import type { Effects } from './effects'
import type { WeaponImpactKind } from './impacts'
import type { SoldierTeam } from './soldier'

const DEFAULT_GROUPS = 0xffffffff >>> 0

export type SubsystemKind = 'aa_radar' | 'comms' | 'power' | 'core' | 'harvester'
export type SubsystemState = 'intact' | 'damaged' | 'destroyed' | 'captured'
export type BaseOwnership = 'hostile' | 'friendly' | 'destroyed'

export type SubsystemSpec = {
  id: string
  baseId?: string
  kind: SubsystemKind
  label: string
  shortLabel: string
  pos: Vec
  yaw?: number
  maxHp: number
  /** Airspace jamming umbrella radius in meters (only for 'aa_radar'). */
  aaRadius?: number
  /** Optional umbrella center override (defaults to subsystem pos). */
  aaCenter?: Vec
  /** Power group ID linked to turrets (default 'main'). */
  powerGroup?: string
  /** Optional starting owner (e.g. 'friendly' for Home FOB Omnimatter Harvester). */
  initialOwner?: 'hostile' | 'friendly'
  /** Passive Omnimatter/min output while friendly & intact (for 'harvester'). */
  omRate?: number
  /** Subterranean Seed-Core self-reconstitution duration in seconds (for 'harvester'). */
  selfRepairSec?: number
  /** Immediate Omnimatter salvage burst when hostile harvester is breached. */
  salvageOm?: number
}

export type TurretSpec = {
  id: string
  baseId?: string
  label: string
  pos: Vec
  yaw: number
  maxHp?: number
  range?: number
  powerGroup?: string
  mountType?: 'tripod' | 'bunker'
}

export type SubsystemHitResult = {
  id: string
  baseId?: string
  kind: SubsystemKind
  label: string
  hp: number
  maxHp: number
  prevState: SubsystemState
  state: SubsystemState
  justDamaged: boolean
  justDestroyed: boolean
  worldCenter: Vec
}

export type TurretHitResult = {
  id: string
  baseId?: string
  label: string
  hp: number
  maxHp: number
  critical: boolean
  empStunned: boolean
  justDestroyed: boolean
  worldCenter: Vec
}

export type TurretTargetCandidate = {
  isPlayer: boolean
  botIndex: number
  team: SoldierTeam
  pos: Vec
  aimPos: Vec
}

export type TurretShotEvent = {
  turretId: string
  team: SoldierTeam
  origin: Vec
  targetPos: Vec
  dir: Vec
  targetIsPlayer: boolean
  targetBotIndex: number
  damage: number
}

export type SubsystemNode = {
  id: string
  baseId?: string
  kind: SubsystemKind
  label: string
  shortLabel: string
  pos: Vec
  worldCenter: Vec
  yaw: number
  hp: number
  maxHp: number
  state: SubsystemState
  aaRadius: number
  aaCenter: Vec
  powerGroup: string
  root: T.Group
  intactGroup: T.Group
  ruinGroup: T.Group
  colliders: R.Collider[]
  hitRadius: number
  height: number
  spinParts: T.Object3D[]
  statusMat: T.MeshBasicMaterial
  accentMat?: T.MeshBasicMaterial
  screenTex?: T.CanvasTexture
  screenCtx?: CanvasRenderingContext2D
  screenMat?: T.MeshBasicMaterial
  holoGroup?: T.Group
  holoRing1?: T.Mesh
  holoRing2?: T.Mesh
  ringMat?: T.MeshBasicMaterial
  smokeAccum: number
  warnedDamaged: boolean
  streamedActive: boolean
  captureState: 'idle' | 'capturing' | 'paused' | 'captured' | 'destroyed'
  captureProgress: number
  lastDrawnPct: number
  initialOwner: 'hostile' | 'friendly'
  owner: BaseOwnership
  omRate: number
  salvageOm: number
  selfRepairDuration: number
  selfRepairElapsed: number
  selfRepairBlocked: boolean
  harvesterBeam?: T.Mesh
  harvesterBeamMat?: T.MeshBasicMaterial
  harvesterHolo?: T.Mesh
  harvesterHoloMat?: T.MeshBasicMaterial
  seedCoreMat?: T.MeshBasicMaterial
}

export type SentryTurret = {
  id: string
  baseId?: string
  label: string
  pos: Vec
  worldCenter: Vec
  baseYaw: number
  yaw: number
  pitch: number
  hp: number
  maxHp: number
  range: number
  powerGroup: string
  team: SoldierTeam
  powered: boolean
  destroyed: boolean
  streamedActive: boolean
  empTimer: number
  lockTimer: number
  burstLeft: number
  fireCooldown: number
  recoil: number
  targetKey: string
  root: T.Group
  intactGroup: T.Group
  ruinGroup: T.Group
  headPivot: T.Group
  gunPivot: T.Group
  barrels: T.Group
  eyeMat: T.MeshBasicMaterial
  laserBeam: T.Mesh
  laserMat: T.MeshBasicMaterial
  bodyCollider: R.Collider
  eyeCollider: R.Collider
  smokeAccum: number
  scanPhase: number
}

const sSteel = metal(0x28323c, 0.36, 0.8)
const sTrim = metal(0x525e6a, 0.4, 0.72)
const sGalv = metal(0x88929a, 0.34, 0.84)
const sDark = polymer(0x161d25, 0.56, 0.14)
const sCharred = polymer(0x171413, 0.92, 0.08)
const sGold = metal(0xd4a438, 0.32, 0.78)
const sCopper = metal(0xb86a32, 0.36, 0.82)
const sCrimson = polymer(0xc83422, 0.44, 0.14)
const sGlass = glass(0x56d4ff, 0.28, 0.06, 1.8)

let _hazardStripes: T.MeshStandardMaterial | null = null
let _concreteMat: T.MeshStandardMaterial | null = null

function getStrongholdSharedMats() {
  if (!_hazardStripes) {
    _hazardStripes = new T.MeshStandardMaterial({
      map: texture(512, 64, (c) => {
        c.fillStyle = '#1b1d20'
        c.fillRect(0, 0, 512, 64)
        c.transform(1, 0, -0.65, 1, 0, 0)
        c.fillStyle = '#e89c1c'
        for (let i = 0; i <= 8; i++) c.fillRect(i * 64, 0, 32, 64)
      }),
      roughness: 0.62,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  }
  if (!_concreteMat) {
    _concreteMat = surface(0x727880, 'stone', 2, 2)
  }
  return { stripes: _hazardStripes, concrete: _concreteMat }
}

export function resolveHardwareDamage(weapon: WeaponImpactKind, dist: number, isBlast = false): number {
  switch (weapon) {
    case 'm90':
      return 125
    case 'singularity':
      return 260
    case 'k50':
      return 68
    case 'bolter':
      return isBlast ? 78 : 56
    case 'sr01':
      return 58
    case 'p42':
      return 28
    case 'sg12':
      return dist < 10 ? 24 : 10
    case 'vx07':
      return 16
    case 'x4':
      return 16
    case 'arc':
      return 44
    case 'saber':
    case 'katana':
      return 52
    case 'breacher':
      return 74
    case 'he_grenade':
      return 280
    case 'grenade':
      return 165
    case 'frag_shrapnel':
      return 22
    case 'blunt_prop':
      return 32
    default:
      return 20
  }
}

const _tmpA = new V()
const _tmpB = new V()
const _tmpDir = new V()
const _up = new V(0, 1, 0)
const _quat = new T.Quaternion()
const _euler = new T.Euler(0, 0, 0, 'YXZ')

/**
 * Reusable Open-World Stronghold Infrastructure & Automated Defense System.
 * Owns destructible subsystems (AA Radar, Comms Tower, Power Generator, fragile Command Core)
 * and destructible/capturable Automated Sentry Turrets under a single Three.js root.
 * Designed to scale seamlessly from Sector 04 (Redrock Basin) to future Multi-POI maps.
 */
export class StrongholdSystem {
  root = new T.Group()
  ownership: BaseOwnership = 'hostile'
  turretHardenedBonus = false
  readonly subsystems: SubsystemNode[] = []
  readonly turrets: SentryTurret[] = []
  private subsystemByHandle = new Map<number, SubsystemNode>()
  private turretByHandle = new Map<number, { turret: SentryTurret; isEye: boolean }>()
  private ownedGeos: T.BufferGeometry[] = []
  private ownedMats: T.Material[] = []
  private _inRangeCands: { c: TurretTargetCandidate; d: number; idx: number }[] = []
  private _reconstitutedOut: SubsystemNode[] = []
  private disruptedBases = new Map<string, number>()

  constructor(
    parent: T.Object3D,
    private world: R.World,
    subsystemSpecs: readonly SubsystemSpec[],
    turretSpecs: readonly TurretSpec[],
  ) {
    parent.add(this.root)
    for (const spec of subsystemSpecs) {
      this.buildSubsystem(spec)
    }
    for (let i = 0; i < turretSpecs.length; i++) {
      this.buildTurret(turretSpecs[i], i)
    }
    // Stronghold subsystems & turrets manage their own intact -> grounded-wreckage collapse models;
    // mark every mesh noCarve so HE/Nova CSG spheres NEVER leave floating midair radar/tower scraps!
    this.root.traverse((obj) => {
      obj.userData.noCarve = true
    })
  }

  private trackGeo<G extends T.BufferGeometry>(g: G): G {
    this.ownedGeos.push(g)
    return g
  }

  private trackMat<M extends T.Material>(m: M): M {
    this.ownedMats.push(m)
    return m
  }

  private addBoxCollider(
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    yaw = 0,
  ): R.Collider {
    const desc = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z)
    if (yaw !== 0) {
      desc.setRotation(new T.Quaternion().setFromAxisAngle(_up, yaw))
    }
    desc.setCollisionGroups(DEFAULT_GROUPS).setSolverGroups(DEFAULT_GROUPS)
    return this.world.createCollider(desc)
  }

  private buildSubsystem(spec: SubsystemSpec) {
    const { stripes, concrete } = getStrongholdSharedMats()
    const yaw = spec.yaw ?? 0
    const subRoot = group(this.root, spec.pos.x, spec.pos.y, spec.pos.z)
    subRoot.rotation.y = yaw
    const intactGroup = group(subRoot)
    const ruinGroup = group(subRoot)
    ruinGroup.visible = false

    const statusMat = this.trackMat(lit(spec.kind === 'core' ? 0x56e8ff : 0xff4632, 2.4))
    let accentMat: T.MeshBasicMaterial | undefined
    const spinParts: T.Object3D[] = []
    const colliders: R.Collider[] = []
    let hitRadius = 2.6
    let height = 3.2
    let centerY = 1.8

    let screenTex: T.CanvasTexture | undefined
    let screenCtx: CanvasRenderingContext2D | undefined
    let screenMat: T.MeshBasicMaterial | undefined
    let holoGroup: T.Group | undefined
    let holoRing1: T.Mesh | undefined
    let holoRing2: T.Mesh | undefined
    let ringMat: T.MeshBasicMaterial | undefined
    let harvesterBeam: T.Mesh | undefined
    let harvesterBeamMat: T.MeshBasicMaterial | undefined
    let harvesterHolo: T.Mesh | undefined
    let harvesterHoloMat: T.MeshBasicMaterial | undefined
    let seedCoreMat: T.MeshBasicMaterial | undefined

    if (spec.kind === 'harvester') {
      hitRadius = 2.8
      height = 7.4
      centerY = 3.2
      const startFriendly = spec.initialOwner === 'friendly'
      statusMat.color.setHex(startFriendly ? 0x4cf4ff : 0xff5a2c).multiplyScalar(2.4)
      accentMat = this.trackMat(lit(startFriendly ? 0x7ef8ff : 0xffaa38, 2.4))

      const stat = group(intactGroup)
      // Armored octagonal extraction pad & crust-bore collar
      cylinder(stat, concrete, 0, 0.24, 0, 3.05, 0.48, 8)
      cylinder(stat, sSteel, 0, 0.56, 0, 2.25, 0.26, 8)
      cylinder(stat, sDark, 0, 0.78, 0, 1.48, 0.28, 12)
      decal(stat, stripes, 0, 0.34, 2.75, 2.4, 0.22)
      label(stat, 'OMNI  HARVESTER', '#7ef4ff', 0, 0.96, 1.85, 2.9, 0.42)
      // 3 angled heavy industrial derrick pylons framing the Omnimatter synthesis column
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + Math.PI / 6
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        const leg = box(stat, sSteel, ca * 1.48, 3.35, sa * 1.48, 0.36, 5.6, 0.44)
        leg.rotation.y = -a
        leg.rotation.z = 0.14
        const foot = box(stat, sDark, ca * 1.95, 0.88, sa * 1.95, 0.72, 0.72, 0.72)
        foot.rotation.y = -a
        const brace = box(stat, sTrim, ca * 1.15, 5.85, sa * 1.15, 0.26, 0.95, 0.32)
        brace.rotation.y = -a
        brace.rotation.z = -0.32
      }
      // Crown collector manifold & translucent containment cylinder
      cylinder(stat, sDark, 0, 6.28, 0, 1.12, 0.52, 12)
      cylinder(stat, sTrim, 0, 6.66, 0, 0.82, 0.28, 12)
      cylinder(stat, sGlass, 0, 3.45, 0, 0.74, 4.9, 16)
      cylinder(stat, sGold, 0, 1.04, 0, 0.84, 0.12, 16)
      cylinder(stat, sGold, 0, 5.88, 0, 0.84, 0.12, 16)
      bake(stat)
      freezeStatic(stat)

      // Pulsing crust-bore plasma extraction beam + core crystal column
      harvesterBeamMat = this.trackMat(
        new T.MeshBasicMaterial({
          color: new T.Color(startFriendly ? 0x4cf4ff : 0xff5a2c).multiplyScalar(2.6),
          transparent: true,
          opacity: 0.76,
          blending: T.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      harvesterBeam = new T.Mesh(this.trackGeo(new T.CylinderGeometry(0.28, 0.52, 5.4, 14, 1, true)), harvesterBeamMat)
      harvesterBeam.position.set(0, 3.25, 0)
      harvesterBeam.castShadow = false
      harvesterBeam.userData.noCarve = true
      intactGroup.add(harvesterBeam)

      // Dual counter-spinning magnetic collector rings orbiting the glass column
      const ringA = group(intactGroup, 0, 2.55, 0)
      const rMeshA = new T.Mesh(this.trackGeo(new T.TorusGeometry(1.16, 0.085, 8, 24)), sTrim)
      rMeshA.rotation.x = Math.PI / 2
      ringA.add(rMeshA)
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2
        box(ringA, statusMat, Math.cos(a) * 1.16, 0, Math.sin(a) * 1.16, 0.18, 0.16, 0.18).castShadow = false
      }
      const ringB = group(intactGroup, 0, 4.45, 0)
      const rMeshB = new T.Mesh(this.trackGeo(new T.TorusGeometry(1.06, 0.075, 8, 24)), sGalv)
      rMeshB.rotation.x = Math.PI / 2
      ringB.add(rMeshB)
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4
        box(ringB, accentMat, Math.cos(a) * 1.06, 0, Math.sin(a) * 1.06, 0.16, 0.14, 0.16).castShadow = false
      }
      spinParts.push(ringA, ringB)

      // Top status spire beacon
      box(intactGroup, statusMat, 0, 7.12, 0, 0.34, 0.42, 0.34).castShadow = false

      // Ruined Harvester + Protected Subterranean Seed Core + Wireframe Self-Reconstitution Shimmer!
      const ruin = group(ruinGroup)
      cylinder(ruin, concrete, 0, 0.24, 0, 3.05, 0.48, 8)
      cylinder(ruin, sCharred, 0, 0.56, 0, 1.95, 0.26, 8)
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + 0.3
        const stub = box(ruin, sCharred, Math.cos(a) * 1.55, 0.85, Math.sin(a) * 1.55, 0.34, 1.35, 0.42)
        stub.rotation.set(0.38, -a, -0.52)
      }
      bake(ruin)
      freezeStatic(ruin)

      seedCoreMat = this.trackMat(lit(startFriendly ? 0x4cf4ff : 0xff7838, 2.2))
      const seedCoreMesh = cylinder(ruinGroup, seedCoreMat, 0, 0.72, 0, 0.68, 0.18, 12)
      seedCoreMesh.castShadow = false
      harvesterHoloMat = this.trackMat(
        new T.MeshBasicMaterial({
          color: startFriendly ? 0x4cf4ff : 0xff7838,
          transparent: true,
          opacity: 0.22,
          wireframe: true,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      harvesterHolo = new T.Mesh(this.trackGeo(new T.CylinderGeometry(0.95, 1.55, 5.6, 12, 4, true)), harvesterHoloMat)
      harvesterHolo.position.set(0, 0.8, 0)
      harvesterHolo.scale.set(1, 0.05, 1)
      harvesterHolo.visible = false
      harvesterHolo.userData.noCarve = true
      ruinGroup.add(harvesterHolo)

      colliders.push(
        this.addBoxCollider(spec.pos.x, spec.pos.y + 1.5, spec.pos.z, 1.85, 1.5, 1.85, yaw),
        this.addBoxCollider(spec.pos.x, spec.pos.y + 4.8, spec.pos.z, 1.25, 1.9, 1.25, yaw),
      )
    } else if (spec.kind === 'aa_radar') {
      hitRadius = 3.4
      height = 6.2
      centerY = 2.9
      const stat = group(intactGroup)
      // Armored octagonal plinth + electronics bunker base
      box(stat, concrete, 0, 0.45, 0, 4.4, 0.9, 4.4)
      box(stat, sSteel, 0, 1.35, 0, 3.0, 1.0, 3.0, 0.04)
      decal(stat, stripes, 0, 0.62, 2.22, 4.1, 0.24)
      decal(stat, stripes, 0, 0.62, -2.22, 4.1, 0.24)
      label(stat, 'AA  RADAR', '#ffae62', 0, 1.45, 1.54, 2.6, 0.42)
      cylinder(stat, sTrim, 0, 2.35, 0, 0.62, 1.15, 12)
      bake(stat)
      freezeStatic(stat)

      // Rotating armored phased-array radar turntable
      const rotor = group(intactGroup, 0, 3.15, 0)
      box(rotor, sDark, 0, 0.25, 0, 1.4, 0.65, 1.1, 0.03)
      const dish = group(rotor, 0, 1.35, 0.15)
      dish.rotation.x = -0.34
      box(dish, sGalv, 0, 0, 0, 4.6, 1.95, 0.18)
      for (let i = -2; i <= 2; i++) {
        box(dish, sSteel, i * 0.95, 0, 0.14, 0.12, 2.0, 0.22)
      }
      box(dish, sCrimson, 0, 0.92, 0.15, 4.6, 0.18, 0.12)
      box(dish, sCrimson, 0, -0.92, 0.15, 4.6, 0.18, 0.12)
      // Central emitter feed horn + glowing transmitter
      box(dish, sSteel, 0, 0, 0.72, 0.18, 0.18, 1.1)
      box(dish, statusMat, 0, 0, 1.32, 0.42, 0.42, 0.26)
      // Aviation strobe beacon atop mast
      cylinder(rotor, sTrim, 0, 2.7, -0.3, 0.06, 1.6, 8)
      const strobe = box(rotor, statusMat, 0, 3.55, -0.3, 0.26, 0.24, 0.26)
      strobe.castShadow = false
      spinParts.push(rotor)

      // Ruined radar wreckage (cleanly grounded on concrete plinth, zero floating pieces!)
      const ruin = group(ruinGroup)
      box(ruin, concrete, 0, 0.35, 0, 4.3, 0.7, 4.3)
      box(ruin, sCharred, 0, 0.95, 0, 2.7, 0.65, 2.7)
      const fallenDish = box(ruin, sCharred, 0.85, 0.86, 0.55, 3.4, 0.22, 1.5)
      fallenDish.rotation.set(0.28, 0.55, -0.34)
      box(ruin, sTrim, -0.7, 1.15, -0.3, 0.22, 0.9, 0.22).rotation.z = 0.42
      bake(ruin)
      freezeStatic(ruin)

      colliders.push(
        this.addBoxCollider(spec.pos.x, spec.pos.y + 1.4, spec.pos.z, 2.1, 1.4, 2.1, yaw),
        this.addBoxCollider(spec.pos.x, spec.pos.y + 4.0, spec.pos.z, 2.2, 1.5, 1.6, yaw),
      )
    } else if (spec.kind === 'comms') {
      hitRadius = 2.8
      height = 11.2
      centerY = 3.2
      const stat = group(intactGroup)
      // Radio relay cabin + lattice mast (10.5m tall landmark!)
      box(stat, concrete, 0, 0.25, 0, 4.2, 0.5, 3.6)
      box(stat, sDark, 0, 1.45, 0, 3.2, 1.9, 2.6, 0.04)
      box(stat, sTrim, 0, 2.46, 0, 3.4, 0.14, 2.8)
      decal(stat, stripes, 0, 0.82, 1.32, 3.0, 0.2)
      label(stat, 'COMMS  QRF', '#ff8c66', 0, 1.65, 1.33, 2.6, 0.42)
      // Lattice tower legs
      for (const sx of [-0.75, 0.75]) {
        for (const sz of [-0.75, 0.75]) {
          const leg = cylinder(stat, sGalv, sx * 0.65, 6.2, sz * 0.65, 0.075, 7.6, 6)
          leg.rotation.z = sx * 0.07
          leg.rotation.x = -sz * 0.07
        }
      }
      for (let h = 3.4; h <= 9.2; h += 1.45) {
        const w = 1.6 - (h - 2.5) * 0.12
        box(stat, sSteel, 0, h, 0, w, 0.1, w)
      }
      // Twin microwave drum dishes
      const d1 = cylinder(stat, sGalv, 0.85, 7.8, 0.3, 0.72, 0.28, 12)
      d1.rotation.z = Math.PI / 2
      const d2 = cylinder(stat, sGalv, -0.85, 6.6, -0.25, 0.62, 0.26, 12)
      d2.rotation.z = Math.PI / 2
      cylinder(stat, sTrim, 0, 10.4, 0, 0.05, 1.6, 8)
      bake(stat)
      freezeStatic(stat)

      // Pulsing top beacon + side transmitter strips
      const topBeacon = box(intactGroup, statusMat, 0, 11.25, 0, 0.34, 0.34, 0.34)
      topBeacon.castShadow = false
      box(intactGroup, statusMat, 0, 2.15, 1.34, 1.9, 0.12, 0.06).castShadow = false

      // Ruined comms tower
      const ruin = group(ruinGroup)
      box(ruin, concrete, 0, 0.25, 0, 4.2, 0.5, 3.6)
      box(ruin, sCharred, 0, 1.0, 0, 2.9, 1.0, 2.3)
      const snappedMast = box(ruin, sCharred, 2.2, 0.65, 0.5, 4.8, 0.35, 0.35)
      snappedMast.rotation.set(0.12, 0.3, -0.24)
      bake(ruin)
      freezeStatic(ruin)

      colliders.push(
        this.addBoxCollider(spec.pos.x, spec.pos.y + 1.4, spec.pos.z, 1.8, 1.4, 1.5, yaw),
        this.addBoxCollider(spec.pos.x, spec.pos.y + 5.8, spec.pos.z, 0.95, 3.2, 0.95, yaw),
      )
    } else if (spec.kind === 'power') {
      hitRadius = 3.0
      height = 3.6
      centerY = 1.65
      accentMat = this.trackMat(lit(0xffaa34, 2.4))
      const stat = group(intactGroup)
      box(stat, concrete, 0, 0.25, 0, 5.2, 0.5, 3.4)
      box(stat, sSteel, 0, 1.35, 0, 4.4, 1.75, 2.5, 0.04)
      box(stat, sDark, 0, 2.35, 0, 3.8, 0.36, 2.2)
      decal(stat, stripes, 0, 0.62, 1.28, 4.2, 0.22)
      label(stat, 'POWER  GEN', '#ffd25a', 0, 1.45, 1.29, 2.9, 0.44)
      // Copper high-voltage coils & transformer fins
      for (const sx of [-1.45, 1.45]) {
        cylinder(stat, sCopper, sx, 2.85, -0.35, 0.28, 1.0, 10)
        cylinder(stat, sGalv, sx, 3.45, -0.35, 0.38, 0.14, 10)
      }
      bake(stat)
      freezeStatic(stat)

      // Glowing plasma coolant cylinders (dim/die when destroyed)
      for (const sx of [-0.95, 0, 0.95]) {
        cylinder(intactGroup, accentMat, sx, 1.52, 1.32, 0.22, 1.25, 10)
        cylinder(intactGroup, sGlass, sx, 1.52, 1.32, 0.3, 1.32, 10)
      }
      box(intactGroup, statusMat, 0, 2.68, 0.85, 0.36, 0.26, 0.36).castShadow = false

      // Ruined power generator
      const ruin = group(ruinGroup)
      box(ruin, concrete, 0, 0.25, 0, 5.2, 0.5, 3.4)
      box(ruin, sCharred, 0, 0.92, 0, 4.1, 0.9, 2.3)
      box(ruin, sCopper, -1.1, 1.45, 0.2, 0.5, 0.7, 0.5).rotation.z = 0.55
      box(ruin, sCharred, 1.2, 0.75, 0.8, 1.4, 0.4, 1.1).rotation.y = 0.4
      bake(ruin)
      freezeStatic(ruin)

      colliders.push(this.addBoxCollider(spec.pos.x, spec.pos.y + 1.5, spec.pos.z, 2.4, 1.5, 1.55, yaw))
    } else {
      // 'core' — High-Value Prototype Command Core (THE PRIZE — physically destructible!)
      hitRadius = 2.4
      height = 3.1
      centerY = 1.65
      accentMat = this.trackMat(lit(0xffd25a, 2.1))
      const stat = group(intactGroup)
      // Armored dais + twin server columns + front control console
      box(stat, sSteel, 0, 0.14, 0, 3.1, 0.28, 2.4)
      for (const s of [-1, 1]) {
        box(stat, sDark, s * 1.18, 1.35, -0.25, 0.64, 2.2, 1.25, 0.03)
        box(stat, sGold, s * 1.18, 2.5, -0.25, 0.72, 0.1, 1.32)
      }
      box(stat, sDark, 0, 0.72, 0.25, 1.65, 1.16, 1.15, 0.03)
      box(stat, sTrim, 0, 1.34, 0.35, 1.78, 0.08, 1.28)
      // Containment glass pillar cradling the Quantum Prototype hologram
      cylinder(stat, sGlass, 0, 2.22, -0.15, 0.56, 1.52, 16)
      cylinder(stat, sGold, 0, 1.44, -0.15, 0.62, 0.1, 16)
      cylinder(stat, sGold, 0, 3.0, -0.15, 0.62, 0.1, 16)
      bake(stat)
      freezeStatic(stat)

      // Live tactical screen canvas on the front of the Command Core
      const canvas = document.createElement('canvas')
      canvas.width = 512
      canvas.height = 256
      screenCtx = canvas.getContext('2d') ?? undefined
      screenTex = new T.CanvasTexture(canvas)
      screenTex.colorSpace = T.SRGBColorSpace
      screenMat = this.trackMat(new T.MeshBasicMaterial({ map: screenTex, toneMapped: false }))
      const screen = decal(intactGroup, screenMat, 0, 1.0, 0.85, 1.36, 0.64)
      screen.rotation.x = -0.18

      // Levitating holographic Quantum Prototype Core
      holoGroup = group(intactGroup, 0, 2.22, -0.15)
      const coreGeo = this.trackGeo(new T.IcosahedronGeometry(0.32, 0))
      const coreMesh = new T.Mesh(coreGeo, statusMat)
      coreMesh.castShadow = false
      holoGroup.add(coreMesh)
      const r1Geo = this.trackGeo(new T.TorusGeometry(0.46, 0.028, 8, 28))
      holoRing1 = new T.Mesh(r1Geo, accentMat)
      holoRing1.castShadow = false
      holoGroup.add(holoRing1)
      const r2Geo = this.trackGeo(new T.TorusGeometry(0.38, 0.022, 8, 24))
      holoRing2 = new T.Mesh(r2Geo, statusMat)
      holoRing2.castShadow = false
      holoGroup.add(holoRing2)

      // Floor capture ring
      ringMat = this.trackMat(
        new T.MeshBasicMaterial({
          color: 0x52e8ff,
          transparent: true,
          opacity: 0.45,
          side: T.DoubleSide,
          forceSinglePass: true,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      const ring = new T.Mesh(this.trackGeo(new T.RingGeometry(1.75, 1.98, 36)), ringMat)
      ring.rotation.x = -Math.PI / 2
      ring.position.set(0, 0.03, 0.1)
      ring.castShadow = false
      ring.userData.noCarve = true
      intactGroup.add(ring)

      // Ruined Command Core wreckage (Consequence!)
      const ruin = group(ruinGroup)
      box(ruin, sCharred, 0, 0.18, 0, 3.0, 0.36, 2.3)
      box(ruin, sCharred, -1.0, 0.85, -0.2, 0.62, 1.1, 1.1).rotation.z = 0.28
      box(ruin, sCharred, 1.05, 0.62, -0.1, 0.62, 0.72, 1.1).rotation.z = -0.42
      box(ruin, sCharred, 0, 0.48, 0.25, 1.5, 0.62, 1.0)
      bake(ruin)
      freezeStatic(ruin)

      colliders.push(this.addBoxCollider(spec.pos.x, spec.pos.y + 1.35, spec.pos.z, 1.45, 1.35, 0.95, yaw))
    }

    const initialOwner: 'hostile' | 'friendly' = spec.initialOwner ?? 'hostile'
    const node: SubsystemNode = {
      id: spec.id,
      baseId: spec.baseId,
      kind: spec.kind,
      label: spec.label,
      shortLabel: spec.shortLabel,
      pos: spec.pos.clone(),
      worldCenter: spec.pos.clone().add(new V(0, centerY, 0)),
      yaw,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      state: initialOwner === 'friendly' ? 'captured' : 'intact',
      aaRadius: spec.aaRadius ?? (spec.kind === 'aa_radar' ? 54 : 0),
      aaCenter: (spec.aaCenter ?? spec.pos).clone(),
      powerGroup: spec.powerGroup ?? 'main',
      root: subRoot,
      intactGroup,
      ruinGroup,
      colliders,
      hitRadius,
      height,
      spinParts,
      statusMat,
      accentMat,
      screenTex,
      screenCtx,
      screenMat,
      holoGroup,
      holoRing1,
      holoRing2,
      ringMat,
      smokeAccum: 0,
      warnedDamaged: false,
      streamedActive: true,
      captureState: initialOwner === 'friendly' ? 'captured' : 'idle',
      captureProgress: initialOwner === 'friendly' ? 1 : 0,
      lastDrawnPct: -1,
      initialOwner,
      owner: initialOwner,
      omRate: spec.omRate ?? (spec.kind === 'harvester' ? 8 : 0),
      salvageOm: spec.salvageOm ?? (spec.kind === 'harvester' ? 75 : 0),
      selfRepairDuration: spec.selfRepairSec ?? (spec.kind === 'harvester' ? 50 : 0),
      selfRepairElapsed: 0,
      selfRepairBlocked: false,
      harvesterBeam,
      harvesterBeamMat,
      harvesterHolo,
      harvesterHoloMat,
      seedCoreMat,
    }
    if (spec.kind === 'core') {
      this.redrawCoreScreen(node)
    }
    for (const c of colliders) {
      this.subsystemByHandle.set(c.handle, node)
    }
    this.subsystems.push(node)
  }

  private buildTurret(spec: TurretSpec, index: number) {
    const tRoot = group(this.root, spec.pos.x, spec.pos.y, spec.pos.z)
    const intactGroup = group(tRoot)
    const ruinGroup = group(tRoot)
    ruinGroup.visible = false

    // Grounded armored tripod/pedestal base
    const baseStatic = group(intactGroup)
    if (spec.mountType === 'bunker') {
      cylinder(baseStatic, sSteel, 0, 0.35, 0, 0.72, 0.7, 10)
      cylinder(baseStatic, sTrim, 0, 0.74, 0, 0.52, 0.14, 10)
    } else {
      cylinder(baseStatic, sSteel, 0, 0.55, 0, 0.34, 0.44, 10)
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + 0.4
        const leg = box(baseStatic, sDark, Math.sin(a) * 0.42, 0.34, Math.cos(a) * 0.42, 0.14, 0.78, 0.18)
        leg.rotation.y = a
        leg.rotation.x = 0.44
        box(baseStatic, sTrim, Math.sin(a) * 0.64, 0.06, Math.cos(a) * 0.64, 0.24, 0.12, 0.24)
      }
      cylinder(baseStatic, sTrim, 0, 0.82, 0, 0.38, 0.12, 10)
    }
    bake(baseStatic)
    freezeStatic(baseStatic)

    // Rotating yaw head + pitching twin autocannon pod
    const headPivot = group(intactGroup, 0, 0.96, 0)
    headPivot.rotation.y = spec.yaw
    box(headPivot, sDark, 0, 0.22, -0.08, 0.76, 0.48, 0.96, 0.03)
    box(headPivot, sTrim, 0, 0.48, -0.1, 0.54, 0.1, 0.78)
    box(headPivot, sSteel, -0.44, 0.2, -0.05, 0.12, 0.42, 0.66)
    box(headPivot, sSteel, 0.44, 0.2, -0.05, 0.12, 0.42, 0.66)

    const gunPivot = group(headPivot, 0, 0.22, 0.18)
    const barrels = group(gunPivot)
    for (const s of [-0.18, 0.18]) {
      const brl = cylinder(barrels, sGalv, s, -0.04, 0.68, 0.052, 1.05, 8)
      brl.rotation.x = Math.PI / 2
      const shroud = cylinder(barrels, sSteel, s, -0.04, 0.36, 0.08, 0.42, 8)
      shroud.rotation.x = Math.PI / 2
    }
    // Glowing optical targeting eye (weakpoint!)
    const eyeMat = this.trackMat(lit(0xff3426, 2.8))
    const eye = box(gunPivot, eyeMat, 0, 0.16, 0.36, 0.32, 0.16, 0.18)
    eye.castShadow = false

    // Visible targeting laser sight beam
    const laserMat = this.trackMat(
      new T.MeshBasicMaterial({
        color: new T.Color(0xff3426).multiplyScalar(2.4),
        transparent: true,
        opacity: 0.42,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    const laserGeo = this.trackGeo(new T.CylinderGeometry(0.014, 0.014, 1, 6, 1, true))
    laserGeo.rotateX(Math.PI / 2)
    laserGeo.translate(0, 0, 0.5)
    const laserBeam = new T.Mesh(laserGeo, laserMat)
    laserBeam.position.set(0, 0.16, 0.46)
    laserBeam.castShadow = false
    laserBeam.visible = false
    laserBeam.userData.noCarve = true
    gunPivot.add(laserBeam)

    // Destroyed smoking tripod wreck
    const ruin = group(ruinGroup)
    cylinder(ruin, sCharred, 0, 0.32, 0, 0.48, 0.62, 8)
    box(ruin, sCharred, 0.12, 0.72, -0.05, 0.68, 0.32, 0.75).rotation.set(0.35, 0.4, -0.45)
    bake(ruin)
    freezeStatic(ruin)

    const bodyCollider = this.addBoxCollider(spec.pos.x, spec.pos.y + 0.72, spec.pos.z, 0.56, 0.68, 0.56, spec.yaw)
    const eyeCollider = this.addBoxCollider(spec.pos.x, spec.pos.y + 1.38, spec.pos.z, 0.36, 0.24, 0.36, spec.yaw)

    const maxHp = spec.maxHp ?? 160
    const turret: SentryTurret = {
      id: spec.id,
      baseId: spec.baseId,
      label: spec.label,
      pos: spec.pos.clone(),
      worldCenter: spec.pos.clone().add(new V(0, 1.18, 0)),
      baseYaw: spec.yaw,
      yaw: spec.yaw,
      pitch: 0,
      hp: maxHp,
      maxHp,
      range: spec.range ?? 54,
      powerGroup: spec.powerGroup ?? 'main',
      team: 'enemy',
      powered: true,
      destroyed: false,
      streamedActive: true,
      empTimer: 0,
      lockTimer: 0,
      burstLeft: 0,
      fireCooldown: 0.4,
      recoil: 0,
      targetKey: '',
      root: tRoot,
      intactGroup,
      ruinGroup,
      headPivot,
      gunPivot,
      barrels,
      eyeMat,
      laserBeam,
      laserMat,
      bodyCollider,
      eyeCollider,
      smokeAccum: 0,
      scanPhase: index * 1.7 + 0.4,
    }
    this.turretByHandle.set(bodyCollider.handle, { turret, isEye: false })
    this.turretByHandle.set(eyeCollider.handle, { turret, isEye: true })
    this.turrets.push(turret)
  }

  private redrawCoreScreen(node: SubsystemNode) {
    const ctx = node.screenCtx
    const tex = node.screenTex
    if (!ctx || !tex) return
    const st = node.captureState
    const hpPct = Math.max(0, Math.round((node.hp / node.maxHp) * 100))
    const capPct = Math.round(node.captureProgress * 100)
    const accent =
      st === 'captured'
        ? '#3cf296'
        : st === 'destroyed'
          ? '#ff4632'
          : st === 'capturing'
            ? '#52e8ff'
            : st === 'paused'
              ? '#ff9830'
              : node.hp < node.maxHp * 0.65
                ? '#ff6b38'
                : '#ffd25a'

    ctx.fillStyle = '#08121c'
    ctx.fillRect(0, 0, 512, 256)
    ctx.strokeStyle = accent
    ctx.lineWidth = 6
    ctx.strokeRect(8, 8, 496, 240)
    ctx.fillStyle = accent
    ctx.fillRect(8, 8, 496, 48)
    ctx.fillStyle = '#08121c'
    ctx.font = '900 28px "Barlow Condensed", sans-serif'
    ctx.fillText('PROTOTYPE COMMAND CORE', 22, 42)
    ctx.fillStyle = '#ebf5ff'
    ctx.font = '800 38px "Barlow Condensed", sans-serif'
    const headline =
      st === 'captured'
        ? 'AEGIS CONTROL // SECURED'
        : st === 'destroyed'
          ? 'CORE DESTROYED // LOST'
          : st === 'capturing'
            ? `OVERRIDING BASE · ${capPct}%`
            : st === 'paused'
              ? `CAPTURE PAUSED · ${capPct}%`
              : 'PRESS [F] TO CAPTURE BASE'
    ctx.fillText(headline, 22, 114)
    ctx.fillStyle = '#9db8cc'
    ctx.font = '700 22px Barlow, sans-serif'
    ctx.fillText(`INTEGRITY ${hpPct}%  ·  FRAGILE HARDWARE`, 22, 158)
    // Progress bar
    ctx.fillStyle = '#142434'
    ctx.fillRect(22, 184, 468, 34)
    ctx.fillStyle = accent
    const fillW = st === 'captured' ? 468 : st === 'capturing' || st === 'paused' ? 468 * node.captureProgress : 468 * (node.hp / node.maxHp)
    ctx.fillRect(22, 184, Math.max(0, fillW), 34)
    tex.needsUpdate = true
  }

  lookupCollider(collider: { handle: number }):
    | { kind: 'subsystem'; node: SubsystemNode }
    | { kind: 'turret'; turret: SentryTurret; isEye: boolean }
    | null {
    const sub = this.subsystemByHandle.get(collider.handle)
    if (sub) return { kind: 'subsystem', node: sub }
    const tur = this.turretByHandle.get(collider.handle)
    if (tur) return { kind: 'turret', turret: tur.turret, isEye: tur.isEye }
    return null
  }

  isHardwareCollider(collider: { handle: number }): boolean {
    return this.subsystemByHandle.has(collider.handle) || this.turretByHandle.has(collider.handle)
  }

  getSubsystem(kind: SubsystemKind): SubsystemNode | undefined {
    return this.subsystems.find((s) => s.kind === kind)
  }

  getSubsystemById(id: string): SubsystemNode | undefined {
    return this.subsystems.find((s) => s.id === id)
  }

  getBaseSubsystem(baseId: string, kind: SubsystemKind): SubsystemNode | undefined {
    return this.subsystems.find((s) => s.baseId === baseId && s.kind === kind)
  }

  /** Temporarily disrupt a base's AA Radar & power down its hostile sentry turrets (e.g. sabotaged mid-corridor Relay Pylon). */
  applyTemporaryDisruption(baseId: string, durationSec = 90) {
    if (!baseId || durationSec <= 0) return
    const prev = this.disruptedBases.get(baseId) ?? 0
    this.disruptedBases.set(baseId, Math.max(prev, durationSec))
    for (const t of this.turrets) {
      if (t.baseId === baseId && !t.destroyed && t.team === 'enemy') {
        t.empTimer = Math.max(t.empTimer, durationSec)
      }
    }
  }

  getBaseDisruptionRemaining(baseId: string): number {
    return this.disruptedBases.get(baseId) ?? 0
  }

  /** True while a base's Clone-Fab Reactor (`power`) is intact AND the base is not EW-disrupted. */
  isBaseCloneFabOnline(baseId: string): boolean {
    if ((this.disruptedBases.get(baseId) ?? 0) > 0) return false
    return this.isPowerOnline(baseId)
  }

  getAirspaceJammer(point: Vec): SubsystemNode | null {
    for (const s of this.subsystems) {
      if (s.kind !== 'aa_radar' || s.state === 'destroyed' || s.state === 'captured') continue
      if (!s.baseId && this.ownership === 'friendly') continue
      if (s.baseId && (this.disruptedBases.get(s.baseId) ?? 0) > 0) continue
      const d = Math.hypot(point.x - s.aaCenter.x, point.z - s.aaCenter.z)
      if (d <= s.aaRadius) return s
    }
    return null
  }

  isAirspaceJammed(point: Vec): boolean {
    return this.getAirspaceJammer(point) !== null
  }

  /** Total live passive Omnimatter/min output across all friendly & intact Base Harvesters. */
  getFriendlyHarvesterRate(): number {
    let rate = 0
    for (const s of this.subsystems) {
      if (s.kind === 'harvester' && s.state === 'captured' && s.omRate > 0) {
        rate += s.omRate
      }
    }
    return rate
  }

  /** Inspect live Harvester status (intact, damaged, self-reconstituting Seed Core, or blocked by crater). */
  getBaseHarvesterStatus(baseId: string): {
    node: SubsystemNode
    online: boolean
    omRate: number
    selfRepairPct: number
    selfRepairBlocked: boolean
  } | null {
    const h = this.getBaseSubsystem(baseId, 'harvester')
    if (!h) return null
    const online = h.state !== 'destroyed'
    const selfRepairPct =
      !online && !h.selfRepairBlocked && h.selfRepairDuration > 0
        ? Math.min(1, h.selfRepairElapsed / h.selfRepairDuration)
        : 0
    return {
      node: h,
      online,
      omRate: h.omRate,
      selfRepairPct,
      selfRepairBlocked: h.selfRepairBlocked,
    }
  }

  /** Block or unblock subterranean Seed-Core self-reconstitution (blocked while a base is cratered!). */
  setBaseSelfRepairBlocked(baseId: string, blocked: boolean) {
    for (const s of this.subsystems) {
      if (s.baseId !== baseId || s.kind !== 'harvester') continue
      s.selfRepairBlocked = blocked
      if (blocked) {
        s.selfRepairElapsed = 0
        if (s.harvesterHolo) s.harvesterHolo.visible = false
      }
    }
  }

  /** Pop Harvesters that completed subterranean Seed-Core self-reconstitution on the latest tick. */
  popReconstitutedHarvesters(): SubsystemNode[] {
    if (this._reconstitutedOut.length === 0) return []
    const out = this._reconstitutedOut.slice()
    this._reconstitutedOut.length = 0
    return out
  }

  isQrfBlocked(): boolean {
    if (this.ownership === 'friendly') return true
    const commsNodes = this.subsystems.filter((s) => s.kind === 'comms')
    if (commsNodes.length === 0) return false
    return commsNodes.every((s) => s.state === 'destroyed' || s.state === 'captured')
  }

  isBaseQrfBlocked(baseId: string): boolean {
    const commsNodes = this.subsystems.filter((s) => s.kind === 'comms' && s.baseId === baseId)
    if (commsNodes.length === 0) return false
    return commsNodes.every((s) => s.state === 'destroyed' || s.state === 'captured')
  }

  isCoreDestroyed(baseId?: string): boolean {
    const core = baseId ? this.getBaseSubsystem(baseId, 'core') : this.getSubsystem('core')
    return !!core && core.state === 'destroyed'
  }

  isPowerOnline(powerGroup = 'main'): boolean {
    const gens = this.subsystems.filter((s) => s.kind === 'power' && s.powerGroup === powerGroup)
    if (gens.length === 0) return true
    return gens.some((s) => s.state !== 'destroyed')
  }

  private setCollidersEnabled(colliders: R.Collider[], enabled: boolean) {
    const grp = enabled ? DEFAULT_GROUPS : 0
    for (const c of colliders) {
      c.setCollisionGroups(grp)
      c.setSolverGroups(grp)
      c.setEnabled(enabled)
    }
  }

  private destroySubsystem(node: SubsystemNode, fx?: Effects) {
    node.hp = 0
    node.state = 'destroyed'
    node.captureState = 'destroyed'
    node.selfRepairElapsed = 0
    node.intactGroup.visible = false
    node.ruinGroup.visible = true
    if (node.harvesterHolo) {
      node.harvesterHolo.visible = false
      node.harvesterHolo.scale.set(1, 0.05, 1)
    }
    this.setCollidersEnabled(node.colliders, false)
    if (node.kind === 'power') {
      // Kill power to all turrets in this power group!
      for (const t of this.turrets) {
        if (t.powerGroup === node.powerGroup && !t.destroyed && t.team === 'enemy') {
          t.powered = false
          t.lockTimer = 0
          t.burstLeft = 0
          t.laserBeam.visible = false
          t.eyeMat.color.setHex(0x1e242a)
          if (fx) fx.burst(t.worldCenter, 0x52c8ff, 12, 6.2)
        }
      }
    }
    if (fx) {
      fx.heGrenadeExplode(node.worldCenter, node.kind === 'core' ? 4.2 : 5.2)
      fx.burst(
        node.worldCenter,
        node.kind === 'core' || node.kind === 'harvester' ? 0x52e8ff : 0xffaa44,
        node.kind === 'harvester' ? 36 : 28,
        node.kind === 'harvester' ? 10.5 : 8.8,
      )
    }
  }

  damageSubsystem(
    node: SubsystemNode,
    damage: number,
    fx?: Effects,
  ): SubsystemHitResult | null {
    if (node.state === 'destroyed' || damage <= 0) return null
    // Once captured intact, protect the friendly Core from friendly chip fire unless massive blast hits it
    const prevState = node.state
    node.hp = Math.max(0, node.hp - damage)
    let justDamaged = false
    let justDestroyed = false
    if (node.hp <= 0) {
      this.destroySubsystem(node, fx)
      justDestroyed = true
    } else if (node.hp < node.maxHp * 0.65 && node.state === 'intact') {
      node.state = 'damaged'
      justDamaged = !node.warnedDamaged
      node.warnedDamaged = true
    }
    if (node.kind === 'core') {
      this.redrawCoreScreen(node)
    }
    return {
      id: node.id,
      baseId: node.baseId,
      kind: node.kind,
      label: node.label,
      hp: node.hp,
      maxHp: node.maxHp,
      prevState,
      state: node.state,
      justDamaged,
      justDestroyed,
      worldCenter: node.worldCenter.clone(),
    }
  }

  damageTurret(
    turret: SentryTurret,
    damage: number,
    opts: { isEye?: boolean; emp?: boolean; attackerTeam?: SoldierTeam } = {},
    fx?: Effects,
  ): TurretHitResult | null {
    if (turret.destroyed) return null
    if (opts.attackerTeam && opts.attackerTeam === turret.team) return null
    const mult = opts.isEye ? 2.2 : 1.0
    const finalDmg = damage * mult
    turret.hp = Math.max(0, turret.hp - finalDmg)
    let empStunned = false
    if (opts.emp && turret.hp > 0) {
      turret.empTimer = Math.max(turret.empTimer, 5.5)
      turret.lockTimer = 0
      turret.burstLeft = 0
      turret.laserBeam.visible = false
      empStunned = true
      if (fx) fx.burst(turret.worldCenter, 0x62f2ff, 16, 7.2)
    }
    let justDestroyed = false
    if (turret.hp <= 0) {
      turret.destroyed = true
      turret.powered = false
      turret.laserBeam.visible = false
      turret.intactGroup.visible = false
      turret.ruinGroup.visible = true
      this.setCollidersEnabled([turret.bodyCollider, turret.eyeCollider], false)
      justDestroyed = true
      if (fx) {
        fx.rocketExplode(turret.worldCenter)
        fx.burst(turret.worldCenter, 0xffaa42, 22, 8.2)
      }
    } else if (fx) {
      fx.burst(turret.worldCenter, opts.isEye ? 0xffdd66 : 0xffaa44, opts.isEye ? 10 : 5, 5.4)
    }
    return {
      id: turret.id,
      baseId: turret.baseId,
      label: turret.label,
      hp: turret.hp,
      maxHp: turret.maxHp,
      critical: !!opts.isEye,
      empStunned,
      justDestroyed,
      worldCenter: turret.worldCenter.clone(),
    }
  }

  /** Apply an explosion/blast radius to all subsystems & turrets (returns all hit/destroyed events). */
  applyBlast(
    center: Vec,
    radius: number,
    weapon: WeaponImpactKind,
    fx?: Effects,
    opts?: { damageOverride?: number; attackerTeam?: SoldierTeam },
  ): { subsystems: SubsystemHitResult[]; turrets: TurretHitResult[] } {
    const subHits: SubsystemHitResult[] = []
    const turHits: TurretHitResult[] = []
    const baseDmg = opts?.damageOverride ?? resolveHardwareDamage(weapon, 2, true)
    const isEmp = weapon === 'arc'
    for (const s of this.subsystems) {
      if (s.state === 'destroyed' || !s.streamedActive) continue
      const nodeFriendly = s.state === 'captured' || (!s.baseId && this.ownership === 'friendly')
      if (opts?.attackerTeam === 'enemy' && (!nodeFriendly || s.kind === 'core')) continue
      // Shortest 3D distance from blast center to the subsystem's full vertical bounding cylinder
      // (so hitting the radar dish, comms mast, or concrete base ALL register as full 100% direct hits!)
      const clampedY = Math.max(s.pos.y, Math.min(s.pos.y + s.height, center.y))
      const horizDist = Math.max(0, Math.hypot(center.x - s.pos.x, center.z - s.pos.z) - s.hitRadius)
      const d = Math.hypot(horizDist, center.y - clampedY)
      if (d > radius) continue
      const falloff = d <= 0.35 ? 1.0 : Math.max(0.35, 1 - d / Math.max(1, radius))
      const res = this.damageSubsystem(s, baseDmg * falloff, fx)
      if (res) subHits.push(res)
    }
    for (const t of this.turrets) {
      if (t.destroyed || !t.streamedActive) continue
      const clampedY = Math.max(t.pos.y, Math.min(t.pos.y + 1.65, center.y))
      const horizDist = Math.max(0, Math.hypot(center.x - t.pos.x, center.z - t.pos.z) - 0.85)
      const d = Math.hypot(horizDist, center.y - clampedY)
      if (d > radius + 0.8) continue
      const falloff = d <= 0.35 ? 1.0 : Math.max(0.38, 1 - d / Math.max(1, radius + 0.8))
      const res = this.damageTurret(
        t,
        baseDmg * falloff,
        { emp: isEmp, attackerTeam: opts?.attackerTeam },
        fx,
      )
      if (res) turHits.push(res)
    }
    return { subsystems: subHits, turrets: turHits }
  }

  /** Vaporize/obliterate subsystems & turrets caught inside a Base Cratering / Nova Strike zone. */
  destroyInZone(center: Vec, radius: number, fx?: Effects, baseId?: string): SubsystemHitResult[] {
    const destroyed: SubsystemHitResult[] = []
    for (const s of this.subsystems) {
      if (s.state === 'destroyed') continue
      if (baseId && s.baseId !== baseId) continue
      const d = Math.max(0, Math.hypot(s.pos.x - center.x, s.pos.z - center.z) - s.hitRadius)
      if (d <= radius) {
        const res = this.damageSubsystem(s, s.maxHp * 4, fx)
        if (res) destroyed.push(res)
      }
    }
    for (const t of this.turrets) {
      if (t.destroyed) continue
      if (baseId && t.baseId !== baseId) continue
      const d = Math.max(0, Math.hypot(t.pos.x - center.x, t.pos.z - center.z) - 0.85)
      if (d <= radius) {
        this.damageTurret(t, t.maxHp * 4, {}, fx)
      }
    }
    return destroyed
  }

  setCaptureVisual(
    state: 'idle' | 'capturing' | 'paused' | 'captured' | 'destroyed',
    progress: number,
    baseId?: string,
  ) {
    const core = baseId ? this.getBaseSubsystem(baseId, 'core') : this.getSubsystem('core')
    if (!core || core.state === 'destroyed') return
    core.captureState = state
    core.captureProgress = progress
    const pct = Math.round(progress * 100)
    if (pct !== core.lastDrawnPct || state !== 'capturing') {
      core.lastDrawnPct = pct
      this.redrawCoreScreen(core)
    }
  }

  /** Stream a single base's subsystems & turrets in/out (zero physics/render/AI cost when distant!). */
  setBaseStreamedEnabled(baseId: string, active: boolean, deferBroadphaseSync = false) {
    let changed = false
    for (const s of this.subsystems) {
      if (s.baseId !== baseId) continue
      if (s.streamedActive === active) continue
      s.streamedActive = active
      s.root.visible = active
      const colOn = active && s.state !== 'destroyed'
      this.setCollidersEnabled(s.colliders, colOn)
      changed = true
    }
    for (const t of this.turrets) {
      if (t.baseId !== baseId) continue
      if (t.streamedActive === active) continue
      t.streamedActive = active
      t.root.visible = active
      if (!active) {
        // Dehydrated turrets must not keep a stale lock — re-hydrated turrets perform their
        // normal 0.72s lock-on telegraph instead of firing on frame 1!
        t.laserBeam.visible = false
        t.lockTimer = 0
        t.burstLeft = 0
        t.targetKey = ''
      }
      const colOn = active && !t.destroyed
      this.setCollidersEnabled([t.bodyCollider, t.eyeCollider], colOn)
      changed = true
    }
    if (changed && !deferBroadphaseSync) {
      this.world.propagateModifiedBodyPositionsToColliders()
    }
  }

  /** Repair all subsystems & turrets of a single base back to 100% intact state aligned with `owner`! */
  repairBase(baseId: string, owner: BaseOwnership) {
    const isFriendly = owner === 'friendly'
    for (const s of this.subsystems) {
      if (s.baseId !== baseId) continue
      s.hp = s.maxHp
      s.owner = owner
      s.state = isFriendly ? 'captured' : 'intact'
      s.warnedDamaged = false
      s.smokeAccum = 0
      s.selfRepairElapsed = 0
      s.selfRepairBlocked = false
      s.captureState = isFriendly ? 'captured' : 'idle'
      s.captureProgress = isFriendly ? 1 : 0
      s.lastDrawnPct = -1
      s.intactGroup.visible = true
      s.ruinGroup.visible = false
      if (s.harvesterHolo) s.harvesterHolo.visible = false
      this.setCollidersEnabled(s.colliders, s.streamedActive)
      if (s.kind === 'core') this.redrawCoreScreen(s)
    }
    for (const t of this.turrets) {
      if (t.baseId !== baseId) continue
      const hpBonus = isFriendly && this.turretHardenedBonus ? 1.4 : 1.0
      t.hp = Math.round(t.maxHp * hpBonus)
      t.team = isFriendly ? 'friendly' : 'enemy'
      t.powered = true
      t.destroyed = false
      t.empTimer = 0
      t.lockTimer = 0
      t.burstLeft = 0
      t.fireCooldown = 0.4
      t.recoil = 0
      t.targetKey = ''
      t.yaw = t.baseYaw
      t.pitch = 0
      t.headPivot.rotation.y = t.yaw
      t.gunPivot.rotation.x = 0
      t.laserBeam.visible = false
      t.intactGroup.visible = true
      t.ruinGroup.visible = false
      this.setCollidersEnabled([t.bodyCollider, t.eyeCollider], t.streamedActive)
    }
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  /** Apply or remove Blackridge Watch friendly turret hardening bonus (+40% HP & faster lock). */
  setTurretHardenedBonus(enabled: boolean) {
    if (this.turretHardenedBonus === enabled) return
    this.turretHardenedBonus = enabled
    for (const t of this.turrets) {
      if (t.destroyed || t.team !== 'friendly') continue
      const targetMax = enabled ? Math.round(t.maxHp * 1.4) : t.maxHp
      t.hp = enabled ? Math.max(t.hp, targetMax) : Math.min(t.hp, targetMax)
    }
  }

  /** Summarize per-base live hardware integrity for Base Inspector, HUD rings, and repair pricing. */
  getBaseIntegrityStats(baseId: string): {
    subAlive: number
    subTotal: number
    turretAlive: number
    turretTotal: number
    coreAlive: boolean
    hpRatio: number
  } {
    let subAlive = 0
    let subTotal = 0
    let turretAlive = 0
    let turretTotal = 0
    let coreAlive = true
    let curHp = 0
    let totHp = 0
    for (const s of this.subsystems) {
      if (s.baseId !== baseId) continue
      subTotal++
      totHp += s.maxHp
      curHp += Math.max(0, Math.min(s.maxHp, s.hp))
      if (s.state !== 'destroyed') subAlive++
      else if (s.kind === 'core') coreAlive = false
    }
    for (const t of this.turrets) {
      if (t.baseId !== baseId) continue
      turretTotal++
      totHp += t.maxHp
      curHp += Math.max(0, Math.min(t.maxHp, t.hp))
      if (!t.destroyed) turretAlive++
    }
    return {
      subAlive,
      subTotal,
      turretAlive,
      turretTotal,
      coreAlive,
      hpRatio: totHp > 0 ? curHp / totHp : 1,
    }
  }

  /** Collect visual target groups of all subsystems & turrets at `baseId` for Nanite Reconstruction printing! */
  getBaseRebuildTargets(baseId: string): {
    kind: string
    pos: Vec
    height: number
    root: T.Group
    intactGroup: T.Group
    ruinGroup: T.Group
    isDestroyed: () => boolean
  }[] {
    const out: {
      kind: string
      pos: Vec
      height: number
      root: T.Group
      intactGroup: T.Group
      ruinGroup: T.Group
      isDestroyed: () => boolean
    }[] = []
    for (const s of this.subsystems) {
      if (s.baseId !== baseId) continue
      out.push({
        kind: s.kind,
        pos: s.pos,
        height: s.height,
        root: s.root,
        intactGroup: s.intactGroup,
        ruinGroup: s.ruinGroup,
        isDestroyed: () => s.state === 'destroyed',
      })
    }
    for (const t of this.turrets) {
      if (t.baseId !== baseId) continue
      out.push({
        kind: 'turret',
        pos: t.pos,
        height: 2.35,
        root: t.root,
        intactGroup: t.intactGroup,
        ruinGroup: t.ruinGroup,
        isDestroyed: () => t.destroyed,
      })
    }
    return out
  }

  /** Export per-base subsystem & turret HP for Save/Load persistence. */
  snapshotBaseHealth(baseId: string): { subHp: Record<string, number>; turretHp: Record<string, number> } {
    const subHp: Record<string, number> = {}
    const turretHp: Record<string, number> = {}
    for (const s of this.subsystems) {
      if (s.baseId === baseId) subHp[s.id] = Math.round(s.hp)
    }
    for (const t of this.turrets) {
      if (t.baseId === baseId) turretHp[t.id] = Math.round(t.hp)
    }
    return { subHp, turretHp }
  }

  /** Restore saved subsystem & turret HP cleanly for `baseId`. */
  restoreBaseHealth(
    baseId: string,
    owner: BaseOwnership,
    snap: { subHp?: Record<string, number>; turretHp?: Record<string, number> },
  ) {
    this.repairBase(baseId, owner)
    if (snap.subHp) {
      for (const s of this.subsystems) {
        if (s.baseId !== baseId) continue
        const saved = snap.subHp[s.id]
        if (saved === undefined) continue
        if (saved <= 0) {
          this.destroySubsystem(s)
        } else {
          s.hp = Math.min(s.maxHp, saved)
          if (owner !== 'friendly' && s.hp < s.maxHp * 0.65) s.state = 'damaged'
          if (s.kind === 'core') this.redrawCoreScreen(s)
        }
      }
    }
    if (snap.turretHp) {
      for (const t of this.turrets) {
        if (t.baseId !== baseId) continue
        const saved = snap.turretHp[t.id]
        if (saved === undefined) continue
        if (saved <= 0) {
          t.hp = 0
          t.destroyed = true
          t.powered = false
          t.laserBeam.visible = false
          t.intactGroup.visible = false
          t.ruinGroup.visible = true
          this.setCollidersEnabled([t.bodyCollider, t.eyeCollider], false)
        } else {
          t.hp = Math.min(this.turretHardenedBonus && t.team === 'friendly' ? Math.round(t.maxHp * 1.4) : t.maxHp, saved)
          t.powered = this.isPowerOnline(t.powerGroup)
        }
      }
    }
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  /** Flip ownership for a single base (multi-base sectors) OR entire stronghold (when baseId omitted). */
  setBaseOwnership(baseId: string, owner: BaseOwnership) {
    for (const s of this.subsystems) {
      if (s.baseId !== baseId) continue
      s.owner = owner
      if (s.state === 'destroyed') continue
      if (owner === 'friendly') {
        s.state = 'captured'
        if (s.kind === 'core') {
          s.captureState = 'captured'
          s.captureProgress = 1
          this.redrawCoreScreen(s)
        }
      } else if (owner === 'hostile') {
        s.state = s.hp < s.maxHp * 0.65 ? 'damaged' : 'intact'
        if (s.kind === 'core') {
          s.captureState = 'idle'
          s.captureProgress = 0
          this.redrawCoreScreen(s)
        }
      }
    }
    for (const t of this.turrets) {
      if (t.baseId !== baseId || t.destroyed) continue
      if (owner === 'friendly') {
        t.team = 'friendly'
        t.powered = this.isPowerOnline(t.powerGroup)
        t.lockTimer = 0
        t.burstLeft = 0
        t.targetKey = ''
      } else if (owner === 'hostile') {
        t.team = 'enemy'
        t.powered = this.isPowerOnline(t.powerGroup)
        t.lockTimer = 0
        t.burstLeft = 0
        t.targetKey = ''
      }
    }
  }

  /** Flip entire stronghold ownership (e.g., to 'friendly' cyan on intact capture!). */
  setOwnership(owner: BaseOwnership) {
    this.ownership = owner
    for (const s of this.subsystems) {
      if (s.state === 'destroyed') continue
      if (owner === 'friendly') {
        s.state = 'captured'
        if (s.kind === 'core') {
          s.captureState = 'captured'
          s.captureProgress = 1
          this.redrawCoreScreen(s)
        }
      }
    }
    for (const t of this.turrets) {
      if (t.destroyed) continue
      if (owner === 'friendly') {
        t.team = 'friendly'
        // Restoring/switching base ownership activates any surviving turrets as cyan friendly defenders!
        t.powered = this.isPowerOnline(t.powerGroup)
        t.lockTimer = 0
        t.burstLeft = 0
        t.targetKey = ''
      }
    }
  }

  /** Tick subsystem animations, smoke plumes, and automated sentry turret target tracking & firing! */
  update(
    dt: number,
    time: number,
    hostileActive: boolean,
    candidates: readonly TurretTargetCandidate[],
    hasLos: (from: Vec, to: Vec, turret?: SentryTurret) => boolean,
    fx?: Effects,
  ): TurretShotEvent[] {
    const shots: TurretShotEvent[] = []

    // 1. Animate subsystems, subterranean Harvester Seed-Core self-reconstitution & smoke plumes
    // Tick down temporary EW/Power disruption timers (mid-corridor sabotage pylons)
    if (dt > 0 && this.disruptedBases.size > 0) {
      for (const [bid, rem] of this.disruptedBases) {
        const next = rem - dt
        if (next <= 0) this.disruptedBases.delete(bid)
        else this.disruptedBases.set(bid, next)
      }
    }

    let collidersChanged = false
    for (const s of this.subsystems) {
      // Harvesters slowly self-reconstitute from their subterranean Seed Core even while streamed out
      // (unless their owning base was leveled/cratered)!
      if (
        s.kind === 'harvester' &&
        s.state === 'destroyed' &&
        !s.selfRepairBlocked &&
        s.selfRepairDuration > 0 &&
        dt > 0
      ) {
        s.selfRepairElapsed += dt
        const prog = Math.min(1, s.selfRepairElapsed / s.selfRepairDuration)
        const targetFriendly = s.owner === 'friendly' || (!s.baseId && this.ownership === 'friendly')
        const reconCol = targetFriendly ? 0x4cf4ff : 0xff7838
        if (s.streamedActive) {
          if (s.seedCoreMat) {
            s.seedCoreMat.color.setHex(reconCol).multiplyScalar(1.6 + 1.4 * Math.sin(time * 7.5))
          }
          if (s.harvesterHolo && s.harvesterHoloMat) {
            s.harvesterHolo.visible = prog > 0.04
            const hScale = Math.max(0.05, prog)
            s.harvesterHolo.scale.set(1, hScale, 1)
            s.harvesterHolo.position.y = 0.72 + hScale * 2.8
            s.harvesterHolo.rotation.y = time * 1.1
            s.harvesterHoloMat.color.setHex(reconCol)
            s.harvesterHoloMat.opacity = 0.14 + 0.16 * Math.sin(time * 8.0) + prog * 0.15
          }
        }
        if (s.selfRepairElapsed >= s.selfRepairDuration) {
          s.selfRepairElapsed = 0
          s.hp = s.maxHp
          s.state = targetFriendly ? 'captured' : 'intact'
          s.captureState = targetFriendly ? 'captured' : 'idle'
          s.warnedDamaged = false
          s.smokeAccum = 0
          s.intactGroup.visible = true
          s.ruinGroup.visible = false
          if (s.harvesterHolo) s.harvesterHolo.visible = false
          this.setCollidersEnabled(s.colliders, s.streamedActive)
          collidersChanged = true
          if (fx && s.streamedActive) {
            fx.burst(s.worldCenter, reconCol, 30, 9.5)
          }
          this._reconstitutedOut.push(s)
        }
      }

      if (!s.streamedActive) continue
      if (s.state !== 'destroyed') {
        for (let i = 0; i < s.spinParts.length; i++) {
          const dir = s.kind === 'harvester' && i % 2 === 1 ? -1.15 : 1.0
          s.spinParts[i].rotation.y = time * 0.72 * dir + i
        }
        const isFriendly = s.state === 'captured' || (!s.baseId && this.ownership === 'friendly')
        if (s.kind === 'harvester') {
          const col = isFriendly ? 0x4cf4ff : s.state === 'damaged' ? 0xff9628 : 0xff4c28
          const pulse = 1.65 + 0.85 * Math.sin(time * (s.state === 'damaged' ? 11.0 : 3.6))
          s.statusMat.color.setHex(col).multiplyScalar(pulse)
          if (s.accentMat) {
            s.accentMat.color.setHex(isFriendly ? 0x8efaff : 0xffb238).multiplyScalar(1.8 + 0.5 * Math.sin(time * 4.5))
          }
          if (s.harvesterBeam && s.harvesterBeamMat) {
            s.harvesterBeamMat.color.setHex(col).multiplyScalar(2.2 + 0.65 * Math.sin(time * 6.0))
            s.harvesterBeamMat.opacity = 0.58 + 0.22 * Math.sin(time * 5.2)
            const rScale = 0.92 + 0.12 * Math.sin(time * 7.5)
            s.harvesterBeam.scale.set(rScale, 1, rScale)
          }
        } else if (s.kind === 'core') {
          if (s.holoGroup) {
            s.holoGroup.position.y = 2.22 + Math.sin(time * 2.5) * 0.1
            s.holoGroup.rotation.y = time * 1.15
          }
          if (s.holoRing1) {
            s.holoRing1.rotation.x = time * 1.4
            s.holoRing1.rotation.z = time * 0.9
          }
          if (s.holoRing2) {
            s.holoRing2.rotation.y = -time * 1.8
            s.holoRing2.rotation.x = Math.PI * 0.35
          }
          const col =
            s.captureState === 'captured'
              ? 0x3cf296
              : s.captureState === 'capturing'
                ? 0x4ef6ff
                : s.captureState === 'paused'
                  ? 0xff9a32
                  : s.state === 'damaged'
                    ? 0xff5a32
                    : 0x58e8ff
          const pulse = 1.6 + 0.85 * Math.sin(time * (s.captureState === 'capturing' ? 7.5 : 3.2))
          s.statusMat.color.setHex(col).multiplyScalar(pulse)
          if (s.ringMat) {
            s.ringMat.color.setHex(col)
            s.ringMat.opacity = 0.34 + 0.24 * Math.sin(time * 3.8)
          }
        } else {
          const baseCol = isFriendly ? 0x4cf4ff : s.state === 'damaged' ? 0xff9628 : 0xff3b28
          const pulse = 1.5 + 1.2 * Math.sin(time * (s.state === 'damaged' ? 11.0 : 4.2))
          s.statusMat.color.setHex(baseCol).multiplyScalar(pulse)
          if (s.accentMat) {
            s.accentMat.color.setHex(isFriendly ? 0x4cf4ff : 0xffaa34).multiplyScalar(1.8 + 0.4 * Math.sin(time * 3.0))
          }
        }
      }

      // Damaged or destroyed smoke cues (suppressed for self-reconstituting Harvesters once wireframe rises!)
      if (
        fx &&
        dt > 0 &&
        (s.state === 'damaged' ||
          (s.state === 'destroyed' && (s.kind !== 'harvester' || s.selfRepairBlocked || s.selfRepairElapsed < 5)))
      ) {
        s.smokeAccum += dt
        const rate = s.state === 'destroyed' ? 0.28 : 0.42
        if (s.smokeAccum >= rate) {
          s.smokeAccum = 0
          _tmpA.copy(s.pos)
          _tmpA.y += s.state === 'destroyed' ? 0.9 : 1.8
          fx.smoke(_tmpA.clone(), new V(0, 1.45, 0), {
            color: s.state === 'destroyed' ? 0x262220 : 0x4a443e,
            size: s.state === 'destroyed' ? 1.15 : 0.72,
            grow: 1.4,
            life: 1.35,
            opacity: 0.46,
          })
        }
      }
    }
    if (collidersChanged) {
      this.world.propagateModifiedBodyPositionsToColliders()
    }

    // 2. Automated Sentry Turret AI, Targeting & Burst Firing
    for (const t of this.turrets) {
      if (!t.streamedActive) continue
      if (t.destroyed) {
        if (fx && dt > 0) {
          t.smokeAccum += dt
          if (t.smokeAccum >= 0.48) {
            t.smokeAccum = 0
            fx.smoke(t.worldCenter.clone(), new V(0, 1.2, 0), {
              color: 0x262220,
              size: 0.7,
              grow: 1.35,
              life: 1.1,
              opacity: 0.44,
            })
          }
        }
        continue
      }

      t.recoil = Math.max(0, t.recoil - dt * 6.0)
      t.barrels.position.z = -t.recoil * 0.14
      t.fireCooldown = Math.max(0, t.fireCooldown - dt)

      if (t.empTimer > 0) {
        t.empTimer = Math.max(0, t.empTimer - dt)
        t.lockTimer = 0
        t.burstLeft = 0
        t.laserBeam.visible = false
        t.eyeMat.color.setHex(Math.sin(time * 34) > 0 ? 0x5cf4ff : 0x162430).multiplyScalar(2.0)
        t.gunPivot.rotation.x = T.MathUtils.lerp(t.gunPivot.rotation.x, 0.34, Math.min(1, dt * 6))
        if (fx && dt > 0) {
          t.smokeAccum += dt
          if (t.smokeAccum >= 0.25) {
            t.smokeAccum = 0
            fx.burst(t.worldCenter, 0x62f2ff, 4, 4.8)
          }
        }
        continue
      }

      if (!t.powered) {
        t.lockTimer = 0
        t.burstLeft = 0
        t.laserBeam.visible = false
        t.eyeMat.color.setHex(0x1e242a)
        t.gunPivot.rotation.x = T.MathUtils.lerp(t.gunPivot.rotation.x, 0.42, Math.min(1, dt * 4))
        continue
      }

      const eyeColor = t.team === 'friendly' ? 0x4cf4ff : 0xff3426
      t.eyeMat.color.setHex(eyeColor).multiplyScalar(2.5)
      t.laserMat.color.setHex(eyeColor).multiplyScalar(2.4)

      if (!hostileActive || dt <= 0) {
        t.laserBeam.visible = false
        t.lockTimer = 0
        const idleYaw = t.baseYaw + Math.sin(time * 0.65 + t.scanPhase) * 0.65
        t.yaw = lerpAngle(t.yaw, idleYaw, Math.min(1, dt * 2.5))
        t.pitch = T.MathUtils.lerp(t.pitch, 0.04, Math.min(1, dt * 3))
        t.headPivot.rotation.y = t.yaw
        t.gunPivot.rotation.x = t.pitch
        continue
      }

      // Find nearest visible opposing target within range (distance-sorted to prune occluded LOS raycasts)
      let bestTarget: TurretTargetCandidate | null = null
      _tmpA.set(t.pos.x, t.pos.y + 1.24, t.pos.z)
      const inRange = this._inRangeCands
      let candCount = 0
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i]
        if (c.team === t.team) continue
        const d = _tmpA.distanceTo(c.aimPos)
        if (d > t.range || d < 1.2) continue
        let entry = inRange[candCount]
        if (!entry) {
          entry = { c, d, idx: i }
          inRange[candCount] = entry
        } else {
          entry.c = c
          entry.d = d
          entry.idx = i
        }
        candCount++
      }
      // Insertion sort ascending by distance, descending by original index on exact ties (matches d > bestDist overwrite)
      for (let i = 1; i < candCount; i++) {
        const cur = inRange[i]
        const curD = cur.d
        const curIdx = cur.idx
        let j = i - 1
        while (j >= 0 && (inRange[j].d > curD || (inRange[j].d === curD && inRange[j].idx < curIdx))) {
          inRange[j + 1] = inRange[j]
          j--
        }
        inRange[j + 1] = cur
      }
      for (let i = 0; i < candCount; i++) {
        const c = inRange[i].c
        if (hasLos(_tmpA, c.aimPos, t)) {
          bestTarget = c
          break
        }
      }

      if (!bestTarget) {
        t.lockTimer = Math.max(0, t.lockTimer - dt * 1.4)
        t.burstLeft = 0
        t.targetKey = ''
        t.laserBeam.visible = false
        const scanYaw = t.baseYaw + Math.sin(time * 0.8 + t.scanPhase) * 0.85
        t.yaw = lerpAngle(t.yaw, scanYaw, Math.min(1, dt * 2.4))
        t.pitch = T.MathUtils.lerp(t.pitch, 0.05, Math.min(1, dt * 3.5))
        t.headPivot.rotation.y = t.yaw
        t.gunPivot.rotation.x = t.pitch
        continue
      }

      // Smoothly slew turret toward target
      _tmpDir.copy(bestTarget.aimPos).sub(_tmpA)
      const dist = _tmpDir.length() || 1
      const desiredYaw = Math.atan2(_tmpDir.x, _tmpDir.z)
      const horiz = Math.hypot(_tmpDir.x, _tmpDir.z) || 0.001
      const desiredPitch = T.MathUtils.clamp(-Math.atan2(_tmpDir.y, horiz), -0.58, 0.58)
      t.yaw = lerpAngle(t.yaw, desiredYaw, Math.min(1, dt * 5.8))
      t.pitch = T.MathUtils.lerp(t.pitch, desiredPitch, Math.min(1, dt * 6.0))
      t.headPivot.rotation.y = t.yaw
      t.gunPivot.rotation.x = t.pitch

      const yawErr = Math.abs(angleDiff(t.yaw, desiredYaw))
      const key = bestTarget.isPlayer ? 'player' : `bot:${bestTarget.botIndex}`
      if (key !== t.targetKey) {
        t.targetKey = key
        t.lockTimer = Math.min(t.lockTimer, 0.25)
      }

      // Show crisp laser targeting sightline while tracking!
      t.laserBeam.visible = true
      t.laserBeam.scale.set(1, 1, Math.min(dist, t.range))
      t.laserMat.opacity = yawErr < 0.16 && t.lockTimer > 0.45 ? 0.72 : 0.32

      if (yawErr < 0.18) {
        t.lockTimer += dt
      } else {
        t.lockTimer = Math.max(0, t.lockTimer - dt * 0.5)
      }

      // Lock-on telegraph (0.72s, or 0.52s with Blackridge hardened bonus) -> 4-round autocannon burst -> recovery
      const lockReq = t.team === 'friendly' && this.turretHardenedBonus ? 0.52 : 0.72
      if (t.lockTimer >= lockReq && t.fireCooldown <= 0) {
        if (t.burstLeft <= 0) t.burstLeft = 4
        t.burstLeft--
        t.recoil = 1
        t.fireCooldown = t.burstLeft > 0 ? 0.15 : 1.35
        // Compute muzzle world origin
        _tmpB.set(0, 0.08, 1.18)
        _quat.setFromEuler(_euler.set(t.pitch, t.yaw, 0, 'YXZ'))
        _tmpB.applyQuaternion(_quat).add(_tmpA)
        const dir = _tmpDir.copy(bestTarget.aimPos).sub(_tmpB).normalize()
        shots.push({
          turretId: t.id,
          team: t.team,
          origin: _tmpB.clone(),
          targetPos: bestTarget.aimPos.clone(),
          dir: dir.clone(),
          targetIsPlayer: bestTarget.isPlayer,
          targetBotIndex: bestTarget.botIndex,
          damage: t.team === 'friendly' ? 18 : 11,
        })
      }
    }

    return shots
  }

  reset() {
    this.ownership = 'hostile'
    // Honor per-base streaming state (dehydrated Sector 06 bases keep colliders disabled, matching
    // `repairBase()`), and drop stale perk/scratch state so a fresh reset can never leak them!
    this.turretHardenedBonus = false
    this.disruptedBases.clear()
    this._inRangeCands.length = 0
    this._reconstitutedOut.length = 0
    for (const s of this.subsystems) {
      const startFriendly = s.initialOwner === 'friendly'
      s.hp = s.maxHp
      s.owner = s.initialOwner
      s.state = startFriendly ? 'captured' : 'intact'
      s.warnedDamaged = false
      s.smokeAccum = 0
      s.selfRepairElapsed = 0
      s.selfRepairBlocked = false
      s.captureState = startFriendly ? 'captured' : 'idle'
      s.captureProgress = startFriendly ? 1 : 0
      s.lastDrawnPct = -1
      s.intactGroup.visible = true
      s.ruinGroup.visible = false
      if (s.harvesterHolo) s.harvesterHolo.visible = false
      this.setCollidersEnabled(s.colliders, s.streamedActive)
      if (s.kind === 'core') this.redrawCoreScreen(s)
    }
    for (const t of this.turrets) {
      t.hp = t.maxHp
      t.team = 'enemy'
      t.powered = true
      t.destroyed = false
      t.empTimer = 0
      t.lockTimer = 0
      t.burstLeft = 0
      t.fireCooldown = 0.4
      t.recoil = 0
      t.targetKey = ''
      t.yaw = t.baseYaw
      t.pitch = 0
      t.headPivot.rotation.y = t.yaw
      t.gunPivot.rotation.x = 0
      t.laserBeam.visible = false
      t.intactGroup.visible = true
      t.ruinGroup.visible = false
      this.setCollidersEnabled([t.bodyCollider, t.eyeCollider], t.streamedActive)
    }
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  dispose() {
    this.disruptedBases.clear()
    this._inRangeCands.length = 0
    for (const s of this.subsystems) {
      for (const c of s.colliders) this.world.removeCollider(c, true)
      s.screenTex?.dispose()
    }
    for (const t of this.turrets) {
      this.world.removeCollider(t.bodyCollider, true)
      this.world.removeCollider(t.eyeCollider, true)
    }
    this.subsystemByHandle.clear()
    this.turretByHandle.clear()
    for (const g of this.ownedGeos) g.dispose()
    for (const m of this.ownedMats) m.dispose()
    this.root.parent?.remove(this.root)
    this.root.traverse((o) => {
      if (o instanceof T.Mesh && o.geometry && !o.geometry.userData?.shared && !this.ownedGeos.includes(o.geometry)) {
        o.geometry.dispose()
      }
    })
  }
}

function angleDiff(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + angleDiff(a, b) * t
}
