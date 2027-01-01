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
  matte,
  mesh,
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
import {
  buildFieldConsole,
  buildRaisedPlateau,
  disposeSectorObject,
  type BaseCraterStyle,
  type BotSpawnSpec,
  type MainframeVisualState,
  type PropSpawnSpec,
  type SectorInstance,
  type VipTacticalLayout,
} from './sector'

const DEFAULT_GROUPS = 0xffffffff >>> 0

const steel = metal(0x28323c, 0.36, 0.8),
  trim = metal(0x4c5864, 0.4, 0.68),
  galv = metal(0x7c868d, 0.34, 0.82),
  rebarMat = metal(0x5a3524, 0.68, 0.72),
  darkWall = polymer(0x181f27, 0.56, 0.14),
  charredMat = polymer(0x161413, 0.92, 0.08),
  crimson = polymer(0xc83824, 0.44, 0.14),
  goldTrim = metal(0xd4a438, 0.32, 0.76),
  orange = polymer(0xe65c19, 0.44, 0.14),
  yellow = polymer(0xeb9f18, 0.46, 0.12),
  vaultTile = polymer(0xc4cdd4, 0.38, 0.08),
  vaultGlass = glass(0x52c8ff, 0.3, 0.06, 1.9),
  lampGlow = lit(0xfff0cc, 2.1),
  vaultLamp = lit(0xe8f6ff, 2.2),
  archivePanelMat = lit(0x52e2ff, 1.8),
  bpLedGold = lit(0xffd25a, 1.7),
  bpLedCyan = lit(0x4ee6ff, 1.7),
  cmdDisplayMat = lit(0xff5a36, 1.7),
  exfilYellow = polymer(0xf2ba24, 0.42, 0.1)

type VaultMaterials = {
  concrete: T.MeshStandardMaterial
  darkConcrete: T.MeshStandardMaterial
  cement: T.MeshStandardMaterial
  sandstone: T.MeshStandardMaterial
  asphalt: T.MeshStandardMaterial
  rust: T.MeshStandardMaterial
  grey: T.MeshStandardMaterial
  stripes: T.MeshStandardMaterial
  rubbleDark: T.MeshStandardMaterial
  vaultFloor: T.MeshStandardMaterial
}

let _vaultMats: VaultMaterials | null = null

function getVaultMaterials(): VaultMaterials {
  if (!_vaultMats) {
    const vaultFloor = surface(0x888f96, 'slab', 5, 5)
    vaultFloor.roughness = 0.9
    vaultFloor.metalness = 0.04
    _vaultMats = {
      concrete: surface(0xc4bdb0, 'stone', 4, 2),
      darkConcrete: surface(0x6e757d, 'stone', 3, 2),
      cement: surface(0xc0b5a2, 'stone', 2, 1),
      sandstone: surface(0xcf9b6c, 'sand', 6, 3),
      asphalt: surface(0x5a6068, 'slab', 6, 6),
      rust: surface(0xc64e1c, 'paint', 1, 1),
      grey: surface(0x3f4a54, 'paint', 1, 1),
      rubbleDark: surface(0x4a4540, 'stone', 2, 2),
      vaultFloor,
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
  return _vaultMats
}

// Key Sector 03 landmarks (base shifted north to center around z = -10 so South Overlook sits ~62m away!)
export const VAULT_BASE_CENTER = new V(0, 0, -10.0)
export const VAULT_BLUEPRINT_POS = new V(-11.5, 0, -9.8)
export const VAULT_EXFIL_POS = new V(-20.0, 0, 22.5)
export const VAULT_ALT_EXFIL_POS = new V(21.0, 0, 22.5)
export const VAULT_RETURN_POS = new V(6.2, 4.2, 50.8)
export const VAULT_SPAWN_POS = new V(0, 4.2 + 0.93, 52.5)

const VAULT_BARRIERS: readonly [x: number, z: number, rot: number][] = [
  [-2.6, 5.6, 0.12],
  [2.7, 5.4, -0.14],
  [-8.6, 1.4, 0.22],
  [8.6, 1.0, -0.2],
]

const VAULT_PROPS: readonly PropSpawnSpec[] = [
  [-12.6, 4.6],
  [-12.6, 4.6, 1.22],
  [-11.3, 4.5, 0, 1],
  [10.2, 5.0],
  [9.0, 4.6, 0, 1],
  [-11.6, -1.2],
  [6.4, -1.2],
  [5.2, -1.1, 0, 1],
  [-21.2, -4.0],
  [-21.4, -5.3, 0, 1],
  [12.0, -12.8],
  [12.2, -14.2, 0, 1],
  [-6.8, -16.4],
  [-15.8, -6.2],
]

const VAULT_COVER: readonly CoverObstacle[] = [
  { id: 0, x: -2.6, z: 5.6, halfW: 1.78, halfD: 0.36, yaw: 0.12, low: true },
  { id: 1, x: 2.7, z: 5.4, halfW: 1.78, halfD: 0.36, yaw: -0.14, low: true },
  { id: 2, x: -8.6, z: 1.4, halfW: 1.78, halfD: 0.36, yaw: 0.22, low: true },
  { id: 3, x: 8.6, z: 1.0, halfW: 1.78, halfD: 0.36, yaw: -0.2, low: true },
  { id: 4, x: -12.6, z: 4.6, halfW: 0.72, halfD: 0.72, yaw: 0, low: false },
  { id: 5, x: 10.2, z: 5.0, halfW: 0.72, halfD: 0.72, yaw: 0, low: true },
  { id: 6, x: 6.4, z: -1.2, halfW: 0.72, halfD: 0.72, yaw: 0, low: true },
  { id: 7, x: -17.5, z: 2.8, halfW: 1.5, halfD: 3.5, yaw: 0, low: false },
  { id: 8, x: 14.2, z: 3.8, halfW: 3.5, halfD: 1.5, yaw: 0, low: false },
  { id: 9, x: 6.2, z: 7.2, halfW: 1.35, halfD: 1.25, yaw: 0, low: false },
  { id: 10, x: 3.2, z: -8.8, halfW: 1.7, halfD: 0.55, yaw: 0, low: true },
  { id: 11, x: -0.8, z: -12.8, halfW: 0.55, halfD: 0.55, yaw: 0, low: false },
  { id: 12, x: 6.8, z: -12.8, halfW: 0.55, halfD: 0.55, yaw: 0, low: false },
  { id: 13, x: -11.5, z: -9.8, halfW: 1.15, halfD: 0.78, yaw: 0, low: false },
  { id: 14, x: -16.8, z: -11.8, halfW: 1.25, halfD: 0.55, yaw: 0, low: true },
  { id: 15, x: -15.0, z: -15.8, halfW: 2.9, halfD: 0.85, yaw: 0, low: false },
  // Upper Command Tower (y = 3.6m, z in [-28.5, -18.0])
  { id: 16, x: -1.5, z: -23.8, halfW: 1.85, halfD: 0.6, yaw: 0, low: true, y: 3.6 },
  { id: 17, x: -6.5, z: -22.4, halfW: 0.65, halfD: 0.65, yaw: 0, low: false, y: 3.6 },
  { id: 18, x: 4.5, z: -22.4, halfW: 0.65, halfD: 0.65, yaw: 0, low: false, y: 3.6 },
  { id: 19, x: -15.5, z: -19.2, halfW: 1.8, halfD: 0.42, yaw: 0, low: true, y: 3.6 },
  { id: 20, x: 14.5, z: -20.0, halfW: 1.4, halfD: 0.45, yaw: 0, low: true, y: 3.6 },
  // Valley Approach Road & South Overlook Ridge cover (enables bounding counter-assaults up the ramp!)
  { id: 21, x: -5.8, z: 17.5, halfW: 1.6, halfD: 0.36, yaw: 0.18, low: true },
  { id: 22, x: 5.8, z: 17.2, halfW: 1.6, halfD: 0.36, yaw: -0.16, low: true },
  { id: 23, x: -11.5, z: 45.4, halfW: 4.9, halfD: 0.34, yaw: 0, low: true, y: 4.2 },
  { id: 24, x: 11.5, z: 45.4, halfW: 4.9, halfD: 0.34, yaw: 0, low: true, y: 4.2 },
]

const VAULT_INITIAL_BOTS: readonly BotSpawnSpec[] = [
  // South Security Gate & Perimeter
  { x: -5.6, z: 4.8, role: 'rifleman', postYaw: 0.45, zone: 'exterior' },
  {
    x: 5.6,
    z: 4.6,
    role: 'recon',
    patrol: [
      [5.6, 4.6],
      [9.4, 4.2],
    ],
    postYaw: -0.45,
    zone: 'exterior',
  },
  { x: -21.4, z: 0.2, role: 'recon', postYaw: 0.35, zone: 'exterior' },
  // Central Courtyard Fireteam
  {
    x: -10.6,
    z: 3.3,
    role: 'rifleman',
    patrol: [
      [-10.6, 3.3],
      [-10.4, -0.6],
    ],
    postYaw: 0.25,
    zone: 'courtyard',
  },
  {
    x: 1.4,
    z: 0.6,
    role: 'grenadier',
    patrol: [
      [1.4, 0.6],
      [6.4, 0.2],
    ],
    postYaw: 0,
    zone: 'courtyard',
  },
  // Blueprint Vault & Security Atrium
  {
    x: -14.5,
    z: -10.4,
    role: 'heavy',
    patrol: [
      [-14.5, -10.4],
      [-8.5, -10.4],
    ],
    postYaw: 0,
    zone: 'lab',
  },
  {
    x: 2.2,
    z: -13.4,
    role: 'medic',
    patrol: [
      [2.2, -13.4],
      [-7.2, -13.0],
    ],
    postYaw: 0,
    zone: 'lab',
  },
  // Upper Command Tower (y = 3.6m): Overwatch Marksman, 4-man Close-Protection Detail & VIP Chief Architect (Dr. Vance)!
  { x: -15.5, y: 3.6, z: -20.8, role: 'marksman', postYaw: 0, zone: 'command' },
  { x: -8.4, y: 3.6, z: -21.2, role: 'heavy', postYaw: 0.35, zone: 'command' },
  { x: -2.5, y: 3.6, z: -25.6, role: 'medic', postYaw: 0, zone: 'command' },
  { x: 6.4, y: 3.6, z: -20.8, role: 'heavy', postYaw: -0.45, zone: 'command' },
  { x: 13.8, y: 3.6, z: -22.0, role: 'grenadier', postYaw: -0.25, zone: 'command' },
  {
    x: -1.5,
    y: 3.6,
    z: -21.2,
    role: 'director',
    patrol: [
      [-4.2, -21.0],
      [2.2, -21.0],
    ],
    postYaw: 0,
    isHvt: true,
    zone: 'command',
  },
]

const VAULT_QRF_BOTS: readonly BotSpawnSpec[] = [
  { x: 11.4, z: 6.2, role: 'recon', zone: 'courtyard' },
  { x: 10.6, z: -7.6, role: 'rifleman', zone: 'lab' },
  { x: -21.6, z: -9.0, role: 'heavy', zone: 'lab' },
]

const VAULT_VIP_LAYOUT: VipTacticalLayout = {
  deckMinY: 2.6,
  deckMaxZ: -14.5,
  stairAlertMinY: 1.65,
  stairAlertMaxZ: -8.5,
  suiteGlassMinY: 4.2,
  suiteGlassMaxZ: -17.0,
  bunkerSpots: [
    { x: -1.5, y: 3.6, z: -25.6, low: true, coverId: 16, side: 'center' },
    { x: -8.0, y: 3.6, z: -25.4, low: false, coverId: 17, side: 'west' },
    { x: -4.8, y: 3.6, z: -25.8, low: false, side: 'west' },
    { x: 6.2, y: 3.6, z: -25.4, low: false, coverId: 18, side: 'east' },
    { x: 2.4, y: 3.6, z: -25.8, low: false, side: 'east' },
    { x: -14.8, y: 3.6, z: -24.6, low: false, side: 'west' },
    { x: -19.6, y: 3.6, z: -23.8, low: false, side: 'west' },
  ],
  chokePoints: [
    { x: 14.2, y: 3.6, z: -21.8, side: 'landing' },
    { x: 7.2, y: 3.6, z: -22.8, side: 'east' },
    { x: -9.2, y: 3.6, z: -22.8, side: 'west' },
    { x: -1.5, y: 3.6, z: -21.2, side: 'center' },
  ],
  overwatchSpots: [
    [-15.5, 3.6, -20.8],
    [-18.2, 3.6, -20.4],
    [-13.0, 3.6, -20.8],
  ],
  evacZones: [
    { id: 'sw_helipad', label: 'SW HELIPAD', pos: VAULT_EXFIL_POS.clone() },
    { id: 'se_pad', label: 'SE EVAC PAD', pos: VAULT_ALT_EXFIL_POS.clone() },
  ],
  upperRoutes: [
    {
      side: 'west',
      waypoints: [
        [-11.5, 3.6, -22.8],
        [-21.8, 3.6, -21.5],
        [-21.8, 3.6, -18.0],
        [-21.8, 0, -9.5],
      ],
    },
    {
      side: 'east',
      waypoints: [
        [9.8, 3.6, -22.8],
        [21.2, 3.6, -19.5],
        [21.2, 3.6, -11.0],
        [21.2, 0, 0.6],
      ],
    },
    {
      side: 'east',
      waypoints: [
        [9.8, 3.6, -22.8],
        [15.5, 3.6, -18.0],
        [15.2, 0, -7.6],
        [9.0, 0, -1.4],
      ],
    },
  ],
  lowerRoutes: [
    {
      evacIdx: 0,
      waypoints: [
        [-21.8, 0, -1.2],
        [-26.2, 0, 3.0],
        [-26.5, 0, 14.5],
        [-20.0, 0, 22.5],
      ],
    },
    {
      evacIdx: 0,
      waypoints: [
        [4.5, 0, 3.8],
        [0.0, 0, 9.2],
        [-8.0, 0, 15.8],
        [-20.0, 0, 22.5],
      ],
    },
    {
      evacIdx: 1,
      waypoints: [
        [19.5, 0, 2.6],
        [19.8, 0, 10.5],
        [20.5, 0, 17.5],
        [21.0, 0, 22.5],
      ],
    },
    {
      evacIdx: 1,
      waypoints: [
        [-2.0, 0, 3.8],
        [0.0, 0, 9.4],
        [9.5, 0, 16.0],
        [21.0, 0, 22.5],
      ],
    },
  ],
}

const VAULT_RUIN_SMOKE_POINTS: readonly Vec[] = [
  new V(0, -1.8, -10.0),
  new V(-6.5, -1.2, -12.5),
  new V(7.5, -0.8, -8.0),
  new V(-11.5, 0.5, -9.8),
  new V(-1.5, 0.8, -22.0),
  new V(-17.0, 0.6, 2.5),
  new V(14.5, 0.6, 3.5),
  new V(0.5, 0.4, 7.5),
]

function vaultElevation(wx: number, wz: number): number {
  // Upper Command Deck & Terraces (y = 3.6m): z in [-28.5, -18.0], x in [-23.6, 22.8]
  if (wx >= -23.6 && wx <= 22.8 && wz >= -28.5 && wz <= -18.0) return 3.6
  // West Exterior Emergency Escape Stairs (z in [-18.0, -10.5])
  if (wx >= -23.6 && wx <= -20.2 && wz > -18.0 && wz <= -10.5) {
    const t = Math.max(0, Math.min(1, (-10.5 - wz) / 7.5))
    return t * 3.6
  }
  // East Exterior Upper Catwalk landing (z in [-18.0, -10.0])
  if (wx >= 19.8 && wx <= 22.8 && wz > -18.0 && wz <= -10.0) return 3.6
  // East Interior Walkable Stairs (z in [-18.0, -8.5])
  if (wx >= 13.5 && wx <= 17.5 && wz > -18.0 && wz <= -8.5) {
    const t = Math.max(0, Math.min(1, (-8.5 - wz) / 9.5))
    return t * 3.6
  }
  // East Exterior Maintenance Stairs (z in [-10.0, -0.5])
  if (wx >= 19.8 && wx <= 22.8 && wz > -10.0 && wz <= -0.5) {
    const t = Math.max(0, Math.min(1, (-0.5 - wz) / 9.5))
    return t * 3.6
  }
  // South Overlook Staging Ridge plateau & full-width sloped approach ramp/bluff (z in [31, 60])
  if (wz >= 45.0 && Math.abs(wx) <= 24.0) return 4.2
  if (wz >= 31.0 && wz < 45.0 && Math.abs(wx) <= 24.0) {
    return ((wz - 31.0) / 14.0) * 4.2
  }
  return 0
}

function drawBlueprintScreen(c: CanvasRenderingContext2D, state: MainframeVisualState, progress: number) {
  const bg =
    state === 'complete'
      ? '#081e16'
      : state === 'uploading'
        ? '#1e1606'
        : state === 'paused'
          ? '#240b0a'
          : '#0a1420'
  const accent =
    state === 'complete'
      ? '#3cf296'
      : state === 'uploading'
        ? '#ffd25a'
        : state === 'paused'
          ? '#ff4e38'
          : '#58e8ff'
  c.fillStyle = bg
  c.fillRect(0, 0, 512, 320)
  c.strokeStyle = accent
  c.lineWidth = 6
  c.strokeRect(10, 10, 492, 300)
  c.fillStyle = accent
  c.fillRect(10, 10, 492, 52)
  c.fillStyle = '#091118'
  c.font = '900 29px "Barlow Condensed", sans-serif'
  c.textAlign = 'left'
  c.fillText('IRONSPIRE // SECRET BLUEPRINT VAULT', 24, 46)

  c.fillStyle = '#eef8ff'
  c.font = '800 40px "Barlow Condensed", sans-serif'
  const title =
    state === 'complete'
      ? 'BLUEPRINT STOLEN · +BONUS SECURED'
      : state === 'uploading'
        ? `DOWNLOADING BLUEPRINT · ${Math.round(progress * 100)}%`
        : state === 'paused'
          ? `DOWNLOAD PAUSED · ${Math.round(progress * 100)}%`
          : 'PROTOTYPE BLUEPRINT · ONLINE'
  c.fillText(title, 24, 128)

  c.fillStyle = '#a4bccb'
  c.font = '700 22px Barlow, sans-serif'
  const sub =
    state === 'complete'
      ? 'SCHEMATICS ENCRYPTED ON OPERATOR UPLINK'
      : state === 'uploading'
        ? 'HOLD VAULT TETHER · SECURITY ALERTED'
        : state === 'paused'
          ? 'RETURN INSIDE VAULT RANGE TO RESUME'
          : 'PRESS [F] TO STEAL BLUEPRINT (+BONUS)'
  c.fillText(sub, 24, 174)

  c.fillStyle = '#18242e'
  c.fillRect(24, 214, 464, 34)
  c.fillStyle = accent
  c.fillRect(28, 218, Math.round(456 * Math.max(0, Math.min(1, progress))), 26)
}

/**
 * Build a monumental, razor-smooth Forever War Nova Mega-Crater hemisphere (`46m` wide, `6.0m` deep!)
 * plus a matching watertight Rapier trimesh extending flat across the outer `46x46` floor cutout corners!
 */
function buildNovaMegaCrater(cx: number, cz: number, radius = 23.0, depth = 6.0) {
  const angSegs = 64
  const bowlRings = 28
  const rCap = (radius * radius + depth * depth) / (2 * depth)
  const yCap = rCap - depth
  const rimY = -0.016

  const buildPolar = (radii: number[], yFn: (rad: number) => number) => {
    const ringCount = radii.length
    const vertCount = ringCount * (angSegs + 1)
    const positions = new Float32Array(vertCount * 3)
    const normals = new Float32Array(vertCount * 3)
    const indices: number[] = []
    for (let r = 0; r < ringCount; r++) {
      const rad = radii[r]
      const wy = yFn(rad)
      for (let aIdx = 0; aIdx <= angSegs; aIdx++) {
        const a = (aIdx / angSegs) * Math.PI * 2
        const dx = Math.cos(a) * rad
        const dz = Math.sin(a) * rad
        const vIdx = r * (angSegs + 1) + aIdx
        positions[vIdx * 3] = cx + dx
        positions[vIdx * 3 + 1] = wy
        positions[vIdx * 3 + 2] = cz + dz
        if (rad <= radius + 0.08) {
          const nx = -dx
          const ny = yCap + rimY - wy
          const nz = -dz
          const inv = 1 / Math.hypot(nx, ny, nz)
          normals[vIdx * 3] = nx * inv
          normals[vIdx * 3 + 1] = ny * inv
          normals[vIdx * 3 + 2] = nz * inv
        } else {
          normals[vIdx * 3] = 0
          normals[vIdx * 3 + 1] = 1
          normals[vIdx * 3 + 2] = 0
        }
      }
    }
    for (let r = 0; r < ringCount - 1; r++) {
      for (let aIdx = 0; aIdx < angSegs; aIdx++) {
        const i0 = r * (angSegs + 1) + aIdx
        const i1 = i0 + 1
        const i2 = (r + 1) * (angSegs + 1) + aIdx
        const i3 = i2 + 1
        indices.push(i0, i1, i2, i1, i3, i2)
      }
    }
    return { positions, normals, indices: new Uint32Array(indices) }
  }

  const visRadii: number[] = []
  for (let i = 0; i <= bowlRings; i++) {
    const frac = i / bowlRings
    visRadii.push(radius * Math.pow(frac, 0.88))
  }
  visRadii.push(radius + 0.08)

  const yBowl = (rad: number) =>
    rad >= radius ? rimY : yCap - Math.sqrt(Math.max(0, rCap * rCap - rad * rad)) + rimY

  const vis = buildPolar(visRadii, yBowl)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(vis.positions, 3))
  geo.setAttribute('normal', new T.BufferAttribute(vis.normals, 3))
  geo.setIndex(new T.BufferAttribute(vis.indices, 1))
  geo.computeBoundingSphere()

  // Physics mesh adds a flat collar ring out to r = 34m so all 4 corners of the 46x46 floor cutout are solid!
  const physRadii = [...visRadii.slice(0, -1), radius, 34.0]
  const phys = buildPolar(physRadii, yBowl)

  return {
    geo,
    vertices: phys.positions,
    indices: phys.indices,
  }
}

export function vault(
  scene: T.Scene,
  world: R.World,
  onCraterGround?: (active: boolean, cx?: number, cz?: number, radius?: number) => void,
  accentLights?: readonly T.PointLight[],
): SectorInstance {
  const { concrete, darkConcrete, cement, sandstone, asphalt, rust, grey, stripes, rubbleDark, vaultFloor } =
    getVaultMaterials()

  const root = group(scene)
  const staticWorld = group(root) // Overlook ridge, canyon pads, outer boundary fence (always intact)
  const compoundSlabsGroup = group(root) // Carvable ground tarmac & concrete foundation slabs (visible in intact & JDAM ruins!)
  const intactRoot = group(root) // Fortified Ironspire Base superstructure (hidden & disabled once cratered!)
  const intactStatic = group(intactRoot)
  const ruinsRoot = group(root) // Outer shattered structural perimeter ruins framing dynamic HE blast craters!
  ruinsRoot.visible = false
  const novaRuinsRoot = group(root) // Colossal smooth Forever War obsidian hemisphere (enabled on craterBase('nova')!)
  novaRuinsRoot.visible = false

  const rng = random(9371)
  const permanentColliders: R.Collider[] = []
  const intactColliders: R.Collider[] = []
  const intactColliderHandles = new Set<number>()
  const ruinsColliders: R.Collider[] = []
  const novaRuinsColliders: R.Collider[] = []
  const carvableBoxes: CarvableBoxSpec[] = []
  const navObstacles: StaticBox[] = []
  const ownedGeos: T.BufferGeometry[] = []
  const ownedMats: T.Material[] = []

  const addCollider = (bucket: R.Collider[], desc: R.ColliderDesc, startEnabled = true): R.Collider => {
    const col = world.createCollider(desc)
    if (!startEnabled) {
      col.setCollisionGroups(0)
      col.setSolverGroups(0)
      col.setEnabled(false)
    }
    bucket.push(col)
    if (bucket === intactColliders) intactColliderHandles.add(col.handle)
    return col
  }

  const solidIn = (
    bucket: R.Collider[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    startEnabled = true,
    flags?: { isFloor?: boolean; indestructible?: boolean },
  ) => {
    const col = addCollider(
      bucket,
      R.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(x, y, z)
        .setRotation(new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw)),
      startEnabled,
    )
    if (bucket !== ruinsColliders && bucket !== novaRuinsColliders) {
      carvableBoxes.push({
        collider: col,
        x,
        y,
        z,
        w,
        h,
        d,
        yaw,
        isBase: bucket === intactColliders,
        ...flags,
      })
    }
    return col
  }

  const visualStruct = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    opts?: {
      isBase?: boolean
      structureMaterial?: 'concrete' | 'metal'
      attachedObjects?: readonly T.Object3D[]
    },
  ) => {
    carvableBoxes.push({
      x,
      y,
      z,
      w,
      h,
      d,
      yaw: 0,
      isBase: opts?.isBase ?? true,
      visualOnly: true,
      structureMaterial: opts?.structureMaterial ?? 'metal',
      attachedObjects: opts?.attachedObjects,
    })
  }

  function intactWall(
    c: Paint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    addNav = true,
    yaw = 0,
  ) {
    solidIn(intactColliders, x, y, z, w, h, d, yaw, true)
    const m = box(intactStatic, c, x, y, z, w, h, d)
    if (yaw) m.rotation.y = yaw
    if (addNav) {
      navObstacles.push({
        x,
        z,
        halfW: w / 2,
        halfD: d / 2,
        yaw,
        height: h,
        minY: Math.max(0, y - h / 2),
      })
    }
    return m
  }

  function permWall(
    c: Paint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    addNav = false,
    yaw = 0,
  ) {
    solidIn(permanentColliders, x, y, z, w, h, d, yaw, true)
    const m = box(staticWorld, c, x, y, z, w, h, d)
    if (yaw) m.rotation.y = yaw
    if (addNav) {
      navObstacles.push({
        x,
        z,
        halfW: w / 2,
        halfD: d / 2,
        yaw,
        height: h,
        minY: Math.max(0, y - h / 2),
      })
    }
    return m
  }

  function rail(parent: T.Group, x: number, y: number, z: number, w: number, dir = 0) {
    const a = group(parent, x, y, z)
    a.rotation.y = dir
    const posts = Math.max(2, Math.ceil(w / 2))
    for (let i = 0; i <= posts; i++) box(a, steel, (i * w) / posts - w / 2, 0.52, 0, 0.06, 1.04, 0.06)
    for (const h of [0.5, 1.02]) box(a, h === 0.5 ? steel : yellow, 0, h, 0, w, 0.06, 0.06)
  }

  function freight(x: number, y: number, z: number, turn: boolean, c: Paint) {
    const p = group(intactStatic, x, y, z)
    if (turn) p.rotation.y = Math.PI / 2
    const w = turn ? 3 : 7
    const d = turn ? 7 : 3
    solidIn(intactColliders, x, y + 1.45, z, w, 2.9, d, 0, true)
    carvableBoxes[carvableBoxes.length - 1].structureMaterial = 'metal'
    carvableBoxes[carvableBoxes.length - 1].collapsePad = 0.24
    navObstacles.push({ x, z, halfW: w / 2, halfD: d / 2, yaw: 0, height: 2.9, minY: y })
    box(p, c, 0, 1.45, 0, 6.98, 2.84, 2.87)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 24; i++) box(p, c, -3.28 + i * 0.284, 1.43, s * 1.45, 0.155, 2.61, 0.102)
      for (const h of [0.095, 2.81]) box(p, c, 0, h, s * 1.461, 7.06, 0.19, 0.16)
      for (const dd of [-1, 1]) {
        box(p, c, dd * 3.43, 1.42, s * 1.46, 0.17, 2.9, 0.17)
        box(p, steel, dd * 3.51, 1.45, s * 0.682, 0.06, 2.68, 1.34)
        for (const k of [0.26, 1.05]) cylinder(p, galv, dd * 3.61, 1.45, s * k, 0.04, 2.62)
      }
    }
    label(p, 'IS  VLT  03', '#f2e8cf', 2.4, 2.24, 1.512, 1.15, 0.2)
    box(p, yellow, 2.88, 0.62, 1.51, 0.38, 0.35, 0.018)
    if (y === 0) shadow(p, 0, 0, 10.6, 5.4)
  }

  // ============================================================================
  // 1. PERMANENT TERRAIN: Ground Colliders (4 outer aprons + 1 removable center slab under crater!),
  //    Tactical Canyon Boundary Fence, Elevated Safe South Overlook Ridge, & Dual Extraction Pads!
  // ============================================================================
  // 4 permanent desert floor slabs leaving a clean 46m x 46m window around VAULT_BASE_CENTER (0, -10) -> x in [-23, 23], z in [-33, 13]
  solidIn(permanentColliders, 0, -0.25, 46.5, 140, 0.5, 67, 0, true, { isFloor: true }) // South half (z in [13, 80])
  solidIn(permanentColliders, 0, -0.25, -56.5, 140, 0.5, 47, 0, true, { isFloor: true }) // North half (z in [-80, -33])
  solidIn(permanentColliders, -46.5, -0.25, -10, 47, 0.5, 46, 0, true, { isFloor: true }) // West flank (x in [-70, -23], z in [-33, 13])
  solidIn(permanentColliders, 46.5, -0.25, -10, 47, 0.5, 46, 0, true, { isFloor: true }) // East flank (x in [23, 70], z in [-33, 13])
  // Center compound floor slab: stays LIVE & carvable by WorldDestructionSystem during JDAM HE cratering
  // (only disabled when craterBase('nova') opens the colossal 46m obsidian hemisphere!)
  const centerFloorCollider = world.createCollider(
    R.ColliderDesc.cuboid(46.4 / 2, 0.5 / 2, 46.4 / 2).setTranslation(0, -0.25, -10),
  )
  carvableBoxes.push({
    collider: centerFloorCollider,
    x: 0,
    y: -0.25,
    z: -10,
    w: 46.4,
    h: 0.5,
    d: 46.4,
    yaw: 0,
    isBase: true,
    isFloor: true,
  })

  // Outer canyon tactical boundary fence (x = +/-42, z in [-40, 61])
  solidIn(permanentColliders, 0, 3.0, -40.2, 85, 6.0, 0.6, 0, true, { indestructible: true })
  solidIn(permanentColliders, 0, 5.5, 61.0, 85, 9.0, 0.6, 0, true, { indestructible: true })
  solidIn(permanentColliders, -42.2, 3.5, 10.5, 0.6, 8.0, 102, 0, true, { indestructible: true })
  solidIn(permanentColliders, 42.2, 3.5, 10.5, 0.6, 8.0, 102, 0, true, { indestructible: true })
  for (let i = -10; i <= 10; i++) {
    const px = i * 4
    box(staticWorld, steel, px, 1.25, -39.8, 0.1, 2.5, 0.1)
    box(staticWorld, steel, px, 5.45, 60.6, 0.1, 2.5, 0.1)
  }
  for (let z = -38; z <= 58; z += 4) {
    for (const s of [-1, 1]) box(staticWorld, steel, s * 41.8, 1.25, z, 0.1, 2.5, 0.1)
  }

  // SAFE ELEVATED SOUTH OVERLOOK RIDGE (z in [45, 60.5], y = 4.2m — 62m from Base Center!)
  buildRaisedPlateau({
    parent: root,
    world,
    material: sandstone,
    cx: 0,
    cz: 52.8,
    w: 52.0,
    d: 15.6,
    h: 4.2,
    permanentColliders,
    carvableBoxes,
    ownedGeos,
  })
  // Smooth concrete staging pad atop overlook ridge (carveFloorOnly matching y = 4.2m plateau)
  const overlookFloors = group(root)
  box(overlookFloors, asphalt, 0, 4.2 - 0.002, 51.2, 18.0, 0.044, 10.4).castShadow = false
  for (const s of [-1, 1]) {
    box(overlookFloors, yellow, s * 8.6, 4.222, 51.2, 0.12, 0.01, 10.2).castShadow = false
  }
  bake(overlookFloors)
  overlookFloors.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.carveFloorOnly = true
  })
  freezeStatic(overlookFloors)
  // Low tactical observation sandbag/concrete parapet along the overlook cliff edge (open central rampway x in [-6, 6]!)
  permWall(cement, -11.5, 4.74, 45.4, 9.8, 1.08, 0.68, true)
  permWall(cement, 11.5, 4.74, 45.4, 9.8, 1.08, 0.68, true)
  decal(staticWorld, stripes, -11.5, 5.14, 45.76, 9.2, 0.18)
  decal(staticWorld, stripes, 11.5, 5.14, 45.76, 9.2, 0.18)
  label(staticWorld, 'OVERLOOK  03', '#ffd27a', -11.5, 4.78, 45.76, 4.4, 0.44)
  label(staticWorld, 'STRIKE  SAFE', '#7ef8c2', 11.5, 4.78, 45.76, 4.4, 0.44)

  // Silky-smooth walkable sloped canyon road descending from Overlook Ridge (z=45, y=4.2) -> Valley Floor (z=31, y=0)
  // Built in dedicated noCarve group so explosions on the sloped road/bluffs leave scorch decals without hollow box holes!
  const noCarveTerrain = group(root)
  const rampLen = Math.hypot(14.0, 4.2)
  const rampTheta = Math.atan2(4.2, 14.0)
  const rampThick = 0.9
  const rampCy = 2.1 - rampThick * 0.5 * Math.cos(rampTheta)
  const rampCz = 38.0 + rampThick * 0.5 * Math.sin(rampTheta)
  const rampQuat = new T.Quaternion().setFromAxisAngle(new V(1, 0, 0), -rampTheta)
  addCollider(
    permanentColliders,
    R.ColliderDesc.cuboid(10.0 / 2, rampThick / 2, rampLen / 2)
      .setTranslation(0, rampCy, rampCz)
      .setRotation(rampQuat),
    true,
  )
  const rampMesh = box(noCarveTerrain, asphalt, 0, rampCy, rampCz, 10.2, rampThick, rampLen)
  rampMesh.rotation.x = -rampTheta
  // Flanking sloped sandstone cliff aprons beside the ramp so the bluff merges organically into the valley
  for (const s of [-1, 1]) {
    const bluffW = 19.0
    const bluffX = s * (5.0 + bluffW * 0.5)
    addCollider(
      permanentColliders,
      R.ColliderDesc.cuboid(bluffW / 2, rampThick / 2, rampLen / 2)
        .setTranslation(bluffX, rampCy - 0.06, rampCz)
        .setRotation(rampQuat),
      true,
    )
    const bluff = box(noCarveTerrain, sandstone, bluffX, rampCy - 0.06, rampCz, bluffW, rampThick, rampLen)
    bluff.rotation.x = -rampTheta
    // Solid fill skirt beneath sloped bluff
    box(noCarveTerrain, sandstone, bluffX, 1.0, 42.5, bluffW, 2.0, 5.2)
  }
  bake(noCarveTerrain)
  noCarveTerrain.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.noCarve = true
  })
  freezeStatic(noCarveTerrain)

  // Valley approach tarmac: permanent south stretch (z in [13.8, 31.0]) + carvable compound slabs (z in [-28.5, 13.8])
  // Embedded down to y = -0.024 (below desert -0.018 & crater rim -0.016) so craters never expose floating underside slits!
  box(staticWorld, asphalt, 0, -0.002, 22.4, 10.2, 0.044, 17.2)
  for (const s of [-1, 1]) {
    box(staticWorld, yellow, s * 4.6, 0.024, 22.4, 0.1, 0.008, 17.0).castShadow = false
  }
  // Compound floor slabs live in `compoundSlabsGroup` (carved live by HE craters in BOTH intact & JDAM ruins!)
  box(compoundSlabsGroup, asphalt, 0, -0.002, 10.9, 10.2, 0.044, 5.8).castShadow = false
  for (const s of [-1, 1]) {
    box(compoundSlabsGroup, yellow, s * 4.6, 0.024, 10.9, 0.1, 0.008, 5.6).castShadow = false
  }
  box(compoundSlabsGroup, asphalt, 0, -0.002, 2.5, 12.5, 0.044, 11.0).castShadow = false
  box(compoundSlabsGroup, vaultFloor, -12.25, 0.003, -10.5, 15.5, 0.054, 15.0).castShadow = false // Blueprint Vault concrete slab
  box(compoundSlabsGroup, cement, 3.25, 0.0, -10.5, 15.5, 0.048, 15.0).castShadow = false // Atrium & East Wing floor
  box(compoundSlabsGroup, darkConcrete, -0.4, -0.004, -23.25, 45.6, 0.044, 10.4).castShadow = false // Command Tower foundation slab
  bake(compoundSlabsGroup)
  freezeStatic(compoundSlabsGroup)
  permWall(cement, -5.8, 0.58, 17.5, 3.2, 1.16, 0.72, true, 0.18)
  permWall(cement, 5.8, 0.58, 17.2, 3.2, 1.16, 0.72, true, -0.16)
  // Checkpoint blast wall is part of the intact base perimeter so the Air Strike levels it cleanly too!
  intactWall(darkConcrete, 0, 1.05, 11.4, 5.8, 2.1, 0.65, true)
  decal(intactStatic, stripes, 0, 1.88, 11.74, 5.6, 0.24)
  label(intactStatic, 'IRONSPIRE  CP', '#f0e8d4', 0, 1.15, 11.74, 4.1, 0.46)

  // Return / Sector Dispatch Console right on the Overlook Staging Ridge!
  const returnConsole = buildFieldConsole(
    root,
    VAULT_RETURN_POS.x,
    VAULT_RETURN_POS.y,
    VAULT_RETURN_POS.z,
    -Math.PI * 0.72,
    'SECTOR DISPATCH',
    'SWITCH SECTOR / SANDBOX',
    '#66e2ff',
    0x4ee6ff,
  )
  solidIn(
    permanentColliders,
    VAULT_RETURN_POS.x,
    VAULT_RETURN_POS.y + 0.75,
    VAULT_RETURN_POS.z,
    0.92,
    1.5,
    0.72,
    -Math.PI * 0.72,
    true,
    { indestructible: true },
  )
  navObstacles.push({
    x: VAULT_RETURN_POS.x,
    z: VAULT_RETURN_POS.z,
    halfW: 0.55,
    halfD: 0.45,
    yaw: -Math.PI * 0.72,
    height: 1.5,
    minY: VAULT_RETURN_POS.y,
  })

  // SW Extraction Helipad at (-20.0, 0, 22.5) — safe outside blast crater so extraction works after both routes!
  const exfilGroup = group(root, VAULT_EXFIL_POS.x, 0, VAULT_EXFIL_POS.z)
  const exfilStatic = group(exfilGroup)
  box(exfilStatic, asphalt, 0, 0.008, 0, 8.2, 0.064, 8.2).castShadow = false
  box(exfilStatic, steel, 0, 0.03, 0, 8.4, 0.03, 0.16).castShadow = false
  box(exfilStatic, exfilYellow, -1.35, 0.046, 0, 0.42, 0.012, 3.4).castShadow = false
  box(exfilStatic, exfilYellow, 1.35, 0.046, 0, 0.42, 0.012, 3.4).castShadow = false
  box(exfilStatic, exfilYellow, 0, 0.046, 0, 2.7, 0.012, 0.42).castShadow = false
  const exfilRingMat = new T.MeshBasicMaterial({
    color: 0x3cf296,
    transparent: true,
    opacity: 0.14,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    toneMapped: false,
  })
  exfilRingMat.userData.carveInPlace = true
  const exfilRing = new T.Mesh(new T.RingGeometry(3.15, 3.55, 36), exfilRingMat)
  exfilRing.rotation.x = -Math.PI / 2
  exfilRing.position.y = 0.052
  exfilGroup.add(exfilRing)
  const exfilBeamMat = new T.MeshBasicMaterial({
    color: 0x3cf296,
    transparent: true,
    opacity: 0.0,
    side: T.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  })
  const exfilBeam = new T.Mesh(new T.CylinderGeometry(0.18, 1.35, 13, 18, 1, true), exfilBeamMat)
  exfilBeam.position.y = 6.5
  exfilBeam.visible = false
  exfilBeam.userData.noCarve = true
  exfilGroup.add(exfilBeam)
  const exfilCornerLights: T.MeshBasicMaterial[] = []
  for (const sx of [-3.7, 3.7]) {
    for (const sz of [-3.7, 3.7]) {
      box(exfilStatic, steel, sx, 0.12, sz, 0.34, 0.24, 0.34)
      const lm = lit(0x284038, 0.9)
      lm.userData.carveInPlace = true
      exfilCornerLights.push(lm)
      box(exfilGroup, lm, sx, 0.27, sz, 0.2, 0.08, 0.2)
    }
  }
  bake(exfilStatic)
  freezeStatic(exfilStatic)

  // Secondary SE Armored VIP Evac Pad at (21.0, 0, 22.5)
  const altExfilGroup = group(root, VAULT_ALT_EXFIL_POS.x, 0, VAULT_ALT_EXFIL_POS.z)
  const altExfilStatic = group(altExfilGroup)
  box(altExfilStatic, asphalt, 0, 0.008, 0, 8.2, 0.064, 8.2).castShadow = false
  box(altExfilStatic, steel, 0, 0.03, 0, 8.4, 0.03, 0.16).castShadow = false
  box(altExfilStatic, orange, -1.2, 0.046, 0, 0.42, 0.012, 3.2).castShadow = false
  box(altExfilStatic, orange, 0.15, 0.046, -1.4, 2.7, 0.012, 0.4).castShadow = false
  box(altExfilStatic, orange, -0.05, 0.046, 0, 2.3, 0.012, 0.38).castShadow = false
  box(altExfilStatic, orange, 0.15, 0.046, 1.4, 2.7, 0.012, 0.4).castShadow = false
  const altRingMat = new T.MeshBasicMaterial({
    color: 0xff5a28,
    transparent: true,
    opacity: 0.14,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    toneMapped: false,
  })
  altRingMat.userData.carveInPlace = true
  const altRing = new T.Mesh(new T.RingGeometry(3.15, 3.55, 36), altRingMat)
  altRing.rotation.x = -Math.PI / 2
  altRing.position.y = 0.052
  altExfilGroup.add(altRing)
  const altBeamMat = new T.MeshBasicMaterial({
    color: 0xff5a28,
    transparent: true,
    opacity: 0.0,
    side: T.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  })
  const altBeam = new T.Mesh(new T.CylinderGeometry(0.18, 1.35, 13, 18, 1, true), altBeamMat)
  altBeam.position.y = 6.5
  altBeam.visible = false
  altBeam.userData.noCarve = true
  altExfilGroup.add(altBeam)
  const altCornerLights: T.MeshBasicMaterial[] = []
  for (const sx of [-3.7, 3.7]) {
    for (const sz of [-3.7, 3.7]) {
      box(altExfilStatic, steel, sx, 0.12, sz, 0.34, 0.24, 0.34)
      const lm = lit(0x3a2822, 0.9)
      lm.userData.carveInPlace = true
      altCornerLights.push(lm)
      box(altExfilGroup, lm, sx, 0.27, sz, 0.2, 0.08, 0.2)
    }
  }
  bake(altExfilStatic)
  freezeStatic(altExfilStatic)

  // Subtle desert pebbles outside the compound
  for (let i = 0; i < 85; i++) {
    const x = (rng() - 0.5) * 76
    const z = -34 + rng() * 76
    if (Math.abs(x) < 25 && z > -30 && z < 10) continue
    if (Math.abs(x) < 6 && z > 8) continue
    if (z > 43) continue
    const r = 0.16 + rng() * 0.36
    const pebble = cylinder(staticWorld, fabric(0xb68156, 0.94), x, 0.005, z, r, 0.008, 7)
    pebble.scale.z = 0.24
    pebble.castShadow = false
  }
  bake(staticWorld)
  freezeStatic(staticWorld)

  // ============================================================================
  // 2. INTACT IRONSPIRE FORTRESS BASE (x in [-24, 24], z in [-28, 8], centered at (0, 0, -10))
  // ============================================================================
  // South Perimeter Wall (z = 8.0) with 9m Main Gate + 5m SE Evac Gate
  intactWall(concrete, -14.25, 1.7, 8.0, 19.5, 3.4, 0.6)
  intactWall(concrete, 10.5, 1.7, 8.0, 12.0, 3.4, 0.6)
  intactWall(concrete, 22.75, 1.7, 8.0, 2.5, 3.4, 0.6)
  intactWall(darkConcrete, 19.0, 3.95, 8.0, 5.6, 0.95, 0.74, false)
  decal(intactStatic, stripes, 19.0, 3.55, 8.39, 5.2, 0.18)
  label(intactStatic, 'EVAC  GATE  03', '#f2d9b0', 19.0, 3.98, 8.39, 4.4, 0.44)

  // Armored Main Gate Gantry & Security Booth
  intactWall(darkConcrete, 0, 4.35, 8.0, 11.2, 1.4, 0.95, false)
  for (const s of [-1, 1]) {
    intactWall(steel, s * 4.85, 2.45, 8.0, 0.65, 4.9, 0.95)
    box(intactStatic, crimson, s * 4.85, 1.0, 8.49, 0.56, 2.0, 0.05)
  }
  label(intactStatic, 'IRONSPIRE  03', '#ffe8be', 0, 4.42, 8.5, 8.4, 0.88)
  decal(intactStatic, stripes, 0, 3.74, 8.5, 9.2, 0.24)
  intactWall(darkConcrete, 6.2, 1.45, 6.8, 2.7, 2.9, 2.5)
  box(intactStatic, steel, 6.2, 2.96, 6.8, 3.0, 0.16, 2.8)
  box(intactStatic, lampGlow, 6.2, 2.86, 8.08, 1.6, 0.08, 0.06)

  // Twin Iconic Perimeter Corner Security Watchtowers (dramatic silhouette from the Overlook Ridge!)
  for (const s of [-1, 1]) {
    const tx = s * 22.4
    const tz = 6.8
    intactWall(darkConcrete, tx, 3.2, tz, 3.2, 6.4, 3.2, false)
    box(intactStatic, steel, tx, 6.55, tz, 3.8, 0.25, 3.8)
    box(intactStatic, darkWall, tx, 7.65, tz, 3.2, 2.0, 3.2)
    box(intactStatic, crimson, tx, 6.72, tz + 1.64, 3.2, 0.36, 0.06)
    box(intactStatic, vaultGlass, tx, 7.75, tz + 1.62, 2.4, 0.95, 0.06)
    box(intactStatic, steel, tx, 8.8, tz, 3.9, 0.24, 3.9)
    cylinder(intactStatic, galv, tx, 10.1, tz, 0.07, 2.4, 8)
    // Track elevated cab + antenna + floodlight rack in structural collapse graph so blasting the base collapses the tower top!
    visualStruct(tx, 8.85, tz, 4.1, 5.0, 4.1, { structureMaterial: 'metal' })
  }

  // West, East & North Perimeter Walls
  intactWall(concrete, -24.0, 1.7, 5.25, 0.6, 3.4, 5.5)
  intactWall(concrete, -24.0, 1.7, -15.75, 0.6, 3.4, 26.5)
  intactWall(concrete, 24.0, 1.35, 3.0, 0.6, 2.7, 10.0)
  intactWall(concrete, 24.0, 1.7, -15.0, 0.6, 3.4, 28.0)
  intactWall(grey, 25.3, 0.65, 2.0, 1.4, 1.3, 1.4, false) // Parkour entry step crate
  intactWall(concrete, 0, 3.7, -29.0, 48.8, 7.4, 0.65, false)

  // Courtyard Shipping Containers & Floodlight Masts
  freight(-17.5, 0, 2.8, true, grey)
  freight(14.2, 0, 3.8, false, rust)
  for (const [fx, fz] of [
    [-22.5, 6.8],
    [22.5, 6.8],
  ]) {
    box(intactStatic, steel, fx, 9.1, fz + 1.5, 2.2, 0.9, 0.32)
    visualStruct(fx, 9.1, fz + 1.5, 2.4, 1.0, 1.0, { structureMaterial: 'metal' })
  }

  // Ground-Floor Blueprint Vault & Atrium Facades (z = -3.0)
  intactWall(darkConcrete, -12.25, 0.52, -3.0, 15.5, 1.04, 0.42)
  intactWall(darkConcrete, -12.25, 3.28, -3.0, 15.5, 0.76, 0.46, false)
  for (const px of [-20.0, -16.8, -14.0, -11.2, -8.4, -5.6, -4.5]) {
    box(intactStatic, steel, px, 2.0, -3.0, 0.24, 2.0, 0.46)
    visualStruct(px, 2.0, -3.0, 0.28, 2.06, 0.5, { structureMaterial: 'metal' })
  }
  label(intactStatic, 'VAULT  //  BLUEPRINT', '#ffd668', -12.25, 3.3, -2.75, 5.4, 0.48)

  // Central Atrium Entrance (z = -3.0, wide doorway x in [-2.1, 2.1])
  intactWall(concrete, -3.3, 1.8, -3.0, 2.4, 3.6, 0.45)
  intactWall(concrete, 3.3, 1.8, -3.0, 2.4, 3.6, 0.45)
  intactWall(darkConcrete, 0, 3.25, -3.0, 4.4, 0.72, 0.52, false)
  label(intactStatic, 'R&D  ATRIUM', '#f0e8d4', 0, 3.26, -2.72, 3.5, 0.44)

  // East Power Wing Facade
  intactWall(concrete, 5.95, 1.8, -3.0, 2.9, 3.6, 0.45)
  intactWall(concrete, 15.05, 1.8, -3.0, 8.9, 3.6, 0.45)
  intactWall(darkConcrete, 9.0, 3.25, -3.0, 3.4, 0.72, 0.48, false)
  decal(intactStatic, stripes, 9.0, 2.94, -2.74, 3.2, 0.16)

  // West Facility Wall (x = -20.0, doorway z in [-10.6, -7.4])
  intactWall(concrete, -20.0, 1.8, -5.2, 0.45, 3.6, 4.4)
  intactWall(concrete, -20.0, 1.8, -14.3, 0.45, 3.6, 7.4)
  intactWall(darkConcrete, -20.0, 3.25, -9.0, 0.5, 0.72, 3.4, false)
  box(intactStatic, crimson, -20.25, 1.4, -10.75, 0.08, 2.8, 0.24)
  box(intactStatic, crimson, -20.25, 1.4, -7.25, 0.08, 2.8, 0.24)

  // Interior Partitions
  intactWall(darkConcrete, -4.5, 1.8, -16.3, 0.36, 3.6, 3.4)
  intactWall(darkConcrete, -4.5, 0.52, -7.2, 0.36, 1.04, 8.4)
  intactWall(darkConcrete, -4.5, 3.28, -7.2, 0.38, 0.76, 8.4, false)
  intactWall(darkConcrete, -4.5, 3.28, -13.0, 0.38, 0.76, 3.4, false)
  intactWall(concrete, 11.0, 1.8, -4.4, 0.4, 3.6, 2.8)
  intactWall(concrete, 11.0, 1.8, -14.3, 0.4, 3.6, 7.4)
  intactWall(darkConcrete, 11.0, 3.25, -8.2, 0.44, 0.72, 5.0, false)
  intactWall(concrete, 19.5, 1.8, -10.5, 0.45, 3.6, 15.0)

  // Skylight roof beams
  for (const bz of [-16.5, -12.0, -7.5, -3.4]) {
    box(intactStatic, steel, -4.5, 3.62, bz, 31.0, 0.18, 0.24)
    box(intactStatic, vaultLamp, -12.0, 3.5, bz, 4.8, 0.06, 0.16)
    box(intactStatic, vaultLamp, 3.0, 3.5, bz, 4.8, 0.06, 0.16)
    // Register Vault & Atrium beam spans so losing wall support collapses overhead beams & light bars cleanly!
    visualStruct(-12.25, 3.59, bz, 15.7, 0.34, 0.32, { structureMaterial: 'metal' })
    visualStruct(3.25, 3.59, bz, 15.7, 0.34, 0.32, { structureMaterial: 'metal' })
  }

  // Interior Atrium Desk, Pillars & Vault Workbench
  intactWall(darkWall, 3.2, 0.56, -8.8, 3.4, 1.12, 1.05)
  box(intactStatic, trim, 3.2, 1.14, -8.8, 3.55, 0.08, 1.15)
  intactWall(darkConcrete, -0.8, 1.8, -12.8, 1.0, 3.6, 1.0)
  intactWall(darkConcrete, 6.8, 1.8, -12.8, 1.0, 3.6, 1.0)
  intactWall(steel, -16.8, 0.52, -11.8, 2.5, 1.04, 1.05)
  box(intactStatic, vaultTile, -16.8, 1.06, -11.8, 2.6, 0.08, 1.12)

  // Armored Vault Blueprint Archive Bank along north vault wall (-15.0, -15.8)
  solidIn(intactColliders, -15.0, 1.5, -15.8, 6.0, 3.0, 1.7, 0, true)
  navObstacles.push({ x: -15.0, z: -15.8, halfW: 3.0, halfD: 0.9, yaw: 0, height: 3.0 })
  for (let i = 0; i < 3; i++) {
    const px = -17.4 + i * 2.4
    const pz = -15.8
    box(intactStatic, darkWall, px, 1.45, pz, 1.5, 2.9, 1.35, 0.04)
    box(intactStatic, goldTrim, px, 2.94, pz, 1.58, 0.12, 1.42)
    box(intactStatic, archivePanelMat, px, 1.6, pz + 0.69, 0.95, 1.6, 0.04)
  }

  // PRIMARY OBJECTIVE A: Secret Blueprint Terminal with Rotating 3D Holographic Prototype Schematic!
  const bpGroup = group(intactRoot, VAULT_BLUEPRINT_POS.x, 0, VAULT_BLUEPRINT_POS.z)
  solidIn(intactColliders, VAULT_BLUEPRINT_POS.x, 1.1, VAULT_BLUEPRINT_POS.z, 2.25, 2.2, 1.45, 0, true, {
    indestructible: true,
  })
  navObstacles.push({
    x: VAULT_BLUEPRINT_POS.x,
    z: VAULT_BLUEPRINT_POS.z,
    halfW: 1.15,
    halfD: 0.78,
    yaw: 0,
    height: 2.2,
  })
  const bpStatic = group(bpGroup)
  for (const s of [-1, 1]) {
    box(bpStatic, darkWall, s * 0.84, 1.08, -0.1, 0.56, 2.16, 1.1, 0.03)
    box(bpStatic, goldTrim, s * 0.84, 2.2, -0.1, 0.62, 0.09, 1.16)
    for (let r = 0; r < 6; r++) {
      box(bpStatic, r % 2 === 0 ? bpLedGold : bpLedCyan, s * 0.84, 0.5 + r * 0.26, 0.46, 0.36, 0.04, 0.02)
    }
  }
  box(bpStatic, steel, 0, 0.48, 0.08, 1.16, 0.96, 1.18, 0.03)
  box(bpStatic, darkWall, 0, 1.38, -0.05, 1.18, 0.78, 0.16, 0.03)
  bake(bpStatic)
  freezeStatic(bpStatic)
  // Protect indestructible Blueprint objective pedestal from partial visual carving (base cratering still hides intactRoot cleanly!)
  bpStatic.traverse((o) => {
    o.userData.noCarve = true
  })
  const mfCanvas = document.createElement('canvas')
  mfCanvas.width = 512
  mfCanvas.height = 320
  const mfCtx = mfCanvas.getContext('2d')!
  drawBlueprintScreen(mfCtx, 'idle', 0)
  const mfTex = new T.CanvasTexture(mfCanvas)
  mfTex.colorSpace = T.SRGBColorSpace
  mfTex.anisotropy = 16
  const mfScreenMat = new T.MeshBasicMaterial({ map: mfTex, toneMapped: false })
  decal(bpGroup, mfScreenMat, 0, 1.38, 0.04, 1.06, 0.66).userData.noCarve = true
  const backScreen = decal(bpGroup, mfScreenMat, 0, 1.38, -0.14, 1.06, 0.66)
  backScreen.rotation.y = Math.PI
  backScreen.userData.noCarve = true

  // Hovering Animated 3D Holographic Secret Blueprint Projection above the pedestal!
  const holoGroup = group(bpGroup, 0, 2.55, -0.05)
  const holoCoreMat = new T.MeshBasicMaterial({
    color: new T.Color(0x52f2ff).multiplyScalar(2.4),
    wireframe: true,
    transparent: true,
    opacity: 0.92,
    toneMapped: false,
  })
  const holoCore = new T.Mesh(new T.OctahedronGeometry(0.42, 1), holoCoreMat)
  holoCore.userData.noCarve = true
  const holoRingMat = new T.MeshBasicMaterial({
    color: new T.Color(0xffd25a).multiplyScalar(2.2),
    transparent: true,
    opacity: 0.85,
    toneMapped: false,
  })
  const holoRing1 = new T.Mesh(new T.TorusGeometry(0.62, 0.024, 8, 28), holoRingMat)
  holoRing1.userData.noCarve = true
  const holoRing2 = new T.Mesh(new T.TorusGeometry(0.5, 0.018, 8, 24), holoRingMat)
  holoRing2.rotation.x = Math.PI * 0.45
  holoRing2.userData.noCarve = true
  holoGroup.add(holoCore, holoRing1, holoRing2)
  ownedMats.push(holoCoreMat, holoRingMat)

  const mfBeaconMat = lit(0xffd25a, 2.4)
  const mfBeacon = cylinder(bpGroup, mfBeaconMat, 0, 2.15, -0.05, 0.09, 0.12, 12)
  mfBeacon.castShadow = false
  mfBeacon.userData.noCarve = true
  const mfRingMat = new T.MeshBasicMaterial({
    color: 0xffd25a,
    transparent: true,
    opacity: 0.48,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    toneMapped: false,
  })
  const mfRing = new T.Mesh(new T.RingGeometry(1.55, 1.74, 32), mfRingMat)
  mfRing.rotation.x = -Math.PI / 2
  mfRing.position.y = 0.035
  mfRing.userData.noCarve = true
  bpGroup.add(mfRing)

  // Elevated North Command Tower & Chief Architect Suite (y = 3.6m, z in [-28.5, -18.0])
  intactWall(concrete, -0.4, 1.8, -23.25, 46.4, 3.6, 10.5, false)
  box(intactStatic, vaultTile, -1.0, 3.61, -23.0, 20.0, 0.02, 9.6)
  label(intactStatic, 'IRONSPIRE // CMD', '#ffe29c', 2.8, 2.25, -17.98, 5.6, 0.68)
  decal(intactStatic, stripes, -1.0, 3.42, -17.98, 19.6, 0.24)

  // West Exterior Escape Stairs + East Interior & Exterior Stairs
  const STEP_COUNT = 18
  for (let i = 0; i < STEP_COUNT; i++) {
    const h = ((i + 1) / STEP_COUNT) * 3.6
    const treadW = 7.5 / STEP_COUNT
    intactWall(steel, -21.95, h / 2, -10.5 - (i + 0.5) * treadW, 3.1, h, treadW + 0.04, false)
    const treadE = 9.5 / STEP_COUNT
    intactWall(cement, 15.5, h / 2, -8.5 - (i + 0.5) * treadE, 4.0, h, treadE + 0.04, false)
    intactWall(steel, 21.3, h / 2, -0.5 - (i + 0.5) * treadE, 3.0, h, treadE + 0.04, false)
  }
  intactWall(steel, 21.3, 1.8, -14.0, 3.0, 3.6, 8.0, false)
  rail(intactStatic, 22.75, 3.6, -14.0, 8.0, Math.PI / 2)

  // Upper Command Suite Enclosure
  intactWall(darkConcrete, -1.0, 5.3, -27.8, 20.4, 3.4, 0.45, true)
  intactWall(steel, -1.0, 7.05, -23.0, 21.0, 0.24, 10.2, false)
  box(intactStatic, crimson, -1.0, 6.92, -17.88, 20.6, 0.18, 0.14)
  box(intactStatic, vaultLamp, -1.0, 6.88, -22.8, 12.0, 0.06, 0.22)
  intactWall(darkConcrete, -11.0, 5.3, -19.8, 0.42, 3.4, 3.2, true)
  intactWall(darkConcrete, -11.0, 5.3, -26.1, 0.42, 3.4, 3.4, true)
  intactWall(darkConcrete, -11.0, 6.55, -22.9, 0.44, 0.9, 3.2, false)
  intactWall(darkConcrete, 9.0, 5.3, -19.8, 0.42, 3.4, 3.2, true)
  intactWall(darkConcrete, 9.0, 5.3, -26.1, 0.42, 3.4, 3.4, true)
  intactWall(darkConcrete, 9.0, 6.55, -22.9, 0.44, 0.9, 3.2, false)
  intactWall(darkConcrete, -1.0, 4.08, -18.2, 20.0, 0.96, 0.38, true)
  intactWall(darkConcrete, -1.0, 6.62, -18.2, 20.0, 0.78, 0.42, false)
  for (const px of [-10.6, -7.4, -4.2, -1.0, 2.2, 5.4, 8.6]) {
    box(intactStatic, steel, px, 5.42, -18.2, 0.22, 1.84, 0.42)
    visualStruct(px, 5.42, -18.2, 0.26, 1.92, 0.46, { structureMaterial: 'metal' })
  }

  // Suite Interior Cover
  intactWall(darkWall, -1.5, 4.16, -23.8, 3.7, 1.12, 1.15, true)
  box(intactStatic, goldTrim, -1.5, 4.74, -23.8, 3.85, 0.08, 1.25)
  box(intactStatic, cmdDisplayMat, -1.5, 5.55, -27.52, 5.2, 1.75, 0.08)
  intactWall(darkConcrete, -6.5, 5.3, -22.4, 1.25, 3.4, 1.25, true)
  intactWall(darkConcrete, 4.5, 5.3, -22.4, 1.25, 3.4, 1.25, true)

  // West Balcony & East Landing
  intactWall(cement, -15.5, 4.16, -19.2, 3.6, 1.12, 0.6, true)
  rail(intactStatic, -15.6, 3.6, -18.1, 9.2, 0)
  rail(intactStatic, -23.55, 3.6, -23.25, 10.4, Math.PI / 2)
  intactWall(cement, 14.5, 4.16, -20.0, 2.8, 1.12, 0.65, true)
  rail(intactStatic, 11.4, 3.6, -18.1, 4.4, 0)

  // Iconic Rooftop Twin Rotating Radar Dishes & Central Communications Spire atop Command Tower!
  const radarDishes: T.Group[] = []
  for (const rx of [-6.8, 4.8]) {
    cylinder(intactStatic, steel, rx, 7.95, -23.5, 0.48, 1.5, 12)
    const dish = group(intactRoot, rx, 8.95, -23.5)
    box(dish, matte(0xd8d2c4), 0, 0.4, 0, 3.6, 1.4, 0.18, 0.04).rotation.x = -0.26
    box(dish, crimson, 0, 0.4, 0.11, 2.8, 0.18, 0.05)
    cylinder(dish, galv, 0, 0.4, 0.65, 0.05, 1.1, 8).rotation.x = Math.PI / 2
    radarDishes.push(dish)
    visualStruct(rx, 8.2, -23.5, 1.2, 2.1, 1.2, {
      structureMaterial: 'metal',
      attachedObjects: [dish],
    })
  }
  cylinder(intactStatic, galv, -1.0, 10.8, -24.5, 0.12, 7.2, 8)
  box(intactStatic, crimson, -1.0, 13.8, -24.5, 1.8, 0.14, 0.14)
  visualStruct(-1.0, 10.75, -24.5, 1.9, 7.3, 0.4, { structureMaterial: 'metal' })

  bake(intactStatic)
  freezeStatic(intactStatic)

  // Reuse permanent scene-level accent PointLights so switching sectors or craterBase()/restoreBase() NEVER changes NUM_POINT_LIGHTS!
  let accentLightA: T.PointLight | null = null
  let accentLightB: T.PointLight | null = null
  if (!isSoftwareRenderMode()) {
    if (accentLights && accentLights.length >= 2) {
      accentLightA = accentLights[0]
      accentLightA.color.setHex(0x52d8ff)
      accentLightA.intensity = 6.4
      accentLightA.distance = 18
      accentLightA.decay = 1.55
      accentLightA.position.set(-12.0, 2.75, -10.5)
      accentLightB = accentLights[1]
      accentLightB.color.setHex(0xffc982)
      accentLightB.intensity = 5.2
      accentLightB.distance = 17
      accentLightB.decay = 1.55
      accentLightB.position.set(-1.5, 6.1, -22.5)
    } else {
      accentLightA = new T.PointLight(0x52d8ff, 6.4, 18, 1.55)
      accentLightA.position.set(-12.0, 2.75, -10.5)
      accentLightB = new T.PointLight(0xffc982, 5.2, 17, 1.55)
      accentLightB.position.set(-1.5, 6.1, -22.5)
      root.add(accentLightA, accentLightB)
    }
  }

  // ============================================================================
  // 3. CRATERED RUINS STATE (Outer Structural Perimeter Ruins framing live HE Multi-Crater Field!)
  //    The central blast zone is carved dynamically by WorldDestructionSystem HE craters & crater-conforming
  //    collapsed slabs, while ruinsRoot supplies the recognizable blasted Ironspire perimeter & wreckage.
  // ============================================================================
  const ruinsStatic = group(ruinsRoot)
  const addRubbleBlock = (
    c: Paint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
    withCollider = true,
  ) => {
    const m = box(ruinsStatic, c, x, y, z, w, h, d, 0.04)
    m.rotation.set(rx, ry, rz)
    if (withCollider) {
      const q = new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz))
      addCollider(
        ruinsColliders,
        R.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
          .setTranslation(x, y, z)
          .setRotation(q),
        false,
      )
    }
    return m
  }

  // Jagged stepped blasted perimeter wall ruins + exposed bent rebar + base scree (zero uniform rectangular blocks!)
  const stubSpecs: readonly [number, number, number, number, number, number][] = [
    [-16.8, 0.52, 8.0, 8.4, 1.04, 0.66],
    [-8.6, 0.34, 8.0, 3.8, 0.68, 0.66],
    [9.8, 0.48, 8.0, 6.2, 0.96, 0.66],
    [16.8, 0.36, 8.0, 3.4, 0.72, 0.66],
    [-24.0, 0.64, -3.5, 0.66, 1.28, 9.4],
    [-24.0, 0.78, -18.8, 0.66, 1.56, 10.8],
    [24.0, 0.58, -4.5, 0.66, 1.16, 8.8],
    [24.0, 0.74, -19.4, 0.66, 1.48, 10.6],
    [-12.2, 0.86, -29.0, 14.8, 1.72, 0.72],
    [11.6, 0.92, -29.0, 15.2, 1.84, 0.72],
    [0.0, 0.34, 11.4, 4.6, 0.68, 0.68], // Blasted checkpoint wall stump!
  ]
  for (const [sx, sy, sz, sw, sh, sd] of stubSpecs) {
    addRubbleBlock(rubbleDark, sx, sy, sz, sw, sh, sd, 0, 0, 0, true)
    // Stepped jagged fractured upper concrete teeth so every wall silhouette reads as blasted concrete
    const alongX = sw > sd
    const teeth = Math.max(2, Math.floor(Math.max(sw, sd) / 3.2))
    for (let t = 0; t < teeth; t++) {
      const frac = (t + 0.5) / teeth - 0.5 + (rng() - 0.5) * 0.14
      const tw = alongX ? 1.0 + rng() * 1.35 : 0.62
      const td = alongX ? 0.62 : 1.0 + rng() * 1.35
      const th = 0.28 + rng() * 0.68
      const tx = alongX ? sx + frac * sw * 0.78 : sx
      const tz = alongX ? sz : sz + frac * sd * 0.78
      addRubbleBlock(
        t % 2 === 0 ? concrete : rubbleDark,
        tx,
        sy + sh * 0.5 + th * 0.42,
        tz,
        tw,
        th,
        td,
        0,
        0,
        0,
        false,
      )
    }
    // Tumbled rubble scree hugging the foot of each blasted perimeter wall
    const screeCount = Math.max(2, Math.floor(Math.max(sw, sd) * 0.45))
    for (let s = 0; s < screeCount; s++) {
      const frac = (s + 0.5) / screeCount - 0.5
      const sideOff = (rng() > 0.5 ? 1 : -1) * (0.55 + rng() * 0.85)
      const cx = alongX ? sx + frac * sw * 0.88 : sx + sideOff
      const cz = alongX ? sz + sideOff : sz + frac * sd * 0.88
      addRubbleBlock(
        s % 3 === 0 ? charredMat : rubbleDark,
        cx,
        0.16 + rng() * 0.14,
        cz,
        0.45 + rng() * 0.65,
        0.26 + rng() * 0.28,
        0.42 + rng() * 0.58,
        (rng() - 0.5) * 0.6,
        rng() * 3.14,
        (rng() - 0.5) * 0.6,
        false,
      )
    }
    // Bristling jagged rebar rods protruding from every blasted wall stump
    const rods = Math.max(3, Math.floor(Math.max(sw, sd) * 0.75))
    for (let k = 0; k < rods; k++) {
      const frac = (k + 0.5) / rods - 0.5
      const rx = alongX ? sx + frac * sw * 0.85 : sx + (rng() - 0.5) * 0.25
      const rz = alongX ? sz + (rng() - 0.5) * 0.25 : sz + frac * sd * 0.85
      const rod = cylinder(ruinsStatic, rebarMat, rx, sy + sh * 0.5 + 0.38, rz, 0.024, 0.88 + rng() * 0.6, 6)
      rod.rotation.set((rng() - 0.5) * 1.0, 0, (rng() - 0.5) * 1.0)
    }
  }

  // Snapped Main Gate steel columns + fallen tilted gantry beam on the South entrance apron
  for (const s of [-1, 1]) {
    addRubbleBlock(steel, s * 4.85, 0.85, 8.0, 0.66, 1.7, 0.92, 0.08, 0, s * -0.14, true)
  }
  addRubbleBlock(darkConcrete, -4.6, 0.42, 9.2, 5.4, 0.76, 0.88, 0.18, 0.32, -0.22, true)

  // Collapsed Watchtower Footings + Toppled Twisted Steel Lattice Girders & Smashed Cab Wreckage!
  for (const s of [-1, 1]) {
    addRubbleBlock(darkConcrete, s * 22.4, 0.68, 6.8, 3.3, 1.36, 3.3, 0, 0.08 * s, 0, true)
    addRubbleBlock(steel, s * 19.2, 0.44, 5.8, 6.4, 0.36, 0.42, 0.14, 0.42 * s, -0.18 * s, false)
    addRubbleBlock(steel, s * 20.8, 0.72, 4.4, 4.6, 0.26, 0.3, -0.22, -0.35 * s, 0.26 * s, false)
    addRubbleBlock(charredMat, s * 20.2, 0.42, 3.9, 2.8, 0.72, 2.6, 0.2, 0.5 * s, 0.18, true)
  }

  // Crushed blackened shipping container husks tilted into the outer courtyard wings (safely outside inner crater zone)
  addRubbleBlock(charredMat, -19.0, 0.74, 2.6, 2.8, 1.48, 6.4, 0.12, 0.28, -0.32, true)
  addRubbleBlock(charredMat, 16.4, 0.72, 3.8, 6.2, 1.42, 2.7, -0.22, -0.24, 0.18, true)

  // Shattered Blueprint Vault west retaining wall & blackened archive rack wreckage along outer West flank
  addRubbleBlock(rubbleDark, -20.2, 0.62, -13.6, 0.58, 1.24, 6.2, 0, 0.04, 0.12, true)
  addRubbleBlock(charredMat, -18.4, 0.55, -15.8, 3.2, 1.05, 1.45, 0.26, 0.18, -0.34, true)

  // Collapsed North Command Tower concrete roof slabs, buckled trusses, snapped radar dish & bent comms spire
  // Seated cleanly against the blasted north retaining wall (z <= -25.4) so zero slabs overhang the north HE craters!
  addRubbleBlock(darkConcrete, -2.0, 0.44, -26.8, 6.2, 0.54, 3.2, 0.16, 0.08, -0.1, true)
  addRubbleBlock(rubbleDark, 7.6, 0.48, -26.9, 5.2, 0.54, 3.1, 0.14, -0.26, 0.16, true)
  addRubbleBlock(concrete, -11.4, 0.42, -26.6, 4.6, 0.48, 2.9, -0.12, 0.24, -0.14, true)
  const brokenDish = box(ruinsStatic, matte(0x7c7870), -5.6, 1.04, -27.2, 3.5, 1.3, 0.18)
  brokenDish.rotation.set(0.68, 0.42, -0.55)
  addRubbleBlock(steel, 4.2, 0.72, -26.8, 5.0, 0.24, 0.24, 0.2, -0.52, 0.28, false)
  addRubbleBlock(galv, -0.8, 0.46, -27.2, 0.16, 0.16, 5.8, 0.14, 0.36, -0.18, false) // Bent snapped comms spire!

  // Scattered outer blast-ejecta masonry boulders around the compound perimeter (r >= 16.8m: zero floating over central craters!)
  const rRng = random(4409)
  for (let i = 0; i < 38; i++) {
    const a = (i / 38) * Math.PI * 2 + rRng() * 0.22
    const dist = 16.8 + rRng() * 9.5
    const bx = VAULT_BASE_CENTER.x + Math.cos(a) * dist
    const bz = VAULT_BASE_CENTER.z + Math.sin(a) * dist
    // Keep the South approach road center lane clean enough for dramatic sightlines
    if (bz > 12.2 && Math.abs(bx) < 4.5) continue
    const bw = 0.55 + rRng() * 1.45
    const bh = 0.32 + rRng() * 0.72
    const bd = 0.5 + rRng() * 1.25
    addRubbleBlock(
      i % 4 === 0 ? charredMat : i % 2 === 0 ? rubbleDark : concrete,
      bx,
      bh * 0.36,
      bz,
      bw,
      bh,
      bd,
      (rRng() - 0.5) * 0.7,
      rRng() * 3.14,
      (rRng() - 0.5) * 0.7,
      i % 4 === 0,
    )
  }
  bake(ruinsStatic)
  freezeStatic(ruinsStatic)
  ruinsRoot.traverse((o) => {
    o.userData.noCarve = true
  })

  // ============================================================================
  // 3B. COLOSSAL FOREVER WAR NOVA CRATER STATE (Enabled on LD-9 Nova Bomb Airstrike!)
  //     Zero rubble, zero broken stubs, zero black oil smoke — just one monumental,
  //     mirror-smooth 46m-wide, 6.0m-deep dark volcanic obsidian spherical void!
  // ============================================================================
  const NOVA_CRATER_RADIUS = 23.0
  const NOVA_CRATER_DEPTH = 8.2
  const novaMega = buildNovaMegaCrater(
    VAULT_BASE_CENTER.x,
    VAULT_BASE_CENTER.z,
    NOVA_CRATER_RADIUS,
    NOVA_CRATER_DEPTH,
  )
  ownedGeos.push(novaMega.geo)
  const { mat: novaMegaMat, heatUniform: novaHeatUniform } = createNovaMegaCraterMaterial(
    VAULT_BASE_CENTER.x,
    VAULT_BASE_CENTER.z,
    NOVA_CRATER_RADIUS,
    NOVA_CRATER_DEPTH,
  )
  ownedMats.push(novaMegaMat)
  const novaCraterMesh = new T.Mesh(novaMega.geo, novaMegaMat)
  novaCraterMesh.castShadow = false
  novaCraterMesh.receiveShadow = true
  novaCraterMesh.userData.noCarve = true
  novaRuinsRoot.add(novaCraterMesh)
  freezeStatic(novaCraterMesh)

  // Tight seared obsidian lip transition collar bridging the 64-gon hole rim seamlessly onto the desert sand
  const novaRimGeo = new T.RingGeometry(NOVA_CRATER_RADIUS - 0.18, NOVA_CRATER_RADIUS + 1.15, 64)
  ownedGeos.push(novaRimGeo)
  const novaRimMat = new T.ShaderMaterial({
    uniforms: {
      uInner: { value: NOVA_CRATER_RADIUS - 0.18 },
      uOuter: { value: NOVA_CRATER_RADIUS + 1.15 },
      uHeat: novaHeatUniform,
    },
    vertexShader: /* glsl */ `
      varying float vRad;
      void main() {
        vRad = length(position.xy);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uInner;
      uniform float uOuter;
      uniform float uHeat;
      varying float vRad;
      void main() {
        float t = clamp((vRad - uInner) / max(0.01, uOuter - uInner), 0.0, 1.0);
        float alpha = pow(1.0 - t, 1.9) * 0.96;
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(0.014, 0.014, 0.017), vec3(0.095, 0.068, 0.046), smoothstep(0.18, 0.85, t));
        float edgeHot = (1.0 - smoothstep(0.0, 0.22, t)) * uHeat * uHeat;
        vec3 therm = mix(vec3(1.5, 0.34, 0.04), vec3(1.1, 1.75, 2.2), clamp(uHeat * 1.6 - 0.85, 0.0, 1.0));
        col += therm * edgeHot * 0.85;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  })
  ownedMats.push(novaRimMat)
  const novaRimMesh = new T.Mesh(novaRimGeo, novaRimMat)
  novaRimMesh.rotation.x = -Math.PI / 2
  novaRimMesh.position.set(VAULT_BASE_CENTER.x, -0.006, VAULT_BASE_CENTER.z)
  novaRimMesh.castShadow = false
  novaRimMesh.receiveShadow = false
  novaRimMesh.userData.noCarve = true
  novaRuinsRoot.add(novaRimMesh)
  freezeStatic(novaRimMesh)

  // Sheared approach highway apron: continues the valley asphalt road from z=13.8 right up to the exact
  // circular Nova rim z = -10 + sqrt(23^2 - x^2), so the road looks cleanly vaporized off in a circular arc!
  const roadShape = new T.Shape()
  const roadHalfW = 5.1
  const roadSouthZ = 13.85
  roadShape.moveTo(-roadHalfW, -roadSouthZ)
  roadShape.lineTo(roadHalfW, -roadSouthZ)
  const arcSegs = 20
  for (let i = 0; i <= arcSegs; i++) {
    const x = roadHalfW - (i / arcSegs) * (roadHalfW * 2)
    const rimZ = VAULT_BASE_CENTER.z + Math.sqrt(Math.max(0, NOVA_CRATER_RADIUS * NOVA_CRATER_RADIUS - x * x))
    roadShape.lineTo(x, -rimZ)
  }
  roadShape.closePath()
  const roadGeo = new T.ShapeGeometry(roadShape)
  ownedGeos.push(roadGeo)
  const novaRoadMesh = new T.Mesh(roadGeo, asphalt)
  novaRoadMesh.rotation.x = -Math.PI / 2
  novaRoadMesh.position.y = 0.02
  novaRoadMesh.castShadow = false
  novaRoadMesh.receiveShadow = true
  novaRoadMesh.userData.noCarve = true
  novaRuinsRoot.add(novaRoadMesh)
  freezeStatic(novaRoadMesh)
  for (const s of [-1, 1]) {
    const sx = s * 4.6
    const rimZ = VAULT_BASE_CENTER.z + Math.sqrt(NOVA_CRATER_RADIUS * NOVA_CRATER_RADIUS - sx * sx)
    const len = Math.max(0.1, roadSouthZ - rimZ)
    const stripe = box(novaRuinsRoot, yellow, sx, 0.024, rimZ + len * 0.5, 0.1, 0.008, len)
    stripe.castShadow = false
    stripe.userData.noCarve = true
    freezeStatic(stripe)
  }

  addCollider(novaRuinsColliders, R.ColliderDesc.trimesh(novaMega.vertices, novaMega.indices), false)

  // ============================================================================
  // 4. DESTRUCTIBLES & TACTICAL NAV
  // ============================================================================
  const glassPanes: GlassPaneSpec[] = [
    [-18.2, 2.0, -3.0, 2.6, 1.82, 0, 0, 0, 1, true],
    [-15.4, 2.0, -3.0, 2.55, 1.82, 0, 0, 0, 1, true],
    [-12.6, 2.0, -3.0, 2.55, 1.82, 0, 0, 0, 1, true],
    [-9.8, 2.0, -3.0, 2.55, 1.82, 0, 0, 0, 1, true],
    [-7.0, 2.0, -3.0, 2.55, 1.82, 0, 0, 0, 1, true],
    [-4.5, 2.0, -9.8, 2.5, 1.82, Math.PI / 2, 1, 0, 0, true],
    [-4.5, 2.0, -7.1, 2.5, 1.82, Math.PI / 2, 1, 0, 0, true],
    [-4.5, 2.0, -4.45, 2.4, 1.82, Math.PI / 2, 1, 0, 0, true],
    [-9.0, 5.42, -18.2, 2.95, 1.78, 0, 0, 0, 1, true],
    [-5.8, 5.42, -18.2, 2.95, 1.78, 0, 0, 0, 1, true],
    [-2.6, 5.42, -18.2, 2.95, 1.78, 0, 0, 0, 1, true],
    [0.6, 5.42, -18.2, 2.95, 1.78, 0, 0, 0, 1, true],
    [3.8, 5.42, -18.2, 2.95, 1.78, 0, 0, 0, 1, true],
    [7.0, 5.42, -18.2, 2.95, 1.78, 0, 0, 0, 1, true],
  ]

  const lamps: [number, number, number, number][] = []
  for (const fx of [-22.5, 22.5]) {
    for (let i = 0; i < 3; i++) {
      lamps.push([fx - 0.62 + i * 0.62, 9.1, 8.5, 0.3])
    }
  }

  const beacons: [number, number, number][] = [
    [-4.85, 5.05, 8.0],
    [4.85, 5.05, 8.0],
    [-12.25, 3.82, -3.0],
    [-10.6, 7.28, -18.2],
    [8.6, 7.28, -18.2],
  ]

  const destructibleLayout: DestructibleLayout = {
    barriers: VAULT_BARRIERS,
    glassPanes,
    lamps,
    beacons,
  }
  const destructibles = new DestructibleEnvironment(scene, world, destructibleLayout)

  VAULT_BARRIERS.forEach(([bx, bz, rot], barrierId) => {
    navObstacles.push({
      x: bx,
      z: bz,
      halfW: 1.78,
      halfD: 0.36,
      yaw: rot,
      height: 1.12,
      barrierId,
    })
  })

  const navConfig: NavMapConfig = {
    minX: -36,
    maxX: 36,
    minZ: -34,
    maxZ: 58,
    cellSize: 1.0,
    obstacles: navObstacles,
    elevationFn: vaultElevation,
    extraBlockedFn: (wx, wz) => {
      if (wx < -23.3 && wz < -10.2 && wz > -28.8) return true
      if (wx > 22.5 && wz < -0.5 && wz > -28.8) return true
      if (wx > 17.5 && wx < 19.7 && wz > -18.0 && wz < -8.0) return true
      // Keep Overlook assault units on the walkable plateau/ramp (avoid outer sandstone drop-off beyond |x| > 22.5)
      if (wz >= 31.0 && Math.abs(wx) > 22.5) return true
      return false
    },
    maxRayDist: 92,
    maxExpansions: 1850,
  }
  const nav = new TacticalNav(navConfig)

  // Live animated & cratered state
  let exfilActive = false
  let vipEvacActive = false
  let vipEvacPadIdx = 0
  let mfState: MainframeVisualState = 'idle'
  let mfProgressBucket = -1
  let baseCratered = false
  let craterStyle: BaseCraterStyle = 'none'
  let novaHeat = 0
  let lastAnimTime = 0

  const syncPadLights = () => {
    const swVip = vipEvacActive && vipEvacPadIdx === 0
    const seVip = vipEvacActive && vipEvacPadIdx === 1

    const showSw = exfilActive || swVip
    const swCol = exfilActive ? 0x3cf296 : swVip ? 0xff5a28 : 0x284038
    exfilBeam.visible = showSw
    exfilBeamMat.color.setHex(swCol)
    exfilRingMat.color.setHex(exfilActive ? 0x3cf296 : swVip ? 0xff5a28 : 0x3cf296)
    exfilRingMat.opacity = showSw ? 0.72 : 0.14
    for (const lm of exfilCornerLights) {
      lm.color.setHex(swCol).multiplyScalar(showSw ? 2.6 : 0.9)
    }

    altBeam.visible = seVip
    altRingMat.opacity = seVip ? 0.72 : 0.14
    for (const lm of altCornerLights) {
      lm.color.setHex(seVip ? 0xff5a28 : 0x3a2822).multiplyScalar(seVip ? 2.6 : 0.9)
    }
  }

  const setAlarmVisual = (active: boolean) => {
    destructibles.setAlarmMode(active)
  }

  const setMainframeState = (state: MainframeVisualState, progress: number) => {
    const bucket = Math.round(Math.max(0, Math.min(1, progress)) * 20)
    if (state === mfState && bucket === mfProgressBucket) return
    mfState = state
    mfProgressBucket = bucket
    drawBlueprintScreen(mfCtx, state, progress)
    mfTex.needsUpdate = true
    const accent =
      state === 'complete'
        ? 0x3cf296
        : state === 'uploading'
          ? 0xffd25a
          : state === 'paused'
            ? 0xff4e38
            : 0x58e8ff
    mfRingMat.color.setHex(accent)
    mfBeaconMat.color.setHex(accent).multiplyScalar(2.4)
    holoGroup.visible = state !== 'complete' && !baseCratered
  }

  const setExfilActive = (active: boolean) => {
    exfilActive = active
    syncPadLights()
  }

  const setVipEvacVisual = (active: boolean, evacIdx = 0) => {
    if (vipEvacActive === active && vipEvacPadIdx === evacIdx) return
    vipEvacActive = active
    vipEvacPadIdx = evacIdx
    syncPadLights()
  }

  /** Obliterate the entire intact Ironspire Base into either JDAM smoking ruins OR a colossal smooth Nova Crater! */
  const craterBase = (style: 'jdam' | 'nova' = 'jdam') => {
    if (baseCratered) return
    baseCratered = true
    craterStyle = style
    intactRoot.visible = false
    holoGroup.visible = false
    for (const c of intactColliders) {
      c.setCollisionGroups(0)
      c.setSolverGroups(0)
      c.setEnabled(false)
    }
    // Demolish all destructibles inside the base so zero intact barriers/glass/lamps float in midair!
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
    if (style === 'nova') {
      compoundSlabsGroup.visible = false
      centerFloorCollider.setCollisionGroups(0)
      centerFloorCollider.setSolverGroups(0)
      centerFloorCollider.setEnabled(false)
      ruinsRoot.visible = false
      novaRuinsRoot.visible = true
      novaHeat = 1.0
      novaHeatUniform.value = 1.0
      if (accentLightA) {
        accentLightA.color.setHex(0x52e4ff)
        accentLightA.intensity = 14.0
        accentLightA.distance = 44
        accentLightA.decay = 1.35
        accentLightA.position.set(VAULT_BASE_CENTER.x, -1.2, VAULT_BASE_CENTER.z)
      }
      if (accentLightB) accentLightB.intensity = 0
      for (const c of novaRuinsColliders) {
        c.setCollisionGroups(DEFAULT_GROUPS)
        c.setSolverGroups(DEFAULT_GROUPS)
        c.setEnabled(true)
      }
      world.propagateModifiedBodyPositionsToColliders()
      onCraterGround?.(true, VAULT_BASE_CENTER.x, VAULT_BASE_CENTER.z, NOVA_CRATER_RADIUS)
    } else {
      // JDAM ruins: keep compound floor slabs & centerFloorCollider live so real WorldDestructionSystem
      // CSG-merged HE craters carve right through tarmac, Vault tile & desert sand with zero static donut!
      compoundSlabsGroup.visible = true
      novaRuinsRoot.visible = false
      ruinsRoot.visible = true
      if (accentLightA) {
        accentLightA.color.setHex(0xff681a)
        accentLightA.intensity = 12.0
        accentLightA.distance = 26
        accentLightA.decay = 1.45
        accentLightA.position.set(VAULT_BASE_CENTER.x, -0.35, VAULT_BASE_CENTER.z)
      }
      if (accentLightB) accentLightB.intensity = 0
      for (const c of ruinsColliders) {
        c.setCollisionGroups(DEFAULT_GROUPS)
        c.setSolverGroups(DEFAULT_GROUPS)
        c.setEnabled(true)
      }
      world.propagateModifiedBodyPositionsToColliders()
      onCraterGround?.(false)
    }
  }

  /** Re-apply cratered collider & destructible disable states after an external destruction/destructibles reset. */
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

  /** Cleanly restore the pristine intact Ironspire Base on restart with zero leaks! */
  const restoreBase = () => {
    baseCratered = false
    craterStyle = 'none'
    novaHeat = 0
    novaHeatUniform.value = 0
    if (accentLightA) {
      accentLightA.color.setHex(0x52d8ff)
      accentLightA.intensity = 6.4
      accentLightA.distance = 18
      accentLightA.decay = 1.55
      accentLightA.position.set(-12.0, 2.75, -10.5)
    }
    if (accentLightB) {
      accentLightB.color.setHex(0xffc982)
      accentLightB.intensity = 5.2
      accentLightB.distance = 17
      accentLightB.decay = 1.55
      accentLightB.position.set(-1.5, 6.1, -22.5)
    }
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
    compoundSlabsGroup.visible = true
    centerFloorCollider.setCollisionGroups(DEFAULT_GROUPS)
    centerFloorCollider.setSolverGroups(DEFAULT_GROUPS)
    centerFloorCollider.setEnabled(true)
    intactRoot.visible = true
    holoGroup.visible = mfState !== 'complete'
    for (const c of intactColliders) {
      c.setCollisionGroups(DEFAULT_GROUPS)
      c.setSolverGroups(DEFAULT_GROUPS)
      c.setEnabled(true)
    }
    destructibles.root.visible = true
    destructibles.reset()
    world.propagateModifiedBodyPositionsToColliders()
    onCraterGround?.(false)
  }

  const surfaceAt = (pos: Vec, normal?: Vec, dynamicBody = false): SurfaceType => {
    if (dynamicBody) return 'metal'
    if (baseCratered) {
      const d = Math.hypot(pos.x - VAULT_BASE_CENTER.x, pos.z - VAULT_BASE_CENTER.z)
      if (craterStyle === 'nova' && d < NOVA_CRATER_RADIUS + 1.0) return 'concrete'
      if (d < 20) return pos.y > 0.25 ? 'concrete' : 'sand'
    }
    if (pos.y < 0.14 && (!normal || normal.y > 0.7)) {
      if (!baseCratered && pos.x >= -20.2 && pos.x <= 19.6 && pos.z >= -18.2 && pos.z <= -2.8)
        return 'concrete'
      if (Math.abs(pos.x) <= 6.2 && pos.z >= -3.0 && pos.z <= 45.2) return 'concrete'
      if (
        Math.hypot(pos.x - VAULT_EXFIL_POS.x, pos.z - VAULT_EXFIL_POS.z) <= 4.6 ||
        Math.hypot(pos.x - VAULT_ALT_EXFIL_POS.x, pos.z - VAULT_ALT_EXFIL_POS.z) <= 4.6
      ) {
        return 'concrete'
      }
      return 'sand'
    }
    if (pos.z >= 31 && pos.z <= 58 && Math.abs(pos.x) <= 9.5) return 'concrete'
    if (
      !baseCratered &&
      ((pos.x > -19.2 && pos.x < -15.8 && pos.z > -0.9 && pos.z < 6.5) ||
        (pos.x > 10.5 && pos.x < 17.9 && pos.z > 2.1 && pos.z < 5.5) ||
        (pos.x >= 19.6 && pos.x <= 23.0 && pos.z >= -18.0 && pos.z <= -0.4) ||
        (pos.x >= -23.7 && pos.x <= -20.2 && pos.z >= -18.0 && pos.z <= -10.2))
    ) {
      return 'metal'
    }
    return 'concrete'
  }

  const groundSurfaceAt = (pos: Vec): SurfaceType => {
    if (baseCratered) {
      const d = Math.hypot(pos.x - VAULT_BASE_CENTER.x, pos.z - VAULT_BASE_CENTER.z)
      if (craterStyle === 'nova' && d < NOVA_CRATER_RADIUS + 0.8) return 'concrete'
      if (d < 22) return 'sand'
    }
    if (pos.z >= 31 && pos.z <= 57 && Math.abs(pos.x) <= 9.5) return 'concrete'
    if (pos.z > 44) return 'sand'
    const footY = pos.y - 0.99
    if (footY > 0.25) return 'concrete'
    if (Math.abs(pos.x) <= 6.2 && pos.z >= -3.0 && pos.z <= 32.0) return 'concrete'
    if (
      Math.hypot(pos.x - VAULT_EXFIL_POS.x, pos.z - VAULT_EXFIL_POS.z) <= 4.6 ||
      Math.hypot(pos.x - VAULT_ALT_EXFIL_POS.x, pos.z - VAULT_ALT_EXFIL_POS.z) <= 4.6
    ) {
      return 'concrete'
    }
    return 'sand'
  }

  const animate = (time: number) => {
    const dt = lastAnimTime > 0 ? Math.max(0, Math.min(0.1, time - lastAnimTime)) : 0
    lastAnimTime = time
    returnConsole.animate(time)
    if (!baseCratered) {
      destructibles.animateBeacons(time)
      // Rotate rooftop radar dishes
      for (let i = 0; i < radarDishes.length; i++) {
        radarDishes[i].rotation.y = time * (0.65 + i * 0.25) + i * 1.4
      }
      // Rotate & bob glowing holographic Secret Blueprint schematic!
      if (holoGroup.visible) {
        holoGroup.position.y = 2.55 + Math.sin(time * 2.4) * 0.14
        holoCore.rotation.y = time * 1.25
        holoCore.rotation.x = time * 0.65
        holoRing1.rotation.z = time * 1.6
        holoRing1.rotation.x = Math.PI * 0.35 + Math.sin(time * 1.1) * 0.25
        holoRing2.rotation.y = -time * 1.9
      }
      const mfSpeed = mfState === 'uploading' ? 8.0 : mfState === 'paused' ? 11.0 : 2.8
      const mfPulse = 1.6 + 1.1 * Math.sin(time * mfSpeed)
      const mfCol =
        mfState === 'complete'
          ? 0x3cf296
          : mfState === 'uploading'
            ? 0xffd25a
            : mfState === 'paused'
              ? 0xff4e38
              : 0x58e8ff
      mfBeaconMat.color.setHex(mfCol).multiplyScalar(mfPulse)
      mfRingMat.opacity = 0.28 + 0.25 * Math.sin(time * mfSpeed)
    } else if (craterStyle === 'nova') {
      // Smoothly cool the monumental glassed obsidian hemisphere down from plasma flash to pure dark volcanic glass!
      if (novaHeat > 0) {
        novaHeat = Math.max(0, novaHeat - dt * 0.28)
        novaHeatUniform.value = novaHeat
        if (accentLightA) accentLightA.intensity = novaHeat * novaHeat * 14.0
      }
    } else {
      // Subtle flickering warm crater-ember illumination deep in the bombed-out JDAM epicenter
      if (accentLightA) {
        accentLightA.intensity = 9.5 + 3.5 * Math.sin(time * 4.3) * Math.cos(time * 2.1 + 0.8)
      }
    }

    if (exfilActive || (vipEvacActive && vipEvacPadIdx === 0)) {
      const col = exfilActive ? 0x3cf296 : 0xff5a28
      const speed = exfilActive ? 4.2 : 7.8
      exfilBeamMat.opacity = 0.26 + 0.14 * Math.sin(time * (speed + 1.4))
      exfilRingMat.opacity = 0.55 + 0.35 * Math.sin(time * speed)
      for (let i = 0; i < exfilCornerLights.length; i++) {
        exfilCornerLights[i].color
          .setHex(col)
          .multiplyScalar(1.8 + 1.4 * Math.sin(time * (speed + 1.8) + i * 1.57))
      }
    }
    if (vipEvacActive && vipEvacPadIdx === 1) {
      const speed = 7.8
      altBeamMat.opacity = 0.26 + 0.14 * Math.sin(time * (speed + 1.4))
      altRingMat.opacity = 0.55 + 0.35 * Math.sin(time * speed)
      for (let i = 0; i < altCornerLights.length; i++) {
        altCornerLights[i].color
          .setHex(0xff5a28)
          .multiplyScalar(1.8 + 1.4 * Math.sin(time * (speed + 1.8) + i * 1.57))
      }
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
    destructibles.dispose()
    mfTex.dispose()
    mfScreenMat.dispose()
    mfBeaconMat.dispose()
    mfRingMat.dispose()
    exfilRingMat.dispose()
    exfilBeamMat.dispose()
    altRingMat.dispose()
    altBeamMat.dispose()
    for (const lm of exfilCornerLights) lm.dispose()
    for (const lm of altCornerLights) lm.dispose()
    for (const g of ownedGeos) g.dispose()
    for (const m of ownedMats) m.dispose()
    disposeSectorObject(scene, root)
  }

  return {
    id: 'airstrike',
    title: 'Ironspire Vault',
    locationHtml: 'LEVEL TEST <b>/</b> IRONSPIRE VAULT',
    missionKind: 'blueprint',
    contractTitle: 'CONTRACT // IRONSPIRE',
    hvtName: 'Dr. Vance',
    hvtTitle: 'Chief Architect',
    root,
    spawn: VAULT_SPAWN_POS.clone(),
    spawnYaw: 0,
    boundsRadius: 68,
    navBoundsLimit: 55.5,
    flankBoundsLimit: 53.0,
    destructibles,
    carvableBoxes,
    nav,
    cover: VAULT_COVER,
    crateCoverIds: [4, 5, 6],
    barrierCount: VAULT_BARRIERS.length,
    propsSpec: VAULT_PROPS,
    botSpawns: VAULT_INITIAL_BOTS,
    qrfSpawns: VAULT_QRF_BOTS,
    qrfLzPoints: [
      VAULT_ALT_EXFIL_POS.clone(),
      VAULT_EXFIL_POS.clone(),
      new V(10.5, 0, 12.0),
      new V(-12.0, 0, 12.5),
    ],
    terminals: [
      {
        id: 'mainframe',
        pos: VAULT_BLUEPRINT_POS.clone(),
        radius: 3.2,
        label: 'JACK IN · STEAL SECRET BLUEPRINT (+BONUS)',
      },
      {
        id: 'return',
        pos: VAULT_RETURN_POS.clone(),
        radius: 3.4,
        label: 'SECTOR DISPATCH · SWITCH LEVEL OR SANDBOX',
      },
    ],
    exfilPos: VAULT_EXFIL_POS.clone(),
    vipLayout: VAULT_VIP_LAYOUT,
    infiltrateBounds: { minX: -24.2, maxX: 24.2, minZ: -29.2, maxZ: 8.5 },
    airstrikeZone: { center: VAULT_BASE_CENTER.clone(), radius: 28.0 },
    ruinSmokePoints: VAULT_RUIN_SMOKE_POINTS,
    surfaceAt,
    groundSurfaceAt,
    animate,
    setAlarmVisual,
    setMainframeState,
    setExfilActive,
    setVipEvacVisual,
    craterBase,
    restoreBase,
    resyncColliderStates,
    isBaseCratered: () => baseCratered,
    getCraterStyle: () => craterStyle,
    isBaseCollider: (c) => intactColliderHandles.has(c.handle),
    dispose,
  }
}
