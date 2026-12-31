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
import type { CarvableBoxSpec } from './destruction'
import { TacticalNav, type NavMapConfig, type StaticBox } from './nav'
import type { CoverObstacle } from './ai'
import type { SurfaceType } from './effects'
import {
  buildFieldConsole,
  disposeSectorObject,
  type BotSpawnSpec,
  type MainframeVisualState,
  type PropSpawnSpec,
  type SectorInstance,
  type VipTacticalLayout,
} from './sector'

const steel = metal(0x2d3a44, 0.36, 0.8),
  trim = metal(0x52606b, 0.4, 0.68),
  galv = metal(0x7c868d, 0.34, 0.82),
  darkWall = polymer(0x1b232c, 0.56, 0.14),
  black = polymer(0x141a21, 0.56),
  orange = polymer(0xe65c19, 0.44, 0.14),
  white = matte(0xe8dec9),
  yellow = polymer(0xeb9f18, 0.46, 0.12),
  labTile = polymer(0xc8d2d9, 0.38, 0.06),
  labTrim = metal(0x3a4a57, 0.34, 0.72),
  podGlass = glass(0x5ae8a8, 0.34, 0.06, 1.85),
  lampGlow = lit(0xfff0cc, 2.1),
  labLamp = lit(0xdaf4ff, 2.2),
  mfLedCyan = lit(0x38e4ff, 1.6),
  mfLedAmber = lit(0xffaa28, 1.6),
  cmdDisplayMat = lit(0xffaa30, 1.7),
  exfilYellow = polymer(0xf2ba24, 0.42, 0.1)

type CompoundMaterials = {
  concrete: T.MeshStandardMaterial
  darkConcrete: T.MeshStandardMaterial
  cement: T.MeshStandardMaterial
  asphalt: T.MeshStandardMaterial
  rust: T.MeshStandardMaterial
  grey: T.MeshStandardMaterial
  stripes: T.MeshStandardMaterial
}

let _compoundMats: CompoundMaterials | null = null

function getCompoundMaterials(): CompoundMaterials {
  if (!_compoundMats) {
    _compoundMats = {
      concrete: surface(0xcfc8bc, 'stone', 4, 2),
      darkConcrete: surface(0x888f96, 'stone', 3, 2),
      cement: surface(0xcac0ae, 'stone', 2, 1),
      asphalt: surface(0x636970, 'slab', 6, 6),
      rust: surface(0xd4591e, 'paint', 1, 1),
      grey: surface(0x46525c, 'paint', 1, 1),
      stripes: new T.MeshStandardMaterial({
        map: texture(512, 64, (c) => {
          c.fillStyle = '#202224'
          c.fillRect(0, 0, 512, 64)
          c.transform(1, 0, -0.65, 1, 0, 0)
          c.fillStyle = '#efa218'
          for (let i = 0; i <= 8; i++) c.fillRect(i * 64, 0, 32, 64)
        }),
        roughness: 0.62,
        metalness: 0.12,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    }
  }
  return _compoundMats
}

export const COMPOUND_MAINFRAME_POS = new V(-11.5, 0, -4.8)
export const COMPOUND_EXFIL_POS = new V(-17.0, 0, 24.5)
export const COMPOUND_ALT_EXFIL_POS = new V(18.5, 0, 24.5)
export const COMPOUND_RETURN_POS = new V(5.4, 0, 26.2)

const COMPOUND_BARRIERS: readonly [x: number, z: number, rot: number][] = [
  [-2.6, 11.6, 0.12], // 0: Front gate west choke
  [2.7, 11.4, -0.14], // 1: Front gate east choke
  [-8.6, 6.8, 0.22], // 2: Courtyard west lane
  [8.6, 6.4, -0.2], // 3: Courtyard east lane
]

const COMPOUND_PROPS: readonly PropSpawnSpec[] = [
  [-12.6, 10.2],
  [-12.6, 10.2, 1.22],
  [-11.3, 10.1, 0, 1],
  [10.2, 10.8],
  [9.0, 10.4, 0, 1],
  [-11.6, 3.8],
  [6.4, 3.8],
  [5.2, 3.9, 0, 1],
  [-21.2, 1.0],
  [-21.4, -0.3, 0, 1],
  [12.0, -7.8],
  [12.2, -9.2, 0, 1],
  [-6.8, -11.4],
  [-15.8, -1.2],
]

const COMPOUND_COVER: readonly CoverObstacle[] = [
  // 0..3: Destructible concrete Jersey barriers
  { id: 0, x: -2.6, z: 11.6, halfW: 1.78, halfD: 0.36, yaw: 0.12, low: true },
  { id: 1, x: 2.7, z: 11.4, halfW: 1.78, halfD: 0.36, yaw: -0.14, low: true },
  { id: 2, x: -8.6, z: 6.8, halfW: 1.78, halfD: 0.36, yaw: 0.22, low: true },
  { id: 3, x: 8.6, z: 6.4, halfW: 1.78, halfD: 0.36, yaw: -0.2, low: true },
  // 4..6: Destructible supply crate clusters
  { id: 4, x: -12.6, z: 10.2, halfW: 0.72, halfD: 0.72, yaw: 0, low: false },
  { id: 5, x: 10.2, z: 10.8, halfW: 0.72, halfD: 0.72, yaw: 0, low: true },
  { id: 6, x: 6.4, z: 3.8, halfW: 0.72, halfD: 0.72, yaw: 0, low: true },
  // 7..9: Courtyard shipping containers & guard booth (tall corner cover)
  { id: 7, x: -17.5, z: 8.2, halfW: 1.5, halfD: 3.5, yaw: 0, low: false },
  { id: 8, x: 14.2, z: 9.2, halfW: 3.5, halfD: 1.5, yaw: 0, low: false },
  { id: 9, x: 6.2, z: 12.6, halfW: 1.35, halfD: 1.25, yaw: 0, low: false },
  // 10..15: Interior Atrium & Bio-Containment Lab cover
  { id: 10, x: 3.2, z: -3.8, halfW: 1.7, halfD: 0.55, yaw: 0, low: true }, // Reception security desk
  { id: 11, x: -0.8, z: -7.8, halfW: 0.55, halfD: 0.55, yaw: 0, low: false }, // Atrium west pillar
  { id: 12, x: 6.8, z: -7.8, halfW: 0.55, halfD: 0.55, yaw: 0, low: false }, // Atrium east pillar
  { id: 13, x: -11.5, z: -4.8, halfW: 1.15, halfD: 0.78, yaw: 0, low: false }, // Mainframe island
  { id: 14, x: -16.8, z: -6.8, halfW: 1.25, halfD: 0.55, yaw: 0, low: true }, // Lab west workbench
  { id: 15, x: -15.0, z: -10.8, halfW: 2.9, halfD: 0.85, yaw: 0, low: false }, // Containment pod bank
  // 16..20: Upper Command Suite & Terraces (y = 3.6m)
  { id: 16, x: -1.5, z: -18.8, halfW: 1.85, halfD: 0.6, yaw: 0, low: true, y: 3.6 }, // Director's armored desk
  { id: 17, x: -6.5, z: -17.4, halfW: 0.65, halfD: 0.65, yaw: 0, low: false, y: 3.6 }, // Suite west server pillar
  { id: 18, x: 4.5, z: -17.4, halfW: 0.65, halfD: 0.65, yaw: 0, low: false, y: 3.6 }, // Suite east server pillar
  { id: 19, x: -15.5, z: -14.2, halfW: 1.8, halfD: 0.42, yaw: 0, low: true, y: 3.6 }, // West balcony overwatch parapet
  { id: 20, x: 14.5, z: -15.0, halfW: 1.4, halfD: 0.45, yaw: 0, low: true, y: 3.6 }, // East landing cover
]

const COMPOUND_INITIAL_BOTS: readonly BotSpawnSpec[] = [
  // Exterior & Main Gate security (positioned behind gate pillars/chicane so South Staging Ridge starts in clean STEALTH)
  { x: -5.6, z: 10.2, role: 'rifleman', postYaw: 0.45, zone: 'exterior' },
  {
    x: 5.6,
    z: 10.0,
    role: 'recon',
    patrol: [
      [5.6, 10.0],
      [9.4, 9.6],
    ],
    postYaw: -0.45,
    zone: 'exterior',
  },
  { x: -21.4, z: 5.2, role: 'recon', postYaw: 0.35, zone: 'exterior' },
  // Central Courtyard fireteam
  {
    x: -10.6,
    z: 8.2,
    role: 'rifleman',
    patrol: [
      [-10.6, 8.2],
      [-10.4, 4.4],
    ],
    postYaw: 0.25,
    zone: 'courtyard',
  },
  {
    x: 1.4,
    z: 5.6,
    role: 'grenadier',
    patrol: [
      [1.4, 5.6],
      [6.4, 5.2],
    ],
    postYaw: 0,
    zone: 'courtyard',
  },
  // Ground-floor Bio-Containment Lab & Security Atrium (Heavy guards the Mainframe inside the Lab)
  {
    x: -14.5,
    z: -5.4,
    role: 'heavy',
    patrol: [
      [-14.5, -5.4],
      [-8.5, -5.4],
    ],
    postYaw: 0,
    zone: 'lab',
  },
  {
    x: 2.2,
    z: -8.4,
    role: 'medic',
    patrol: [
      [2.2, -8.4],
      [-7.2, -8.0],
    ],
    postYaw: 0,
    zone: 'lab',
  },
  // Upper Command Terrace (y = 3.6m): Overwatch Marksman, 4-man Elite Close-Protection Detail, and HVT Lead Director!
  { x: -15.5, y: 3.6, z: -15.8, role: 'marksman', postYaw: 0, zone: 'command' },
  { x: -8.4, y: 3.6, z: -16.2, role: 'heavy', postYaw: 0.35, zone: 'command' },
  { x: -2.5, y: 3.6, z: -20.6, role: 'medic', postYaw: 0, zone: 'command' },
  { x: 6.4, y: 3.6, z: -15.8, role: 'heavy', postYaw: -0.45, zone: 'command' },
  { x: 13.8, y: 3.6, z: -17.0, role: 'grenadier', postYaw: -0.25, zone: 'command' },
  {
    x: -1.5,
    y: 3.6,
    z: -16.2,
    role: 'director',
    patrol: [
      [-4.2, -16.0],
      [2.2, -16.0],
    ],
    postYaw: 0,
    isHvt: true,
    zone: 'command',
  },
]

// Rapid Security Response (QRF) wave triggered during Mainframe Data Wipe
const COMPOUND_QRF_BOTS: readonly BotSpawnSpec[] = [
  { x: 11.4, z: 11.6, role: 'recon', zone: 'courtyard' },
  { x: 10.6, z: -2.6, role: 'rifleman', zone: 'lab' },
  { x: -21.6, z: -4.0, role: 'heavy', zone: 'lab' },
]

// Tactical VIP sanctuary spots, dual-exit escape stairs, 4-man choke points & dual evac zones
const COMPOUND_VIP_LAYOUT: VipTacticalLayout = {
  deckMinY: 2.6,
  deckMaxZ: -9.5,
  stairAlertMinY: 1.65,
  stairAlertMaxZ: -3.5,
  suiteGlassMinY: 4.2,
  suiteGlassMaxZ: -12.0,
  bunkerSpots: [
    // Deep behind Executive Desk (low hard cover facing south panoramic glass)
    { x: -1.5, y: 3.6, z: -20.6, low: true, coverId: 16, side: 'center' },
    // Behind West Server Pillar & NW Command Suite hard corner
    { x: -8.0, y: 3.6, z: -20.4, low: false, coverId: 17, side: 'west' },
    { x: -4.8, y: 3.6, z: -20.8, low: false, side: 'west' },
    // Behind East Server Pillar & NE Command Suite hard corner
    { x: 6.2, y: 3.6, z: -20.4, low: false, coverId: 18, side: 'east' },
    { x: 2.4, y: 3.6, z: -20.8, low: false, side: 'east' },
    // West Balcony sheltered fallback corner leading to West Escape Stairs
    { x: -14.8, y: 3.6, z: -19.6, low: false, side: 'west' },
    { x: -19.6, y: 3.6, z: -18.8, low: false, side: 'west' },
  ],
  chokePoints: [
    // 0: East Landing dominating BOTH East staircases
    { x: 14.2, y: 3.6, z: -16.8, side: 'landing' },
    // 1: Inside East Suite Doorway covering breach funnel
    { x: 7.2, y: 3.6, z: -17.8, side: 'east' },
    // 2: Inside West Suite Doorway covering West Escape Stairs / Balcony
    { x: -9.2, y: 3.6, z: -17.8, side: 'west' },
    // 3: Suite Center forward anchor covering panoramic glass & desk
    { x: -1.5, y: 3.6, z: -16.2, side: 'center' },
  ],
  overwatchSpots: [
    [-15.5, 3.6, -15.8],
    [-18.2, 3.6, -15.4],
    [-13.0, 3.6, -15.8],
  ],
  evacZones: [
    { id: 'sw_helipad', label: 'SW HELIPAD', pos: COMPOUND_EXFIL_POS.clone() },
    { id: 'se_pad', label: 'SE EVAC PAD', pos: COMPOUND_ALT_EXFIL_POS.clone() },
  ],
  upperRoutes: [
    // Route 0 (WEST): West Suite Doorway -> West Emergency Escape Stairs -> West Cargo Lane!
    {
      side: 'west',
      waypoints: [
        [-11.5, 3.6, -17.8],
        [-21.8, 3.6, -16.5],
        [-21.8, 3.6, -13.0],
        [-21.8, 0, -4.5],
      ],
    },
    // Route 1 (EAST EXTERIOR): East Suite Doorway -> East Exterior Catwalk & Maintenance Stairs -> East Courtyard
    {
      side: 'east',
      waypoints: [
        [9.8, 3.6, -17.8],
        [21.2, 3.6, -14.5],
        [21.2, 3.6, -6.0],
        [21.2, 0, 5.6],
      ],
    },
    // Route 2 (EAST INTERIOR): East Suite Doorway -> East Interior Staircase -> East Wing Side Doorway
    {
      side: 'east',
      waypoints: [
        [9.8, 3.6, -17.8],
        [15.5, 3.6, -13.0],
        [15.2, 0, -2.6],
        [9.0, 0, 3.6],
      ],
    },
  ],
  lowerRoutes: [
    // Route 0 -> SW Helipad via West Cargo Breach (ideal from West Escape Stairs or Courtyard)
    {
      evacIdx: 0,
      waypoints: [
        [-21.8, 0, 3.8],
        [-25.5, 0, 6.2],
        [-26.2, 0, 17.5],
        [-17.0, 0, 24.5],
      ],
    },
    // Route 1 -> SW Helipad via Main Gate (ideal from East Stairs / Courtyard)
    {
      evacIdx: 0,
      waypoints: [
        [4.5, 0, 8.8],
        [0.0, 0, 13.6],
        [-6.2, 0, 17.6],
        [-17.0, 0, 24.5],
      ],
    },
    // Route 2 -> SE Armored Evac Pad via SE Service Gate (direct from East Stairs!)
    {
      evacIdx: 1,
      waypoints: [
        [19.5, 0, 7.6],
        [19.2, 0, 14.5],
        [19.0, 0, 20.5],
        [18.5, 0, 24.5],
      ],
    },
    // Route 3 -> SE Armored Evac Pad via Main Gate (cross-compound pivot from West/Center!)
    {
      evacIdx: 1,
      waypoints: [
        [-2.0, 0, 8.8],
        [0.0, 0, 13.8],
        [8.5, 0, 18.2],
        [18.5, 0, 24.5],
      ],
    },
  ],
}

function compoundElevation(wx: number, wz: number): number {
  // Upper Command Suite & Terraces (y = 3.6m): z in [-23.5, -13.0], x in [-23.6, 22.8]
  if (wx >= -23.6 && wx <= 22.8 && wz >= -23.5 && wz <= -13.0) return 3.6
  // West Exterior Emergency Stairs (x in [-23.6, -20.2], z in [-13.0, -5.5], rising smoothly 0 -> 3.6m north)
  if (wx >= -23.6 && wx <= -20.2 && wz > -13.0 && wz <= -5.5) {
    const t = Math.max(0, Math.min(1, (-5.5 - wz) / 7.5))
    return t * 3.6
  }
  // East Exterior Upper Catwalk landing (x in [19.8, 22.8], z in [-13.0, -5.0])
  if (wx >= 19.8 && wx <= 22.8 && wz > -13.0 && wz <= -5.0) return 3.6
  // East Interior Walkable Stairs (x in [13.5, 17.5], z in [-13.0, -3.5], rising smoothly 0 -> 3.6m north)
  if (wx >= 13.5 && wx <= 17.5 && wz > -13.0 && wz <= -3.5) {
    const t = Math.max(0, Math.min(1, (-3.5 - wz) / 9.5))
    return t * 3.6
  }
  // East Exterior Maintenance Stairs (x in [19.8, 22.8], z in [-5.0, 4.5], rising smoothly 0 -> 3.6m north)
  if (wx >= 19.8 && wx <= 22.8 && wz > -5.0 && wz <= 4.5) {
    const t = Math.max(0, Math.min(1, (4.5 - wz) / 9.5))
    return t * 3.6
  }
  return 0
}

function drawMainframeScreen(c: CanvasRenderingContext2D, state: MainframeVisualState, progress: number) {
  const bg =
    state === 'complete'
      ? '#081e16'
      : state === 'uploading'
        ? '#1e1406'
        : state === 'paused'
          ? '#240b0a'
          : '#081620'
  const accent =
    state === 'complete'
      ? '#3cf296'
      : state === 'uploading'
        ? '#ffb438'
        : state === 'paused'
          ? '#ff4e38'
          : '#4ee6ff'
  c.fillStyle = bg
  c.fillRect(0, 0, 512, 320)
  c.strokeStyle = accent
  c.lineWidth = 6
  c.strokeRect(10, 10, 492, 300)
  c.fillStyle = accent
  c.fillRect(10, 10, 492, 52)
  c.fillStyle = '#091118'
  c.font = '900 30px "Barlow Condensed", sans-serif'
  c.textAlign = 'left'
  c.fillText('BLACKGLASS // BIO-RESEARCH MAINFRAME', 24, 46)

  c.fillStyle = '#eef8ff'
  c.font = '800 42px "Barlow Condensed", sans-serif'
  const title =
    state === 'complete'
      ? 'PAYLOAD DELIVERED · ARCHIVE WIPED'
      : state === 'uploading'
        ? `UPLOADING VIRUS · ${Math.round(progress * 100)}%`
        : state === 'paused'
          ? `UPLINK PAUSED · ${Math.round(progress * 100)}%`
          : 'CLASSIFIED ARCHIVE · READY'
  c.fillText(title, 24, 128)

  c.fillStyle = '#a4bccb'
  c.font = '700 22px Barlow, sans-serif'
  const sub =
    state === 'complete'
      ? 'TRADE SECRETS EXTRACTED & SERVERS PURGED'
      : state === 'uploading'
        ? 'HOLD LAB UPLINK RANGE · SECURITY ALERTED'
        : state === 'paused'
          ? 'RETURN INSIDE LAB RANGE TO RESUME'
          : 'PRESS [F] TO JACK IN & DEPLOY VIRUS'
  c.fillText(sub, 24, 174)

  // Progress bar
  c.fillStyle = '#18242e'
  c.fillRect(24, 214, 464, 34)
  c.fillStyle = accent
  c.fillRect(28, 218, Math.round(456 * Math.max(0, Math.min(1, progress))), 26)
}

export function compound(
  scene: T.Scene,
  world: R.World,
  accentLights?: readonly T.PointLight[],
): SectorInstance {
  const { concrete, darkConcrete, cement, asphalt, rust, grey, stripes } = getCompoundMaterials()
  const root = group(scene)
  const g = group(root)
  const rng = random(7919)
  const colliders: R.Collider[] = []
  const carvableBoxes: CarvableBoxSpec[] = []
  const navObstacles: StaticBox[] = []

  const solid = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    flags?: { isFloor?: boolean; indestructible?: boolean },
  ) => {
    const col = world.createCollider(
      R.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(x, y, z)
        .setRotation(new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw)),
    )
    colliders.push(col)
    carvableBoxes.push({ collider: col, x, y, z, w, h, d, yaw, ...flags })
    return col
  }

  const visualStruct = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    opts?: { structureMaterial?: 'concrete' | 'metal'; attachedObjects?: readonly T.Object3D[] },
  ) => {
    carvableBoxes.push({
      x,
      y,
      z,
      w,
      h,
      d,
      yaw: 0,
      visualOnly: true,
      structureMaterial: opts?.structureMaterial ?? 'metal',
      attachedObjects: opts?.attachedObjects,
    })
  }

  function wall(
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
    solid(x, y, z, w, h, d, yaw)
    const m = box(g, c, x, y, z, w, h, d)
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

  function rail(x: number, y: number, z: number, w: number, dir = 0) {
    const a = group(g, x, y, z)
    a.rotation.y = dir
    const posts = Math.max(2, Math.ceil(w / 2))
    for (let i = 0; i <= posts; i++) box(a, steel, (i * w) / posts - w / 2, 0.52, 0, 0.06, 1.04, 0.06)
    for (const h of [0.5, 1.02]) box(a, h === 0.5 ? steel : yellow, 0, h, 0, w, 0.06, 0.06)
  }

  function freight(x: number, y: number, z: number, turn: boolean, c: Paint) {
    const p = group(g, x, y, z)
    if (turn) p.rotation.y = Math.PI / 2
    const w = turn ? 3 : 7
    const d = turn ? 7 : 3
    solid(x, y + 1.45, z, w, 2.9, d)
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
    label(p, 'BG  BIO  09', '#f2e8cf', 2.4, 2.24, 1.512, 1.15, 0.2)
    box(p, yellow, 2.88, 0.62, 1.51, 0.38, 0.35, 0.018)
    if (y === 0) shadow(p, 0, 0, 10.6, 5.4)
  }

  // 1. Wide desert ground collider + tactical map boundary fence (at +/-31.8m)
  solid(0, -0.25, 0, 130, 0.5, 130, 0, { isFloor: true })
  for (const s of [-1, 1]) {
    solid(0, 2.2, s * 32.0, 64.5, 4.4, 0.5, 0, { indestructible: true })
    solid(s * 32.0, 2.2, 0, 0.5, 4.4, 64.5, 0, { indestructible: true })
    for (let i = -7; i <= 7; i++) {
      const p = i * 4
      box(g, steel, p, 1.25, s * 31.8, 0.1, 2.5, 0.1)
      box(g, steel, s * 31.8, 1.25, p, 0.1, 2.5, 0.1)
    }
    for (const h of [0.8, 1.6, 2.35]) {
      box(g, galv, 0, h, s * 31.8, 63.6, 0.03, 0.03)
      box(g, galv, s * 31.8, h, 0, 0.03, 0.03, 63.6)
    }
  }

  // 2. South Staging Ridge, Access Road & Extraction Helipad (z = 14..30)
  box(g, asphalt, 0, -0.002, 22, 10, 0.044, 16).castShadow = false // Approach road into gate
  box(g, asphalt, 0, -0.002, 8, 12, 0.044, 12).castShadow = false // Central courtyard tarmac
  for (const s of [-1, 1]) {
    box(g, yellow, s * 4.6, 0.024, 22, 0.1, 0.008, 15.8)
  }
  // Low tactical scout cover on approach ridge + fortified vehicle checkpoint blast chicane shielding spawn
  wall(cement, -5.2, 0.58, 21.4, 3.2, 1.16, 0.72, true, 0.18)
  wall(cement, 5.6, 0.58, 21.2, 3.2, 1.16, 0.72, true, -0.15)
  wall(darkConcrete, 0, 1.05, 16.4, 5.8, 2.1, 0.65, true)
  decal(g, stripes, 0, 1.88, 16.74, 5.6, 0.24)
  label(g, 'CHECKPOINT', '#f0e8d4', 0, 1.15, 16.74, 3.6, 0.46)

  // Extraction Helipad at (-17, 0, 24.5)
  const exfilGroup = group(root, COMPOUND_EXFIL_POS.x, 0, COMPOUND_EXFIL_POS.z)
  const exfilStatic = group(exfilGroup)
  box(exfilStatic, asphalt, 0, 0.008, 0, 8.2, 0.064, 8.2).castShadow = false
  box(exfilStatic, steel, 0, 0.03, 0, 8.4, 0.03, 0.16).castShadow = false
  // Crisp yellow 'H' helipad stencil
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
  exfilRing.castShadow = false
  exfilGroup.add(exfilRing)
  const exfilBeamMat = new T.MeshBasicMaterial({
    color: 0x3cf296,
    transparent: true,
    opacity: 0.0,
    side: T.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  })
  const exfilBeam = new T.Mesh(new T.CylinderGeometry(0.18, 1.35, 11, 18, 1, true), exfilBeamMat)
  exfilBeam.position.y = 5.5
  exfilBeam.visible = false
  exfilBeam.castShadow = false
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

  // Secondary SE Armored VIP Evac Pad at (18.5, 0, 24.5)
  const altExfilGroup = group(root, COMPOUND_ALT_EXFIL_POS.x, 0, COMPOUND_ALT_EXFIL_POS.z)
  const altExfilStatic = group(altExfilGroup)
  box(altExfilStatic, asphalt, 0, 0.008, 0, 8.2, 0.064, 8.2).castShadow = false
  box(altExfilStatic, steel, 0, 0.03, 0, 8.4, 0.03, 0.16).castShadow = false
  // Crisp tactical chevron / 'E' evac stencil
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
  altRing.castShadow = false
  altExfilGroup.add(altRing)
  const altBeamMat = new T.MeshBasicMaterial({
    color: 0xff5a28,
    transparent: true,
    opacity: 0.0,
    side: T.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  })
  const altBeam = new T.Mesh(new T.CylinderGeometry(0.18, 1.35, 11, 18, 1, true), altBeamMat)
  altBeam.position.y = 5.5
  altBeam.visible = false
  altBeam.castShadow = false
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

  // Return-to-Sandbox Field Console on right staging ridge
  const returnConsole = buildFieldConsole(
    root,
    COMPOUND_RETURN_POS.x,
    0,
    COMPOUND_RETURN_POS.z,
    -Math.PI * 0.72,
    'SECTOR 01 // SANDBOX',
    'DUSTFALL RANGE',
    '#66e2ff',
    0x4ee6ff,
  )
  solid(COMPOUND_RETURN_POS.x, 0.75, COMPOUND_RETURN_POS.z, 0.92, 1.5, 0.72, -Math.PI * 0.72, {
    indestructible: true,
  })

  // 3. Compound Perimeter Wall (x in [-24, 24], z in [-24, 14], h = 3.2m)
  // South Perimeter with 9m Main Security Gate (x in [-4.5, 4.5]) + 5m SE Armored Evac Gate (x in [16.5, 21.5])
  wall(concrete, -14.25, 1.6, 14.0, 19.5, 3.2, 0.55)
  wall(concrete, 10.5, 1.6, 14.0, 12.0, 3.2, 0.55)
  wall(concrete, 22.75, 1.6, 14.0, 2.5, 3.2, 0.55)
  wall(darkConcrete, 19.0, 3.85, 14.0, 5.6, 0.9, 0.72, false)
  decal(g, stripes, 19.0, 3.46, 14.38, 5.2, 0.18)
  label(g, 'EVAC  GATE  02', '#f2d9b0', 19.0, 3.88, 14.38, 4.4, 0.44)
  // Gate overhead gantry & security booth
  wall(darkConcrete, 0, 4.1, 14.0, 10.6, 1.2, 0.85, false)
  for (const s of [-1, 1]) {
    wall(steel, s * 4.75, 2.3, 14.0, 0.55, 4.6, 0.85)
    box(g, orange, s * 4.75, 0.9, 14.44, 0.52, 1.8, 0.04)
  }
  label(g, 'BLACKGLASS  02', '#e8e2d4', 0, 4.14, 14.45, 7.6, 0.78)
  decal(g, stripes, 0, 3.55, 14.44, 8.8, 0.22)
  // Gate Security Booth (east of gate opening)
  wall(darkConcrete, 6.2, 1.45, 12.6, 2.7, 2.9, 2.5)
  box(g, steel, 6.2, 2.96, 12.6, 3.0, 0.16, 2.8)
  box(g, lampGlow, 6.2, 2.86, 13.88, 1.6, 0.08, 0.06)

  // West Perimeter with 6m Cargo Breach opening (z in [2.5, 8.5])
  wall(concrete, -24.0, 1.6, 11.25, 0.55, 3.2, 5.5)
  wall(concrete, -24.0, 1.6, -10.75, 0.55, 3.2, 26.5)
  // East Perimeter (south section lowered slightly to 2.7m with exterior crate step for stealth vault!)
  wall(concrete, 24.0, 1.35, 9.0, 0.55, 2.7, 10.0)
  wall(concrete, 24.0, 1.6, -10.0, 0.55, 3.2, 28.0)
  // Exterior jump stepping crate outside east wall for easy parkour entry
  wall(grey, 25.3, 0.65, 8.0, 1.4, 1.3, 1.4, false)
  // North Perimeter Wall (backs the elevated Command Terrace up to y = 7.0m)
  wall(concrete, 0, 3.5, -24.0, 48.5, 7.0, 0.6, false)

  // 4. Courtyard Shipping Containers & Floodlight Masts
  freight(-17.5, 0, 8.2, true, grey)
  freight(14.2, 0, 9.2, false, rust)
  for (const [fx, fz] of [
    [-22.5, 12.5],
    [22.5, 12.5],
  ]) {
    cylinder(g, galv, fx, 4.6, fz, 0.11, 9.2)
    cylinder(g, steel, fx, 0.75, fz, 0.24, 1.5)
    box(g, steel, fx, 9.1, fz, 2.2, 0.9, 0.32)
  }

  // 5. Ground-Floor Research Facility (z in [-13.0, 2.0], y = 0)
  // Clean lab & atrium interior floor slabs (embedded to y = -0.024 so craters never expose floating underside slits!)
  box(g, labTile, -12.25, 0.003, -5.5, 15.5, 0.054, 15.0) // Bio-Containment Lab epoxy floor
  box(g, cement, 3.25, 0.0, -5.5, 15.5, 0.048, 15.0) // Central Atrium & East wing floor

  // Front Facility Facade along z = 2.0
  // West Bio-Containment Lab south glass facade (x in [-20.0, -4.5]): low sill + upper lintel + 5 destructible glass panes!
  wall(darkConcrete, -12.25, 0.52, 2.0, 15.5, 1.04, 0.42) // Low concrete sill
  wall(darkConcrete, -12.25, 3.28, 2.0, 15.5, 0.76, 0.46, false) // Upper header beam
  for (const px of [-20.0, -16.8, -14.0, -11.2, -8.4, -5.6, -4.5]) {
    box(g, steel, px, 2.0, 2.0, 0.24, 2.0, 0.46)
    visualStruct(px, 2.0, 2.0, 0.28, 2.06, 0.5, { structureMaterial: 'metal' })
  }
  label(g, 'BIO-LAB  01', '#7ef4c2', -12.25, 3.3, 2.25, 3.6, 0.48)

  // Central Atrium Front Facade (x in [-4.5, 4.5]) with 4.2m wide main entrance doorway (x in [-2.1, 2.1])
  wall(concrete, -3.3, 1.8, 2.0, 2.4, 3.6, 0.45)
  wall(concrete, 3.3, 1.8, 2.0, 2.4, 3.6, 0.45)
  wall(darkConcrete, 0, 3.25, 2.0, 4.4, 0.72, 0.52, false)
  label(g, 'CONTAINMENT', '#f0e8d4', 0, 3.26, 2.28, 3.5, 0.44)

  // East Power Wing Front Facade (x in [4.5, 19.5]) with side doorway at x in [7.4, 10.6]
  wall(concrete, 5.95, 1.8, 2.0, 2.9, 3.6, 0.45)
  wall(concrete, 15.05, 1.8, 2.0, 8.9, 3.6, 0.45)
  wall(darkConcrete, 9.0, 3.25, 2.0, 3.4, 0.72, 0.48, false)
  decal(g, stripes, 9.0, 2.94, 2.26, 3.2, 0.16)

  // West Facility Wall along x = -20.0 with 3.2m West Airlock Doorway (z in [-5.6, -2.4])
  wall(concrete, -20.0, 1.8, -0.2, 0.45, 3.6, 4.4)
  wall(concrete, -20.0, 1.8, -9.3, 0.45, 3.6, 7.4)
  wall(darkConcrete, -20.0, 3.25, -4.0, 0.5, 0.72, 3.4, false)
  box(g, orange, -20.25, 1.4, -5.75, 0.08, 2.8, 0.24)
  box(g, orange, -20.25, 1.4, -2.25, 0.08, 2.8, 0.24)

  // Interior Partition between Bio-Lab & Atrium along x = -4.5 (open doorway z in [-9.6, -6.4], glass partition z in [-6.4, 2.0])
  wall(darkConcrete, -4.5, 1.8, -11.3, 0.36, 3.6, 3.4)
  wall(darkConcrete, -4.5, 0.52, -2.2, 0.36, 1.04, 8.4) // Low glass counter wall
  wall(darkConcrete, -4.5, 3.28, -2.2, 0.38, 0.76, 8.4, false)
  wall(darkConcrete, -4.5, 3.28, -8.0, 0.38, 0.76, 3.4, false)

  // Interior East Wall separating Atrium from East Stairwell/Power Wing (x = 11.0, wide archway z in [-5.6, -0.8])
  wall(concrete, 11.0, 1.8, 0.6, 0.4, 3.6, 2.8)
  wall(concrete, 11.0, 1.8, -9.3, 0.4, 3.6, 7.4)
  wall(darkConcrete, 11.0, 3.25, -3.2, 0.44, 0.72, 5.0, false)

  // East Facility Outer Wall along x = 19.5 (between interior stairwell & exterior maintenance stairs)
  wall(concrete, 19.5, 1.8, -5.5, 0.45, 3.6, 15.0)

  // Overhead industrial skylight steel cross-beams over Lab & Atrium (visual roof framing — no solid walkable floor!)
  for (const bz of [-11.5, -7.0, -2.5, 1.6]) {
    box(g, steel, -4.5, 3.62, bz, 31.0, 0.18, 0.24)
    box(g, labLamp, -12.0, 3.5, bz, 4.8, 0.06, 0.16)
    box(g, labLamp, 3.0, 3.5, bz, 4.8, 0.06, 0.16)
    visualStruct(-12.25, 3.59, bz, 15.7, 0.34, 0.32, { structureMaterial: 'metal' })
    visualStruct(3.25, 3.59, bz, 15.7, 0.34, 0.32, { structureMaterial: 'metal' })
  }

  // Interior Atrium Reception Desk & Structural Pillars
  wall(darkWall, 3.2, 0.56, -3.8, 3.4, 1.12, 1.05)
  box(g, trim, 3.2, 1.14, -3.8, 3.55, 0.08, 1.15)
  wall(darkConcrete, -0.8, 1.8, -7.8, 1.0, 3.6, 1.0)
  wall(darkConcrete, 6.8, 1.8, -7.8, 1.0, 3.6, 1.0)

  // Bio-Containment Lab Interior: Workbench, 3 Animated Bio-Containment Pods, and Mainframe Uplink Terminal!
  wall(labTrim, -16.8, 0.52, -6.8, 2.5, 1.04, 1.05)
  box(g, labTile, -16.8, 1.06, -6.8, 2.6, 0.08, 1.12)

  // 3 Glowing Bio-Containment Cylinder Pods along the north-west lab bay
  const podCores: T.MeshBasicMaterial[] = []
  const podRingMats: T.MeshBasicMaterial[] = []
  const podRings: T.Mesh[] = []
  solid(-15.0, 1.5, -10.8, 6.0, 3.0, 1.7)
  navObstacles.push({ x: -15.0, z: -10.8, halfW: 3.0, halfD: 0.9, yaw: 0, height: 3.0 })
  const podsStatic = group(root)
  for (let i = 0; i < 3; i++) {
    const px = -17.4 + i * 2.4
    const pz = -10.8
    const podFrame = group(podsStatic, px, 0, pz)
    cylinder(podFrame, steel, 0, 0.24, 0, 0.78, 0.48, 16)
    cylinder(podFrame, yellow, 0, 0.5, 0, 0.72, 0.08, 16)
    cylinder(podFrame, steel, 0, 2.86, 0, 0.78, 0.36, 16)
    const shell = cylinder(podFrame, podGlass, 0, 1.66, 0, 0.62, 2.2, 16)
    shell.castShadow = false
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4
      cylinder(podFrame, galv, Math.cos(a) * 0.68, 1.66, Math.sin(a) * 0.68, 0.038, 2.4, 6)
    }
    const pod = group(root, px, 0, pz)
    const coreMat = lit(0x2cf298, 1.85)
    coreMat.userData.carveInPlace = true
    podCores.push(coreMat)
    const core = cylinder(pod, coreMat, 0, 1.66, 0, 0.22, 2.1, 12)
    core.castShadow = false
    const ringMat = lit(0x5affb4, 2.0)
    podRingMats.push(ringMat)
    const ring = new T.Mesh(new T.TorusGeometry(0.46, 0.035, 8, 20), ringMat)
    ring.rotation.x = Math.PI / 2
    ring.position.y = 1.66
    ring.castShadow = false
    pod.add(ring)
    podRings.push(ring)
  }
  bake(podsStatic)
  freezeStatic(podsStatic)

  // PRIMARY OBJECTIVE A: Mainframe Uplink Terminal at (-11.5, 0, -4.8)
  const mfGroup = group(root, COMPOUND_MAINFRAME_POS.x, 0, COMPOUND_MAINFRAME_POS.z)
  solid(COMPOUND_MAINFRAME_POS.x, 1.1, COMPOUND_MAINFRAME_POS.z, 2.25, 2.2, 1.45, 0, {
    indestructible: true,
  })
  navObstacles.push({
    x: COMPOUND_MAINFRAME_POS.x,
    z: COMPOUND_MAINFRAME_POS.z,
    halfW: 1.15,
    halfD: 0.78,
    yaw: 0,
    height: 2.2,
  })
  const mfStatic = group(mfGroup)
  // Twin server towers flanking central uplink console
  for (const s of [-1, 1]) {
    box(mfStatic, darkWall, s * 0.84, 1.08, -0.1, 0.56, 2.16, 1.1, 0.03)
    box(mfStatic, steel, s * 0.84, 2.2, -0.1, 0.62, 0.08, 1.16)
    for (let r = 0; r < 6; r++) {
      box(mfStatic, r % 2 === 0 ? mfLedCyan : mfLedAmber, s * 0.84, 0.5 + r * 0.26, 0.46, 0.36, 0.04, 0.02)
    }
  }
  // Center desk & tilted main terminal monitor
  box(mfStatic, steel, 0, 0.48, 0.08, 1.16, 0.96, 1.18, 0.03)
  box(mfStatic, darkWall, 0, 1.38, -0.05, 1.18, 0.78, 0.16, 0.03)
  bake(mfStatic)
  freezeStatic(mfStatic)
  mfStatic.traverse((o) => {
    o.userData.noCarve = true
  })
  const mfCanvas = document.createElement('canvas')
  mfCanvas.width = 512
  mfCanvas.height = 320
  const mfCtx = mfCanvas.getContext('2d')!
  drawMainframeScreen(mfCtx, 'idle', 0)
  const mfTex = new T.CanvasTexture(mfCanvas)
  mfTex.colorSpace = T.SRGBColorSpace
  mfTex.anisotropy = 16
  const mfScreenMat = new T.MeshBasicMaterial({ map: mfTex, toneMapped: false })
  decal(mfGroup, mfScreenMat, 0, 1.38, 0.04, 1.06, 0.66).userData.noCarve = true
  // Secondary back screen so terminal is readable from either side
  const mfBackScreen = decal(mfGroup, mfScreenMat, 0, 1.38, -0.14, 1.06, 0.66)
  mfBackScreen.rotation.y = Math.PI
  mfBackScreen.userData.noCarve = true
  const mfBeaconMat = lit(0x4ee6ff, 2.4)
  const mfBeacon = cylinder(mfGroup, mfBeaconMat, 0, 2.42, -0.05, 0.08, 0.16, 12)
  mfBeacon.castShadow = false
  mfBeacon.userData.noCarve = true
  const mfRingMat = new T.MeshBasicMaterial({
    color: 0x4ee6ff,
    transparent: true,
    opacity: 0.46,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    toneMapped: false,
  })
  const mfRing = new T.Mesh(new T.RingGeometry(1.55, 1.72, 32), mfRingMat)
  mfRing.rotation.x = -Math.PI / 2
  mfRing.position.y = 0.035
  mfRing.castShadow = false
  mfRing.userData.noCarve = true
  mfGroup.add(mfRing)

  // 6. Elevated North Command Terrace & Director's Suite (y = 3.6m, z in [-23.5, -13.0])
  // Solid concrete substructure block (y = 0..3.6m) spanning West Escape Stairhead to East Catwalk!
  wall(concrete, -0.4, 1.8, -18.25, 46.4, 3.6, 10.5, false)
  // Top deck trim & subtle flooring
  box(g, labTile, -1.0, 3.61, -18.0, 20.0, 0.02, 9.6)
  label(g, 'CMD // DECK 02', '#e4dcc8', 2.8, 2.25, -12.98, 5.2, 0.68)
  decal(g, stripes, -1.0, 3.42, -12.98, 19.6, 0.24)

  // West Exterior Emergency Escape Stairs (x in [-23.5, -20.4], z in [-13.0, -5.5], 18 steel steps rising 0 -> 3.6m north)
  const STEP_COUNT = 18
  for (let i = 0; i < STEP_COUNT; i++) {
    const h = ((i + 1) / STEP_COUNT) * 3.6
    const tread = 7.5 / STEP_COUNT
    const sz = -5.5 - (i + 0.5) * tread
    wall(steel, -21.95, h / 2, sz, 3.1, h, tread + 0.04, false)
  }
  label(g, 'EVAC // WEST', '#ffb868', -21.95, 3.92, -13.02, 2.6, 0.36)

  // East Interior Staircase (x in [13.5, 17.5], z in [-13.0, -3.5], 18 steps rising 0 -> 3.6m north)
  for (let i = 0; i < STEP_COUNT; i++) {
    const h = ((i + 1) / STEP_COUNT) * 3.6
    const tread = 9.5 / STEP_COUNT
    const sz = -3.5 - (i + 0.5) * tread
    wall(cement, 15.5, h / 2, sz, 4.0, h, tread + 0.04, false)
  }
  // East Exterior Maintenance Stairs (x in [19.8, 22.8], z in [-5.0, 4.5], 18 steps rising 0 -> 3.6m north)
  for (let i = 0; i < STEP_COUNT; i++) {
    const h = ((i + 1) / STEP_COUNT) * 3.6
    const tread = 9.5 / STEP_COUNT
    const sz = 4.5 - (i + 0.5) * tread
    wall(steel, 21.3, h / 2, sz, 3.0, h, tread + 0.04, false)
  }
  // East Exterior Catwalk Landing connecting stairs to Upper Terrace (x in [19.8, 22.8], z in [-13.0, -5.0], y = 3.6m)
  wall(steel, 21.3, 1.8, -9.0, 3.0, 3.6, 8.0, false)
  rail(22.75, 3.6, -9.0, 8.0, Math.PI / 2)

  // Upper Command Suite Enclosure (x in [-11.0, 9.0], z in [-22.8, -13.2], floor y = 3.6m, ceiling y = 7.0m)
  wall(darkConcrete, -1.0, 5.3, -22.8, 20.4, 3.4, 0.45, true) // North back wall
  wall(steel, -1.0, 7.05, -18.0, 21.0, 0.24, 10.2, false) // Roof slab
  box(g, orange, -1.0, 6.92, -12.88, 20.6, 0.14, 0.12)
  box(g, labLamp, -1.0, 6.88, -17.8, 12.0, 0.06, 0.22)
  // West wall of suite (x = -11.0) with doorway at z in [-19.4, -16.4] to West Balcony
  wall(darkConcrete, -11.0, 5.3, -14.8, 0.42, 3.4, 3.2, true)
  wall(darkConcrete, -11.0, 5.3, -21.1, 0.42, 3.4, 3.4, true)
  wall(darkConcrete, -11.0, 6.55, -17.9, 0.44, 0.9, 3.2, false)
  // East wall of suite (x = +9.0) with doorway at z in [-19.4, -16.4] to East Landing
  wall(darkConcrete, 9.0, 5.3, -14.8, 0.42, 3.4, 3.2, true)
  wall(darkConcrete, 9.0, 5.3, -21.1, 0.42, 3.4, 3.4, true)
  wall(darkConcrete, 9.0, 6.55, -17.9, 0.44, 0.9, 3.2, false)
  // South Panoramic Observation Wall (z = -13.2): low sill + upper lintel + 6 see-through destructible glass panes!
  wall(darkConcrete, -1.0, 4.08, -13.2, 20.0, 0.96, 0.38, true)
  wall(darkConcrete, -1.0, 6.62, -13.2, 20.0, 0.78, 0.42, false)
  for (const px of [-10.6, -7.4, -4.2, -1.0, 2.2, 5.4, 8.6]) {
    box(g, steel, px, 5.42, -13.2, 0.22, 1.84, 0.42)
    visualStruct(px, 5.42, -13.2, 0.26, 1.92, 0.46, { structureMaterial: 'metal' })
  }

  // Director's Suite Interior Cover: Executive Desk + Twin Server Pillars + Holo Map Wall
  wall(darkWall, -1.5, 4.16, -18.8, 3.7, 1.12, 1.15, true)
  box(g, trim, -1.5, 4.74, -18.8, 3.85, 0.08, 1.25)
  box(g, cmdDisplayMat, -1.5, 5.55, -22.52, 5.2, 1.75, 0.08) // Command tactical display backdrop
  wall(darkConcrete, -6.5, 5.3, -17.4, 1.25, 3.4, 1.25, true)
  wall(darkConcrete, 4.5, 5.3, -17.4, 1.25, 3.4, 1.25, true)

  // West Overwatch Balcony & East Upper Landing cover & safety rails (y = 3.6m)
  wall(cement, -15.5, 4.16, -14.2, 3.6, 1.12, 0.6, true) // West balcony cover parapet
  rail(-15.6, 3.6, -13.1, 9.2, 0)
  rail(-23.55, 3.6, -18.25, 10.4, Math.PI / 2)
  wall(cement, 14.5, 4.16, -15.0, 2.8, 1.12, 0.65, true) // East landing cover
  rail(11.4, 3.6, -13.1, 4.4, 0)

  // Subtle desert ground detail pebbles outside the compound
  for (let i = 0; i < 90; i++) {
    const x = (rng() - 0.5) * 60
    const z = (rng() - 0.5) * 60
    if (Math.abs(x) < 24.5 && z > -24.5 && z < 15.0) continue
    if (Math.abs(x) < 6 && z > 14) continue
    const r = 0.16 + rng() * 0.36
    const pebble = cylinder(g, fabric(0xb68156, 0.94), x, 0.005, z, r, 0.008, 7)
    pebble.scale.z = 0.24
    pebble.castShadow = false
  }

  bake(g)
  freezeStatic(g)

  // Atmospheric interior architectural accent lighting (reuses permanent scene-level PointLights so NUM_POINT_LIGHTS stays constant!)
  if (!isSoftwareRenderMode()) {
    if (accentLights && accentLights.length >= 2) {
      const labGlow = accentLights[0]
      labGlow.color.setHex(0x46f4b8)
      labGlow.intensity = 6.2
      labGlow.distance = 18
      labGlow.decay = 1.55
      labGlow.position.set(-13.2, 2.8, -6.5)

      const suiteGlow = accentLights[1]
      suiteGlow.color.setHex(0xffcb84)
      suiteGlow.intensity = 5.4
      suiteGlow.distance = 17
      suiteGlow.decay = 1.55
      suiteGlow.position.set(-1.5, 6.1, -17.6)
    } else {
      const labGlow = new T.PointLight(0x46f4b8, 6.2, 18, 1.55)
      labGlow.position.set(-13.2, 2.8, -6.5)
      const suiteGlow = new T.PointLight(0xffcb84, 5.4, 17, 1.55)
      suiteGlow.position.set(-1.5, 6.1, -17.6)
      root.add(labGlow, suiteGlow)
    }
  }

  // 7. First-class Destructibles: 4 Concrete Jersey Barriers, 14 See-Through Glass Panes, Floodlights & Security Beacons!
  const glassPanes: GlassPaneSpec[] = [
    // 5 Bio-Containment Lab Front Glass Windows (z = 2.0, see-through!)
    [-18.2, 2.0, 2.0, 2.6, 1.82, 0, 0, 0, 1, true],
    [-15.4, 2.0, 2.0, 2.55, 1.82, 0, 0, 0, 1, true],
    [-12.6, 2.0, 2.0, 2.55, 1.82, 0, 0, 0, 1, true],
    [-9.8, 2.0, 2.0, 2.55, 1.82, 0, 0, 0, 1, true],
    [-7.0, 2.0, 2.0, 2.55, 1.82, 0, 0, 0, 1, true],
    // 3 Lab <-> Atrium Interior Glass Partition Panes (x = -4.5, see-through!)
    [-4.5, 2.0, -4.8, 2.5, 1.82, Math.PI / 2, 1, 0, 0, true],
    [-4.5, 2.0, -2.1, 2.5, 1.82, Math.PI / 2, 1, 0, 0, true],
    [-4.5, 2.0, 0.55, 2.4, 1.82, Math.PI / 2, 1, 0, 0, true],
    // 6 Upper Director's Command Suite Panoramic Glass Panes (z = -13.2, y = 5.42, see-through!)
    [-9.0, 5.42, -13.2, 2.95, 1.78, 0, 0, 0, 1, true],
    [-5.8, 5.42, -13.2, 2.95, 1.78, 0, 0, 0, 1, true],
    [-2.6, 5.42, -13.2, 2.95, 1.78, 0, 0, 0, 1, true],
    [0.6, 5.42, -13.2, 2.95, 1.78, 0, 0, 0, 1, true],
    [3.8, 5.42, -13.2, 2.95, 1.78, 0, 0, 0, 1, true],
    [7.0, 5.42, -13.2, 2.95, 1.78, 0, 0, 0, 1, true],
  ]

  const lamps: [number, number, number, number][] = []
  for (const fx of [-22.5, 22.5]) {
    for (let i = 0; i < 3; i++) {
      lamps.push([fx - 0.62 + i * 0.62, 9.1, 12.7, 0.3])
    }
  }

  const beacons: [number, number, number][] = [
    [-4.75, 4.78, 14.0], // Main gate west alarm beacon
    [4.75, 4.78, 14.0], // Main gate east alarm beacon
    [-12.25, 3.82, 2.0], // Bio-Lab facade lockdown beacon
    [-10.6, 7.28, -13.2], // Upper command west beacon
    [8.6, 7.28, -13.2], // Upper command east beacon
  ]

  const destructibleLayout: DestructibleLayout = {
    barriers: COMPOUND_BARRIERS,
    glassPanes,
    lamps,
    beacons,
  }
  const destructibles = new DestructibleEnvironment(scene, world, destructibleLayout)

  // Register destructible barriers in NavMap obstacles so AI accounts for cover chewing
  COMPOUND_BARRIERS.forEach(([bx, bz, rot], barrierId) => {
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
    minX: -32,
    maxX: 32,
    minZ: -32,
    maxZ: 32,
    cellSize: 1.0,
    obstacles: navObstacles,
    elevationFn: compoundElevation,
    extraBlockedFn: (wx, wz) => {
      // Keep bots inside railing edges on elevated terrace & west/east exterior escape stairs
      if (wx < -23.3 && wz < -5.2 && wz > -23.8) return true
      if (wx > 22.5 && wz < 4.5 && wz > -23.8) return true
      // Prevent walking off staircase side drops into lower floor
      if (wx > 17.5 && wx < 19.7 && wz > -13.0 && wz < -3.0) return true
      return false
    },
    maxRayDist: 62,
    maxExpansions: 1050,
  }
  const nav = new TacticalNav(navConfig)

  // Live animated state handles
  let alarmActive = false
  let exfilActive = false
  let vipEvacActive = false
  let vipEvacPadIdx = 0
  let mfState: MainframeVisualState = 'idle'
  let mfProgressBucket = -1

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
    alarmActive = active
    destructibles.setAlarmMode(active)
  }

  const setMainframeState = (state: MainframeVisualState, progress: number) => {
    const bucket = Math.round(Math.max(0, Math.min(1, progress)) * 20)
    if (state === mfState && bucket === mfProgressBucket) return
    mfState = state
    mfProgressBucket = bucket
    drawMainframeScreen(mfCtx, state, progress)
    mfTex.needsUpdate = true
    const accent =
      state === 'complete'
        ? 0x3cf296
        : state === 'uploading'
          ? 0xffb438
          : state === 'paused'
            ? 0xff4e38
            : 0x4ee6ff
    mfRingMat.color.setHex(accent)
    mfBeaconMat.color.setHex(accent).multiplyScalar(2.4)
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

  const surfaceAt = (pos: Vec, normal?: Vec, dynamicBody = false): SurfaceType => {
    if (dynamicBody) return 'metal'
    if (pos.y < 0.14 && (!normal || normal.y > 0.7)) {
      if (pos.x >= -20.2 && pos.x <= 19.6 && pos.z >= -13.2 && pos.z <= 2.2) return 'concrete'
      if (Math.abs(pos.x) <= 6.2 && pos.z >= 2.0 && pos.z <= 30.2) return 'concrete'
      if (
        Math.hypot(pos.x - COMPOUND_EXFIL_POS.x, pos.z - COMPOUND_EXFIL_POS.z) <= 4.6 ||
        Math.hypot(pos.x - COMPOUND_ALT_EXFIL_POS.x, pos.z - COMPOUND_ALT_EXFIL_POS.z) <= 4.6
      ) {
        return 'concrete'
      }
      return 'sand'
    }
    // Shipping containers & West/East exterior steel staircases
    if (
      (pos.x > -19.2 && pos.x < -15.8 && pos.z > 4.5 && pos.z < 11.9) ||
      (pos.x > 10.5 && pos.x < 17.9 && pos.z > 7.5 && pos.z < 10.9) ||
      (pos.x >= 19.6 && pos.x <= 23.0 && pos.z >= -13.0 && pos.z <= 4.6) ||
      (pos.x >= -23.7 && pos.x <= -20.2 && pos.z >= -13.0 && pos.z <= -5.2)
    ) {
      return 'metal'
    }
    return 'concrete'
  }

  const groundSurfaceAt = (pos: Vec): SurfaceType => {
    const footY = pos.y - 0.99
    if (footY > 0.25) {
      if (
        (pos.x >= 19.6 && pos.x <= 23.0 && pos.z >= -13.0 && pos.z <= 4.6) ||
        (pos.x >= -23.7 && pos.x <= -20.2 && pos.z >= -13.0 && pos.z <= -5.2)
      ) {
        return 'metal'
      }
      if (
        (pos.x > -19.2 && pos.x < -15.8 && pos.z > 4.5 && pos.z < 11.9) ||
        (pos.x > 10.5 && pos.x < 17.9 && pos.z > 7.5 && pos.z < 10.9)
      ) {
        return 'metal'
      }
      return 'concrete'
    }
    if (pos.x >= -20.2 && pos.x <= 19.6 && pos.z >= -13.2 && pos.z <= 2.2) return 'concrete'
    if (Math.abs(pos.x) <= 6.2 && pos.z >= 2.0 && pos.z <= 30.2) return 'concrete'
    if (
      Math.hypot(pos.x - COMPOUND_EXFIL_POS.x, pos.z - COMPOUND_EXFIL_POS.z) <= 4.6 ||
      Math.hypot(pos.x - COMPOUND_ALT_EXFIL_POS.x, pos.z - COMPOUND_ALT_EXFIL_POS.z) <= 4.6
    ) {
      return 'concrete'
    }
    return 'sand'
  }

  const animate = (time: number) => {
    destructibles.animateBeacons(time)
    returnConsole.animate(time)

    // Bio-containment pods subtle organic pulse & levitating scanner rings
    for (let i = 0; i < podCores.length; i++) {
      const p = 1.45 + 0.55 * Math.sin(time * (alarmActive ? 5.2 : 2.1) + i * 1.4)
      podCores[i].color.setHex(alarmActive ? 0xffa832 : 0x2cf298).multiplyScalar(p)
      podRings[i].position.y = 1.66 + Math.sin(time * 1.9 + i * 2.1) * 0.65
    }

    // Mainframe beacon pulse
    const mfSpeed = mfState === 'uploading' ? 8.0 : mfState === 'paused' ? 11.0 : 2.8
    const mfPulse = 1.6 + 1.1 * Math.sin(time * mfSpeed)
    const mfCol =
      mfState === 'complete'
        ? 0x3cf296
        : mfState === 'uploading'
          ? 0xffb438
          : mfState === 'paused'
            ? 0xff4e38
            : 0x4ee6ff
    mfBeaconMat.color.setHex(mfCol).multiplyScalar(mfPulse)
    mfRingMat.opacity = 0.28 + 0.25 * Math.sin(time * mfSpeed)

    // Extraction beacon flare animation when unlocked (green) or VIP evac active (urgent amber-red on active pad!)
    if (exfilActive || (vipEvacActive && vipEvacPadIdx === 0)) {
      const col = exfilActive ? 0x3cf296 : 0xff5a28
      const speed = exfilActive ? 4.2 : 7.8
      const ep = 0.55 + 0.35 * Math.sin(time * speed)
      exfilBeamMat.opacity = 0.26 + 0.14 * Math.sin(time * (speed + 1.4))
      exfilRingMat.opacity = ep
      for (let i = 0; i < exfilCornerLights.length; i++) {
        const lp = 1.8 + 1.4 * Math.sin(time * (speed + 1.8) + i * 1.57)
        exfilCornerLights[i].color.setHex(col).multiplyScalar(lp)
      }
    }
    if (vipEvacActive && vipEvacPadIdx === 1) {
      const speed = 7.8
      altBeamMat.opacity = 0.26 + 0.14 * Math.sin(time * (speed + 1.4))
      altRingMat.opacity = 0.55 + 0.35 * Math.sin(time * speed)
      for (let i = 0; i < altCornerLights.length; i++) {
        const lp = 1.8 + 1.4 * Math.sin(time * (speed + 1.8) + i * 1.57)
        altCornerLights[i].color.setHex(0xff5a28).multiplyScalar(lp)
      }
    }
  }

  const dispose = () => {
    for (const c of colliders) world.removeCollider(c, true)
    colliders.length = 0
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
    for (const pc of podCores) pc.dispose()
    for (const rm of podRingMats) rm.dispose()
    disposeSectorObject(scene, root)
  }

  return {
    id: 'mission',
    title: 'Blackglass Compound',
    locationHtml: 'LEVEL TEST <b>/</b> BLACKGLASS COMPOUND',
    missionKind: 'sabotage',
    contractTitle: 'CONTRACT // BLACKGLASS',
    hvtName: 'Dr. Kestrel',
    hvtTitle: 'Lead Director',
    root,
    spawn: new V(0, 0.93, 28.4),
    spawnYaw: 0,
    boundsRadius: 34,
    navBoundsLimit: 30.8,
    flankBoundsLimit: 29.6,
    destructibles,
    carvableBoxes,
    nav,
    cover: COMPOUND_COVER,
    crateCoverIds: [4, 5, 6],
    barrierCount: COMPOUND_BARRIERS.length,
    propsSpec: COMPOUND_PROPS,
    botSpawns: COMPOUND_INITIAL_BOTS,
    qrfSpawns: COMPOUND_QRF_BOTS,
    qrfLzPoints: [
      COMPOUND_ALT_EXFIL_POS.clone(),
      COMPOUND_EXFIL_POS.clone(),
      new V(8.5, 0, 7.5),
      new V(-12.5, 0, 7.0),
    ],
    terminals: [
      {
        id: 'mainframe',
        pos: COMPOUND_MAINFRAME_POS.clone(),
        radius: 3.2,
        label: 'JACK IN · EXTRACT DATA & UPLOAD VIRUS',
      },
      {
        id: 'return',
        pos: COMPOUND_RETURN_POS.clone(),
        radius: 3.1,
        label: 'RETURN TO DUSTFALL SANDBOX',
      },
    ],
    exfilPos: COMPOUND_EXFIL_POS.clone(),
    vipLayout: COMPOUND_VIP_LAYOUT,
    infiltrateBounds: { minX: -24.2, maxX: 24.2, minZ: -24.2, maxZ: 14.2 },
    surfaceAt,
    groundSurfaceAt,
    animate,
    setAlarmVisual,
    setMainframeState,
    setExfilActive,
    setVipEvacVisual,
    dispose,
  }
}
