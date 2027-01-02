import { V, type Vec } from '../art'
import type { SurfaceType } from '../effects'

// ============================================================================
// SECTOR 06 — REDROCK EXPANSE (1.2 km × 1.2 km Open-World Terrain & Geography)
// ============================================================================

export const OPEN_WORLD_HALF = 600 // Playable bounds: [-600, +600] (1,200m × 1,200m)
export const OPEN_WORLD_RIM_HALF = 640 // Full chunked terrain span: 10×10 chunks of 128m = 1,280m
export const OPEN_WORLD_CHUNK_SIZE = 128
export const OPEN_WORLD_CHUNK_GRID = 10 // 10×10 = 100 chunks covering [-640, +640]
export const OPEN_WORLD_MIN_Y = 0.0

export type OpenWorldRegionId = 'sunstone' | 'redrock' | 'alkali' | 'ironspine'

export type OpenWorldBaseTemplate =
  | 'fob_hq'
  | 'outpost'
  | 'mesa_relay'
  | 'industrial_depot'
  | 'citadel_fortress'

export type OpenWorldPerkId =
  | 'home'
  | 'logistics_supply'
  | 'recon_grid'
  | 'air_ew'
  | 'nanite_foundry'
  | 'army_logistics'
  | 'orbital_overdrive'
  | 'defense_network'
  | 'frontier_supremacy'

export type OpenWorldBaseBlueprint = {
  id: string
  name: string
  shortName: string
  region: OpenWorldRegionId
  regionLabel: string
  template: OpenWorldBaseTemplate
  tier: 0 | 1 | 2 | 3
  perkId: OpenWorldPerkId
  perkLabel: string
  perkSummary: string
  x: number
  z: number
  padY: number
  yaw: number // facing direction (radians, 0 = facing south +Z toward FOB)
  flatRadius: number
  blendRadius: number
  radius: number // tactical base radius (airstrike/capture/repair bounds)
  captureDuration: number
  supplyValue: number
  weightPct: number
  neighbors: readonly string[]
}

export type MinorPoiKind = 'roadblock' | 'watchtower' | 'field_harvester' | 'sensor_post'

export type MinorPoiBlueprint = {
  id: string
  kind: MinorPoiKind
  label: string
  x: number
  z: number
  yaw: number
  supplyReward: number
  guardCount: number
  region: OpenWorldRegionId
}

export type CorridorLandmarkKind =
  | 'overpass'
  | 'freighter'
  | 'arch'
  | 'conduit'
  | 'relay_pylon'
  | 'clone_outpost'

export type CorridorLandmarkBlueprint = {
  id: string
  kind: CorridorLandmarkKind
  label: string
  x: number
  z: number
  yaw: number
  radius: number
  region: OpenWorldRegionId
  linkedBaseId?: string
  guardCount: number
  supplyReward: number
  hasUpdraft?: boolean
}

export type RoadSegment = {
  ax: number
  az: number
  bx: number
  bz: number
  width: number
}

// ----------------------------------------------------------------------------
// 9 Major Installations (Home FOB + 8 Escalating Capturable Syndicate Bases)
// Spacing between connected neighbors: ~250m–350m with scenic corridors between
// ----------------------------------------------------------------------------
export const OPEN_WORLD_BASE_BLUEPRINTS: readonly OpenWorldBaseBlueprint[] = [
  {
    id: 'fob_home',
    name: 'AEGIS HOME FOB',
    shortName: 'HOME FOB',
    region: 'sunstone',
    regionLabel: 'SUNSTONE BASIN',
    template: 'fob_hq',
    tier: 0,
    perkId: 'home',
    perkLabel: 'HOME HQ',
    perkSummary: 'Aegis Forward Operations HQ · Armory, Sector Dispatch & Orbital Redeploy',
    x: 0,
    z: 420,
    padY: 1.0,
    yaw: 0,
    flatRadius: 34,
    blendRadius: 56,
    radius: 30,
    captureDuration: 0,
    supplyValue: 0,
    weightPct: 0,
    neighbors: ['dustgate', 'saltwind'],
  },
  {
    id: 'dustgate',
    name: 'DUSTGATE CHECKPOINT',
    shortName: 'DUSTGATE',
    region: 'sunstone',
    regionLabel: 'SUNSTONE BASIN',
    template: 'outpost',
    tier: 1,
    perkId: 'logistics_supply',
    perkLabel: 'OM +12/m',
    perkSummary: 'Forward Highway Staging FOB · +12 OM/min Logistics Bonus & Fast-Travel',
    x: 0,
    z: 150,
    padY: 1.0,
    yaw: 0,
    flatRadius: 30,
    blendRadius: 52,
    radius: 26,
    captureDuration: 12,
    supplyValue: 160,
    weightPct: 10,
    neighbors: ['fob_home', 'saltwind', 'valkyrie', 'ironworks'],
  },
  {
    id: 'saltwind',
    name: 'SALTWIND OUTPOST',
    shortName: 'SALTWIND',
    region: 'alkali',
    regionLabel: 'ALKALI SALT FLATS',
    template: 'outpost',
    tier: 1,
    perkId: 'recon_grid',
    perkLabel: 'RECON GRID',
    perkSummary: 'Wideband Recon Array · Reveals Enemy Patrols & Minor POIs Across Map',
    x: 290,
    z: 210,
    padY: 0.0,
    yaw: -0.45,
    flatRadius: 30,
    blendRadius: 52,
    radius: 26,
    captureDuration: 12,
    supplyValue: 160,
    weightPct: 10,
    neighbors: ['fob_home', 'dustgate', 'ironworks'],
  },
  {
    id: 'valkyrie',
    name: 'VALKYRIE MESA RELAY',
    shortName: 'VALKYRIE',
    region: 'redrock',
    regionLabel: 'REDROCK HIGHLANDS',
    template: 'mesa_relay',
    tier: 2,
    perkId: 'air_ew',
    perkLabel: 'AIR 5s · EW',
    perkSummary: 'Halves [6] Air/Nova Strike Cooldown (5s) & Slows Enemy QRF Waves (+35%)',
    x: -310,
    z: 85,
    padY: 11.5,
    yaw: 0.52,
    flatRadius: 36,
    blendRadius: 72,
    radius: 34,
    captureDuration: 15,
    supplyValue: 260,
    weightPct: 12,
    neighbors: ['dustgate', 'redstone'],
  },
  {
    id: 'redstone',
    name: 'REDSTONE QUARRY',
    shortName: 'REDSTONE',
    region: 'redrock',
    regionLabel: 'REDROCK HIGHLANDS',
    template: 'industrial_depot',
    tier: 2,
    perkId: 'nanite_foundry',
    perkLabel: 'OMNI -50%',
    perkSummary: 'Omnimatter Foundry · Halves Base Repair & Ruin Rebuild Time and OM Cost',
    x: -355,
    z: -185,
    padY: 6.5,
    yaw: 0.28,
    flatRadius: 38,
    blendRadius: 68,
    radius: 34,
    captureDuration: 15,
    supplyValue: 280,
    weightPct: 12,
    neighbors: ['valkyrie', 'blackridge', 'overlord'],
  },
  {
    id: 'ironworks',
    name: 'IRONWORKS REFINERY',
    shortName: 'IRONWORKS',
    region: 'alkali',
    regionLabel: 'ALKALI SALT FLATS',
    template: 'industrial_depot',
    tier: 2,
    perkId: 'army_logistics',
    perkLabel: 'ARMY CAP 40',
    perkSummary: 'Raises Friendly Army Cap (28 → 40) & Upgrades Orbital Drop Squads',
    x: 340,
    z: -55,
    padY: 0.0,
    yaw: -0.32,
    flatRadius: 38,
    blendRadius: 64,
    radius: 34,
    captureDuration: 15,
    supplyValue: 280,
    weightPct: 12,
    neighbors: ['dustgate', 'saltwind', 'sunbreak', 'overlord'],
  },
  {
    id: 'sunbreak',
    name: 'SUNBREAK AIRFIELD',
    shortName: 'SUNBREAK',
    region: 'alkali',
    regionLabel: 'ALKALI SALT FLATS',
    template: 'mesa_relay',
    tier: 2,
    perkId: 'orbital_overdrive',
    perkLabel: 'FREE HOT-DROP',
    perkSummary: 'Free Open-Map Orbital Drop-Pod Insertion (Outside AA) & +35% Exo-Thruster Recharge',
    x: 285,
    z: -325,
    padY: 2.0,
    yaw: -0.22,
    flatRadius: 38,
    blendRadius: 64,
    radius: 34,
    captureDuration: 15,
    supplyValue: 280,
    weightPct: 12,
    neighbors: ['ironworks', 'overlord'],
  },
  {
    id: 'blackridge',
    name: 'BLACKRIDGE WATCH',
    shortName: 'BLACKRIDGE',
    region: 'ironspine',
    regionLabel: 'IRONSPINE CANYON',
    template: 'citadel_fortress',
    tier: 3,
    perkId: 'defense_network',
    perkLabel: 'ELITE GARRISONS',
    perkSummary: 'Upgrades Friendly Base Garrisons & Autonomous Aegis Assault Waves with Armored Veterans & Faster Deployment',
    x: -165,
    z: -365,
    padY: 12.5,
    yaw: 0.18,
    flatRadius: 48,
    blendRadius: 84,
    radius: 44,
    captureDuration: 18,
    supplyValue: 380,
    weightPct: 15,
    neighbors: ['redstone', 'overlord'],
  },
  {
    id: 'overlord',
    name: 'OVERLORD CITADEL',
    shortName: 'OVERLORD',
    region: 'ironspine',
    regionLabel: 'IRONSPINE CANYON',
    template: 'citadel_fortress',
    tier: 3,
    perkId: 'frontier_supremacy',
    perkLabel: 'SUPREMACY',
    perkSummary: 'Suppresses Syndicate Counter-Raid Tempo by 70% Across Redrock Expanse',
    x: 55,
    z: -445,
    padY: 7.5,
    yaw: 0,
    flatRadius: 50,
    blendRadius: 86,
    radius: 46,
    captureDuration: 20,
    supplyValue: 480,
    weightPct: 17,
    neighbors: ['redstone', 'ironworks', 'sunbreak', 'blackridge'],
  },
] as const

export const OPEN_WORLD_CAPTURABLE_BASES = OPEN_WORLD_BASE_BLUEPRINTS.filter((b) => b.tier > 0)

export const OPEN_WORLD_BASE_MAP = new Map<string, OpenWorldBaseBlueprint>(
  OPEN_WORLD_BASE_BLUEPRINTS.map((b) => [b.id, b]),
)

// ----------------------------------------------------------------------------
// 16 Minor Roadside POIs Populating the Open Spaces Between Major Bases
// Pure combat & lore-aligned Omnimatter / tactical control sites (zero crate looting!)
// ----------------------------------------------------------------------------
export const OPEN_WORLD_MINOR_POIS: readonly MinorPoiBlueprint[] = [
  // 5 Destructible Highway Checkpoints (clear enemies -> Aegis drops a friendly highway garrison!)
  { id: 'poi_rb_south', kind: 'roadblock', label: 'SOUTH HIGHWAY BLOCKADE', x: 0, z: 348, yaw: 0, supplyReward: 50, guardCount: 5, region: 'sunstone' },
  { id: 'poi_rb_se', kind: 'roadblock', label: 'SALT TRAIL CHECKPOINT', x: 152, z: 312, yaw: -0.78, supplyReward: 45, guardCount: 4, region: 'alkali' },
  { id: 'poi_rb_west', kind: 'roadblock', label: 'MESA SWITCHBACK GATE', x: -162, z: 118, yaw: 1.35, supplyReward: 50, guardCount: 5, region: 'redrock' },
  { id: 'poi_rb_east', kind: 'roadblock', label: 'REFINERY ACCESS GATE', x: 178, z: 48, yaw: -0.95, supplyReward: 50, guardCount: 5, region: 'alkali' },
  { id: 'poi_rb_north', kind: 'roadblock', label: 'CALDERA APPROACH BLOCKADE', x: 162, z: -260, yaw: -0.62, supplyReward: 55, guardCount: 5, region: 'ironspine' },
  // 4 High-Ground Overwatch Watchtowers (clear enemies -> Aegis drops sniper/rifleman garrison!)
  { id: 'poi_wt_sw', kind: 'watchtower', label: 'REDROCK SPINE TOWER', x: -180, z: 265, yaw: 0.45, supplyReward: 50, guardCount: 4, region: 'redrock' },
  { id: 'poi_wt_midw', kind: 'watchtower', label: 'CANYON RIM WATCH', x: -332, z: -48, yaw: 0.12, supplyReward: 55, guardCount: 4, region: 'redrock' },
  { id: 'poi_wt_center', kind: 'watchtower', label: 'CENTRAL MESA OVERLOOK', x: -45, z: -85, yaw: 0, supplyReward: 55, guardCount: 4, region: 'sunstone' },
  { id: 'poi_wt_nw', kind: 'watchtower', label: 'IRONSPINE SNIPER POST', x: -268, z: -285, yaw: 0.65, supplyReward: 60, guardCount: 4, region: 'ironspine' },
  // 4 Syndicate Field Omnimatter Bore-Harvesters (destroy glowing bore core in combat for OM kinetic surge!)
  { id: 'poi_harv_sw', kind: 'field_harvester', label: 'SUNSTONE FIELD HARVESTER', x: -145, z: 345, yaw: 0.3, supplyReward: 75, guardCount: 4, region: 'sunstone' },
  { id: 'poi_harv_flats', kind: 'field_harvester', label: 'ALKALI BORE HARVESTER', x: 430, z: 85, yaw: -0.4, supplyReward: 80, guardCount: 5, region: 'alkali' },
  { id: 'poi_harv_basin', kind: 'field_harvester', label: 'BASIN CRUST EXTRACTOR', x: 85, z: -155, yaw: 0.2, supplyReward: 80, guardCount: 5, region: 'ironspine' },
  { id: 'poi_harv_ne', kind: 'field_harvester', label: 'NORTH FLATS HARVESTER', x: 435, z: -210, yaw: -0.6, supplyReward: 85, guardCount: 5, region: 'alkali' },
  // 3 Syndicate Forward Sensor Posts (destroy sensor core for 90s Wideband Recon across enemy patrols!)
  { id: 'poi_sensor_west', kind: 'sensor_post', label: 'CANYON RECON ARRAY', x: -455, z: -30, yaw: 0.8, supplyReward: 85, guardCount: 5, region: 'redrock' },
  { id: 'poi_sensor_east', kind: 'sensor_post', label: 'ALKALI SIGNAL BUNKER', x: 455, z: 265, yaw: -0.7, supplyReward: 80, guardCount: 5, region: 'alkali' },
  { id: 'poi_sensor_north', kind: 'sensor_post', label: 'CALDERA SENSOR POST', x: -40, z: -265, yaw: 0.15, supplyReward: 95, guardCount: 5, region: 'ironspine' },
] as const

// ----------------------------------------------------------------------------
// 9 Mid-Corridor Hero Landmarks & Base-Linked Tactical Combat Outposts
// Placed strictly 120m–200m between major bases & clear of highways and minor POIs
// ----------------------------------------------------------------------------
export const OPEN_WORLD_CORRIDOR_LANDMARKS: readonly CorridorLandmarkBlueprint[] = [
  // 4 Signature Biome Vertical Combat Setpieces
  {
    id: 'lm_overpass',
    kind: 'overpass',
    label: 'SHATTERED HIGHWAY OVERPASS',
    x: 92,
    z: 245,
    yaw: 0.42,
    radius: 26,
    region: 'sunstone',
    guardCount: 5,
    supplyReward: 70,
  },
  {
    id: 'lm_freighter',
    kind: 'freighter',
    label: 'CRASHED ORBITAL FREIGHTER',
    x: 315,
    z: 75,
    yaw: -0.52,
    radius: 28,
    region: 'alkali',
    guardCount: 5,
    supplyReward: 90,
  },
  {
    id: 'lm_arch',
    kind: 'arch',
    label: 'REDSTONE CANYON ARCH',
    x: -245,
    z: -25,
    yaw: 0.25,
    radius: 26,
    region: 'redrock',
    guardCount: 4,
    supplyReward: 65,
    hasUpdraft: true,
  },
  {
    id: 'lm_conduit',
    kind: 'conduit',
    label: 'IRONSPINE CONDUIT TRENCH',
    x: 185,
    z: -165,
    yaw: -0.45,
    radius: 26,
    region: 'ironspine',
    guardCount: 5,
    supplyReward: 80,
    hasUpdraft: true,
  },
  // 3 Base-Linked Sabotage EW / Comms Relay Pylons (disrupt linked base AA & Clone-Fab/QRF for 90s!)
  {
    id: 'lm_relay_valkyrie',
    kind: 'relay_pylon',
    label: 'VALKYRIE EW RELAY PYLON',
    x: -185,
    z: 45,
    yaw: 0.45,
    radius: 18,
    region: 'redrock',
    linkedBaseId: 'valkyrie',
    guardCount: 4,
    supplyReward: 80,
  },
  {
    id: 'lm_relay_ironworks',
    kind: 'relay_pylon',
    label: 'IRONWORKS EW CONDUIT',
    x: 205,
    z: -55,
    yaw: -0.25,
    radius: 18,
    region: 'alkali',
    linkedBaseId: 'ironworks',
    guardCount: 4,
    supplyReward: 80,
  },
  {
    id: 'lm_relay_overlord',
    kind: 'relay_pylon',
    label: 'CALDERA AA BOOSTER PYLON',
    x: 25,
    z: -320,
    yaw: 0.15,
    radius: 18,
    region: 'ironspine',
    linkedBaseId: 'overlord',
    guardCount: 5,
    supplyReward: 100,
  },
  // 2 Fortified Syndicate Field Clone-Fab Outposts (pure gunfight forts; destroy core to starve linked base & summon Aegis drop!)
  {
    id: 'lm_clone_west',
    kind: 'clone_outpost',
    label: 'MESA CLONE-FAB OUTPOST',
    x: -235,
    z: -155,
    yaw: 0.35,
    radius: 18,
    region: 'redrock',
    linkedBaseId: 'redstone',
    guardCount: 6,
    supplyReward: 100,
  },
  {
    id: 'lm_clone_east',
    kind: 'clone_outpost',
    label: 'ALKALI CLONE-FAB OUTPOST',
    x: 295,
    z: -190,
    yaw: -0.18,
    radius: 18,
    region: 'alkali',
    linkedBaseId: 'sunbreak',
    guardCount: 6,
    supplyReward: 100,
  },
] as const

export const OPEN_WORLD_LANDMARK_MAP = new Map<string, CorridorLandmarkBlueprint>(
  OPEN_WORLD_CORRIDOR_LANDMARKS.map((l) => [l.id, l]),
)

// ----------------------------------------------------------------------------
// Connected Highway & Canyon Road Corridor Network
// ----------------------------------------------------------------------------
const ROAD_PAIRS: readonly [string, string, number][] = [
  ['fob_home', 'dustgate', 14],
  ['fob_home', 'saltwind', 12],
  ['dustgate', 'saltwind', 11],
  ['dustgate', 'valkyrie', 12],
  ['dustgate', 'ironworks', 12],
  ['saltwind', 'ironworks', 12],
  ['valkyrie', 'redstone', 12],
  ['ironworks', 'sunbreak', 12],
  ['redstone', 'blackridge', 12],
  ['redstone', 'overlord', 11],
  ['blackridge', 'overlord', 13],
  ['sunbreak', 'overlord', 12],
  ['ironworks', 'overlord', 11],
]

export const OPEN_WORLD_ROADS: readonly RoadSegment[] = ROAD_PAIRS.map(([aId, bId, width]) => {
  const a = OPEN_WORLD_BASE_MAP.get(aId)!
  const b = OPEN_WORLD_BASE_MAP.get(bId)!
  return { ax: a.x, az: a.z, bx: b.x, bz: b.z, width }
})

export const OPEN_WORLD_ROAD_LINKS: readonly (readonly [number, number, number, number])[] =
  OPEN_WORLD_ROADS.map((r) => [r.ax, r.az, r.bx, r.bz] as const)

// Precomputed segment metrics for fast O(1) distance + elevation interpolation along roads
type RoadFast = {
  ax: number
  az: number
  ay: number
  dx: number
  dz: number
  dy: number
  invLenSq: number
  halfW: number
  blendW: number
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const ROADS_FAST: RoadFast[] = ROAD_PAIRS.map(([aId, bId, width]) => {
  const a = OPEN_WORLD_BASE_MAP.get(aId)!
  const b = OPEN_WORLD_BASE_MAP.get(bId)!
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lenSq = Math.max(1, dx * dx + dz * dz)
  const halfW = width * 0.5
  const blendW = halfW + 18.0
  return {
    ax: a.x,
    az: a.z,
    ay: a.padY,
    dx,
    dz,
    dy: b.padY - a.padY,
    invLenSq: 1 / lenSq,
    halfW,
    blendW,
    minX: Math.min(a.x, b.x) - blendW,
    maxX: Math.max(a.x, b.x) + blendW,
    minZ: Math.min(a.z, b.z) - blendW,
    maxZ: Math.max(a.z, b.z) + blendW,
  }
})

// ----------------------------------------------------------------------------
// Fast Deterministic 2D Value Noise & fBM (Zero Allocations)
// ----------------------------------------------------------------------------
function hash2(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + 1442695041
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function vnoise2(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz)
  const b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1)
  const d = hash2(ix + 1, iz + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

function fbm2(x: number, z: number): number {
  let sum = 0
  let amp = 0.52
  let freq = 1
  for (let i = 0; i < 4; i++) {
    sum += vnoise2(x * freq, z * freq) * amp
    freq *= 2.04
    amp *= 0.48
  }
  return sum
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v
}

/**
 * Evaluate continuous biome/sub-region blend weights at `(x, z)`:
 * returns `{ sunstone, redrock, alkali, ironspine }` summing to 1.
 */
export function sampleRegionWeights(
  x: number,
  z: number,
  out = { sunstone: 0, redrock: 0, alkali: 0, ironspine: 0 },
) {
  // West Highlands: x < -90
  const wRedrock = smoothstep(-40, -240, x) * (1 - smoothstep(-290, -450, z) * 0.45)
  // East Alkali Salt Flats: x > +85 and z > -360
  const wAlkali = smoothstep(55, 220, x) * (1 - smoothstep(-260, -430, z) * 0.65)
  // North Ironspine Canyon & Caldera: z < -180
  const wIronspine = smoothstep(-140, -320, z)
  // South-Central Sunstone Basin fills remaining weight
  const sumOthers = wRedrock + wAlkali + wIronspine
  const wSunstone = Math.max(0.08, 1.0 - sumOthers * 0.85)
  const inv = 1 / (wSunstone + wRedrock + wAlkali + wIronspine)
  out.sunstone = wSunstone * inv
  out.redrock = wRedrock * inv
  out.alkali = wAlkali * inv
  out.ironspine = wIronspine * inv
  return out
}

export function sampleRegionId(x: number, z: number): OpenWorldRegionId {
  const w = sampleRegionWeights(x, z, _tmpRegW)
  let best: OpenWorldRegionId = 'sunstone'
  let bestV = w.sunstone
  if (w.redrock > bestV) {
    bestV = w.redrock
    best = 'redrock'
  }
  if (w.alkali > bestV) {
    bestV = w.alkali
    best = 'alkali'
  }
  if (w.ironspine > bestV) {
    best = 'ironspine'
  }
  return best
}

const _tmpRegW = { sunstone: 0, redrock: 0, alkali: 0, ironspine: 0 }
const _tmpHeightRegW = { sunstone: 0, redrock: 0, alkali: 0, ironspine: 0 }
const _tmpRoad = { dist: 0, roadY: 0, roadMask: 0, gradeMask: 0 }
const _tmpMatRoad = { dist: 0, roadY: 0, roadMask: 0, gradeMask: 0 }

type BasePadFast = {
  x: number
  z: number
  padY: number
  flatRadius: number
  flatRadiusSq: number
  blendRadius: number
  blendRadiusSq: number
  matPadOuter: number
  matPadOuterSq: number
}

const BASE_PADS_FAST: readonly BasePadFast[] = OPEN_WORLD_BASE_BLUEPRINTS.map((b) => ({
  x: b.x,
  z: b.z,
  padY: b.padY,
  flatRadius: b.flatRadius,
  flatRadiusSq: b.flatRadius * b.flatRadius,
  blendRadius: b.blendRadius,
  blendRadiusSq: b.blendRadius * b.blendRadius,
  matPadOuter: b.flatRadius + 4,
  matPadOuterSq: (b.flatRadius + 4) * (b.flatRadius + 4),
}))

// Exact power-of-2 64m spatial bucket grid over [-640, +640] (20×20 = 400 cells).
// All base pads (<= ±531m), roads (<= ±470m), and road-graded POIs (<= ±481m) lie strictly inside [-640, +640].
// Insertion preserves strictly ascending source-index order and full road AABBs for 100% bit-exact parity.
const SPATIAL_MIN = -640
const SPATIAL_GRID = 20
const SPATIAL_INV_CELL = 1 / 64 // 0.015625 exact in IEEE 754
const SPATIAL_PAD_EPS = 1e-6
const EMPTY_PADS: readonly BasePadFast[] = []
const EMPTY_ROADS: readonly RoadFast[] = []

function spatialCellIndex(x: number, z: number): number {
  const u = (x - SPATIAL_MIN) * SPATIAL_INV_CELL
  const v = (z - SPATIAL_MIN) * SPATIAL_INV_CELL
  if (!(u >= 0 && u < SPATIAL_GRID && v >= 0 && v < SPATIAL_GRID)) return -1
  return (v | 0) * SPATIAL_GRID + (u | 0)
}

function buildSpatialBuckets<T>(
  items: readonly T[],
  bounds: (item: T) => { minX: number; maxX: number; minZ: number; maxZ: number },
): readonly (readonly T[])[] {
  const grid: T[][] = Array.from({ length: SPATIAL_GRID * SPATIAL_GRID }, () => [])
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const b = bounds(item)
    const c0 = Math.max(0, Math.floor((b.minX - SPATIAL_PAD_EPS - SPATIAL_MIN) * SPATIAL_INV_CELL))
    const c1 = Math.min(SPATIAL_GRID - 1, Math.floor((b.maxX + SPATIAL_PAD_EPS - SPATIAL_MIN) * SPATIAL_INV_CELL))
    const r0 = Math.max(0, Math.floor((b.minZ - SPATIAL_PAD_EPS - SPATIAL_MIN) * SPATIAL_INV_CELL))
    const r1 = Math.min(SPATIAL_GRID - 1, Math.floor((b.maxZ + SPATIAL_PAD_EPS - SPATIAL_MIN) * SPATIAL_INV_CELL))
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * SPATIAL_GRID
      for (let c = c0; c <= c1; c++) {
        grid[rowOff + c].push(item)
      }
    }
  }
  return grid
}

const PAD_BUCKETS = buildSpatialBuckets(BASE_PADS_FAST, (b) => {
  const rad = Math.max(b.blendRadius, b.matPadOuter)
  return { minX: b.x - rad, maxX: b.x + rad, minZ: b.z - rad, maxZ: b.z + rad }
})

const ROAD_BUCKETS = buildSpatialBuckets(ROADS_FAST, (r) => ({
  minX: r.minX,
  maxX: r.maxX,
  minZ: r.minZ,
  maxZ: r.maxZ,
}))

/** Compute minimum distance & interpolated elevation to the highway/canyon road network. */
export function sampleRoadProximity(
  x: number,
  z: number,
  out = { dist: 0, roadY: 0, roadMask: 0, gradeMask: 0 },
): { dist: number; roadY: number; roadMask: number; gradeMask: number } {
  const cell = spatialCellIndex(x, z)
  const roads = cell >= 0 ? ROAD_BUCKETS[cell] : EMPTY_ROADS
  let bestDistSq = 1e18
  let bestY = 0
  let bestHalfW = 6
  let bestBlendW = 24
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i]
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue
    const t = clamp01(((x - r.ax) * r.dx + (z - r.az) * r.dz) * r.invLenSq)
    const px = r.ax + r.dx * t
    const pz = r.az + r.dz * t
    const dx = x - px
    const dz = z - pz
    const dSq = dx * dx + dz * dz
    if (dSq < bestDistSq) {
      bestDistSq = dSq
      // Smooth S-curve along vertical road grade so approaches level nicely into base pads
      const ts = t * t * (3 - 2 * t)
      bestY = r.ay + r.dy * ts
      bestHalfW = r.halfW
      bestBlendW = r.blendW
    }
  }
  const bestDist = bestDistSq < 1e17 ? Math.sqrt(bestDistSq) : 1e9
  if (bestDist >= bestBlendW) {
    out.dist = bestDist
    out.roadY = 0
    out.roadMask = 0
    out.gradeMask = 0
    return out
  }
  out.dist = bestDist
  out.roadY = bestY
  out.roadMask = 1 - smoothstep(bestHalfW - 1.2, bestHalfW + 1.6, bestDist)
  out.gradeMask = 1 - smoothstep(bestHalfW + 0.5, bestBlendW, bestDist)
  return out
}

const ROAD_GRADED_POIS = OPEN_WORLD_MINOR_POIS.map((poi) => {
  const r = sampleRoadProximity(poi.x, poi.z)
  return { x: poi.x, z: poi.z, roadY: r.roadY, gradeMask: r.gradeMask }
}).filter((p) => p.gradeMask > 0.35)

const EMPTY_POIS: readonly (typeof ROAD_GRADED_POIS)[number][] = []
const POI_BUCKETS = buildSpatialBuckets(ROAD_GRADED_POIS, (p) => ({
  minX: p.x - 26,
  maxX: p.x + 26,
  minZ: p.z - 26,
  maxZ: p.z + 26,
}))

/**
 * Deterministic continuous sculpted desert badlands heightfield at world `(x, z)`.
 * Always returns `y >= 0` across the entire 1.2 km × 1.2 km playable world:
 * - Alkali Salt Flats near `0m`
 * - Sunstone Basin gentle dunes `0.5m..4.5m`
 * - Redrock Mesa Highlands terraced plateaus `6m..22m`
 * - Ironspine Canyon rugged ridges `6m..19m`
 * - Smoothly leveled base pads (`padY`) and graded road corridors (`slope <= 0.22`)
 * - Impassable perimeter canyon rim cliffs rising `+52m..+72m` beyond `±585m`!
 */
export function sampleTerrainHeight(x: number, z: number): number {
  const cell = spatialCellIndex(x, z)
  const pads = cell >= 0 ? PAD_BUCKETS[cell] : EMPTY_PADS
  // Fast exact early-return inside any engineered flat base pad (all 9 pads are disjoint and inside ±531m < 568m)
  let blendPad: BasePadFast | null = null
  let blendDSq = 0
  for (let i = 0; i < pads.length; i++) {
    const b = pads[i]
    const dx = x - b.x
    const dz = z - b.z
    const dSq = dx * dx + dz * dz
    if (dSq <= b.flatRadiusSq) return b.padY
    if (dSq < b.blendRadiusSq) {
      blendPad = b
      blendDSq = dSq
      break
    }
  }

  const w = sampleRegionWeights(x, z, _tmpHeightRegW)
  const ax = Math.abs(x)
  const edgeDist = Math.max(ax, Math.abs(z))

  // Macro & medium terrain noise (compute ridge octave only where Redrock, Ironspine, or perimeter rim uses it!)
  const nBroad = fbm2(x * 0.0042 + 11.3, z * 0.0042 - 7.1)
  const needRidge = w.redrock > 0 || w.ironspine > 0 || edgeDist > 568
  const nRidge = needRidge
    ? 1.0 - Math.abs(fbm2(x * 0.0078 - 3.4, z * 0.0078 + 19.2) * 2.0 - 1.0)
    : 0
  const nDetail = vnoise2(x * 0.024 + 5.7, z * 0.024 - 13.1)

  // Region 1: Sunstone Basin — gentle sweeping desert dunes
  let h = (0.6 + nBroad * 3.4 + (nDetail - 0.5) * 0.6) * w.sunstone

  // Region 2: Redrock Mesa Highlands — stepped sandstone terraces & mesas
  if (w.redrock > 0) {
    const rawMesa = 3.5 + nBroad * 15.5 + nRidge * 5.2
    const stepH = 4.2
    const k = rawMesa / stepH
    const kFloor = Math.floor(k)
    const kFrac = k - kFloor
    const terraced = (kFloor + smoothstep(0.18, 0.82, kFrac)) * stepH
    h += (terraced + (nDetail - 0.5) * 0.55) * w.redrock
  }

  // Region 3: Alkali Salt Flats — ultra-flat sun-baked dry lakebed with subtle rim ripples
  if (w.alkali > 0) {
    h += Math.max(0, (nBroad - 0.35) * 1.4 + (nDetail - 0.5) * 0.25) * w.alkali
  }

  // Region 4: Ironspine Canyon — rugged dark volcanic/sandstone ridges
  if (w.ironspine > 0) {
    h += (4.2 + nBroad * 11.0 + nRidge * 7.8 + (nDetail - 0.5) * 0.85) * w.ironspine
  }

  // Keep a broad scenic open valley along the central north-south corridor so distant vistas pop!
  if (ax < 130 && z < 380 && z > -340) {
    const centralValley = 1 - smoothstep(42, 130, ax)
    const valleySpan = smoothstep(380, 260, z) * smoothstep(-340, -160, z)
    h = h * (1 - centralValley * valleySpan * 0.48) + 1.2 * (centralValley * valleySpan * 0.48)
  }

  // Apply road corridor grading so roads stay cleanly walkable/sprintable across hills & canyons
  const road = sampleRoadProximity(x, z, _tmpRoad)
  if (road.gradeMask > 0) {
    h = h * (1 - road.gradeMask) + road.roadY * road.gradeMask
  }

  // Smoothly flatten road-graded minor POI footprints so roadblocks/watchtowers sit evenly
  const pois = cell >= 0 ? POI_BUCKETS[cell] : EMPTY_POIS
  for (let i = 0; i < pois.length; i++) {
    const poi = pois[i]
    const dx = x - poi.x
    const dz = z - poi.z
    const dSq = dx * dx + dz * dz
    if (dSq >= 26 * 26) continue
    const blend = 1 - smoothstep(10, 26, Math.sqrt(dSq))
    if (blend > 0) {
      h = h * (1 - blend * 0.85) + poi.roadY * (blend * 0.85)
    }
  }

  // Apply smooth apron blend for the overlapping major base (pairwise disjoint)
  if (blendPad) {
    const padBlend = 1 - smoothstep(blendPad.flatRadius, blendPad.blendRadius, Math.sqrt(blendDSq))
    h = h * (1 - padBlend) + blendPad.padY * padBlend
  }

  // Impassable natural perimeter canyon rim cliffs past ±580m (no invisible-box edges!)
  if (edgeDist > 568) {
    const rimT = smoothstep(568, 636, edgeDist)
    const rimCrag = 0.72 + 0.56 * nRidge + 0.25 * nBroad
    h += rimT * rimT * 62.0 * rimCrag
  }

  return Math.max(OPEN_WORLD_MIN_Y, h)
}

/** Analytical central-difference terrain surface normal at `(x, z)`. */
export function sampleTerrainNormal(x: number, z: number, out = new V()): Vec {
  const eps = 0.85
  const hL = sampleTerrainHeight(x - eps, z)
  const hR = sampleTerrainHeight(x + eps, z)
  const hD = sampleTerrainHeight(x, z - eps)
  const hU = sampleTerrainHeight(x, z + eps)
  return out.set(hL - hR, 2 * eps, hD - hU).normalize()
}

/** Terrain slope magnitude (`tan(theta) = |grad h|`) at `(x, z)`. */
export function sampleTerrainSlope(x: number, z: number): number {
  const eps = 1.0
  const gx = (sampleTerrainHeight(x + eps, z) - sampleTerrainHeight(x - eps, z)) / (2 * eps)
  const gz = (sampleTerrainHeight(x, z + eps) - sampleTerrainHeight(x, z - eps)) / (2 * eps)
  return Math.hypot(gx, gz)
}

/**
 * Terrain surface material weights at `(x, z)`:
 * - `r`: wind-rippled golden desert sand / redrock dust
 * - `g`: stratified Navajo sandstone / basalt rock
 * - `b`: pale cracked alkali salt flat
 * - `a`: weathered highway asphalt / concrete base apron
 */
export function sampleTerrainMaterialWeights(
  x: number,
  z: number,
  out = { r: 1, g: 0, b: 0, a: 0 },
) {
  const reg = sampleRegionWeights(x, z, _tmpRegW)
  const road = sampleRoadProximity(x, z, _tmpMatRoad)

  // Check if inside any base flat pad
  const cell = spatialCellIndex(x, z)
  const pads = cell >= 0 ? PAD_BUCKETS[cell] : EMPTY_PADS
  let padMask = 0
  for (let i = 0; i < pads.length; i++) {
    const b = pads[i]
    const dx = x - b.x
    const dz = z - b.z
    const dSq = dx * dx + dz * dz
    if (dSq < b.matPadOuterSq) {
      padMask = Math.max(padMask, 1 - smoothstep(b.flatRadius - 2, b.matPadOuter, Math.sqrt(dSq)))
    }
  }

  const asphalt = clamp01(Math.max(road.roadMask, padMask * 0.65))
  const rock =
    asphalt >= 1
      ? 0
      : clamp01(smoothstep(0.24, 0.58, sampleTerrainSlope(x, z)) + reg.ironspine * 0.35 + reg.redrock * 0.22)
  const alkali = clamp01(reg.alkali * (1 - rock * 0.85) * (1 - asphalt))
  const sand = Math.max(0.01, (1 - rock * 0.85) * (1 - alkali) * (1 - asphalt))

  const sum = sand + rock * (1 - asphalt) + alkali + asphalt
  out.r = sand / sum
  out.g = (rock * (1 - asphalt)) / sum
  out.b = alkali / sum
  out.a = asphalt / sum
  return out
}

export function sampleTerrainSurface(x: number, z: number): SurfaceType {
  const cell = spatialCellIndex(x, z)
  const pads = cell >= 0 ? PAD_BUCKETS[cell] : EMPTY_PADS
  for (let i = 0; i < pads.length; i++) {
    const b = pads[i]
    const dx = x - b.x
    const dz = z - b.z
    if (dx * dx + dz * dz <= b.flatRadiusSq) return 'concrete'
  }
  const road = sampleRoadProximity(x, z, _tmpMatRoad)
  if (road.roadMask > 0.45) return 'concrete'
  return 'sand'
}

/** Deterministic meandering dry riverbed / desert arroyo wash mask (`0..1`) breaking up open sand expanses. */
export function sampleDryArroyoMask(x: number, z: number): number {
  const warp1 = (fbm2(x * 0.0045 + 3.1, z * 0.0045 - 6.4) - 0.5) * 120
  const warp2 = (fbm2(x * 0.0052 - 9.2, z * 0.0052 + 4.7) - 0.5) * 95
  // Two sweeping natural drainage washes winding diagonally across the basin
  const d1 = Math.abs(x * 0.72 + z * 0.69 - 225 + warp1)
  const d2 = Math.abs(-x * 0.64 + z * 0.77 + 125 + warp2)
  const wash1 = 1 - smoothstep(6.5, 22.0, d1)
  const wash2 = 1 - smoothstep(6.0, 20.0, d2)
  return clamp01(Math.max(wash1, wash2))
}

const terrainSplatCache = new Map<number, Uint8Array>()

/**
 * Bake a crisp `size×size` (default `512×512`, `2.5m/texel`) linear world-space RGBA terrain splat map
 * covering `[-OPEN_WORLD_RIM_HALF, +OPEN_WORLD_RIM_HALF]` once per session:
 * - `R`: high-precision road profile (`0` off-road, `0.15..0.55` gravel shoulder, `0.55..0.90` asphalt, `0.90..1.0` centerline)
 * - `G`: dry desert arroyo / gravel wash channel mask (masked off base pads & roads)
 * - `B`: precomputed terrain cavity / valley Ambient Occlusion (`0.18..1.0`)
 * - `A`: Alkali cracked salt-pan (`0.42..0.76`) & shallow reflective brine pools (`0.76..1.0`)
 */
export function bakeOpenWorldTerrainSplatBytes(size = 512): Uint8Array {
  const cached = terrainSplatCache.get(size)
  if (cached) return cached
  const bytes = new Uint8Array(size * size * 4)
  const minC = -OPEN_WORLD_RIM_HALF
  const span = OPEN_WORLD_RIM_HALF * 2
  const reg = { sunstone: 0, redrock: 0, alkali: 0, ironspine: 0 }
  const road = { dist: 0, roadY: 0, roadMask: 0, gradeMask: 0 }

  for (let py = 0; py < size; py++) {
    const wz = minC + ((py + 0.5) / size) * span
    for (let px = 0; px < size; px++) {
      const wx = minC + ((px + 0.5) / size) * span
      const h = sampleTerrainHeight(wx, wz)
      sampleRegionWeights(wx, wz, reg)
      sampleRoadProximity(wx, wz, road)

      // Check base pad apron proximity
      const cell = spatialCellIndex(wx, wz)
      const pads = cell >= 0 ? PAD_BUCKETS[cell] : EMPTY_PADS
      let onPad = 0
      for (let i = 0; i < pads.length; i++) {
        const b = pads[i]
        const dx = wx - b.x
        const dz = wz - b.z
        const dSq = dx * dx + dz * dz
        if (dSq < b.matPadOuterSq) {
          onPad = Math.max(onPad, 1 - smoothstep(b.flatRadius - 2, b.matPadOuter, Math.sqrt(dSq)))
        }
      }

      // R: Exact crisp road profile at 2.5m/texel (eliminates coarse 4m–16m vertex smudge!)
      let roadProfile = 0
      if (road.dist < 10.5) {
        const halfW = 5.6
        if (road.dist < 0.9) {
          roadProfile = 0.92 + (1 - road.dist / 0.9) * 0.08
        } else if (road.dist < halfW) {
          const laneT = (road.dist - 0.9) / Math.max(0.1, halfW - 0.9)
          roadProfile = 0.88 - laneT * 0.32
        } else {
          roadProfile = (1 - smoothstep(halfW, halfW + 4.4, road.dist)) * 0.54
        }
      }
      roadProfile = clamp01(Math.max(roadProfile, onPad * 0.62))

      // G: Dry arroyo gravel/silt riverbed wash (cleared off roads & pads)
      const slope = sampleTerrainSlope(wx, wz)
      const arroyoRaw = sampleDryArroyoMask(wx, wz) * (1 - smoothstep(0.32, 0.58, slope))
      const arroyo = clamp01(arroyoRaw * (1 - Math.max(roadProfile * 1.4, onPad)))

      // B: Local curvature / valley Ambient Occlusion (grounds valleys, washes, and cliff feet!)
      const aoStep = 7.5
      const hAvg =
        (sampleTerrainHeight(wx - aoStep, wz) +
          sampleTerrainHeight(wx + aoStep, wz) +
          sampleTerrainHeight(wx, wz - aoStep) +
          sampleTerrainHeight(wx, wz + aoStep)) *
        0.25
      const curv = h - hAvg // negative in valleys/troughs, positive on crests
      const cavityAO = clamp01(0.66 + curv * 0.085 - smoothstep(0.28, 0.72, slope) * 0.14)

      // A: Alkali cracked salt pan + flat shallow reflective mineral brine pools
      let alkaliMask = 0
      if (reg.alkali > 0.2 && roadProfile < 0.48 && onPad < 0.3) {
        const flat = 1 - smoothstep(0.06, 0.26, slope)
        const poolNoise = fbm2(wx * 0.011 + 17.4, wz * 0.011 - 8.9)
        const saltBase = smoothstep(0.22, 0.62, reg.alkali) * flat
        const brine = smoothstep(0.56, 0.74, poolNoise) * smoothstep(0.45, 0.8, reg.alkali) * flat
        alkaliMask = clamp01(saltBase * 0.68 + brine * 0.32)
      }

      const o = (py * size + px) * 4
      bytes[o] = Math.round(roadProfile * 255)
      bytes[o + 1] = Math.round(arroyo * 255)
      bytes[o + 2] = Math.round(cavityAO * 255)
      bytes[o + 3] = Math.round(alkaliMask * 255)
    }
  }

  if (terrainSplatCache.size < 2) terrainSplatCache.set(size, bytes)
  return bytes
}

const topoCanvasCache = new Map<number, HTMLCanvasElement>()
const MAX_TOPO_CACHE_ENTRIES = 4

/**
 * Bake a crisp 512×512 offscreen topographic hillshade + biome + highway map canvas
 * once when Sector 06 mounts so the pan/zoom [Tab] Strategic Map and sliding corner radar
 * draw rich desert terrain relief at 1 drawImage() call per frame!
 */
export function bakeOpenWorldTopoCanvas(size = 512): HTMLCanvasElement {
  const cacheable = Number.isInteger(size) && size >= 2 && size <= 1024
  if (cacheable) {
    const cached = topoCanvasCache.get(size)
    if (cached) return cached
  }
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  const img = ctx.createImageData(size, size)
  const data = img.data
  const minX = -OPEN_WORLD_HALF
  const span = OPEN_WORLD_HALF * 2
  const sunX = -0.68
  const sunY = 0.62
  const sunZ = 0.39
  const nrm = new V()
  const mw = { r: 0, g: 0, b: 0, a: 0 }

  for (let py = 0; py < size; py++) {
    const wz = minX + (py / (size - 1)) * span
    for (let px = 0; px < size; px++) {
      const wx = minX + (px / (size - 1)) * span
      const h = sampleTerrainHeight(wx, wz)
      sampleTerrainNormal(wx, wz, nrm)
      sampleTerrainMaterialWeights(wx, wz, mw)

      // Directional desert hillshading + elevation tint
      const ndl = Math.max(0.28, Math.min(1.22, nrm.x * sunX + nrm.y * sunY + nrm.z * sunZ + 0.36))
      const elevBoost = 0.82 + Math.min(0.45, h * 0.018)

      // Tactically legible dark-slate desert topographic palette (keeps HUD symbols razor sharp!)
      let r = 56 * mw.r + 74 * mw.g + 68 * mw.b + 46 * mw.a
      let g = 46 * mw.r + 48 * mw.g + 66 * mw.b + 54 * mw.a
      let b = 36 * mw.r + 40 * mw.g + 62 * mw.b + 64 * mw.a

      // Subtle 4m topographic contour lines
      const contourDist = Math.abs(((h % 4.0) + 4.0) % 4.0 - 2.0)
      const isContour = contourDist > 1.88 && h < 36
      const contourMod = isContour ? 1.24 : 1.0

      // Slight darkening beyond playable rim cliff edge
      const rimFade = smoothstep(565, 600, Math.max(Math.abs(wx), Math.abs(wz)))

      const shade = ndl * elevBoost * contourMod * (1 - rimFade * 0.42)
      const o = (py * size + px) * 4
      data[o] = Math.max(8, Math.min(220, Math.round(r * shade)))
      data[o + 1] = Math.max(12, Math.min(220, Math.round(g * shade)))
      data[o + 2] = Math.max(18, Math.min(225, Math.round(b * shade)))
      data[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)

  // Overlay crisp highway centerlines on the pre-baked topo map
  ctx.save()
  ctx.strokeStyle = 'rgba(164, 186, 206, 0.42)'
  ctx.lineWidth = 2.6
  ctx.lineCap = 'round'
  for (const seg of OPEN_WORLD_ROADS) {
    const x1 = ((seg.ax - minX) / span) * size
    const y1 = ((seg.az - minX) / span) * size
    const x2 = ((seg.bx - minX) / span) * size
    const y2 = ((seg.bz - minX) / span) * size
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }
  ctx.restore()

  if (cacheable && topoCanvasCache.size < MAX_TOPO_CACHE_ENTRIES) {
    topoCanvasCache.set(size, canvas)
  }
  return canvas
}
