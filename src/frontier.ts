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
import type { TerritoryBaseSpec } from './territory'
import {
  buildFieldConsole,
  buildRaisedPlateau,
  disposeSectorObject,
  type BaseAirstrikeZone,
  type BaseCraterStyle,
  type BotSpawnSpec,
  type CaptureVisualState,
  type FastTravelPoint,
  type InteractiveTerminal,
  type PropSpawnSpec,
  type SectorInstance,
  type TacticalMapMeta,
} from './sector'

const DEFAULT_GROUPS = 0xffffffff >>> 0

// ============================================================================
// SECTOR 05 — IRON MESA FRONTIER (280m × 360m Multi-Base Open-World Theater)
// ============================================================================
export const FRONTIER_FOB_POS = new V(0, 0, 148)
export const FRONTIER_SPAWN_POS = new V(0, 0.93, 152)
export const FRONTIER_RETURN_POS = new V(11.5, 0, 146.5)
export const FRONTIER_RESUPPLY_POS = new V(-11.5, 0, 146.5)

// Base Centers & Key Hardware Coordinates
export const FRONTIER_OUTPOST_CENTER = new V(0, 0, 72)
export const FRONTIER_OUTPOST_CORE = new V(0, 0, 69)
export const FRONTIER_OUTPOST_COMMS = new V(-16, 0, 64)
export const FRONTIER_OUTPOST_RESUPPLY = new V(-11, 0, 81)

export const FRONTIER_RELAY_CENTER = new V(-76, 3.2, -4)
export const FRONTIER_RELAY_CORE = new V(-76, 3.2, -4)
export const FRONTIER_RELAY_AA = new V(-93, 3.2, -20)
export const FRONTIER_RELAY_COMMS = new V(-93, 3.2, 12)
export const FRONTIER_RELAY_RESUPPLY = new V(-62, 3.2, 12)

export const FRONTIER_DEPOT_CENTER = new V(76, 0, -4)
export const FRONTIER_DEPOT_CORE = new V(76, 0, -4)
export const FRONTIER_DEPOT_POWER = new V(94, 0, -18)
export const FRONTIER_DEPOT_RESUPPLY = new V(62, 0, 12)

export const FRONTIER_CITADEL_CENTER = new V(0, 0, -112)
export const FRONTIER_CITADEL_CORE = new V(0, 0, -126)
export const FRONTIER_CITADEL_AA = new V(-32, 0, -122)
export const FRONTIER_CITADEL_COMMS = new V(32, 0, -122)
export const FRONTIER_CITADEL_POWER = new V(32, 0, -92)
export const FRONTIER_CITADEL_RESUPPLY = new V(-14, 0, -96)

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

type FrontierMaterials = {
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

let _frontierMats: FrontierMaterials | null = null

function getFrontierMaterials(): FrontierMaterials {
  if (!_frontierMats) {
    const floorSlab = surface(0x848b92, 'slab', 6, 6)
    floorSlab.roughness = 0.9
    floorSlab.metalness = 0.04
    _frontierMats = {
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
  return _frontierMats
}

// Destructible low concrete tactical barriers distributed across roads & base approaches
const FRONTIER_BARRIERS: readonly [x: number, z: number, rot: number][] = [
  // Highway approaching Dustgate Outpost
  [-5.2, 112.0, 0.14],
  [5.2, 112.0, -0.14],
  [-4.8, 84.0, 0.12],
  [4.8, 84.0, -0.12],
  // Mid-valley fork between Outpost, Relay & Depot
  [-18.0, 36.0, 0.25],
  [18.0, 36.0, -0.25],
  [-38.0, 14.0, 0.1],
  [36.0, 10.0, -0.15],
  // Approaches to Overlord Citadel
  [-10.5, -56.0, 0.18],
  [10.5, -56.0, -0.18],
  [-11.0, -90.0, 0.16],
  [11.0, -90.0, -0.16],
  [-8.0, -104.0, 0.08],
  [8.0, -104.0, -0.08],
]

const FRONTIER_PROPS: readonly PropSpawnSpec[] = [
  // Dustgate Outpost volatile barrels & crates
  [-8.5, 76.0, 0, 1],
  [8.5, 76.0, 0, 1],
  [14.0, 66.0],
  // Valkyrie Relay plateau crates & barrels (y = 3.2m)
  [-68.0, 6.0, 3.2, 1],
  [-82.0, -12.0, 3.2, 1],
  [-64.0, -14.0, 3.2, 0],
  // Ironworks Depot fuel drums & crates (explosive industrial yard!)
  [58.0, 2.0, 0, 1],
  [60.0, 2.5, 0, 1],
  [88.0, 6.0, 0, 1],
  [89.5, 6.5, 0, 1],
  [86.0, -16.0, 0, 1],
  [66.0, -16.0],
  // Overlord Citadel outer & inner courtyard
  [-20.0, -86.0],
  [-18.5, -86.5, 0, 1],
  [20.0, -86.0],
  [18.5, -86.5, 0, 1],
  [-26.0, -106.0, 0, 1],
  [26.0, -106.0, 0, 1],
  [-9.5, -120.0],
  [9.5, -120.0],
]

const FRONTIER_COVER: readonly CoverObstacle[] = [
  ...FRONTIER_BARRIERS.map(([x, z, yaw], id) => ({
    id,
    x,
    z,
    halfW: 1.78,
    halfD: 0.36,
    yaw,
    low: true,
  })),
  // Home FOB north parapets
  { id: 14, x: -17.5, z: 134.5, halfW: 7.5, halfD: 0.36, yaw: 0, low: true },
  { id: 15, x: 17.5, z: 134.5, halfW: 7.5, halfD: 0.36, yaw: 0, low: true },
  // Outpost freight & guardhouse cover
  { id: 16, x: -14.5, z: 78.0, halfW: 1.5, halfD: 3.3, yaw: 0, low: false },
  { id: 17, x: 14.5, z: 78.0, halfW: 1.5, halfD: 3.3, yaw: 0, low: false },
  // Valkyrie Relay ridge cover (y = 3.2m)
  { id: 18, x: -66.0, z: 2.0, halfW: 2.2, halfD: 0.42, yaw: 0.15, low: true, y: 3.2 },
  { id: 19, x: -66.0, z: -12.0, halfW: 2.2, halfD: 0.42, yaw: -0.15, low: true, y: 3.2 },
  { id: 20, x: -84.0, z: 4.0, halfW: 1.5, halfD: 3.3, yaw: 0, low: false, y: 3.2 },
  // Ironworks Depot containers
  { id: 21, x: 64.0, z: -12.0, halfW: 1.5, halfD: 3.3, yaw: 0, low: false },
  { id: 22, x: 86.0, z: 2.0, halfW: 3.3, halfD: 1.5, yaw: 0, low: false },
  { id: 23, x: 66.0, z: 4.0, halfW: 2.2, halfD: 0.42, yaw: -0.1, low: true },
  // Overlord Citadel courtyard containers & pillars
  { id: 24, x: -24.0, z: -92.0, halfW: 1.5, halfD: 3.3, yaw: 0, low: false },
  { id: 25, x: 24.0, z: -92.0, halfW: 1.5, halfD: 3.3, yaw: 0, low: false },
  { id: 26, x: -16.0, z: -102.0, halfW: 3.3, halfD: 1.5, yaw: 0, low: false },
  { id: 27, x: 16.0, z: -102.0, halfW: 3.3, halfD: 1.5, yaw: 0, low: false },
  { id: 28, x: -7.5, z: -120.0, halfW: 0.65, halfD: 0.65, yaw: 0, low: false },
  { id: 29, x: 7.5, z: -120.0, halfW: 0.65, halfD: 0.65, yaw: 0, low: false },
  { id: 30, x: 0, z: -117.5, halfW: 2.2, halfD: 0.55, yaw: 0, low: true },
]

// ============================================================================
// 4 TIERED OPEN-WORLD BASES (Option A — Branching Theater Topology)
// ============================================================================
export const FRONTIER_BASES: readonly TerritoryBaseSpec[] = [
  {
    id: 'outpost',
    name: 'DUSTGATE OUTPOST',
    shortName: 'DUSTGATE',
    tier: 1,
    perkId: 'staging',
    perkLabel: 'STAGING FOB',
    perkSummary: 'Forward Armory, Fast-Travel, Cyan Turrets & Frontline Garrison',
    center: FRONTIER_OUTPOST_CENTER.clone(),
    radius: 26,
    activationRadius: 48,
    infiltrateBounds: { minX: -23, maxX: 23, minZ: 53, maxZ: 91 },
    corePos: FRONTIER_OUTPOST_CORE.clone(),
    coreId: 'outpost_core',
    resupplyPos: FRONTIER_OUTPOST_RESUPPLY.clone(),
    fastTravelPos: new V(0, 0.93, 94),
    fastTravelYaw: 0,
    captureDuration: 12.0,
    supplyValue: 150,
    weightPct: 15,
    subsystemIds: { comms: 'outpost_comms', core: 'outpost_core' },
    turretIds: ['turret_outpost_w', 'turret_outpost_e'],
    qrfLzPoints: [new V(-16, 0, 48), new V(16, 0, 48), new V(0, 0, 96)],
    initialBots: [
      {
        x: -6.0,
        z: 81.5,
        role: 'rifleman',
        patrol: [
          [-6.0, 81.5],
          [-10.5, 81.5],
        ],
        postYaw: 0,
        zone: 'outpost',
        baseId: 'outpost',
      },
      {
        x: 6.0,
        z: 81.5,
        role: 'recon',
        patrol: [
          [6.0, 81.5],
          [10.5, 81.5],
        ],
        postYaw: 0,
        zone: 'outpost',
        baseId: 'outpost',
      },
      { x: -7.5, z: 73.0, role: 'rifleman', postYaw: 0.15, zone: 'outpost', baseId: 'outpost' },
      { x: 7.5, z: 73.0, role: 'grenadier', postYaw: -0.15, zone: 'outpost', baseId: 'outpost' },
    ],
    reserveBots: [
      { x: -6.5, z: 62.0, role: 'heavy', postYaw: 0, zone: 'outpost', baseId: 'outpost' },
      { x: 6.5, z: 62.0, role: 'medic', postYaw: 0, zone: 'outpost', baseId: 'outpost' },
      { x: 0.0, z: 59.0, role: 'rifleman', postYaw: 0, zone: 'outpost', baseId: 'outpost' },
    ],
    friendlyGarrison: [
      { x: -7.0, z: 82.0, role: 'rifleman', postYaw: Math.PI, zone: 'outpost', baseId: 'outpost' },
      { x: 7.0, z: 82.0, role: 'heavy', postYaw: Math.PI, zone: 'outpost', baseId: 'outpost' },
      { x: 0.0, z: 76.0, role: 'medic', postYaw: Math.PI, zone: 'outpost', baseId: 'outpost' },
    ],
  },
  {
    id: 'relay',
    name: 'VALKYRIE RELAY',
    shortName: 'VALKYRIE',
    tier: 2,
    perkId: 'air_ew',
    perkLabel: 'AIR / EW +50%',
    perkSummary: 'Halves Air Strike Cooldown (5s), Slows Enemy QRF (+55%), Clears West AA',
    center: FRONTIER_RELAY_CENTER.clone(),
    radius: 34,
    activationRadius: 58,
    infiltrateBounds: { minX: -104, maxX: -48, minZ: -32, maxZ: 24 },
    corePos: FRONTIER_RELAY_CORE.clone(),
    coreId: 'relay_core',
    resupplyPos: FRONTIER_RELAY_RESUPPLY.clone(),
    fastTravelPos: new V(-52, 3.2 + 0.93, 14),
    fastTravelYaw: -Math.PI * 0.5,
    captureDuration: 15.0,
    supplyValue: 300,
    weightPct: 25,
    subsystemIds: { aa: 'relay_aa', comms: 'relay_comms', core: 'relay_core' },
    turretIds: ['turret_relay_se', 'turret_relay_ne', 'turret_relay_core'],
    qrfLzPoints: [new V(-60, 3.2, -16), new V(-62, 3.2, 16), new V(-84, 3.2, -4)],
    initialBots: [
      {
        x: -57.0,
        y: 3.2,
        z: 10.0,
        role: 'rifleman',
        patrol: [
          [-57.0, 10.0],
          [-57.0, 2.0],
        ],
        postYaw: Math.PI * 0.5,
        zone: 'relay',
        baseId: 'relay',
      },
      {
        x: -57.0,
        y: 3.2,
        z: -16.0,
        role: 'marksman',
        patrol: [
          [-57.0, -16.0],
          [-64.0, -22.0],
        ],
        postYaw: Math.PI * 0.4,
        zone: 'relay',
        baseId: 'relay',
      },
      { x: -82.0, y: 3.2, z: -16.0, role: 'heavy', postYaw: 0.6, zone: 'relay', baseId: 'relay' },
      { x: -82.0, y: 3.2, z: 10.0, role: 'recon', postYaw: 0.8, zone: 'relay', baseId: 'relay' },
      { x: -70.0, y: 3.2, z: -4.0, role: 'medic', postYaw: 1.4, zone: 'relay', baseId: 'relay' },
    ],
    reserveBots: [
      { x: -86.0, y: 3.2, z: -4.0, role: 'heavy', postYaw: 1.5, zone: 'relay', baseId: 'relay' },
      { x: -76.0, y: 3.2, z: -18.0, role: 'grenadier', postYaw: 0.3, zone: 'relay', baseId: 'relay' },
      { x: -76.0, y: 3.2, z: 14.0, role: 'rifleman', postYaw: 2.2, zone: 'relay', baseId: 'relay' },
      { x: -64.0, y: 3.2, z: -8.0, role: 'marksman', postYaw: 1.4, zone: 'relay', baseId: 'relay' },
    ],
    friendlyGarrison: [
      { x: -60.0, y: 3.2, z: 6.0, role: 'rifleman', postYaw: 1.5, zone: 'relay', baseId: 'relay' },
      { x: -60.0, y: 3.2, z: -14.0, role: 'marksman', postYaw: 1.2, zone: 'relay', baseId: 'relay' },
      { x: -72.0, y: 3.2, z: 6.0, role: 'heavy', postYaw: 1.5, zone: 'relay', baseId: 'relay' },
      { x: -72.0, y: 3.2, z: -12.0, role: 'medic', postYaw: 1.5, zone: 'relay', baseId: 'relay' },
    ],
  },
  {
    id: 'depot',
    name: 'IRONWORKS DEPOT',
    shortName: 'IRONWORKS',
    tier: 2,
    perkId: 'logistics',
    perkLabel: 'ARMY CAP 32',
    perkSummary: 'Boosts Friendly Army Cap (24 → 32) & Upgrades Orbital Drop Squads',
    center: FRONTIER_DEPOT_CENTER.clone(),
    radius: 34,
    activationRadius: 58,
    infiltrateBounds: { minX: 46, maxX: 106, minZ: -32, maxZ: 24 },
    corePos: FRONTIER_DEPOT_CORE.clone(),
    coreId: 'depot_core',
    resupplyPos: FRONTIER_DEPOT_RESUPPLY.clone(),
    fastTravelPos: new V(52, 0.93, 12),
    fastTravelYaw: Math.PI * 0.5,
    captureDuration: 15.0,
    supplyValue: 300,
    weightPct: 25,
    subsystemIds: { power: 'depot_power', core: 'depot_core' },
    turretIds: ['turret_depot_nw', 'turret_depot_sw', 'turret_depot_core'],
    qrfLzPoints: [new V(62, 0, -20), new V(62, 0, 16), new V(84, 0, -22)],
    initialBots: [
      {
        x: 56.0,
        z: 10.0,
        role: 'rifleman',
        patrol: [
          [56.0, 10.0],
          [56.0, 0.0],
        ],
        postYaw: -Math.PI * 0.5,
        zone: 'depot',
        baseId: 'depot',
      },
      {
        x: 56.0,
        z: -16.0,
        role: 'heavy',
        patrol: [
          [56.0, -16.0],
          [66.0, -20.0],
        ],
        postYaw: -Math.PI * 0.5,
        zone: 'depot',
        baseId: 'depot',
      },
      { x: 82.0, z: -16.0, role: 'grenadier', postYaw: -0.9, zone: 'depot', baseId: 'depot' },
      { x: 84.0, z: 12.0, role: 'recon', postYaw: -1.2, zone: 'depot', baseId: 'depot' },
      { x: 70.0, z: -4.0, role: 'medic', postYaw: -1.4, zone: 'depot', baseId: 'depot' },
    ],
    reserveBots: [
      { x: 86.0, z: -4.0, role: 'heavy', postYaw: -1.5, zone: 'depot', baseId: 'depot' },
      { x: 76.0, z: -20.0, role: 'heavy', postYaw: -0.5, zone: 'depot', baseId: 'depot' },
      { x: 76.0, z: 14.0, role: 'grenadier', postYaw: -2.0, zone: 'depot', baseId: 'depot' },
      { x: 64.0, z: -6.0, role: 'rifleman', postYaw: -1.4, zone: 'depot', baseId: 'depot' },
    ],
    friendlyGarrison: [
      { x: 58.0, z: 8.0, role: 'heavy', postYaw: -1.5, zone: 'depot', baseId: 'depot' },
      { x: 58.0, z: -14.0, role: 'rifleman', postYaw: -1.5, zone: 'depot', baseId: 'depot' },
      { x: 72.0, z: 8.0, role: 'grenadier', postYaw: -1.5, zone: 'depot', baseId: 'depot' },
      { x: 72.0, z: -14.0, role: 'medic', postYaw: -1.5, zone: 'depot', baseId: 'depot' },
    ],
  },
  {
    id: 'citadel',
    name: 'OVERLORD CITADEL',
    shortName: 'CITADEL',
    tier: 3,
    perkId: 'domination',
    perkLabel: 'THEATER DOMINATION',
    perkSummary: 'Permanently Halts All Syndicate Counter-Raids & Secures the Frontier',
    center: FRONTIER_CITADEL_CENTER.clone(),
    radius: 44,
    activationRadius: 66,
    infiltrateBounds: { minX: -43, maxX: 43, minZ: -149, maxZ: -75 },
    corePos: FRONTIER_CITADEL_CORE.clone(),
    coreId: 'citadel_core',
    resupplyPos: FRONTIER_CITADEL_RESUPPLY.clone(),
    fastTravelPos: new V(0, 0.93, -84),
    fastTravelYaw: 0,
    captureDuration: 20.0,
    supplyValue: 500,
    weightPct: 35,
    subsystemIds: {
      aa: 'citadel_aa',
      comms: 'citadel_comms',
      power: 'citadel_power',
      core: 'citadel_core',
    },
    turretIds: [
      'turret_citadel_gate_w',
      'turret_citadel_gate_e',
      'turret_citadel_w',
      'turret_citadel_e',
      'turret_citadel_court',
    ],
    qrfLzPoints: [
      new V(-24, 0, -64),
      new V(24, 0, -64),
      new V(-28, 0, -104),
      new V(28, 0, -104),
      new V(0, 0, -88),
    ],
    initialBots: [
      { x: -10.0, z: -82.0, role: 'rifleman', postYaw: 0.2, zone: 'citadel', baseId: 'citadel' },
      { x: 10.0, z: -82.0, role: 'rifleman', postYaw: -0.2, zone: 'citadel', baseId: 'citadel' },
      {
        x: -14.0,
        z: -95.0,
        role: 'heavy',
        patrol: [
          [-14.0, -95.0],
          [-5.0, -95.0],
        ],
        postYaw: 0,
        zone: 'citadel',
        baseId: 'citadel',
      },
      {
        x: 14.0,
        z: -95.0,
        role: 'grenadier',
        patrol: [
          [14.0, -95.0],
          [5.0, -95.0],
        ],
        postYaw: 0,
        zone: 'citadel',
        baseId: 'citadel',
      },
      { x: 0.0, y: 3.6, z: -135.5, role: 'marksman', postYaw: 0, zone: 'citadel', baseId: 'citadel' },
      { x: -28.0, z: -116.0, role: 'recon', postYaw: 0.4, zone: 'citadel', baseId: 'citadel' },
    ],
    reserveBots: [
      { x: -10.5, z: -122.0, role: 'heavy', postYaw: 0.2, zone: 'citadel', baseId: 'citadel' },
      { x: 10.5, z: -122.0, role: 'heavy', postYaw: -0.2, zone: 'citadel', baseId: 'citadel' },
      { x: -10.5, z: -128.0, role: 'medic', postYaw: 0, zone: 'citadel', baseId: 'citadel' },
      { x: 10.5, z: -128.0, role: 'grenadier', postYaw: 0, zone: 'citadel', baseId: 'citadel' },
      { x: -12.0, y: 3.6, z: -136.5, role: 'marksman', postYaw: 0.15, zone: 'citadel', baseId: 'citadel' },
      { x: 12.0, y: 3.6, z: -136.5, role: 'rifleman', postYaw: -0.15, zone: 'citadel', baseId: 'citadel' },
      { x: -26.0, z: -100.0, role: 'rifleman', postYaw: 0.3, zone: 'citadel', baseId: 'citadel' },
      { x: 26.0, z: -100.0, role: 'heavy', postYaw: -0.3, zone: 'citadel', baseId: 'citadel' },
    ],
    friendlyGarrison: [
      { x: -10.0, z: -88.0, role: 'heavy', postYaw: Math.PI, zone: 'citadel', baseId: 'citadel' },
      { x: 10.0, z: -88.0, role: 'heavy', postYaw: Math.PI, zone: 'citadel', baseId: 'citadel' },
      { x: -8.0, z: -100.0, role: 'rifleman', postYaw: Math.PI, zone: 'citadel', baseId: 'citadel' },
      { x: 8.0, z: -100.0, role: 'grenadier', postYaw: Math.PI, zone: 'citadel', baseId: 'citadel' },
      { x: 0.0, z: -104.0, role: 'medic', postYaw: Math.PI, zone: 'citadel', baseId: 'citadel' },
      { x: 0.0, y: 3.6, z: -135.0, role: 'marksman', postYaw: Math.PI, zone: 'citadel', baseId: 'citadel' },
    ],
  },
]

const FRONTIER_INITIAL_BOTS: readonly BotSpawnSpec[] = FRONTIER_BASES.flatMap((b) => b.initialBots)

const FRONTIER_SUBSYSTEMS: readonly SubsystemSpec[] = [
  // Base 1: Dustgate Outpost
  {
    id: 'outpost_comms',
    baseId: 'outpost',
    kind: 'comms',
    label: 'DUSTGATE COMMS RELAY',
    shortLabel: 'COMMS',
    pos: FRONTIER_OUTPOST_COMMS.clone(),
    yaw: 0.35,
    maxHp: 150,
  },
  {
    id: 'outpost_core',
    baseId: 'outpost',
    kind: 'core',
    label: 'DUSTGATE COMMAND CORE',
    shortLabel: 'OUTPOST',
    pos: FRONTIER_OUTPOST_CORE.clone(),
    yaw: 0,
    maxHp: 220,
  },
  // Base 2: Valkyrie Ridge Relay (West)
  {
    id: 'relay_aa',
    baseId: 'relay',
    kind: 'aa_radar',
    label: 'VALKYRIE AA RADAR',
    shortLabel: 'WEST AA',
    pos: FRONTIER_RELAY_AA.clone(),
    yaw: 0.5,
    maxHp: 185,
    aaRadius: 64,
    aaCenter: FRONTIER_RELAY_CENTER.clone(),
  },
  {
    id: 'relay_comms',
    baseId: 'relay',
    kind: 'comms',
    label: 'VALKYRIE COMMS TOWER',
    shortLabel: 'W-COMMS',
    pos: FRONTIER_RELAY_COMMS.clone(),
    yaw: 1.1,
    maxHp: 175,
  },
  {
    id: 'relay_core',
    baseId: 'relay',
    kind: 'core',
    label: 'VALKYRIE RELAY CORE',
    shortLabel: 'RELAY',
    pos: FRONTIER_RELAY_CORE.clone(),
    yaw: Math.PI * 0.5,
    maxHp: 250,
  },
  // Base 3: Ironworks Fuel Depot (East)
  {
    id: 'depot_power',
    baseId: 'depot',
    kind: 'power',
    label: 'IRONWORKS POWER SUBSTATION',
    shortLabel: 'E-POWER',
    pos: FRONTIER_DEPOT_POWER.clone(),
    yaw: -Math.PI * 0.5,
    maxHp: 195,
    powerGroup: 'depot',
  },
  {
    id: 'depot_core',
    baseId: 'depot',
    kind: 'core',
    label: 'IRONWORKS DEPOT CORE',
    shortLabel: 'DEPOT',
    pos: FRONTIER_DEPOT_CORE.clone(),
    yaw: -Math.PI * 0.5,
    maxHp: 250,
  },
  // Base 4: Overlord Citadel (North Giant Fortress)
  {
    id: 'citadel_aa',
    baseId: 'citadel',
    kind: 'aa_radar',
    label: 'CITADEL AA BATTERY',
    shortLabel: 'CIT-AA',
    pos: FRONTIER_CITADEL_AA.clone(),
    yaw: 0.35,
    maxHp: 210,
    aaRadius: 60,
    aaCenter: FRONTIER_CITADEL_CENTER.clone(),
  },
  {
    id: 'citadel_comms',
    baseId: 'citadel',
    kind: 'comms',
    label: 'CITADEL COMMAND COMMS',
    shortLabel: 'CIT-COMMS',
    pos: FRONTIER_CITADEL_COMMS.clone(),
    yaw: -0.4,
    maxHp: 200,
  },
  {
    id: 'citadel_power',
    baseId: 'citadel',
    kind: 'power',
    label: 'CITADEL REACTOR CORE',
    shortLabel: 'CIT-PWR',
    pos: FRONTIER_CITADEL_POWER.clone(),
    yaw: -Math.PI * 0.5,
    maxHp: 220,
    powerGroup: 'citadel',
  },
  {
    id: 'citadel_core',
    baseId: 'citadel',
    kind: 'core',
    label: 'OVERLORD COMMAND CORE',
    shortLabel: 'CITADEL',
    pos: FRONTIER_CITADEL_CORE.clone(),
    yaw: 0,
    maxHp: 300,
  },
]

const FRONTIER_TURRETS: readonly TurretSpec[] = [
  // Dustgate Outpost (2 turrets)
  {
    id: 'turret_outpost_w',
    baseId: 'outpost',
    label: 'OUTPOST WEST SENTRY',
    pos: new V(-13.5, 0, 88.0),
    yaw: 0.15,
    maxHp: 140,
    range: 48,
    powerGroup: 'outpost',
    mountType: 'tripod',
  },
  {
    id: 'turret_outpost_e',
    baseId: 'outpost',
    label: 'OUTPOST EAST SENTRY',
    pos: new V(13.5, 0, 88.0),
    yaw: -0.15,
    maxHp: 140,
    range: 48,
    powerGroup: 'outpost',
    mountType: 'tripod',
  },
  // Valkyrie Relay (3 turrets on 3.2m plateau)
  {
    id: 'turret_relay_se',
    baseId: 'relay',
    label: 'VALKYRIE SOUTH SENTRY',
    pos: new V(-51.5, 3.2, 16.5),
    yaw: 1.25,
    maxHp: 160,
    range: 54,
    powerGroup: 'relay',
    mountType: 'tripod',
  },
  {
    id: 'turret_relay_ne',
    baseId: 'relay',
    label: 'VALKYRIE NORTH SENTRY',
    pos: new V(-51.5, 3.2, -20.5),
    yaw: 1.65,
    maxHp: 160,
    range: 54,
    powerGroup: 'relay',
    mountType: 'tripod',
  },
  {
    id: 'turret_relay_core',
    baseId: 'relay',
    label: 'VALKYRIE CORE SENTRY',
    pos: new V(-68.0, 3.2, -4.0),
    yaw: Math.PI * 0.5,
    maxHp: 160,
    range: 48,
    powerGroup: 'relay',
    mountType: 'tripod',
  },
  // Ironworks Depot (3 turrets powered by depot_power)
  {
    id: 'turret_depot_sw',
    baseId: 'depot',
    label: 'DEPOT GATE SENTRY',
    pos: new V(50.5, 0, 16.0),
    yaw: -1.35,
    maxHp: 165,
    range: 54,
    powerGroup: 'depot',
    mountType: 'tripod',
  },
  {
    id: 'turret_depot_nw',
    baseId: 'depot',
    label: 'DEPOT NORTH SENTRY',
    pos: new V(50.5, 0, -24.0),
    yaw: -1.75,
    maxHp: 165,
    range: 54,
    powerGroup: 'depot',
    mountType: 'tripod',
  },
  {
    id: 'turret_depot_core',
    baseId: 'depot',
    label: 'DEPOT SUBSTATION SENTRY',
    pos: new V(84.0, 0, -10.0),
    yaw: -Math.PI * 0.5,
    maxHp: 165,
    range: 50,
    powerGroup: 'depot',
    mountType: 'tripod',
  },
  // Overlord Citadel (5 heavy turrets powered by citadel_power)
  {
    id: 'turret_citadel_gate_w',
    baseId: 'citadel',
    label: 'CITADEL WEST GATE SENTRY',
    pos: new V(-26.0, 2.2, -75.0),
    yaw: 0.16,
    maxHp: 190,
    range: 60,
    powerGroup: 'citadel',
    mountType: 'bunker',
  },
  {
    id: 'turret_citadel_gate_e',
    baseId: 'citadel',
    label: 'CITADEL EAST GATE SENTRY',
    pos: new V(26.0, 2.2, -75.0),
    yaw: -0.16,
    maxHp: 190,
    range: 60,
    powerGroup: 'citadel',
    mountType: 'bunker',
  },
  {
    id: 'turret_citadel_w',
    baseId: 'citadel',
    label: 'CITADEL WEST FLANK SENTRY',
    pos: new V(-30.0, 0, -106.0),
    yaw: 0.5,
    maxHp: 180,
    range: 54,
    powerGroup: 'citadel',
    mountType: 'tripod',
  },
  {
    id: 'turret_citadel_e',
    baseId: 'citadel',
    label: 'CITADEL EAST FLANK SENTRY',
    pos: new V(30.0, 0, -106.0),
    yaw: -0.5,
    maxHp: 180,
    range: 54,
    powerGroup: 'citadel',
    mountType: 'tripod',
  },
  {
    id: 'turret_citadel_court',
    baseId: 'citadel',
    label: 'CITADEL INNER SENTRY',
    pos: new V(0, 0, -104.0),
    yaw: 0,
    maxHp: 185,
    range: 56,
    powerGroup: 'citadel',
    mountType: 'tripod',
  },
]

const FRONTIER_MAP_META: TacticalMapMeta = {
  minX: -138,
  maxX: 138,
  minZ: -172,
  maxZ: 172,
  rects: [
    // South Home Aegis FOB
    { x: 0, z: 148, w: 56, d: 28, kind: 'fob', label: 'AEGIS HOME FOB' },
    // Connecting canyon roads
    { x: 0, z: 112, w: 14, d: 56, kind: 'road' },
    { x: 0, z: 42, w: 14, d: 34, kind: 'road' },
    { x: -34, z: 14, w: 48, d: 12, kind: 'road' },
    { x: 34, z: 10, w: 48, d: 12, kind: 'road' },
    { x: 0, z: -50, w: 16, d: 58, kind: 'road' },
    // Tier 1: Dustgate Outpost
    { x: 0, z: 72, w: 44, d: 36, kind: 'wall', baseId: 'outpost' },
    { x: 0, z: 69, w: 18, d: 12, kind: 'building', label: 'DUSTGATE', baseId: 'outpost' },
    // Tier 2A: Valkyrie Ridge Relay (West)
    { x: -76, z: -4, w: 64, d: 64, kind: 'ridge', baseId: 'relay' },
    { x: -76, z: -4, w: 52, d: 52, kind: 'wall', baseId: 'relay' },
    { x: -76, z: -4, w: 18, d: 16, kind: 'building', label: 'VALKYRIE RELAY', baseId: 'relay' },
    // Tier 2B: Ironworks Depot (East)
    { x: 76, z: -4, w: 60, d: 56, kind: 'wall', baseId: 'depot' },
    { x: 76, z: -4, w: 20, d: 16, kind: 'building', label: 'IRONWORKS DEPOT', baseId: 'depot' },
    { x: 46, z: -15, w: 2.5, d: 10, kind: 'breach', baseId: 'depot' },
    // Tier 3: Overlord Citadel (North Giant Fortress)
    { x: 0, z: -112, w: 84, d: 72, kind: 'wall', baseId: 'citadel' },
    { x: 0, z: -127, w: 36, d: 30, kind: 'building', label: 'OVERLORD CITADEL', baseId: 'citadel' },
    { x: 42, z: -103, w: 2.5, d: 10, kind: 'breach', baseId: 'citadel' },
  ],
  pois: [
    { x: 0, z: 148, label: 'AEGIS HOME FOB', kind: 'fob', radius: 24 },
    { x: 0, z: 72, label: 'DUSTGATE OUTPOST', kind: 'checkpoint', baseId: 'outpost', radius: 26 },
    { x: -76, z: -4, label: 'VALKYRIE RELAY', kind: 'ridge', baseId: 'relay', radius: 34 },
    { x: 76, z: -4, label: 'IRONWORKS DEPOT', kind: 'depot', baseId: 'depot', radius: 34 },
    { x: 0, z: -112, label: 'OVERLORD CITADEL', kind: 'stronghold', baseId: 'citadel', radius: 44 },
  ],
  links: [
    [0, 134, 0, 90],
    [0, 54, -50, 14],
    [0, 54, 48, 10],
    [-50, -22, -32, -88],
    [48, -22, 32, -88],
  ],
}

const FRONTIER_FAST_TRAVEL: readonly FastTravelPoint[] = [
  {
    id: 'fob_home',
    label: 'AEGIS HOME FOB',
    pos: FRONTIER_SPAWN_POS.clone(),
    yaw: 0,
    alwaysUnlocked: true,
  },
  ...FRONTIER_BASES.map((b) => ({
    id: `ft_${b.id}`,
    baseId: b.id,
    label: b.name,
    pos: b.fastTravelPos.clone(),
    yaw: b.fastTravelYaw,
  })),
]

const FRONTIER_AIRSTRIKE_ZONES: readonly BaseAirstrikeZone[] = FRONTIER_BASES.map((b) => ({
  id: b.id,
  center: b.center.clone(),
  radius: b.radius,
}))

/** Exact continuous terrain/deck elevation across the 280m × 360m Iron Mesa Frontier (slope <= 0.25m/m!). */
function frontierElevation(wx: number, wz: number): number {
  // 1. West Valkyrie Ridge Plateau (y = 3.2m: x in [-108, -44], z in [-36, 28])
  if (wx >= -108.0 && wx <= -44.0 && wz >= -36.0 && wz <= 28.0) return 3.2
  // SE Highway Ramp ascending west (x in [-44, -28], z in [6, 22])
  if (wx > -44.0 && wx <= -28.0 && wz >= 6.0 && wz <= 22.0) {
    return Math.max(0, Math.min(1, (-28.0 - wx) / 16.0)) * 3.2
  }
  // NE Flank Spur Ramp ascending west (x in [-44, -28], z in [-30, -14])
  if (wx > -44.0 && wx <= -28.0 && wz >= -30.0 && wz <= -14.0) {
    return Math.max(0, Math.min(1, (-28.0 - wx) / 16.0)) * 3.2
  }
  // 2. Overlord Citadel Upper Overlook Deck + Twin Exterior Ramps (y = 3.6m)
  if (wx >= -18.0 && wx <= 18.0 && wz >= -142.0 && wz <= -132.0) return 3.6
  if (((wx >= -22.0 && wx < -18.0) || (wx > 18.0 && wx <= 22.0)) && wz >= -137.5 && wz <= -132.0) {
    return 3.6
  }
  // Twin Exterior Ramps rising north toward z = -132 (z in [-132, -116], run = 16m, slope = 0.225!)
  if (((wx >= -22.0 && wx < -18.0) || (wx > 18.0 && wx <= 22.0)) && wz > -132.0 && wz <= -116.0) {
    return Math.max(0, Math.min(1, (-116.0 - wz) / 16.0)) * 3.6
  }
  return 0
}

type BaseRuntimeVisuals = {
  id: string
  center: Vec
  slabGroup: T.Group
  intactRoot: T.Group
  ruinsRoot: T.Group
  novaRuinsRoot: T.Group
  intactColliders: R.Collider[]
  ruinsColliders: R.Collider[]
  novaRuinsColliders: R.Collider[]
  floorCollider?: R.Collider
  onNovaCutout?: (active: boolean) => void
  novaHoleRadius: number
  novaHeatUniform: { value: number }
  novaHeat: number
  cratered: boolean
  craterStyle: BaseCraterStyle
  ownership: BaseOwnership
  alarmActive: boolean
  raidActive: boolean
  bannerMat: T.MeshBasicMaterial
  beaconMat: T.MeshBasicMaterial
  floodMat: T.MeshBasicMaterial
  flagBanner?: T.Mesh
  resupplyConsole: ReturnType<typeof buildFieldConsole>
  resupplyCollider: R.Collider
  smokePoints: Vec[]
}

/**
 * Sector 05 — Iron Mesa Frontier (280m × 360m Multi-Base Open-World Territory Sandbox).
 * Features your Aegis Home FOB and 4 independently capturable / craterable bases across 3 tiers:
 *   - Tier 1: Dustgate Outpost (Forward Staging)
 *   - Tier 2A: Valkyrie Relay (West Elevated AA + Comms Ridge -> Air Superiority & EW Perk)
 *   - Tier 2B: Ironworks Depot (East Fuel & Logistics Yard -> Army Cap 32 & Heavy Drop Perk)
 *   - Tier 3: Overlord Citadel (North Multi-Tier Giant Fortress -> Theater Domination)
 */
export function frontier(
  scene: T.Scene,
  world: R.World,
  onCraterGroundHoles?: (holes: readonly { cx: number; cz: number; radius: number }[]) => void,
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
  } = getFrontierMaterials()
  const rng = random(9505)
  const root = group(scene)
  const permanentColliders: R.Collider[] = []
  const allBaseIntactHandles = new Set<number>()
  const navObstacles: StaticBox[] = []
  const carvableBoxes: CarvableBoxSpec[] = []
  const ownedGeos: T.BufferGeometry[] = []
  const ownedMats: T.Material[] = []

  // ============================================================================
  // 0. EXACT EDGE-TO-EDGE FLOOR COLLIDER TILING WITH 3 REMOVABLE NOVA CUTOUTS
  // ============================================================================
  const addPermFloor = (cx: number, cz: number, hx: number, hz: number) => {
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
    return col
  }
  const addCutoutFloor = (cx: number, cz: number, hx: number, hz: number) => {
    const col = world.createCollider(R.ColliderDesc.cuboid(hx, 0.5, hz).setTranslation(cx, -0.5, cz))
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
      isBase: true,
    })
    return col
  }

  // Band 1: South of Outpost (z in [96, 240])
  addPermFloor(0, 168, 240, 72)
  // Band 2: Outpost Band (z in [48, 96])
  addPermFloor(-132, 72, 108, 24)
  const outpostFloorCol = addCutoutFloor(0, 72, 24, 24)
  addPermFloor(132, 72, 108, 24)
  // Band 3: South-Mid Valley (z in [28, 48])
  addPermFloor(0, 38, 240, 10)
  // Band 4: Mid Bases Band (z in [-36, 28]) — Depot cutout on East, Valkyrie is elevated on West plateau
  addPermFloor(-98, -4, 142, 32)
  const depotFloorCol = addCutoutFloor(76, -4, 32, 32)
  addPermFloor(174, -4, 66, 32)
  // Band 5: North-Mid Valley (z in [-72, -36])
  addPermFloor(0, -54, 240, 18)
  // Band 6: Overlord Citadel Band (z in [-152, -72])
  addPermFloor(-142, -112, 98, 40)
  const citadelFloorCol = addCutoutFloor(0, -112, 44, 40)
  addPermFloor(142, -112, 98, 40)
  // Band 7: North of Citadel (z in [-240, -152])
  addPermFloor(0, -196, 240, 44)

  const addCollider = (
    list: R.Collider[],
    desc: R.ColliderDesc,
    enabled = true,
    carveSpec?: Omit<CarvableBoxSpec, 'collider'>,
    trackBaseIntact = false,
  ) => {
    desc.setCollisionGroups(enabled ? DEFAULT_GROUPS : 0).setSolverGroups(enabled ? DEFAULT_GROUPS : 0)
    const c = world.createCollider(desc)
    if (!enabled) c.setEnabled(false)
    list.push(c)
    if (trackBaseIntact) allBaseIntactHandles.add(c.handle)
    if (carveSpec) {
      carvableBoxes.push({
        collider: c,
        ...carveSpec,
        isBase: carveSpec.isBase ?? trackBaseIntact,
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
    trackBaseIntact = false,
  ) => {
    const desc = R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z)
    if (yaw !== 0) desc.setRotation(new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw))
    return addCollider(
      list,
      desc,
      enabled,
      {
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
      },
      trackBaseIntact,
    )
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
    trackBaseIntact = false,
  ) => {
    const diag = Math.hypot(runLen, riseH)
    const theta = Math.atan2(riseH, runLen)
    const thick = 0.85
    const cy = riseH * 0.5 - thick * 0.5 * Math.cos(theta)
    const q = new T.Quaternion()
    let ox = cx
    let oz = cz
    if (axis === 'z+') {
      oz = cz + thick * 0.5 * Math.sin(theta)
      q.setFromAxisAngle(new V(1, 0, 0), -theta)
    } else if (axis === 'z-') {
      oz = cz - thick * 0.5 * Math.sin(theta)
      q.setFromAxisAngle(new V(1, 0, 0), theta)
    } else if (axis === 'x+') {
      ox = cx + thick * 0.5 * Math.sin(theta)
      q.setFromAxisAngle(new V(0, 0, 1), theta)
    } else {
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
      undefined,
      trackBaseIntact,
    )
    return meshBox
  }

  const staticWorld = group(root)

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
    if (addNav) navObstacles.push({ x, z, halfW: w / 2, halfD: d / 2, yaw, height: h, minY })
    return m
  }

  const freight = (
    parent: T.Group,
    list: R.Collider[],
    x: number,
    y: number,
    z: number,
    rotate90: boolean,
    mat: Paint,
    trackBaseIntact = true,
  ) => {
    const w = rotate90 ? 2.8 : 6.6
    const d = rotate90 ? 6.6 : 2.8
    box(parent, mat, x, y + 1.4, z, w, 2.8, d)
    box(parent, steel, x, y + 2.84, z, w + 0.08, 0.09, d + 0.08)
    solidIn(list, x, y + 1.4, z, w, 2.8, d, 0, true, undefined, trackBaseIntact)
    navObstacles.push({ x, z, halfW: w / 2, halfD: d / 2, yaw: 0, height: 2.8, minY: y })
  }

  // ============================================================================
  // 1. PERMANENT OPEN-WORLD VALLEY TERRAIN (Home FOB, Highways, West Ridge Mesa, Outcrops)
  // ============================================================================

  // 1A. South Aegis Home FOB Staging Camp (z in [134, 162], x in [-28, 28])
  box(staticWorld, asphalt, 0, -0.002, 148.0, 32.0, 0.044, 20.0).castShadow = false
  for (const s of [-1, 1]) {
    box(staticWorld, cyanArmor, s * 15.2, 0.024, 148.0, 0.24, 0.012, 19.6).castShadow = false
    cylinder(staticWorld, galv, s * 14.5, 3.4, 138.0, 0.11, 6.8, 8)
    box(staticWorld, cyanGlow, s * 14.5, 6.85, 138.0, 0.38, 0.32, 0.38).castShadow = false
  }
  permWall(cement, -17.5, 0.56, 134.5, 15.0, 1.12, 0.72, true)
  permWall(cement, 17.5, 0.56, 134.5, 15.0, 1.12, 0.72, true)
  decal(staticWorld, stripes, -17.5, 0.96, 134.88, 14.4, 0.2)
  decal(staticWorld, stripes, 17.5, 0.96, 134.88, 14.4, 0.2)
  label(staticWorld, 'AEGIS  HOME  FOB', '#74f4ff', -17.5, 0.58, 134.88, 6.2, 0.5)
  label(staticWorld, 'FRONTIER  THEATER', '#f4c842', 17.5, 0.58, 134.88, 6.6, 0.5)
  permWall(darkConcrete, -23.5, 1.5, 149.0, 6.0, 3.0, 9.0, true)
  box(staticWorld, steel, -23.5, 3.1, 149.0, 6.6, 0.2, 9.6)

  const returnConsole = buildFieldConsole(
    root,
    FRONTIER_RETURN_POS.x,
    FRONTIER_RETURN_POS.y,
    FRONTIER_RETURN_POS.z,
    -Math.PI * 0.72,
    'SECTOR DISPATCH',
    'SWITCH SECTOR / SANDBOX',
    '#66e2ff',
    0x4ee6ff,
  )
  solidIn(
    permanentColliders,
    FRONTIER_RETURN_POS.x,
    FRONTIER_RETURN_POS.y + 0.75,
    FRONTIER_RETURN_POS.z,
    0.92,
    1.5,
    0.72,
    -Math.PI * 0.72,
    true,
    { indestructible: true },
  )
  navObstacles.push({
    x: FRONTIER_RETURN_POS.x,
    z: FRONTIER_RETURN_POS.z,
    halfW: 0.55,
    halfD: 0.45,
    yaw: -Math.PI * 0.72,
    height: 1.5,
  })

  const resupplyConsole = buildFieldConsole(
    root,
    FRONTIER_RESUPPLY_POS.x,
    FRONTIER_RESUPPLY_POS.y,
    FRONTIER_RESUPPLY_POS.z,
    Math.PI * 0.72,
    'AEGIS ARMORY',
    'RESUPPLY AMMO & ARMOR',
    '#3cf296',
    0x3cf296,
  )
  solidIn(
    permanentColliders,
    FRONTIER_RESUPPLY_POS.x,
    FRONTIER_RESUPPLY_POS.y + 0.75,
    FRONTIER_RESUPPLY_POS.z,
    0.92,
    1.5,
    0.72,
    Math.PI * 0.72,
    true,
    { indestructible: true },
  )
  navObstacles.push({
    x: FRONTIER_RESUPPLY_POS.x,
    z: FRONTIER_RESUPPLY_POS.z,
    halfW: 0.55,
    halfD: 0.45,
    yaw: Math.PI * 0.72,
    height: 1.5,
  })

  // 1B. Canyon Highway & Branching Supply Roads
  box(staticWorld, asphalt, 0, -0.002, 112.0, 14.0, 0.044, 52.0).castShadow = false
  box(staticWorld, asphalt, 0, -0.002, 30.0, 14.0, 0.044, 48.0).castShadow = false
  box(staticWorld, asphalt, 0, -0.002, -46.0, 16.0, 0.044, 60.0).castShadow = false
  box(staticWorld, asphalt, -18.0, -0.002, 14.0, 32.0, 0.044, 12.0).castShadow = false
  box(staticWorld, asphalt, 24.0, -0.002, 10.0, 44.0, 0.044, 12.0).castShadow = false
  box(staticWorld, asphalt, -22.0, -0.002, -22.0, 26.0, 0.044, 12.0).castShadow = false
  box(staticWorld, asphalt, 34.0, -0.002, -46.0, 12.0, 0.044, 44.0).castShadow = false
  for (const s of [-1, 1]) {
    box(staticWorld, yellow, s * 6.4, 0.024, 112.0, 0.14, 0.008, 50.0).castShadow = false
    box(staticWorld, yellow, s * 7.4, 0.024, -46.0, 0.14, 0.008, 56.0).castShadow = false
  }

  // 1C. West Valkyrie Ridge Sandstone Plateau (y = 3.2m: x in [-108, -44], z in [-36, 28]) + Twin Ramps
  const valkyriePlateau = buildRaisedPlateau({
    parent: root,
    world,
    material: sandstone,
    cx: -76.0,
    cz: -4.0,
    w: 64.0,
    d: 64.0,
    h: 3.2,
    centerCutout: { halfX: 26.0, halfZ: 26.0, holeRadius: 21.0 },
    permanentColliders,
    carvableBoxes,
    ownedGeos,
  })
  const noCarveTerrain = group(root)
  addRamp(noCarveTerrain, permanentColliders, sandstone, -36.0, 14.0, 16.0, 16.0, 3.2, 'x-')
  addRamp(noCarveTerrain, permanentColliders, sandstone, -36.0, -22.0, 16.0, 16.0, 3.2, 'x-')
  bake(noCarveTerrain)
  noCarveTerrain.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.noCarve = true
  })
  freezeStatic(noCarveTerrain)

  // Natural canyon rock outcrops framing roads & flank lanes across the 280m × 360m valley
  const outcrops: readonly [number, number, number, number, number][] = [
    [-34, 112, 6.2, 3.0, 5.4],
    [34, 108, 5.8, 2.8, 5.0],
    [-46, 56, 6.5, 3.2, 5.8],
    [46, 54, 6.2, 3.0, 5.2],
    [-16, -24, 5.4, 2.6, 4.6],
    [18, -22, 5.2, 2.6, 4.8],
    [-38, -56, 6.0, 2.8, 5.0],
    [54, -56, 5.6, 2.7, 5.2],
    [-68, -74, 8.0, 4.0, 7.2],
    [72, -76, 8.2, 4.2, 7.0],
  ]
  for (const [rx, rz, rw, rh, rd] of outcrops) {
    permWall(sandstone, rx, rh * 0.5, rz, rw, rh, rd, true, (rng() - 0.5) * 0.45)
  }

  // Scattered desert pebbles across open valley terrain
  for (let i = 0; i < 160; i++) {
    const x = (rng() - 0.5) * 250
    const z = -155 + rng() * 300
    if (x < -40 && x > -112 && z > -40 && z < 32) continue
    if (Math.abs(x) < 44 && z < -72 && z > -150) continue
    if (x > 44 && x < 110 && z > -34 && z < 26) continue
    if (Math.abs(x) < 24 && z > 52 && z < 92) continue
    const r = 0.25 + rng() * 0.5
    const pebble = cylinder(staticWorld, fabric(0xb68156, 0.94), x, 0.005, z, r, 0.01, 7)
    pebble.scale.z = 0.24
    pebble.castShadow = false
  }
  bake(staticWorld)
  freezeStatic(staticWorld)

  // ============================================================================
  // 2. HELPER FOR BUILDING EACH INDEPENDENTLY CAPTURABLE / CRATERABLE BASE
  // ============================================================================
  const baseVisuals = new Map<string, BaseRuntimeVisuals>()

  const createBaseShell = (
    spec: TerritoryBaseSpec,
    opts: {
      floorCollider?: R.Collider
      novaRadius: number
      novaDepth: number
      cutoutHalfX: number
      cutoutHalfZ: number
      collarY?: number
      onNovaCutout?: (active: boolean) => void
    },
  ): BaseRuntimeVisuals => {
    const slabGroup = group(root)
    const intactRoot = group(root)
    const ruinsRoot = group(root)
    ruinsRoot.visible = false
    const novaRuinsRoot = group(root)
    novaRuinsRoot.visible = false

    const bannerMat = lit(0xe63b28, 1.8)
    const beaconMat = lit(0xff3824, 2.5)
    const floodMat = lit(0xffe2b0, 1.9)
    bannerMat.userData.carveInPlace = true
    beaconMat.userData.carveInPlace = true
    floodMat.userData.carveInPlace = true
    ownedMats.push(bannerMat, beaconMat, floodMat)

    // Unlocked-on-Capture Forward Aegis Armory Resupply Console (hidden while hostile/destroyed!)
    const resupplyConsole = buildFieldConsole(
      root,
      spec.resupplyPos.x,
      spec.resupplyPos.y,
      spec.resupplyPos.z,
      spec.fastTravelYaw,
      `${spec.shortName} ARMORY`,
      'FORWARD RESUPPLY',
      '#3cf296',
      0x3cf296,
    )
    resupplyConsole.root.visible = false
    const resupplyCollider = solidIn(
      permanentColliders,
      spec.resupplyPos.x,
      spec.resupplyPos.y + 0.75,
      spec.resupplyPos.z,
      0.92,
      1.5,
      0.72,
      spec.fastTravelYaw,
      false,
      { indestructible: true },
    )

    // Nova Obsidian Mega-Crater Bowl for this base
    const baseY = spec.center.y
    const { mat: novaBowlMat, heatUniform: novaHeatUniform } = createNovaMegaCraterMaterial(
      spec.center.x,
      spec.center.z,
      opts.novaRadius,
      opts.novaDepth,
      baseY,
    )
    ownedMats.push(novaBowlMat)
    const novaGeo = new T.PlaneGeometry(opts.novaRadius * 2.2, opts.novaRadius * 2.2, 32, 32)
    novaGeo.rotateX(-Math.PI / 2)
    const nPos = novaGeo.attributes.position
    for (let i = 0; i < nPos.count; i++) {
      const vx = nPos.getX(i)
      const vz = nPos.getZ(i)
      const dist = Math.hypot(vx, vz)
      if (dist < opts.novaRadius) {
        const t = dist / opts.novaRadius
        nPos.setY(i, baseY - opts.novaDepth * (1 - t * t))
      } else {
        const rim = Math.exp(-((dist - opts.novaRadius) * (dist - opts.novaRadius)) / 9.0)
        nPos.setY(i, baseY + rim * 0.42 - 0.02)
      }
    }
    novaGeo.computeVertexNormals()
    ownedGeos.push(novaGeo)
    const novaMesh = new T.Mesh(novaGeo, novaBowlMat)
    novaMesh.position.set(spec.center.x, 0, spec.center.z)
    novaMesh.receiveShadow = true
    novaMesh.userData.noCarve = true
    novaRuinsRoot.add(novaMesh)

    const novaRuinsColliders: R.Collider[] = []
    const nVerts = new Float32Array(nPos.count * 3)
    for (let i = 0; i < nPos.count; i++) {
      nVerts[i * 3] = nPos.getX(i) + spec.center.x
      nVerts[i * 3 + 1] = nPos.getY(i)
      nVerts[i * 3 + 2] = nPos.getZ(i) + spec.center.z
    }
    const nIdx = new Uint32Array(novaGeo.index!.array)
    addCollider(novaRuinsColliders, R.ColliderDesc.trimesh(nVerts, nIdx), false)

    // Seal collar cuboids between novaGeo (±novaRadius*1.1) and the removable ground floor cutout
    if (opts.floorCollider) {
      const halfNova = opts.novaRadius * 1.1
      const gapX = Math.max(1.0, opts.cutoutHalfX - halfNova + 0.4)
      const gapZ = Math.max(1.0, opts.cutoutHalfZ - halfNova + 0.4)
      const cy = (opts.collarY ?? 0) - 0.5
      // South & North collars
      addCollider(
        novaRuinsColliders,
        R.ColliderDesc.cuboid(opts.cutoutHalfX + 0.2, 0.5, gapZ * 0.5).setTranslation(
          spec.center.x,
          cy,
          spec.center.z + opts.cutoutHalfZ - gapZ * 0.5 + 0.1,
        ),
        false,
      )
      addCollider(
        novaRuinsColliders,
        R.ColliderDesc.cuboid(opts.cutoutHalfX + 0.2, 0.5, gapZ * 0.5).setTranslation(
          spec.center.x,
          cy,
          spec.center.z - opts.cutoutHalfZ + gapZ * 0.5 - 0.1,
        ),
        false,
      )
      // West & East collars
      addCollider(
        novaRuinsColliders,
        R.ColliderDesc.cuboid(gapX * 0.5, 0.5, halfNova + 0.4).setTranslation(
          spec.center.x - opts.cutoutHalfX + gapX * 0.5 - 0.1,
          cy,
          spec.center.z,
        ),
        false,
      )
      addCollider(
        novaRuinsColliders,
        R.ColliderDesc.cuboid(gapX * 0.5, 0.5, halfNova + 0.4).setTranslation(
          spec.center.x + opts.cutoutHalfX - gapX * 0.5 + 0.1,
          cy,
          spec.center.z,
        ),
        false,
      )
    }

    const smokePoints: Vec[] = [
      new V(spec.center.x, baseY + 0.4, spec.center.z),
      new V(spec.center.x - spec.radius * 0.35, baseY + 0.6, spec.center.z - spec.radius * 0.22),
      new V(spec.center.x + spec.radius * 0.35, baseY + 0.6, spec.center.z + spec.radius * 0.22),
    ]

    const bv: BaseRuntimeVisuals = {
      id: spec.id,
      center: spec.center.clone(),
      slabGroup,
      intactRoot,
      ruinsRoot,
      novaRuinsRoot,
      intactColliders: [],
      ruinsColliders: [],
      novaRuinsColliders,
      floorCollider: opts.floorCollider,
      onNovaCutout: opts.onNovaCutout,
      novaHoleRadius: opts.floorCollider && baseY < 0.25 ? opts.novaRadius : 0,
      novaHeatUniform,
      novaHeat: 0,
      cratered: false,
      craterStyle: 'none',
      ownership: 'hostile',
      alarmActive: false,
      raidActive: false,
      bannerMat,
      beaconMat,
      floodMat,
      resupplyConsole,
      resupplyCollider,
      smokePoints,
    }
    baseVisuals.set(spec.id, bv)
    return bv
  }

  const addBaseWall = (
    bv: BaseRuntimeVisuals,
    intactStatic: T.Group,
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
    solidIn(bv.intactColliders, x, y, z, w, h, d, yaw, true, undefined, true)
    if (addNav) navObstacles.push({ x, z, halfW: w / 2, halfD: d / 2, yaw, height: h, minY })
    return m
  }

  const buildStandardRubble = (
    bv: BaseRuntimeVisuals,
    stubs: readonly [number, number, number, number, number, number, number][],
    rubbleCount = 16,
  ) => {
    const ruinStatic = group(bv.ruinsRoot)
    const baseY = bv.center.y
    for (const [sx, sy, sz, sw, sh, sd, syaw] of stubs) {
      const m = box(ruinStatic, rubbleDark, sx, sy, sz, sw, sh, sd)
      m.rotation.y = syaw
      const desc = R.ColliderDesc.cuboid(sw / 2, sh / 2, sd / 2).setTranslation(sx, sy, sz)
      if (syaw !== 0) desc.setRotation(new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), syaw))
      addCollider(bv.ruinsColliders, desc, false)
      for (let r = -1; r <= 1; r += 2) {
        const rb = box(ruinStatic, rebarMat, sx + r * 1.1, sy + sh * 0.5 + 0.4, sz, 0.08, 0.95, 0.08)
        rb.rotation.set(0.25 * r, 0.35 * r, 0.32 * r)
      }
    }
    const bowlGeo = new T.RingGeometry(Math.max(6, bv.novaHoleRadius * 0.45), Math.max(14, bv.novaHoleRadius * 0.95), 32)
    ownedGeos.push(bowlGeo)
    const bowl = new T.Mesh(bowlGeo, charredMat)
    bowl.rotation.x = -Math.PI / 2
    bowl.position.set(bv.center.x, baseY + 0.025, bv.center.z)
    bowl.castShadow = false
    bowl.receiveShadow = true
    bowl.userData.carveFloorOnly = true
    bv.ruinsRoot.add(bowl)
    freezeStatic(bowl)
    for (let i = 0; i < rubbleCount; i++) {
      const a = (i / rubbleCount) * Math.PI * 2 + rng() * 0.25
      const rad = 6 + rng() * 13
      const bx = bv.center.x + Math.cos(a) * rad
      const bz = bv.center.z + Math.sin(a) * rad
      const bw = 1.2 + rng() * 1.8
      const bh = 0.5 + rng() * 1.0
      const bd = 1.0 + rng() * 1.6
      const b = box(ruinStatic, i % 3 === 0 ? charredMat : rubbleDark, bx, baseY + bh * 0.42, bz, bw, bh, bd)
      b.rotation.set((rng() - 0.5) * 0.3, rng() * 3.14, (rng() - 0.5) * 0.3)
    }
    bake(ruinStatic)
    freezeStatic(ruinStatic)
    ruinStatic.traverse((o) => {
      o.userData.noCarve = true
    })
  }

  // ============================================================================
  // 3. BASE 1 — DUSTGATE OUTPOST (Tier 1 Forward Outpost, Center (0, 0, 72))
  // ============================================================================
  {
    const spec = FRONTIER_BASES[0]
    const bv = createBaseShell(spec, {
      floorCollider: outpostFloorCol,
      novaRadius: 18.0,
      novaDepth: 3.4,
      cutoutHalfX: 24,
      cutoutHalfZ: 24,
    })
    box(bv.slabGroup, floorSlab, 0, -0.002, 72.0, 44.0, 0.048, 36.0).castShadow = false
    bake(bv.slabGroup)
    freezeStatic(bv.slabGroup)

    const st = group(bv.intactRoot)
    // South & North Highway Roadblock Walls (wide 12m center road openings at x in [-6, 6])
    addBaseWall(bv, st, concrete, -14.0, 1.75, 90.0, 16.0, 3.5, 0.8)
    addBaseWall(bv, st, concrete, 14.0, 1.75, 90.0, 16.0, 3.5, 0.8)
    addBaseWall(bv, st, darkConcrete, 0, 4.6, 90.0, 14.2, 1.2, 1.1, false)
    label(st, 'DUSTGATE  OUTPOST', '#ffd27a', 0, 4.65, 90.58, 9.6, 0.78)
    decal(st, stripes, 0, 4.02, 90.58, 12.6, 0.24)
    addBaseWall(bv, st, concrete, -14.0, 1.75, 54.0, 16.0, 3.5, 0.8)
    addBaseWall(bv, st, concrete, 14.0, 1.75, 54.0, 16.0, 3.5, 0.8)
    // West & East perimeter walls (open 8m side lanes at z in [68, 76])
    addBaseWall(bv, st, concrete, -22.0, 1.75, 83.0, 0.8, 3.5, 14.0)
    addBaseWall(bv, st, concrete, -22.0, 1.75, 61.0, 0.8, 3.5, 14.0)
    addBaseWall(bv, st, concrete, 22.0, 1.75, 83.0, 0.8, 3.5, 14.0)
    addBaseWall(bv, st, concrete, 22.0, 1.75, 61.0, 0.8, 3.5, 14.0)
    // Outpost Command Shelter framing the Command Core (open front at z = 73)
    addBaseWall(bv, st, darkConcrete, 0, 1.85, 64.5, 14.0, 3.7, 0.65)
    addBaseWall(bv, st, darkConcrete, -7.0, 1.85, 68.5, 0.65, 3.7, 8.0)
    addBaseWall(bv, st, darkConcrete, 7.0, 1.85, 68.5, 0.65, 3.7, 8.0)
    addBaseWall(bv, st, steel, 0, 3.85, 68.5, 14.8, 0.3, 8.6, false)
    // Freight containers & corner Watchtower
    freight(st, bv.intactColliders, -14.5, 0, 78.0, true, rust)
    freight(st, bv.intactColliders, 14.5, 0, 78.0, true, grey)
    addBaseWall(bv, st, darkConcrete, 19.5, 3.2, 87.0, 3.2, 6.4, 3.2, false)
    box(st, steel, 19.5, 6.55, 87.0, 3.8, 0.24, 3.8)
    box(st, darkWall, 19.5, 7.65, 87.0, 3.2, 2.0, 3.2)
    box(st, steel, 19.5, 8.78, 87.0, 3.9, 0.22, 3.9)
    // Faction Flagpole & Watchtower Beacon
    box(st, darkConcrete, 12.0, 0.45, 64.0, 2.0, 0.9, 2.0)
    cylinder(st, galv, 12.0, 5.4, 64.0, 0.12, 9.6, 10)
    const opFlag = box(bv.intactRoot, bv.bannerMat, 13.4, 9.1, 64.0, 2.6, 1.3, 0.08)
    opFlag.castShadow = false
    const opBeacon = box(bv.intactRoot, bv.beaconMat, 12.0, 10.5, 64.0, 0.42, 0.42, 0.42)
    opBeacon.castShadow = false
    const twBeacon = box(bv.intactRoot, bv.beaconMat, 19.5, 9.4, 87.0, 0.38, 0.34, 0.38)
    twBeacon.castShadow = false
    bv.flagBanner = opFlag
    bake(st)
    freezeStatic(st)

    buildStandardRubble(bv, [
      [-14.0, 0.95, 90.0, 10.0, 1.9, 0.85, 0.04],
      [14.0, 0.9, 90.0, 10.0, 1.8, 0.85, -0.05],
      [0, 1.1, 64.5, 11.0, 2.2, 0.75, 0],
      [-22.0, 1.0, 72.0, 0.85, 2.0, 12.0, 0],
    ])
  }

  // ============================================================================
  // 4. BASE 2 — VALKYRIE RELAY (Tier 2A West Ridge, Center (-76, 3.2, -4))
  // ============================================================================
  {
    const spec = FRONTIER_BASES[1]
    const bv = createBaseShell(spec, {
      floorCollider: valkyriePlateau.centerFloorCollider,
      novaRadius: 21.0,
      novaDepth: 2.75,
      cutoutHalfX: 26,
      cutoutHalfZ: 26,
      collarY: 3.2,
      onNovaCutout: valkyriePlateau.setNovaCutout,
    })
    const y0 = 3.2
    box(bv.slabGroup, asphalt, -76.0, y0 - 0.002, -4.0, 52.0, 0.044, 52.0).castShadow = false
    bake(bv.slabGroup)
    bv.slabGroup.traverse((o) => {
      if (o instanceof T.Mesh) o.userData.carveFloorOnly = true
    })
    freezeStatic(bv.slabGroup)

    const st = group(bv.intactRoot)
    // Perimeter walls on the 3.2m plateau (x in [-102, -50], z in [-30, 22])
    // East front wall (x = -50) with wide SE Gate (z in [6, 22]) and NE Gate (z in [-28, -14])
    addBaseWall(bv, st, concrete, -50.0, y0 + 1.8, -4.0, 0.85, 3.6, 20.0, true, 0, y0)
    addBaseWall(bv, st, steel, -50.0, y0 + 2.2, 6.0, 0.9, 4.4, 0.9, true, 0, y0)
    addBaseWall(bv, st, steel, -50.0, y0 + 2.2, 21.6, 0.9, 4.4, 0.9, true, 0, y0)
    addBaseWall(bv, st, darkConcrete, -50.0, y0 + 4.4, 13.8, 1.1, 1.2, 16.8, false, 0, y0)
    const rLbl = label(st, 'VALKYRIE  RELAY', '#7ef4ff', -49.4, y0 + 4.45, 13.8, 9.2, 0.78)
    rLbl.rotation.y = Math.PI * 0.5
    // North, South & West perimeter walls
    addBaseWall(bv, st, concrete, -76.0, y0 + 1.8, 22.0, 52.0, 3.6, 0.85, true, 0, y0)
    addBaseWall(bv, st, concrete, -76.0, y0 + 1.8, -30.0, 52.0, 3.6, 0.85, true, 0, y0)
    addBaseWall(bv, st, concrete, -102.0, y0 + 2.1, -4.0, 0.85, 4.2, 52.0, true, 0, y0)
    // Low tactical cover parapets & freight cover on plateau
    addBaseWall(bv, st, cement, -66.0, y0 + 0.56, 2.0, 4.4, 1.12, 0.75, true, 0.15, y0)
    addBaseWall(bv, st, cement, -66.0, y0 + 0.56, -12.0, 4.4, 1.12, 0.75, true, -0.15, y0)
    freight(st, bv.intactColliders, -84.0, y0, 4.0, true, olive)
    // Central Relay Operations Shelter framing Core at (-76, 3.2, -4) (open facing East +X!)
    addBaseWall(bv, st, darkConcrete, -82.0, y0 + 1.9, -4.0, 0.65, 3.8, 13.0, true, 0, y0)
    addBaseWall(bv, st, darkConcrete, -76.5, y0 + 1.9, -10.5, 11.0, 3.8, 0.65, true, 0, y0)
    addBaseWall(bv, st, darkConcrete, -76.5, y0 + 1.9, 2.5, 11.0, 3.8, 0.65, true, 0, y0)
    addBaseWall(bv, st, steel, -76.5, y0 + 3.95, -4.0, 11.6, 0.3, 13.6, false, 0, y0)
    // Tall Faction Mast & Beacon on Valkyrie Ridge (visible across the entire basin!)
    box(st, darkConcrete, -76.0, y0 + 0.5, -14.0, 2.4, 1.0, 2.4)
    cylinder(st, galv, -76.0, y0 + 6.4, -14.0, 0.13, 11.4, 10)
    const rFlag = box(bv.intactRoot, bv.bannerMat, -74.5, y0 + 10.6, -14.0, 2.9, 1.45, 0.08)
    rFlag.castShadow = false
    const rBeacon = box(bv.intactRoot, bv.beaconMat, -76.0, y0 + 12.3, -14.0, 0.48, 0.48, 0.48)
    rBeacon.castShadow = false
    const rBanner = box(bv.intactRoot, bv.bannerMat, -70.6, y0 + 3.6, -4.0, 0.1, 0.44, 11.0)
    rBanner.castShadow = false
    bv.flagBanner = rFlag
    bake(st)
    freezeStatic(st)

    buildStandardRubble(bv, [
      [-50.0, y0 + 1.0, -4.0, 0.9, 2.0, 14.0, 0],
      [-76.0, y0 + 1.1, 22.0, 26.0, 2.2, 0.9, 0],
      [-76.0, y0 + 1.1, -30.0, 26.0, 2.2, 0.9, 0],
      [-82.0, y0 + 1.1, -4.0, 0.8, 2.2, 10.0, 0],
    ])
  }

  // ============================================================================
  // 5. BASE 3 — IRONWORKS DEPOT (Tier 2B East Foundry, Center (76, 0, -4))
  // ============================================================================
  {
    const spec = FRONTIER_BASES[2]
    const bv = createBaseShell(spec, {
      floorCollider: depotFloorCol,
      novaRadius: 22.0,
      novaDepth: 3.6,
      cutoutHalfX: 32,
      cutoutHalfZ: 32,
    })
    box(bv.slabGroup, floorSlab, 76.0, -0.002, -4.0, 60.0, 0.048, 56.0).castShadow = false
    bake(bv.slabGroup)
    freezeStatic(bv.slabGroup)

    const st = group(bv.intactRoot)
    // West Perimeter Wall (x = 46) with Main Gate (z in [4, 16]) + Marked Weak Breach Wall (z in [-20, -10])!
    addBaseWall(bv, st, concrete, 46.0, 1.9, 20.0, 0.85, 3.8, 8.0)
    addBaseWall(bv, st, concrete, 46.0, 1.9, -3.0, 0.85, 3.8, 14.0)
    addBaseWall(bv, st, concrete, 46.0, 1.9, -26.0, 0.85, 3.8, 12.0)
    // Weak Blast-Breach Panel on SW flank!
    addBaseWall(bv, st, cement, 46.0, 1.75, -15.0, 0.52, 3.5, 10.0)
    decal(st, stripes, 45.68, 0.65, -15.0, 9.2, 0.26).rotation.y = -Math.PI / 2
    const dBreachLbl = label(st, 'BREACH  WALL', '#ffae54', 45.65, 2.1, -15.0, 5.4, 0.58)
    dBreachLbl.rotation.y = -Math.PI / 2
    // Main Gate Gantry
    addBaseWall(bv, st, darkConcrete, 46.0, 4.6, 10.0, 1.2, 1.3, 13.4, false)
    const dLbl = label(st, 'IRONWORKS  DEPOT', '#ffbe64', 45.35, 4.65, 10.0, 9.8, 0.78)
    dLbl.rotation.y = -Math.PI * 0.5
    // North (with 12m logistics gate x in [70, 82]), South & East Perimeter Walls
    addBaseWall(bv, st, concrete, 58.0, 1.9, -32.0, 24.0, 3.8, 0.85)
    addBaseWall(bv, st, concrete, 94.0, 1.9, -32.0, 24.0, 3.8, 0.85)
    addBaseWall(bv, st, concrete, 76.0, 1.9, 24.0, 60.0, 3.8, 0.85)
    addBaseWall(bv, st, concrete, 106.0, 2.1, -4.0, 0.85, 4.2, 56.0)
    // Industrial Fuel Tank Silos & Freight Yard
    for (const [fx, fz] of [
      [97.0, 6.0],
      [97.0, 13.5],
      [97.0, 20.0],
    ]) {
      cylinder(st, galv, fx, 2.6, fz, 2.2, 5.2, 14)
      cylinder(st, crimson, fx, 3.8, fz, 2.24, 0.58, 14)
      solidIn(bv.intactColliders, fx, 2.6, fz, 4.4, 5.2, 4.4, 0, true, undefined, true)
      navObstacles.push({ x: fx, z: fz, halfW: 2.3, halfD: 2.3, yaw: 0, height: 5.2 })
    }
    freight(st, bv.intactColliders, 64.0, 0, -12.0, true, grey)
    freight(st, bv.intactColliders, 86.0, 0, 2.0, false, rust)
    addBaseWall(bv, st, cement, 66.0, 0.56, 4.0, 4.4, 1.12, 0.75, true, -0.1)
    // Depot Command Bay framing Core at (76, 0, -4) (open facing West -X!)
    addBaseWall(bv, st, darkConcrete, 82.0, 1.9, -4.0, 0.65, 3.8, 13.0)
    addBaseWall(bv, st, darkConcrete, 76.5, 1.9, -10.5, 11.0, 3.8, 0.65)
    addBaseWall(bv, st, darkConcrete, 76.5, 1.9, 2.5, 11.0, 3.8, 0.65)
    addBaseWall(bv, st, steel, 76.5, 3.95, -4.0, 11.6, 0.3, 13.6, false)
    // Depot Faction Flagpole & Beacon
    box(st, darkConcrete, 76.0, 0.5, 16.0, 2.4, 1.0, 2.4)
    cylinder(st, galv, 76.0, 6.4, 16.0, 0.13, 11.4, 10)
    const dFlag = box(bv.intactRoot, bv.bannerMat, 77.5, 10.6, 16.0, 2.9, 1.45, 0.08)
    dFlag.castShadow = false
    const dBeacon = box(bv.intactRoot, bv.beaconMat, 76.0, 12.3, 16.0, 0.48, 0.48, 0.48)
    dBeacon.castShadow = false
    const dBanner = box(bv.intactRoot, bv.bannerMat, 70.6, 3.6, -4.0, 0.1, 0.44, 11.0)
    dBanner.castShadow = false
    bv.flagBanner = dFlag
    bake(st)
    freezeStatic(st)

    buildStandardRubble(bv, [
      [46.0, 1.05, -4.0, 0.9, 2.1, 16.0, 0],
      [76.0, 1.1, 24.0, 30.0, 2.2, 0.9, 0],
      [76.0, 1.1, -32.0, 28.0, 2.2, 0.9, 0],
      [82.0, 1.1, -4.0, 0.8, 2.2, 10.0, 0],
    ])
  }

  // ============================================================================
  // 6. BASE 4 — OVERLORD CITADEL (Tier 3 North Giant Fortress, Center (0, 0, -112))
  // ============================================================================
  const glassPanes: GlassPaneSpec[] = []
  {
    const spec = FRONTIER_BASES[3]
    const bv = createBaseShell(spec, {
      floorCollider: citadelFloorCol,
      novaRadius: 28.0,
      novaDepth: 4.4,
      cutoutHalfX: 44,
      cutoutHalfZ: 40,
    })
    box(bv.slabGroup, floorSlab, 0, -0.002, -112.0, 84.0, 0.048, 72.0).castShadow = false
    box(bv.slabGroup, darkConcrete, 0, 0.004, -127.0, 36.0, 0.052, 30.0).castShadow = false
    bake(bv.slabGroup)
    freezeStatic(bv.slabGroup)

    const st = group(bv.intactRoot)
    // South Outer Fortress Wall (z = -76, wide 14m Main Gate x in [-7, 7])
    addBaseWall(bv, st, concrete, -24.5, 2.1, -76.0, 35.0, 4.2, 0.95)
    addBaseWall(bv, st, concrete, 24.5, 2.1, -76.0, 35.0, 4.2, 0.95)
    // Main Gatehouse Gantry
    addBaseWall(bv, st, darkConcrete, 0, 5.6, -76.0, 17.6, 2.0, 1.5, false)
    for (const s of [-1, 1]) {
      addBaseWall(bv, st, steel, s * 7.6, 3.1, -76.0, 1.2, 6.2, 1.5)
      box(st, crimson, s * 7.6, 1.5, -75.2, 0.92, 2.8, 0.06)
      // Elevated Gatehouse Sentry Bunkers (y = 2.2m mount tops at x = +-26, z = -75)
      addBaseWall(bv, st, darkConcrete, s * 26.0, 1.1, -75.0, 4.4, 2.2, 4.2)
      box(st, steel, s * 26.0, 2.22, -75.0, 4.6, 0.08, 4.4)
      // Twin Towering Perimeter Corner Watchtowers (x = +-40, z = -78)
      const tx = s * 40.0
      const tz = -78.0
      addBaseWall(bv, st, darkConcrete, tx, 4.0, tz, 4.0, 8.0, 4.0, false)
      box(st, steel, tx, 8.15, tz, 4.6, 0.28, 4.6)
      box(st, darkWall, tx, 9.45, tz, 4.0, 2.4, 4.0)
      box(st, vaultGlass, tx, 9.55, tz + 2.02, 3.0, 1.1, 0.06)
      box(st, steel, tx, 10.75, tz, 4.7, 0.26, 4.7)
      cylinder(st, galv, tx, 12.2, tz, 0.09, 2.8, 8)
      const twBeacon = box(bv.intactRoot, bv.beaconMat, tx, 13.7, tz, 0.48, 0.42, 0.48)
      twBeacon.castShadow = false
      const twBanner = box(bv.intactRoot, bv.bannerMat, tx, 8.4, tz + 2.04, 3.8, 0.48, 0.08)
      twBanner.castShadow = false
      const twFlood = box(bv.intactRoot, bv.floodMat, tx, 10.3, tz + 2.12, 2.4, 0.26, 0.14)
      twFlood.castShadow = false
    }
    label(st, 'OVERLORD  CITADEL', '#ffe6b8', 0, 5.68, -75.2, 13.2, 1.05)
    decal(st, stripes, 0, 4.68, -75.2, 15.6, 0.3)

    // West Perimeter Wall (x = -42, 10m Service Gate at z in [-106, -96])
    addBaseWall(bv, st, concrete, -42.0, 2.1, -86.0, 0.95, 4.2, 20.0)
    addBaseWall(bv, st, concrete, -42.0, 2.1, -127.0, 0.95, 4.2, 42.0)
    addBaseWall(bv, st, darkConcrete, -42.0, 4.8, -101.0, 1.1, 1.2, 11.0, false)
    // East Perimeter Wall (x = 42, Marked Weak Blast-Breach Wall at z in [-108, -98]!)
    addBaseWall(bv, st, concrete, 42.0, 2.1, -87.0, 0.95, 4.2, 22.0)
    addBaseWall(bv, st, concrete, 42.0, 2.1, -128.0, 0.95, 4.2, 40.0)
    addBaseWall(bv, st, cement, 42.0, 1.85, -103.0, 0.54, 3.7, 10.0)
    decal(st, stripes, 42.32, 0.65, -103.0, 9.2, 0.26).rotation.y = Math.PI / 2
    const cBreachLbl = label(st, 'BREACH  WALL', '#ffae54', 42.35, 2.15, -103.0, 5.4, 0.58)
    cBreachLbl.rotation.y = Math.PI / 2
    // North Rear Fortress Wall (z = -148)
    addBaseWall(bv, st, concrete, 0, 2.8, -148.0, 84.8, 5.6, 0.95)

    // Outer Courtyard Containers & Giant Faction Flagpole Tower (0, 0, -94)
    freight(st, bv.intactColliders, -24.0, 0, -92.0, true, grey)
    freight(st, bv.intactColliders, 24.0, 0, -92.0, true, rust)
    freight(st, bv.intactColliders, -16.0, 0, -102.0, false, olive)
    freight(st, bv.intactColliders, 16.0, 0, -102.0, false, grey)
    box(st, darkConcrete, 0, 0.55, -94.0, 2.8, 1.1, 2.8)
    cylinder(st, galv, 0, 7.6, -94.0, 0.16, 13.8, 10)
    solidIn(bv.intactColliders, 0, 1.25, -94.0, 2.8, 2.5, 2.8, 0, true, undefined, true)
    navObstacles.push({ x: 0, z: -94.0, halfW: 1.5, halfD: 1.5, yaw: 0, height: 2.5 })
    const cFlag = box(bv.intactRoot, bv.bannerMat, 1.9, 12.8, -94.0, 3.6, 1.8, 0.09)
    cFlag.castShadow = false
    const cBeacon = box(bv.intactRoot, bv.beaconMat, 0, 14.8, -94.0, 0.56, 0.56, 0.56)
    cBeacon.castShadow = false
    bv.flagBanner = cFlag

    // Inner 2-Level Command Citadel (x in [-18, 18], z in [-142, -112])
    addBaseWall(bv, st, darkConcrete, -11.5, 0.55, -112.0, 13.0, 1.1, 0.55)
    addBaseWall(bv, st, darkConcrete, -11.5, 3.35, -112.0, 13.0, 0.72, 0.58, false)
    addBaseWall(bv, st, darkConcrete, 11.5, 0.55, -112.0, 13.0, 1.1, 0.55)
    addBaseWall(bv, st, darkConcrete, 11.5, 3.35, -112.0, 13.0, 0.72, 0.58, false)
    addBaseWall(bv, st, darkConcrete, 0, 3.35, -112.0, 10.2, 0.76, 0.64, false)
    label(st, 'COMMAND  CITADEL', '#7ef4ff', 0, 3.36, -111.65, 6.8, 0.52)
    for (const px of [-18.0, -13.5, -9.0, -5.0, 5.0, 9.0, 13.5, 18.0]) {
      box(st, steel, px, 1.9, -112.0, 0.28, 3.8, 0.58)
    }
    for (const gx of [-15.75, -11.25, -7.0, 7.0, 11.25, 15.75]) {
      glassPanes.push([gx, 2.05, -112.0, 3.8, 1.9, 0, 0, 0, 1, true])
    }
    // Citadel Side Walls (wide 7m side doors at z in [-126, -119])
    addBaseWall(bv, st, concrete, -18.0, 1.8, -115.5, 0.58, 3.6, 7.0)
    addBaseWall(bv, st, concrete, -18.0, 1.8, -134.0, 0.58, 3.6, 16.0)
    addBaseWall(bv, st, darkConcrete, -18.0, 3.25, -122.5, 0.62, 0.72, 7.2, false)
    addBaseWall(bv, st, concrete, 18.0, 1.8, -115.5, 0.58, 3.6, 7.0)
    addBaseWall(bv, st, concrete, 18.0, 1.8, -134.0, 0.58, 3.6, 16.0)
    addBaseWall(bv, st, darkConcrete, 18.0, 3.25, -122.5, 0.62, 0.72, 7.2, false)
    // Citadel Rear Wall (2-story height 7.4m)
    addBaseWall(bv, st, concrete, 0, 3.7, -142.0, 36.6, 7.4, 0.68)
    // Interior Pillars & Command Desk
    addBaseWall(bv, st, darkConcrete, -7.5, 1.85, -120.0, 1.1, 3.7, 1.1)
    addBaseWall(bv, st, darkConcrete, 7.5, 1.85, -120.0, 1.1, 3.7, 1.1)
    addBaseWall(bv, st, darkWall, 0, 0.56, -117.5, 4.4, 1.12, 1.05)
    box(st, trim, 0, 1.14, -117.5, 4.55, 0.08, 1.15)
    for (const bz of [-128.0, -121.0, -114.5]) {
      box(st, steel, 0, 3.74, bz, 36.0, 0.2, 0.28)
      box(st, lampGlow, 0, 3.6, bz, 7.0, 0.07, 0.18)
    }
    // Upper Overlook Deck (y = 3.6m, x in [-18, 18], z in [-142, -132]) + Twin Exterior Ramps
    addBaseWall(bv, st, darkConcrete, 0, 3.42, -137.0, 36.0, 0.36, 10.0, false)
    addBaseWall(bv, st, darkConcrete, -10.5, 4.15, -132.2, 14.0, 1.1, 0.42, true, 0, 3.6)
    addBaseWall(bv, st, darkConcrete, 10.5, 4.15, -132.2, 14.0, 1.1, 0.42, true, 0, 3.6)
    addBaseWall(bv, st, steel, 0, 7.25, -137.0, 37.0, 0.35, 10.8, false)
    const citBanner = box(bv.intactRoot, bv.bannerMat, 0, 7.05, -131.55, 18.0, 0.46, 0.12)
    citBanner.castShadow = false
    const citBeacon = box(bv.intactRoot, bv.beaconMat, 0, 8.2, -137.0, 0.65, 0.56, 0.65)
    citBeacon.castShadow = false
    addRamp(st, bv.intactColliders, steel, -20.0, -124.0, 4.0, 16.0, 3.6, 'z-', true)
    addRamp(st, bv.intactColliders, steel, 20.0, -124.0, 4.0, 16.0, 3.6, 'z-', true)
    addBaseWall(bv, st, steel, -20.0, 3.44, -134.8, 4.0, 0.32, 5.6, false)
    addBaseWall(bv, st, steel, 20.0, 3.44, -134.8, 4.0, 0.32, 5.6, false)

    bake(st)
    freezeStatic(st)

    buildStandardRubble(
      bv,
      [
        [-25.0, 1.1, -76.0, 16.0, 2.2, 0.95, 0.04],
        [25.0, 1.0, -76.0, 15.0, 2.0, 0.95, -0.05],
        [-42.0, 1.2, -104.0, 0.95, 2.4, 22.0, 0],
        [42.0, 1.1, -106.0, 0.95, 2.2, 20.0, 0],
        [0, 1.4, -148.0, 44.0, 2.8, 1.0, 0],
        [-18.0, 1.3, -126.0, 0.85, 2.6, 14.0, 0.07],
        [18.0, 1.2, -124.0, 0.85, 2.4, 13.0, -0.06],
      ],
      24,
    )
  }

  // ============================================================================
  // 7. DESTRUCTIBLE BARRIERS, GLASS, & REUSABLE STRONGHOLD SUBSYSTEMS/TURRETS
  // ============================================================================
  const destructibleLayout: DestructibleLayout = {
    barriers: FRONTIER_BARRIERS,
    glassPanes,
    lamps: [
      [-7.6, 6.0, -75.0, 0.25],
      [7.6, 6.0, -75.0, 0.25],
    ],
    beacons: [
      [-40.0, 13.7, -78.0],
      [40.0, 13.7, -78.0],
    ],
  }
  const destructibles = new DestructibleEnvironment(scene, world, destructibleLayout)

  const stronghold = new StrongholdSystem(root, world, FRONTIER_SUBSYSTEMS, FRONTIER_TURRETS)
  for (const s of FRONTIER_SUBSYSTEMS) {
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
  for (let i = 0; i < FRONTIER_BARRIERS.length; i++) {
    const [bx, bz, byaw] = FRONTIER_BARRIERS[i]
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

  // Reuse scene-level accent light on Citadel Core (zero shader recompiles!)
  let citadelLight: T.PointLight | null = null
  if (!isSoftwareRenderMode()) {
    if (accentLights && accentLights.length >= 1) {
      citadelLight = accentLights[0]
      citadelLight.color.setHex(0x52d8ff)
      citadelLight.intensity = 6.5
      citadelLight.distance = 24
      citadelLight.decay = 1.5
      citadelLight.position.set(0, 3.4, -124.0)
    } else {
      citadelLight = new T.PointLight(0x52d8ff, 6.5, 24, 1.5)
      citadelLight.position.set(0, 3.4, -124.0)
      root.add(citadelLight)
    }
  }

  // ============================================================================
  // 8. NAV GRID, PER-BASE OWNERSHIP/CRATERING/ALARM HOOKS & LIFECYCLE
  // ============================================================================
  const navConfig: NavMapConfig = {
    minX: -138,
    maxX: 138,
    minZ: -172,
    maxZ: 172,
    cellSize: 1.75,
    obstacles: navObstacles,
    elevationFn: frontierElevation,
    maxRayDist: 140,
    maxExpansions: 1600,
  }
  const nav = new TacticalNav(navConfig)

  let lastAnimTime = 0

  const syncDesertCraterHoles = () => {
    const holes: { cx: number; cz: number; radius: number }[] = []
    for (const bv of baseVisuals.values()) {
      if (bv.cratered && bv.craterStyle === 'nova' && bv.novaHoleRadius > 0) {
        holes.push({ cx: bv.center.x, cz: bv.center.z, radius: bv.novaHoleRadius })
      }
    }
    onCraterGroundHoles?.(holes)
  }

  const setBaseAlarmAt = (baseId: string, active: boolean) => {
    const bv = baseVisuals.get(baseId)
    if (bv) bv.alarmActive = active
    const anyAlarm = Array.from(baseVisuals.values()).some((b) => b.alarmActive && !b.cratered)
    destructibles.setAlarmMode(anyAlarm)
  }

  const setBaseRaidVisualAt = (baseId: string, active: boolean) => {
    const bv = baseVisuals.get(baseId)
    if (bv) bv.raidActive = active
  }

  const setBaseOwnershipAt = (baseId: string, owner: BaseOwnership) => {
    const bv = baseVisuals.get(baseId)
    if (!bv) return
    bv.ownership = owner
    stronghold.setBaseOwnership(baseId, owner)
    const showResupply = owner === 'friendly' && !bv.cratered
    bv.resupplyConsole.root.visible = showResupply
    bv.resupplyCollider.setCollisionGroups(showResupply ? DEFAULT_GROUPS : 0)
    bv.resupplyCollider.setSolverGroups(showResupply ? DEFAULT_GROUPS : 0)
    bv.resupplyCollider.setEnabled(showResupply)
    if (owner === 'friendly') {
      bv.bannerMat.color.setHex(0x3cf4ff).multiplyScalar(2.1)
      bv.beaconMat.color.setHex(0x3cf296).multiplyScalar(2.6)
      bv.floodMat.color.setHex(0x98f8ff).multiplyScalar(2.0)
      if (baseId === 'citadel' && citadelLight) {
        citadelLight.color.setHex(0x3cf4ff)
        citadelLight.intensity = 8.0
      }
    } else if (owner === 'destroyed') {
      bv.bannerMat.color.setHex(0x2a2422)
      bv.beaconMat.color.setHex(0x3a241e)
      bv.floodMat.color.setHex(0x282420)
    } else {
      bv.bannerMat.color.setHex(0xe63b28).multiplyScalar(1.8)
      bv.beaconMat.color.setHex(0xff3824).multiplyScalar(2.5)
      bv.floodMat.color.setHex(0xffe2b0).multiplyScalar(1.9)
      if (baseId === 'citadel' && citadelLight) {
        citadelLight.color.setHex(0x52d8ff)
        citadelLight.intensity = 6.5
      }
    }
    world.propagateModifiedBodyPositionsToColliders()
  }

  const setBaseCaptureVisualAt = (baseId: string, state: CaptureVisualState, progress: number) => {
    stronghold.setCaptureVisual(state, progress, baseId)
  }

  const setAlarmVisual = (active: boolean) => {
    for (const bv of baseVisuals.values()) {
      bv.alarmActive = active
      if (!active) bv.raidActive = false
    }
    const anyAlarm = Array.from(baseVisuals.values()).some((b) => b.alarmActive && !b.cratered)
    destructibles.setAlarmMode(anyAlarm)
  }

  const setCaptureVisual = (state: CaptureVisualState, progress: number) => {
    for (const bv of baseVisuals.values()) {
      stronghold.setCaptureVisual(state, progress, bv.id)
    }
  }

  const setBaseOwnership = (owner: BaseOwnership) => {
    for (const bv of baseVisuals.values()) {
      if (owner === 'hostile') bv.raidActive = false
      setBaseOwnershipAt(bv.id, owner)
    }
  }

  const disableCrateredBaseDestructibles = (bv: BaseRuntimeVisuals, style: 'jdam' | 'nova') => {
    const spec = FRONTIER_BASES.find((b) => b.id === bv.id)
    // If Overlord Citadel is cratered, cleanly destroy its glass frames & disable its tower/gatehouse fixtures
    if (bv.id === 'citadel') {
      destructibles.destroyAllGlassFrames(style === 'nova')
      for (const fix of destructibles.fixtures) {
        fix.vaporized = style === 'nova'
        fix.removedByStructure = true
        fix.broken = true
        fix.intactMesh.visible = false
        fix.brokenMesh.visible = false
        fix.collider.setCollisionGroups(0)
        fix.collider.setSolverGroups(0)
        fix.collider.setEnabled(false)
      }
    }
    // Disable base-interior destructible concrete barriers so none hover over the leveled ruins or Nova pit
    const barrierClearR = style === 'nova' ? bv.novaHoleRadius + 1.0 : (spec?.radius ?? 24)
    const touchedBarrierIds = new Set<number>()
    for (const seg of destructibles.barriers) {
      if (Math.hypot(seg.baseWorldX - bv.center.x, seg.baseWorldZ - bv.center.z) <= barrierClearR) {
        seg.vaporized = true
        seg.hp = 0
        seg.stage = 3
        for (let s = 0; s < seg.stages.length; s++) seg.stages[s].visible = false
        seg.collider.setCollisionGroups(0)
        seg.collider.setSolverGroups(0)
        seg.collider.setEnabled(false)
        touchedBarrierIds.add(seg.barrierId)
      }
    }
    for (const bid of touchedBarrierIds) {
      const segs = destructibles.barriers.filter((s) => s.barrierId === bid)
      if (segs.length > 0 && segs.every((s) => s.vaporized || s.stage >= 3)) {
        const shadowMesh = segs[0].barrierShadow
        if (shadowMesh) shadowMesh.visible = false
      }
    }
  }

  const craterBaseAt = (baseId: string, style: 'jdam' | 'nova' = 'jdam') => {
    const bv = baseVisuals.get(baseId)
    if (!bv || bv.cratered) return
    const spec = FRONTIER_BASES.find((b) => b.id === baseId)
    bv.cratered = true
    bv.craterStyle = style
    bv.raidActive = false
    setBaseAlarmAt(baseId, false)
    bv.intactRoot.visible = false
    for (const c of bv.intactColliders) {
      c.setCollisionGroups(0)
      c.setSolverGroups(0)
      c.setEnabled(false)
    }
    disableCrateredBaseDestructibles(bv, style)
    stronghold.destroyInZone(bv.center, (spec?.radius ?? 34) + 6, undefined, baseId)
    setBaseOwnershipAt(baseId, 'destroyed')

    if (style === 'nova') {
      bv.slabGroup.visible = false
      bv.onNovaCutout?.(true)
      if (bv.floorCollider) {
        bv.floorCollider.setCollisionGroups(0)
        bv.floorCollider.setSolverGroups(0)
        bv.floorCollider.setEnabled(false)
      }
      bv.ruinsRoot.visible = false
      bv.novaRuinsRoot.visible = true
      bv.novaHeat = 1.0
      bv.novaHeatUniform.value = 1.0
      for (const c of bv.novaRuinsColliders) {
        c.setCollisionGroups(DEFAULT_GROUPS)
        c.setSolverGroups(DEFAULT_GROUPS)
        c.setEnabled(true)
      }
      syncDesertCraterHoles()
    } else {
      bv.ruinsRoot.visible = true
      bv.novaRuinsRoot.visible = false
      for (const c of bv.ruinsColliders) {
        c.setCollisionGroups(DEFAULT_GROUPS)
        c.setSolverGroups(DEFAULT_GROUPS)
        c.setEnabled(true)
      }
    }
    world.propagateModifiedBodyPositionsToColliders()
  }

  const resyncColliderStates = () => {
    for (const bv of baseVisuals.values()) {
      const showResupply = bv.ownership === 'friendly' && !bv.cratered
      bv.resupplyConsole.root.visible = showResupply
      bv.resupplyCollider.setCollisionGroups(showResupply ? DEFAULT_GROUPS : 0)
      bv.resupplyCollider.setSolverGroups(showResupply ? DEFAULT_GROUPS : 0)
      bv.resupplyCollider.setEnabled(showResupply)
      if (!bv.cratered) continue
      for (const c of bv.intactColliders) {
        c.setCollisionGroups(0)
        c.setSolverGroups(0)
        c.setEnabled(false)
      }
      if (bv.craterStyle === 'nova' && bv.floorCollider) {
        bv.floorCollider.setCollisionGroups(0)
        bv.floorCollider.setSolverGroups(0)
        bv.floorCollider.setEnabled(false)
      }
      disableCrateredBaseDestructibles(bv, bv.craterStyle === 'nova' ? 'nova' : 'jdam')
    }
  }

  const restoreBase = () => {
    for (const bv of baseVisuals.values()) {
      bv.cratered = false
      bv.craterStyle = 'none'
      bv.novaHeat = 0
      bv.novaHeatUniform.value = 0
      bv.alarmActive = false
      bv.raidActive = false
      bv.ruinsRoot.visible = false
      bv.novaRuinsRoot.visible = false
      for (const c of bv.ruinsColliders) {
        c.setCollisionGroups(0)
        c.setSolverGroups(0)
        c.setEnabled(false)
      }
      for (const c of bv.novaRuinsColliders) {
        c.setCollisionGroups(0)
        c.setSolverGroups(0)
        c.setEnabled(false)
      }
      bv.slabGroup.visible = true
      bv.onNovaCutout?.(false)
      if (bv.floorCollider) {
        bv.floorCollider.setCollisionGroups(DEFAULT_GROUPS)
        bv.floorCollider.setSolverGroups(DEFAULT_GROUPS)
        bv.floorCollider.setEnabled(true)
      }
      bv.intactRoot.visible = true
      for (const c of bv.intactColliders) {
        c.setCollisionGroups(DEFAULT_GROUPS)
        c.setSolverGroups(DEFAULT_GROUPS)
        c.setEnabled(true)
      }
      setBaseOwnershipAt(bv.id, 'hostile')
    }
    destructibles.root.visible = true
    for (const pane of destructibles.glassPanes) pane.paneGroup.visible = true
    destructibles.reset()
    stronghold.reset()
    onCraterGroundHoles?.([])
    world.propagateModifiedBodyPositionsToColliders()
  }

  const getRuinSmokePoints = (): readonly Vec[] => {
    const pts: Vec[] = []
    for (const bv of baseVisuals.values()) {
      if (bv.cratered) pts.push(...bv.smokePoints)
    }
    return pts
  }

  const surfaceAt = (pos: Vec, _normal?: Vec, dynamicBody = false): SurfaceType => {
    if (dynamicBody) return 'metal'
    if (pos.z >= 133 && Math.abs(pos.x) <= 28) return 'concrete'
    if (Math.abs(pos.x) <= 8 && pos.z >= -76 && pos.z <= 134) return 'concrete'
    for (const b of FRONTIER_BASES) {
      if (
        pos.x >= b.infiltrateBounds.minX &&
        pos.x <= b.infiltrateBounds.maxX &&
        pos.z >= b.infiltrateBounds.minZ &&
        pos.z <= b.infiltrateBounds.maxZ
      ) {
        return 'concrete'
      }
    }
    return 'sand'
  }

  const animate = (time: number) => {
    const dt = lastAnimTime > 0 ? Math.max(0, Math.min(0.1, time - lastAnimTime)) : 0
    lastAnimTime = time
    returnConsole.animate(time)
    resupplyConsole.animate(time)
    destructibles.animateBeacons(time)
    for (const bv of baseVisuals.values()) {
      if (bv.resupplyConsole.root.visible) bv.resupplyConsole.animate(time)
      if (!bv.cratered) {
        const isFriendly = bv.ownership === 'friendly'
        const beaconHex = bv.raidActive ? 0xffae24 : isFriendly ? 0x3cf296 : 0xff3824
        const freq = bv.raidActive ? 11.0 : bv.alarmActive && !isFriendly ? 8.0 : 3.2
        const pulse = 1.6 + 1.1 * Math.sin(time * freq)
        bv.beaconMat.color.setHex(beaconHex).multiplyScalar(pulse)
        if (bv.flagBanner) bv.flagBanner.rotation.y = Math.sin(time * 3.1 + bv.center.x * 0.05) * 0.14
      } else if (bv.craterStyle === 'nova' && bv.novaHeat > 0) {
        bv.novaHeat = Math.max(0, bv.novaHeat - dt * 0.25)
        bv.novaHeatUniform.value = bv.novaHeat
      }
    }
  }

  const dispose = () => {
    onCraterGroundHoles?.([])
    world.removeCollider(outpostFloorCol, true)
    if (valkyriePlateau.centerFloorCollider) world.removeCollider(valkyriePlateau.centerFloorCollider, true)
    world.removeCollider(depotFloorCol, true)
    world.removeCollider(citadelFloorCol, true)
    for (const c of permanentColliders) world.removeCollider(c, true)
    for (const bv of baseVisuals.values()) {
      for (const c of bv.intactColliders) world.removeCollider(c, true)
      for (const c of bv.ruinsColliders) world.removeCollider(c, true)
      for (const c of bv.novaRuinsColliders) world.removeCollider(c, true)
      bv.resupplyConsole.dispose()
    }
    permanentColliders.length = 0
    returnConsole.dispose()
    resupplyConsole.dispose()
    destructibles.dispose()
    stronghold.dispose()
    for (const g of ownedGeos) g.dispose()
    for (const m of ownedMats) m.dispose()
    disposeSectorObject(scene, root)
  }

  const terminals: InteractiveTerminal[] = [
    ...FRONTIER_BASES.map(
      (b): InteractiveTerminal => ({
        id: 'core',
        baseId: b.id,
        pos: b.corePos.clone(),
        radius: 3.9,
        label: `CAPTURE ${b.name} CORE (+${b.perkLabel})`,
      }),
    ),
    ...FRONTIER_BASES.map(
      (b): InteractiveTerminal => ({
        id: 'resupply',
        baseId: b.id,
        pos: b.resupplyPos.clone(),
        radius: 3.4,
        label: `${b.shortName} ARMORY · REFILL AMMO, ARMOR & ORDNANCE`,
      }),
    ),
    {
      id: 'resupply',
      pos: FRONTIER_RESUPPLY_POS.clone(),
      radius: 3.4,
      label: 'AEGIS HOME ARMORY · REFILL AMMO, ARMOR & ORDNANCE',
    },
    {
      id: 'return',
      pos: FRONTIER_RETURN_POS.clone(),
      radius: 3.4,
      label: 'SECTOR DISPATCH · SWITCH LEVEL OR SANDBOX',
    },
  ]

  return {
    id: 'frontier',
    title: 'Iron Mesa Frontier',
    locationHtml: 'OPEN WORLD THEATER <b>/</b> IRON MESA FRONTIER',
    missionKind: 'frontier',
    contractTitle: 'THEATER // IRON MESA FRONTIER',
    root,
    spawn: FRONTIER_SPAWN_POS.clone(),
    spawnYaw: 0,
    boundsRadius: 186,
    navBoundsLimit: 168.0,
    flankBoundsLimit: 164.0,
    destructibles,
    carvableBoxes,
    nav,
    cover: FRONTIER_COVER,
    crateCoverIds: [16, 17, 20, 21, 22, 24, 25, 26, 27],
    barrierCount: FRONTIER_BARRIERS.length,
    propsSpec: FRONTIER_PROPS,
    botSpawns: FRONTIER_INITIAL_BOTS,
    qrfLzPoints: FRONTIER_BASES.flatMap((b) => b.qrfLzPoints),
    terminals,
    fobPos: FRONTIER_FOB_POS.clone(),
    stronghold,
    territoryBases: FRONTIER_BASES,
    fastTravelPoints: FRONTIER_FAST_TRAVEL,
    mapConfig: FRONTIER_MAP_META,
    airstrikeZones: FRONTIER_AIRSTRIKE_ZONES,
    getRuinSmokePoints,
    surfaceAt,
    groundSurfaceAt: surfaceAt,
    animate,
    setAlarmVisual,
    setCaptureVisual,
    setBaseOwnership,
    setBaseAlarmAt,
    setBaseOwnershipAt,
    setBaseCaptureVisualAt,
    setBaseRaidVisualAt,
    isAirspaceJammed: (pt) => stronghold.isAirspaceJammed(pt),
    isQrfBlocked: () => stronghold.isQrfBlocked(),
    craterBaseAt,
    restoreBase,
    resyncColliderStates,
    isBaseCratered: () => Array.from(baseVisuals.values()).some((b) => b.cratered),
    isBaseCrateredAt: (baseId) => !!baseVisuals.get(baseId)?.cratered,
    getCraterStyle: () =>
      Array.from(baseVisuals.values()).some((b) => b.cratered && b.craterStyle === 'nova')
        ? 'nova'
        : Array.from(baseVisuals.values()).some((b) => b.cratered)
          ? 'jdam'
          : 'none',
    isBaseCollider: (c) => allBaseIntactHandles.has(c.handle),
    dispose,
  }
}
