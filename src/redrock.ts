import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { isSoftwareRenderMode } from './shaders'
import {
  V,
  bake,
  box,
  cylinder,
  decal,
  fabric,
  freezeStatic,
  glass,
  group,
  label,
  lit,
  metal,
  polymer,
  random,
  shadow,
  surface,
  texture,
  type Paint,
  type Vec,
} from './art'
import { DestructibleEnvironment, type DestructibleLayout, type GlassPaneSpec } from './destructibles'
import { createNovaMegaCraterMaterial, type CarvableBoxSpec } from './destruction'
import { TacticalNav, type NavMapConfig, type StaticBox } from './nav'
import type { CoverObstacle } from './ai'
import type { SurfaceType } from './effects'
import { StrongholdSystem, type BaseOwnership, type SubsystemSpec, type TurretSpec } from './stronghold'
import {
  buildFieldConsole,
  buildRaisedPlateau,
  disposeSectorObject,
  type BaseCraterStyle,
  type BotSpawnSpec,
  type CaptureVisualState,
  type PropSpawnSpec,
  type SectorInstance,
  type TacticalMapMeta,
} from './sector'

const DEFAULT_GROUPS = 0xffffffff >>> 0

// Key Sector 04 (Redrock Basin) landmarks across the 180m x 200m canyon valley
export const REDROCK_FOB_POS = new V(0, 0, 74.5)
export const REDROCK_SPAWN_POS = new V(0, 0.93, 75.5)
export const REDROCK_RETURN_POS = new V(10.5, 0, 71.5)
export const REDROCK_RESUPPLY_POS = new V(-10.5, 0, 71.5)
export const REDROCK_BASE_CENTER = new V(0, 0, -56.0)
export const REDROCK_CORE_POS = new V(0, 0, -70.0)
export const REDROCK_AA_POS = new V(-52.0, 3.2, -54.0)
export const REDROCK_COMMS_POS = new V(-56.0, 3.2, -18.0)
export const REDROCK_POWER_POS = new V(54.0, 0, -26.0)

const steel = metal(0x28323c, 0.36, 0.8),
  trim = metal(0x4c5864, 0.4, 0.68),
  galv = metal(0x7c868d, 0.34, 0.82),
  rebarMat = metal(0x5a3524, 0.68, 0.72),
  darkWall = polymer(0x181f27, 0.56, 0.14),
  charredMat = polymer(0x161413, 0.92, 0.08),
  crimson = polymer(0xc83824, 0.44, 0.14),
  cyanArmor = polymer(0x1e8ca6, 0.4, 0.2),
  yellow = polymer(0xeb9f18, 0.46, 0.12),
  vaultGlass = glass(0x52c8ff, 0.3, 0.06, 1.9),
  lampGlow = lit(0xfff0cc, 2.0),
  cyanGlow = lit(0x4cf4ff, 2.2)

type RedrockMaterials = {
  concrete: T.MeshStandardMaterial
  darkConcrete: T.MeshStandardMaterial
  cement: T.MeshStandardMaterial
  sandstone: T.MeshStandardMaterial
  asphalt: T.MeshStandardMaterial
  rust: T.MeshStandardMaterial
  grey: T.MeshStandardMaterial
  olive: T.MeshStandardMaterial
  stripes: T.MeshStandardMaterial
  floorSlab: T.MeshStandardMaterial
  rubbleDark: T.MeshStandardMaterial
}

let _redrockMats: RedrockMaterials | null = null

function getRedrockMaterials(): RedrockMaterials {
  if (!_redrockMats) {
    const floorSlab = surface(0x848b92, 'slab', 6, 6)
    floorSlab.roughness = 0.9
    floorSlab.metalness = 0.04
    _redrockMats = {
      concrete: surface(0xc4bba8, 'stone', 4, 2),
      darkConcrete: surface(0x687078, 'stone', 3, 2),
      cement: surface(0xbeb29d, 'stone', 2, 1),
      sandstone: surface(0xcf9463, 'sand', 6, 3),
      asphalt: surface(0x555b63, 'slab', 8, 8),
      rust: surface(0xc64e1c, 'paint', 1, 1),
      grey: surface(0x3f4a54, 'paint', 1, 1),
      olive: surface(0x4a5744, 'paint', 1, 1),
      rubbleDark: surface(0x4a4540, 'stone', 2, 2),
      floorSlab,
      stripes: new T.MeshStandardMaterial({
        map: texture(512, 64, (c) => {
          c.fillStyle = '#1d1f22'
          c.fillRect(0, 0, 512, 64)
          c.transform(1, 0, -0.65, 1, 0, 0)
          c.fillStyle = '#e89c1c'
          for (let i = 0; i <= 8; i++) c.fillRect(i * 64, 0, 32, 64)
        }),
        roughness: 0.62,
        metalness: 0.12,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    }
  }
  return _redrockMats
}

const REDROCK_BARRIERS: readonly [x: number, z: number, rot: number][] = [
  // Outer Roadblock Checkpoint barriers (z ~ 22 & 15)
  [-4.4, 22.0, 0.14],
  [4.4, 22.0, -0.14],
  [-12.2, 17.0, 0.25],
  [12.2, 16.5, -0.22],
  // Highway midpoint tactical cover
  [-6.8, -4.0, 0.18],
  [6.8, -6.5, -0.18],
  // Stronghold Main Gate approaches
  [-8.5, -21.0, 0.16],
  [8.5, -21.0, -0.16],
  // Inner Stronghold Courtyard cover
  [-11.5, -38.5, 0.2],
  [11.5, -38.5, -0.2],
  [-7.5, -49.5, 0.08],
  [7.5, -49.5, -0.08],
]

const REDROCK_PROPS: readonly PropSpawnSpec[] = [
  // Outer Checkpoint barrels & crates
  [-8.6, 20.5, 0, 1],
  [7.2, 20.8, 0, 1],
  [13.4, 19.2],
  // East Fuel & Cargo Depot volatile drums & crates
  [46.5, 8.0],
  [48.2, 8.2, 0, 1],
  [54.5, 4.5, 0, 1],
  [56.0, 4.2, 0, 1],
  [51.0, -18.5, 0, 1],
  [58.5, -22.0],
  // Stronghold Outer & Inner Courtyard
  [-18.0, -34.0],
  [-16.6, -34.2, 0, 1],
  [18.5, -34.5],
  [17.2, -34.0, 0, 1],
  [25.5, -48.0, 0, 1],
  [-22.0, -52.0, 0, 1],
  // Citadel interior crates
  [-8.5, -62.5],
  [8.5, -62.5],
]

const REDROCK_COVER: readonly CoverObstacle[] = [
  // Barriers (IDs 0..11)
  ...REDROCK_BARRIERS.map(([x, z, yaw], id) => ({
    id,
    x,
    z,
    halfW: 1.78,
    halfD: 0.36,
    yaw,
    low: true,
  })),
  // Checkpoint guardhouse & freight cover
  { id: 12, x: 10.2, z: 18.0, halfW: 1.6, halfD: 1.5, yaw: 0, low: false },
  { id: 13, x: -16.5, z: 15.0, halfW: 1.5, halfD: 3.5, yaw: 0, low: false },
  // West Ridge cover walls (y = 3.2m)
  { id: 14, x: -46.0, z: -15.0, halfW: 2.2, halfD: 0.4, yaw: 0.2, low: true, y: 3.2 },
  { id: 15, x: -45.5, z: -44.0, halfW: 2.2, halfD: 0.4, yaw: -0.15, low: true, y: 3.2 },
  // East Depot containers
  { id: 16, x: 46.0, z: 2.0, halfW: 1.5, halfD: 3.5, yaw: 0, low: false },
  { id: 17, x: 58.0, z: -6.0, halfW: 3.5, halfD: 1.5, yaw: 0, low: false },
  { id: 18, x: 47.0, z: -31.0, halfW: 2.2, halfD: 0.42, yaw: 0.15, low: true },
  // Stronghold Courtyard containers & pillars
  { id: 19, x: -20.0, z: -38.0, halfW: 1.5, halfD: 3.5, yaw: 0, low: false },
  { id: 20, x: 20.0, z: -38.0, halfW: 1.5, halfD: 3.5, yaw: 0, low: false },
  { id: 21, x: -15.0, z: -48.0, halfW: 3.5, halfD: 1.5, yaw: 0, low: false },
  { id: 22, x: 15.0, z: -48.0, halfW: 3.5, halfD: 1.5, yaw: 0, low: false },
  // Citadel ground pillars & command desk
  { id: 23, x: -6.5, z: -64.0, halfW: 0.65, halfD: 0.65, yaw: 0, low: false },
  { id: 24, x: 6.5, z: -64.0, halfW: 0.65, halfD: 0.65, yaw: 0, low: false },
  { id: 25, x: 0, z: -61.5, halfW: 2.2, halfD: 0.55, yaw: 0, low: true },
  // Ground-level FOB perimeter parapets
  { id: 26, x: -17.5, z: 58.6, halfW: 7.5, halfD: 0.36, yaw: 0, low: true },
  { id: 27, x: 17.5, z: 58.6, halfW: 7.5, halfD: 0.36, yaw: 0, low: true },
]

// 16 Initial defenders across 4 open-world zones (Outer Checkpoint, West Ridge, East Depot, Stronghold)
const REDROCK_INITIAL_BOTS: readonly BotSpawnSpec[] = [
  // Zone 1: Outer Roadblock Checkpoint (4 defenders)
  {
    x: -5.2,
    z: 19.2,
    role: 'rifleman',
    patrol: [
      [-5.2, 19.2],
      [-11.0, 19.5],
    ],
    postYaw: 0,
    zone: 'checkpoint',
  },
  {
    x: 5.4,
    z: 19.0,
    role: 'recon',
    patrol: [
      [5.4, 19.0],
      [11.5, 19.0],
    ],
    postYaw: 0,
    zone: 'checkpoint',
  },
  { x: 0.8, z: 14.5, role: 'grenadier', postYaw: 0, zone: 'checkpoint' },
  { x: -12.0, z: 13.5, role: 'rifleman', postYaw: 0.25, zone: 'checkpoint' },

  // Zone 2: West Sabotage Ridge — Comms Outpost & AA Radar Battery (3 defenders, y = 3.2m)
  {
    x: -51.0,
    y: 3.2,
    z: -14.5,
    role: 'marksman',
    patrol: [
      [-51.0, -14.5],
      [-50.5, -24.0],
    ],
    postYaw: 1.1,
    zone: 'west_ridge',
  },
  {
    x: -50.0,
    y: 3.2,
    z: -46.0,
    role: 'heavy',
    patrol: [
      [-50.0, -46.0],
      [-58.0, -48.0],
    ],
    postYaw: 0.4,
    zone: 'west_ridge',
  },
  { x: -58.5, y: 3.2, z: -26.0, role: 'recon', postYaw: 0.8, zone: 'west_ridge' },

  // Zone 3: East Fuel/Cargo Depot & Power Substation (3 defenders)
  {
    x: 49.0,
    z: -4.0,
    role: 'rifleman',
    patrol: [
      [49.0, -4.0],
      [53.0, 5.0],
    ],
    postYaw: -0.6,
    zone: 'east_depot',
  },
  {
    x: 48.0,
    z: -24.0,
    role: 'heavy',
    patrol: [
      [48.0, -24.0],
      [56.0, -19.0],
    ],
    postYaw: -0.8,
    zone: 'east_depot',
  },
  { x: 58.0, z: -31.5, role: 'medic', postYaw: -0.5, zone: 'east_depot' },

  // Zone 4: Main Redrock Stronghold Gatehouse & Inner Courtyard (6 defenders)
  { x: -8.8, z: -29.5, role: 'rifleman', postYaw: 0.2, zone: 'courtyard' },
  { x: 8.8, z: -29.5, role: 'rifleman', postYaw: -0.2, zone: 'courtyard' },
  {
    x: -11.0,
    z: -42.0,
    role: 'heavy',
    patrol: [
      [-11.0, -42.0],
      [-3.5, -42.0],
    ],
    postYaw: 0,
    zone: 'courtyard',
  },
  {
    x: 11.0,
    z: -42.0,
    role: 'grenadier',
    patrol: [
      [11.0, -42.0],
      [4.0, -44.0],
    ],
    postYaw: 0,
    zone: 'courtyard',
  },
  { x: 0.0, z: -51.5, role: 'medic', postYaw: 0, zone: 'courtyard' },
  { x: 0.0, y: 3.6, z: -76.5, role: 'marksman', postYaw: 0, zone: 'citadel' },
]

// Citadel Elite Reserve Garrison (activates dynamically on Stronghold perimeter breach or capture start!)
const REDROCK_RESERVE_BOTS: readonly BotSpawnSpec[] = [
  { x: -9.5, z: -66.0, role: 'heavy', postYaw: 0.2, zone: 'citadel' },
  { x: 9.5, z: -66.0, role: 'heavy', postYaw: -0.2, zone: 'citadel' },
  { x: -9.5, z: -71.0, role: 'medic', postYaw: 0, zone: 'citadel' },
  { x: 9.5, z: -71.0, role: 'grenadier', postYaw: 0, zone: 'citadel' },
  { x: -11.5, y: 3.6, z: -78.5, role: 'marksman', postYaw: 0.2, zone: 'citadel' },
  { x: 11.5, y: 3.6, z: -78.5, role: 'rifleman', postYaw: -0.2, zone: 'citadel' },
]

const REDROCK_QRF_BOTS: readonly BotSpawnSpec[] = [
  { x: 18.0, z: -18.0, role: 'rifleman', zone: 'courtyard' },
  { x: -18.0, z: -18.0, role: 'heavy', zone: 'courtyard' },
  { x: 24.0, z: -62.0, role: 'grenadier', zone: 'citadel' },
  { x: -24.0, z: -62.0, role: 'medic', zone: 'citadel' },
]

const REDROCK_FRIENDLY_GARRISON: readonly BotSpawnSpec[] = [
  { x: -8.0, z: -34.0, role: 'rifleman', postYaw: 0, zone: 'courtyard' },
  { x: 8.0, z: -34.0, role: 'heavy', postYaw: 0, zone: 'courtyard' },
  { x: -5.0, z: -45.5, role: 'medic', postYaw: 0, zone: 'courtyard' },
  { x: 5.0, z: -45.5, role: 'recon', postYaw: 0, zone: 'courtyard' },
]

const REDROCK_SUBSYSTEMS: readonly SubsystemSpec[] = [
  {
    id: 'aa_radar',
    kind: 'aa_radar',
    label: 'AA RADAR ARRAY',
    shortLabel: 'AA RADAR',
    pos: REDROCK_AA_POS.clone(),
    yaw: 0.45,
    maxHp: 180,
    aaRadius: 56,
    aaCenter: REDROCK_BASE_CENTER.clone(),
  },
  {
    id: 'comms_tower',
    kind: 'comms',
    label: 'COMMS RELAY TOWER',
    shortLabel: 'COMMS',
    pos: REDROCK_COMMS_POS.clone(),
    yaw: 0.9,
    maxHp: 170,
  },
  {
    id: 'power_gen',
    kind: 'power',
    label: 'POWER GENERATOR',
    shortLabel: 'POWER',
    pos: REDROCK_POWER_POS.clone(),
    yaw: -Math.PI * 0.5,
    maxHp: 190,
    powerGroup: 'main',
  },
  {
    id: 'command_core',
    kind: 'core',
    label: 'PROTOTYPE COMMAND CORE',
    shortLabel: 'CORE',
    pos: REDROCK_CORE_POS.clone(),
    yaw: 0,
    maxHp: 260,
  },
]

const REDROCK_TURRETS: readonly TurretSpec[] = [
  {
    id: 'turret_checkpoint',
    label: 'CHECKPOINT SENTRY',
    pos: new V(-9.2, 0, 16.2),
    yaw: 0.12,
    maxHp: 140,
    range: 46,
    powerGroup: 'main',
    mountType: 'tripod',
  },
  {
    id: 'turret_gate_w',
    label: 'WEST GATE SENTRY',
    pos: new V(-22.5, 2.2, -25.2),
    yaw: 0.18,
    maxHp: 170,
    range: 58,
    powerGroup: 'main',
    mountType: 'bunker',
  },
  {
    id: 'turret_gate_e',
    label: 'EAST GATE SENTRY',
    pos: new V(22.5, 2.2, -25.2),
    yaw: -0.18,
    maxHp: 170,
    range: 58,
    powerGroup: 'main',
    mountType: 'bunker',
  },
  {
    id: 'turret_aa',
    label: 'AA BATTERY SENTRY',
    pos: new V(-44.0, 3.2, -49.5),
    yaw: 0.85,
    maxHp: 150,
    range: 50,
    powerGroup: 'main',
    mountType: 'tripod',
  },
  {
    id: 'turret_power',
    label: 'SUBSTATION SENTRY',
    pos: new V(45.5, 0, -21.0),
    yaw: -0.65,
    maxHp: 150,
    range: 48,
    powerGroup: 'main',
    mountType: 'tripod',
  },
]

const REDROCK_RUIN_SMOKE_POINTS: readonly Vec[] = [
  new V(0, -1.6, -56.0),
  new V(-12.0, -0.8, -62.0),
  new V(12.0, -0.8, -60.0),
  new V(0, 0.5, -70.0),
  new V(-22.0, 0.8, -34.0),
  new V(22.0, 0.8, -34.0),
  new V(-10.0, 0.6, -42.0),
  new V(10.0, 0.6, -44.0),
]

const REDROCK_MAP_META: TacticalMapMeta = {
  minX: -88,
  maxX: 88,
  minZ: -110,
  maxZ: 86,
  rects: [
    // South Ground-Level FOB Staging Camp
    { x: 0, z: 71, w: 60, d: 24, kind: 'fob', label: 'AEGIS FOB' },
    // Main Canyon Highway
    { x: 0, z: 18, w: 14, d: 88, kind: 'road' },
    // West Sabotage Ridge
    { x: -56, z: -36, w: 32, d: 60, kind: 'ridge', label: 'WEST RIDGE' },
    // East Supply Road & Fuel Depot
    { x: 54, z: -12, w: 30, d: 56, kind: 'ridge', label: 'EAST DEPOT' },
    // Stronghold Footprint
    { x: 0, z: -57, w: 64, d: 62, kind: 'wall' },
    // Command Citadel
    { x: 0, z: -70, w: 32, d: 28, kind: 'building', label: 'CITADEL' },
    // East Flank Weak Breach Wall
    { x: 32, z: -50, w: 2.4, d: 9, kind: 'breach' },
  ],
  pois: [
    { x: 0, z: 72, label: 'AEGIS FOB', kind: 'fob' },
    { x: 0, z: 18, label: 'CHECKPOINT', kind: 'checkpoint' },
    { x: -56, z: -36, label: 'SABOTAGE RIDGE', kind: 'ridge' },
    { x: 54, z: -12, label: 'FUEL & POWER', kind: 'depot' },
    { x: 0, z: -56, label: 'REDROCK STRONGHOLD', kind: 'stronghold' },
  ],
}

/** Exact continuous terrain/deck elevation across the 180m x 200m Redrock Basin (slope <= 0.28m/m everywhere!). */
function redrockElevation(wx: number, wz: number): number {
  // 1. West Sabotage Ridge plateau (y = 3.2m: x in [-72, -40], z in [-66, -6])
  if (wx >= -72.0 && wx <= -40.0 && wz >= -66.0 && wz <= -6.0) return 3.2
  // West Ridge South Ramp (z in [-6, 8], x in [-66, -44])
  if (wx >= -66.0 && wx <= -44.0 && wz > -6.0 && wz <= 8.0) {
    return Math.max(0, Math.min(1, (8.0 - wz) / 14.0)) * 3.2
  }
  // West Ridge East Spur Ramp descending toward Stronghold West Gate (x in [-40, -28], z in [-50, -38])
  if (wx > -40.0 && wx <= -28.0 && wz >= -50.0 && wz <= -38.0) {
    return Math.max(0, Math.min(1, (-28.0 - wx) / 12.0)) * 3.2
  }
  // 2. Command Citadel Upper Overlook Deck + Twin Exterior Ramp Landings (y = 3.6m)
  if (wx >= -16.0 && wx <= 16.0 && wz >= -84.0 && wz <= -74.0) return 3.6
  if (((wx >= -20.0 && wx < -16.0) || (wx > 16.0 && wx <= 20.0)) && wz >= -79.2 && wz <= -74.0) return 3.6
  // West Citadel Exterior Ramp (x in [-20, -16], z in [-74, -60])
  if (wx >= -20.0 && wx < -16.0 && wz > -74.0 && wz <= -60.0) {
    return Math.max(0, Math.min(1, (-60.0 - wz) / 14.0)) * 3.6
  }
  // East Citadel Exterior Ramp (x in [16, 20], z in [-74, -60])
  if (wx > 16.0 && wx <= 20.0 && wz > -74.0 && wz <= -60.0) {
    return Math.max(0, Math.min(1, (-60.0 - wz) / 14.0)) * 3.6
  }
  return 0
}

/**
 * Sector 04 — Redrock Basin (Open-World Staging Level · Large-Scale Stronghold Assault & Capture).
 * Features a 180m x 200m canyon valley, ground-level Aegis FOB, Outer Checkpoint, West Sabotage Ridge
 * (Comms Tower + AA Radar), East Fuel/Cargo Depot (Power Substation), Automated Sentry Turrets,
 * and the fortified Redrock Stronghold with a fragile Prototype Command Core & full Air Strike cratering.
 */
export function redrock(
  scene: T.Scene,
  world: R.World,
  onCraterGround?: (active: boolean, cx?: number, cz?: number, radius?: number) => void,
  accentLights?: readonly T.PointLight[],
): SectorInstance {
  const {
    concrete,
    darkConcrete,
    cement,
    sandstone,
    asphalt,
    rust,
    grey,
    olive,
    stripes,
    floorSlab,
    rubbleDark,
  } = getRedrockMaterials()
  const rng = random(9404)
  const root = group(scene)
  const permanentColliders: R.Collider[] = []
  const intactColliders: R.Collider[] = []
  const intactColliderHandles = new Set<number>()
  const ruinsColliders: R.Collider[] = []
  const novaRuinsColliders: R.Collider[] = []
  const navObstacles: StaticBox[] = []
  const carvableBoxes: CarvableBoxSpec[] = []
  const ownedGeos: T.BufferGeometry[] = []
  const ownedMats: T.Material[] = []

  // Central ground slab beneath the Stronghold (disabled during full cratering so walkable craters drop below y = 0!)
  const centerFloorCollider = world.createCollider(
    R.ColliderDesc.cuboid(36, 0.5, 36).setTranslation(0, -0.5, -56),
  )
  carvableBoxes.push({
    collider: centerFloorCollider,
    x: 0,
    y: -0.5,
    z: -56,
    w: 72,
    h: 1.0,
    d: 72,
    yaw: 0,
    isFloor: true,
    isBase: true,
  })
  // Permanent desert floor outside the stronghold crater zone (4 strips framing the 72x72 stronghold hole)
  for (const [cx, cz, hx, hz] of [
    [0, 56, 220, 76], // South valley + FOB (z in [-20, 132])
    [0, -162, 220, 70], // North canyon behind stronghold (z in [-232, -92])
    [-128, -56, 92, 36], // West ridge & flanks (x in [-220, -36])
    [128, -56, 92, 36], // East depot & flanks (x in [36, 220])
  ] as const) {
    const col = world.createCollider(R.ColliderDesc.cuboid(hx, 0.5, hz).setTranslation(cx, -0.5, cz))
    permanentColliders.push(col)
    carvableBoxes.push({
      collider: col,
      x: cx,
      y: -0.5,
      z: cz,
      w: hx * 2,
      h: 1.0,
      d: hz * 2,
      yaw: 0,
      isFloor: true,
    })
  }

  const addCollider = (
    list: R.Collider[],
    desc: R.ColliderDesc,
    enabled = true,
    carveSpec?: Omit<CarvableBoxSpec, 'collider'>,
  ) => {
    desc.setCollisionGroups(enabled ? DEFAULT_GROUPS : 0).setSolverGroups(enabled ? DEFAULT_GROUPS : 0)
    const c = world.createCollider(desc)
    if (!enabled) c.setEnabled(false)
    list.push(c)
    if (list === intactColliders) intactColliderHandles.add(c.handle)
    if (carveSpec) {
      carvableBoxes.push({
        collider: c,
        ...carveSpec,
        isBase: carveSpec.isBase ?? list === intactColliders,
      })
    }
    return c
  }

  const solidIn = (
    list: R.Collider[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    enabled = true,
    carveOpts?: { isFloor?: boolean; isBase?: boolean; indestructible?: boolean },
  ) => {
    const desc = R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z)
    if (yaw !== 0) desc.setRotation(new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw))
    return addCollider(list, desc, enabled, {
      x,
      y,
      z,
      w,
      h,
      d,
      yaw,
      isFloor: carveOpts?.isFloor,
      isBase: carveOpts?.isBase,
      indestructible: carveOpts?.indestructible,
    })
  }

  const staticWorld = group(root)
  const strongholdSlabsGroup = group(root)
  const intactRoot = group(root)
  const intactStatic = group(intactRoot)
  const ruinsRoot = group(root)
  ruinsRoot.visible = false
  const novaRuinsRoot = group(root)
  novaRuinsRoot.visible = false

  // Faction-reactive emissive materials (flip Hostile Crimson -> Friendly Cyan on Base Capture!)
  const factionBannerMat = lit(0xe63b28, 1.8)
  const factionBeaconMat = lit(0xff3824, 2.5)
  const factionFloodMat = lit(0xffe2b0, 1.9)
  factionBannerMat.userData.carveInPlace = true
  factionBeaconMat.userData.carveInPlace = true
  factionFloodMat.userData.carveInPlace = true
  ownedMats.push(factionBannerMat, factionBeaconMat, factionFloodMat)

  const permWall = (
    mat: Paint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    addNav = true,
    yaw = 0,
    minY?: number,
    indestructible = false,
  ) => {
    const m = box(staticWorld, mat, x, y, z, w, h, d)
    if (yaw !== 0) m.rotation.y = yaw
    solidIn(permanentColliders, x, y, z, w, h, d, yaw, true, { indestructible })
    if (addNav) {
      navObstacles.push({ x, z, halfW: w / 2, halfD: d / 2, yaw, height: h, minY })
    }
    return m
  }

  const intactWall = (
    mat: Paint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    addNav = true,
    yaw = 0,
    minY?: number,
  ) => {
    const m = box(intactStatic, mat, x, y, z, w, h, d)
    if (yaw !== 0) m.rotation.y = yaw
    solidIn(intactColliders, x, y, z, w, h, d, yaw, true)
    if (addNav) {
      navObstacles.push({ x, z, halfW: w / 2, halfD: d / 2, yaw, height: h, minY })
    }
    return m
  }

  const addRamp = (
    parent: T.Group,
    list: R.Collider[],
    mat: Paint,
    cx: number,
    cz: number,
    w: number,
    runLen: number,
    riseH: number,
    axis: 'z+' | 'z-' | 'x+' | 'x-',
    indestructible = true,
  ) => {
    const diag = Math.hypot(runLen, riseH)
    const theta = Math.atan2(riseH, runLen)
    const thick = 0.85
    const cy = riseH * 0.5 - thick * 0.5 * Math.cos(theta)
    const q = new T.Quaternion()
    let ox = cx
    let oz = cz
    if (axis === 'z+') {
      // rises toward +z
      oz = cz + thick * 0.5 * Math.sin(theta)
      q.setFromAxisAngle(new V(1, 0, 0), -theta)
    } else if (axis === 'z-') {
      // rises toward -z
      oz = cz - thick * 0.5 * Math.sin(theta)
      q.setFromAxisAngle(new V(1, 0, 0), theta)
    } else if (axis === 'x+') {
      // rises toward +x
      ox = cx + thick * 0.5 * Math.sin(theta)
      q.setFromAxisAngle(new V(0, 0, 1), theta)
    } else {
      // rises toward -x
      ox = cx - thick * 0.5 * Math.sin(theta)
      q.setFromAxisAngle(new V(0, 0, 1), -theta)
    }
    const isX = axis === 'x+' || axis === 'x-'
    const bw = isX ? diag : w
    const bd = isX ? w : diag
    const meshBox = box(parent, mat, ox, cy, oz, bw, thick, bd)
    meshBox.quaternion.copy(q)
    addCollider(
      list,
      R.ColliderDesc.cuboid(bw / 2, thick / 2, bd / 2)
        .setTranslation(ox, cy, oz)
        .setRotation(q),
      true,
      indestructible ? undefined : undefined,
    )
    return meshBox
  }

  const freight = (
    parent: T.Group,
    list: R.Collider[],
    x: number,
    y: number,
    z: number,
    rotate90: boolean,
    mat: Paint,
  ) => {
    const w = rotate90 ? 2.8 : 6.6
    const d = rotate90 ? 6.6 : 2.8
    box(parent, mat, x, y + 1.4, z, w, 2.8, d)
    box(parent, steel, x, y + 2.84, z, w + 0.08, 0.09, d + 0.08)
    solidIn(list, x, y + 1.4, z, w, 2.8, d, 0, true)
    navObstacles.push({ x, z, halfW: w / 2, halfD: d / 2, yaw: 0, height: 2.8, minY: y })
  }

  // ============================================================================
  // 1. PERMANENT OPEN-WORLD VALLEY TERRAIN (Ground FOB, Highway, West Ridge, East Depot)
  // ============================================================================

  // 1A. South Aegis FOB Ground-Level Staging Camp (y = 0, z in [58, 82], x in [-30, 30])
  box(staticWorld, asphalt, 0, -0.002, 71.0, 30.0, 0.044, 18.0).castShadow = false
  for (const s of [-1, 1]) {
    box(staticWorld, cyanArmor, s * 14.2, 0.024, 71.0, 0.24, 0.012, 17.6).castShadow = false
    // Twin cyan Aegis FOB lighting masts
    cylinder(staticWorld, galv, s * 13.5, 3.2, 62.5, 0.1, 6.4, 8)
    box(staticWorld, cyanGlow, s * 13.5, 6.45, 62.5, 0.36, 0.3, 0.36).castShadow = false
  }
  // Low tactical concrete perimeter wall along north front of FOB (open center roadway x in [-9, 9])
  permWall(cement, -17.5, 0.56, 58.6, 15.0, 1.12, 0.72, true)
  permWall(cement, 17.5, 0.56, 58.6, 15.0, 1.12, 0.72, true)
  decal(staticWorld, stripes, -17.5, 0.96, 58.98, 14.4, 0.2)
  decal(staticWorld, stripes, 17.5, 0.96, 58.98, 14.4, 0.2)
  label(staticWorld, 'AEGIS  FOB  04', '#74f4ff', -17.5, 0.58, 58.98, 5.6, 0.48)
  label(staticWorld, 'DROP  POD  STAGING', '#74f4ff', 17.5, 0.58, 58.98, 6.2, 0.48)
  // FOB side tactical shelter
  permWall(darkConcrete, -22.5, 1.5, 72.5, 6.0, 3.0, 9.0, true)
  box(staticWorld, steel, -22.5, 3.1, 72.5, 6.6, 0.2, 9.6)

  // Field Dispatch Console & Tactical Resupply Console right on the ground-level Aegis FOB!
  const returnConsole = buildFieldConsole(
    root,
    REDROCK_RETURN_POS.x,
    REDROCK_RETURN_POS.y,
    REDROCK_RETURN_POS.z,
    -Math.PI * 0.72,
    'SECTOR DISPATCH',
    'SWITCH SECTOR / SANDBOX',
    '#66e2ff',
    0x4ee6ff,
  )
  solidIn(
    permanentColliders,
    REDROCK_RETURN_POS.x,
    REDROCK_RETURN_POS.y + 0.75,
    REDROCK_RETURN_POS.z,
    0.92,
    1.5,
    0.72,
    -Math.PI * 0.72,
    true,
    { indestructible: true },
  )
  navObstacles.push({
    x: REDROCK_RETURN_POS.x,
    z: REDROCK_RETURN_POS.z,
    halfW: 0.55,
    halfD: 0.45,
    yaw: -Math.PI * 0.72,
    height: 1.5,
  })

  const resupplyConsole = buildFieldConsole(
    root,
    REDROCK_RESUPPLY_POS.x,
    REDROCK_RESUPPLY_POS.y,
    REDROCK_RESUPPLY_POS.z,
    Math.PI * 0.72,
    'AEGIS ARMORY',
    'RESUPPLY AMMO & ARMOR',
    '#3cf296',
    0x3cf296,
  )
  solidIn(
    permanentColliders,
    REDROCK_RESUPPLY_POS.x,
    REDROCK_RESUPPLY_POS.y + 0.75,
    REDROCK_RESUPPLY_POS.z,
    0.92,
    1.5,
    0.72,
    Math.PI * 0.72,
    true,
    { indestructible: true },
  )
  navObstacles.push({
    x: REDROCK_RESUPPLY_POS.x,
    z: REDROCK_RESUPPLY_POS.z,
    halfW: 0.55,
    halfD: 0.45,
    yaw: Math.PI * 0.72,
    height: 1.5,
  })

  // 1B. Center Canyon Highway & Outer Roadblock Checkpoint (z in [-26, 62] connecting FOB directly into valley!)
  box(staticWorld, asphalt, 0, -0.002, 18.0, 14.0, 0.044, 88.0).castShadow = false
  for (const s of [-1, 1]) {
    box(staticWorld, yellow, s * 6.4, 0.024, 18.0, 0.14, 0.008, 86.0).castShadow = false
  }
  // Outer Checkpoint Guardhouse & Overhead Gantry (z = 18.0)
  permWall(darkConcrete, 10.2, 1.5, 18.0, 3.2, 3.0, 3.0, true)
  box(staticWorld, steel, 10.2, 3.06, 18.0, 3.5, 0.16, 3.3)
  permWall(steel, -8.2, 2.5, 18.0, 0.7, 5.0, 0.85, true)
  permWall(steel, 8.2, 2.5, 18.0, 0.7, 5.0, 0.85, true)
  permWall(darkConcrete, 0, 4.65, 18.0, 17.6, 1.1, 0.95, false)
  decal(staticWorld, stripes, 0, 4.18, 18.5, 16.4, 0.24)
  label(staticWorld, 'CHECKPOINT  ALPHA', '#ffd27a', 0, 4.7, 18.5, 9.2, 0.76)
  freight(staticWorld, permanentColliders, -16.5, 0, 15.0, true, rust)

  // 1C. West Sabotage Ridge Plateau (y = 3.2m: x in [-72, -40], z in [-66, -6])
  buildRaisedPlateau({
    parent: root,
    world,
    material: sandstone,
    cx: -56.0,
    cz: -36.0,
    w: 32.0,
    d: 60.0,
    h: 3.2,
    permanentColliders,
    carvableBoxes,
    ownedGeos,
  })
  // Solid noCarve sandstone access ramps ascending West Ridge
  const noCarveTerrain = group(root)
  // South Ridge Ramp (z in [-6, 8], x in [-66, -44])
  addRamp(noCarveTerrain, permanentColliders, sandstone, -55.0, 1.0, 22.0, 14.0, 3.2, 'z-')
  // East Spur Ramp down toward Stronghold West Service Gate (x in [-40, -28], z in [-50, -38])
  addRamp(noCarveTerrain, permanentColliders, sandstone, -34.0, -44.0, 12.0, 12.0, 3.2, 'x-')
  bake(noCarveTerrain)
  noCarveTerrain.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.noCarve = true
  })
  freezeStatic(noCarveTerrain)
  // Concrete pads (carveFloorOnly matching y = 3.2m plateau) & tactical low cover walls atop West Ridge
  const elevatedFloors = group(root)
  box(elevatedFloors, asphalt, -56.0, 3.2 - 0.002, -18.0, 12.0, 0.044, 12.0).castShadow = false
  box(elevatedFloors, asphalt, -52.0, 3.2 - 0.002, -54.0, 14.0, 0.044, 14.0).castShadow = false
  bake(elevatedFloors)
  elevatedFloors.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.carveFloorOnly = true
  })
  freezeStatic(elevatedFloors)
  permWall(cement, -46.0, 3.76, -15.0, 4.4, 1.12, 0.72, true, 0.2, 3.2)
  permWall(cement, -45.5, 3.76, -44.0, 4.4, 1.12, 0.72, true, -0.15, 3.2)
  permWall(darkConcrete, -63.0, 4.3, -54.0, 1.0, 2.2, 12.0, true, 0, 3.2)

  // 1D. East Fuel/Cargo Depot & Power Substation (x in [40, 70], z in [-38, 16])
  box(staticWorld, asphalt, 54.0, -0.002, -10.0, 28.0, 0.044, 48.0).castShadow = false
  box(staticWorld, asphalt, 38.0, -0.002, -48.0, 16.0, 0.044, 10.0).castShadow = false
  freight(staticWorld, permanentColliders, 46.0, 0, 2.0, true, olive)
  freight(staticWorld, permanentColliders, 58.0, 0, -6.0, false, grey)
  // Industrial Fuel Tank Silos (cylindrical landmarks in the East Fuel Yard)
  for (const [fx, fz] of [
    [61.5, 7.5],
    [61.5, 13.0],
  ]) {
    cylinder(staticWorld, galv, fx, 2.4, fz, 2.1, 4.8, 14)
    cylinder(staticWorld, crimson, fx, 3.6, fz, 2.14, 0.55, 14)
    solidIn(permanentColliders, fx, 2.4, fz, 4.2, 4.8, 4.2, 0, true)
    navObstacles.push({ x: fx, z: fz, halfW: 2.2, halfD: 2.2, yaw: 0, height: 4.8 })
  }
  // Substation low concrete perimeter wall
  permWall(cement, 47.0, 0.65, -31.0, 4.4, 1.3, 0.75, true, 0.15)
  permWall(darkConcrete, 62.5, 1.3, -26.0, 0.8, 2.6, 12.0, true)

  // Natural sandstone rock outcrops framing the valley floor for extra mid-basin cover
  const outcrops: readonly [number, number, number, number, number][] = [
    [-28.0, 26.0, 5.2, 2.6, 4.4],
    [27.0, 24.0, 4.8, 2.4, 5.0],
    [-24.0, -4.0, 5.5, 2.8, 4.2],
    [26.0, -8.0, 5.0, 2.5, 4.6],
    [-26.0, -18.0, 4.4, 2.2, 3.8],
    [28.0, -22.0, 4.2, 2.1, 3.8],
  ]
  for (const [rx, rz, rw, rh, rd] of outcrops) {
    permWall(sandstone, rx, rh * 0.5, rz, rw, rh, rd, true, (rng() - 0.5) * 0.5)
  }

  // Subtle desert pebbles scattered across the canyon floor
  for (let i = 0; i < 120; i++) {
    const x = (rng() - 0.5) * 164
    const z = -98 + rng() * 140
    if (Math.abs(x) < 33 && z < -25 && z > -89) continue
    if (Math.abs(x) < 8 && z > -26 && z < 42) continue
    if (x < -38 && z > -68 && z < 9) continue
    const r = 0.22 + rng() * 0.45
    const pebble = cylinder(staticWorld, fabric(0xb68156, 0.94), x, 0.005, z, r, 0.01, 7)
    pebble.scale.z = 0.24
    pebble.castShadow = false
  }
  bake(staticWorld)
  freezeStatic(staticWorld)

  // Carvable Stronghold Floor Slabs (carved live by HE craters in intact & JDAM ruin modes!)
  box(strongholdSlabsGroup, floorSlab, 0, -0.002, -57.0, 64.0, 0.048, 62.0).castShadow = false
  box(strongholdSlabsGroup, darkConcrete, 0, 0.004, -70.0, 32.0, 0.052, 28.0).castShadow = false
  bake(strongholdSlabsGroup)
  freezeStatic(strongholdSlabsGroup)

  // ============================================================================
  // 2. INTACT REDROCK STRONGHOLD (x in [-32, 32], z in [-88, -26], centered at (0, 0, -56))
  // ============================================================================

  // South Perimeter Fortress Wall (z = -26, 12m Main Gate opening at x in [-6, 6])
  intactWall(concrete, -19.0, 1.9, -26.0, 26.0, 3.8, 0.85)
  intactWall(concrete, 19.0, 1.9, -26.0, 26.0, 3.8, 0.85)
  // Main Gatehouse Armored Gantry
  intactWall(darkConcrete, 0, 5.1, -26.0, 15.2, 1.8, 1.4, false)
  for (const s of [-1, 1]) {
    intactWall(steel, s * 6.5, 2.9, -26.0, 1.1, 5.8, 1.35)
    box(intactStatic, crimson, s * 6.5, 1.4, -25.28, 0.88, 2.6, 0.06)
  }
  label(intactStatic, 'REDROCK  STRONGHOLD', '#ffe8be', 0, 5.18, -25.26, 11.4, 0.96)
  decal(intactStatic, stripes, 0, 4.3, -25.26, 13.6, 0.28)

  // Twin Elevated Gatehouse Sentry Bunkers (y = 2.2m mount tops at x = +-22.5, z = -25.2)
  for (const s of [-1, 1]) {
    intactWall(darkConcrete, s * 22.5, 1.1, -25.2, 4.2, 2.2, 4.0)
    box(intactStatic, steel, s * 22.5, 2.22, -25.2, 4.4, 0.08, 4.2)
  }

  // Twin Towering Perimeter Corner Watchtowers (x = +-30.5, z = -27.5)
  for (const s of [-1, 1]) {
    const tx = s * 30.5
    const tz = -27.5
    intactWall(darkConcrete, tx, 3.6, tz, 3.8, 7.2, 3.8, false)
    box(intactStatic, steel, tx, 7.35, tz, 4.4, 0.28, 4.4)
    box(intactStatic, darkWall, tx, 8.65, tz, 3.8, 2.3, 3.8)
    box(intactStatic, vaultGlass, tx, 8.75, tz + 1.92, 2.9, 1.05, 0.06)
    box(intactStatic, steel, tx, 9.92, tz, 4.5, 0.26, 4.5)
    cylinder(intactStatic, galv, tx, 11.4, tz, 0.08, 2.8, 8)
    // Dynamic faction status beacon & banner on watchtowers (flip crimson -> cyan!)
    const twBeacon = box(intactRoot, factionBeaconMat, tx, 12.9, tz, 0.42, 0.36, 0.42)
    twBeacon.castShadow = false
    const twBanner = box(intactRoot, factionBannerMat, tx, 7.62, tz + 1.94, 3.6, 0.44, 0.08)
    twBanner.castShadow = false
    const twFlood = box(intactRoot, factionFloodMat, tx, 9.5, tz + 2.02, 2.2, 0.24, 0.14)
    twFlood.castShadow = false
    carvableBoxes.push({
      x: tx,
      y: 10.1,
      z: tz,
      w: 4.6,
      h: 5.9,
      d: 4.6,
      yaw: 0,
      isBase: true,
      visualOnly: true,
      structureMaterial: 'metal',
      attachedObjects: [twBeacon, twBanner, twFlood],
    })
  }

  // West Perimeter Wall (x = -32.0, 8m Service Gate at z in [-48, -40] from West Ridge Spur!)
  intactWall(concrete, -32.0, 1.9, -33.0, 0.85, 3.8, 14.0)
  intactWall(concrete, -32.0, 1.9, -68.0, 0.85, 3.8, 40.0)
  intactWall(darkConcrete, -32.0, 4.4, -44.0, 1.0, 1.1, 8.8, false)

  // East Perimeter Wall (x = 32.0) WITH marked Weak Blast-Breach Wall at z in [-55, -45]!
  intactWall(concrete, 32.0, 1.9, -35.5, 0.85, 3.8, 19.0)
  intactWall(concrete, 32.0, 1.9, -71.5, 0.85, 3.8, 33.0)
  // Weak Structural Breach Panel (carvable with HE/M-RPG/Nova for a custom side breach!)
  intactWall(cement, 32.0, 1.75, -50.0, 0.52, 3.5, 10.0)
  decal(intactStatic, stripes, 32.3, 0.65, -50.0, 9.2, 0.26).rotation.y = Math.PI / 2
  const breachLabel = label(intactStatic, 'BREACH  WALL', '#ffae54', 32.32, 2.1, -50.0, 5.4, 0.58)
  breachLabel.rotation.y = Math.PI / 2

  // North Rear Fortress Wall (z = -88.0)
  intactWall(concrete, 0, 2.6, -88.0, 64.8, 5.2, 0.9)

  // Courtyard Freight Containers & Faction Ownership Flagpole Tower (centerpiece at (0, 0, -39))
  freight(intactStatic, intactColliders, -20.0, 0, -38.0, true, grey)
  freight(intactStatic, intactColliders, 20.0, 0, -38.0, true, rust)
  freight(intactStatic, intactColliders, -15.0, 0, -48.0, false, olive)
  freight(intactStatic, intactColliders, 15.0, 0, -48.0, false, grey)

  // Central Faction Status Tower & Flagpole (x = 0, z = -39 — impossible to miss from anywhere!)
  box(intactStatic, darkConcrete, 0, 0.5, -39.0, 2.6, 1.0, 2.6)
  cylinder(intactStatic, galv, 0, 6.8, -39.0, 0.14, 12.2, 10)
  solidIn(intactColliders, 0, 1.2, -39.0, 2.6, 2.4, 2.6, 0, true)
  navObstacles.push({ x: 0, z: -39.0, halfW: 1.4, halfD: 1.4, yaw: 0, height: 2.4 })
  const flagBanner = box(intactRoot, factionBannerMat, 1.65, 11.4, -39.0, 3.1, 1.55, 0.08)
  flagBanner.castShadow = false
  const flagBeacon = box(intactRoot, factionBeaconMat, 0, 13.15, -39.0, 0.48, 0.48, 0.48)
  flagBeacon.castShadow = false
  carvableBoxes.push({
    x: 0,
    y: 7.6,
    z: -39.0,
    w: 1.4,
    h: 11.2,
    d: 1.4,
    yaw: 0,
    isBase: true,
    visualOnly: true,
    structureMaterial: 'metal',
    attachedObjects: [flagBanner, flagBeacon],
  })

  // ============================================================================
  // 3. CENTRAL COMMAND CITADEL (x in [-16, 16], z in [-84, -56])
  // ============================================================================
  // South Citadel Facade (z = -56, wide 9m center doorway x in [-4.5, 4.5], glass windows left/right!)
  intactWall(darkConcrete, -10.25, 0.55, -56.0, 11.5, 1.1, 0.52)
  intactWall(darkConcrete, -10.25, 3.35, -56.0, 11.5, 0.72, 0.56, false)
  intactWall(darkConcrete, 10.25, 0.55, -56.0, 11.5, 1.1, 0.52)
  intactWall(darkConcrete, 10.25, 3.35, -56.0, 11.5, 0.72, 0.56, false)
  intactWall(darkConcrete, 0, 3.35, -56.0, 9.2, 0.76, 0.62, false)
  label(intactStatic, 'COMMAND  CITADEL', '#7ef4ff', 0, 3.36, -55.66, 6.2, 0.5)
  for (const px of [-16.0, -12.0, -8.0, -4.5, 4.5, 8.0, 12.0, 16.0]) {
    box(intactStatic, steel, px, 1.9, -56.0, 0.28, 3.8, 0.56)
    carvableBoxes.push({
      x: px,
      y: 1.9,
      z: -56.0,
      w: 0.32,
      h: 3.86,
      d: 0.6,
      yaw: 0,
      isBase: true,
      visualOnly: true,
      structureMaterial: 'metal',
    })
  }

  // West & East Citadel Walls (with 6m wide side breach doors at z in [-69, -63], flush at y=3.6m under upper deck!)
  intactWall(concrete, -16.0, 1.8, -59.5, 0.55, 3.6, 7.0)
  intactWall(concrete, -16.0, 1.8, -76.5, 0.55, 3.6, 15.0)
  intactWall(darkConcrete, -16.0, 3.25, -66.0, 0.6, 0.72, 6.4, false)
  intactWall(concrete, 16.0, 1.8, -59.5, 0.55, 3.6, 7.0)
  intactWall(concrete, 16.0, 1.8, -76.5, 0.55, 3.6, 15.0)
  intactWall(darkConcrete, 16.0, 3.25, -66.0, 0.6, 0.72, 6.4, false)

  // North Citadel Rear Wall (full 2-story height 7.4m)
  intactWall(concrete, 0, 3.7, -84.0, 32.6, 7.4, 0.65)

  // Interior Citadel Pillars & Tactical Command Desk
  intactWall(darkConcrete, -6.5, 1.85, -64.0, 1.1, 3.7, 1.1)
  intactWall(darkConcrete, 6.5, 1.85, -64.0, 1.1, 3.7, 1.1)
  intactWall(darkWall, 0, 0.56, -61.5, 4.4, 1.12, 1.05)
  box(intactStatic, trim, 0, 1.14, -61.5, 4.55, 0.08, 1.15)
  // Citadel ground ceiling beams (open-roof front atrium so orbital light spills onto the Prototype Core!)
  for (const bz of [-72.0, -65.0, -58.5]) {
    box(intactStatic, steel, 0, 3.74, bz, 32.0, 0.2, 0.28)
    box(intactStatic, lampGlow, 0, 3.6, bz, 6.0, 0.07, 0.18)
    carvableBoxes.push({
      x: 0,
      y: 3.68,
      z: bz,
      w: 32.1,
      h: 0.36,
      d: 0.34,
      yaw: 0,
      isBase: true,
      visualOnly: true,
      structureMaterial: 'metal',
    })
  }

  // Upper Command Overlook Deck (y = 3.6m, x in [-16, 16], z in [-84, -74])
  intactWall(darkConcrete, 0, 3.42, -79.0, 32.0, 0.36, 10.0, false)
  // Front upper balcony parapet (waist-high cover along z = -74.2)
  intactWall(darkConcrete, -9.5, 4.15, -74.2, 12.6, 1.1, 0.42, true, 0, 3.6)
  intactWall(darkConcrete, 9.5, 4.15, -74.2, 12.6, 1.1, 0.42, true, 0, 3.6)
  // Upper Command Roof Canopy & Faction Citadel Beacon
  intactWall(steel, 0, 7.25, -79.0, 33.0, 0.35, 10.8, false)
  const citadelBanner = box(intactRoot, factionBannerMat, 0, 7.05, -73.55, 16.0, 0.42, 0.12)
  citadelBanner.castShadow = false
  const citadelBeacon = box(intactRoot, factionBeaconMat, 0, 8.2, -79.0, 0.6, 0.52, 0.6)
  citadelBeacon.castShadow = false
  carvableBoxes[carvableBoxes.length - 1].structureMaterial = 'metal'
  carvableBoxes[carvableBoxes.length - 1].attachedObjects = [citadelBanner, citadelBeacon]
  // Twin gentle exterior ramps ascending to Upper Command Deck (z in [-74, -60], x in [-20, -16] & [16, 20])
  addRamp(intactStatic, intactColliders, steel, -18.0, -67.0, 4.0, 14.0, 3.6, 'z-', false)
  addRamp(intactStatic, intactColliders, steel, 18.0, -67.0, 4.0, 14.0, 3.6, 'z-', false)
  // Landing decks connecting exterior ramps cleanly into Upper Deck at z = -74..-78
  intactWall(steel, -18.0, 3.44, -76.5, 4.0, 0.32, 5.2, false)
  intactWall(steel, 18.0, 3.44, -76.5, 4.0, 0.32, 5.2, false)

  bake(intactStatic)
  freezeStatic(intactStatic)

  // ============================================================================
  // 4. DESTRUCTIBLE ENVIRONMENT (Barriers + Citadel Observation Glass + Beacons)
  // ============================================================================
  const glassPanes: GlassPaneSpec[] = []
  for (const gx of [-14.0, -10.0, -6.25, 6.25, 10.0, 14.0]) {
    glassPanes.push([gx, 2.05, -56.0, 3.35, 1.9, 0, 0, 0, 1, true])
  }
  const destructibleLayout: DestructibleLayout = {
    barriers: REDROCK_BARRIERS,
    glassPanes,
    lamps: [
      [-6.5, 5.5, -25.1, 0.25],
      [6.5, 5.5, -25.1, 0.25],
    ],
    beacons: [
      [-30.5, 12.9, -27.5],
      [30.5, 12.9, -27.5],
    ],
  }
  const destructibles = new DestructibleEnvironment(scene, world, destructibleLayout)

  // ============================================================================
  // 5. REUSABLE STRONGHOLD SUBSYSTEMS & AUTOMATED SENTRY TURRETS
  // ============================================================================
  const stronghold = new StrongholdSystem(root, world, REDROCK_SUBSYSTEMS, REDROCK_TURRETS)
  // Add subsystem footprints to nav obstacles so bots cleanly path around hardware
  for (const s of REDROCK_SUBSYSTEMS) {
    navObstacles.push({
      x: s.pos.x,
      z: s.pos.z,
      halfW: s.kind === 'core' ? 1.6 : 2.3,
      halfD: s.kind === 'core' ? 1.2 : 2.0,
      yaw: s.yaw ?? 0,
      height: 3.0,
      minY: s.pos.y,
    })
  }
  // Register barriers in navObstacles for cover sightline occlusion
  for (let i = 0; i < REDROCK_BARRIERS.length; i++) {
    const [bx, bz, byaw] = REDROCK_BARRIERS[i]
    navObstacles.push({
      x: bx,
      z: bz,
      halfW: 1.78,
      halfD: 0.36,
      yaw: byaw,
      height: 1.12,
      barrierId: i,
    })
  }

  // ============================================================================
  // 6. SCULPTED CRATERED STRONGHOLD RUINS (JDAM & NOVA — revealed on Air Strike!)
  // ============================================================================
  const ruinStatic = group(ruinsRoot)
  const addRuinsCol = (x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) => {
    const desc = R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z)
    if (yaw !== 0) desc.setRotation(new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw))
    addCollider(ruinsColliders, desc, false)
  }

  // Shattered perimeter wall stubs, twisted steel I-beams & blast-carved rubble mounds
  const stubSpecs: readonly [number, number, number, number, number, number, number][] = [
    [-22.0, 1.1, -26.0, 12.0, 2.2, 0.9, 0.04],
    [22.0, 0.95, -26.0, 11.0, 1.9, 0.9, -0.05],
    [-32.0, 1.2, -46.0, 0.9, 2.4, 18.0, 0],
    [32.0, 1.0, -48.0, 0.9, 2.0, 16.0, 0],
    [0, 1.4, -88.0, 38.0, 2.8, 0.95, 0],
    [-16.0, 1.3, -72.0, 0.85, 2.6, 12.0, 0.08],
    [16.0, 1.15, -70.0, 0.85, 2.3, 11.0, -0.06],
  ]
  for (const [sx, sy, sz, sw, sh, sd, syaw] of stubSpecs) {
    const m = box(ruinStatic, rubbleDark, sx, sy, sz, sw, sh, sd)
    m.rotation.y = syaw
    addRuinsCol(sx, sy, sz, sw, sh, sd, syaw)
    // Exposed bent rebar protruding from shattered concrete tops
    for (let r = -1; r <= 1; r++) {
      const rb = box(ruinStatic, rebarMat, sx + r * 1.4, sy + sh * 0.5 + 0.45, sz, 0.08, 1.1, 0.08)
      rb.rotation.set(0.25 * r, 0.4 * r, 0.35 * r)
    }
  }
  // Scorched crater floor mound ring (kept floor-carvable so ground craters cut cleanly through it) & blackened rubble blocks
  const craterBowlGeo = new T.RingGeometry(12.0, 30.0, 40)
  ownedGeos.push(craterBowlGeo)
  const craterBowl = new T.Mesh(craterBowlGeo, charredMat)
  craterBowl.rotation.x = -Math.PI / 2
  craterBowl.position.set(0, 0.02, -56.0)
  craterBowl.castShadow = false
  craterBowl.receiveShadow = true
  craterBowl.userData.carveFloorOnly = true
  ruinsRoot.add(craterBowl)
  freezeStatic(craterBowl)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + rng() * 0.2
    const rad = 11 + rng() * 17
    const bx = Math.cos(a) * rad
    const bz = -56.0 + Math.sin(a) * rad
    const bw = 1.4 + rng() * 2.2
    const bh = 0.55 + rng() * 1.15
    const bd = 1.2 + rng() * 1.8
    const b = box(ruinStatic, i % 3 === 0 ? charredMat : rubbleDark, bx, bh * 0.42, bz, bw, bh, bd)
    b.rotation.set((rng() - 0.5) * 0.3, rng() * 3.14, (rng() - 0.5) * 0.3)
  }
  bake(ruinStatic)
  freezeStatic(ruinStatic)
  ruinStatic.traverse((o) => {
    o.userData.noCarve = true
  })

  // Nova Obsidian Mega-Crater Bowl (for LD-9 Nova Strike!)
  const NOVA_CRATER_RADIUS = 26.0
  const NOVA_CRATER_DEPTH = 4.2
  const { mat: novaBowlMat, heatUniform: novaHeatUniform } = createNovaMegaCraterMaterial(
    REDROCK_BASE_CENTER.x,
    REDROCK_BASE_CENTER.z,
    NOVA_CRATER_RADIUS,
    NOVA_CRATER_DEPTH,
  )
  ownedMats.push(novaBowlMat)
  const novaGeo = new T.PlaneGeometry(NOVA_CRATER_RADIUS * 2.2, NOVA_CRATER_RADIUS * 2.2, 40, 40)
  novaGeo.rotateX(-Math.PI / 2)
  const nPos = novaGeo.attributes.position
  for (let i = 0; i < nPos.count; i++) {
    const vx = nPos.getX(i)
    const vz = nPos.getZ(i)
    const dist = Math.hypot(vx, vz)
    if (dist < NOVA_CRATER_RADIUS) {
      const t = dist / NOVA_CRATER_RADIUS
      nPos.setY(i, -NOVA_CRATER_DEPTH * (1 - t * t))
    } else {
      const rim = Math.exp(-((dist - NOVA_CRATER_RADIUS) * (dist - NOVA_CRATER_RADIUS)) / 9.0)
      nPos.setY(i, rim * 0.45 - 0.02)
    }
  }
  novaGeo.computeVertexNormals()
  ownedGeos.push(novaGeo)
  const novaMesh = new T.Mesh(novaGeo, novaBowlMat)
  novaMesh.position.set(REDROCK_BASE_CENTER.x, 0, REDROCK_BASE_CENTER.z)
  novaMesh.receiveShadow = true
  novaMesh.userData.noCarve = true
  novaRuinsRoot.add(novaMesh)
  // Build trimesh collider for walkable Nova obsidian crater!
  const nVerts = new Float32Array(nPos.count * 3)
  for (let i = 0; i < nPos.count; i++) {
    nVerts[i * 3] = nPos.getX(i) + REDROCK_BASE_CENTER.x
    nVerts[i * 3 + 1] = nPos.getY(i)
    nVerts[i * 3 + 2] = nPos.getZ(i) + REDROCK_BASE_CENTER.z
  }
  const nIdx = new Uint32Array(novaGeo.index!.array)
  addCollider(novaRuinsColliders, R.ColliderDesc.trimesh(nVerts, nIdx), false)
  // Flat border collar cuboids seal the 7.4m perimeter between novaGeo (±28.6m) and the 72×72m
  // centerFloorCollider cutout (±36m) so walking across sand/highway toward the crater rim never hits a void.
  for (const [cx, cz, hx, hz] of [
    [0, -23.7, 36.1, 3.8], // South highway/sand bridge (z in [-27.5, -19.9])
    [0, -88.3, 36.1, 3.8], // North back collar (z in [-92.1, -84.5])
    [-32.3, -56.0, 3.8, 28.6], // West collar (x in [-36.1, -28.5])
    [32.3, -56.0, 3.8, 28.6], // East collar (x in [28.5, 36.1])
  ] as const) {
    addCollider(novaRuinsColliders, R.ColliderDesc.cuboid(hx, 0.5, hz).setTranslation(cx, -0.5, cz), false)
  }

  // Reuse permanent scene-level accent PointLight so switching sectors NEVER changes NUM_POINT_LIGHTS!
  let citadelLight: T.PointLight | null = null
  if (!isSoftwareRenderMode()) {
    if (accentLights && accentLights.length >= 1) {
      citadelLight = accentLights[0]
      citadelLight.color.setHex(0x52d8ff)
      citadelLight.intensity = 6.2
      citadelLight.distance = 22
      citadelLight.decay = 1.5
      citadelLight.position.set(0, 3.2, -68.0)
    } else {
      citadelLight = new T.PointLight(0x52d8ff, 6.2, 22, 1.5)
      citadelLight.position.set(0, 3.2, -68.0)
      root.add(citadelLight)
    }
  }

  // ============================================================================
  // 7. NAV GRID, OWNERSHIP FLIP, CRATERING & LIFECYCLE
  // ============================================================================
  const navConfig: NavMapConfig = {
    minX: -88,
    maxX: 88,
    minZ: -110,
    maxZ: 86,
    cellSize: 1.5,
    obstacles: navObstacles,
    elevationFn: redrockElevation,
    maxRayDist: 105,
    maxExpansions: 1200,
  }
  const nav = new TacticalNav(navConfig)

  let baseCratered = false
  let craterStyle: BaseCraterStyle = 'none'
  let novaHeat = 0
  let lastAnimTime = 0
  let currentOwnership: BaseOwnership = 'hostile'
  let alarmActive = false

  const setAlarmVisual = (active: boolean) => {
    alarmActive = active
    destructibles.setAlarmMode(active)
  }

  const setBaseOwnership = (owner: BaseOwnership) => {
    currentOwnership = owner
    stronghold.setOwnership(owner)
    if (owner === 'friendly') {
      factionBannerMat.color.setHex(0x3cf4ff).multiplyScalar(2.1)
      factionBeaconMat.color.setHex(0x3cf296).multiplyScalar(2.6)
      factionFloodMat.color.setHex(0x98f8ff).multiplyScalar(2.0)
      if (citadelLight) {
        citadelLight.color.setHex(0x3cf4ff)
        citadelLight.intensity = 7.8
      }
      destructibles.setAlarmMode(false)
    } else if (owner === 'destroyed') {
      factionBannerMat.color.setHex(0x2a2422)
      factionBeaconMat.color.setHex(0x3a241e)
      factionFloodMat.color.setHex(0x282420)
    } else {
      factionBannerMat.color.setHex(0xe63b28).multiplyScalar(1.8)
      factionBeaconMat.color.setHex(0xff3824).multiplyScalar(2.5)
      factionFloodMat.color.setHex(0xffe2b0).multiplyScalar(1.9)
      if (citadelLight) {
        citadelLight.color.setHex(0x52d8ff)
        citadelLight.intensity = 6.2
      }
    }
  }

  const setCaptureVisual = (state: CaptureVisualState, progress: number) => {
    stronghold.setCaptureVisual(state, progress)
  }

  const craterBase = (style: 'jdam' | 'nova' = 'jdam') => {
    if (baseCratered) return
    baseCratered = true
    craterStyle = style
    intactRoot.visible = false
    for (const c of intactColliders) {
      c.setCollisionGroups(0)
      c.setSolverGroups(0)
      c.setEnabled(false)
    }
    destructibles.root.visible = false
    for (const seg of destructibles.barriers) {
      seg.collider.setCollisionGroups(0)
      seg.collider.setSolverGroups(0)
      seg.collider.setEnabled(false)
    }
    for (const pane of destructibles.glassPanes) {
      pane.collider.setCollisionGroups(0)
      pane.collider.setSolverGroups(0)
      pane.collider.setEnabled(false)
    }
    for (const fix of destructibles.fixtures) {
      fix.collider.setCollisionGroups(0)
      fix.collider.setSolverGroups(0)
      fix.collider.setEnabled(false)
    }
    // Destroy any stronghold subsystems & turrets caught inside the Stronghold blast zone!
    stronghold.destroyInZone(REDROCK_BASE_CENTER, 35.0)
    setBaseOwnership('destroyed')

    if (style === 'nova') {
      strongholdSlabsGroup.visible = false
      centerFloorCollider.setCollisionGroups(0)
      centerFloorCollider.setSolverGroups(0)
      centerFloorCollider.setEnabled(false)
      ruinsRoot.visible = false
      novaRuinsRoot.visible = true
      novaHeat = 1.0
      novaHeatUniform.value = 1.0
      for (const c of novaRuinsColliders) {
        c.setCollisionGroups(DEFAULT_GROUPS)
        c.setSolverGroups(DEFAULT_GROUPS)
        c.setEnabled(true)
      }
      onCraterGround?.(true, REDROCK_BASE_CENTER.x, REDROCK_BASE_CENTER.z, NOVA_CRATER_RADIUS)
    } else {
      ruinsRoot.visible = true
      novaRuinsRoot.visible = false
      for (const c of ruinsColliders) {
        c.setCollisionGroups(DEFAULT_GROUPS)
        c.setSolverGroups(DEFAULT_GROUPS)
        c.setEnabled(true)
      }
    }
    world.propagateModifiedBodyPositionsToColliders()
  }

  const resyncColliderStates = () => {
    if (!baseCratered) return
    for (const c of intactColliders) {
      c.setCollisionGroups(0)
      c.setSolverGroups(0)
      c.setEnabled(false)
    }
    destructibles.root.visible = false
    for (const seg of destructibles.barriers) {
      seg.collider.setCollisionGroups(0)
      seg.collider.setSolverGroups(0)
      seg.collider.setEnabled(false)
    }
    for (const pane of destructibles.glassPanes) {
      pane.collider.setCollisionGroups(0)
      pane.collider.setSolverGroups(0)
      pane.collider.setEnabled(false)
    }
    for (const fix of destructibles.fixtures) {
      fix.collider.setCollisionGroups(0)
      fix.collider.setSolverGroups(0)
      fix.collider.setEnabled(false)
    }
    if (craterStyle === 'nova') {
      centerFloorCollider.setCollisionGroups(0)
      centerFloorCollider.setSolverGroups(0)
      centerFloorCollider.setEnabled(false)
    }
  }

  const restoreBase = () => {
    baseCratered = false
    craterStyle = 'none'
    novaHeat = 0
    novaHeatUniform.value = 0
    alarmActive = false
    ruinsRoot.visible = false
    novaRuinsRoot.visible = false
    for (const c of ruinsColliders) {
      c.setCollisionGroups(0)
      c.setSolverGroups(0)
      c.setEnabled(false)
    }
    for (const c of novaRuinsColliders) {
      c.setCollisionGroups(0)
      c.setSolverGroups(0)
      c.setEnabled(false)
    }
    strongholdSlabsGroup.visible = true
    centerFloorCollider.setCollisionGroups(DEFAULT_GROUPS)
    centerFloorCollider.setSolverGroups(DEFAULT_GROUPS)
    centerFloorCollider.setEnabled(true)
    intactRoot.visible = true
    for (const c of intactColliders) {
      c.setCollisionGroups(DEFAULT_GROUPS)
      c.setSolverGroups(DEFAULT_GROUPS)
      c.setEnabled(true)
    }
    destructibles.root.visible = true
    destructibles.reset()
    stronghold.reset()
    setBaseOwnership('hostile')
    world.propagateModifiedBodyPositionsToColliders()
    onCraterGround?.(false)
  }

  const surfaceAt = (pos: Vec, normal?: Vec, dynamicBody = false): SurfaceType => {
    if (dynamicBody) return 'metal'
    if (pos.z >= 57 && Math.abs(pos.x) <= 16) return 'concrete'
    if (Math.abs(pos.x) <= 7.2 && pos.z >= -26 && pos.z <= 58) return 'concrete'
    if (pos.x >= -33 && pos.x <= 33 && pos.z >= -89 && pos.z <= -25) {
      return pos.y > 0.12 || !normal || normal.y > 0.7 ? 'concrete' : 'concrete'
    }
    if (pos.x >= 40 && pos.x <= 68 && pos.z >= -35 && pos.z <= 14) return 'concrete'
    return 'sand'
  }

  const groundSurfaceAt = (pos: Vec): SurfaceType => {
    if (pos.z >= 57 && Math.abs(pos.x) <= 16) return 'concrete'
    if (Math.abs(pos.x) <= 7.2 && pos.z >= -26 && pos.z <= 58) return 'concrete'
    if (pos.x >= -33 && pos.x <= 33 && pos.z >= -89 && pos.z <= -25) return 'concrete'
    if (pos.x >= 40 && pos.x <= 68 && pos.z >= -35 && pos.z <= 14) return 'concrete'
    return 'sand'
  }

  const animate = (time: number) => {
    const dt = lastAnimTime > 0 ? Math.max(0, Math.min(0.1, time - lastAnimTime)) : 0
    lastAnimTime = time
    returnConsole.animate(time)
    resupplyConsole.animate(time)
    if (!baseCratered) {
      destructibles.animateBeacons(time)
      // Pulse faction beacons & gently flutter flagpole banner
      const isFriendly = currentOwnership === 'friendly'
      const powerOn = stronghold.isPowerOnline('main')
      const beaconHex = isFriendly ? 0x3cf296 : 0xff3824
      const pulse = 1.6 + 1.1 * Math.sin(time * (alarmActive && !isFriendly ? 8.5 : 3.2))
      factionBeaconMat.color.setHex(beaconHex).multiplyScalar(powerOn || isFriendly ? pulse : 0.35)
      factionFloodMat.color
        .setHex(isFriendly ? 0x98f8ff : 0xffe2b0)
        .multiplyScalar(powerOn || isFriendly ? 1.85 : 0.12)
      flagBanner.rotation.y = Math.sin(time * 3.1) * 0.14
    } else if (craterStyle === 'nova' && novaHeat > 0) {
      novaHeat = Math.max(0, novaHeat - dt * 0.25)
      novaHeatUniform.value = novaHeat
    }
  }

  const dispose = () => {
    onCraterGround?.(false)
    world.removeCollider(centerFloorCollider, true)
    for (const c of permanentColliders) world.removeCollider(c, true)
    for (const c of intactColliders) world.removeCollider(c, true)
    for (const c of ruinsColliders) world.removeCollider(c, true)
    for (const c of novaRuinsColliders) world.removeCollider(c, true)
    permanentColliders.length = intactColliders.length = ruinsColliders.length = novaRuinsColliders.length = 0
    returnConsole.dispose()
    resupplyConsole.dispose()
    destructibles.dispose()
    stronghold.dispose()
    for (const g of ownedGeos) g.dispose()
    for (const m of ownedMats) m.dispose()
    disposeSectorObject(scene, root)
  }

  return {
    id: 'stronghold',
    title: 'Redrock Stronghold',
    locationHtml: 'OPEN WORLD STAGE <b>/</b> REDROCK BASIN',
    missionKind: 'stronghold',
    contractTitle: 'OPERATION // REDROCK BASIN',
    root,
    spawn: REDROCK_SPAWN_POS.clone(),
    spawnYaw: 0,
    boundsRadius: 112,
    navBoundsLimit: 86.0,
    flankBoundsLimit: 82.0,
    destructibles,
    carvableBoxes,
    nav,
    cover: REDROCK_COVER,
    crateCoverIds: [12, 13, 16, 17, 19, 20, 21, 22],
    barrierCount: REDROCK_BARRIERS.length,
    propsSpec: REDROCK_PROPS,
    botSpawns: REDROCK_INITIAL_BOTS,
    reserveSpawns: REDROCK_RESERVE_BOTS,
    friendlyGarrisonSpawns: REDROCK_FRIENDLY_GARRISON,
    qrfSpawns: REDROCK_QRF_BOTS,
    qrfLzPoints: [
      new V(22.0, 0, -14.0),
      new V(-22.0, 0, -14.0),
      new V(24.0, 0, -64.0),
      new V(-24.0, 0, -64.0),
      new V(0.0, 0, -34.0),
      new V(18.0, 0, 4.0),
      new V(-18.0, 0, 4.0),
    ],
    terminals: [
      {
        id: 'core',
        pos: REDROCK_CORE_POS.clone(),
        radius: 3.8,
        label: 'JACK IN · CAPTURE STRONGHOLD CORE (+PROTOTYPE)',
      },
      {
        id: 'resupply',
        pos: REDROCK_RESUPPLY_POS.clone(),
        radius: 3.4,
        label: 'AEGIS ARMORY · REFILL AMMO, ARMOR & ORDNANCE',
      },
      {
        id: 'return',
        pos: REDROCK_RETURN_POS.clone(),
        radius: 3.4,
        label: 'SECTOR DISPATCH · SWITCH LEVEL OR SANDBOX',
      },
    ],
    fobPos: REDROCK_FOB_POS.clone(),
    stronghold,
    mapConfig: REDROCK_MAP_META,
    infiltrateBounds: { minX: -33.0, maxX: 33.0, minZ: -89.0, maxZ: -25.0 },
    airstrikeZone: { center: REDROCK_BASE_CENTER.clone(), radius: 36.0 },
    ruinSmokePoints: REDROCK_RUIN_SMOKE_POINTS,
    surfaceAt,
    groundSurfaceAt,
    animate,
    setAlarmVisual,
    setCaptureVisual,
    setBaseOwnership,
    isAirspaceJammed: (pt) => stronghold.isAirspaceJammed(pt),
    isQrfBlocked: () => stronghold.isQrfBlocked(),
    craterBase,
    restoreBase,
    resyncColliderStates,
    isBaseCratered: () => baseCratered,
    getCraterStyle: () => craterStyle,
    isBaseCollider: (c) => intactColliderHandles.has(c.handle),
    dispose,
  }
}
