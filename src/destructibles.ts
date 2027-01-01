import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import {
  V,
  bake,
  box,
  cylinder,
  decal,
  glass,
  group,
  lit,
  metal,
  polymer,
  random,
  shadow,
  surface,
  texture,
  type Vec,
} from './art'
import { resolveStructureDamage, type WeaponImpactKind } from './impacts'

export type BarrierStage = 0 | 1 | 2 | 3
export type GlassStage = 0 | 1 | 2

export type DestructibleBarrierSegment = {
  kind: 'barrier'
  barrierId: number
  segmentIndex: number
  collider: R.Collider
  worldCenter: Vec
  baseWorldX: number
  baseWorldY: number
  baseWorldZ: number
  baseLocalX: number
  yaw: number
  hp: number
  maxHp: number
  stage: BarrierStage
  vaporized?: boolean
  craterConformed?: boolean
  segGroup: T.Group
  stages: [T.Group, T.Group, T.Group, T.Group]
  barrierShadow?: T.Mesh
}

export type DestructibleGlassPane = {
  kind: 'glass'
  paneId: number
  collider: R.Collider
  worldCenter: Vec
  yaw: number
  normal: Vec
  width: number
  height: number
  seeThrough: boolean
  hp: number
  maxHp: number
  stage: GlassStage
  vaporized?: boolean
  frameDestroyed?: boolean
  novaGrazed?: boolean
  paneGroup: T.Group
  frame: T.Group
  intact: T.Group
  cracked: T.Group
  shattered: T.Group
  supportAnchors: {
    bottom: Vec[]
    top: Vec[]
    sides: Vec[]
    back: Vec[]
  }
}

export type DestructibleFixture = {
  kind: 'fixture'
  fixtureType: 'lamp' | 'beacon'
  collider: R.Collider
  worldCenter: Vec
  broken: boolean
  vaporized?: boolean
  removedByStructure?: boolean
  fixtureGroup: T.Group
  intactMesh: T.Object3D
  brokenMesh: T.Object3D
  beaconMat?: T.MeshBasicMaterial
  supportAnchors: Vec[]
}

export type StructuralDestructibleSyncResult = {
  collapsedGlassFrames: {
    colliderHandle: number
    center: Vec
    width: number
    height: number
    normal: Vec
    hadGlass: boolean
    vaporized: boolean
  }[]
  shearedGlassPanes: {
    colliderHandle: number
    center: Vec
    normal: Vec
  }[]
  collapsedFixtures: {
    colliderHandle: number
    center: Vec
    vaporized: boolean
  }[]
  barriersConformed: number
  barriersChanged: boolean
}

export type DestructibleHitResult = {
  kind: 'barrier' | 'glass' | 'fixture'
  colliderHandle: number
  stageChanged: boolean
  destroyed: boolean
  stage: number
  hp: number
  worldCenter: Vec
  isGlassShatter?: boolean
  isGlassCrack?: boolean
  isBarrierDemolished?: boolean
  isFixturePop?: boolean
  chipScale: number
  thermal: boolean
}

export type DestructibleSurfaceSupport = {
  accept: boolean
  hitRebar?: boolean
  isHazardBand?: boolean
  snappedPos: Vec
  snappedNormal: Vec
  faceU: Vec
  faceV: Vec
  left: number
  right: number
  down: number
  up: number
}

export type GlassPaneSpec = readonly [
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  rotY: number,
  nx: number,
  ny: number,
  nz: number,
  seeThrough?: boolean,
]

export type DestructibleLayout = {
  barriers: readonly (readonly [x: number, z: number, rot: number, y?: number])[]
  glassPanes: readonly GlassPaneSpec[]
  lamps: readonly [x: number, y: number, z: number, rotX?: number][]
  beacons: readonly [x: number, y: number, z: number][]
}

const BARRIER_SPECS: readonly [x: number, z: number, rot: number][] = [
  [5.72, 6.43, -0.18],
  [-2.84, -5.22, 0.1],
  [-9, 7.2, 0],
  [8, -8.82, 0.7],
  [-5.5, 16, 0],
  [-15, -9, 0],
]

function buildRangeDestructibleLayout(): DestructibleLayout {
  const glassPanes: GlassPaneSpec[] = []
  for (let i = 0; i < 6; i++) {
    glassPanes.push([-14.73 + i * 1.37, 5.44, -0.52, 1.24, 1.22, 0, 0, 0, 1, false])
  }
  for (let i = 0; i < 4; i++) {
    glassPanes.push([-6.97, 5.44, -1.4 - i * 1.29, 1.12, 1.22, Math.PI / 2, 1, 0, 0, false])
  }
  const lamps: [number, number, number, number][] = []
  for (const x of [-16, 15]) {
    const z = x > 0 ? -8 : 7
    for (let i = 0; i < 4; i++) {
      for (const h of [9.24, 9.8]) {
        lamps.push([x - 0.89 + i * 0.59, h, z + 0.22, 0.28])
      }
    }
  }
  const beacons: [number, number, number][] = [
    [-9.3, 6.72 + 4.26, -3.8],
    [4.7, 4.98 + 6, -19],
  ]
  return { barriers: BARRIER_SPECS, glassPanes, lamps, beacons }
}

const RANGE_DESTRUCTIBLE_LAYOUT: DestructibleLayout = buildRangeDestructibleLayout()

const SEG_W = 1.185
const SEG_HALF_W = SEG_W * 0.5
const SEG_HALF_D = 0.36
const BARRIER_HEIGHTS: readonly [number, number, number, number] = [1.12, 1.08, 0.72, 0.28]
const DEFAULT_COLLIDER_GROUPS = 0xffffffff >>> 0

type DestructibleMats = {
  cement: T.Material
  rawConcrete: T.Material
  darkConcrete: T.Material
  rebar: T.Material
  rebarHighlight: T.Material
  orange: T.Material
  trim: T.Material
  stripes: T.MeshStandardMaterial
  black: T.Material
  towerGlass: T.Material
  seeThroughGlass: T.Material
  glassGlint: T.Material
  crackedGlass: T.MeshPhysicalMaterial
  crackedSeeThroughGlass: T.MeshPhysicalMaterial
  shardGlass: T.MeshPhysicalMaterial
  darkInterior: T.MeshStandardMaterial
  lampGlow: T.MeshBasicMaterial
  lampDead: T.Material
}

let _mats: DestructibleMats | null = null

function getDestructibleMats(): DestructibleMats {
  if (_mats) return _mats

  const crackedTex = texture(256, 256, (c) => {
    const r = random(3117)
    c.fillStyle = 'rgba(22, 48, 66, 0.92)'
    c.fillRect(0, 0, 256, 256)
    // Frosted milky stress haze across shattered tempered pane
    const haze = c.createRadialGradient(128, 128, 14, 128, 128, 155)
    haze.addColorStop(0, 'rgba(224, 244, 255, 0.72)')
    haze.addColorStop(0.55, 'rgba(185, 220, 240, 0.42)')
    haze.addColorStop(1, 'rgba(140, 185, 210, 0.24)')
    c.fillStyle = haze
    c.fillRect(0, 0, 256, 256)

    // Dense radiating spiderweb fracture lines across whole tempered pane
    c.strokeStyle = 'rgba(244, 252, 255, 0.94)'
    c.lineWidth = 2.0
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + (r() - 0.5) * 0.22
      const len = 120 + r() * 80
      c.beginPath()
      c.moveTo(128, 128)
      c.lineTo(128 + Math.cos(a + 0.06) * (len * 0.48), 128 + Math.sin(a + 0.06) * (len * 0.48))
      c.lineTo(128 + Math.cos(a) * len, 128 + Math.sin(a) * len)
      c.stroke()
    }
    c.strokeStyle = 'rgba(232, 246, 255, 0.76)'
    c.lineWidth = 1.4
    for (const rad of [24, 48, 76, 108, 138]) {
      c.beginPath()
      for (let k = 0; k <= 18; k++) {
        const a = (k / 18) * Math.PI * 2
        const rr = rad * (0.9 + r() * 0.2)
        const px = 128 + Math.cos(a) * rr
        const py = 128 + Math.sin(a) * rr
        if (k === 0) c.moveTo(px, py)
        else c.lineTo(px, py)
      }
      c.closePath()
      c.stroke()
    }
    // Dark central bullet entry perforation
    c.fillStyle = 'rgba(8, 14, 20, 0.95)'
    c.beginPath()
    c.arc(128, 128, 11, 0, Math.PI * 2)
    c.fill()
  })

  const mats: DestructibleMats = {
    cement: surface(0xcec3b0, 'stone', 1, 1),
    rawConcrete: surface(0xa8a093, 'stone', 1, 1),
    darkConcrete: surface(0x6b645c, 'stone', 1, 1),
    rebar: metal(0x5c3624, 0.68, 0.72, 0.9),
    rebarHighlight: metal(0x8a583c, 0.54, 0.78, 1.0),
    orange: polymer(0xe65c19, 0.44, 0.14),
    trim: metal(0x52606b, 0.42, 0.66),
    black: polymer(0x161d25, 0.56),
    stripes: new T.MeshStandardMaterial({
      map: texture(512, 64, (c) => {
        c.fillStyle = '#252420'
        c.fillRect(0, 0, 512, 64)
        c.transform(1, 0, -0.65, 1, 0, 0)
        c.fillStyle = '#efa218'
        for (let i = 0; i <= 8; i++) c.fillRect(i * 64, 0, 32, 64)
        c.setTransform(1, 0, 0, 1, 0, 0)
        c.fillStyle = '#1b181426'
        for (let i = 0; i < 160; i++) {
          c.fillRect((i * 73) % 512, (i * 29) % 64, 4 + (i % 7), 2 + (i % 3))
        }
      }),
      roughness: 0.64,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    towerGlass: glass(0x163042, 0.96, 0.04, 2.25),
    seeThroughGlass: glass(0x88c8dc, 0.34, 0.05, 1.9),
    glassGlint: glass(0x456e85, 0.96, 0.03, 2.4),
    crackedGlass: new T.MeshPhysicalMaterial({
      map: crackedTex,
      roughness: 0.22,
      metalness: 0.08,
      transparent: true,
      opacity: 0.9,
      reflectivity: 0.88,
      clearcoat: 0.85,
      envMapIntensity: 1.6,
    }),
    crackedSeeThroughGlass: new T.MeshPhysicalMaterial({
      map: crackedTex,
      roughness: 0.2,
      metalness: 0.06,
      transparent: true,
      opacity: 0.62,
      reflectivity: 0.9,
      clearcoat: 0.88,
      envMapIntensity: 1.75,
      depthWrite: false,
    }),
    shardGlass: new T.MeshPhysicalMaterial({
      color: 0xaad8ec,
      roughness: 0.1,
      metalness: 0.12,
      transparent: true,
      opacity: 0.72,
      reflectivity: 0.95,
      clearcoat: 1,
      envMapIntensity: 2.0,
    }),
    darkInterior: new T.MeshStandardMaterial({
      color: 0x0b1116,
      roughness: 0.92,
      metalness: 0.05,
    }),
    lampGlow: lit(0xfff0cc, 2.2),
    lampDead: polymer(0x1b2025, 0.52, 0.25),
  }
  _mats = mats
  return mats
}

/** Expose lazy crack/shard/interior destructible materials for startup GPU shader precompilation. */
export function getDestructiblePrewarmMaterials(): T.Material[] {
  const m = getDestructibleMats()
  return [m.crackedGlass, m.crackedSeeThroughGlass, m.shardGlass, m.darkInterior]
}

function buildBarrierSegmentStages(
  segIdx: number, // -1 left, 0 center, +1 right
  seed: number,
  mats: DestructibleMats,
): [T.Group, T.Group, T.Group, T.Group] {
  const r = random(seed)
  const w = SEG_W
  const edgeTrimX = segIdx === -1 ? 0.02 : segIdx === 1 ? -0.02 : 0

  // Stage 0: Clean Intact Jersey Barrier Segment
  const s0 = new T.Group()
  box(s0, mats.cement, 0, 0.37, 0, w, 0.74, 0.78, 0.06)
  box(s0, mats.cement, 0, 0.86, 0, w - 0.015, 0.58, 0.52, 0.055)
  box(s0, mats.orange, 0, 0.88, 0, w - 0.006, 0.26, 0.528)
  for (const side of [-1, 1]) {
    decal(s0, mats.stripes, 0, 0.88, side * 0.27, w - 0.03, 0.27).rotation.y = side < 0 ? Math.PI : 0
  }
  if (segIdx !== 0) {
    box(s0, mats.trim, edgeTrimX, 0.074, 0, 0.4, 0.15, 0.79)
  }
  bake(s0)

  // Stage 1: Chipped & Spalled — chunks blasted off upper corners/face, chipped hazard paint, pale exposed raw concrete!
  const s1 = new T.Group()
  box(s1, mats.cement, 0, 0.36, 0, w, 0.72, 0.78, 0.05)
  // Asymmetric chewed upper shoulder leaving jagged spall notch
  box(s1, mats.cement, -w * 0.22, 0.84, 0, w * 0.54, 0.54, 0.51, 0.04)
  box(s1, mats.rawConcrete, w * 0.22, 0.78, 0, w * 0.52, 0.44, 0.48, 0.03)
  box(s1, mats.darkConcrete, 0.06, 0.74, 0.21, 0.36, 0.22, 0.12, 0.02).rotation.z = 0.24
  box(s1, mats.darkConcrete, -0.18, 0.62, -0.23, 0.34, 0.24, 0.12, 0.02).rotation.z = -0.18
  // Partially stripped hazard band
  box(s1, mats.orange, -w * 0.2, 0.88, 0, w * 0.55, 0.24, 0.518)
  for (const side of [-1, 1]) {
    decal(s1, mats.stripes, -w * 0.2, 0.88, side * 0.264, w * 0.52, 0.25).rotation.y = side < 0 ? Math.PI : 0
  }
  // Exposed corner rebar tip peeking out of chipped upper lip
  cylinder(s1, mats.rebar, w * 0.24, 0.98, 0.04, 0.015, 0.22, 6).rotation.set(0.24, 0, -0.45)
  // Scattered concrete rubble chips around base
  for (let i = 0; i < 4; i++) {
    const cx = (r() - 0.5) * w * 0.85
    const cz = (i % 2 === 0 ? 1 : -1) * (0.44 + r() * 0.16)
    box(
      s1,
      mats.rawConcrete,
      cx,
      0.06,
      cz,
      0.14 + r() * 0.1,
      0.09 + r() * 0.06,
      0.12 + r() * 0.08,
      0.02,
    ).rotation.set(r(), r() * 3, r())
  }
  if (segIdx !== 0) box(s1, mats.trim, edgeTrimX, 0.074, 0, 0.4, 0.15, 0.79)
  bake(s1)
  s1.visible = false

  // Stage 2: Heavily Chewed / Rebar Exposed — upper crest blown down to ~0.72m, jagged stepped fracture, bent rusty rebar cage!
  const s2 = new T.Group()
  box(s2, mats.cement, 0, 0.24, 0, w, 0.48, 0.77, 0.04)
  box(s2, mats.rawConcrete, -w * 0.24, 0.56, -0.02, w * 0.48, 0.34, 0.62, 0.03)
  box(s2, mats.rawConcrete, w * 0.26, 0.5, 0.03, w * 0.44, 0.24, 0.58, 0.03)
  box(s2, mats.darkConcrete, 0.02, 0.48, 0, 0.46, 0.18, 0.54, 0.02).rotation.z = -0.14
  // Jagged concrete fracture teeth
  box(s2, mats.rawConcrete, -0.34, 0.71, 0.06, 0.22, 0.18, 0.36, 0.02).rotation.set(0.1, 0.2, 0.24)
  box(s2, mats.rawConcrete, 0.32, 0.64, -0.08, 0.24, 0.16, 0.34, 0.02).rotation.set(-0.12, -0.18, -0.28)
  // Bent twisted steel rebar rods jutting jaggedly out of the chewed concrete!
  for (let i = 0; i < 5; i++) {
    const rx = -0.4 + i * 0.2 + (r() - 0.5) * 0.06
    const rz = (i % 2 === 0 ? 1 : -1) * 0.11
    const rod = cylinder(
      s2,
      i % 2 === 0 ? mats.rebar : mats.rebarHighlight,
      rx,
      0.72,
      rz,
      0.016,
      0.44 + r() * 0.18,
      6,
    )
    rod.rotation.set((r() - 0.5) * 0.65, 0, (r() - 0.5) * 0.75)
  }
  // Horizontal bent cross-rebar spanning the blown notch
  cylinder(s2, mats.rebar, 0, 0.68, 0.04, 0.015, w * 0.88, 6).rotation.set(0.08, 0.12, Math.PI / 2 + 0.06)
  // Scattered concrete chunks & broken orange paint slab at base
  for (let i = 0; i < 7; i++) {
    const cx = (r() - 0.5) * w * 0.95
    const cz = (i % 2 === 0 ? 1 : -1) * (0.45 + r() * 0.28)
    box(
      s2,
      i === 2 ? mats.orange : i % 2 === 0 ? mats.rawConcrete : mats.darkConcrete,
      cx,
      0.07,
      cz,
      0.16 + r() * 0.14,
      0.1 + r() * 0.09,
      0.14 + r() * 0.12,
      0.02,
    ).rotation.set(r() * 1.2, r() * 3, r() * 1.2)
  }
  if (segIdx !== 0) box(s2, mats.trim, edgeTrimX, 0.074, 0, 0.4, 0.15, 0.79)
  bake(s2)
  s2.visible = false

  // Stage 3: Demolished Rubble Stub (~0.28m) — cover completely breached, bullets fly straight over twisted rebar & rubble!
  const s3 = new T.Group()
  box(s3, mats.rawConcrete, 0, 0.11, 0, w * 0.96, 0.22, 0.74, 0.03)
  box(s3, mats.darkConcrete, -0.22, 0.2, 0.04, 0.42, 0.16, 0.52, 0.025).rotation.set(0.08, 0.15, 0.16)
  box(s3, mats.rawConcrete, 0.26, 0.19, -0.06, 0.38, 0.15, 0.48, 0.025).rotation.set(-0.08, -0.2, -0.18)
  // Twisted splayed rebar stumps emerging from shattered concrete footing
  for (let i = 0; i < 4; i++) {
    const rx = -0.36 + i * 0.24
    const rod = cylinder(s3, mats.rebar, rx, 0.27, (i % 2 ? 1 : -1) * 0.12, 0.015, 0.34, 6)
    rod.rotation.set((r() - 0.5) * 1.1, 0, (r() - 0.5) * 1.15)
  }
  // Rubble debris pile strewn across both sides of the collapsed barrier
  for (let i = 0; i < 10; i++) {
    const cx = (r() - 0.5) * w * 1.15
    const cz = (i % 2 === 0 ? 1 : -1) * (0.36 + r() * 0.44)
    box(
      s3,
      i === 3 ? mats.orange : i % 3 === 0 ? mats.cement : i % 2 === 0 ? mats.rawConcrete : mats.darkConcrete,
      cx,
      0.065,
      cz,
      0.14 + r() * 0.18,
      0.08 + r() * 0.1,
      0.14 + r() * 0.15,
      0.02,
    ).rotation.set(r() * 1.6, r() * 3.1, r() * 1.6)
  }
  bake(s3)
  s3.visible = false

  return [s0, s1, s2, s3]
}

function buildGlassPaneVisuals(
  w: number,
  h: number,
  mats: DestructibleMats,
  seeThrough = false,
): { frame: T.Group; intact: T.Group; cracked: T.Group; shattered: T.Group } {
  const frame = new T.Group()
  // Recessed darkened observation room interior backing behind opaque bunker windows (omitted for see-through lab windows!)
  if (!seeThrough) {
    box(frame, mats.darkInterior, 0, 0, -0.065, w - 0.04, h - 0.04, 0.04)
  }
  // Crisp perimeter mullion frame around the glass opening
  const t = 0.055
  box(frame, mats.black, 0, h * 0.5 + t * 0.5, -0.02, w + t * 2, t, 0.11)
  box(frame, mats.black, 0, -h * 0.5 - t * 0.5, -0.02, w + t * 2, t, 0.11)
  box(frame, mats.black, -w * 0.5 - t * 0.5, 0, -0.02, t, h, 0.11)
  box(frame, mats.black, w * 0.5 + t * 0.5, 0, -0.02, t, h, 0.11)
  bake(frame)

  const intact = new T.Group()
  if (seeThrough) {
    box(intact, mats.seeThroughGlass, 0, 0, 0, w, h, 0.035)
  } else {
    box(intact, mats.towerGlass, 0, 0, 0, w, h, 0.045)
    box(intact, mats.glassGlint, 0, h * 0.35, 0.032, w, h * 0.21, 0.022)
  }
  bake(intact)

  const cracked = new T.Group()
  box(cracked, seeThrough ? mats.crackedSeeThroughGlass : mats.crackedGlass, 0, 0, 0.005, w, h, 0.04)
  bake(cracked)
  cracked.visible = false

  // Jagged translucent glass teeth clinging inside the broken perimeter frame!
  const shattered = new T.Group()
  const shards: readonly [number, number, number, number, number][] = [
    [-w * 0.42, h * 0.42, 0.22, 0.24, 0.36],
    [w * 0.41, h * 0.4, 0.24, 0.22, -0.44],
    [-w * 0.43, -h * 0.41, 0.2, 0.25, -0.32],
    [w * 0.42, -h * 0.42, 0.25, 0.2, 0.4],
    [-w * 0.14, h * 0.46, 0.22, 0.11, 0.18],
    [w * 0.18, -h * 0.46, 0.24, 0.12, -0.22],
    [-w * 0.47, 0.05, 0.11, 0.24, 0.25],
    [w * 0.47, -0.08, 0.1, 0.22, -0.28],
  ]
  for (const [sx, sy, sw, sh, rz] of shards) {
    const tooth = box(shattered, mats.shardGlass, sx, sy, 0.004, sw, sh, 0.024)
    tooth.rotation.z = rz
  }
  bake(shattered)
  shattered.visible = false

  return { frame, intact, cracked, shattered }
}

/**
 * First-class Destructible Environment Manager for Dustfall Range:
 * - 6 three-segment Concrete Jersey Barriers (18 destructible segments: Intact -> Chipped -> Exposed Rebar -> Breached Rubble)
 * - 10 Bunker Observation Glass Panes (Intact -> Spiderweb Cracked -> Shattered Open Frame with jagged glass teeth)
 * - 16 Floodlight Tower Lamps & 2 Radio Mast Aviation Beacons (shootable explosive light fixtures!)
 * All geometry & colliders are pre-allocated at startup and cleanly restored on `reset()` with ZERO leaks!
 */
export class DestructibleEnvironment {
  root: T.Group
  barriers: DestructibleBarrierSegment[] = []
  glassPanes: DestructibleGlassPane[] = []
  fixtures: DestructibleFixture[] = []
  alarmMode = false
  private activeSeeThroughGlassCount = 0
  private byCollider = new Map<
    number,
    DestructibleBarrierSegment | DestructibleGlassPane | DestructibleFixture
  >()

  constructor(
    private scene: T.Scene,
    private world: R.World,
    layout: DestructibleLayout = RANGE_DESTRUCTIBLE_LAYOUT,
  ) {
    const mats = getDestructibleMats()
    this.root = group(scene)

    // 1. Build Concrete Jersey Barriers (3 independent destructible segments each!)
    layout.barriers.forEach(([bx, bz, rot, by = 0], barrierId) => {
      const cos = Math.cos(rot)
      const sin = Math.sin(rot)
      // Shadow spans whole barrier
      const bGroup = group(this.root, bx, by, bz)
      bGroup.rotation.y = rot
      const barrierShadow = shadow(bGroup, 0, 0, 5.68, 1.71)

      const q = new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), rot)
      for (const segIdx of [-1, 0, 1]) {
        const localX = segIdx * SEG_W
        const wx = bx + cos * localX
        const wz = bz - sin * localX
        const segGroup = group(bGroup, localX, 0, 0)
        const stages = buildBarrierSegmentStages(segIdx, 4000 + barrierId * 97 + (segIdx + 2) * 31, mats)
        segGroup.add(stages[0], stages[1], stages[2], stages[3])

        const halfH = BARRIER_HEIGHTS[0] * 0.5
        const collider = world.createCollider(
          R.ColliderDesc.cuboid(SEG_HALF_W, halfH, SEG_HALF_D)
            .setTranslation(wx, by + halfH, wz)
            .setRotation(q),
        )
        const seg: DestructibleBarrierSegment = {
          kind: 'barrier',
          barrierId,
          segmentIndex: segIdx + 1,
          collider,
          worldCenter: new V(wx, by + halfH, wz),
          baseWorldX: wx,
          baseWorldY: by,
          baseWorldZ: wz,
          baseLocalX: localX,
          yaw: rot,
          hp: 100,
          maxHp: 100,
          stage: 0,
          vaporized: false,
          craterConformed: false,
          segGroup,
          stages,
          barrierShadow,
        }
        this.barriers.push(seg)
        this.byCollider.set(collider.handle, seg)
      }
    })

    // 2. Build Destructible Observation Glass Panes
    layout.glassPanes.forEach(([gx, gy, gz, gw, gh, rotY, nx, ny, nz, seeThrough], paneId) => {
      this.addGlassPane(paneId, gx, gy, gz, gw, gh, rotY, new V(nx, ny, nz), mats, !!seeThrough)
    })

    // 3. Build Shootable Floodlight Tower Lamps
    for (const [lx, h, lz, rotX = 0.28] of layout.lamps) {
      const fGroup = group(this.root, lx, h, lz)
      fGroup.rotation.x = rotX
      const intactMesh = box(fGroup, mats.lampGlow, 0, 0, 0, 0.49, 0.44, 0.16)
      const brokenMesh = box(fGroup, mats.lampDead, 0, 0, -0.02, 0.46, 0.41, 0.12)
      brokenMesh.visible = false
      const collider = world.createCollider(R.ColliderDesc.cuboid(0.26, 0.24, 0.12).setTranslation(lx, h, lz))
      const fix: DestructibleFixture = {
        kind: 'fixture',
        fixtureType: 'lamp',
        collider,
        worldCenter: new V(lx, h, lz),
        broken: false,
        vaporized: false,
        removedByStructure: false,
        fixtureGroup: fGroup,
        intactMesh,
        brokenMesh,
        supportAnchors: [],
      }
      this.fixtures.push(fix)
      this.byCollider.set(collider.handle, fix)
    }

    // 4. Build Shootable Aviation / Security Alarm Beacons
    for (const [mx, my, mz] of layout.beacons) {
      const fGroup = group(this.root, mx, my, mz)
      const beaconMat = lit(0xff2c12, 2.5)
      const intactMesh = cylinder(fGroup, beaconMat, 0, 0, 0, 0.085, 0.18)
      const brokenMesh = cylinder(fGroup, mats.lampDead, 0, -0.04, 0, 0.075, 0.09)
      brokenMesh.visible = false
      const collider = world.createCollider(
        R.ColliderDesc.cuboid(0.14, 0.16, 0.14).setTranslation(mx, my, mz),
      )
      const fix: DestructibleFixture = {
        kind: 'fixture',
        fixtureType: 'beacon',
        collider,
        worldCenter: new V(mx, my, mz),
        broken: false,
        vaporized: false,
        removedByStructure: false,
        fixtureGroup: fGroup,
        intactMesh,
        brokenMesh,
        beaconMat,
        supportAnchors: [],
      }
      this.fixtures.push(fix)
      this.byCollider.set(collider.handle, fix)
    }
  }

  private addGlassPane(
    paneId: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    rotY: number,
    normal: Vec,
    mats: DestructibleMats,
    seeThrough = false,
  ) {
    const pGroup = group(this.root, x, y, z)
    pGroup.rotation.y = rotY
    const { frame, intact, cracked, shattered } = buildGlassPaneVisuals(width, height, mats, seeThrough)
    pGroup.add(frame, intact, cracked, shattered)

    const q = new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), rotY)
    const collider = this.world.createCollider(
      R.ColliderDesc.cuboid(width * 0.5, height * 0.5, 0.04)
        .setTranslation(x, y, z)
        .setRotation(q),
    )
    const pane: DestructibleGlassPane = {
      kind: 'glass',
      paneId,
      collider,
      worldCenter: new V(x, y, z),
      yaw: rotY,
      normal: normal.clone(),
      width,
      height,
      seeThrough,
      hp: 40,
      maxHp: 40,
      stage: 0,
      vaporized: false,
      frameDestroyed: false,
      novaGrazed: false,
      paneGroup: pGroup,
      frame,
      intact,
      cracked,
      shattered,
      supportAnchors: { bottom: [], top: [], sides: [], back: [] },
    }
    this.glassPanes.push(pane)
    this.byCollider.set(collider.handle, pane)
    if (pane.seeThrough) this.activeSeeThroughGlassCount++
  }

  /** Return all glass pane visual groups for Nova-only GPU edge-shearing. */
  getGlassRootObjects(): T.Object3D[] {
    return this.glassPanes.map((p) => p.paneGroup)
  }

  /**
   * Automatically calibrate wall/sill/lintel/backing structural support anchors for every glass window
   * and mounted lamp/beacon in the sector (zero hardcoded sector layouts — works on any open-world building!).
   */
  initStructuralSupports(
    hasSolidSupportAt: (
      x: number,
      y: number,
      z: number,
      pad?: number,
      includeVisualOnly?: boolean,
    ) => boolean,
  ) {
    for (const pane of this.glassPanes) {
      const a = pane.supportAnchors
      a.bottom.length = 0
      a.top.length = 0
      a.sides.length = 0
      a.back.length = 0

      const cos = Math.cos(pane.yaw)
      const sin = Math.sin(pane.yaw)
      const ux = cos
      const uz = -sin
      let nx = pane.normal.x
      let nz = pane.normal.z
      const nLen = Math.hypot(nx, nz)
      if (nLen > 1e-4) {
        nx /= nLen
        nz /= nLen
      } else {
        nx = sin
        nz = cos
      }

      const cx = pane.worldCenter.x
      const cy = pane.worldCenter.y
      const cz = pane.worldCenter.z
      const halfW = pane.width * 0.5
      const halfH = pane.height * 0.5

      for (const uFrac of [-0.38, 0, 0.38]) {
        const bx = cx + ux * (uFrac * pane.width)
        const bz = cz + uz * (uFrac * pane.width)
        const by = cy - halfH - 0.16
        if (hasSolidSupportAt(bx, by, bz, 0.12, true)) a.bottom.push(new V(bx, by, bz))
        const ty = cy + halfH + 0.16
        if (hasSolidSupportAt(bx, ty, bz, 0.12, true)) a.top.push(new V(bx, ty, bz))
      }

      for (const uSign of [-1, 1]) {
        const sx = cx + ux * (uSign * (halfW + 0.16))
        const sz = cz + uz * (uSign * (halfW + 0.16))
        if (hasSolidSupportAt(sx, cy, sz, 0.12, true)) a.sides.push(new V(sx, cy, sz))
      }

      if (!pane.seeThrough) {
        for (const uFrac of [-0.32, 0.32]) {
          for (const vFrac of [-0.32, 0.32]) {
            const px = cx + ux * (uFrac * pane.width) - nx * 0.24
            const py = cy + vFrac * pane.height
            const pz = cz + uz * (uFrac * pane.width) - nz * 0.24
            if (hasSolidSupportAt(px, py, pz, 0.12, true)) a.back.push(new V(px, py, pz))
          }
        }
      }
    }

    const fixOffsets: readonly [number, number, number][] = [
      [0, -0.28, 0],
      [0, -0.56, 0],
      [0, 0.28, 0],
      [0, 0, -0.3],
      [0, 0, 0.3],
      [-0.3, 0, 0],
      [0.3, 0, 0],
    ]
    for (const fix of this.fixtures) {
      fix.supportAnchors.length = 0
      for (const [ox, oy, oz] of fixOffsets) {
        const px = fix.worldCenter.x + ox
        const py = fix.worldCenter.y + oy
        const pz = fix.worldCenter.z + oz
        if (hasSolidSupportAt(px, py, pz, 0.14, true)) {
          fix.supportAnchors.push(new V(px, py, pz))
        }
      }
    }
  }

  lookupCollider(collider: R.Collider) {
    return this.byCollider.get(collider.handle)
  }

  lookupColliderHandle(handle: number) {
    return this.byCollider.get(handle)
  }

  isDestructibleHandle(handle: number): boolean {
    return this.byCollider.has(handle)
  }

  isGlassCollider(collider: R.Collider): boolean {
    return this.byCollider.get(collider.handle)?.kind === 'glass'
  }

  isSeeThroughGlassCollider(collider: R.Collider): boolean {
    const entry = this.byCollider.get(collider.handle)
    return entry?.kind === 'glass' && entry.seeThrough
  }

  hasActiveSeeThroughGlass(): boolean {
    return this.root.visible && this.activeSeeThroughGlassCount > 0
  }

  isSeeThroughGlassHandle(handle: number): boolean {
    const entry = this.byCollider.get(handle)
    return (
      !!entry &&
      entry.kind === 'glass' &&
      entry.seeThrough &&
      entry.stage < 2 &&
      !entry.frameDestroyed &&
      entry.paneGroup.visible
    )
  }

  isFixtureCollider(collider: R.Collider): boolean {
    return this.byCollider.get(collider.handle)?.kind === 'fixture'
  }

  /** Minimum Y threshold above which old decals on a barrier segment must be purged when it degrades to `stage`. */
  clearHeightForBarrierStage(stage: BarrierStage): number {
    if (stage >= 3) return -Infinity
    if (stage === 2) return 0.42
    if (stage === 1) return 0.56
    return Infinity
  }

  private neighborBarrierStage(seg: DestructibleBarrierSegment, deltaIdx: -1 | 1): BarrierStage | null {
    const targetIdx = seg.segmentIndex + deltaIdx
    if (targetIdx < 0 || targetIdx > 2) return null
    for (let i = 0; i < this.barriers.length; i++) {
      const other = this.barriers[i]
      if (other.barrierId === seg.barrierId && other.segmentIndex === targetIdx) return other.stage
    }
    return null
  }

  /**
   * Project a hit on a destructible Jersey barrier segment onto its TRUE stepped visual surface for the current
   * stage, returning exact face clip bounds (so decals NEVER float 10cm off the upper hazard face, hang off top/ends,
   * or hover over exposed rebar!).
   */
  resolveBarrierSurfaceHit(
    seg: DestructibleBarrierSegment,
    hitPt: Vec,
    envNormal: Vec,
  ): DestructibleSurfaceSupport {
    const cos = Math.cos(seg.yaw)
    const sin = Math.sin(seg.yaw)
    const dx = hitPt.x - seg.worldCenter.x
    const dz = hitPt.z - seg.worldCenter.z
    // Inverse rotation by seg.yaw (Three.js rotation.y: wx = lx*cos + lz*sin, wz = -lx*sin + lz*cos)
    const lx = dx * cos - dz * sin
    const ly = hitPt.y
    const lz = dx * sin + dz * cos

    const lnx = envNormal.x * cos - envNormal.z * sin
    const lny = envNormal.y
    const lnz = envNormal.x * sin + envNormal.z * cos

    const toWorldPos = (x: number, y: number, z: number) =>
      new V(seg.worldCenter.x + x * cos + z * sin, y, seg.worldCenter.z - x * sin + z * cos)
    const toWorldDir = (x: number, y: number, z: number) =>
      new V(x * cos + z * sin, y, -x * sin + z * cos).normalize()

    const reject = (hitRebar = false): DestructibleSurfaceSupport => ({
      accept: false,
      hitRebar,
      isHazardBand: false,
      snappedPos: hitPt.clone(),
      snappedNormal: envNormal.clone(),
      faceU: new V(1, 0, 0),
      faceV: new V(0, 1, 0),
      left: 0,
      right: 0,
      down: 0,
      up: 0,
    })

    if (seg.stage >= 3) return reject(true)

    // Stage 2: chewed down to ~0.72m with jagged teeth & exposed twisted steel rebar above y = 0.47m
    if (seg.stage === 2) {
      if (ly > 0.46) return reject(true)
      const minX = -0.56
      const maxX = 0.56
      const minY = 0.02
      const maxY = 0.45
      const depthHalf = 0.382
      if (Math.abs(lnz) >= Math.abs(lnx) && Math.abs(lnz) >= Math.abs(lny)) {
        const s = lnz >= 0 ? 1 : -1
        const cx = T.MathUtils.clamp(lx, minX, maxX)
        const cy = T.MathUtils.clamp(ly, minY, maxY)
        const leftNeighbor = this.neighborBarrierStage(seg, -1)
        const rightNeighbor = this.neighborBarrierStage(seg, 1)
        const extL = leftNeighbor !== null && leftNeighbor <= 2 ? 0.45 : 0
        const extR = rightNeighbor !== null && rightNeighbor <= 2 ? 0.45 : 0
        const faceU = toWorldDir(s, 0, 0)
        const faceV = new V(0, 1, 0)
        return {
          accept: true,
          isHazardBand: false,
          snappedPos: toWorldPos(cx, cy, s * depthHalf),
          snappedNormal: toWorldDir(0, 0, s),
          faceU,
          faceV,
          left: s > 0 ? cx - minX + extL : maxX - cx + extR,
          right: s > 0 ? maxX - cx + extR : cx - minX + extL,
          down: cy - minY,
          up: maxY - cy,
        }
      }
      return reject(false)
    }

    // Stage 1: chipped right shoulder + intact left shoulder + intact lower plinth
    if (seg.stage === 1) {
      if (ly > 0.94 && lx > 0.02) return reject(true) // Exposed corner rebar tip!
      if (ly > 1.05) return reject(false)
      const isUpper = ly > 0.7
      if (Math.abs(lnz) >= Math.abs(lnx) && Math.abs(lnz) >= Math.abs(lny)) {
        const s = lnz >= 0 ? 1 : -1
        let minX = -0.56
        let maxX = 0.56
        let minY = 0.02
        let maxY = 0.69
        let depthHalf = 0.386
        let hazard = false
        if (isUpper) {
          if (lx <= 0.04) {
            minX = -0.55
            maxX = 0.03
            minY = 0.7
            maxY = 1.05
            depthHalf = 0.262
            hazard = ly >= 0.75 && ly <= 1.01
          } else {
            minX = 0.03
            maxX = 0.53
            minY = 0.7
            maxY = 0.94
            depthHalf = 0.242
          }
        }
        const cx = T.MathUtils.clamp(lx, minX, maxX)
        const cy = T.MathUtils.clamp(ly, minY, maxY)
        const leftNeighbor = this.neighborBarrierStage(seg, -1)
        const rightNeighbor = this.neighborBarrierStage(seg, 1)
        const extL =
          !isUpper && leftNeighbor !== null && leftNeighbor <= 1
            ? 0.45
            : isUpper && lx <= 0.04 && leftNeighbor === 0
              ? 0.35
              : 0
        const extR = !isUpper && rightNeighbor !== null && rightNeighbor <= 1 ? 0.45 : 0
        return {
          accept: true,
          isHazardBand: hazard,
          snappedPos: toWorldPos(cx, cy, s * depthHalf),
          snappedNormal: toWorldDir(0, 0, s),
          faceU: toWorldDir(s, 0, 0),
          faceV: new V(0, 1, 0),
          left: s > 0 ? cx - minX + extL : maxX - cx + extR,
          right: s > 0 ? maxX - cx + extR : cx - minX + extL,
          down: cy - minY,
          up: maxY - cy,
        }
      }
      return reject(false)
    }

    // Stage 0: Clean Intact Jersey Barrier Segment (stepped lower plinth depth 0.78, upper hazard neck depth 0.52)
    const leftNeighbor = this.neighborBarrierStage(seg, -1)
    const rightNeighbor = this.neighborBarrierStage(seg, 1)
    const leftIntact = leftNeighbor === 0
    const rightIntact = rightNeighbor === 0

    // Top cap hit
    if (lny > 0.62) {
      const minX = -0.56
      const maxX = 0.56
      const minZ = -0.24
      const maxZ = 0.24
      const cx = T.MathUtils.clamp(lx, minX, maxX)
      const cz = T.MathUtils.clamp(lz, minZ, maxZ)
      return {
        accept: true,
        isHazardBand: false,
        snappedPos: toWorldPos(cx, 1.148, cz),
        snappedNormal: new V(0, 1, 0),
        faceU: toWorldDir(1, 0, 0),
        faceV: toWorldDir(0, 0, -1),
        left: cx - minX + (leftIntact ? 0.45 : 0),
        right: maxX - cx + (rightIntact ? 0.45 : 0),
        down: maxZ - cz,
        up: cz - minZ,
      }
    }

    // Side end-cap hit
    if (Math.abs(lnx) > Math.abs(lnz) && Math.abs(lnx) > 0.55) {
      const s = lnx >= 0 ? 1 : -1
      const isUpper = ly > 0.72
      const halfZ = isUpper ? 0.245 : 0.375
      const minY = isUpper ? 0.72 : 0.02
      const maxY = isUpper ? 1.12 : 0.72
      const cz = T.MathUtils.clamp(lz, -halfZ, halfZ)
      const cy = T.MathUtils.clamp(ly, minY, maxY)
      return {
        accept: true,
        isHazardBand: isUpper && ly >= 0.75 && ly <= 1.01,
        snappedPos: toWorldPos(s * (isUpper ? 0.58 : 0.588), cy, cz),
        snappedNormal: toWorldDir(s, 0, 0),
        faceU: toWorldDir(0, 0, -s),
        faceV: new V(0, 1, 0),
        left: s > 0 ? halfZ - cz : cz + halfZ,
        right: s > 0 ? cz + halfZ : halfZ - cz,
        down: cy - minY,
        up: maxY - cy,
      }
    }

    // Front/back concrete or hazard-stripe face!
    const s = lnz >= 0 ? 1 : -1
    const isUpper = ly > 0.72
    const minX = isUpper ? -0.56 : -0.575
    const maxX = isUpper ? 0.56 : 0.575
    const minY = isUpper ? 0.72 : 0.02
    const maxY = isUpper ? 1.125 : 0.72
    const depthHalf = isUpper ? 0.273 : 0.391
    const cx = T.MathUtils.clamp(lx, minX, maxX)
    const cy = T.MathUtils.clamp(ly, minY, maxY)
    const extL = isUpper ? (leftIntact ? 0.45 : 0) : leftNeighbor !== null && leftNeighbor <= 1 ? 0.45 : 0
    const extR = isUpper ? (rightIntact ? 0.45 : 0) : rightNeighbor !== null && rightNeighbor <= 1 ? 0.45 : 0
    return {
      accept: true,
      isHazardBand: isUpper && ly >= 0.75 && ly <= 1.01,
      snappedPos: toWorldPos(cx, cy, s * depthHalf),
      snappedNormal: toWorldDir(0, 0, s),
      faceU: toWorldDir(s, 0, 0),
      faceV: new V(0, 1, 0),
      left: s > 0 ? cx - minX + extL : maxX - cx + extR,
      right: s > 0 ? maxX - cx + extR : cx - minX + extL,
      down: cy - minY,
      up: maxY - cy,
    }
  }

  /** Compute exact surface clip bounds for a cracked DestructibleGlassPane so fractures stay inside mullions. */
  resolveGlassSurfaceHit(
    pane: DestructibleGlassPane,
    hitPt: Vec,
    envNormal: Vec,
  ): DestructibleSurfaceSupport {
    const n = new V(pane.normal.x, 0, pane.normal.z)
    if (n.lengthSq() < 1e-6) n.set(Math.sin(pane.yaw), 0, Math.cos(pane.yaw))
    else n.normalize()
    const rel = hitPt.clone().sub(pane.worldCenter)
    const sideDot = envNormal.dot(n)
    if (sideDot < -1e-4 || (Math.abs(sideDot) <= 1e-4 && rel.dot(n) < -1e-4)) n.negate()
    const faceV = new V(0, 1, 0)
    const faceU = new V().crossVectors(faceV, n).normalize()
    const u = rel.dot(faceU)
    const v = rel.dot(faceV)
    const halfW = pane.width * 0.48
    const halfH = pane.height * 0.48
    const cu = T.MathUtils.clamp(u, -halfW, halfW)
    const cv = T.MathUtils.clamp(v, -halfH, halfH)
    const snappedPos = pane.worldCenter
      .clone()
      .addScaledVector(faceU, cu)
      .addScaledVector(faceV, cv)
      .addScaledVector(n, 0.022)
    return {
      accept: pane.stage < 2,
      snappedPos,
      snappedNormal: n,
      faceU,
      faceV,
      left: cu + halfW,
      right: halfW - cu,
      down: cv + halfH,
      up: halfH - cv,
    }
  }

  /** Fraction [0..1] of segments in a concrete barrier (0..5) still offering solid cover (stage < 2). */
  barrierCoverIntegrity(barrierId: number): number {
    let total = 0
    let intact = 0
    for (let i = 0; i < this.barriers.length; i++) {
      const seg = this.barriers[i]
      if (seg.barrierId !== barrierId) continue
      total++
      if (seg.stage < 2) intact++
    }
    return total > 0 ? intact / total : 1
  }

  /** Damage stage (0..3) of the barrier segment closest to `pos` for barrierId 0..5. */
  barrierStageAt(barrierId: number, pos: Vec): BarrierStage {
    let bestDistSq = Infinity
    let bestStage: BarrierStage = 0
    for (let i = 0; i < this.barriers.length; i++) {
      const seg = this.barriers[i]
      if (seg.barrierId !== barrierId) continue
      const dx = seg.worldCenter.x - pos.x
      const dz = seg.worldCenter.z - pos.z
      const dSq = dx * dx + dz * dz
      if (dSq < bestDistSq) {
        bestDistSq = dSq
        bestStage = seg.stage
      }
    }
    return bestStage
  }

  private syncBarrierSegment(seg: DestructibleBarrierSegment) {
    for (let i = 0; i < 4; i++) seg.stages[i].visible = !seg.vaporized && seg.stage === i
    const h = BARRIER_HEIGHTS[seg.stage]
    const halfH = h * 0.5
    seg.collider.setHalfExtents({ x: SEG_HALF_W, y: halfH, z: SEG_HALF_D })
    if (!seg.craterConformed) {
      seg.collider.setTranslation({ x: seg.baseWorldX, y: seg.baseWorldY + halfH, z: seg.baseWorldZ })
      seg.worldCenter.set(seg.baseWorldX, seg.baseWorldY + halfH, seg.baseWorldZ)
    } else {
      const yBase = seg.baseWorldY + seg.segGroup.position.y
      const up = new V(0, 1, 0).applyQuaternion(seg.segGroup.getWorldQuaternion(new T.Quaternion()))
      const cx = seg.baseWorldX + up.x * halfH
      const cy = yBase + up.y * halfH
      const cz = seg.baseWorldZ + up.z * halfH
      seg.collider.setTranslation({ x: cx, y: cy, z: cz })
      seg.worldCenter.set(cx, cy, cz)
    }
  }

  private syncGlassPane(pane: DestructibleGlassPane) {
    const gone = !!pane.vaporized || !!pane.frameDestroyed
    pane.frame.visible = !gone
    pane.intact.visible = !gone && pane.stage === 0
    pane.cracked.visible = !gone && pane.stage === 1
    pane.shattered.visible = !gone && pane.stage === 2
    if (!gone && pane.stage < 2) {
      pane.collider.setCollisionGroups(DEFAULT_COLLIDER_GROUPS)
      pane.collider.setSolverGroups(DEFAULT_COLLIDER_GROUPS)
      pane.collider.setEnabled(true)
    } else {
      // Zero interaction groups before disabling to avoid Rapier 0.19 ghost-collider cache hits.
      pane.collider.setCollisionGroups(0)
      pane.collider.setSolverGroups(0)
      pane.collider.setEnabled(false)
    }
  }

  private distanceToGlassPaneObb(pane: DestructibleGlassPane, pt: Vec): number {
    const cos = Math.cos(pane.yaw)
    const sin = Math.sin(pane.yaw)
    const dx = pt.x - pane.worldCenter.x
    const dy = pt.y - pane.worldCenter.y
    const dz = pt.z - pane.worldCenter.z
    const lx = dx * cos - dz * sin
    const lz = dx * sin + dz * cos
    const halfW = pane.width * 0.5 + 0.06
    const halfH = pane.height * 0.5 + 0.06
    const halfD = 0.08
    const ox = Math.max(0, Math.abs(lx) - halfW)
    const oy = Math.max(0, Math.abs(dy) - halfH)
    const oz = Math.max(0, Math.abs(lz) - halfD)
    return Math.hypot(ox, oy, oz)
  }

  private isGlassPaneSupported(
    pane: DestructibleGlassPane,
    hasSolidSupportAt: (
      x: number,
      y: number,
      z: number,
      pad?: number,
      includeVisualOnly?: boolean,
    ) => boolean,
  ): boolean {
    const a = pane.supportAnchors
    if (!pane.seeThrough && a.back.length >= 2) {
      let aliveBack = 0
      for (let i = 0; i < a.back.length; i++) {
        const p = a.back[i]
        if (hasSolidSupportAt(p.x, p.y, p.z, 0.1, true)) aliveBack++
      }
      return aliveBack >= Math.ceil(a.back.length * 0.75)
    }

    let aliveBottom = 0
    for (let i = 0; i < a.bottom.length; i++) {
      const p = a.bottom[i]
      if (hasSolidSupportAt(p.x, p.y, p.z, 0.1, true)) aliveBottom++
    }
    let aliveTop = 0
    for (let i = 0; i < a.top.length; i++) {
      const p = a.top[i]
      if (hasSolidSupportAt(p.x, p.y, p.z, 0.1, true)) aliveTop++
    }
    let aliveSides = 0
    for (let i = 0; i < a.sides.length; i++) {
      const p = a.sides[i]
      if (hasSolidSupportAt(p.x, p.y, p.z, 0.1, true)) aliveSides++
    }

    if (a.bottom.length >= 2 && aliveBottom < 2) return false
    if (a.top.length >= 2 && aliveTop < 2) return false
    const totalOrig = a.bottom.length + a.top.length + a.sides.length
    if (totalOrig >= 2 && (aliveBottom + aliveTop + aliveSides) / totalOrig < 0.65) return false
    return true
  }

  private destroyGlassPaneFrame(pane: DestructibleGlassPane, vaporized: boolean): boolean {
    const hadGlass = pane.stage < 2
    if (pane.seeThrough && hadGlass) {
      this.activeSeeThroughGlassCount = Math.max(0, this.activeSeeThroughGlassCount - 1)
    }
    pane.frameDestroyed = true
    if (vaporized) pane.vaporized = true
    pane.hp = 0
    pane.stage = 2
    this.syncGlassPane(pane)
    return hadGlass
  }

  /** Destroy and hide all glass pane frames (e.g. when a compound/citadel collapses or is vaporized), keeping see-through counters & colliders in sync. */
  destroyAllGlassFrames(vaporized = false): void {
    let dirty = false
    for (const pane of this.glassPanes) {
      if (!(pane.frameDestroyed && (!vaporized || pane.vaporized))) {
        this.destroyGlassPaneFrame(pane, vaporized)
        dirty = true
      }
      pane.paneGroup.visible = false
    }
    if (dirty) {
      this.world.propagateModifiedBodyPositionsToColliders()
    }
  }

  /**
   * Synchronize window frames, shootable fixtures, and Jersey barriers after ANY structural HE/Nova carve
   * or architectural collapse:
   * - HE blasts touching a window OR removing its supporting sill/lintel/posts collapse the ENTIRE frame cleanly!
   * - Nova blasts vaporize engulfed/unsupported frames, while grazing a supported edge cleanly shears it via GPU shader!
   * - Lamps & beacons inside a blast or losing wall/tower support vanish completely (zero hovering dead stubs!).
   * - Jersey barrier segments sitting over newly carved craters slump & tilt smoothly onto the crater terrain!
   */
  syncAfterStructuralBlast(
    center: Vec,
    radius: number,
    mode: 'he' | 'nova',
    hasSolidSupportAt: (
      x: number,
      y: number,
      z: number,
      pad?: number,
      includeVisualOnly?: boolean,
    ) => boolean,
    sampleGroundSurface: (
      x: number,
      z: number,
    ) => { y: number; nx: number; ny: number; nz: number; inside: boolean },
  ): StructuralDestructibleSyncResult {
    const result: StructuralDestructibleSyncResult = {
      collapsedGlassFrames: [],
      shearedGlassPanes: [],
      collapsedFixtures: [],
      barriersConformed: 0,
      barriersChanged: false,
    }
    if (!this.root.visible) return result

    const up = new V(0, 1, 0)
    const surfNorm = new V()
    const baseYawQ = new T.Quaternion()
    const invBaseYawQ = new T.Quaternion()
    const slopeQ = new T.Quaternion()
    const worldQ = new T.Quaternion()
    const localQ = new T.Quaternion()
    let colliderDirty = false

    // 1. Glass window frames: direct structural blast + wall-support verification
    for (const pane of this.glassPanes) {
      if (pane.vaporized || pane.frameDestroyed || !pane.paneGroup.visible) continue
      const obbDist = this.distanceToGlassPaneObb(pane, center)
      const supported = this.isGlassPaneSupported(pane, hasSolidSupportAt)

      if (mode === 'he') {
        if (obbDist <= radius * 0.98 || !supported) {
          const hadGlass = this.destroyGlassPaneFrame(pane, false)
          colliderDirty = true
          result.collapsedGlassFrames.push({
            colliderHandle: pane.collider.handle,
            center: pane.worldCenter.clone(),
            width: pane.width,
            height: pane.height,
            normal: pane.normal.clone(),
            hadGlass,
            vaporized: false,
          })
        }
      } else {
        // Nova mode: full vaporization when engulfed/unsupported, razor-clean GPU edge-shear when only grazing a supported edge!
        if (!supported) {
          const vap = obbDist <= radius + 0.35
          const hadGlass = this.destroyGlassPaneFrame(pane, vap)
          colliderDirty = true
          result.collapsedGlassFrames.push({
            colliderHandle: pane.collider.handle,
            center: pane.worldCenter.clone(),
            width: pane.width,
            height: pane.height,
            normal: pane.normal.clone(),
            hadGlass,
            vaporized: vap,
          })
        } else if (obbDist <= radius + 0.06) {
          const cos = Math.cos(pane.yaw)
          const sin = Math.sin(pane.yaw)
          let insideSamples = 0
          for (const uf of [-0.42, 0, 0.42]) {
            for (const vf of [-0.42, 0, 0.42]) {
              const sx = pane.worldCenter.x + cos * (uf * pane.width)
              const sy = pane.worldCenter.y + vf * pane.height
              const sz = pane.worldCenter.z - sin * (uf * pane.width)
              if (Math.hypot(sx - center.x, sy - center.y, sz - center.z) <= radius) {
                insideSamples++
              }
            }
          }
          if (pane.worldCenter.distanceTo(center) <= radius + 0.25 || insideSamples >= 5) {
            const hadGlass = this.destroyGlassPaneFrame(pane, true)
            colliderDirty = true
            result.collapsedGlassFrames.push({
              colliderHandle: pane.collider.handle,
              center: pane.worldCenter.clone(),
              width: pane.width,
              height: pane.height,
              normal: pane.normal.clone(),
              hadGlass,
              vaporized: true,
            })
          } else {
            // Supported corner/edge graze: shatter glass & disable collider so bullets/players pass through the sheared Nova arc!
            pane.novaGrazed = true
            if (pane.stage < 2) {
              if (pane.seeThrough) {
                this.activeSeeThroughGlassCount = Math.max(0, this.activeSeeThroughGlassCount - 1)
              }
              pane.hp = 0
              pane.stage = 2
              this.syncGlassPane(pane)
              colliderDirty = true
              result.shearedGlassPanes.push({
                colliderHandle: pane.collider.handle,
                center: pane.worldCenter.clone(),
                normal: pane.normal.clone(),
              })
            }
          }
        }
      }
    }

    // 2. Lamps & security beacons: never leave floating broken stubs when wall/tower is blasted or collapses!
    for (const fix of this.fixtures) {
      if (fix.vaporized || fix.removedByStructure || !fix.fixtureGroup.visible) continue
      const d = fix.worldCenter.distanceTo(center)
      let supported = true
      if (fix.supportAnchors.length > 0) {
        supported = false
        for (let i = 0; i < fix.supportAnchors.length; i++) {
          const p = fix.supportAnchors[i]
          if (hasSolidSupportAt(p.x, p.y, p.z, 0.12, true)) {
            supported = true
            break
          }
        }
      }
      if (d <= radius + 0.32 || !supported) {
        const vap = mode === 'nova' && d <= radius + 0.35
        fix.removedByStructure = true
        if (vap) fix.vaporized = true
        fix.broken = true
        fix.intactMesh.visible = false
        fix.brokenMesh.visible = false
        fix.collider.setCollisionGroups(0)
        fix.collider.setSolverGroups(0)
        fix.collider.setEnabled(false)
        colliderDirty = true
        result.collapsedFixtures.push({
          colliderHandle: fix.collider.handle,
          center: fix.worldCenter.clone(),
          vaporized: vap,
        })
      }
    }

    // 3. Jersey barriers: conform rubble/damaged segments smoothly onto sculpted crater bowls (zero mid-air hovering!)
    const crateredBarriers = new Set<number>()
    for (const seg of this.barriers) {
      if (seg.vaporized || !seg.segGroup.visible) continue
      const cos = Math.cos(seg.yaw)
      const sin = Math.sin(seg.yaw)
      const gs = sampleGroundSurface(seg.baseWorldX, seg.baseWorldZ)
      const gL = sampleGroundSurface(seg.baseWorldX - cos * 0.44, seg.baseWorldZ + sin * 0.44)
      const gR = sampleGroundSurface(seg.baseWorldX + cos * 0.44, seg.baseWorldZ - sin * 0.44)
      const minY = Math.min(gs.y, gL.y, gR.y)
      const overCrater = (gs.inside || gL.inside || gR.inside) && minY < -0.04

      if (overCrater) {
        crateredBarriers.add(seg.barrierId)
        const seatY = minY - 0.04
        surfNorm.set(gs.nx, gs.ny, gs.nz).normalize()
        baseYawQ.setFromAxisAngle(up, seg.yaw)
        invBaseYawQ.copy(baseYawQ).invert()
        slopeQ.setFromUnitVectors(up, surfNorm)
        worldQ.copy(slopeQ).multiply(baseYawQ)
        localQ.copy(invBaseYawQ).multiply(worldQ)

        seg.segGroup.position.set(seg.baseLocalX, seatY, 0)
        seg.segGroup.quaternion.copy(localQ)
        seg.craterConformed = true
        const halfH = BARRIER_HEIGHTS[seg.stage] * 0.5
        const cx = seg.baseWorldX + surfNorm.x * halfH
        const cy = seatY + surfNorm.y * halfH
        const cz = seg.baseWorldZ + surfNorm.z * halfH
        seg.collider.setTranslation({ x: cx, y: cy, z: cz })
        seg.collider.setRotation({ x: worldQ.x, y: worldQ.y, z: worldQ.z, w: worldQ.w })
        seg.worldCenter.set(cx, cy, cz)
        colliderDirty = true
        result.barriersConformed++
        result.barriersChanged = true
      } else if (seg.craterConformed) {
        seg.craterConformed = false
        seg.segGroup.position.set(seg.baseLocalX, 0, 0)
        seg.segGroup.quaternion.identity()
        baseYawQ.setFromAxisAngle(up, seg.yaw)
        const halfH = BARRIER_HEIGHTS[seg.stage] * 0.5
        seg.collider.setTranslation({ x: seg.baseWorldX, y: halfH, z: seg.baseWorldZ })
        seg.collider.setRotation({ x: baseYawQ.x, y: baseYawQ.y, z: baseYawQ.z, w: baseYawQ.w })
        seg.worldCenter.set(seg.baseWorldX, halfH, seg.baseWorldZ)
        colliderDirty = true
        result.barriersChanged = true
      }
    }

    // Hide flat y=0 barrier contact shadows whenever any segment of a barrier sits inside a crater
    for (const bId of crateredBarriers) {
      for (const seg of this.barriers) {
        if (seg.barrierId === bId && seg.barrierShadow) {
          seg.barrierShadow.visible = false
          break
        }
      }
    }

    if (colliderDirty) {
      this.world.propagateModifiedBodyPositionsToColliders()
    }
    return result
  }

  applyHit(
    collider: R.Collider,
    weapon: WeaponImpactKind,
    dist = 8,
    damageMult = 1,
  ): DestructibleHitResult | null {
    if (!this.root.visible || !collider.isEnabled()) return null
    const entry = this.byCollider.get(collider.handle)
    if (!entry) return null

    if (entry.kind === 'barrier') {
      const spec = resolveStructureDamage(weapon, 'concrete', dist)
      const prevStage = entry.stage
      entry.hp = Math.max(0, entry.hp - Math.max(1, Math.round(spec.damage * damageMult)))
      const nextStage: BarrierStage = entry.hp <= 0 ? 3 : entry.hp <= 35 ? 2 : entry.hp <= 70 ? 1 : 0
      const stageChanged = nextStage > prevStage
      if (stageChanged) {
        entry.stage = nextStage
        this.syncBarrierSegment(entry)
      }
      return {
        kind: 'barrier',
        colliderHandle: entry.collider.handle,
        stageChanged,
        destroyed: entry.stage === 3,
        stage: entry.stage,
        hp: entry.hp,
        worldCenter: entry.worldCenter.clone(),
        isBarrierDemolished: stageChanged && entry.stage === 3,
        chipScale: spec.chipScale,
        thermal: spec.heat > 0,
      }
    }

    if (entry.kind === 'glass') {
      if (entry.stage === 2) return null
      const spec = resolveStructureDamage(weapon, 'glass', dist)
      const prevStage = entry.stage
      if (spec.shatterGlassInstant) {
        entry.hp = 0
      } else {
        entry.hp = Math.max(0, entry.hp - Math.max(1, Math.round(spec.damage * damageMult)))
      }
      const nextStage: GlassStage = entry.hp <= 0 ? 2 : 1
      const stageChanged = nextStage > prevStage
      entry.stage = nextStage
      if (stageChanged) {
        if (entry.seeThrough && prevStage < 2 && nextStage === 2) {
          this.activeSeeThroughGlassCount = Math.max(0, this.activeSeeThroughGlassCount - 1)
        }
        this.syncGlassPane(entry)
      }
      return {
        kind: 'glass',
        colliderHandle: entry.collider.handle,
        stageChanged,
        destroyed: entry.stage === 2,
        stage: entry.stage,
        hp: entry.hp,
        worldCenter: entry.worldCenter.clone(),
        isGlassShatter: stageChanged && entry.stage === 2,
        isGlassCrack: stageChanged && entry.stage === 1,
        chipScale: spec.chipScale,
        thermal: spec.heat > 0,
      }
    }

    // Shootable floodlight lamp or aviation beacon
    if (entry.broken) return null
    const spec = resolveStructureDamage(weapon, 'fixture', dist)
    entry.broken = true
    entry.intactMesh.visible = false
    entry.brokenMesh.visible = true
    entry.collider.setCollisionGroups(0)
    entry.collider.setSolverGroups(0)
    entry.collider.setEnabled(false)
    return {
      kind: 'fixture',
      colliderHandle: entry.collider.handle,
      stageChanged: true,
      destroyed: true,
      stage: 1,
      hp: 0,
      worldCenter: entry.worldCenter.clone(),
      isFixturePop: true,
      chipScale: spec.chipScale,
      thermal: spec.heat > 0,
    }
  }

  /** Apply radial explosion blast damage to nearby concrete barriers, glass panes, and fixtures! */
  applyBlast(origin: Vec, radius: number, weapon: WeaponImpactKind = 'grenade'): DestructibleHitResult[] {
    const results: DestructibleHitResult[] = []
    if (!this.root.visible) return results
    for (const seg of this.barriers) {
      if (seg.vaporized || seg.stage === 3 || !seg.collider.isEnabled()) continue
      const d = seg.worldCenter.distanceTo(origin)
      if (d > radius) continue
      const falloff = weapon === 'he_grenade' ? 1.65 : Math.max(0.35, 1 - d / radius)
      const res = this.applyHit(seg.collider, weapon, d, falloff)
      if (res) results.push(res)
    }
    const glassRadius = weapon === 'he_grenade' ? radius * 1.75 : radius * 1.35
    for (const pane of this.glassPanes) {
      if (pane.vaporized || pane.frameDestroyed || pane.stage === 2 || !pane.collider.isEnabled()) continue
      const d = pane.worldCenter.distanceTo(origin)
      if (d > glassRadius) continue
      const res = this.applyHit(pane.collider, weapon, d, 1.2)
      if (res) results.push(res)
    }
    const fixRadius = weapon === 'he_grenade' ? radius * 1.35 : radius * 1.1
    for (const fix of this.fixtures) {
      if (fix.vaporized || fix.removedByStructure || fix.broken || !fix.collider.isEnabled()) continue
      const d = fix.worldCenter.distanceTo(origin)
      if (d > fixRadius) continue
      const res = this.applyHit(fix.collider, weapon, d, 1.2)
      if (res) results.push(res)
    }
    return results
  }

  /**
   * Forever War Nova Vaporization: erase barrier segments, fully engulfed glass panes, and fixtures
   * inside `radius` completely out of existence — ZERO rubble stubs left!
   * (Partial edge-grazed glass panes & wall-support cascades are finalized by `syncAfterStructuralBlast`.)
   */
  vaporizeSphere(
    center: Vec,
    radius: number,
  ): { vaporizedHandles: number[]; count: number; barriersVaporized: number } {
    const vaporizedHandles: number[] = []
    if (!this.root.visible) return { vaporizedHandles, count: 0, barriersVaporized: 0 }

    const touchedBarriers = new Set<number>()
    for (const seg of this.barriers) {
      if (seg.vaporized) continue
      // Check against segment center (with generous half-extent contact so segments overlapping the sphere vanish cleanly)
      if (seg.worldCenter.distanceTo(center) > radius + 0.45) continue
      seg.vaporized = true
      seg.hp = 0
      seg.stage = 3
      for (let i = 0; i < 4; i++) seg.stages[i].visible = false
      seg.collider.setCollisionGroups(0)
      seg.collider.setSolverGroups(0)
      seg.collider.setEnabled(false)
      vaporizedHandles.push(seg.collider.handle)
      touchedBarriers.add(seg.barrierId)
    }
    // Hide barrier ground shadow once all 3 segments of a barrier are vaporized
    for (const bId of touchedBarriers) {
      let anyLeft = false
      let sh: T.Mesh | undefined
      for (const seg of this.barriers) {
        if (seg.barrierId !== bId) continue
        sh = seg.barrierShadow
        if (!seg.vaporized) anyLeft = true
      }
      if (!anyLeft && sh) sh.visible = false
    }

    for (const pane of this.glassPanes) {
      if (pane.vaporized || pane.frameDestroyed || !pane.paneGroup.visible) continue
      if (pane.worldCenter.distanceTo(center) > radius + 0.25) continue
      this.destroyGlassPaneFrame(pane, true)
      vaporizedHandles.push(pane.collider.handle)
    }

    for (const fix of this.fixtures) {
      if (fix.vaporized || fix.removedByStructure) continue
      if (fix.worldCenter.distanceTo(center) > radius + 0.25) continue
      fix.vaporized = true
      fix.removedByStructure = true
      fix.broken = true
      fix.intactMesh.visible = false
      fix.brokenMesh.visible = false
      fix.collider.setCollisionGroups(0)
      fix.collider.setSolverGroups(0)
      fix.collider.setEnabled(false)
      vaporizedHandles.push(fix.collider.handle)
    }

    return {
      vaporizedHandles,
      count: vaporizedHandles.length,
      barriersVaporized: touchedBarriers.size,
    }
  }

  setAlarmMode(active: boolean) {
    this.alarmMode = active
  }

  animateBeacons(time: number) {
    let idx = 0
    const speed = this.alarmMode ? 7.8 : 2.4
    const peak = this.alarmMode ? 4.2 : 2.4
    for (const fix of this.fixtures) {
      if (!fix.beaconMat) continue
      if (fix.broken) {
        fix.beaconMat.color.setRGB(0, 0, 0)
      } else {
        const pulse =
          0.65 + peak * Math.pow(Math.max(0, Math.sin(time * speed + idx * 1.7)), this.alarmMode ? 2 : 4)
        fix.beaconMat.color.setRGB(1.0 * pulse, 0.16 * pulse, 0.07 * pulse)
      }
      idx++
    }
  }

  dispose() {
    for (const seg of this.barriers) this.world.removeCollider(seg.collider, true)
    for (const pane of this.glassPanes) this.world.removeCollider(pane.collider, true)
    for (const fix of this.fixtures) {
      this.world.removeCollider(fix.collider, true)
      fix.beaconMat?.dispose()
    }
    this.barriers.length = 0
    this.glassPanes.length = 0
    this.fixtures.length = 0
    this.activeSeeThroughGlassCount = 0
    this.byCollider.clear()
    this.scene.remove(this.root)
    this.root.traverse((o) => {
      if (o instanceof T.Mesh && o.geometry && !o.geometry.userData?.shared) {
        o.geometry.dispose()
      }
    })
  }

  /** Repair all barriers, glass panes, lamps & beacons inside a single repaired/rebuilt base zone! */
  repairZone(center: Vec, radius: number, enabled = true) {
    const up = new V(0, 1, 0)
    const baseQ = new T.Quaternion()
    const grp = enabled ? DEFAULT_COLLIDER_GROUPS : 0
    for (const seg of this.barriers) {
      if (Math.hypot(seg.baseWorldX - center.x, seg.baseWorldZ - center.z) > radius) continue
      seg.vaporized = false
      seg.craterConformed = false
      seg.hp = seg.maxHp
      seg.stage = 0
      seg.segGroup.position.set(seg.baseLocalX, 0, 0)
      seg.segGroup.quaternion.identity()
      baseQ.setFromAxisAngle(up, seg.yaw)
      seg.collider.setRotation({ x: baseQ.x, y: baseQ.y, z: baseQ.z, w: baseQ.w })
      if (seg.barrierShadow) seg.barrierShadow.visible = enabled
      seg.segGroup.visible = enabled
      seg.collider.setCollisionGroups(grp)
      seg.collider.setSolverGroups(grp)
      seg.collider.setEnabled(enabled)
      this.syncBarrierSegment(seg)
    }
    for (const pane of this.glassPanes) {
      if (Math.hypot(pane.worldCenter.x - center.x, pane.worldCenter.z - center.z) > radius) continue
      const wasActiveSee =
        pane.seeThrough && !pane.vaporized && !pane.frameDestroyed && pane.stage < 2 && pane.paneGroup.visible
      pane.vaporized = false
      pane.frameDestroyed = false
      pane.novaGrazed = false
      pane.hp = pane.maxHp
      pane.stage = 0
      pane.paneGroup.visible = enabled
      pane.frame.visible = true
      const nowActiveSee = pane.seeThrough && enabled
      if (wasActiveSee && !nowActiveSee) this.activeSeeThroughGlassCount = Math.max(0, this.activeSeeThroughGlassCount - 1)
      else if (!wasActiveSee && nowActiveSee) this.activeSeeThroughGlassCount++
      this.syncGlassPane(pane)
      if (!enabled) {
        pane.collider.setCollisionGroups(0)
        pane.collider.setSolverGroups(0)
        pane.collider.setEnabled(false)
      }
    }
    for (const fix of this.fixtures) {
      if (Math.hypot(fix.worldCenter.x - center.x, fix.worldCenter.z - center.z) > radius) continue
      fix.vaporized = false
      fix.removedByStructure = false
      fix.broken = false
      fix.fixtureGroup.visible = enabled
      fix.intactMesh.visible = true
      fix.brokenMesh.visible = false
      fix.collider.setCollisionGroups(grp)
      fix.collider.setSolverGroups(grp)
      fix.collider.setEnabled(enabled)
    }
  }

  /** Stream destructible barriers, glass & fixtures in a base zone on/off without altering their damage state! */
  setZoneStreamedEnabled(center: Vec, radius: number, enabled: boolean) {
    const grp = enabled ? DEFAULT_COLLIDER_GROUPS : 0
    for (const seg of this.barriers) {
      if (Math.hypot(seg.baseWorldX - center.x, seg.baseWorldZ - center.z) > radius) continue
      seg.segGroup.visible = enabled
      if (seg.barrierShadow) seg.barrierShadow.visible = enabled && !seg.vaporized
      const colOn = enabled && !seg.vaporized
      seg.collider.setCollisionGroups(colOn ? grp : 0)
      seg.collider.setSolverGroups(colOn ? grp : 0)
      seg.collider.setEnabled(colOn)
    }
    for (const pane of this.glassPanes) {
      if (Math.hypot(pane.worldCenter.x - center.x, pane.worldCenter.z - center.z) > radius) continue
      const gone = !!pane.vaporized || !!pane.frameDestroyed
      const wasActiveSee = pane.seeThrough && !gone && pane.stage < 2 && pane.paneGroup.visible
      pane.paneGroup.visible = enabled && !gone
      const nowActiveSee = pane.seeThrough && !gone && pane.stage < 2 && pane.paneGroup.visible
      if (wasActiveSee && !nowActiveSee) this.activeSeeThroughGlassCount = Math.max(0, this.activeSeeThroughGlassCount - 1)
      else if (!wasActiveSee && nowActiveSee) this.activeSeeThroughGlassCount++
      const colOn = enabled && !gone && pane.stage < 2
      pane.collider.setCollisionGroups(colOn ? grp : 0)
      pane.collider.setSolverGroups(colOn ? grp : 0)
      pane.collider.setEnabled(colOn)
    }
    for (const fix of this.fixtures) {
      if (Math.hypot(fix.worldCenter.x - center.x, fix.worldCenter.z - center.z) > radius) continue
      const gone = !!fix.vaporized || !!fix.removedByStructure
      fix.fixtureGroup.visible = enabled && !gone
      const colOn = enabled && !gone && !fix.broken
      fix.collider.setCollisionGroups(colOn ? grp : 0)
      fix.collider.setSolverGroups(colOn ? grp : 0)
      fix.collider.setEnabled(colOn)
    }
  }

  reset() {
    this.alarmMode = false
    const up = new V(0, 1, 0)
    const baseQ = new T.Quaternion()
    for (const seg of this.barriers) {
      seg.vaporized = false
      seg.craterConformed = false
      seg.hp = seg.maxHp
      seg.stage = 0
      seg.segGroup.visible = true
      seg.segGroup.position.set(seg.baseLocalX, 0, 0)
      seg.segGroup.quaternion.identity()
      baseQ.setFromAxisAngle(up, seg.yaw)
      seg.collider.setRotation({ x: baseQ.x, y: baseQ.y, z: baseQ.z, w: baseQ.w })
      if (seg.barrierShadow) seg.barrierShadow.visible = true
      seg.collider.setCollisionGroups(DEFAULT_COLLIDER_GROUPS)
      seg.collider.setSolverGroups(DEFAULT_COLLIDER_GROUPS)
      seg.collider.setEnabled(true)
      this.syncBarrierSegment(seg)
    }
    this.activeSeeThroughGlassCount = 0
    for (const pane of this.glassPanes) {
      pane.vaporized = false
      pane.frameDestroyed = false
      pane.novaGrazed = false
      pane.hp = pane.maxHp
      pane.stage = 0
      pane.paneGroup.visible = true
      pane.frame.visible = true
      if (pane.seeThrough) this.activeSeeThroughGlassCount++
      this.syncGlassPane(pane)
    }
    for (const fix of this.fixtures) {
      fix.vaporized = false
      fix.removedByStructure = false
      fix.broken = false
      fix.fixtureGroup.visible = true
      fix.intactMesh.visible = true
      fix.brokenMesh.visible = false
      fix.collider.setCollisionGroups(DEFAULT_COLLIDER_GROUPS)
      fix.collider.setSolverGroups(DEFAULT_COLLIDER_GROUPS)
      fix.collider.setEnabled(true)
    }
  }
}
