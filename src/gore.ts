import * as T from 'three'
import {
  V,
  type Vec,
  bake,
  boneMat,
  box,
  capsule,
  cylinder,
  fleshMat,
  lathe,
  mesh,
  random,
  skinMat as artSkinMat,
  sphere,
  texture,
} from './art'
import { isSoftwareRenderMode, SUN_DIRECTION } from './shaders'
import { soldierPalette, type SoldierRole } from './soldier'
import {
  ALL_WOUND_KINDS,
  CORE_WOUND_KINDS,
  getWoundTextureSet,
  hasWoundTextureSet,
  prewarmWoundTextures,
  type WoundCoolingSpec,
  type WoundKind,
} from './impacts'
import type { SurfaceType } from './audio'
import { injectCarveDiscardOnly, type CarveUniforms } from './destruction'

const BLOOD_FRESH = 0xb80810
const BLOOD_DARK = 0x5c0408
const BLOOD_CLOT = 0x2e0407
const EMBER_HOT = 0xff8a24
const EMBER_BRIGHT = 0xffe06e
const CHAR_DARK = 0x1a1513
const BONE = 0xd6c7ae
const ARMOR_OLIVE = 0x525849
const ARMOR_TAN = 0x8f7c5e
const ARC_CYAN = 0x4df4ff
const ARC_WHITE = 0xdcfbff

const MAX_DROPS = 640
const MAX_STRANDS = 220
const MAX_SPARK_DROPS = 180
const MAX_MIST = 128
const MAX_GIBS = 96
const MAX_WOUNDS = 160
const MAX_MICRO_SPATTERS = 1024
const MAX_POOLS = 140

const _dummy = new T.Object3D()
const _color = new T.Color()
const _colorA = new T.Color()
const _colorB = new T.Color()
const _target = new V()
const _poolPos = new V()
const _spurtPos = new V()
const _spurtDir = new V()
const _spurtQuat = new T.Quaternion()
const _upRef = new V()
const _basisX = new V()
const _basisY = new V()
const _basisZ = new V()
const _rotMat = new T.Matrix4()
const _invGroup = new T.Matrix4()
const _localPos = new V()
const _localNorm = new V()
const _localTan = new V()
const _mistQ = new T.Quaternion()
const _zAxis = new V(0, 0, 1)
const _probeOrigin = new V()
const _probeDir = new V()
const _wallProbeDir = new V()
const _tanX = new V()
const _tanY = new V()
const _dripVel = new V()
const _spurtVel = new V()
const _mistVel = new V()
const _projWorldDecalMat = new T.Matrix4()
const _projInvWorldDecalMat = new T.Matrix4()
const _projWorldBox = new T.Box3()
const _projCorner = new V()
const _projOne = new V(1, 1, 1)
const _projBufA = new Float32Array(36)
const _projBufB = new Float32Array(36)
const _projToDecal = new T.Matrix4()
const _projFromDecal = new T.Matrix4()
const _projLocalBox = new T.Box3()
const _projLocalProjZ = new V()
const _projWorldProjZ = new V()
const _projTv0 = new V()
const _projTv1 = new V()
const _projTv2 = new V()
const _projE1 = new V()
const _projE2 = new V()
const _projFn = new V()
const _projWn = new V()
const _projWp = new V()
const _projActiveOverlays: DecalOverlayQuad[] = []

export type BloodSurfaceInfo = {
  point: Vec
  normal: Vec
  surface: SurfaceType
}

export type DecalOverlayQuad = {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
  nx: number
  ny: number
  nz: number
  planeD: number
}

export type StaticDecalTriQuery = (
  worldBox: T.Box3,
  visit: (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    nx: number,
    ny: number,
    nz: number,
  ) => boolean,
) => void

export type DecalReceiver = {
  meshes: T.Mesh[]
  staticTriangles?: StaticDecalTriQuery
  overlays?: readonly DecalOverlayQuad[]
  parent?: T.Object3D
  surface?: SurfaceType
}

export type DecalRayHit = BloodSurfaceInfo & {
  dynamicParent?: T.Object3D
  isVisual?: boolean
  overlayLift?: number
}

export type GoreEnvironmentProbe = {
  findFloor: (x: number, y: number, z: number, maxDist?: number) => BloodSurfaceInfo | null
  rayStatic: (origin: Vec, dir: Vec, maxDist: number) => BloodSurfaceInfo | null
  surfaceAt: (pos: Vec, normal?: Vec) => SurfaceType
  rayVisual?: (origin: Vec, dir: Vec, maxDist: number, includeDynamic?: boolean) => DecalRayHit | null
  collectDecalReceivers?: (worldBox: T.Box3, includeDynamic?: boolean) => DecalReceiver[]
  isPointCarved?: (x: number, y: number, z: number, pad?: number) => boolean
}

export type PoolOptions = {
  bladeTangent?: Vec | null
  slowBleed?: boolean
  /** SR-01 Oracle anti-coagulant hyper-thinned blood: spreads fluidly, drips briskly, and NEVER clots (uCoag = 0)! */
  nonClotting?: boolean
  style?: 'pool' | 'wall' | 'blade' | 'smear'
  dir?: Vec | null
  surface?: SurfaceType
  priority?: 0 | 1 | 2
  maxAge?: number
  skipProject?: boolean
  skipSecondary?: boolean
  forceProject?: boolean
  preferParent?: T.Object3D
  clipBounds?: readonly [number, number, number, number]
}

function surfaceToCode(surface: SurfaceType | undefined): number {
  return surface === 'sand' ? 1 : surface === 'metal' ? 2 : 0
}

type LimbTemplateKey = 'head' | 'armR' | 'armL' | 'leg'

export type SprayStyle =
  'ballistic' | 'pinhole' | 'heavy' | 'shotgun' | 'railgun' | 'blade' | 'blunt' | 'arc' | 'shrapnel'

export type DetailedWoundSpec = {
  kind: WoundKind
  localPos: Vec
  localNormal: Vec
  scale?: number
  localTangent?: Vec | null
  exitKind?: WoundKind
  exitPos?: Vec | null
  exitNormal?: Vec | null
  exitScale?: number
  extraPellets?: { localPos: Vec; localNormal: Vec }[]
}

type ArterialSpurt = {
  target: T.Object3D
  localDir: Vec
  ttl: number
  maxTtl: number
  timer: number
  intensity: number
  electric: boolean
  thermal: boolean
  railgun?: boolean
}

type Drop = {
  pos: Vec
  vel: Vec
  scale: Vec
  quat: T.Quaternion
  ttl: number
  max: number
  gravity: number
  baseSize: number
  baseLength: number
  roll: number
  clot: boolean
  electric: boolean
  grounded: boolean
  canSpatter: boolean
  floorY: number
  floorNormal: Vec
  floorSurface: SurfaceType
  lastProbeX: number
  lastProbeZ: number
}

type Gib = {
  pos: Vec
  vel: Vec
  rot: Vec
  euler: T.Euler
  scale: Vec
  ttl: number
  bounces: number
  color: number
  isMeat: boolean
  floorY: number
  floorNormal: Vec
  floorSurface: SurfaceType
  lastProbeX: number
  lastProbeZ: number
}

type SeveredPiece = {
  root: T.Group
  vel: Vec
  rot: Vec
  ttl: number
  trailTimer: number
  bounces: number
  radius: number
  bleeds: boolean
  thermal?: boolean
  floorY: number
  floorNormal: Vec
  floorSurface: SurfaceType
  lastProbeX: number
  lastProbeZ: number
  ownedMats?: T.Material[]
  ownedGeos?: T.BufferGeometry[]
}

type MistPuff = {
  pos: Vec
  vel: Vec
  size: number
  grow: number
  age: number
  maxAge: number
  rot: number
  rotSpd: number
  opacity: number
  drag: number
  rise: number
}

type BloodPoolUniforms = {
  uFlow: { value: number }
  uDrip: { value: number }
  uCoag: { value: number }
  uFade: { value: number }
  uSeed: { value: number }
  uIsWall: { value: number }
  uSurface: { value: number }
  uClipBounds: { value: T.Vector4 }
  uDataMap: { value: T.DataTexture }
}

type BloodPool = {
  mesh: T.Mesh
  parent: T.Object3D
  ownedGeo?: boolean
  age: number
  targetScaleX: number
  targetScaleY: number
  maxAge: number
  mat: T.MeshPhysicalMaterial
  uniforms?: BloodPoolUniforms
  thermal?: boolean
  electric?: boolean
  isWall?: boolean
  slowBleed?: boolean
  nonClotting?: boolean
  surface: SurfaceType
  priority: 0 | 1 | 2
  flowRate: number
  dripRate: number
  settled: boolean
}

type MicroSpatter = {
  pos: Vec
  age: number
  maxAge: number
  wetDur: number
}

type WoundMatTrack = {
  kind: WoundKind
  mat: T.MeshStandardMaterial
  cooling: WoundCoolingSpec
  meshes: T.Mesh[]
  owned: boolean
  done: boolean
  ageUniform?: { value: number }
}

type BodyWound = {
  group: T.Group
  age: number
  seed: number
  tracks: WoundMatTrack[]
}

type ThermalStumpTrack = {
  mesh: T.Mesh
  mat: T.MeshStandardMaterial
  age: number
  duration: number
  mode: 'thermal' | 'railgun'
}

type FluidDecalVariant = {
  map: T.CanvasTexture
  normalMap: T.DataTexture
  dataMap: T.DataTexture
}

function hash2D(ix: number, iy: number, seed: number) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function vnoise2D(x: number, y: number, seed: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2D(ix, iy, seed)
  const b = hash2D(ix + 1, iy, seed)
  const c = hash2D(ix, iy + 1, seed)
  const d = hash2D(ix + 1, iy + 1, seed)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function fbm2D(x: number, y: number, seed: number) {
  let v = 0
  let amp = 0.54
  let freq = 1
  for (let o = 0; o < 3; o++) {
    v += amp * vnoise2D(x * freq, y * freq, seed + o * 97)
    freq *= 2.09
    amp *= 0.48
  }
  return v
}

function buildSobelNormalMap(height: Float32Array, nSize: number, strength = 2.5) {
  // 1-pass gentle 3x3 smoothing prevents razor-sharp 1px normal spikes (eliminates white halo edges on thin streaks!)
  const smooth = new Float32Array(nSize * nSize)
  for (let y = 0; y < nSize; y++) {
    const ym = Math.max(0, y - 1)
    const yp = Math.min(nSize - 1, y + 1)
    for (let x = 0; x < nSize; x++) {
      const xm = Math.max(0, x - 1)
      const xp = Math.min(nSize - 1, x + 1)
      smooth[y * nSize + x] =
        (height[ym * nSize + xm] +
          2 * height[ym * nSize + x] +
          height[ym * nSize + xp] +
          2 * height[y * nSize + xm] +
          4 * height[y * nSize + x] +
          2 * height[y * nSize + xp] +
          height[yp * nSize + xm] +
          2 * height[yp * nSize + x] +
          height[yp * nSize + xp]) /
        16
    }
  }
  const nData = new Uint8Array(nSize * nSize * 4)
  for (let y = 0; y < nSize; y++) {
    const ym = Math.max(0, y - 1)
    const yp = Math.min(nSize - 1, y + 1)
    for (let x = 0; x < nSize; x++) {
      const xm = Math.max(0, x - 1)
      const xp = Math.min(nSize - 1, x + 1)
      const dx =
        (smooth[ym * nSize + xp] +
          2 * smooth[y * nSize + xp] +
          smooth[yp * nSize + xp] -
          (smooth[ym * nSize + xm] + 2 * smooth[y * nSize + xm] + smooth[yp * nSize + xm])) *
        strength
      const dy =
        (smooth[yp * nSize + xm] +
          2 * smooth[yp * nSize + x] +
          smooth[yp * nSize + xp] -
          (smooth[ym * nSize + xm] + 2 * smooth[ym * nSize + x] + smooth[ym * nSize + xp])) *
        strength
      const invLen = 1 / Math.hypot(dx, dy, 1)
      const off = (y * nSize + x) * 4
      nData[off] = Math.max(0, Math.min(255, (-dx * invLen * 0.5 + 0.5) * 255))
      nData[off + 1] = Math.max(0, Math.min(255, (dy * invLen * 0.5 + 0.5) * 255))
      nData[off + 2] = Math.max(0, Math.min(255, (invLen * 0.5 + 0.5) * 255))
      nData[off + 3] = 255
    }
  }
  const normalMap = new T.DataTexture(nData, nSize, nSize, T.RGBAFormat)
  normalMap.flipY = true
  normalMap.anisotropy = 8
  normalMap.generateMipmaps = true
  normalMap.minFilter = T.LinearMipmapLinearFilter
  normalMap.needsUpdate = true
  return normalMap
}

function finalizeFluidDataTex(data: Uint8Array, nSize: number) {
  const tex = new T.DataTexture(data, nSize, nSize, T.RGBAFormat)
  tex.flipY = true
  tex.anisotropy = 8
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}

/**
 * Colorize a fluid thickness/alpha canvas with calibrated Beer-Lambert sRGB hemoglobin tones
 * (bright enough to NEVER double-darken when used with mat.color = 0xffffff!).
 */
function shadeBeerLambertCanvas(canvas: HTMLCanvasElement, thicknessScale = 1): Uint8ClampedArray {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255
    if (a <= 0.008) {
      d[i + 3] = 0
      continue
    }
    const thick = Math.max(0, Math.min(1, ((d[i] / 255) * 0.65 + a * 0.35) * thicknessScale))
    // Rich oxygenated crimson at thin liquid edges -> deep glossy venous cherry in thick interior
    const r = 196 - thick * 102
    const g = 24 - thick * 17
    const b = 28 - thick * 19
    d[i] = Math.max(48, Math.min(255, Math.round(r)))
    d[i + 1] = Math.max(4, Math.min(255, Math.round(g)))
    d[i + 2] = Math.max(5, Math.min(255, Math.round(b)))
    d[i + 3] = Math.round(Math.min(255, Math.pow(a, 0.78) * 255))
  }
  ctx.putImageData(img, 0, 0)
  return d
}

/**
 * Generate a photorealistic domain-warped organic floor blood pool (ZERO clipart petals!):
 * - Asymmetric multi-lobe capillary puddle with fluid heightfield & organic channel fingering
 * - Clustered radial impact satellite droplets that appear IMMEDIATELY while the central pool creeps outward
 * - Packs thickness (R), flow arrival time (G), edge-drying priority (B), and crisp mask (A) in dataMap
 */
function buildFluidPoolVariant(seed: number): FluidDecalVariant {
  const r = random(seed)
  const nSize = 256
  const size = 512
  const fieldThick = new Float32Array(nSize * nSize)
  const fieldFlow = new Float32Array(nSize * nSize)
  const fieldAlpha = new Float32Array(nSize * nSize)

  // 3 asymmetric offset pooling lobes so no pool ever looks like a symmetric circle!
  const lobes: { x: number; y: number; rx: number; ry: number; ang: number; w: number }[] = [
    {
      x: (r() - 0.5) * 0.08,
      y: (r() - 0.5) * 0.08,
      rx: 0.46 + r() * 0.1,
      ry: 0.4 + r() * 0.1,
      ang: r() * Math.PI,
      w: 1.0,
    },
    {
      x: (r() - 0.5) * 0.34,
      y: (r() - 0.5) * 0.34,
      rx: 0.28 + r() * 0.12,
      ry: 0.22 + r() * 0.12,
      ang: r() * Math.PI,
      w: 0.88,
    },
    {
      x: (r() - 0.5) * 0.38,
      y: (r() - 0.5) * 0.38,
      rx: 0.24 + r() * 0.1,
      ry: 0.19 + r() * 0.1,
      ang: r() * Math.PI,
      w: 0.82,
    },
  ]
  const ox1 = r() * 40
  const oy1 = r() * 40
  const ox2 = r() * 40 + 17.3
  const oy2 = r() * 40 + 29.1
  const lobePre = lobes.map((lb) => ({
    x: lb.x,
    y: lb.y,
    ca: Math.cos(lb.ang),
    sa: Math.sin(lb.ang),
    invRx: 1 / lb.rx,
    invRy: 1 / lb.ry,
    w: lb.w,
  }))

  for (let y = 0; y < nSize; y++) {
    const v = (y / (nSize - 1)) * 2 - 1
    for (let x = 0; x < nSize; x++) {
      const u = (x / (nSize - 1)) * 2 - 1
      // Domain warp for realistic viscous liquid flow over uneven terrain
      const warpX = (fbm2D(u * 2.1 + ox1, v * 2.1 + oy1, seed + 11) - 0.5) * 0.38
      const warpY = (fbm2D(u * 2.1 + ox2, v * 2.1 + oy2, seed + 23) - 0.5) * 0.38
      const fineFinger = (fbm2D(u * 5.6 + ox1, v * 5.6 + oy2, seed + 41) - 0.5) * 0.17
      const wu = u + warpX
      const wv = v + warpY

      // Smooth-min union of asymmetric pooling lobes
      let bestVal = -9
      for (let li = 0; li < lobePre.length; li++) {
        const lb = lobePre[li]
        const dx = wu - lb.x
        const dy = wv - lb.y
        const lx = (dx * lb.ca + dy * lb.sa) * lb.invRx
        const ly = (-dx * lb.sa + dy * lb.ca) * lb.invRy
        const d = 1 - Math.hypot(lx, ly)
        const vLobe = d * lb.w
        if (vLobe > bestVal) bestVal = vLobe
      }
      const signed = bestVal + fineFinger
      // Keep organic puddle lobes strictly inside the decal quad so NO seed ever hits a flat square texture edge!
      const edgeBox = Math.max(Math.abs(u), Math.abs(v))
      const edgeFade = edgeBox > 0.74 ? Math.max(0, 1 - (edgeBox - 0.74) / 0.22) : 1
      const maskedSigned = signed * edgeFade - (1 - edgeFade) * 0.22
      const idx = y * nSize + x
      if (maskedSigned > -0.055) {
        // Crisp surface-tension meniscus ramp at puddle edge + porous capillary fringe
        const a = Math.max(0, Math.min(1, (maskedSigned + 0.055) / 0.115)) * edgeFade
        const thick = Math.max(0, Math.min(1, Math.pow(Math.max(0, maskedSigned + 0.02) / 0.58, 0.58)))
        const distNorm = Math.min(1, Math.hypot(u, v) / 0.88)
        const channelNoise = fbm2D(u * 3.8 + ox2, v * 3.8 + oy1, seed + 73)
        // Flow arrival: center appears immediately (0.04), outer fingers creep organically along channels (up to 0.94)
        const flow = Math.max(0.03, Math.min(0.95, (distNorm - 0.14) * 1.05 + (0.5 - channelNoise) * 0.24))
        fieldAlpha[idx] = a
        fieldThick[idx] = thick
        fieldFlow[idx] = flow
      } else {
        fieldFlow[idx] = 1.0
      }
    }
  }

  // Paint high-res 512px canvas from smooth bilinear upsample of the puddle field + razor-crisp impact satellite droplets!
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const img = ctx.createImageData(size, size)
  const pd = img.data
  for (let y = 0; y < size; y++) {
    const gy = (y / (size - 1)) * (nSize - 1)
    const y0 = Math.floor(gy)
    const y1 = Math.min(nSize - 1, y0 + 1)
    const ty = gy - y0
    for (let x = 0; x < size; x++) {
      const gx = (x / (size - 1)) * (nSize - 1)
      const x0 = Math.floor(gx)
      const x1 = Math.min(nSize - 1, x0 + 1)
      const tx = gx - x0
      const i00 = y0 * nSize + x0
      const i10 = y0 * nSize + x1
      const i01 = y1 * nSize + x0
      const i11 = y1 * nSize + x1
      const a =
        (fieldAlpha[i00] * (1 - tx) + fieldAlpha[i10] * tx) * (1 - ty) +
        (fieldAlpha[i01] * (1 - tx) + fieldAlpha[i11] * tx) * ty
      if (a <= 0.005) continue
      const th =
        (fieldThick[i00] * (1 - tx) + fieldThick[i10] * tx) * (1 - ty) +
        (fieldThick[i01] * (1 - tx) + fieldThick[i11] * tx) * ty
      const off = (y * size + x) * 4
      const vByte = Math.round(th * 255)
      pd[off] = vByte
      pd[off + 1] = vByte
      pd[off + 2] = vByte
      pd[off + 3] = Math.round(a * 255)
    }
  }
  ctx.putImageData(img, 0, 0)

  // Stamp clustered asymmetric radial impact satellite spatters (flow arrival = 0 so splash hits INSTANTLY!)
  const satCanvas = document.createElement('canvas')
  satCanvas.width = nSize
  satCanvas.height = nSize
  const sCtx = satCanvas.getContext('2d', { willReadFrequently: true })!
  const mid = size * 0.5
  const nMid = nSize * 0.5
  const clusterCount = 4
  const clusterAngs = Array.from({ length: clusterCount }, () => r() * Math.PI * 2)
  for (let i = 0; i < 34; i++) {
    const baseA = i < 24 ? clusterAngs[i % clusterCount] + (r() - 0.5) * 0.65 : r() * Math.PI * 2
    const dist = 128 + r() * 112
    const elongated = r() < 0.62
    const rx = (elongated ? 4.2 + r() * 10.5 : 2.2 + r() * 5.2) * (dist > 205 ? 0.65 : 1)
    const ry = elongated ? rx * (0.34 + r() * 0.24) : rx * (0.8 + r() * 0.3)
    const sx = mid + Math.cos(baseA) * dist
    const sy = mid + Math.sin(baseA) * dist
    const alpha = 0.72 + r() * 0.26

    const drawDrop = (c2: CanvasRenderingContext2D, cx2: number, cy2: number, rx2: number, ry2: number) => {
      c2.fillStyle = `rgba(180,180,180,${alpha})`
      c2.beginPath()
      c2.ellipse(cx2, cy2, rx2, ry2, baseA, 0, Math.PI * 2)
      c2.fill()
      if (elongated && rx2 > 5.5) {
        // Tapered trailing velocity tail pointing back toward center
        c2.beginPath()
        c2.moveTo(cx2 - Math.cos(baseA) * rx2 * 1.65, cy2 - Math.sin(baseA) * rx2 * 1.65)
        c2.lineTo(
          cx2 + Math.cos(baseA + Math.PI * 0.5) * ry2 * 0.7,
          cy2 + Math.sin(baseA + Math.PI * 0.5) * ry2 * 0.7,
        )
        c2.lineTo(
          cx2 - Math.cos(baseA + Math.PI * 0.5) * ry2 * 0.7,
          cy2 - Math.sin(baseA + Math.PI * 0.5) * ry2 * 0.7,
        )
        c2.closePath()
        c2.fill()
      }
    }
    drawDrop(ctx, sx, sy, rx, ry)
    drawDrop(
      sCtx,
      nMid + Math.cos(baseA) * (dist * 0.5),
      nMid + Math.sin(baseA) * (dist * 0.5),
      rx * 0.5,
      ry * 0.5,
    )
  }

  shadeBeerLambertCanvas(canvas, 1.0)

  const satData = sCtx.getImageData(0, 0, nSize, nSize).data
  const height = new Float32Array(nSize * nSize)
  const pack = new Uint8Array(nSize * nSize * 4)

  for (let i = 0; i < nSize * nSize; i++) {
    const satA = satData[i * 4 + 3] / 255
    const a = Math.max(fieldAlpha[i], satA)
    const thick = Math.max(fieldThick[i], satA * 0.62)
    // Impact satellites appear immediately (flow = 0.0), central puddle creeps outward!
    const flow = satA > 0.25 && fieldAlpha[i] < 0.35 ? 0.0 : fieldFlow[i]
    const edgeDry = Math.max(0, Math.min(1, 1 - thick * 1.18))
    // Realistic liquid puddle heightfield: flat glassy interior with subtle surface-tension meniscus lip at edge!
    const meniscusStep = Math.min(1, a / 0.65)
    height[i] = Math.pow(meniscusStep, 0.55) * 0.52 + thick * 0.08
    const off = i * 4
    pack[off] = Math.round(thick * 255)
    pack[off + 1] = Math.round(flow * 255)
    pack[off + 2] = Math.round(edgeDry * 255)
    pack[off + 3] = Math.round(a * 255)
  }

  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 16
  map.needsUpdate = true

  return {
    map,
    normalMap: buildSobelNormalMap(height, nSize, 2.35),
    dataMap: finalizeFluidDataTex(pack, nSize),
  }
}

/**
 * Generate a forensic high-velocity directional wall exit splatter (ZERO fuzzy circular airbrush halo!):
 * - Asymmetric multi-lobe ragged arterial burst + clustered needle velocity streaks + teardrop satellites
 * - Sinuous meandering gravity rivulets packed with normalized top-to-bottom drip progress in dataMap.B
 *   so wall blood visibly drips downward in real time after impact!
 */
function buildWallSplatterVariant(seed: number): FluidDecalVariant {
  const r = random(seed)
  const size = 512
  const nSize = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!

  // Dedicated 256px drip-progress buffer: 0 = instant burst/streaks, 16..250 = gravity rivulet progress!
  const dripCanvas = document.createElement('canvas')
  dripCanvas.width = nSize
  dripCanvas.height = nSize
  const dCtx = dripCanvas.getContext('2d', { willReadFrequently: true })!
  dCtx.clearRect(0, 0, nSize, nSize)

  const cx = size * (0.46 + r() * 0.08)
  const cy = size * (0.28 + r() * 0.08)

  // 1. Asymmetric organic broken arterial impact burst (clustered splash pools with natural gaps — NOT a solid pancake!)
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + (r() - 0.5) * 0.75
    const dist = i === 0 ? 0 : 14 + r() * 44
    const rx = (i === 0 ? 28 : 13) + r() * 22
    const ry = (i === 0 ? 24 : 11) + r() * 19
    ctx.fillStyle = `rgba(${205 + Math.round(r() * 50)},220,220,${0.86 + r() * 0.14})`
    ctx.beginPath()
    const pts = 14
    for (let k = 0; k <= pts; k++) {
      const ka = (k / pts) * Math.PI * 2
      const j = 0.65 + r() * 0.68
      const px = cx + Math.cos(a) * dist + Math.cos(ka) * rx * j
      const py = cy + Math.sin(a) * dist + Math.sin(ka) * ry * j
      if (k === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fill()
  }

  // 2. Clustered high-velocity directional cast-off streaks & varied teardrop comet splatters (NEVER uniform thin bicycle spokes!)
  const coneCount = 4
  const cones = Array.from(
    { length: coneCount },
    (_, idx) => (idx / coneCount) * Math.PI * 2 + (r() - 0.5) * 0.85,
  )
  for (let i = 0; i < 30; i++) {
    const a = i < 22 ? cones[i % coneCount] + (r() - 0.5) * 0.62 : r() * Math.PI * 2
    const startR = 16 + r() * 26
    const isLongWhip = i % 3 === 0
    const len = isLongWhip ? 68 + Math.pow(r(), 0.7) * 125 : 26 + r() * 58
    const baseW = isLongWhip ? 3.2 + r() * 5.5 : 4.2 + r() * 6.8
    const bend = (r() - 0.5) * 0.08
    ctx.fillStyle = `rgba(${185 + Math.round(r() * 65)},205,205,${0.8 + r() * 0.2})`
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a - 0.14) * startR, cy + Math.sin(a - 0.14) * startR)
    ctx.quadraticCurveTo(
      cx + Math.cos(a + bend) * (startR + len * 0.52),
      cy + Math.sin(a + bend) * (startR + len * 0.52),
      cx + Math.cos(a) * (startR + len),
      cy + Math.sin(a) * (startR + len),
    )
    ctx.lineTo(cx + Math.cos(a + 0.14) * startR, cy + Math.sin(a + 0.14) * startR)
    ctx.closePath()
    ctx.fill()

    // 1-3 realistic detached velocity teardrop comets & fine spatter drops fanning outward along the trajectory
    const beads = isLongWhip ? 3 : 2
    for (let b = 0; b < beads; b++) {
      const bd = startR + len + 6 + b * (12 + r() * 24) + r() * 14
      const bx = cx + Math.cos(a) * bd + (r() - 0.5) * 6
      const by = cy + Math.sin(a) * bd + (r() - 0.5) * 6
      if (bx < 10 || bx > size - 10 || by < 10 || by > size - 10) continue
      const brx = Math.max(2.6, baseW * (0.95 - b * 0.24) * (0.65 + r() * 0.6))
      const bry = Math.max(1.8, brx * (0.44 + r() * 0.26))
      ctx.beginPath()
      ctx.ellipse(bx, by, brx, bry, a, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Fine high-velocity micro-aerosol mist droplets speckled asymmetrically around the impact burst
  for (let i = 0; i < 64; i++) {
    const a = r() * Math.PI * 2
    const d = 32 + Math.pow(r(), 0.7) * 195
    const px = cx + Math.cos(a) * d
    const py = cy + Math.sin(a) * d
    if (px < 6 || px > size - 6 || py < 6 || py > size - 6) continue
    const rad = 1.2 + r() * 3.1
    ctx.fillStyle = `rgba(175,180,180,${0.62 + r() * 0.34})`
    ctx.beginPath()
    ctx.ellipse(px, py, rad * 1.45, rad * 0.72, a, 0, Math.PI * 2)
    ctx.fill()
  }

  // Snapshot core alpha BEFORE drawing animated gravity rivulets so we know which pixels belong to core vs drips
  const coreImg = ctx.getImageData(0, 0, size, size).data
  const coreMask256 = new Float32Array(nSize * nSize)
  for (let y = 0; y < nSize; y++) {
    const sy = Math.min(size - 1, y * 2)
    for (let x = 0; x < nSize; x++) {
      coreMask256[y * nSize + x] = coreImg[(sy * size + x * 2) * 4 + 3] / 255
    }
  }

  // 3. Sinuous meandering gravity rivulets trickling downward from heavy core accumulation points!
  const rivuletCount = 11
  for (let i = 0; i < rivuletCount; i++) {
    const lane = (i / (rivuletCount - 1) - 0.5) * 2
    const startX = cx + lane * 68 + (r() - 0.5) * 26
    const startY = cy + 6 + r() * 34
    const maxLen = Math.min(size - 16 - startY, 105 + Math.pow(r(), 0.75) * 225)
    if (maxLen < 35) continue
    const baseW = 2.4 + r() * 4.4
    const segs = 16
    const phase = r() * Math.PI * 2
    const drift = (r() - 0.5) * 16
    const speedDelay = r() * 0.24 // Staggered drip release times for lifelike gravity trickle!

    let px = startX
    let py = startY
    for (let s = 1; s <= segs; s++) {
      const t0 = (s - 1) / segs
      const t1 = s / segs
      const nx = startX + drift * t1 + Math.sin(t1 * Math.PI * 2.6 + phase) * (2.5 + baseW * 0.55)
      const ny = startY + maxLen * t1
      const w = baseW * (1.0 - t1 * 0.42) + (t1 > 0.85 ? baseW * 0.36 * ((t1 - 0.85) / 0.15) : 0)

      ctx.strokeStyle = `rgba(${210 + Math.round(t1 * 40)},220,220,${0.92 - t1 * 0.08})`
      ctx.lineWidth = w * 2
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(nx, ny)
      ctx.stroke()

      // Encode normalized drip arrival time (speedDelay..0.98) into dripCanvas red channel!
      const prog = Math.min(0.98, speedDelay + t1 * (0.96 - speedDelay))
      const byte = Math.max(12, Math.min(250, Math.round(prog * 255)))
      dCtx.strokeStyle = `rgb(${byte},${byte},${byte})`
      dCtx.lineWidth = Math.max(1.8, w * 1.15)
      dCtx.lineCap = 'round'
      dCtx.beginPath()
      dCtx.moveTo(px * 0.5, py * 0.5)
      dCtx.lineTo(nx * 0.5, ny * 0.5)
      dCtx.stroke()

      px = nx
      py = ny
    }
    // Plump surface-tension tear-drop bead at rivulet tip
    const tipR = baseW * (0.92 + r() * 0.3)
    ctx.fillStyle = 'rgba(245,245,245,0.98)'
    ctx.beginPath()
    ctx.ellipse(px, py + tipR * 0.2, tipR * 0.88, tipR * 1.18, 0, 0, Math.PI * 2)
    ctx.fill()
    const tipByte = Math.min(252, Math.round((speedDelay + 0.96 * (0.96 - speedDelay)) * 255))
    dCtx.fillStyle = `rgb(${tipByte},${tipByte},${tipByte})`
    dCtx.beginPath()
    dCtx.ellipse(px * 0.5, (py + tipR * 0.2) * 0.5, tipR * 0.55, tipR * 0.68, 0, 0, Math.PI * 2)
    dCtx.fill()
  }

  const fullImg = shadeBeerLambertCanvas(canvas, 1.04)
  const dripImg = dCtx.getImageData(0, 0, nSize, nSize).data
  const height = new Float32Array(nSize * nSize)
  const pack = new Uint8Array(nSize * nSize * 4)

  for (let y = 0; y < nSize; y++) {
    const sy = Math.min(size - 1, y * 2)
    for (let x = 0; x < nSize; x++) {
      const idx = y * nSize + x
      const sOff = (sy * size + x * 2) * 4
      const a = fullImg[sOff + 3] / 255
      const coreA = coreMask256[idx]
      const dripVal = dripImg[idx * 4] / 255
      const isRivulet = dripVal > 0.04 && coreA < 0.38
      const thick = Math.max(0, Math.min(1, a * (isRivulet ? 0.84 : 0.92)))
      height[idx] = Math.pow(Math.min(1, a / 0.72), 0.62) * 0.55
      const off = idx * 4
      pack[off] = Math.round(thick * 255)
      pack[off + 1] = 0 // Flow always 0 (wall impacts appear instantaneously!)
      pack[off + 2] = isRivulet ? Math.round(dripVal * 255) : 0 // B = gravity drip arrival progress!
      pack[off + 3] = Math.round(a * 255)
    }
  }

  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 16
  map.needsUpdate = true

  return {
    map,
    normalMap: buildSobelNormalMap(height, nSize, 2.2),
    dataMap: finalizeFluidDataTex(pack, nSize),
  }
}

/** Sleek whip-like directional blade cast-off splatter line (aligned to Katana / Monoblade cut plane!) */
function buildBladeSplatterVariant(seed: number): FluidDecalVariant {
  const r = random(seed)
  const size = 512
  const nSize = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const cy = size * 0.5
  const arcSign = r() < 0.5 ? 1 : -1

  for (let i = 0; i < 58; i++) {
    const u = i / 57
    const arch = Math.sin(u * Math.PI)
    const x = 22 + u * 468
    const curveY = cy + arcSign * (arch - 0.5) * 44 + (r() - 0.5) * (16 + arch * 44)
    const rx = 5 + arch * (14 + r() * 24)
    const ry = 2.2 + arch * (2.6 + r() * 5.2)
    const ang = arcSign * Math.cos(u * Math.PI) * 0.22 + (r() - 0.5) * 0.22
    ctx.fillStyle = `rgba(${185 + Math.round(arch * 60)},210,210,${0.72 + r() * 0.28})`
    ctx.beginPath()
    ctx.ellipse(x, curveY, rx, ry, ang, 0, Math.PI * 2)
    ctx.fill()
    // Fine satellite cast-off micro-beads flanking the slash arc
    if (i % 2 === 0) {
      const ox = x + (r() - 0.5) * 28
      const oy = curveY + (r() - 0.5) * 62
      ctx.beginPath()
      ctx.ellipse(ox, oy, 2 + r() * 5.5, 1.2 + r() * 2.4, ang, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const img = shadeBeerLambertCanvas(canvas, 0.96)
  const height = new Float32Array(nSize * nSize)
  const pack = new Uint8Array(nSize * nSize * 4)
  for (let y = 0; y < nSize; y++) {
    const sy = Math.min(size - 1, y * 2)
    for (let x = 0; x < nSize; x++) {
      const idx = y * nSize + x
      const a = img[(sy * size + x * 2) * 4 + 3] / 255
      const thick = a * 0.78
      height[idx] = Math.pow(a, 0.55) * 0.8 + Math.sin(Math.min(1, a) * Math.PI) * 0.2
      const off = idx * 4
      pack[off] = Math.round(thick * 255)
      pack[off + 1] = 0
      pack[off + 2] = Math.round((1 - thick) * 255)
      pack[off + 3] = Math.round(a * 255)
    }
  }

  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 16
  map.needsUpdate = true
  return {
    map,
    normalMap: buildSobelNormalMap(height, nSize, 3.6),
    dataMap: finalizeFluidDataTex(pack, nSize),
  }
}

/** Directional smeared blood drag trail / ragdoll body-slam smear (for crawling soldiers & wall impacts!) */
function buildSmearVariant(seed: number): FluidDecalVariant {
  const r = random(seed)
  const size = 512
  const nSize = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const cy = size * 0.5

  // Fibrous parallel smeared drag bands (thicker at leading contact end, feathering along drag direction)
  for (let i = 0; i < 20; i++) {
    const lane = (i / 19 - 0.5) * 2
    const y0 = cy + lane * 88 + (r() - 0.5) * 18
    const x0 = 42 + r() * 72
    const len = 180 + r() * 245
    const w = 4.5 + (1 - Math.abs(lane)) * (10 + r() * 14)
    const g = ctx.createLinearGradient(x0, y0, x0 + len, y0)
    g.addColorStop(0, `rgba(210,210,210,${0.76 + r() * 0.2})`)
    g.addColorStop(0.55, `rgba(180,180,180,${0.62 + r() * 0.25})`)
    g.addColorStop(1, 'rgba(140,140,140,0)')
    ctx.strokeStyle = g
    ctx.lineWidth = w
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.quadraticCurveTo(x0 + len * 0.5, y0 + (r() - 0.5) * 24, x0 + len, y0 + (r() - 0.5) * 18)
    ctx.stroke()
  }
  // Scattered wet droplets shaken loose along smear flanks
  for (let i = 0; i < 26; i++) {
    const x = 48 + r() * 410
    const y = cy + (r() - 0.5) * 210
    const rx = 2.5 + r() * 7.5
    const ry = 1.6 + r() * 3.8
    ctx.fillStyle = `rgba(195,195,195,${0.65 + r() * 0.3})`
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, (r() - 0.5) * 0.35, 0, Math.PI * 2)
    ctx.fill()
  }

  const img = shadeBeerLambertCanvas(canvas, 0.88)
  const height = new Float32Array(nSize * nSize)
  const pack = new Uint8Array(nSize * nSize * 4)
  for (let y = 0; y < nSize; y++) {
    const sy = Math.min(size - 1, y * 2)
    for (let x = 0; x < nSize; x++) {
      const idx = y * nSize + x
      const a = img[(sy * size + x * 2) * 4 + 3] / 255
      const thick = a * 0.68
      height[idx] = Math.pow(a, 0.58) * 0.72 + Math.sin(Math.min(1, a) * Math.PI) * 0.16
      const off = idx * 4
      pack[off] = Math.round(thick * 255)
      pack[off + 1] = 0
      pack[off + 2] = Math.round((1 - thick * 0.9) * 255)
      pack[off + 3] = Math.round(a * 255)
    }
  }

  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 16
  map.needsUpdate = true
  return {
    map,
    normalMap: buildSobelNormalMap(height, nSize, 3.2),
    dataMap: finalizeFluidDataTex(pack, nSize),
  }
}

/** 4x4 (512x512, 16 distinct tiles) forensic micro-spatter atlas for instanced drop-to-ground splatters! */
function buildMicroSpatterAtlas() {
  const grid = 4
  const tile = 128
  const size = grid * tile
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const r = random(6421)

  for (let idx = 0; idx < 16; idx++) {
    const gx = (idx % grid) * tile
    const gy = Math.floor(idx / grid) * tile
    const cx = gx + tile * 0.5
    const cy = gy + tile * 0.5
    ctx.save()
    ctx.beginPath()
    ctx.rect(gx + 3, gy + 3, tile - 6, tile - 6)
    ctx.clip()

    if (idx < 4) {
      // Gravity fall drop: crisp circular droplet with fine organic spined corona
      const rad = 20 + r() * 12
      ctx.fillStyle = 'rgba(215,215,215,0.96)'
      ctx.beginPath()
      for (let k = 0; k <= 16; k++) {
        const a = (k / 16) * Math.PI * 2
        const j = 0.82 + r() * 0.36
        const px = cx + Math.cos(a) * rad * j
        const py = cy + Math.sin(a) * rad * j
        if (k === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fill()
      for (let s = 0; s < 7; s++) {
        const a = (s / 7) * Math.PI * 2 + r() * 0.5
        const d = rad + 6 + r() * 14
        ctx.beginPath()
        ctx.ellipse(
          cx + Math.cos(a) * d,
          cy + Math.sin(a) * d,
          4.5 + r() * 4,
          2.2 + r() * 2,
          a,
          0,
          Math.PI * 2,
        )
        ctx.fill()
      }
    } else if (idx < 10) {
      // High-velocity directional teardrop comet spatter (+Y aligned to velocity!)
      const headY = cy - 18 - r() * 12
      const tailY = cy + 28 + r() * 18
      const w = 12 + r() * 7
      ctx.fillStyle = 'rgba(220,220,220,0.96)'
      ctx.beginPath()
      ctx.arc(cx, headY, w, Math.PI, 0, false)
      ctx.quadraticCurveTo(cx + w * 0.72, cy + 4, cx + w * 0.14, tailY)
      ctx.quadraticCurveTo(cx - w * 0.72, cy + 4, cx - w, headY)
      ctx.closePath()
      ctx.fill()
      // Detached pinpoint bead behind tail
      ctx.beginPath()
      ctx.ellipse(
        cx + (r() - 0.5) * 8,
        Math.min(gy + tile - 8, tailY + 10),
        2.5 + r() * 3,
        5 + r() * 4,
        0,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    } else if (idx < 14) {
      // Clustered 3-4 tiny splash micro-beads
      for (let b = 0; b < 4; b++) {
        const bx = cx + (r() - 0.5) * 56
        const by = cy + (r() - 0.5) * 62
        const rx = 5 + r() * 9
        const ry = rx * (0.65 + r() * 0.75)
        ctx.fillStyle = `rgba(210,210,210,${0.84 + r() * 0.16})`
        ctx.beginPath()
        ctx.ellipse(bx, by, rx, ry, r() * Math.PI, 0, Math.PI * 2)
        ctx.fill()
      }
    } else {
      // Whip-like thin directional arterial streak
      ctx.fillStyle = 'rgba(215,215,215,0.94)'
      ctx.beginPath()
      ctx.ellipse(cx, cy - 10, 6 + r() * 4, 34 + r() * 14, (r() - 0.5) * 0.18, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.ellipse(cx + (r() - 0.5) * 14, cy + 32, 3.5 + r() * 3, 9 + r() * 6, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  shadeBeerLambertCanvas(canvas, 0.92)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  map.needsUpdate = true
  return map
}

const POOL_SEEDS = [8813, 4177, 9203, 6359] as const
const WALL_SEEDS = [5527, 2791, 7433, 3911] as const
const BLADE_SEEDS = [3109, 6197, 8423] as const
const poolVariants: (FluidDecalVariant | undefined)[] = []
const wallVariants: (FluidDecalVariant | undefined)[] = []
const bladeVariants: (FluidDecalVariant | undefined)[] = []
let smearVariantCache: FluidDecalVariant | null = null
let microSpatterAtlasCache: T.CanvasTexture | null = null

// Non-blocking background texture prewarm queue for secondary blood/wound variants (zero combat stalls!)
const idleGoreQueue: Array<{ id: string; fn: () => T.Texture[] }> = []
const idleGoreQueued = new Set<string>()
let idleGoreTimer = 0
let idleGoreRic = 0
let idleGoreEnabled = false
let idleGoreTextureUpload: ((textures: T.Texture[]) => void) | null = null

function scheduleIdleGoreTick() {
  if (typeof window === 'undefined' || idleGoreTimer || idleGoreRic || idleGoreQueue.length === 0) return
  const runNext = () => {
    idleGoreTimer = 0
    idleGoreRic = 0
    const task = idleGoreQueue.shift()
    if (!task) return
    idleGoreQueued.delete(task.id)
    try {
      const textures = task.fn()
      if (textures.length > 0 && idleGoreTextureUpload) {
        idleGoreTextureUpload(textures)
      }
    } catch {}
    if (idleGoreQueue.length > 0) scheduleIdleGoreTick()
  }
  const ric = (
    window as unknown as {
      requestIdleCallback?: (
        cb: (d: { timeRemaining: () => number; didTimeout: boolean }) => void,
        opts?: { timeout: number },
      ) => number
    }
  ).requestIdleCallback
  idleGoreTimer = window.setTimeout(() => {
    idleGoreTimer = 0
    if (typeof ric === 'function') {
      idleGoreRic = ric(
        (deadline) => {
          idleGoreRic = 0
          if (deadline.timeRemaining() >= 8 || deadline.didTimeout) {
            runNext()
          } else {
            scheduleIdleGoreTick()
          }
        },
        { timeout: 650 },
      )
    } else {
      runNext()
    }
  }, 110)
}

function enqueueIdleGoreTask(id: string, fn: () => T.Texture[]) {
  if (typeof window === 'undefined' || idleGoreQueued.has(id)) return
  idleGoreQueued.add(id)
  idleGoreQueue.push({ id, fn })
  if (!idleGoreTimer && !idleGoreRic) scheduleIdleGoreTick()
}

function pickBuiltVariant(
  list: (FluidDecalVariant | undefined)[],
  requestedIdx: number,
): FluidDecalVariant | null {
  let builtCount = 0
  for (let i = 0; i < list.length; i++) {
    if (list[i]) builtCount++
  }
  if (builtCount === 0) return null
  let pick = requestedIdx % builtCount
  for (let i = 0; i < list.length; i++) {
    const v = list[i]
    if (!v) continue
    if (pick === 0) return v
    pick--
  }
  return list[0] ?? null
}

function getPoolVariant(idx: number): FluidDecalVariant {
  const i = idx % POOL_SEEDS.length
  const existing = poolVariants[i]
  if (existing) return existing
  if (idleGoreEnabled) {
    const fallback = pickBuiltVariant(poolVariants, idx)
    if (fallback) {
      enqueueIdleGoreTask(`pool:${i}`, () => {
        if (poolVariants[i]) return []
        const built = buildFluidPoolVariant(POOL_SEEDS[i])
        poolVariants[i] = built
        return [built.map, built.normalMap, built.dataMap]
      })
      return fallback
    }
  }
  return (poolVariants[i] ??= buildFluidPoolVariant(POOL_SEEDS[i]))
}
function getWallVariant(idx: number): FluidDecalVariant {
  const i = idx % WALL_SEEDS.length
  const existing = wallVariants[i]
  if (existing) return existing
  if (idleGoreEnabled) {
    const fallback = pickBuiltVariant(wallVariants, idx)
    if (fallback) {
      enqueueIdleGoreTask(`wall:${i}`, () => {
        if (wallVariants[i]) return []
        const built = buildWallSplatterVariant(WALL_SEEDS[i])
        wallVariants[i] = built
        return [built.map, built.normalMap, built.dataMap]
      })
      return fallback
    }
  }
  return (wallVariants[i] ??= buildWallSplatterVariant(WALL_SEEDS[i]))
}
function getBladeVariant(idx: number): FluidDecalVariant {
  const i = idx % BLADE_SEEDS.length
  const existing = bladeVariants[i]
  if (existing) return existing
  if (idleGoreEnabled) {
    const fallback = pickBuiltVariant(bladeVariants, idx)
    if (fallback) {
      enqueueIdleGoreTask(`blade:${i}`, () => {
        if (bladeVariants[i]) return []
        const built = buildBladeSplatterVariant(BLADE_SEEDS[i])
        bladeVariants[i] = built
        return [built.map, built.normalMap, built.dataMap]
      })
      return fallback
    }
  }
  return (bladeVariants[i] ??= buildBladeSplatterVariant(BLADE_SEEDS[i]))
}
function getSmearVariant(): FluidDecalVariant {
  return (smearVariantCache ??= buildSmearVariant(4909))
}
function getMicroSpatterAtlas(): T.CanvasTexture {
  return (microSpatterAtlasCache ??= buildMicroSpatterAtlas())
}

/**
 * Physically-based environment-aware creeping blood pool & animated gravity wall-drip shader!
 * - Organic FBM capillary expansion without sliding/zooming stickers
 * - Live gravity-driven wall rivulets with raised glossy advancing meniscus tear beads
 * - Surface-calibrated optical response:
 *     * Sand (uSurface == 1): absorbs into silica grain & desert ripples as rich dark crimson-rust stain (ZERO beige/grey sky mirror!)
 *     * Concrete (uSurface == 0): viscous glossy arterial pooling with porous capillary edge wicking & bounded specular Fresnel
 *     * Metal (uSurface == 2): non-porous razor-crisp cohesive surface-tension beading & fast wall runs
 * - Hardware boundary clipping (uClipBounds) so pools/splatters NEVER poke through walls or float off ledges/pillars!
 */
function createBloodPoolMaterial(
  variant: FluidDecalVariant,
  isWall: boolean,
  surface: SurfaceType = 'concrete',
  clipBounds: readonly [number, number, number, number] = [-0.5, 0.5, -0.5, 0.5],
  seed?: number,
): { mat: T.MeshPhysicalMaterial; uniforms: BloodPoolUniforms } {
  const surfCode = surfaceToCode(surface)
  const isSand = surface === 'sand'
  const isMetal = surface === 'metal'
  const uniforms: BloodPoolUniforms = {
    uFlow: { value: isWall ? 1.0 : 0.08 },
    uDrip: { value: isWall ? 0.0 : 1.0 },
    uCoag: { value: 0.0 },
    uFade: { value: 1.0 },
    uSeed: { value: seed ?? Math.random() * 100 },
    uIsWall: { value: isWall ? 1.0 : 0.0 },
    uSurface: { value: surfCode },
    uClipBounds: { value: new T.Vector4(clipBounds[0], clipBounds[1], clipBounds[2], clipBounds[3]) },
    uDataMap: { value: variant.dataMap },
  }

  const mat = new T.MeshPhysicalMaterial({
    map: variant.map,
    normalMap: variant.normalMap,
    normalScale: new T.Vector2(isSand ? 0.58 : isWall ? 0.85 : 0.95, isSand ? 0.58 : isWall ? 0.85 : 0.95),
    clearcoatNormalMap: variant.normalMap,
    clearcoatNormalScale: new T.Vector2(
      isSand ? 0.45 : isWall ? 0.75 : 0.85,
      isSand ? 0.45 : isWall ? 0.75 : 0.85,
    ),
    color: 0xffffff,
    roughness: isSand ? 0.36 : isMetal ? 0.065 : 0.09,
    metalness: 0.0,
    ior: 1.35,
    specularIntensity: isSand ? 0.16 : isMetal ? 0.52 : 0.42,
    clearcoat: isSand ? 0.28 : isMetal ? 0.9 : 0.82,
    clearcoatRoughness: isSand ? 0.22 : isMetal ? 0.038 : 0.055,
    envMapIntensity: isSand ? 0.12 : isWall ? 0.26 : 0.22,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  })

  mat.customProgramCacheKey = () => (isSoftwareRenderMode() ? '' : 'oso-blood-pool-v4')
  mat.onBeforeCompile = (shader) => {
    if (isSoftwareRenderMode()) return
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBloodWorldPos;
        varying vec2 vBloodLocalUv;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vBloodWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vBloodLocalUv = uv - 0.5;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDataMap;
        uniform float uFlow;
        uniform float uDrip;
        uniform float uCoag;
        uniform float uFade;
        uniform float uSeed;
        uniform float uIsWall;
        uniform float uSurface;
        uniform vec4 uClipBounds;
        varying vec3 vBloodWorldPos;
        varying vec2 vBloodLocalUv;

        float bloodHash21(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float bloodNoise2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(bloodHash21(i), bloodHash21(i + vec2(1.0, 0.0)), f.x),
            mix(bloodHash21(i + vec2(0.0, 1.0)), bloodHash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 bloodData = texture2D(uDataMap, vMapUv);
          float bThick = bloodData.r;
          float bFlowOrder = bloodData.g;
          float bThird = bloodData.b;
          float bMask = bloodData.a;

          float bIsSand = step(0.5, uSurface) * step(uSurface, 1.5);
          float bIsMetal = step(1.5, uSurface);

          // Surface micro-porosity (UV-locked on walls/moving crates so blood never swims!) & world desert sand ripples!
          vec2 surfCoord = uIsWall > 0.5 ? vBloodLocalUv * 2.4 : vBloodWorldPos.xz;
          float pore = bloodNoise2(surfCoord * 24.0 + uSeed) * 0.65 + bloodNoise2(surfCoord * 62.0 - uSeed) * 0.35;
          float sandGrain = bloodNoise2(surfCoord * 52.0 + uSeed * 0.37) * 0.58 + bloodNoise2(surfCoord * 138.0 - uSeed) * 0.42;
          float sandMacro = bloodNoise2(vBloodWorldPos.xz * 0.32 + vec2(3.7, 9.1));
          float sandRipple = sin(vBloodWorldPos.x * 4.2 + vBloodWorldPos.z * 2.1 + sandMacro * 5.2) * 0.5 + 0.5;

          // Geometry-smart boundary clipping against walls, ledges, steps, pillar corners & floor baseboards!
          float clipMask = 1.0;
          float wallPin = 0.0;
          float clipJitter = (pore - 0.5) * mix(0.032, 0.048, bIsSand) + (bloodNoise2(surfCoord * 7.5 + uSeed) - 0.5) * 0.026;
          if (uClipBounds.x > -0.495) {
            float m = vBloodLocalUv.x - uClipBounds.x + clipJitter;
            if (m < 0.0) discard;
            clipMask *= smoothstep(0.0, 0.034, m);
            wallPin = max(wallPin, 1.0 - smoothstep(0.0, 0.085, m));
          }
          if (uClipBounds.y < 0.495) {
            float m = uClipBounds.y - vBloodLocalUv.x + clipJitter;
            if (m < 0.0) discard;
            clipMask *= smoothstep(0.0, 0.034, m);
            wallPin = max(wallPin, 1.0 - smoothstep(0.0, 0.085, m));
          }
          if (uClipBounds.z > -0.495) {
            float m = vBloodLocalUv.y - uClipBounds.z + clipJitter;
            if (m < 0.0) discard;
            clipMask *= smoothstep(0.0, 0.034, m);
            wallPin = max(wallPin, 1.0 - smoothstep(0.0, 0.085, m));
          }
          if (uClipBounds.w < 0.495) {
            float m = uClipBounds.w - vBloodLocalUv.y + clipJitter;
            if (m < 0.0) discard;
            clipMask *= smoothstep(0.0, 0.034, m);
            wallPin = max(wallPin, 1.0 - smoothstep(0.0, 0.085, m));
          }

          float reveal = 1.0;
          float activeBead = 0.0;
          if (uIsWall > 0.5) {
            // Core burst + velocity streaks appear immediately (bThird < 0.04); gravity rivulets trickle down over time!
            if (bThird > 0.04) {
              float dripFront = uDrip + (pore - 0.5) * mix(0.03, 0.014, bIsMetal);
              reveal = smoothstep(bThird - 0.035, bThird + 0.015, dripFront);
              float beadD = (bThird - dripFront + 0.025) / 0.045;
              activeBead = exp(-(beadD * beadD)) * reveal;
            }
          } else {
            // Floor pools: impact satellites (bFlowOrder < 0.02) hit immediately; central puddle creeps along channels!
            if (bFlowOrder > 0.02) {
              float front = uFlow + (pore - 0.5) * mix(0.055, 0.09, bIsSand);
              reveal = smoothstep(bFlowOrder - 0.075, bFlowOrder + 0.035, front);
              float beadD = (bFlowOrder - front + 0.03) / 0.055;
              activeBead = exp(-(beadD * beadD)) * reveal * (1.0 - smoothstep(0.88, 1.0, uFlow));
            }
          }

          float effMask = clamp(bMask * reveal * clipMask, 0.0, 1.0);
          float poreBias = mix((pore - 0.5) * 0.14, (sandGrain - 0.5) * 0.28 + (sandRipple - 0.5) * 0.10, bIsSand);
          poreBias = mix(poreBias, (pore - 0.5) * 0.04, bIsMetal);
          float porousCut = smoothstep(mix(0.06, 0.12, bIsMetal), mix(0.24, 0.30, bIsSand), effMask + poreBias);
          if (porousCut * uFade < 0.012) discard;

          float effThick = clamp(bThick * reveal + activeBead * 0.38 + wallPin * 0.18 * effMask, 0.0, 1.0);
          float edgePriority = uIsWall > 0.5 ? (1.0 - effThick) : bThird;
          // Differential edge-first coagulation: thin rims dry & darken first while deep core stays rich wet crimson!
          float localCoag = clamp(uCoag * mix(0.42, 1.32, edgePriority) - effThick * 0.24, 0.0, 1.0);

          // Calibrated linear-space Beer-Lambert hemoglobin RGB: unmistakably deep visceral crimson & venous oxblood
          // (NEVER washes out to beige/lilac under desert sky, NEVER looks like flat paint-red!)
          vec3 freshRim = vec3(0.195, 0.0032, 0.0042);
          vec3 freshMid = vec3(0.132, 0.0018, 0.0026);
          vec3 freshCore = vec3(0.045, 0.0006, 0.0010);
          vec3 freshRgb = effThick < 0.36
            ? mix(freshRim, freshMid, effThick / 0.36)
            : mix(freshMid, freshCore, (effThick - 0.36) / 0.64);

          // Aged oxidized arterial oxblood (rich dark dried crimson-maroon that stays readable on sand & white/dark concrete!)
          vec3 dryEdge = vec3(0.082, 0.0019, 0.0026);
          vec3 dryCore = vec3(0.030, 0.0007, 0.0011);
          vec3 dryRgb = mix(dryEdge, dryCore, smoothstep(0.15, 0.85, effThick));

          vec3 bloodRgb = mix(freshRgb, dryRgb, localCoag);

          // Surface-specific substrate integration:
          // - Sand: capillary wicking darkens & saturates silica sand grains along wind ripples; thick core pools dark crimson
          // - Concrete: subtle damp porous rim darkening along stone pores
          // - Metal: clean non-porous cohesive edge (no fuzzy soak ring)
          float soakRing = smoothstep(0.04, 0.30, effMask) * (1.0 - smoothstep(0.30, 0.68, effMask));
          vec3 sandSoakRgb = mix(vec3(0.115, 0.0075, 0.0050), vec3(0.056, 0.0024, 0.0020), smoothstep(0.18, 0.78, effThick));
          sandSoakRgb *= (0.74 + 0.42 * sandGrain) * (0.90 + 0.20 * sandRipple);
          float sandCoreWet = smoothstep(0.46, 0.88, effThick) * (1.0 - localCoag * 0.78);
          vec3 sandFinalRgb = mix(sandSoakRgb, bloodRgb * (0.86 + 0.24 * sandGrain), sandCoreWet * 0.75 + 0.25);

          vec3 concreteRgb = bloodRgb * mix(1.0, 0.72, soakRing * (0.55 + 0.45 * pore));
          vec3 metalRgb = bloodRgb * mix(1.06, 0.96, localCoag);

          bloodRgb = mix(concreteRgb, sandFinalRgb, bIsSand);
          bloodRgb = mix(bloodRgb, metalRgb, bIsMetal);

          // Alpha: thick pools are near-opaque; sand edges feather organically into grains; metal stays crisp!
          float liquidAlpha = smoothstep(mix(0.24, 0.34, bIsSand), mix(0.64, 0.76, bIsSand), effMask);
          float edgeAlpha = mix(porousCut * 0.68, porousCut * 0.88, bIsSand);
          edgeAlpha = mix(edgeAlpha, smoothstep(0.14, 0.34, effMask), bIsMetal);
          float finalAlpha = clamp(mix(edgeAlpha, 0.97, liquidAlpha) * uFade, 0.0, 0.97);
          diffuseColor = vec4(bloodRgb, finalAlpha);

          float bloodWetness = clamp((1.0 - localCoag) * mix(0.24, 1.0, liquidAlpha) + activeBead * 0.38, 0.0, 1.0);
          float bloodMeniscus = smoothstep(0.26, 0.62, effMask) * (1.0 - smoothstep(0.62, 0.90, effMask)) + activeBead * 0.55 + wallPin * 0.35;
          float bSandWetCore = sandCoreWet * liquidAlpha;
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float concRough = mix(0.74, 0.095, bloodWetness) + (pore - 0.5) * 0.05 * (1.0 - bloodWetness);
        float sandRough = mix(0.92, 0.28, bSandWetCore) + (sandGrain - 0.5) * 0.14;
        float metalRough = mix(0.56, 0.065, bloodWetness);
        roughnessFactor = clamp(mix(mix(concRough, sandRough, bIsSand), metalRough, bIsMetal), 0.05, 0.98);`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        // Bound grazing-angle Fresnel specular on BOTH base layer & clearcoat so bright desert horizon sky NEVER bleaches blood beige/gray!
        float bWetSurfaceMask = mix(1.0, 0.14 * bSandWetCore, bIsSand);
        float bSpecDamp = mix(0.14, 0.58, bloodWetness) * bWetSurfaceMask;
        material.specularColor = vec3(0.022, 0.009, 0.009) * bSpecDamp;
        material.specularF90 = mix(0.03, mix(0.22, 0.32, bIsMetal), bloodWetness) * bWetSurfaceMask;
        #ifdef USE_CLEARCOAT
          float interiorWet = smoothstep(0.34, 0.76, effMask);
          float ccMax = mix(0.56, 0.74, bIsMetal);
          material.clearcoat = mix(0.015, ccMax, bloodWetness) * interiorWet * bWetSurfaceMask;
          material.clearcoatRoughness = mix(0.30, mix(0.052, 0.034, bIsMetal), bloodWetness);
          material.clearcoatF0 = vec3(0.015);
          material.clearcoatF90 = mix(0.04, mix(0.24, 0.34, bIsMetal), bloodWetness) * bWetSurfaceMask;
        #endif`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Keep indirect sky IBL reflections deep & controlled so dried/sand/concrete blood stays rich dark crimson (NEVER hazy grey/beige!)
        reflectedLight.indirectSpecular *= mix(1.0, 0.12, bIsSand) * mix(0.14, 0.58, bloodWetness);
        // Crisp sunlit crimson meniscus rim gleam on fresh wet liquid borders & advancing wall drip tips!
        float bNdv = clamp(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0, 1.0);
        float rimSparkle = pow(1.0 - bNdv, 3.2) * bloodWetness * (0.14 + bloodMeniscus * 0.42) * smoothstep(0.32, 0.72, effMask) * bWetSurfaceMask;
        reflectedLight.indirectSpecular += vec3(0.22, 0.014, 0.018) * rimSparkle;`,
      )
  }

  return { mat, uniforms }
}

/** Instanced micro-spatter material with per-instance UV atlas tile, surface-aware optics, & live wet-to-dried coagulation! */
function createMicroSpatterMaterial() {
  const mat = new T.MeshPhysicalMaterial({
    map: getMicroSpatterAtlas(),
    color: 0xffffff,
    roughness: 0.12,
    metalness: 0.0,
    ior: 1.35,
    specularIntensity: 0.38,
    clearcoat: 0.72,
    clearcoatRoughness: 0.05,
    envMapIntensity: 0.24,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  })
  mat.customProgramCacheKey = () => 'oso-micro-spatter-v2'
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aTile;
        attribute float aWet;
        attribute float aSurface;
        varying vec2 vSpatterUv;
        varying float vSpatterWet;
        varying float vSpatterSurface;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vSpatterUv = aTile.xy + uv * aTile.zw;
        vSpatterWet = aWet;
        vSpatterSurface = aSurface;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vSpatterUv;
        varying float vSpatterWet;
        varying float vSpatterSurface;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 sp = texture2D(map, vSpatterUv);
          if (sp.a < 0.04) discard;
          float spIsSand = step(0.5, vSpatterSurface) * step(vSpatterSurface, 1.5);
          // Shift smoothly from fresh arterial crimson to deep dark oxidized oxblood (darker & earthier on sand!)
          vec3 freshColS = sp.rgb * mix(vec3(1.0, 0.74, 0.74), vec3(0.76, 0.56, 0.52), spIsSand);
          vec3 dryColS = sp.rgb * mix(vec3(0.54, 0.42, 0.42), vec3(0.46, 0.36, 0.34), spIsSand);
          diffuseColor.rgb *= mix(dryColS, freshColS, vSpatterWet);
          diffuseColor.a *= sp.a;
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float spIsSandR = step(0.5, vSpatterSurface) * step(vSpatterSurface, 1.5);
        roughnessFactor = mix(mix(0.72, 0.09, vSpatterWet), mix(0.92, 0.52, vSpatterWet), spIsSandR);`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        float spIsSandL = step(0.5, vSpatterSurface) * step(vSpatterSurface, 1.5);
        float spWetMask = mix(1.0, 0.14, spIsSandL);
        material.specularF90 = mix(0.06, 0.30, vSpatterWet) * spWetMask;
        #ifdef USE_CLEARCOAT
          material.clearcoat = mix(0.04, 0.76, vSpatterWet) * spWetMask;
          material.clearcoatRoughness = mix(0.24, 0.05, vSpatterWet);
          material.clearcoatF0 = vec3(0.02);
          material.clearcoatF90 = mix(0.06, 0.32, vSpatterWet) * spWetMask;
        #endif`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float spIsSandE = step(0.5, vSpatterSurface) * step(vSpatterSurface, 1.5);
        reflectedLight.indirectSpecular *= mix(1.0, 0.15, spIsSandE) * mix(0.32, 0.85, vSpatterWet);`,
      )
  }
  return mat
}

/**
 * Optical airborne liquid blood shader on MeshPhysicalMaterial:
 * - Deep glossy venous core + backlit arterial ruby translucency when backlit by the desert sun!
 * - Prevents airborne droplets & beaded ribbons from ever looking like opaque flat plastic darts!
 */
function enhanceFluidBloodMaterial(mat: T.MeshPhysicalMaterial) {
  mat.customProgramCacheKey = () => (isSoftwareRenderMode() ? '' : 'oso-fluid-blood-v1')
  mat.onBeforeCompile = (shader) => {
    if (isSoftwareRenderMode()) return
    shader.uniforms.uSunDir = { value: SUN_DIRECTION }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFluidWorldPos;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 fWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fWp = instanceMatrix * fWp;
        #endif
        vFluidWorldPos = (modelMatrix * fWp).xyz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        varying vec3 vFluidWorldPos;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          vec3 fN = normalize(geometryNormal);
          vec3 fV = normalize(geometryViewDir);
          float fNdv = clamp(dot(fN, fV), 0.0, 1.0);
          // Deep Beer-Lambert core absorption + backlit translucent arterial ruby glow!
          vec3 toCam = normalize(vFluidWorldPos - cameraPosition);
          float backlit = pow(max(0.0, dot(toCam, uSunDir)), 2.6);
          float rimThin = pow(1.0 - fNdv, 1.85);
          reflectedLight.directDiffuse *= mix(0.58, 1.15, rimThin);
          reflectedLight.indirectDiffuse += vec3(0.75, 0.024, 0.032) * (rimThin * 0.42 + backlit * 0.65);
        }`,
      )
  }
}

/** Sculpted organic aerodynamic teardrop liquid globule (rounded front nose, sleek tapered tail, subtle asymmetry) */
function createFluidDropGeo() {
  const geo = new T.SphereGeometry(0.42, 9, 7)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    let y = pos.getY(i)
    let z = pos.getZ(i)
    // z in [-0.42, +0.42]: +Z is leading velocity nose (plump), -Z is trailing tail (tapered!)
    const u = z / 0.42 // -1..+1
    const taper = u < 0 ? 1.0 + u * 0.64 : 1.0 - u * 0.08
    const asym = 1.0 + 0.14 * Math.sin(u * 4.5 + x * 9.0) * Math.cos(y * 8.0)
    x *= taper * asym
    y *= taper * (2.0 - asym) * 0.94
    z = u < 0 ? z * 1.45 : z * 0.88
    pos.setXYZ(i, x, y, z)
  }
  geo.computeVertexNormals()
  return geo
}

/**
 * Sculpted Plateau-Rayleigh beaded fluid tendril along Z in [-0.5, +0.5]:
 * Sinuous S-curved liquid filament pinched into organic droplets & thin necks — NEVER a straight rigid cone!
 */
function createFluidStrandGeo() {
  const rings = 12
  const segs = 7
  const positions: number[] = []
  const indices: number[] = []

  for (let r = 0; r <= rings; r++) {
    const t = r / rings // 0 = trailing tail (-0.5), 1 = leading head (+0.5)
    const z = t - 0.5
    // Subtle organic sinusoidal S-curve spine so slow-mo ribbons curve gracefully through air!
    const spineX = Math.sin(t * Math.PI * 1.65) * 0.22
    const spineY = Math.cos(t * Math.PI * 1.2) * 0.14 - (1 - t) * (1 - t) * 0.16
    // Plateau-Rayleigh beading: gossamer tail -> pinched necks + rounded liquid beads -> plump leading head
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI)
    const beads = 0.58 + 0.42 * Math.sin(t * Math.PI * 4.5 - 0.6)
    const headBulge = Math.exp(-Math.pow((t - 0.86) / 0.14, 2)) * 0.48
    const rad = Math.max(0.03, (env * beads * 0.34 + headBulge) * (0.28 + 0.72 * t))

    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2
      const wobble = 1.0 + 0.12 * Math.sin(a * 2 + t * 7.0)
      positions.push(spineX + Math.cos(a) * rad * wobble, spineY + Math.sin(a) * rad * (2 - wobble), z)
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const sNext = (s + 1) % segs
      const a = r * segs + s
      const b = r * segs + sNext
      const c = (r + 1) * segs + s
      const d = (r + 1) * segs + sNext
      indices.push(a, b, c, b, d, c)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// 256px atomized fluid aerosol + micro-droplet spray mist texture (reads as liquid mist, NEVER dusty smoke!)
const mistTexture = texture(256, 256, (c) => {
  const r = random(7717)
  c.clearRect(0, 0, 256, 256)
  // Layered asymmetric soft aerosol core puffs
  const blobs: readonly [number, number, number, number][] = [
    [128, 128, 86, 0.58],
    [98, 114, 58, 0.42],
    [158, 122, 56, 0.42],
    [118, 154, 60, 0.36],
    [142, 96, 52, 0.34],
    [106, 144, 42, 0.3],
  ]
  for (const [bx, by, rad, a] of blobs) {
    const g = c.createRadialGradient(bx, by, rad * 0.05, bx, by, rad)
    g.addColorStop(0, `rgba(255,255,255,${a})`)
    g.addColorStop(0.5, `rgba(240,228,228,${a * 0.44})`)
    g.addColorStop(1, 'rgba(220,205,205,0)')
    c.fillStyle = g
    c.beginPath()
    c.arc(bx, by, rad, 0, Math.PI * 2)
    c.fill()
  }
  // Fine atomized micro-droplet stipple halo suspended in the aerosol cloud!
  for (let i = 0; i < 160; i++) {
    const a = r() * Math.PI * 2
    const dist = 16 + Math.pow(r(), 0.72) * 96
    const px = 128 + Math.cos(a) * dist
    const py = 128 + Math.sin(a) * dist
    const rad = 0.8 + r() * 2.2
    const falloff = Math.max(0, 1 - dist / 118)
    c.fillStyle = `rgba(255,248,248,${(0.32 + r() * 0.56) * falloff})`
    c.beginPath()
    c.ellipse(px, py, rad * 1.3, rad * 0.85, a, 0, Math.PI * 2)
    c.fill()
  }
})

function createMistMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      uMap: { value: mistTexture },
      uSunDir: { value: SUN_DIRECTION },
    },
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vColor = instanceColor;
        vAlpha = aAlpha;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vViewDir = normalize(wp.xyz - cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;

      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        // Multi-scale turbulent aerosol breakup + fine shimmering droplet micro-speckling!
        vec2 seed = vWorldPos.xz * 1.17 + vWorldPos.y * 0.83;
        float turb = vnoise(vUv * 4.8 + seed) * 0.55 + vnoise(vUv * 12.5 - seed * 1.4) * 0.45;
        float micro = vnoise(vUv * 34.0 + seed * 2.1);
        float billow = smoothstep(0.14, 0.8, tex.a * (0.58 + turb * 0.84) + smoothstep(0.76, 0.96, micro) * tex.a * 0.35);
        float a = billow * vAlpha;
        if (a < 0.01) discard;

        // Detect crimson blood aerosol vs thermal char / ionized cyan vapor so blood NEVER turns dusty orange!
        float isBlood = smoothstep(0.06, 0.22, vColor.r - max(vColor.g, vColor.b));
        float sunForward = pow(max(0.0, dot(normalize(vViewDir), uSunDir)), 2.8);
        float topRim = mix(0.58, 1.18, clamp(vUv.y * 0.72 + turb * 0.42, 0.0, 1.0));
        vec3 baseCol = vColor * tex.rgb * topRim;
        // Rich Beer-Lambert crimson core -> luminous sunlit backlit arterial ruby spray!
        vec3 bloodCore = vec3(0.24, 0.006, 0.009) * mix(0.65, 1.25, turb);
        vec3 bloodLit = vec3(0.86, 0.032, 0.036) * (0.38 + sunForward * 1.15 + smoothstep(0.78, 0.98, micro) * 0.55);
        vec3 bloodCol = mix(bloodLit, bloodCore, smoothstep(0.18, 0.78, billow));
        vec3 otherCol = baseCol + vColor * sunForward * 0.48;
        vec3 col = mix(otherCol, bloodCol, isBlood);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  })
}

const emberCol = new T.Color(EMBER_HOT)
const charCol = new T.Color(CHAR_DARK)
const arcCol = new T.Color(ARC_CYAN)

/**
 * Orient a planar wound quad with Z = normal and X aligned either to an explicit slash tangent
 * (for directional blades/lightsabers) or with Y pointing upward along local gravity (for downward blood drips).
 */
function buildWoundQuaternion(normal: Vec, outQuat: T.Quaternion, tangent?: Vec | null, randomSpin = false) {
  _basisZ.copy(normal)
  if (_basisZ.lengthSq() < 1e-6) _basisZ.set(0, 0, 1)
  else _basisZ.normalize()

  if (tangent && tangent.lengthSq() > 1e-6) {
    // Project slash tangent onto the surface plane
    _basisX.copy(tangent).addScaledVector(_basisZ, -tangent.dot(_basisZ))
    if (_basisX.lengthSq() < 1e-5) {
      _upRef.set(0, Math.abs(_basisZ.y) > 0.9 ? 0 : 1, Math.abs(_basisZ.y) > 0.9 ? 1 : 0)
      _basisX.crossVectors(_upRef, _basisZ)
    }
    _basisX.normalize()
    _basisY.crossVectors(_basisZ, _basisX).normalize()
  } else {
    // Align local +Y with body/world up projected onto the surface so blood drips run downward!
    _upRef.set(0, 1, 0)
    if (Math.abs(_basisZ.y) > 0.92) _upRef.set(0, 0, -1)
    _basisX.crossVectors(_upRef, _basisZ).normalize()
    _basisY.crossVectors(_basisZ, _basisX).normalize()
    if (randomSpin) {
      const a = Math.random() * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const rx = _basisX.x * ca + _basisY.x * sa
      const ry = _basisX.y * ca + _basisY.y * sa
      const rz = _basisX.z * ca + _basisY.z * sa
      _basisY.set(
        -_basisX.x * sa + _basisY.x * ca,
        -_basisX.y * sa + _basisY.y * ca,
        -_basisX.z * sa + _basisY.z * ca,
      )
      _basisX.set(rx, ry, rz)
    }
  }
  _rotMat.makeBasis(_basisX, _basisY, _basisZ)
  outQuat.setFromRotationMatrix(_rotMat)
}

function makeWoundMaterial(kind: WoundKind): {
  mat: T.MeshStandardMaterial
  cooling: WoundCoolingSpec
  ageUniform?: { value: number }
} {
  const set = getWoundTextureSet(kind)
  const c = set.cooling
  if (c.mode === 'blood') {
    const ageUniform = { value: 0 }
    const mat = new T.MeshPhysicalMaterial({
      map: set.map,
      normalMap: set.normalMap,
      normalScale: new T.Vector2(1.55, 1.55),
      clearcoatNormalMap: set.normalMap,
      clearcoatNormalScale: new T.Vector2(1.4, 1.4),
      roughnessMap: set.roughnessMap,
      roughness: c.roughStart,
      metalness: c.metalness,
      ior: 1.36,
      color: c.startColor,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      sheen: 0.42,
      sheenRoughness: 0.3,
      sheenColor: new T.Color(0x9a0810),
      envMapIntensity: 0.85,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    })
    // Animate downward arterial rivulets trickling fresh from the wound before super-soldier instant-clotting seals it!
    mat.customProgramCacheKey = () => (isSoftwareRenderMode() ? '' : 'oso-blood-wound-v1')
    mat.onBeforeCompile = (shader) => {
      if (isSoftwareRenderMode()) return
      shader.uniforms.uWoundAge = ageUniform
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWoundAge;`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          #ifdef USE_MAP
            // Progressively reveal lower gravity drip rivulets (vMapUv.y < 0.48) over uWoundAge 0..0.85!
            if (vMapUv.y < 0.48) {
              float dripTarget = 0.48 - clamp(uWoundAge / 0.82, 0.0, 1.0) * 0.52;
              float dripVis = smoothstep(dripTarget - 0.045, dripTarget + 0.055, vMapUv.y);
              diffuseColor.a *= dripVis;
              if (diffuseColor.a < 0.015) discard;
            }
          #endif`,
        )
    }
    return { mat, cooling: c, ageUniform }
  }
  const mat = new T.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new T.Vector2(1.35, 1.35),
    roughnessMap: set.roughnessMap,
    roughness: c.roughStart,
    metalness: c.metalness,
    color: c.startColor,
    emissive: c.emissivePeak > 0 ? c.emissiveStart : 0x000000,
    emissiveMap: set.emissiveMap,
    emissiveIntensity: c.emissivePeak,
    envMapIntensity: 1.1,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  })
  return { mat, cooling: c }
}

/** Organic sculpted fleshy chunk geometry for visceral gibs */
function createOrganicChunkGeo() {
  const geo = new T.IcosahedronGeometry(0.046, 1)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const warp = 0.72 + 0.4 * Math.sin(x * 42 + y * 31) * Math.cos(z * 45 - x * 27)
    pos.setXYZ(i, x * warp * 1.18, y * warp * 0.72, z * warp * 0.96)
  }
  geo.computeVertexNormals()
  return geo
}

function markPrefixDirty(attr: T.BufferAttribute | T.InstancedBufferAttribute | null, count: number) {
  if (!attr || count <= 0) return
  attr.clearUpdateRanges()
  attr.addUpdateRange(0, count * attr.itemSize)
  attr.needsUpdate = true
}

function markRangeDirty(
  attr: T.BufferAttribute | T.InstancedBufferAttribute | null,
  minIdx: number,
  maxIdx: number,
  activeCount: number,
  maxRanges = 32,
) {
  if (!attr || activeCount <= 0 || maxIdx < minIdx) return
  const endIdx = Math.min(maxIdx, activeCount - 1)
  if (endIdx < minIdx) return
  if (attr.updateRanges.length >= maxRanges) {
    attr.clearUpdateRanges()
    attr.addUpdateRange(0, activeCount * attr.itemSize)
  } else {
    attr.addUpdateRange(minIdx * attr.itemSize, (endIdx - minIdx + 1) * attr.itemSize)
  }
  attr.needsUpdate = true
}

/**
 * Soldier-of-Fortune style gore, weapon-specific PBR wounds (entry + exit + drips + scorch/arc cooling),
 * dismemberment debris, cauterized thermal stumps, and instant-clot seals.
 * Everything updates with `worldDt` so Bullet Time turns sprays, gibs, cooling embers, and flying limbs into slow-motion spectacle.
 */
export class GoreSystem {
  private drops: Drop[] = []
  private dropCount = 0
  private strands: Drop[] = []
  private strandCount = 0
  private sparkDrops: Drop[] = []
  private sparkDropCount = 0
  private mists: MistPuff[] = []
  private mistCount = 0
  private mistAlphas = new Float32Array(MAX_MIST)
  private mistAlphaAttr: T.InstancedBufferAttribute
  private microSpatters: MicroSpatter[] = []
  private microSpatterCount = 0
  private microSpatterCursor = 0
  private wetMicroIndices: number[] = []
  private wetMicroFlag = new Uint8Array(MAX_MICRO_SPATTERS)
  private microSpatterTiles = new Float32Array(MAX_MICRO_SPATTERS * 4)
  private microSpatterWets = new Float32Array(MAX_MICRO_SPATTERS)
  private microSpatterSurfaces = new Float32Array(MAX_MICRO_SPATTERS)
  private microSpatterTileAttr: T.InstancedBufferAttribute
  private microSpatterWetAttr: T.InstancedBufferAttribute
  private microSpatterSurfaceAttr: T.InstancedBufferAttribute
  private envProbe: GoreEnvironmentProbe | null = null
  private carveUniforms: CarveUniforms | null = null
  private poolMaxAge = 300
  private gibs: Gib[] = []
  private gibCount = 0
  private pieces: SeveredPiece[] = []
  private pools: BloodPool[] = []
  private poolVariantIdx = 0
  private wallVariantIdx = 0
  private bladeVariantIdx = 0
  private wounds: BodyWound[] = []
  private coolingWounds: BodyWound[] = []
  private spurts: ArterialSpurt[] = []
  private thermalStumps: ThermalStumpTrack[] = []
  private dropGeo = createFluidDropGeo()
  private strandGeo = createFluidStrandGeo()
  private sparkGeo = new T.BoxGeometry(1, 1, 1)
  private mistGeo = new T.PlaneGeometry(1, 1)
  private microSpatterGeo = new T.PlaneGeometry(1, 1)
  private chunkGeo = createOrganicChunkGeo()
  private poolGeo = new T.PlaneGeometry(1, 1)
  private woundGeo = new T.PlaneGeometry(0.175, 0.175)
  private dropMesh: T.InstancedMesh
  private strandMesh: T.InstancedMesh
  private sparkDropMesh: T.InstancedMesh
  private mistMesh: T.InstancedMesh
  private microSpatterMesh: T.InstancedMesh
  private gibMesh: T.InstancedMesh
  private mats = new Map<number, T.MeshStandardMaterial>()
  private limbTemplates = new Map<string, T.Group>()
  private cooledWoundMats = new Map<WoundKind, T.MeshStandardMaterial>()
  private cooledStumpMats: Partial<Record<'thermal' | 'railgun', T.MeshStandardMaterial>> = {}
  private cooledStumpMeshes = new Set<T.Mesh>()
  // Pinned prototype materials keep compiled dynamic gore WebGLPrograms alive (`usedTimes >= 1`) even between fights!
  private pinnedPrewarmMats: T.Material[] | null = null

  constructor(private scene: T.Scene) {
    this.woundGeo.userData.shared = true

    // Mirror-wet optical clearcoat PBR arterial droplets catching backlit sunlight & sky reflections!
    const wetBloodMat = new T.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.05,
      metalness: 0.02,
      ior: 1.36,
      specularIntensity: 0.85,
      clearcoat: 1.0,
      clearcoatRoughness: 0.018,
      sheen: 0.35,
      sheenColor: new T.Color(0xc81218),
      envMapIntensity: 1.45,
    })
    enhanceFluidBloodMaterial(wetBloodMat)

    this.dropMesh = new T.InstancedMesh(this.dropGeo, wetBloodMat, MAX_DROPS)
    this.dropMesh.castShadow = this.dropMesh.receiveShadow = false
    this.dropMesh.frustumCulled = false
    this.dropMesh.count = 0
    this.dropMesh.visible = false
    this.dropMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.dropMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_DROPS * 3), 3).setUsage(
      T.DynamicDrawUsage,
    )

    // Cohesive high-velocity Plateau-Rayleigh beaded arterial liquid tendrils (breathtaking in Bullet Time!)
    this.strandMesh = new T.InstancedMesh(this.strandGeo, wetBloodMat, MAX_STRANDS)
    this.strandMesh.castShadow = this.strandMesh.receiveShadow = false
    this.strandMesh.frustumCulled = false
    this.strandMesh.count = 0
    this.strandMesh.visible = false
    this.strandMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.strandMesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(MAX_STRANDS * 3),
      3,
    ).setUsage(T.DynamicDrawUsage)

    // HDR emissive sparks, molten embers, ionized cyan plasma & blunt dust droplets
    this.sparkDropMesh = new T.InstancedMesh(
      this.sparkGeo,
      new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      MAX_SPARK_DROPS,
    )
    this.sparkDropMesh.castShadow = this.sparkDropMesh.receiveShadow = false
    this.sparkDropMesh.frustumCulled = false
    this.sparkDropMesh.count = 0
    this.sparkDropMesh.visible = false
    this.sparkDropMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.sparkDropMesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(MAX_SPARK_DROPS * 3),
      3,
    ).setUsage(T.DynamicDrawUsage)

    // Pooled volumetric atomized arterial blood mist & thermal char vapor clouds (1 draw call!)
    this.mistAlphaAttr = new T.InstancedBufferAttribute(this.mistAlphas, 1).setUsage(T.DynamicDrawUsage)
    this.mistGeo.setAttribute('aAlpha', this.mistAlphaAttr)
    this.mistMesh = new T.InstancedMesh(this.mistGeo, createMistMaterial(), MAX_MIST)
    this.mistMesh.castShadow = this.mistMesh.receiveShadow = false
    this.mistMesh.frustumCulled = false
    this.mistMesh.count = 0
    this.mistMesh.visible = false
    this.mistMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mistMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_MIST * 3), 3).setUsage(
      T.DynamicDrawUsage,
    )
    this.mistMesh.renderOrder = 5

    // Pooled forensic drop-to-ground & wall-impact micro-spatter decals (1 draw call, 0 scene.children growth!)
    this.microSpatterTileAttr = new T.InstancedBufferAttribute(this.microSpatterTiles, 4).setUsage(
      T.DynamicDrawUsage,
    )
    this.microSpatterWetAttr = new T.InstancedBufferAttribute(this.microSpatterWets, 1).setUsage(
      T.DynamicDrawUsage,
    )
    this.microSpatterSurfaceAttr = new T.InstancedBufferAttribute(this.microSpatterSurfaces, 1).setUsage(
      T.DynamicDrawUsage,
    )
    this.microSpatterGeo.setAttribute('aTile', this.microSpatterTileAttr)
    this.microSpatterGeo.setAttribute('aWet', this.microSpatterWetAttr)
    this.microSpatterGeo.setAttribute('aSurface', this.microSpatterSurfaceAttr)
    this.microSpatterMesh = new T.InstancedMesh(
      this.microSpatterGeo,
      createMicroSpatterMaterial(),
      MAX_MICRO_SPATTERS,
    )
    this.microSpatterMesh.castShadow = false
    this.microSpatterMesh.receiveShadow = false
    this.microSpatterMesh.frustumCulled = false
    this.microSpatterMesh.count = 0
    this.microSpatterMesh.visible = false
    this.microSpatterMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.microSpatterMesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(MAX_MICRO_SPATTERS * 3),
      3,
    ).setUsage(T.DynamicDrawUsage)
    for (let i = 0; i < MAX_MICRO_SPATTERS; i++) {
      this.microSpatters.push({ pos: new V(0, -999, 0), age: 99, maxAge: 22, wetDur: 3.5 })
    }

    this.gibMesh = new T.InstancedMesh(
      this.chunkGeo,
      new T.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.18,
        metalness: 0.03,
        ior: 1.36,
        clearcoat: 0.92,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.15,
      }),
      MAX_GIBS,
    )
    this.gibMesh.castShadow = true
    this.gibMesh.receiveShadow = false
    this.gibMesh.frustumCulled = false
    this.gibMesh.count = 0
    this.gibMesh.visible = false
    this.gibMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.gibMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_GIBS * 3), 3).setUsage(
      T.DynamicDrawUsage,
    )

    scene.add(
      this.dropMesh,
      this.strandMesh,
      this.sparkDropMesh,
      this.mistMesh,
      this.microSpatterMesh,
      this.gibMesh,
    )
  }

  setEnvironmentProbe(probe: GoreEnvironmentProbe | null) {
    this.envProbe = probe
  }

  /** Bind shared WorldDestructionSystem carve uniforms so static blood pools & micro-spatters clip cleanly at HE/Nova rims. */
  setCarveUniforms(uniforms: CarveUniforms | null) {
    this.carveUniforms = uniforms
    if (uniforms) {
      injectCarveDiscardOnly(this.microSpatterMesh.material as T.Material, uniforms, -0.005)
    }
  }

  /** Sync battlefield blood pool persistence with corpse lifetime (minimum 45s so battle aftermath stays visceral). */
  setPoolPersistence(seconds: number) {
    this.poolMaxAge = Number.isFinite(seconds) ? Math.max(45, seconds) : Infinity
  }

  private resolveFloor(x: number, y: number, z: number, maxDist = 16.0): BloodSurfaceInfo {
    if (this.envProbe) {
      const hit = this.envProbe.findFloor(x, y + 0.35, z, maxDist)
      if (hit) return hit
    }
    return {
      point: new V(x, 0, z),
      normal: new V(0, 1, 0),
      surface: this.envProbe ? this.envProbe.surfaceAt(new V(x, 0, z), _upRef.set(0, 1, 0)) : 'concrete',
    }
  }

  /** Stamp a crisp pooled wet surface-aware micro-spatter droplet onto any floor, slope, crater, or wall (1 draw call!) */
  addMicroSpatter(
    pos: Vec,
    normal: Vec,
    dir?: Vec | null,
    scale = 0.11,
    isWall = false,
    surface?: SurfaceType,
  ) {
    const idx = this.microSpatterCursor
    this.microSpatterCursor = (this.microSpatterCursor + 1) % MAX_MICRO_SPATTERS
    if (this.microSpatterCount < MAX_MICRO_SPATTERS) this.microSpatterCount++

    const resolvedSurf: SurfaceType =
      surface ?? (this.envProbe ? this.envProbe.surfaceAt(pos, normal) : 'concrete')
    const speedH = dir ? Math.hypot(dir.x, dir.z) : 0
    const tileIdx =
      speedH > 2.2
        ? 4 + Math.floor(Math.random() * 6) // Directional velocity teardrop comet
        : Math.random() < 0.45
          ? Math.floor(Math.random() * 4) // Gravity spined drop
          : 10 + Math.floor(Math.random() * 6) // Clustered splash beads / dash
    const gx = tileIdx % 4
    const gy = Math.floor(tileIdx / 4)
    const pad = 0.004
    const tOff = idx * 4
    this.microSpatterTiles[tOff] = gx * 0.25 + pad
    this.microSpatterTiles[tOff + 1] = (3 - gy) * 0.25 + pad
    this.microSpatterTiles[tOff + 2] = 0.25 - pad * 2
    this.microSpatterTiles[tOff + 3] = 0.25 - pad * 2
    this.microSpatterWets[idx] = 1.0
    this.microSpatterSurfaces[idx] = surfaceToCode(resolvedSurf)

    const s = this.microSpatters[idx]
    s.pos.copy(pos)
    s.age = 0
    s.maxAge = 45 + Math.random() * 15
    s.wetDur = resolvedSurf === 'sand' ? 2.2 + Math.random() * 1.8 : 4.2 + Math.random() * 3.4
    if (this.wetMicroFlag[idx] === 0) {
      this.wetMicroFlag[idx] = 1
      this.wetMicroIndices.push(idx)
    }

    _dummy.position.copy(pos)
    const normLen = normal.lengthSq()
    const n = normLen > 1e-6 ? _localNorm.copy(normal).normalize() : _localNorm.set(0, 1, 0)
    const lift = (isWall ? 0.02 : 0.017) + (idx % 24) * 0.00014
    _dummy.position.addScaledVector(n, lift)
    if (isWall || Math.abs(n.y) < 0.96) {
      // Align cleanly to vertical walls, sloped ramps, stairs, and sculpted crater bowls!
      const tan = !isWall && dir && speedH > 0.4 ? dir : null
      buildWoundQuaternion(n, _dummy.quaternion, tan, !tan)
    } else {
      _dummy.rotation.set(
        -Math.PI / 2,
        0,
        dir && speedH > 0.4 ? Math.atan2(dir.x, dir.z) : Math.random() * Math.PI * 2,
      )
    }
    const elong = speedH > 1.8 ? Math.min(2.25, 1.0 + speedH * 0.14) : 0.85 + Math.random() * 0.35
    _dummy.scale.set(scale * (0.78 + Math.random() * 0.48), scale * elong, 1)
    _dummy.updateMatrix()
    this.microSpatterMesh.setMatrixAt(idx, _dummy.matrix)
    const shade = 0.84 + Math.random() * 0.28
    _color.setRGB(shade, shade * 0.92, shade * 0.92)
    this.microSpatterMesh.setColorAt(idx, _color)

    markRangeDirty(this.microSpatterMesh.instanceMatrix, idx, idx, this.microSpatterCount)
    markRangeDirty(this.microSpatterMesh.instanceColor, idx, idx, this.microSpatterCount)
    markRangeDirty(this.microSpatterTileAttr, idx, idx, this.microSpatterCount)
    markRangeDirty(this.microSpatterWetAttr, idx, idx, this.microSpatterCount)
    markRangeDirty(this.microSpatterSurfaceAttr, idx, idx, this.microSpatterCount)
    this.microSpatterMesh.count = this.microSpatterCount
    this.microSpatterMesh.visible = true
  }

  /** Spawn a glistening cohesive sinuous Plateau-Rayleigh arterial liquid tendril streaking along velocity */
  private spawnStrand(
    pos: Vec,
    vel: Vec,
    color: number,
    ttl: number,
    radius: number,
    length: number,
    floorHint?: BloodSurfaceInfo,
  ) {
    let idx: number
    if (this.strandCount < MAX_STRANDS) {
      idx = this.strandCount++
      if (idx === this.strands.length) {
        this.strands.push({
          pos: new V(),
          vel: new V(),
          scale: new V(1, 1, 1),
          quat: new T.Quaternion(),
          ttl: 0,
          max: 0,
          gravity: 14.5,
          baseSize: 0.01,
          baseLength: 0.22,
          roll: 0,
          clot: true,
          electric: false,
          grounded: false,
          canSpatter: true,
          floorY: 0,
          floorNormal: new V(0, 1, 0),
          floorSurface: 'concrete',
          lastProbeX: 0,
          lastProbeZ: 0,
        })
      }
    } else {
      idx = 0
      let minTtl = this.strands[0].ttl
      for (let i = 1; i < MAX_STRANDS; i++) {
        if (this.strands[i].ttl < minTtl) {
          minTtl = this.strands[i].ttl
          idx = i
        }
      }
    }
    const fl = floorHint ?? this.resolveFloor(pos.x, pos.y, pos.z)
    const d = this.strands[idx]
    d.ttl = d.max = ttl
    d.pos.copy(pos)
    d.vel.copy(vel)
    d.gravity = 14.8
    d.baseSize = radius
    d.baseLength = length
    d.roll = Math.random() * Math.PI * 2
    d.clot = true
    d.electric = false
    d.grounded = false
    d.canSpatter = true
    d.floorY = fl.point.y
    d.floorNormal.copy(fl.normal)
    d.floorSurface = fl.surface
    d.lastProbeX = pos.x
    d.lastProbeZ = pos.z
    d.scale.set(radius, radius, length)
    _target.copy(pos).add(vel)
    _dummy.position.copy(pos)
    _dummy.scale.copy(d.scale)
    _dummy.lookAt(_target)
    _mistQ.setFromAxisAngle(_zAxis, d.roll)
    _dummy.quaternion.multiply(_mistQ)
    _dummy.updateMatrix()
    d.quat.copy(_dummy.quaternion)
    this.strandMesh.setMatrixAt(idx, _dummy.matrix)
    _color.setHex(color)
    this.strandMesh.setColorAt(idx, _color)
    markRangeDirty(this.strandMesh.instanceMatrix, idx, idx, this.strandCount)
    markRangeDirty(this.strandMesh.instanceColor, idx, idx, this.strandCount)
    this.strandMesh.count = this.strandCount
    this.strandMesh.visible = true
  }

  private lambert(color: number) {
    let m = this.mats.get(color)
    if (!m) {
      const wet = color === BLOOD_DARK || color === BLOOD_FRESH
      m = new T.MeshStandardMaterial({
        color,
        roughness: wet ? 0.16 : 0.78,
        metalness: 0.04,
        envMapIntensity: wet ? 1.45 : 0.8,
      })
      this.mats.set(color, m)
    }
    return m
  }

  /** Spawn a translucent hanging crimson blood aerosol mist or acrid thermal char cloud! */
  spawnMist(
    pos: Vec,
    vel: Vec,
    opts: {
      color?: number
      size?: number
      grow?: number
      life?: number
      opacity?: number
      drag?: number
      rise?: number
    } = {},
  ) {
    let idx: number
    if (this.mistCount < MAX_MIST) {
      idx = this.mistCount++
      if (idx === this.mists.length) {
        this.mists.push({
          pos: new V(),
          vel: new V(),
          size: 0.22,
          grow: 0.65,
          age: 0,
          maxAge: 0.7,
          rot: 0,
          rotSpd: 0,
          opacity: 0.45,
          drag: 3.4,
          rise: 0.1,
        })
      }
    } else {
      idx = 0
      let oldest = -1
      for (let i = 0; i < MAX_MIST; i++) {
        const r = this.mists[i].age / this.mists[i].maxAge
        if (r > oldest) {
          oldest = r
          idx = i
        }
      }
    }
    const m = this.mists[idx]
    m.pos.copy(pos)
    m.vel.copy(vel)
    m.size = opts.size ?? 0.26
    m.grow = opts.grow ?? 0.75
    m.age = 0
    m.maxAge = opts.life ?? 0.62
    m.rot = Math.random() * Math.PI * 2
    m.rotSpd = (Math.random() - 0.5) * 1.4
    m.opacity = opts.opacity ?? 0.48
    m.drag = opts.drag ?? 3.6
    m.rise = opts.rise ?? 0.08
    _color.setHex(opts.color ?? 0x8a0c12)
    this.mistMesh.setColorAt(idx, _color)
    this.mistAlphas[idx] = m.opacity
    _dummy.position.copy(m.pos)
    _dummy.rotation.set(0, 0, m.rot)
    _dummy.scale.setScalar(m.size)
    _dummy.updateMatrix()
    this.mistMesh.setMatrixAt(idx, _dummy.matrix)
    markRangeDirty(this.mistMesh.instanceColor, idx, idx, this.mistCount)
    markRangeDirty(this.mistAlphaAttr, idx, idx, this.mistCount)
    markRangeDirty(this.mistMesh.instanceMatrix, idx, idx, this.mistCount)
    this.mistMesh.count = this.mistCount
    this.mistMesh.visible = true
  }

  private spawnDrop(
    pos: Vec,
    vel: Vec,
    color: number,
    ttl: number,
    size: number,
    clot = true,
    electric = false,
    canSpatter = true,
    floorHint?: BloodSurfaceInfo,
  ) {
    if (electric) {
      let idx: number
      if (this.sparkDropCount < MAX_SPARK_DROPS) {
        idx = this.sparkDropCount++
        if (idx === this.sparkDrops.length) {
          this.sparkDrops.push({
            pos: new V(),
            vel: new V(),
            scale: new V(1, 1, 1),
            quat: new T.Quaternion(),
            ttl: 0,
            max: 0,
            gravity: 6.5,
            baseSize: 0.015,
            baseLength: 0.04,
            roll: 0,
            clot: false,
            electric: true,
            grounded: false,
            canSpatter: false,
            floorY: 0,
            floorNormal: new V(0, 1, 0),
            floorSurface: 'concrete',
            lastProbeX: 0,
            lastProbeZ: 0,
          })
        }
      } else {
        idx = 0
        let minTtl = this.sparkDrops[0].ttl
        for (let i = 1; i < MAX_SPARK_DROPS; i++) {
          if (this.sparkDrops[i].ttl < minTtl) {
            minTtl = this.sparkDrops[i].ttl
            idx = i
          }
        }
      }
      const fl = floorHint ?? this.resolveFloor(pos.x, pos.y, pos.z)
      const d = this.sparkDrops[idx]
      d.ttl = d.max = ttl
      d.pos.copy(pos)
      d.vel.copy(vel)
      d.gravity = color === CHAR_DARK ? 2.5 : 7.5
      d.baseSize = size
      d.baseLength = size * 2.6
      d.roll = 0
      d.clot = false
      d.electric = true
      d.grounded = false
      d.canSpatter = false
      d.floorY = fl.point.y
      d.floorNormal.copy(fl.normal)
      d.floorSurface = fl.surface
      d.lastProbeX = pos.x
      d.lastProbeZ = pos.z
      d.scale.set(size * 0.72, size * 0.72, size * 2.4)
      _target.copy(pos).add(vel)
      _dummy.position.copy(pos)
      _dummy.scale.copy(d.scale)
      _dummy.lookAt(_target)
      _dummy.updateMatrix()
      d.quat.copy(_dummy.quaternion)
      this.sparkDropMesh.setMatrixAt(idx, _dummy.matrix)
      const hdr = color === CHAR_DARK || color === BLOOD_CLOT || color === 0x9c8e7c ? 1.0 : 1.75
      _color.setHex(color).multiplyScalar(hdr)
      this.sparkDropMesh.setColorAt(idx, _color)
      markRangeDirty(this.sparkDropMesh.instanceMatrix, idx, idx, this.sparkDropCount)
      markRangeDirty(this.sparkDropMesh.instanceColor, idx, idx, this.sparkDropCount)
      this.sparkDropMesh.count = this.sparkDropCount
      this.sparkDropMesh.visible = true
      return
    }

    let idx: number
    if (this.dropCount < MAX_DROPS) {
      idx = this.dropCount++
      if (idx === this.drops.length) {
        this.drops.push({
          pos: new V(),
          vel: new V(),
          scale: new V(1, 1, 1),
          quat: new T.Quaternion(),
          ttl: 0,
          max: 0,
          gravity: 15,
          baseSize: 0.014,
          baseLength: 0.032,
          roll: 0,
          clot: true,
          electric: false,
          grounded: false,
          canSpatter: true,
          floorY: 0,
          floorNormal: new V(0, 1, 0),
          floorSurface: 'concrete',
          lastProbeX: 0,
          lastProbeZ: 0,
        })
      }
    } else {
      idx = 0
      let minTtl = this.drops[0].ttl
      for (let i = 1; i < MAX_DROPS; i++) {
        if (this.drops[i].ttl < minTtl) {
          minTtl = this.drops[i].ttl
          idx = i
        }
      }
    }
    const fl = floorHint ?? this.resolveFloor(pos.x, pos.y, pos.z)
    const d = this.drops[idx]
    d.ttl = d.max = ttl
    d.pos.copy(pos)
    d.vel.copy(vel)
    d.gravity = 15.8
    d.baseSize = size
    d.baseLength = size
    d.roll = Math.random() * Math.PI * 2
    d.clot = clot
    d.electric = false
    d.grounded = false
    d.canSpatter = canSpatter
    d.floorY = fl.point.y
    d.floorNormal.copy(fl.normal)
    d.floorSurface = fl.surface
    d.lastProbeX = pos.x
    d.lastProbeZ = pos.z
    // Velocity-coupled fluid teardrop elongation (fast = sleek stretched drop, slow = cohesive liquid bead!)
    const spd = vel.length()
    const stretch = 1.0 + Math.min(2.65, spd * 0.22)
    const rad = size / Math.pow(stretch, 0.24)
    d.scale.set(rad, rad * 0.94, size * stretch)
    _target.copy(pos).add(vel)
    _dummy.position.copy(pos)
    _dummy.scale.copy(d.scale)
    _dummy.lookAt(_target)
    _mistQ.setFromAxisAngle(_zAxis, d.roll)
    _dummy.quaternion.multiply(_mistQ)
    _dummy.updateMatrix()
    d.quat.copy(_dummy.quaternion)
    this.dropMesh.setMatrixAt(idx, _dummy.matrix)
    _color.setHex(color)
    this.dropMesh.setColorAt(idx, _color)
    markRangeDirty(this.dropMesh.instanceMatrix, idx, idx, this.dropCount)
    markRangeDirty(this.dropMesh.instanceColor, idx, idx, this.dropCount)
    this.dropMesh.count = this.dropCount
    this.dropMesh.visible = true
  }

  private spawnGib(
    pos: Vec,
    vel: Vec,
    color: number,
    scale: number,
    isMeat: boolean,
    flatShard = false,
    floorHint?: BloodSurfaceInfo,
  ) {
    let idx: number
    if (this.gibCount < MAX_GIBS) {
      idx = this.gibCount++
      if (idx === this.gibs.length) {
        this.gibs.push({
          pos: new V(),
          vel: new V(),
          rot: new V(),
          euler: new T.Euler(),
          scale: new V(1, 1, 1),
          ttl: 0,
          bounces: 0,
          color: 0,
          isMeat: false,
          floorY: 0,
          floorNormal: new V(0, 1, 0),
          floorSurface: 'concrete',
          lastProbeX: 0,
          lastProbeZ: 0,
        })
      }
    } else {
      idx = 0
      let minTtl = this.gibs[0].ttl
      for (let i = 1; i < MAX_GIBS; i++) {
        if (this.gibs[i].ttl < minTtl) {
          minTtl = this.gibs[i].ttl
          idx = i
        }
      }
    }
    const fl = floorHint ?? this.resolveFloor(pos.x, pos.y, pos.z)
    const g = this.gibs[idx]
    g.ttl = 8.5 + Math.random() * 4.5
    g.bounces = 0
    g.color = color
    g.isMeat = isMeat
    g.floorY = fl.point.y
    g.floorNormal.copy(fl.normal)
    g.floorSurface = fl.surface
    g.lastProbeX = pos.x
    g.lastProbeZ = pos.z
    g.pos.copy(pos)
    g.vel.copy(vel)
    g.rot.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14)
    g.euler.set(0, 0, 0)
    if (flatShard) {
      g.scale.set(
        scale * (1.05 + Math.random() * 0.65),
        scale * (0.28 + Math.random() * 0.24),
        scale * (0.85 + Math.random() * 0.55),
      )
    } else {
      g.scale.set(scale * (0.7 + Math.random() * 0.7), scale * (0.6 + Math.random() * 0.7), scale)
    }
    _dummy.position.copy(g.pos)
    _dummy.rotation.copy(g.euler)
    _dummy.scale.copy(g.scale)
    _dummy.updateMatrix()
    this.gibMesh.setMatrixAt(idx, _dummy.matrix)
    _color.setHex(color)
    this.gibMesh.setColorAt(idx, _color)
    markRangeDirty(this.gibMesh.instanceMatrix, idx, idx, this.gibCount)
    markRangeDirty(this.gibMesh.instanceColor, idx, idx, this.gibCount)
    this.gibMesh.count = this.gibCount
    this.gibMesh.visible = true
  }

  /**
   * Weapon-differentiated directional blood / ionized mist / blade ribbon / blunt puff spray + flesh/bone chunks.
   */
  spray(
    pos: Vec,
    dir: Vec,
    intensity: number,
    lethal: boolean,
    electric = false,
    gibScale = 1,
    style: SprayStyle = 'ballistic',
    slashTangent?: Vec,
    floorHint?: BloodSurfaceInfo,
  ) {
    const baseDir = dir.clone().normalize()
    floorHint = floorHint ?? this.resolveFloor(pos.x, pos.y, pos.z)

    if (style === 'blunt') {
      // Blunt kinetic slam: compact bruised mist & cloth dust puff, almost zero blood splatter!
      const n = Math.min(12, Math.max(4, Math.round(6 * intensity)))
      for (let i = 0; i < n; i++) {
        const vel = baseDir
          .clone()
          .add(new V((Math.random() - 0.5) * 1.4, 0.25 + Math.random() * 0.7, (Math.random() - 0.5) * 1.4))
          .normalize()
          .multiplyScalar(1.8 + Math.random() * 2.4)
        const col = i % 3 === 0 ? BLOOD_DARK : 0x9c8e7c
        this.spawnDrop(pos, vel, col, 0.24 + Math.random() * 0.2, 0.022, false, true, false, floorHint)
      }
      return
    }

    if (style === 'arc') {
      // Bio-Arc electrical discharge: crackling cyan/white plasma arcs + ozone char sparks!
      const n = Math.min(34, Math.max(10, Math.round((lethal ? 22 : 12) * intensity)))
      for (let i = 0; i < n; i++) {
        const vel = baseDir
          .clone()
          .add(new V((Math.random() - 0.5) * 1.5, (Math.random() - 0.2) * 1.3, (Math.random() - 0.5) * 1.5))
          .normalize()
          .multiplyScalar(3.2 + Math.random() * 5.8)
        const col = i % 4 === 0 ? ARC_WHITE : i % 5 === 0 ? CHAR_DARK : ARC_CYAN
        this.spawnDrop(
          pos,
          vel,
          col,
          0.26 + Math.random() * 0.3,
          0.02 + Math.random() * 0.016,
          false,
          true,
          false,
          floorHint,
        )
      }
      return
    }

    const mult =
      style === 'heavy' || style === 'railgun'
        ? 1.5
        : style === 'shotgun'
          ? 1.38
          : style === 'blade'
            ? 1.28
            : style === 'pinhole'
              ? 0.72
              : 1.18
    const n = Math.min(
      68,
      Math.max(style === 'pinhole' ? 5 : 10, Math.round((lethal ? 34 : 18) * intensity * mult)),
    )
    const tan = slashTangent && slashTangent.lengthSq() > 1e-6 ? slashTangent.clone().normalize() : null

    const spatterChance =
      style === 'pinhole' ? 0.55 : style === 'heavy' || style === 'shotgun' || style === 'blade' ? 0.82 : 0.72

    for (let i = 0; i < n; i++) {
      let vel: Vec
      if (style === 'blade' && tan) {
        // Directional arterial ribbon fanning along the Katana / Monoblade cut plane!
        const arc = (i / Math.max(1, n - 1) - 0.5) * 2
        vel = tan
          .clone()
          .multiplyScalar(arc * 5.0)
          .addScaledVector(baseDir, 2.2 + Math.random() * 2.5)
          .add(new V((Math.random() - 0.5) * 0.5, 1.2 + Math.random() * 1.8, (Math.random() - 0.5) * 0.5))
      } else {
        const spread =
          style === 'shotgun'
            ? 1.18
            : style === 'heavy' || style === 'railgun'
              ? 0.96
              : style === 'pinhole'
                ? 0.24
                : style === 'ballistic'
                  ? 0.48
                  : lethal
                    ? 0.85
                    : 0.62
        const speedBase =
          style === 'railgun' ? 6.8 : style === 'pinhole' ? 5.2 : style === 'heavy' ? 5.6 : lethal ? 4.2 : 2.8
        const speedSpan =
          style === 'railgun' ? 7.8 : style === 'pinhole' ? 4.6 : style === 'heavy' ? 6.8 : lethal ? 5.6 : 3.8
        vel = baseDir
          .clone()
          .add(
            new V(
              (Math.random() - 0.5) * spread,
              (Math.random() - 0.25) * spread,
              (Math.random() - 0.5) * spread,
            ),
          )
          .normalize()
          .multiplyScalar(speedBase + Math.random() * speedSpan)
        vel.y += style === 'pinhole' ? 0.5 + Math.random() * 0.9 : 1.1 + Math.random() * 2.0
      }

      const isRailSpark = style === 'railgun' && (i % 4 === 0 || i % 9 === 0)
      const isRailEmber = style === 'railgun' && i % 6 === 0
      const isShrapSmoke = style === 'shrapnel' && i % 4 === 0
      const isSpark = isRailSpark || isRailEmber || (electric && i % 4 === 0)
      const col = isRailSpark
        ? i % 8 === 0
          ? ARC_WHITE
          : ARC_CYAN
        : isRailEmber
          ? EMBER_HOT
          : isShrapSmoke
            ? CHAR_DARK
            : isSpark
              ? ARC_CYAN
              : i % 3 === 0
                ? BLOOD_DARK
                : BLOOD_FRESH
      // Realistic multi-scale liquid droplets: mix of fine 8-14mm beads & dramatic 16-28mm arterial globs
      const size = isSpark
        ? 0.015
        : style === 'pinhole'
          ? 0.009 + Math.random() * (lethal ? 0.009 : 0.006)
          : (style === 'heavy' || style === 'railgun' ? 0.015 : 0.011) +
            Math.pow(Math.random(), 1.28) * (lethal ? 0.02 : 0.014)
      this.spawnDrop(
        pos,
        vel,
        col,
        (lethal ? 0.68 : 0.48) + Math.random() * 0.42,
        size,
        !isSpark,
        isSpark,
        !isSpark && !isShrapSmoke && Math.random() < spatterChance,
        floorHint,
      )
    }

    // Cohesive high-velocity Plateau-Rayleigh beaded arterial liquid tendrils whipping through air!
    const strandCount =
      style === 'pinhole'
        ? lethal
          ? 2
          : 0
        : style === 'heavy' || style === 'railgun' || style === 'shotgun'
          ? Math.min(22, Math.max(6, Math.round((lethal ? 16 : 8) * intensity)))
          : style === 'blade'
            ? Math.min(18, Math.max(6, Math.round((lethal ? 14 : 8) * intensity)))
            : lethal
              ? Math.min(11, Math.max(4, Math.round(7 * intensity)))
              : 4
    for (let i = 0; i < strandCount; i++) {
      let sVel: Vec
      if (style === 'blade' && tan) {
        const arc = (i / Math.max(1, strandCount - 1) - 0.5) * 2
        sVel = tan
          .clone()
          .multiplyScalar(arc * 5.6)
          .addScaledVector(baseDir, 2.8 + Math.random() * 2.2)
          .add(new V((Math.random() - 0.5) * 0.4, 1.2 + Math.random() * 1.4, (Math.random() - 0.5) * 0.4))
      } else {
        sVel = baseDir
          .clone()
          .add(
            new V((Math.random() - 0.5) * 0.72, (Math.random() - 0.15) * 0.68, (Math.random() - 0.5) * 0.72),
          )
          .normalize()
          .multiplyScalar((style === 'heavy' || style === 'railgun' ? 6.2 : 4.2) + Math.random() * 4.5)
        sVel.y += 1.0 + Math.random() * 1.6
      }
      // Sleek beaded liquid filament proportions (graceful, dramatic in Bullet Time, never clunky straight sticks!)
      const rad = 0.011 + Math.random() * 0.012
      const len = (style === 'blade' ? 0.34 : 0.25) + Math.random() * 0.24
      this.spawnStrand(
        pos,
        sVel,
        i % 3 === 0 ? BLOOD_DARK : BLOOD_FRESH,
        (lethal ? 0.66 : 0.48) + Math.random() * 0.3,
        rad,
        len,
        floorHint,
      )
    }

    // Two-stage volumetric arterial aerosol mist: fast directional hydrostatic spray flash + lingering sunlit crimson cloud!
    const mistPuffs =
      style === 'heavy' || style === 'railgun'
        ? lethal
          ? 7
          : 4
        : style === 'shotgun'
          ? lethal
            ? 6
            : 4
          : style === 'pinhole'
            ? lethal
              ? 2
              : 1
            : style === 'blade'
              ? lethal
                ? 5
                : 3
              : lethal
                ? 4
                : 3
    for (let i = 0; i < mistPuffs; i++) {
      const fastSheet = i === 0 && style !== 'pinhole'
      const mv = baseDir
        .clone()
        .multiplyScalar(
          (fastSheet ? 2.6 : style === 'railgun' ? 2.2 : style === 'heavy' ? 1.65 : 1.15) +
            Math.random() * 1.05,
        )
        .add(new V((Math.random() - 0.5) * 0.85, 0.18 + Math.random() * 0.5, (Math.random() - 0.5) * 0.85))
      const mistCol =
        style === 'railgun' && i === 0
          ? 0x72d8e8
          : style === 'shrapnel' && i % 2 === 0
            ? 0x2c2420
            : i % 2 === 0
              ? 0xa40b12
              : 0x6c060b
      this.spawnMist(pos.clone().addScaledVector(baseDir, fastSheet ? 0.12 : 0.06), mv, {
        color: mistCol,
        size:
          (fastSheet
            ? 0.2
            : style === 'heavy' || style === 'railgun'
              ? 0.34
              : style === 'pinhole'
                ? 0.13
                : 0.24) * Math.min(1.3, 0.75 + intensity * 0.25),
        grow: fastSheet
          ? 0.72
          : style === 'heavy' || style === 'railgun'
            ? 1.08
            : style === 'pinhole'
              ? 0.32
              : 0.68,
        life: (fastSheet ? 0.34 : lethal ? 0.92 : 0.58) + Math.random() * 0.32,
        opacity: fastSheet
          ? 0.58
          : style === 'pinhole'
            ? 0.26
            : style === 'heavy' || style === 'railgun'
              ? 0.52
              : 0.42,
        drag: fastSheet ? 4.8 : 3.0,
        rise: fastSheet ? 0.02 : 0.06,
      })
    }

    // Fleshy chunks, bone splinters & shattered armor plates (suppressed/restrained for light non-dismembering rounds)
    const gibCount = gibScale <= 0 ? 0 : Math.min(16, Math.round((lethal ? 8 : 3) * intensity * gibScale))
    for (let i = 0; i < gibCount; i++) {
      const vel = baseDir
        .clone()
        .add(new V((Math.random() - 0.5) * 1.1, 0.2 + Math.random() * 0.8, (Math.random() - 0.5) * 1.1))
        .normalize()
        .multiplyScalar((style === 'railgun' ? 4.2 : 2.6) + Math.random() * 5.8)
      vel.y += 2.2
      const pick = i % 4
      const color =
        style === 'railgun' && pick === 0
          ? CHAR_DARK
          : pick === 0
            ? ARMOR_OLIVE
            : pick === 1
              ? BONE
              : pick === 2
                ? BLOOD_DARK
                : BLOOD_FRESH
      this.spawnGib(
        pos,
        vel,
        color,
        (lethal ? 0.92 : 0.68) * (0.62 + Math.random() * 0.52) * Math.min(1.18, 0.6 + gibScale * 0.45),
        pick >= 2,
        false,
        floorHint,
      )
    }

    // Delicate rising clot-steam wisp on non-lethal wounds (visual cue for super-soldier clotting — ZERO black boxes!)
    if (!lethal) {
      if (electric || style === 'railgun') {
        for (let i = 0; i < 4; i++) {
          const vel = new V(
            (Math.random() - 0.5) * 1.2,
            0.9 + Math.random() * 1.1,
            (Math.random() - 0.5) * 1.2,
          )
          this.spawnDrop(pos, vel, ARC_CYAN, 0.3 + Math.random() * 0.18, 0.015, false, true, false, floorHint)
        }
      } else {
        for (let i = 0; i < 2; i++) {
          const mv = new V(
            (Math.random() - 0.5) * 0.55,
            0.65 + Math.random() * 0.55,
            (Math.random() - 0.5) * 0.55,
          )
          this.spawnMist(pos, mv, {
            color: 0x7c1016,
            size: 0.09,
            grow: 0.26,
            life: 0.42 + Math.random() * 0.18,
            opacity: 0.26,
            drag: 2.8,
            rise: 0.55,
          })
        }
      }
    }
  }

  /**
   * High-energy thermal plasma/lightsaber cauterized burst — molten orange embers & dark vapor instead of blood!
   */
  thermalSpray(
    pos: Vec,
    dir: Vec,
    intensity: number,
    lethal: boolean,
    slagScale = 1,
    slashTangent?: Vec,
    floorHint?: BloodSurfaceInfo,
  ) {
    const fl = floorHint ?? this.resolveFloor(pos.x, pos.y, pos.z)
    const n = Math.min(48, Math.max(8, Math.round((lethal ? 26 : 13) * intensity)))
    const baseDir = dir.clone().normalize()
    const tan = slashTangent && slashTangent.lengthSq() > 1e-6 ? slashTangent.clone().normalize() : null

    for (let i = 0; i < n; i++) {
      let vel: Vec
      if (tan && i % 2 === 0) {
        const arc = (i / Math.max(1, n - 1) - 0.5) * 2
        vel = tan
          .clone()
          .multiplyScalar(arc * 5.2)
          .addScaledVector(baseDir, 2.5 + Math.random() * 2.5)
          .add(new V((Math.random() - 0.5) * 0.7, 1.4 + Math.random() * 2.0, (Math.random() - 0.5) * 0.7))
      } else {
        const spread = lethal ? 0.95 : 0.7
        vel = baseDir
          .clone()
          .add(
            new V(
              (Math.random() - 0.5) * spread,
              (Math.random() - 0.15) * spread,
              (Math.random() - 0.5) * spread,
            ),
          )
          .normalize()
          .multiplyScalar((lethal ? 4.8 : 3.2) + Math.random() * 5.2)
        vel.y += 1.6 + Math.random() * 2.1
      }
      const isSmoke = i % 4 === 0
      const col = isSmoke ? CHAR_DARK : i % 3 === 0 ? EMBER_BRIGHT : EMBER_HOT
      const size = isSmoke ? 0.032 : 0.017 + Math.random() * 0.016
      this.spawnDrop(
        pos,
        vel,
        col,
        (lethal ? 0.45 : 0.28) + Math.random() * 0.3,
        size,
        false,
        true,
        false,
        fl,
      )
    }

    const slagCount = slagScale <= 0 ? 0 : Math.min(10, Math.round((lethal ? 6 : 2) * intensity * slagScale))
    for (let i = 0; i < slagCount; i++) {
      const vel = baseDir
        .clone()
        .add(new V((Math.random() - 0.5) * 1.1, 0.3 + Math.random() * 0.7, (Math.random() - 0.5) * 1.1))
        .normalize()
        .multiplyScalar(2.4 + Math.random() * 4.5)
      vel.y += 2.0
      const color = i % 3 === 0 ? EMBER_HOT : CHAR_DARK
      this.spawnGib(pos, vel, color, (lethal ? 0.95 : 0.68) * (0.7 + Math.random() * 0.5), false, false, fl)
    }

    // Acrid rising dark seared-tissue char vapor clouds
    const vaporPuffs = lethal ? 4 : 2
    for (let i = 0; i < vaporPuffs; i++) {
      const mv = baseDir
        .clone()
        .multiplyScalar(0.85 + Math.random() * 0.8)
        .add(new V((Math.random() - 0.5) * 0.7, 0.75 + Math.random() * 0.65, (Math.random() - 0.5) * 0.7))
      this.spawnMist(pos, mv, {
        color: i === 0 ? 0x3b2a22 : 0x1e1917,
        size: 0.22,
        grow: 0.78,
        life: 0.9 + Math.random() * 0.35,
        opacity: 0.44,
        drag: 2.6,
        rise: 0.52,
      })
    }
  }

  /**
   * Head-pop / decapitation fountain & skull/helmet burst.
   */
  headPop(
    neckPos: Vec,
    dir: Vec,
    intensity: number,
    electric = false,
    thermal = false,
    style: SprayStyle = 'heavy',
  ) {
    const fl = this.resolveFloor(neckPos.x, neckPos.y, neckPos.z)
    if (thermal) {
      this.thermalSpray(neckPos, dir, intensity * 1.6, true, 1, undefined, fl)
      for (let i = 0; i < Math.min(10, Math.round(6 * intensity)); i++) {
        const vel = dir
          .clone()
          .normalize()
          .multiplyScalar(3.2 + Math.random() * 3.8)
          .add(new V((Math.random() - 0.5) * 3.5, 2.2 + Math.random() * 3, (Math.random() - 0.5) * 3.5))
        this.spawnGib(neckPos, vel, i % 2 === 0 ? EMBER_HOT : CHAR_DARK, 1.2, false, false, fl)
      }
      return
    }
    this.spray(neckPos, dir, intensity * 1.55, true, electric, 1, style, undefined, fl)
    // Dramatic crimson aerosol halo hanging at cranial detonation point!
    for (let i = 0; i < 4; i++) {
      const mv = dir
        .clone()
        .normalize()
        .multiplyScalar(1.2 + Math.random() * 1.4)
        .add(new V((Math.random() - 0.5) * 1.5, 0.5 + Math.random() * 1.1, (Math.random() - 0.5) * 1.5))
      this.spawnMist(neckPos, mv, {
        color: i % 2 === 0 ? 0x9c1018 : 0x62080d,
        size: 0.38,
        grow: 1.25,
        life: 0.95 + Math.random() * 0.35,
        opacity: 0.58,
        drag: 2.9,
        rise: 0.14,
      })
    }
    // Vertical arterial fountain droplets + sinuous beaded jet tendrils that quickly clot
    const fCount = Math.min(30, Math.round(18 * intensity))
    for (let i = 0; i < fCount; i++) {
      const vel = new V((Math.random() - 0.5) * 1.9, 3.6 + Math.random() * 4.2, (Math.random() - 0.5) * 1.9)
      const isRail = style === 'railgun' && i % 4 === 0
      this.spawnDrop(
        neckPos,
        vel,
        isRail ? ARC_CYAN : i % 3 ? BLOOD_FRESH : BLOOD_DARK,
        0.55 + Math.random() * 0.35,
        isRail ? 0.015 : 0.011 + Math.random() * 0.012,
        !isRail,
        isRail,
        !isRail && Math.random() < 0.5,
        fl,
      )
    }
    for (let i = 0; i < Math.min(6, Math.round(4 * intensity)); i++) {
      const vel = new V((Math.random() - 0.5) * 1.5, 4.0 + Math.random() * 3.2, (Math.random() - 0.5) * 1.5)
      this.spawnStrand(
        neckPos,
        vel,
        i % 2 ? BLOOD_FRESH : BLOOD_DARK,
        0.45 + Math.random() * 0.2,
        0.01,
        0.22 + Math.random() * 0.14,
        fl,
      )
    }
    // Flat curved skull-plate bone shards + wet cranial tissue chunks + helmet fragments
    for (let i = 0; i < Math.min(14, Math.round(8 * intensity)); i++) {
      const vel = dir
        .clone()
        .normalize()
        .multiplyScalar(3.4 + Math.random() * 4.4)
        .add(new V((Math.random() - 0.5) * 4.2, 2.4 + Math.random() * 3.6, (Math.random() - 0.5) * 4.2))
      const isBoneShard = i % 3 === 0
      const isMeatChunk = i % 3 === 1
      const col = isBoneShard
        ? BONE
        : isMeatChunk
          ? i % 2
            ? BLOOD_DARK
            : BLOOD_FRESH
          : i % 2
            ? ARMOR_OLIVE
            : ARMOR_TAN
      this.spawnGib(neckPos, vel, col, isBoneShard ? 1.15 : 1.28, isMeatChunk, isBoneShard, fl)
    }
  }

  private getCooledWoundMat(kind: WoundKind): T.MeshStandardMaterial {
    let m = this.cooledWoundMats.get(kind)
    if (!m) {
      const set = getWoundTextureSet(kind)
      const c = set.cooling
      const isStatic = c.mode === 'static'
      m = new T.MeshStandardMaterial({
        map: set.map,
        normalMap: set.normalMap,
        normalScale: new T.Vector2(1.25, 1.25),
        roughnessMap: set.roughnessMap,
        roughness: isStatic ? c.roughStart : c.roughEnd,
        metalness: c.metalness,
        color: isStatic ? c.startColor : c.endColor,
        emissive: 0x000000,
        emissiveIntensity: 0,
        envMapIntensity: c.mode === 'blood' ? 0.72 : 1.05,
        transparent: true,
        opacity: 0.97,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      })
      this.cooledWoundMats.set(kind, m)
    }
    return m
  }

  private getCooledStumpMat(mode: 'thermal' | 'railgun'): T.MeshStandardMaterial {
    let m = this.cooledStumpMats[mode]
    if (!m) {
      m = new T.MeshStandardMaterial({
        color: mode === 'railgun' ? 0x222024 : 0x201815,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.96,
        metalness: 0.08,
        envMapIntensity: 0.65,
      })
      this.cooledStumpMats[mode] = m
    }
    return m
  }

  /**
   * Apply a glowing molten cauterized or ionized material to a severed stump or blown-open chest cavity,
   * cooling smoothly over `worldDt` down to charred carbon tissue!
   */
  applyThermalStump(stumpGroup: T.Object3D, mode: 'thermal' | 'railgun' = 'thermal') {
    stumpGroup.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      this.cooledStumpMeshes.delete(o)
      for (let i = this.thermalStumps.length - 1; i >= 0; i--) {
        if (this.thermalStumps[i].mesh === o) {
          this.thermalStumps[i].mat.dispose()
          this.thermalStumps.splice(i, 1)
        }
      }
      const mat = new T.MeshStandardMaterial({
        color: mode === 'railgun' ? 0x222024 : 0x201815,
        emissive: mode === 'railgun' ? 0x7ef8ff : 0xff8c1c,
        emissiveIntensity: mode === 'railgun' ? 2.6 : 2.8,
        roughness: 0.72,
        metalness: 0.08,
        envMapIntensity: 0.65,
      })
      o.material = mat
      this.thermalStumps.push({
        mesh: o,
        mat,
        age: 0,
        duration: mode === 'railgun' ? 2.6 : 2.9,
        mode,
      })
    })
  }

  /**
   * Shatter or chip a ballistic helmet into tumbling composite/ceramic shell shards, Kevlar liner bits,
   * and dust/slag — realistic armor wear and crumbling instead of popping an intact helmet into the sky!
   */
  crumbleHelmet(
    pos: Vec,
    dir: Vec,
    normal: Vec,
    role: SoldierRole,
    opts: { full?: boolean; thermal?: boolean } = {},
  ) {
    const full = opts.full ?? true
    const thermal = !!opts.thermal
    const pal = soldierPalette(role, 0)
    const kevlarHex = 0x222528
    const lensHex = role === 'grenadier' ? 0x88561e : role === 'heavy' ? 0x224a5e : 0x1b2630
    const count = full ? 13 : 4
    const baseDir = dir.clone().normalize()
    const baseNorm = normal.clone().normalize()
    const fl = this.resolveFloor(pos.x, pos.y, pos.z)

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45
      const ring = full ? 0.08 + Math.random() * 0.06 : 0.03
      const spawnPos = pos
        .clone()
        .add(new V(Math.cos(a) * ring, (full ? 0.02 : 0) + (Math.random() - 0.4) * 0.06, Math.sin(a) * ring))
      const outDir = new V(Math.cos(a), 0.12 + Math.random() * 0.55, Math.sin(a))
        .addScaledVector(baseDir, full ? 0.45 : 0.2)
        .addScaledVector(baseNorm, full ? 0.35 : 0.75)
        .normalize()
      const speed = full ? 1.8 + Math.random() * 3.1 : 2.2 + Math.random() * 2.2
      const vel = outDir.multiplyScalar(speed)
      vel.y += full ? 0.45 + Math.random() * 1.1 : 0.8 + Math.random() * 0.8

      const color = thermal
        ? i % 3 === 0
          ? EMBER_HOT
          : CHAR_DARK
        : i % 5 === 0
          ? kevlarHex
          : i % 5 === 1
            ? pal.trim
            : i % 7 === 0
              ? lensHex
              : pal.helmet
      const scale = full ? 0.54 + Math.random() * 0.36 : 0.34 + Math.random() * 0.22
      this.spawnGib(spawnPos, vel, color, scale, false, true, fl)
    }

    // Pulverized ceramic/Kevlar dust or molten slag sparks radiating from the crumbling shell
    const dustCount = full ? 14 : 6
    for (let i = 0; i < dustCount; i++) {
      const vel = baseNorm
        .clone()
        .add(new V((Math.random() - 0.5) * 1.6, 0.2 + Math.random() * 0.9, (Math.random() - 0.5) * 1.6))
        .normalize()
        .multiplyScalar(1.6 + Math.random() * 3.4)
      const col = thermal
        ? i % 2 === 0
          ? EMBER_HOT
          : CHAR_DARK
        : i % 3 === 0
          ? 0x9aa09c
          : i % 2 === 0
            ? kevlarHex
            : pal.helmet
      this.spawnDrop(
        pos,
        vel,
        col,
        0.22 + Math.random() * 0.24,
        0.018 + Math.random() * 0.012,
        false,
        thermal,
        true,
        fl,
      )
    }
  }

  private getLimbTemplate(
    kind: 'armR' | 'armL' | 'legR' | 'legL' | 'head',
    role: SoldierRole = 'rifleman',
    thermal = false,
    headgearOn = true,
  ) {
    const key: LimbTemplateKey = kind === 'legR' || kind === 'legL' ? 'leg' : kind
    const hgTag = key === 'head' && !headgearOn ? ':bare' : ''
    const cacheKey = thermal ? `${role}:${key}${hgTag}:char` : `${role}:${key}${hgTag}`
    let tpl = this.limbTemplates.get(cacheKey)
    if (tpl) return tpl

    tpl = new T.Group()
    const pal = soldierPalette(role, 0)
    const meatMat = thermal ? this.lambert(CHAR_DARK) : fleshMat(BLOOD_DARK, 0.18)
    const meatBrightMat = thermal ? this.lambert(CHAR_DARK) : fleshMat(0x8e0a10, 0.12)
    const marrowMat = thermal ? this.lambert(CHAR_DARK) : fleshMat(BLOOD_CLOT, 0.2)
    const boneM = thermal ? this.lambert(EMBER_HOT) : boneMat(BONE)
    const shirtMat = this.lambert(thermal ? CHAR_DARK : pal.shirt)
    const pantsMat = this.lambert(thermal ? CHAR_DARK : pal.pants)
    const soakedShirtMat = this.lambert(
      thermal ? CHAR_DARK : new T.Color(pal.shirt).lerp(new T.Color(BLOOD_DARK), 0.55).getHex(),
    )
    const soakedPantsMat = this.lambert(
      thermal ? CHAR_DARK : new T.Color(pal.pants).lerp(new T.Color(BLOOD_DARK), 0.55).getHex(),
    )
    const helmetMat = this.lambert(pal.helmet)
    const skinM = thermal
      ? this.lambert(CHAR_DARK)
      : role === 'heavy'
        ? this.lambert(0x23282e)
        : artSkinMat(pal.skin)
    const bootMat = this.lambert(0x23201d)
    const gloveMat = this.lambert(0x26282a)

    if (key === 'head') {
      // Anatomically contoured severed head + tapered jaw + curved helmet dome + torn neck & spine!
      sphere(tpl, skinM, 0, 0.055, 0.005, 0.122, 12, 10).scale.set(0.94, 0.96, 1.04)
      capsule(tpl, skinM, 0, -0.025, 0.028, 0.078, 0.06, 4, 10)
      if (headgearOn) {
        const pts: [number, number][] = [
          [0.142, -0.024],
          [0.144, 0.015],
          [0.136, 0.058],
          [0.114, 0.098],
          [0.066, 0.13],
          [0.0, 0.14],
        ]
        lathe(tpl, helmetMat, pts, 0, 0.062, 0, 14).scale.set(1.0, 1.0, 1.06)
      }
      cylinder(tpl, meatBrightMat, 0, -0.092, 0, 0.088, 0.044, 10)
      sphere(tpl, meatMat, 0.022, -0.112, 0.01, 0.05, 8, 6).scale.set(1.1, 0.65, 1.0)
      sphere(tpl, meatBrightMat, -0.024, -0.114, -0.012, 0.048, 8, 6).scale.set(1.0, 0.65, 1.0)
      cylinder(tpl, boneM, 0, -0.138, -0.018, 0.026, 0.064, 8)
      cylinder(tpl, marrowMat, 0, -0.144, -0.018, 0.012, 0.068, 6)
      cylinder(tpl, meatMat, 0, -0.13, 0.024, 0.018, 0.036, 8)
    } else if (key === 'armR' || key === 'armL') {
      // Shredded blood-soaked sleeve cuff + torn wet deltoid flesh + jagged protruding humerus + sculpted arm & glove
      cylinder(tpl, soakedShirtMat, 0, 0.125, 0, 0.078, 0.076, 10, 0.084)
      cylinder(tpl, meatBrightMat, 0, 0.162, 0, 0.074, 0.052, 10)
      sphere(tpl, meatMat, 0.014, 0.184, -0.008, 0.052, 8, 6).scale.set(1.0, 0.68, 1.0)
      cylinder(tpl, boneM, 0, 0.214, 0, 0.025, 0.078, 8)
      cylinder(tpl, marrowMat, 0, 0.222, 0, 0.011, 0.078, 6)
      cylinder(tpl, shirtMat, 0, 0.015, 0, 0.066, 0.24, 10, 0.076)
      const fa = capsule(tpl, role === 'recon' ? skinM : shirtMat, 0, -0.155, 0.095, 0.054, 0.18, 4, 10)
      fa.rotation.x = Math.PI / 2 + 0.34
      box(tpl, gloveMat, 0, -0.2, 0.24, 0.102, 0.096, 0.114, 0.03)
    } else {
      // Shredded blood-soaked trouser cuff + glistening quadriceps lobes + splintered femur + sculpted leg & boot
      cylinder(tpl, soakedPantsMat, 0, 0.285, 0, 0.094, 0.09, 10, 0.104)
      cylinder(tpl, meatBrightMat, 0, 0.335, 0, 0.094, 0.056, 10)
      sphere(tpl, meatMat, -0.014, 0.36, 0.01, 0.064, 8, 6).scale.set(1.0, 0.7, 1.0)
      cylinder(tpl, boneM, 0, 0.396, 0, 0.034, 0.088, 8)
      cylinder(tpl, marrowMat, 0, 0.404, 0, 0.016, 0.088, 6)
      cylinder(tpl, pantsMat, 0, 0.04, 0, 0.072, 0.49, 12, 0.096)
      box(tpl, this.lambert(pal.pad), 0, -0.16, 0.075, 0.12, 0.12, 0.052, 0.024)
      box(tpl, bootMat, 0, -0.34, 0.06, 0.148, 0.132, 0.28, 0.036)
    }

    bake(tpl)
    this.limbTemplates.set(cacheKey, tpl)
    return tpl
  }

  /**
   * Spawn a physics-driven severed limb or decapitated head that spins and sprays blood (or glowing cauterized embers!) as it tumbles.
   */
  spawnSeveredLimb(
    kind: 'armR' | 'armL' | 'legR' | 'legL' | 'head',
    worldPos: Vec,
    impulseDir: Vec,
    power: number,
    role: SoldierRole = 'rifleman',
    thermal = false,
    headgearOn = true,
  ) {
    const radius = kind === 'head' ? 0.18 : kind === 'armR' || kind === 'armL' ? 0.13 : 0.15
    const root = this.getLimbTemplate(kind, role, thermal, headgearOn).clone(true)
    root.position.copy(worldPos)
    this.scene.add(root)

    if (this.pieces.length >= 16) {
      const oldest = this.pieces.shift()!
      this.disposePiece(oldest)
    }

    const vel = impulseDir
      .clone()
      .normalize()
      .multiplyScalar(3.2 + power * 1.15)
      .add(new V((Math.random() - 0.5) * 2.4, 2.8 + Math.random() * 2.2, (Math.random() - 0.5) * 2.4))
    const rot = new V((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12)
    const fl = this.resolveFloor(worldPos.x, worldPos.y, worldPos.z)
    this.pieces.push({
      root,
      vel,
      rot,
      ttl: 18,
      trailTimer: 0,
      bounces: 0,
      radius,
      bleeds: !thermal,
      thermal,
      floorY: fl.point.y,
      floorNormal: fl.normal.clone(),
      floorSurface: fl.surface,
      lastProbeX: worldPos.x,
      lastProbeZ: worldPos.z,
    })
  }

  /**
   * Spawn detached tactical equipment (popped helmet/cap/boonie or dropped rifle) with world-time physics.
   * Preserves any impact dents/scorch wounds stamped onto the helmet with independently owned cloned materials!
   */
  spawnEquipmentDebris(source: T.Object3D, vel: Vec, rot: Vec, radius = 0.09, ttl = 7.5) {
    source.updateWorldMatrix(true, false)
    const root = new T.Group()
    const clone = source.clone(true)
    clone.visible = true
    const ownedMats: T.Material[] = []
    const ownedGeos: T.BufferGeometry[] = []
    clone.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      if (o.userData.isWoundSubmesh) {
        if (!o.userData.sharedWoundMat && o.material instanceof T.Material) {
          const cloned = o.material.clone()
          o.material = cloned
          ownedMats.push(cloned)
        }
      } else if (!o.geometry.userData?.shared) {
        const g = o.geometry.clone()
        o.geometry = g
        ownedGeos.push(g)
      }
    })
    const pos = new V()
    const quat = new T.Quaternion()
    const scale = new V()
    source.matrixWorld.decompose(pos, quat, scale)
    root.position.copy(pos)
    root.quaternion.copy(quat)
    root.scale.copy(scale)
    clone.position.set(0, 0, 0)
    clone.quaternion.identity()
    clone.scale.set(1, 1, 1)
    clone.updateMatrix()
    root.add(clone)
    this.scene.add(root)

    if (this.pieces.length >= 18) {
      const oldest = this.pieces.shift()!
      this.disposePiece(oldest)
    }
    const fl = this.resolveFloor(pos.x, pos.y, pos.z)
    this.pieces.push({
      root,
      vel: vel.clone(),
      rot: rot.clone(),
      ttl,
      trailTimer: 0,
      bounces: 0,
      radius,
      bleeds: false,
      floorY: fl.point.y,
      floorNormal: fl.normal.clone(),
      floorSurface: fl.surface,
      lastProbeX: pos.x,
      lastProbeZ: pos.z,
      ownedMats: ownedMats.length ? ownedMats : undefined,
      ownedGeos: ownedGeos.length ? ownedGeos : undefined,
    })
  }

  private evictPoolIfFull(incomingPriority: 0 | 1 | 2) {
    if (this.pools.length < MAX_POOLS) return
    // Evict oldest lowest-priority pool first so small splashes/smears NEVER evict major corpse pools or wall splatters!
    let victimIdx = 0
    for (let prio = 0; prio <= 2; prio++) {
      let found = -1
      for (let i = 0; i < this.pools.length; i++) {
        if (this.pools[i].priority === prio) {
          found = i
          break
        }
      }
      if (found >= 0) {
        if (prio <= incomingPriority || prio < 2) {
          victimIdx = found
          break
        }
        victimIdx = found
        break
      }
    }
    const old = this.pools.splice(victimIdx, 1)[0]
    old.parent.remove(old.mesh)
    old.mat.dispose()
    if (old.ownedGeo) old.mesh.geometry.dispose()
  }

  /**
   * Remove & dispose any blood decals parented to a destroyed prop, barrier stage, or shattered glass pane.
   */
  removePoolsForParent(parent: T.Object3D) {
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i]
      if (p.parent === parent) {
        p.parent.remove(p.mesh)
        p.mat.dispose()
        if (p.ownedGeo) p.mesh.geometry.dispose()
        this.pools.splice(i, 1)
      }
    }
  }

  /**
   * Remove & dispose blood pools and hide micro-spatters inside a horizontal blast radius
   * (e.g., when an Air Strike craters a base).
   */
  removePoolsInRadius(cx: number, cz: number, radius: number) {
    const r2 = radius * radius
    const wp = new V()
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i]
      p.mesh.getWorldPosition(wp)
      const dx = wp.x - cx
      const dz = wp.z - cz
      if (dx * dx + dz * dz <= r2) {
        p.parent.remove(p.mesh)
        p.mat.dispose()
        if (p.ownedGeo) p.mesh.geometry.dispose()
        this.pools.splice(i, 1)
      }
    }
    if (this.microSpatterCount > 0) {
      let minIdx = this.microSpatterCount
      let maxIdx = -1
      for (let i = 0; i < this.microSpatterCount; i++) {
        const ms = this.microSpatters[i]
        if (ms.age >= ms.maxAge) continue
        const dx = ms.pos.x - cx
        const dz = ms.pos.z - cz
        if (dx * dx + dz * dz <= r2) {
          ms.age = ms.maxAge
          ms.pos.set(0, -999, 0)
          this.microSpatterWets[i] = 0
          _dummy.position.set(0, -999, 0)
          _dummy.quaternion.identity()
          _dummy.scale.set(0, 0, 0)
          _dummy.updateMatrix()
          this.microSpatterMesh.setMatrixAt(i, _dummy.matrix)
          if (i < minIdx) minIdx = i
          if (i > maxIdx) maxIdx = i
        }
      }
      if (maxIdx >= minIdx) {
        markRangeDirty(this.microSpatterMesh.instanceMatrix, minIdx, maxIdx, this.microSpatterCount)
        markRangeDirty(this.microSpatterWetAttr, minIdx, maxIdx, this.microSpatterCount)
      }
    }
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i]
      const dx = p.root.position.x - cx
      const dz = p.root.position.z - cz
      if (dx * dx + dz * dz <= r2) {
        this.disposePiece(p)
        this.pieces.splice(i, 1)
      }
    }
    const compactInRadius = <TItem extends { pos: Vec }>(
      list: TItem[],
      count: number,
      meshInst: T.InstancedMesh,
    ): number => {
      if (!count) return 0
      let dirty = false
      const matArr = meshInst.instanceMatrix.array as Float32Array
      const colArr = meshInst.instanceColor!.array as Float32Array
      let i = 0
      while (i < count) {
        const item = list[i]
        const dx = item.pos.x - cx
        const dz = item.pos.z - cz
        if (dx * dx + dz * dz <= r2) {
          const last = --count
          if (i !== last) {
            list[i] = list[last]
            list[last] = item
            matArr.copyWithin(i * 16, last * 16, last * 16 + 16)
            colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
          }
          dirty = true
          continue
        }
        i++
      }
      if (dirty) {
        meshInst.count = count
        meshInst.visible = count > 0
        markPrefixDirty(meshInst.instanceMatrix, count)
        markPrefixDirty(meshInst.instanceColor, count)
      }
      return count
    }
    this.gibCount = compactInRadius(this.gibs, this.gibCount, this.gibMesh)
    this.dropCount = compactInRadius(this.drops, this.dropCount, this.dropMesh)
    this.strandCount = compactInRadius(this.strands, this.strandCount, this.strandMesh)
  }

  /**
   * Purge blood pools and instanced micro-spatters inside a vertical-axis oriented bounding box
   * (used when destructible Jersey barriers degrade/break or glass panes shatter so zero blood floats in mid-air).
   */
  clearInOrientedBox(
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    yaw: number,
    minY: number,
    maxY: number,
  ): number {
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    let removed = 0

    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i]
      p.mesh.getWorldPosition(_spurtPos)
      const y = _spurtPos.y
      if (y < minY || y > maxY) continue
      const dx = _spurtPos.x - cx
      const dz = _spurtPos.z - cz
      const lx = dx * cos - dz * sin
      const lz = dx * sin + dz * cos
      if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfD) {
        p.parent.remove(p.mesh)
        p.mat.dispose()
        if (p.ownedGeo) p.mesh.geometry.dispose()
        this.pools.splice(i, 1)
        removed++
      }
    }

    if (this.microSpatterCount > 0) {
      let minIdx = this.microSpatterCount
      let maxIdx = -1
      for (let i = 0; i < this.microSpatterCount; i++) {
        const ms = this.microSpatters[i]
        if (ms.age >= ms.maxAge) continue
        const y = ms.pos.y
        if (y < minY || y > maxY) continue
        const dx = ms.pos.x - cx
        const dz = ms.pos.z - cz
        const lx = dx * cos - dz * sin
        const lz = dx * sin + dz * cos
        if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfD) {
          ms.age = ms.maxAge
          ms.pos.set(0, -999, 0)
          this.microSpatterWets[i] = 0
          _dummy.position.set(0, -999, 0)
          _dummy.quaternion.identity()
          _dummy.scale.set(0, 0, 0)
          _dummy.updateMatrix()
          this.microSpatterMesh.setMatrixAt(i, _dummy.matrix)
          if (i < minIdx) minIdx = i
          if (i > maxIdx) maxIdx = i
          removed++
        }
      }
      if (maxIdx >= minIdx) {
        markRangeDirty(this.microSpatterMesh.instanceMatrix, minIdx, maxIdx, this.microSpatterCount)
        markRangeDirty(this.microSpatterWetAttr, minIdx, maxIdx, this.microSpatterCount)
      }
    }

    return removed
  }

  /** Hide instanced micro-spatters inside a 3D sphere above `minY` (used when dynamic crates/barrels shatter). */
  clearMicroSpattersInSphere(center: Vec, radius: number, minY = -Infinity): number {
    if (this.microSpatterCount <= 0) return 0
    const rSq = radius * radius
    let minIdx = this.microSpatterCount
    let maxIdx = -1
    let removed = 0
    for (let i = 0; i < this.microSpatterCount; i++) {
      const ms = this.microSpatters[i]
      if (ms.age >= ms.maxAge || ms.pos.y < minY) continue
      if (ms.pos.distanceToSquared(center) <= rSq) {
        ms.age = ms.maxAge
        ms.pos.set(0, -999, 0)
        this.microSpatterWets[i] = 0
        _dummy.position.set(0, -999, 0)
        _dummy.quaternion.identity()
        _dummy.scale.set(0, 0, 0)
        _dummy.updateMatrix()
        this.microSpatterMesh.setMatrixAt(i, _dummy.matrix)
        if (i < minIdx) minIdx = i
        if (i > maxIdx) maxIdx = i
        removed++
      }
    }
    if (maxIdx >= minIdx) {
      markRangeDirty(this.microSpatterMesh.instanceMatrix, minIdx, maxIdx, this.microSpatterCount)
      markRangeDirty(this.microSpatterWetAttr, minIdx, maxIdx, this.microSpatterCount)
    }
    return removed
  }

  /**
   * Build a true 3D surface-conforming decal BufferGeometry in decal-local space by Sutherland-Hodgman clipping
   * overlapping receiver triangles against the oriented decal projection box.
   * Wraps seamlessly across protruding pilasters, shipping container doors/locking rods/corrugations,
   * stencils/labels, baseboards, Jersey barriers, and dynamic supply crates/barrels with zero burial!
   */
  private buildProjectedDecalGeometry(
    meshes: readonly T.Mesh[],
    overlays: readonly DecalOverlayQuad[] | undefined,
    worldCenter: Vec,
    worldQuat: T.Quaternion,
    sizeX: number,
    sizeY: number,
    depthFront: number,
    depthBack: number,
    minLocalY: number,
    baseOffset: number,
    layerIdx: number,
    staticTriangles?: StaticDecalTriQuery,
    isStaticReceiver = false,
  ): T.BufferGeometry | null {
    const hx = sizeX * 0.5
    const hy = sizeY * 0.5
    const loY = Math.max(-hy, minLocalY)
    if (loY >= hy - 0.02) return null

    const worldDecalMat = _projWorldDecalMat.compose(worldCenter, worldQuat, _projOne)
    const invWorldDecalMat = _projInvWorldDecalMat.copy(worldDecalMat).invert()

    // Compute world-space AABB of the decal OBB to filter coplanar overlays & spatial triangle cells
    const worldBox = _projWorldBox.makeEmpty()
    const corner = _projCorner
    for (let cx = 0; cx < 2; cx++) {
      for (let cy = 0; cy < 2; cy++) {
        for (let cz = 0; cz < 2; cz++) {
          corner.set(cx ? hx : -hx, cy ? hy : loY, cz ? depthFront : -depthBack).applyMatrix4(worldDecalMat)
          worldBox.expandByPoint(corner)
        }
      }
    }

    const activeOverlays = _projActiveOverlays
    activeOverlays.length = 0
    if (overlays && overlays.length > 0) {
      const pad = 0.035
      for (let i = 0; i < overlays.length; i++) {
        const ov = overlays[i]
        if (
          ov.maxX + pad < worldBox.min.x ||
          ov.minX - pad > worldBox.max.x ||
          ov.maxY + pad < worldBox.min.y ||
          ov.minY - pad > worldBox.max.y ||
          ov.maxZ + pad < worldBox.min.z ||
          ov.minZ - pad > worldBox.max.z
        ) {
          continue
        }
        activeOverlays.push(ov)
      }
    }

    // Ping-pong polygon vertex buffers (max 12 vertices after 6 box-plane clips of a triangle)
    const bufA = _projBufA
    const bufB = _projBufB
    const clipPlane = (
      src: Float32Array,
      count: number,
      dst: Float32Array,
      axis: 0 | 1 | 2,
      limit: number,
      keepGreater: boolean,
    ): number => {
      if (count < 3) return 0
      let out = 0
      let ax = src[(count - 1) * 3]
      let ay = src[(count - 1) * 3 + 1]
      let az = src[(count - 1) * 3 + 2]
      let da = keepGreater ? src[(count - 1) * 3 + axis] - limit : limit - src[(count - 1) * 3 + axis]
      for (let i = 0; i < count; i++) {
        const bx = src[i * 3]
        const by = src[i * 3 + 1]
        const bz = src[i * 3 + 2]
        const db = keepGreater ? src[i * 3 + axis] - limit : limit - src[i * 3 + axis]
        const aIn = da >= 0
        const bIn = db >= 0
        if (aIn !== bIn && out < 12) {
          const t = da / (da - db)
          dst[out * 3] = ax + (bx - ax) * t
          dst[out * 3 + 1] = ay + (by - ay) * t
          dst[out * 3 + 2] = az + (bz - az) * t
          out++
        }
        if (bIn && out < 12) {
          dst[out * 3] = bx
          dst[out * 3 + 1] = by
          dst[out * 3 + 2] = bz
          out++
        }
        ax = bx
        ay = by
        az = bz
        da = db
      }
      return out
    }

    const outPos: number[] = []
    const outNorm: number[] = []
    const outUv: number[] = []
    const MAX_TRIS = 640
    let emittedTris = 0

    const toDecal = _projToDecal
    const fromDecal = _projFromDecal
    const localBox = _projLocalBox
    const localProjZ = _projLocalProjZ
    const tv0 = _projTv0
    const tv1 = _projTv1
    const tv2 = _projTv2
    const e1 = _projE1
    const e2 = _projE2
    const fn = _projFn
    const wn = _projWn
    const wp = _projWp
    const invSX = 1 / sizeX
    const invSY = 1 / sizeY

    const clipAndEmitDecalTri = () => {
      e1.subVectors(tv1, tv0)
      e2.subVectors(tv2, tv0)
      fn.crossVectors(e1, e2)
      const dLen = fn.length()
      if (dLen < 1e-6) return
      fn.divideScalar(dLen)
      if (fn.z < 0.24) return

      // Sutherland-Hodgman clip against all 6 decal OBB planes
      bufA[0] = tv0.x
      bufA[1] = tv0.y
      bufA[2] = tv0.z
      bufA[3] = tv1.x
      bufA[4] = tv1.y
      bufA[5] = tv1.z
      bufA[6] = tv2.x
      bufA[7] = tv2.y
      bufA[8] = tv2.z
      let nVerts = 3
      nVerts = clipPlane(bufA, nVerts, bufB, 0, -hx, true)
      if (nVerts < 3) return
      nVerts = clipPlane(bufB, nVerts, bufA, 0, hx, false)
      if (nVerts < 3) return
      nVerts = clipPlane(bufA, nVerts, bufB, 1, loY, true)
      if (nVerts < 3) return
      nVerts = clipPlane(bufB, nVerts, bufA, 1, hy, false)
      if (nVerts < 3) return
      nVerts = clipPlane(bufA, nVerts, bufB, 2, -depthBack, true)
      if (nVerts < 3) return
      nVerts = clipPlane(bufB, nVerts, bufA, 2, depthFront, false)
      if (nVerts < 3) return

      // Check if any painted wall stencil/label/stripe overlay sits right in front of this clipped face!
      let nOffset = baseOffset
      if (activeOverlays.length > 0) {
        wn.copy(fn).applyQuaternion(worldQuat).normalize()
        let pMinX = Infinity,
          pMaxX = -Infinity,
          pMinY = Infinity,
          pMaxY = -Infinity,
          pMinZ = Infinity,
          pMaxZ = -Infinity
        let cSumX = 0,
          cSumY = 0,
          cSumZ = 0
        for (let vi = 0; vi < nVerts; vi++) {
          wp.set(bufA[vi * 3], bufA[vi * 3 + 1], bufA[vi * 3 + 2]).applyMatrix4(worldDecalMat)
          if (wp.x < pMinX) pMinX = wp.x
          if (wp.x > pMaxX) pMaxX = wp.x
          if (wp.y < pMinY) pMinY = wp.y
          if (wp.y > pMaxY) pMaxY = wp.y
          if (wp.z < pMinZ) pMinZ = wp.z
          if (wp.z > pMaxZ) pMaxZ = wp.z
          cSumX += wp.x
          cSumY += wp.y
          cSumZ += wp.z
        }
        const invN = 1 / nVerts
        const cx = cSumX * invN
        const cy = cSumY * invN
        const cz = cSumZ * invN
        const pad = 0.03
        for (let oi = 0; oi < activeOverlays.length; oi++) {
          const ov = activeOverlays[oi]
          if (
            ov.maxX + pad < pMinX ||
            ov.minX - pad > pMaxX ||
            ov.maxY + pad < pMinY ||
            ov.minY - pad > pMaxY ||
            ov.maxZ + pad < pMinZ ||
            ov.minZ - pad > pMaxZ
          ) {
            continue
          }
          const ndot = wn.x * ov.nx + wn.y * ov.ny + wn.z * ov.nz
          if (ndot < 0.9) continue
          const gap = ov.planeD - (cx * ov.nx + cy * ov.ny + cz * ov.nz)
          if (gap > -0.002 && gap <= 0.03) {
            const need = gap + 0.0055 + (layerIdx % 12) * 0.00025
            if (need > nOffset) nOffset = need
          }
        }
      }

      const ox = fn.x * nOffset
      const oy = fn.y * nOffset
      const oz = fn.z * nOffset

      const v0x = bufA[0]
      const v0y = bufA[1]
      const v0z = bufA[2]
      const u0 = v0x * invSX + 0.5
      const w0 = v0y * invSY + 0.5

      const isCarved = isStaticReceiver ? this.envProbe?.isPointCarved : undefined
      for (let k = 1; k < nVerts - 1 && emittedTris < MAX_TRIS; k++) {
        const ax = bufA[k * 3]
        const ay = bufA[k * 3 + 1]
        const az = bufA[k * 3 + 2]
        const bx = bufA[(k + 1) * 3]
        const by = bufA[(k + 1) * 3 + 1]
        const bz = bufA[(k + 1) * 3 + 2]

        // Cull static decal triangles lying strictly inside an active HE/Nova carved void (software + CPU hygiene)
        if (isCarved) {
          wp.set((v0x + ax + bx) / 3, (v0y + ay + by) / 3, (v0z + az + bz) / 3).applyMatrix4(worldDecalMat)
          if (wp.y > -0.005 && isCarved(wp.x, wp.y, wp.z, -0.01)) {
            wp.set(v0x, v0y, v0z).applyMatrix4(worldDecalMat)
            if (wp.y > -0.005 && isCarved(wp.x, wp.y, wp.z, -0.01)) {
              wp.set(ax, ay, az).applyMatrix4(worldDecalMat)
              if (wp.y > -0.005 && isCarved(wp.x, wp.y, wp.z, -0.01)) {
                wp.set(bx, by, bz).applyMatrix4(worldDecalMat)
                if (wp.y > -0.005 && isCarved(wp.x, wp.y, wp.z, -0.01)) continue
              }
            }
          }
        }

        outPos.push(v0x + ox, v0y + oy, v0z + oz, ax + ox, ay + oy, az + oz, bx + ox, by + oy, bz + oz)
        outNorm.push(fn.x, fn.y, fn.z, fn.x, fn.y, fn.z, fn.x, fn.y, fn.z)
        outUv.push(u0, w0, ax * invSX + 0.5, ay * invSY + 0.5, bx * invSX + 0.5, by * invSY + 0.5)
        emittedTris++
      }
    }

    // 1. Spatially indexed frozen static sector triangles (cell-bounded O(1) lookup instead of scanning full sector!)
    if (staticTriangles && emittedTris < MAX_TRIS) {
      const wm = worldDecalMat.elements
      _projWorldProjZ.set(wm[8], wm[9], wm[10])
      const wpLen = _projWorldProjZ.length()
      if (wpLen >= 1e-6) {
        _projWorldProjZ.divideScalar(wpLen)
        const pzx = _projWorldProjZ.x
        const pzy = _projWorldProjZ.y
        const pzz = _projWorldProjZ.z
        staticTriangles(worldBox, (x0, y0, z0, x1, y1, z1, x2, y2, z2, nx, ny, nz) => {
          if (nx * pzx + ny * pzy + nz * pzz < 0.24) return true
          tv0.set(x0, y0, z0).applyMatrix4(invWorldDecalMat)
          tv1.set(x1, y1, z1).applyMatrix4(invWorldDecalMat)
          tv2.set(x2, y2, z2).applyMatrix4(invWorldDecalMat)
          clipAndEmitDecalTri()
          return emittedTris < MAX_TRIS
        })
      }
    }

    // 2. Remaining dynamic, barrier, glass, or non-frozen receiver meshes
    for (let mi = 0; mi < meshes.length && emittedTris < MAX_TRIS; mi++) {
      const m = meshes[mi]
      if (!m.visible) continue
      const geo = m.geometry
      const posAttr = geo.attributes.position
      if (!posAttr || posAttr.count < 3) continue
      if (!geo.boundingBox) geo.computeBoundingBox()

      toDecal.multiplyMatrices(invWorldDecalMat, m.matrixWorld)
      fromDecal.copy(toDecal).invert()

      // Transform decal OBB into mesh-local space for ultra-fast mesh & per-triangle AABB rejection
      localBox.makeEmpty()
      for (let cx = 0; cx < 2; cx++) {
        for (let cy = 0; cy < 2; cy++) {
          for (let cz = 0; cz < 2; cz++) {
            corner.set(cx ? hx : -hx, cy ? hy : loY, cz ? depthFront : -depthBack).applyMatrix4(fromDecal)
            localBox.expandByPoint(corner)
          }
        }
      }
      if (geo.boundingBox && !geo.boundingBox.intersectsBox(localBox)) continue

      const bMinX = localBox.min.x
      const bMaxX = localBox.max.x
      const bMinY = localBox.min.y
      const bMaxY = localBox.max.y
      const bMinZ = localBox.min.z
      const bMaxZ = localBox.max.z

      // Local projection direction for fast backface/grazing culling in mesh-local space
      const fm = fromDecal.elements
      localProjZ.set(fm[8], fm[9], fm[10])
      const lpLen = localProjZ.length()
      if (lpLen < 1e-6) continue
      localProjZ.divideScalar(lpLen)

      const flip = toDecal.determinant() < 0
      const index = geo.index
      const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3)
      const pArr = posAttr.array
      const stride = posAttr.itemSize

      for (let t = 0; t < triCount && emittedTris < MAX_TRIS; t++) {
        const i0 = index ? index.getX(t * 3) : t * 3
        const i1 = index ? index.getX(t * 3 + (flip ? 2 : 1)) : t * 3 + (flip ? 2 : 1)
        const i2 = index ? index.getX(t * 3 + (flip ? 1 : 2)) : t * 3 + (flip ? 1 : 2)

        const x0 = pArr[i0 * stride]
        const y0 = pArr[i0 * stride + 1]
        const z0 = pArr[i0 * stride + 2]
        const x1 = pArr[i1 * stride]
        const y1 = pArr[i1 * stride + 1]
        const z1 = pArr[i1 * stride + 2]
        const x2 = pArr[i2 * stride]
        const y2 = pArr[i2 * stride + 1]
        const z2 = pArr[i2 * stride + 2]

        // 6-compare mesh-local triangle AABB rejection
        if (
          (x0 < bMinX && x1 < bMinX && x2 < bMinX) ||
          (x0 > bMaxX && x1 > bMaxX && x2 > bMaxX) ||
          (y0 < bMinY && y1 < bMinY && y2 < bMinY) ||
          (y0 > bMaxY && y1 > bMaxY && y2 > bMaxY) ||
          (z0 < bMinZ && z1 < bMinZ && z2 < bMinZ) ||
          (z0 > bMaxZ && z1 > bMaxZ && z2 > bMaxZ)
        ) {
          continue
        }

        // Fast backface & perpendicular-edge culling in mesh-local space
        const ex1 = x1 - x0
        const ey1 = y1 - y0
        const ez1 = z1 - z0
        const ex2 = x2 - x0
        const ey2 = y2 - y0
        const ez2 = z2 - z0
        const fnx = ey1 * ez2 - ez1 * ey2
        const fny = ez1 * ex2 - ex1 * ez2
        const fnz = ex1 * ey2 - ey1 * ex2
        const fnSq = fnx * fnx + fny * fny + fnz * fnz
        if (fnSq < 1e-10) continue
        const dotLocal = (fnx * localProjZ.x + fny * localProjZ.y + fnz * localProjZ.z) / Math.sqrt(fnSq)
        if (dotLocal < 0.24) continue

        // Transform surviving triangle into decal-local space
        tv0.set(x0, y0, z0).applyMatrix4(toDecal)
        tv1.set(x1, y1, z1).applyMatrix4(toDecal)
        tv2.set(x2, y2, z2).applyMatrix4(toDecal)
        clipAndEmitDecalTri()
      }
    }

    if (outPos.length < 9) return null
    const outGeo = new T.BufferGeometry()
    outGeo.setAttribute('position', new T.Float32BufferAttribute(outPos, 3))
    outGeo.setAttribute('normal', new T.Float32BufferAttribute(outNorm, 3))
    outGeo.setAttribute('uv', new T.Float32BufferAttribute(outUv, 2))
    outGeo.computeBoundingSphere()
    return outGeo
  }

  /**
   * Project a floor blood pool against static world geometry:
   * - Snaps cleanly to true floor elevation & slope normal (elevated decks, ramps, stairs, blast crater!)
   * - Probes 4 tangent directions for nearby walls and drop-off ledges/steps
   * - Shifts pool slightly away from walls and computes exact shader clipBounds so blood NEVER pokes through
   *   walls or floats off edges, while returning wall contact data for optional baseboard wall-wicking!
   */
  private projectFloorPool(
    pos: Vec,
    scaleX: number,
    scaleY: number,
    normalHint: Vec | undefined,
    quat: T.Quaternion,
  ): {
    pos: Vec
    normal: Vec
    surface: SurfaceType
    clipBounds: [number, number, number, number]
    wallContact?: { point: Vec; normal: Vec; surface: SurfaceType }
  } {
    const probe = this.envProbe
    let floorPt = pos.clone()
    let floorN = normalHint && normalHint.lengthSq() > 1e-6 ? normalHint.clone().normalize() : new V(0, 1, 0)
    let surface: SurfaceType = probe ? probe.surfaceAt(floorPt, floorN) : 'concrete'

    if (probe) {
      const snapped = probe.findFloor(pos.x, pos.y + 0.42, pos.z, 2.8)
      if (snapped && Math.abs(snapped.point.y - pos.y) < 1.8) {
        floorPt.copy(snapped.point)
        floorN.copy(snapped.normal)
        surface = snapped.surface
      }
    }

    // Re-align quaternion to the true floor/slope normal while preserving the chosen yaw/tangent spin
    _tanX.set(1, 0, 0).applyQuaternion(quat)
    _tanX.addScaledVector(floorN, -_tanX.dot(floorN))
    if (_tanX.lengthSq() < 1e-5) {
      _upRef.set(0, 0, 1)
      _tanX.crossVectors(_upRef, floorN)
    }
    _tanX.normalize()
    _tanY.crossVectors(floorN, _tanX).normalize()
    _rotMat.makeBasis(_tanX, _tanY, floorN)
    quat.setFromRotationMatrix(_rotMat)

    const clip: [number, number, number, number] = [-0.5, 0.5, -0.5, 0.5]
    let wallContact: { point: Vec; normal: Vec; surface: SurfaceType } | undefined
    if (!probe) return { pos: floorPt, normal: floorN, surface, clipBounds: clip }

    const halfX = scaleX * 0.48
    const halfY = scaleY * 0.48
    const halfXFull = scaleX * 0.5
    const halfYFull = scaleY * 0.5
    const probeWall = (dir: Vec, dist: number) => {
      _probeOrigin.copy(floorPt).addScaledVector(floorN, 0.14)
      const hit = probe.rayVisual
        ? probe.rayVisual(_probeOrigin, dir, dist, false)
        : probe.rayStatic(_probeOrigin, dir, dist)
      if (hit && Math.abs(hit.normal.y) < 0.65) {
        return { dist: _probeOrigin.distanceTo(hit.point), hit }
      }
      return null
    }

    // Probe at full 0.5*span once so unshifted pools reuse all 4 wall hits identically in checkSide!
    const wPosX = probeWall(_tanX, halfXFull)
    const wNegX = probeWall(_probeDir.copy(_tanX).negate(), halfXFull)
    const wPosXIn = wPosX && wPosX.dist <= halfX ? wPosX : null
    const wNegXIn = wNegX && wNegX.dist <= halfX ? wNegX : null
    let shifted = false
    if (wPosXIn && !wNegXIn) {
      const shift = Math.min(halfX - wPosXIn.dist, scaleX * 0.22)
      if (shift > 0.02) {
        floorPt.addScaledVector(_tanX, -shift)
        shifted = true
      }
    } else if (wNegXIn && !wPosXIn) {
      const shift = Math.min(halfX - wNegXIn.dist, scaleX * 0.22)
      if (shift > 0.02) {
        floorPt.addScaledVector(_tanX, shift)
        shifted = true
      }
    }
    const wPosY = probeWall(_tanY, halfYFull)
    const wNegY = probeWall(_probeDir.copy(_tanY).negate(), halfYFull)
    const wPosYIn = wPosY && wPosY.dist <= halfY ? wPosY : null
    const wNegYIn = wNegY && wNegY.dist <= halfY ? wNegY : null
    if (wPosYIn && !wNegYIn) {
      const shift = Math.min(halfY - wPosYIn.dist, scaleY * 0.22)
      if (shift > 0.02) {
        floorPt.addScaledVector(_tanY, -shift)
        shifted = true
      }
    } else if (wNegYIn && !wPosYIn) {
      const shift = Math.min(halfY - wNegYIn.dist, scaleY * 0.22)
      if (shift > 0.02) {
        floorPt.addScaledVector(_tanY, shift)
        shifted = true
      }
    }

    // Re-snap center only when nudged so it stays flush on slopes
    if (shifted) {
      const resnap = probe.findFloor(floorPt.x, floorPt.y + 0.32, floorPt.z, 0.85)
      if (resnap && Math.abs(resnap.point.y - floorPt.y) < 0.22) {
        floorPt.copy(resnap.point)
        floorN.copy(resnap.normal)
        surface = resnap.surface
      }
    }

    // Compute exact shader clip bounds along all 4 local axes (walls + drop-off ledges/steps!)
    const checkSide = (
      dir: Vec,
      span: number,
      isMin: boolean,
      isYAxis: boolean,
      cachedWall?: { dist: number; hit: BloodSurfaceInfo } | null,
    ) => {
      const half = span * 0.5
      let limit = half
      const w = cachedWall !== undefined ? cachedWall : probeWall(dir, half)
      if (w) {
        limit = Math.min(limit, Math.max(0.06, w.dist - 0.015))
        if (!wallContact || w.dist < half * 0.82) {
          wallContact = {
            point: new V(w.hit.point.x, floorPt.y + 0.09, w.hit.point.z),
            normal: w.hit.normal.clone(),
            surface: w.hit.surface,
          }
        }
      }
      // Check floor continuity at the edge (prevents pools from floating off stairs, platforms, catwalks, or ledges!)
      const edgeDist = Math.min(limit, half * 0.92)
      _probeOrigin.copy(floorPt).addScaledVector(dir, edgeDist)
      const expectedY = _probeOrigin.y
      const edgeFl = probe.findFloor(_probeOrigin.x, expectedY + 0.26, _probeOrigin.z, 0.52)
      if (!edgeFl || Math.abs(edgeFl.point.y - expectedY) > 0.16) {
        // Test midpoint to find tightest supported extent
        const midDist = edgeDist * 0.5
        _probeOrigin.copy(floorPt).addScaledVector(dir, midDist)
        const midExpY = _probeOrigin.y
        const midFl = probe.findFloor(_probeOrigin.x, midExpY + 0.26, _probeOrigin.z, 0.52)
        limit =
          midFl && Math.abs(midFl.point.y - midExpY) <= 0.16
            ? Math.min(limit, midDist + 0.05)
            : Math.min(limit, Math.max(0.08, midDist * 0.55))
      }
      const normLim = Math.min(0.5, Math.max(0.08, limit / Math.max(0.05, span)))
      if (isYAxis) {
        if (isMin) clip[2] = -normLim
        else clip[3] = normLim
      } else {
        if (isMin) clip[0] = -normLim
        else clip[1] = normLim
      }
    }

    checkSide(_probeDir.copy(_tanX).negate(), scaleX, true, false, shifted ? undefined : wNegX)
    checkSide(_tanX, scaleX, false, false, shifted ? undefined : wPosX)
    checkSide(_probeDir.copy(_tanY).negate(), scaleY, true, true, shifted ? undefined : wNegY)
    checkSide(_tanY, scaleY, false, true, shifted ? undefined : wPosY)

    return { pos: floorPt, normal: floorN, surface, clipBounds: clip, wallContact }
  }

  /**
   * Project a wall blood splatter against static wall bounds:
   * - Clamps edges cleanly at pillar corners, doorways, container edges, wall tops & floor seams!
   * - Detects floor contact beneath wall drips so dripping blood can pool on the floor baseboard!
   */
  private projectWallSplatter(
    pos: Vec,
    wallNormal: Vec,
    scaleX: number,
    scaleY: number,
    quat: T.Quaternion,
  ): {
    surface: SurfaceType
    clipBounds: [number, number, number, number]
    baseboardFloor?: BloodSurfaceInfo
  } {
    const probe = this.envProbe
    const surface: SurfaceType = probe ? probe.surfaceAt(pos, wallNormal) : 'concrete'
    const clip: [number, number, number, number] = [-0.5, 0.5, -0.5, 0.5]
    if (!probe) return { surface, clipBounds: clip }

    _tanX.set(1, 0, 0).applyQuaternion(quat).normalize()
    _tanY.set(0, 1, 0).applyQuaternion(quat).normalize()
    const intoWall = _localNorm.copy(wallNormal).negate().normalize()

    const hasWallAt = (dx: number, dy: number) => {
      _probeOrigin
        .copy(pos)
        .addScaledVector(wallNormal, 0.14)
        .addScaledVector(_tanX, dx)
        .addScaledVector(_tanY, dy)
      const hit = probe.rayStatic(_probeOrigin, intoWall, 0.32)
      if (!hit || hit.normal.dot(wallNormal) <= 0.72) return false
      if (hit.point.y > -0.005 && probe.isPointCarved?.(hit.point.x, hit.point.y, hit.point.z, 0.02)) {
        return false
      }
      return true
    }

    const clampAxis = (dir: Vec, span: number, isMin: boolean, isYAxis: boolean) => {
      const half = span * 0.5
      let limit = half
      // 1. Check perpendicular blocker along wall (inside corner, ceiling, or floor!)
      _probeOrigin.copy(pos).addScaledVector(wallNormal, 0.1)
      const blocker = probe.rayStatic(_probeOrigin, dir, half)
      if (blocker) {
        limit = Math.min(limit, Math.max(0.05, _probeOrigin.distanceTo(blocker.point) - 0.015))
      }
      // 2. Check wall face continuity at outer edge (outside corner, doorway, crate/container edge!)
      const checkDist = Math.min(limit, half * 0.92)
      const sign = isMin ? -1 : 1
      const ok = isYAxis ? hasWallAt(0, sign * checkDist) : hasWallAt(sign * checkDist, 0)
      if (!ok) {
        const mid = checkDist * 0.5
        const midOk = isYAxis ? hasWallAt(0, sign * mid) : hasWallAt(sign * mid, 0)
        limit = midOk ? Math.min(limit, mid + 0.04) : Math.min(limit, Math.max(0.07, mid * 0.5))
      }
      const normLim = Math.min(0.5, Math.max(0.08, limit / Math.max(0.05, span)))
      if (isYAxis) {
        if (isMin) clip[2] = -normLim
        else clip[3] = normLim
      } else {
        if (isMin) clip[0] = -normLim
        else clip[1] = normLim
      }
    }

    clampAxis(_probeDir.copy(_tanX).negate(), scaleX, true, false)
    clampAxis(_tanX, scaleX, false, false)
    clampAxis(_probeDir.copy(_tanY).negate(), scaleY, true, true)
    clampAxis(_tanY, scaleY, false, true)

    // Check if floor sits within wall drip reach below this splatter so drips pool on the floor baseboard!
    let baseboardFloor: BloodSurfaceInfo | undefined
    const floorProbeX = pos.x + wallNormal.x * 0.24
    const floorProbeZ = pos.z + wallNormal.z * 0.24
    const floorBelow = probe.findFloor(floorProbeX, pos.y + 0.05, floorProbeZ, scaleY * 0.72)
    if (floorBelow) {
      const dropDist = pos.y - floorBelow.point.y
      if (dropDist >= 0.04 && dropDist <= scaleY * 0.52) {
        clip[2] = Math.max(clip[2], -Math.max(0.05, dropDist / Math.max(0.05, scaleY)))
        baseboardFloor = floorBelow
      }
    }

    return { surface, clipBounds: clip, baseboardFloor }
  }

  /**
   * Ground organically-creeping arterial pool, animated gravity-dripping directional wall exit splatter,
   * diagonal blade cast-off arc, or directional blood drag smear (or thermal scorch / electric char!).
   */
  addPool(pos: Vec, targetScale = 1.15, normal?: Vec, thermal = false, electric = false, opts?: PoolOptions) {
    const isWall = !!normal && Math.abs(normal.y) < 0.7
    const isFluidBlood = !thermal && !electric
    const isBlade =
      isFluidBlood &&
      (opts?.style === 'blade' || (!!opts?.bladeTangent && opts.bladeTangent.lengthSq() > 1e-6))
    const isSmear = isFluidBlood && opts?.style === 'smear'
    const isWallDrip = isFluidBlood && isWall && !isBlade && !isSmear
    const priority: 0 | 1 | 2 =
      opts?.priority ?? (opts?.slowBleed || (isWall && targetScale >= 0.85) ? 2 : isSmear ? 0 : 1)

    const scaleX = isBlade ? targetScale * 1.9 : isSmear ? targetScale * 1.65 : targetScale
    const scaleY = isBlade
      ? targetScale * 0.58
      : isSmear
        ? targetScale * 0.68
        : isWall
          ? targetScale * 1.38
          : targetScale

    // Compute initial orientation in a local quaternion (addPool can recurse for secondary baseboard stains!)
    const poolQuat = new T.Quaternion()
    const surfNorm = normal && normal.lengthSq() > 1e-6 ? normal.clone().normalize() : new V(0, 1, 0)
    const alignVec = isBlade ? opts?.bladeTangent : isSmear ? opts?.dir : null
    if (isWall) {
      buildWoundQuaternion(surfNorm, poolQuat, alignVec, thermal || electric)
    } else if (alignVec && alignVec.lengthSq() > 1e-6) {
      buildWoundQuaternion(surfNorm, poolQuat, alignVec, false)
    } else {
      buildWoundQuaternion(surfNorm, poolQuat, null, true)
    }

    let placePos = pos.clone()
    let placeNorm = surfNorm
    let resolvedSurf: SurfaceType =
      opts?.surface ?? (this.envProbe ? this.envProbe.surfaceAt(placePos, placeNorm) : 'concrete')
    let clipBounds: [number, number, number, number] = opts?.clipBounds
      ? [opts.clipBounds[0], opts.clipBounds[1], opts.clipBounds[2], opts.clipBounds[3]]
      : [-0.5, 0.5, -0.5, 0.5]

    const wantsMeshProjection =
      !opts?.skipProject &&
      !!this.envProbe?.collectDecalReceivers &&
      (isWall || !!opts?.forceProject || !!opts?.preferParent)

    const variant: FluidDecalVariant = isBlade
      ? getBladeVariant(this.bladeVariantIdx++)
      : isSmear
        ? getSmearVariant()
        : isWallDrip
          ? getWallVariant(this.wallVariantIdx++)
          : getPoolVariant(this.poolVariantIdx++)
    const sharedSeed = Math.random() * 100

    const makePoolMat = (
      surf: SurfaceType,
      bounds: readonly [number, number, number, number],
      staticWorld: boolean,
    ): { mat: T.MeshPhysicalMaterial; uniforms?: BloodPoolUniforms } => {
      if (isFluidBlood) {
        const made = createBloodPoolMaterial(variant, isWallDrip, surf, bounds, sharedSeed)
        if (isBlade || isSmear) {
          made.uniforms.uFlow.value = 1.0
          made.uniforms.uDrip.value = 1.0
        } else if (isWallDrip) {
          made.uniforms.uFlow.value = 1.0
          made.uniforms.uDrip.value = 0.04
        } else {
          made.uniforms.uFlow.value = opts?.slowBleed ? 0.12 : 0.26
          made.uniforms.uDrip.value = 1.0
        }
        if (staticWorld && this.carveUniforms) {
          injectCarveDiscardOnly(made.mat, this.carveUniforms, -0.005)
        }
        return made
      }
      const mat = new T.MeshPhysicalMaterial({
        map: variant.map,
        normalMap: null,
        color: thermal ? EMBER_HOT : ARC_CYAN,
        emissive: thermal ? EMBER_HOT : ARC_CYAN,
        emissiveIntensity: thermal ? 1.6 : 1.4,
        roughness: 0.85,
        metalness: 0.05,
        clearcoat: 0.0,
        envMapIntensity: 0.5,
        transparent: true,
        opacity: thermal ? 0.88 : 0.94,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
      if (staticWorld && this.carveUniforms) {
        injectCarveDiscardOnly(mat, this.carveUniforms, -0.005)
      }
      return { mat }
    }

    // True 3D conforming mesh projection for walls, shipping containers, pilasters, stencils, barriers & dynamic props!
    if (wantsMeshProjection && this.envProbe?.collectDecalReceivers) {
      let minLocalY = -scaleY * 0.5
      let baseboardFloor: BloodSurfaceInfo | undefined
      if (isWall) {
        const flX = placePos.x + placeNorm.x * 0.24
        const flZ = placePos.z + placeNorm.z * 0.24
        const floorBelow = this.envProbe.findFloor(flX, placePos.y + 0.05, flZ, scaleY * 0.72)
        if (floorBelow) {
          const dropDist = placePos.y - floorBelow.point.y
          if (dropDist >= 0.04 && dropDist <= scaleY * 0.52) {
            minLocalY = Math.max(minLocalY, -dropDist)
            baseboardFloor = floorBelow
          }
        }
      }

      const depthFront = 0.24
      const depthBack = 0.24
      const worldDecalMat = new T.Matrix4().compose(placePos, poolQuat, new V(1, 1, 1))
      const worldBox = new T.Box3()
      const hx = scaleX * 0.5
      const hy = scaleY * 0.5
      const cPt = new V()
      for (let cx = 0; cx < 2; cx++) {
        for (let cy = 0; cy < 2; cy++) {
          for (let cz = 0; cz < 2; cz++) {
            cPt
              .set(cx ? hx : -hx, cy ? hy : minLocalY, cz ? depthFront : -depthBack)
              .applyMatrix4(worldDecalMat)
            worldBox.expandByPoint(cPt)
          }
        }
      }

      const rawReceivers = this.envProbe.collectDecalReceivers(worldBox, true)
      if (rawReceivers.length > 0) {
        // Order receivers so the primary hit receiver (preferParent or static world) is pushed LAST
        const preferParent = opts?.preferParent
        const ordered = rawReceivers.slice().sort((a, b) => {
          const aPrimary = preferParent ? a.parent === preferParent : !a.parent
          const bPrimary = preferParent ? b.parent === preferParent : !b.parent
          return aPrimary === bPrimary ? 0 : aPrimary ? 1 : -1
        })

        const builtMeshes: { receiver: DecalReceiver; geo: T.BufferGeometry }[] = []
        const layerIdx = this.pools.length
        const baseOffset = 0.0085 + (layerIdx % 28) * 0.00035
        for (let ri = 0; ri < ordered.length; ri++) {
          const rec = ordered[ri]
          const geo = this.buildProjectedDecalGeometry(
            rec.meshes,
            rec.overlays,
            placePos,
            poolQuat,
            scaleX,
            scaleY,
            depthFront,
            depthBack,
            minLocalY,
            baseOffset,
            layerIdx + ri,
            rec.staticTriangles,
            !rec.parent,
          )
          if (geo) builtMeshes.push({ receiver: rec, geo })
        }

        if (builtMeshes.length > 0) {
          // Spawn floor baseboard drip puddle BEFORE pushing primary wall decal so pools[pools.length - 1] stays primary!
          if (
            isWall &&
            isFluidBlood &&
            !isSmear &&
            !opts?.skipSecondary &&
            baseboardFloor &&
            targetScale >= 0.65
          ) {
            this.addPool(
              baseboardFloor.point,
              Math.min(1.05, targetScale * 0.56),
              baseboardFloor.normal,
              false,
              false,
              {
                surface: baseboardFloor.surface,
                priority: 1,
                skipSecondary: true,
                slowBleed: true,
              },
            )
          }

          const maxAge = opts?.maxAge ?? this.poolMaxAge
          const invParentMat = new T.Matrix4()
          const localDecalMat = new T.Matrix4()
          const localPos = new V()
          const localQuat = new T.Quaternion()
          const localScale = new V()

          for (let bi = 0; bi < builtMeshes.length; bi++) {
            const { receiver, geo } = builtMeshes[bi]
            const recSurf = receiver.surface ?? resolvedSurf
            const isPrimaryRec = bi === builtMeshes.length - 1
            const recPriority: 0 | 1 | 2 = isPrimaryRec ? priority : (Math.min(priority, 1) as 0 | 1 | 2)
            this.evictPoolIfFull(recPriority)

            const { mat, uniforms } = makePoolMat(recSurf, [-0.5, 0.5, -0.5, 0.5], !receiver.parent)
            const m = new T.Mesh(geo, mat)
            m.castShadow = m.receiveShadow = false
            const parent = receiver.parent ?? this.scene
            if (receiver.parent) {
              receiver.parent.updateMatrixWorld(true)
              invParentMat.copy(receiver.parent.matrixWorld).invert()
              localDecalMat.multiplyMatrices(invParentMat, worldDecalMat)
              localDecalMat.decompose(localPos, localQuat, localScale)
              m.position.copy(localPos)
              m.quaternion.copy(localQuat)
              m.scale.set(1, 1, 1)
            } else {
              m.position.copy(placePos)
              m.quaternion.copy(poolQuat)
              m.scale.set(1, 1, 1)
            }
            parent.add(m)

            const flowRate = opts?.nonClotting
              ? opts.slowBleed
                ? recSurf === 'sand'
                  ? 0.36
                  : 0.34
                : 1.05
              : opts?.slowBleed
                ? recSurf === 'sand'
                  ? 0.26
                  : 0.22
                : recSurf === 'sand'
                  ? 0.65
                  : 0.82
            const dripRate = opts?.nonClotting
              ? (recSurf === 'metal' ? 0.56 : recSurf === 'sand' ? 0.34 : 0.46) + Math.random() * 0.16
              : (recSurf === 'metal' ? 0.34 : recSurf === 'sand' ? 0.18 : 0.25) + Math.random() * 0.14

            this.pools.push({
              mesh: m,
              parent,
              ownedGeo: true,
              age: 0,
              targetScaleX: scaleX,
              targetScaleY: scaleY,
              maxAge,
              mat,
              uniforms,
              thermal,
              electric,
              isWall,
              slowBleed: !!opts?.slowBleed,
              nonClotting: !!opts?.nonClotting,
              surface: recSurf,
              priority: recPriority,
              flowRate,
              dripRate,
              settled: false,
            })
          }

          // Scatter surface-snapped satellite micro-spatters around static wall splatters (skip dynamic props so drops never float!)
          if (
            isWall &&
            !opts?.preferParent &&
            isFluidBlood &&
            targetScale >= 0.45 &&
            !isSmear &&
            !opts?.skipSecondary &&
            this.envProbe.rayVisual
          ) {
            const intoWall = _wallProbeDir.copy(placeNorm).negate().normalize()
            const spCount = 6
            for (let i = 0; i < spCount; i++) {
              const a = Math.random() * Math.PI * 2
              const dist = targetScale * (0.42 + Math.random() * 0.46)
              const lx = Math.cos(a) * dist
              const ly = Math.sin(a) * dist * 1.05
              if (ly < minLocalY) continue
              _localPos.set(lx, ly, 0).applyQuaternion(poolQuat)
              _probeOrigin.copy(placePos).add(_localPos).addScaledVector(placeNorm, 0.26)
              const hit = this.envProbe.rayVisual(_probeOrigin, intoWall, 0.52, false)
              if (!hit || hit.normal.dot(placeNorm) < 0.35) continue
              const spPt = hit.overlayLift
                ? hit.point.clone().addScaledVector(hit.normal, hit.overlayLift)
                : hit.point
              this.addMicroSpatter(
                spPt,
                hit.normal,
                _localPos.clone().normalize().multiplyScalar(3.2),
                0.08 + Math.random() * 0.09,
                true,
                hit.surface,
              )
            }
          }
          return
        }
      }
      if (
        opts?.preferParent ||
        (isWall &&
          placePos.y > -0.005 &&
          this.envProbe.isPointCarved?.(placePos.x, placePos.y, placePos.z, 0.02))
      ) {
        return
      }
    }

    // Smart environment projection: snap to slopes/elevated floors, clip cleanly against walls/ledges/corners,
    // and spawn subtle secondary baseboard contact stains BEFORE pushing the primary pool!
    if (!opts?.skipProject && this.envProbe) {
      if (isWall) {
        const proj = this.projectWallSplatter(placePos, placeNorm, scaleX, scaleY, poolQuat)
        resolvedSurf = opts?.surface ?? proj.surface
        clipBounds = proj.clipBounds
        if (isFluidBlood && !isSmear && !opts?.skipSecondary && proj.baseboardFloor && targetScale >= 0.65) {
          this.addPool(
            proj.baseboardFloor.point,
            Math.min(1.05, targetScale * 0.56),
            proj.baseboardFloor.normal,
            false,
            false,
            {
              surface: proj.baseboardFloor.surface,
              priority: 1,
              skipSecondary: true,
              slowBleed: true,
            },
          )
        }
      } else {
        const proj = this.projectFloorPool(placePos, scaleX, scaleY, normal, poolQuat)
        placePos = proj.pos
        placeNorm = proj.normal
        resolvedSurf = opts?.surface ?? proj.surface
        clipBounds = proj.clipBounds
        if (isFluidBlood && !isSmear && !opts?.skipSecondary && proj.wallContact && targetScale >= 0.8) {
          this.addPool(
            proj.wallContact.point,
            Math.min(0.65, targetScale * 0.36),
            proj.wallContact.normal,
            false,
            false,
            {
              style: 'smear',
              surface: proj.wallContact.surface,
              priority: 1,
              skipSecondary: true,
            },
          )
        }
      }
    }

    this.evictPoolIfFull(priority)

    const { mat, uniforms } = makePoolMat(resolvedSurf, clipBounds, true)

    const m = mesh(this.scene, this.poolGeo, mat, placePos.x, placePos.y, placePos.z)
    m.castShadow = m.receiveShadow = false
    const zLift = (isWall ? 0.022 : 0.016) + (this.pools.length % 28) * 0.00022
    m.position.addScaledVector(placeNorm, zLift)
    m.quaternion.copy(poolQuat)

    if (isWall || isFluidBlood) {
      // Fluid blood pools stamp at FULL final scale so shader uFlow creeps organically without sliding droplets!
      m.scale.set(scaleX, scaleY, 1)
    } else {
      m.scale.set(0.22, 0.22, 1)
    }

    const flowRate = opts?.nonClotting
      ? opts.slowBleed
        ? resolvedSurf === 'sand'
          ? 0.36
          : 0.34
        : 1.05
      : opts?.slowBleed
        ? resolvedSurf === 'sand'
          ? 0.26
          : 0.22
        : resolvedSurf === 'sand'
          ? 0.65
          : 0.82
    const dripRate = opts?.nonClotting
      ? (resolvedSurf === 'metal' ? 0.56 : resolvedSurf === 'sand' ? 0.34 : 0.46) + Math.random() * 0.16
      : (resolvedSurf === 'metal' ? 0.34 : resolvedSurf === 'sand' ? 0.18 : 0.25) + Math.random() * 0.14
    const maxAge = opts?.maxAge ?? this.poolMaxAge

    this.pools.push({
      mesh: m,
      parent: this.scene,
      age: 0,
      targetScaleX: scaleX,
      targetScaleY: scaleY,
      maxAge,
      mat,
      uniforms,
      thermal,
      electric,
      isWall,
      slowBleed: !!opts?.slowBleed,
      nonClotting: !!opts?.nonClotting,
      surface: resolvedSurf,
      priority,
      flowRate,
      dripRate,
      settled: false,
    })

    // Scatter crisp forensic micro-spatter droplets around wall splatters & heavy floor impacts (clipped to supported surface!)
    if (isFluidBlood && targetScale >= 0.45 && !isSmear && !opts?.skipSecondary) {
      const spCount = isWall ? 6 : targetScale >= 1.3 ? 5 : 3
      for (let i = 0; i < spCount; i++) {
        const a = Math.random() * Math.PI * 2
        const dist = targetScale * (0.44 + Math.random() * 0.46)
        const lx = Math.cos(a) * dist
        const ly = Math.sin(a) * dist * (isWall ? 1.05 : 1.0)
        // Stay inside clipped wall/floor bounds so scattered satellites never overhang ledges or corners!
        if (
          lx < clipBounds[0] * scaleX ||
          lx > clipBounds[1] * scaleX ||
          ly < clipBounds[2] * scaleY ||
          ly > clipBounds[3] * scaleY
        ) {
          continue
        }
        _localPos.set(lx, ly, 0).applyQuaternion(poolQuat)
        _poolPos.copy(placePos).add(_localPos)
        this.addMicroSpatter(
          _poolPos,
          placeNorm,
          _localPos.clone().normalize().multiplyScalar(3.2),
          0.08 + Math.random() * 0.09,
          isWall,
          resolvedSurf,
        )
      }
    }
  }

  /**
   * Attach a weapon-specific PBR composite wound (entry wound + optional through-and-through exit wound +
   * optional multi-pellet shotgun spread punctures) as a single clean child Group on the struck body part!
   */
  attachDetailedWound(parent: T.Object3D, spec: DetailedWoundSpec) {
    const scale = spec.scale ?? 1
    const set = getWoundTextureSet(spec.kind)
    const randomSpin =
      !spec.localTangent &&
      spec.kind !== 'bullet_pinhole' &&
      spec.kind !== 'smart_micro' &&
      spec.kind !== 'bullet_small' &&
      spec.kind !== 'bullet_exit' &&
      spec.kind !== 'bullet_heavy' &&
      spec.kind !== 'buckshot_cqb' &&
      spec.kind !== 'chest_cavity_rim' &&
      spec.kind !== 'chest_cavity_rim_thermal' &&
      spec.kind !== 'chest_cavity_rim_railgun'

    const woundGroup = new T.Group()
    woundGroup.position.copy(spec.localPos).addScaledVector(spec.localNormal, 0.009)
    buildWoundQuaternion(spec.localNormal, woundGroup.quaternion, spec.localTangent, randomSpin)

    const tracks: WoundMatTrack[] = []

    // 1. Primary entry wound mesh
    let primaryTrack: WoundMatTrack | undefined
    let entryMat: T.MeshStandardMaterial
    if (set.cooling.mode === 'static') {
      entryMat = this.getCooledWoundMat(spec.kind)
    } else {
      const primary = makeWoundMaterial(spec.kind)
      entryMat = primary.mat
      primaryTrack = {
        kind: spec.kind,
        mat: primary.mat,
        cooling: primary.cooling,
        meshes: [],
        owned: true,
        done: false,
        ageUniform: primary.ageUniform,
      }
      tracks.push(primaryTrack)
    }
    const entryMesh = new T.Mesh(this.woundGeo, entryMat)
    entryMesh.scale.set(scale * set.aspect[0], scale * set.aspect[1], 1)
    entryMesh.userData.isWoundSubmesh = true
    if (set.cooling.mode === 'static') {
      entryMesh.userData.sharedWoundMat = true
    } else {
      primaryTrack!.meshes.push(entryMesh)
    }
    woundGroup.add(entryMesh)

    // Precompute inverse transform of woundGroup (in parent-local space) for exit / extra pellet sub-meshes
    const needsInv = !!(spec.exitKind && spec.exitPos && spec.exitNormal) || !!spec.extraPellets?.length
    if (needsInv) {
      woundGroup.updateMatrix()
      _invGroup.copy(woundGroup.matrix).invert()
    }

    // 2. Optional through-and-through exit wound on opposite face of body part!
    let hasExit = false
    if (spec.exitKind && spec.exitPos && spec.exitNormal) {
      const exitSet = getWoundTextureSet(spec.exitKind)
      let exitMat: T.MeshStandardMaterial
      let exitTrack: WoundMatTrack | undefined
      if (exitSet.cooling.mode === 'static') {
        exitMat = this.getCooledWoundMat(spec.exitKind)
      } else if (primaryTrack && primaryTrack.kind === spec.exitKind) {
        exitTrack = primaryTrack
        exitMat = primaryTrack.mat
      } else {
        const made = makeWoundMaterial(spec.exitKind)
        exitMat = made.mat
        exitTrack = {
          kind: spec.exitKind,
          mat: made.mat,
          cooling: made.cooling,
          meshes: [],
          owned: true,
          done: false,
          ageUniform: made.ageUniform,
        }
        tracks.push(exitTrack)
      }
      const exitMesh = new T.Mesh(this.woundGeo, exitMat)
      _localPos.copy(spec.exitPos).addScaledVector(spec.exitNormal, 0.01).applyMatrix4(_invGroup)
      _localNorm.copy(spec.exitNormal).transformDirection(_invGroup).normalize()
      // Transform parent's up vector into woundGroup space so exit drips run downward too!
      const exitSpin = spec.exitKind === 'railgun'
      exitMesh.position.copy(_localPos)
      if (exitSpin) {
        buildWoundQuaternion(_localNorm, exitMesh.quaternion, null, true)
      } else {
        _localTan.set(0, 1, 0).transformDirection(_invGroup)
        // Compute basis with Y along parent's local +Y
        _basisZ.copy(_localNorm)
        _basisX.crossVectors(_localTan, _basisZ)
        if (_basisX.lengthSq() < 1e-5) {
          _upRef.set(0, 0, 1).transformDirection(_invGroup)
          _basisX.crossVectors(_upRef, _basisZ)
        }
        _basisX.normalize()
        _basisY.crossVectors(_basisZ, _basisX).normalize()
        _rotMat.makeBasis(_basisX, _basisY, _basisZ)
        exitMesh.quaternion.setFromRotationMatrix(_rotMat)
      }
      const es = spec.exitScale ?? scale * 1.35
      exitMesh.scale.set(es * exitSet.aspect[0], es * exitSet.aspect[1], 1)
      exitMesh.userData.isWoundSubmesh = true
      if (exitSet.cooling.mode === 'static') {
        exitMesh.userData.sharedWoundMat = true
      } else {
        exitTrack!.meshes.push(exitMesh)
      }
      woundGroup.add(exitMesh)
      hasExit = true
    }

    // 3. Optional extra shotgun spread pellet punctures inside the same wound group!
    let pelletCount = 1
    if (spec.extraPellets && spec.extraPellets.length > 0) {
      const pKind: WoundKind = spec.kind === 'armor_ballistic' ? 'armor_ballistic' : 'buckshot_pellet'
      const pSet = getWoundTextureSet(pKind)
      const pScale = spec.kind === 'armor_ballistic' ? 0.56 : 0.58
      let pelletMat: T.MeshStandardMaterial
      let pelletTrack: WoundMatTrack | undefined
      if (pSet.cooling.mode === 'static') {
        pelletMat = this.getCooledWoundMat(pKind)
      } else if (primaryTrack && primaryTrack.kind === pKind) {
        pelletTrack = primaryTrack
        pelletMat = primaryTrack.mat
      } else {
        const made = makeWoundMaterial(pKind)
        pelletMat = made.mat
        pelletTrack = {
          kind: pKind,
          mat: made.mat,
          cooling: made.cooling,
          meshes: [],
          owned: true,
          done: false,
          ageUniform: made.ageUniform,
        }
        tracks.push(pelletTrack)
      }
      for (const extra of spec.extraPellets) {
        const pm = new T.Mesh(this.woundGeo, pelletMat)
        _localPos.copy(extra.localPos).addScaledVector(extra.localNormal, 0.009).applyMatrix4(_invGroup)
        _localNorm.copy(extra.localNormal).transformDirection(_invGroup).normalize()
        pm.position.copy(_localPos)
        buildWoundQuaternion(_localNorm, pm.quaternion, null, true)
        pm.scale.set(pScale * pSet.aspect[0], pScale * pSet.aspect[1], 1)
        pm.userData.isWoundSubmesh = true
        if (pSet.cooling.mode === 'static') {
          pm.userData.sharedWoundMat = true
        } else {
          pelletTrack!.meshes.push(pm)
        }
        woundGroup.add(pm)
        pelletCount++
      }
    }

    woundGroup.userData.woundKind = spec.kind
    woundGroup.userData.hasExit = hasExit
    woundGroup.userData.exitKind = hasExit ? spec.exitKind : undefined
    woundGroup.userData.pelletCount = pelletCount
    woundGroup.userData.alignedToTangent = !!spec.localTangent

    parent.add(woundGroup)
    const woundEntry: BodyWound = { group: woundGroup, age: 0, seed: Math.random() * 100, tracks }
    this.wounds.push(woundEntry)
    if (tracks.length > 0) this.coolingWounds.push(woundEntry)

    // Rising smoke / ember / crackling arc wisp directly off superheated or electrified wounds!
    if (
      spec.kind === 'smart_micro' ||
      spec.kind === 'phaser' ||
      spec.kind === 'saber_slash' ||
      spec.kind === 'armor_melt' ||
      spec.kind === 'railgun' ||
      spec.kind === 'arc_burn' ||
      spec.kind === 'chest_cavity_rim_thermal' ||
      spec.kind === 'chest_cavity_rim_railgun'
    ) {
      const isRail = spec.kind === 'railgun' || spec.kind === 'chest_cavity_rim_railgun'
      const isSmart = spec.kind === 'smart_micro'
      const isTherm =
        spec.kind === 'phaser' ||
        spec.kind === 'saber_slash' ||
        spec.kind === 'armor_melt' ||
        spec.kind === 'chest_cavity_rim_thermal'
      this.addArterialSpurt(
        woundGroup,
        new V(0, 0.45, 0.85),
        isSmart ? 0.55 : spec.kind === 'arc_burn' ? 1.15 : 1.35,
        isSmart ? 0.35 : 0.55,
        isSmart || spec.kind === 'arc_burn' || isRail,
        isTherm,
        isRail,
      )
      // SR-01 Oracle anti-coagulant bleed-out: thinned unclotted crimson blood streams briskly out of the surgical puncture!
      if (isSmart) {
        this.addArterialSpurt(woundGroup, new V(0, 0.24, 0.92), 2.55, 1.18, false, false, false)
      }
    }

    if (this.wounds.length > MAX_WOUNDS) {
      const old = this.wounds.shift()!
      this.disposeWound(old)
    }
    return woundGroup
  }

  /**
   * Backward-compatible shorthand for simple wounds.
   */
  attachWound(parent: T.Object3D, localPos: Vec, localNormal: Vec, scale = 1, thermal = false) {
    return this.attachDetailedWound(parent, {
      kind: thermal ? 'phaser' : 'bullet_small',
      localPos,
      localNormal,
      scale,
    })
  }

  /**
   * Attach a short pulsing arterial spurt (or seared thermal ember / ionized railgun wisp!) directly to a live stump or wound.
   */
  addArterialSpurt(
    target: T.Object3D,
    localDir: Vec,
    duration = 0.55,
    intensity = 1,
    electric = false,
    thermal = false,
    railgun = false,
  ) {
    if (this.spurts.length >= 18) this.spurts.shift()
    this.spurts.push({
      target,
      localDir: localDir.clone().normalize(),
      ttl: duration,
      maxTtl: duration,
      timer: 0,
      intensity,
      electric,
      thermal,
      railgun,
    })
  }

  private disposeWound(w: BodyWound) {
    const ci = this.coolingWounds.indexOf(w)
    if (ci !== -1) {
      const last = this.coolingWounds.length - 1
      if (ci !== last) this.coolingWounds[ci] = this.coolingWounds[last]
      this.coolingWounds.pop()
    }
    w.group.removeFromParent()
    for (const tr of w.tracks) {
      if (tr.owned) {
        tr.mat.dispose()
        tr.owned = false
      }
    }
  }

  clearWoundsFor(root: T.Object3D) {
    const belongsToRoot = (obj: T.Object3D | null) => {
      let cur = obj
      while (cur) {
        if (cur === root) return true
        cur = cur.parent
      }
      return false
    }
    this.spurts = this.spurts.filter((s) => !belongsToRoot(s.target))
    this.wounds = this.wounds.filter((w) => {
      if (belongsToRoot(w.group.parent)) {
        this.disposeWound(w)
        return false
      }
      return true
    })
    this.thermalStumps = this.thermalStumps.filter((ts) => {
      if (belongsToRoot(ts.mesh)) {
        if (ts.mesh.userData.defaultMat) ts.mesh.material = ts.mesh.userData.defaultMat
        ts.mat.dispose()
        return false
      }
      return true
    })
    for (const m of this.cooledStumpMeshes) {
      if (belongsToRoot(m)) {
        if (m.userData.defaultMat) m.material = m.userData.defaultMat
        this.cooledStumpMeshes.delete(m)
      }
    }
  }

  private isSpurtTargetLive(obj: T.Object3D): boolean {
    let cur: T.Object3D | null = obj
    while (cur) {
      if (!cur.visible) return false
      if (cur === this.scene) return true
      cur = cur.parent
    }
    return false
  }

  private disposePiece(p: SeveredPiece) {
    this.scene.remove(p.root)
    if (p.ownedMats) {
      for (const m of p.ownedMats) m.dispose()
    }
    if (p.ownedGeos) {
      for (const g of p.ownedGeos) g.dispose()
    }
  }

  update(dt: number, camQuat?: T.Quaternion) {
    if (dt <= 0) return

    const stepDropPool = (
      list: Drop[],
      count: number,
      meshInst: T.InstancedMesh,
      kind: 'drop' | 'strand' | 'spark',
    ): number => {
      if (!count) return 0
      let matDirty = false
      let colDirty = false
      const matArr = meshInst.instanceMatrix.array as Float32Array
      const colArr = meshInst.instanceColor!.array as Float32Array
      let i = 0
      while (i < count) {
        const d = list[i]
        d.ttl -= dt
        if (d.ttl <= 0) {
          const last = --count
          if (i !== last) {
            list[i] = list[last]
            list[last] = d
            matArr.copyWithin(i * 16, last * 16, last * 16 + 16)
            colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
            matDirty = colDirty = true
          }
          continue
        }
        if (!d.grounded) {
          const prevY = d.pos.y
          d.pos.addScaledVector(d.vel, dt)
          d.vel.y -= d.gravity * dt
          // Gentle aerodynamic drag on airborne fluid droplets/strands for lifelike ballistic arcs!
          if (kind !== 'spark') {
            const drag = Math.exp(-0.95 * dt)
            d.vel.x *= drag
            d.vel.z *= drag
          }
          // Refresh cached floor elevation when airborne droplets travel horizontally across steps/decks/ramps!
          if (
            this.envProbe &&
            !d.electric &&
            Math.hypot(d.pos.x - d.lastProbeX, d.pos.z - d.lastProbeZ) > 1.15
          ) {
            const fl = this.envProbe.findFloor(d.pos.x, d.pos.y + 0.35, d.pos.z, 16.0)
            if (fl) {
              d.floorY = fl.point.y
              d.floorNormal.copy(fl.normal)
              d.floorSurface = fl.surface
            }
            d.lastProbeX = d.pos.x
            d.lastProbeZ = d.pos.z
          }
          if (d.pos.y <= d.floorY + 0.025) {
            let landed = true
            let hitY = d.floorY
            let hitN = d.floorNormal
            let hitS = d.floorSurface
            if (this.envProbe && !d.electric) {
              const probeY = Math.max(d.pos.y + 0.22, Math.min(prevY + 0.15, d.floorY + 0.45))
              const fl = this.envProbe.findFloor(d.pos.x, probeY, d.pos.z, 16.0)
              if (!fl) {
                if (d.pos.y < -25) {
                  const last = --count
                  if (i !== last) {
                    list[i] = list[last]
                    list[last] = d
                    matArr.copyWithin(i * 16, last * 16, last * 16 + 16)
                    colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
                    matDirty = colDirty = true
                  }
                  continue
                }
                d.floorY = d.pos.y - 16.0
                d.lastProbeX = d.pos.x
                d.lastProbeZ = d.pos.z
                landed = false
              } else if (fl.point.y < d.pos.y - 0.025 - 0.03) {
                d.floorY = fl.point.y
                d.floorNormal.copy(fl.normal)
                d.floorSurface = fl.surface
                d.lastProbeX = d.pos.x
                d.lastProbeZ = d.pos.z
                landed = false
              } else {
                d.floorY = fl.point.y
                d.floorNormal.copy(fl.normal)
                d.floorSurface = fl.surface
                d.lastProbeX = d.pos.x
                d.lastProbeZ = d.pos.z
                hitY = fl.point.y
                hitN = fl.normal
                hitS = fl.surface
              }
            }
            if (landed) {
              // Paint crisp velocity-aligned surface-aware wet micro-spatter on the ACTUAL floor elevation!
              if (d.canSpatter && !d.electric) {
                _poolPos.set(d.pos.x, hitY, d.pos.z)
                const spScale =
                  kind === 'strand'
                    ? 0.115 + Math.random() * 0.095
                    : Math.max(0.055, d.baseSize * (5.2 + Math.random() * 3.0))
                this.addMicroSpatter(_poolPos, hitN, d.vel, spScale, false, hitS)
              }
              const last = --count
              if (i !== last) {
                list[i] = list[last]
                list[last] = d
                matArr.copyWithin(i * 16, last * 16, last * 16 + 16)
                colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
                matDirty = colDirty = true
              }
              continue
            }
          }
          const spd2 = d.vel.lengthSq()
          if (kind === 'drop') {
            // Velocity-coupled aerodynamic stretching: elongates at speed, pulls into taut liquid bead near arc apex!
            const spd = Math.sqrt(spd2)
            const stretch = 1.0 + Math.min(2.65, spd * 0.22)
            const lifeFade = d.ttl < 0.08 ? Math.max(0.25, d.ttl / 0.08) : 1.0
            const rad = (d.baseSize / Math.pow(stretch, 0.24)) * lifeFade
            d.scale.set(rad, rad * 0.94, d.baseSize * stretch * lifeFade)
          } else if (kind === 'strand') {
            // Plateau-Rayleigh stretching: sinuous tendril elongates & thins organically as it snaps apart!
            const ageT = 1.0 - Math.max(0, d.ttl / Math.max(0.01, d.max))
            const thin = Math.max(0.22, 1.0 - ageT * 0.72)
            const stretchL = 1.0 + ageT * 0.55
            d.scale.set(d.baseSize * thin, d.baseSize * thin, d.baseLength * stretchL)
            d.roll += dt * 2.6
          }
          if (spd2 > 0.01) {
            _target.copy(d.pos).add(d.vel)
            _dummy.position.copy(d.pos)
            _dummy.scale.copy(d.scale)
            _dummy.lookAt(_target)
            if (kind !== 'spark') {
              _mistQ.setFromAxisAngle(_zAxis, d.roll)
              _dummy.quaternion.multiply(_mistQ)
            }
            d.quat.copy(_dummy.quaternion)
          }
          _dummy.position.copy(d.pos)
          _dummy.quaternion.copy(d.quat)
          _dummy.scale.copy(d.scale)
          _dummy.updateMatrix()
          meshInst.setMatrixAt(i, _dummy.matrix)
          matDirty = true
        }
        i++
      }
      meshInst.count = count
      meshInst.visible = count > 0
      if (matDirty) markPrefixDirty(meshInst.instanceMatrix, count)
      if (colDirty) markPrefixDirty(meshInst.instanceColor, count)
      return count
    }

    this.dropCount = stepDropPool(this.drops, this.dropCount, this.dropMesh, 'drop')
    this.strandCount = stepDropPool(this.strands, this.strandCount, this.strandMesh, 'strand')
    this.sparkDropCount = stepDropPool(this.sparkDrops, this.sparkDropCount, this.sparkDropMesh, 'spark')

    // Smoothly dry instanced forensic micro-spatters from glossy crimson to dark matte oxblood
    if (this.wetMicroIndices.length > 0) {
      let minIdx = this.microSpatterCount
      let maxIdx = -1
      for (let wi = this.wetMicroIndices.length - 1; wi >= 0; wi--) {
        const i = this.wetMicroIndices[wi]
        const s = this.microSpatters[i]
        if (s.age < s.wetDur) {
          s.age += dt
          const w = Math.max(0, 1 - s.age / s.wetDur)
          this.microSpatterWets[i] = w * w
          if (i < minIdx) minIdx = i
          if (i > maxIdx) maxIdx = i
        }
        if (s.age >= s.wetDur) {
          this.wetMicroFlag[i] = 0
          const last = this.wetMicroIndices.length - 1
          if (wi !== last) this.wetMicroIndices[wi] = this.wetMicroIndices[last]
          this.wetMicroIndices.pop()
        }
      }
      if (maxIdx >= minIdx) {
        markRangeDirty(this.microSpatterWetAttr, minIdx, maxIdx, this.microSpatterCount)
      }
    }

    // Update hanging volumetric blood aerosol mist & thermal char clouds
    if (this.mistCount) {
      let colDirty = false
      const colArr = this.mistMesh.instanceColor!.array as Float32Array
      let i = 0
      while (i < this.mistCount) {
        const m = this.mists[i]
        m.age += dt
        if (m.age >= m.maxAge) {
          const last = --this.mistCount
          if (i !== last) {
            this.mists[i] = this.mists[last]
            this.mists[last] = m
            colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
            this.mistAlphas[i] = this.mistAlphas[last]
            colDirty = true
          }
          continue
        }
        const damp = Math.exp(-m.drag * dt)
        m.vel.multiplyScalar(damp)
        m.vel.y += m.rise * dt
        m.pos.addScaledVector(m.vel, dt)
        m.rot += m.rotSpd * dt
        const t = m.age / m.maxAge
        const curSize = m.size + m.grow * (1 - (1 - t) * (1 - t))
        const fade = (t < 0.08 ? t / 0.08 : 1) * (1 - t) * (1 - t)
        this.mistAlphas[i] = m.opacity * fade
        _dummy.position.copy(m.pos)
        if (camQuat) {
          _mistQ.setFromAxisAngle(_zAxis, m.rot)
          _dummy.quaternion.copy(camQuat).multiply(_mistQ)
        } else {
          _dummy.rotation.set(0, 0, m.rot)
        }
        _dummy.scale.setScalar(curSize)
        _dummy.updateMatrix()
        this.mistMesh.setMatrixAt(i, _dummy.matrix)
        i++
      }
      this.mistMesh.count = this.mistCount
      this.mistMesh.visible = this.mistCount > 0
      markPrefixDirty(this.mistMesh.instanceMatrix, this.mistCount)
      markPrefixDirty(this.mistAlphaAttr, this.mistCount)
      if (colDirty) markPrefixDirty(this.mistMesh.instanceColor, this.mistCount)
    }

    if (this.gibCount) {
      let matDirty = false
      let colDirty = false
      const matArr = this.gibMesh.instanceMatrix.array as Float32Array
      const colArr = this.gibMesh.instanceColor!.array as Float32Array
      let i = 0
      while (i < this.gibCount) {
        const g = this.gibs[i]
        g.ttl -= dt
        if (g.ttl <= 0) {
          const last = --this.gibCount
          if (i !== last) {
            this.gibs[i] = this.gibs[last]
            this.gibs[last] = g
            matArr.copyWithin(i * 16, last * 16, last * 16 + 16)
            colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
            matDirty = colDirty = true
          }
          continue
        }
        let moved = false
        if (g.bounces < 4) {
          const prevY = g.pos.y
          g.pos.addScaledVector(g.vel, dt)
          g.vel.y -= 17 * dt
          g.euler.x += g.rot.x * dt
          g.euler.y += g.rot.y * dt
          g.euler.z += g.rot.z * dt
          if (this.envProbe && Math.hypot(g.pos.x - g.lastProbeX, g.pos.z - g.lastProbeZ) > 0.9) {
            const fl = this.envProbe.findFloor(g.pos.x, g.pos.y + 0.35, g.pos.z, 16.0)
            if (fl) {
              g.floorY = fl.point.y
              g.floorNormal.copy(fl.normal)
              g.floorSurface = fl.surface
            }
            g.lastProbeX = g.pos.x
            g.lastProbeZ = g.pos.z
          }
          if (g.pos.y <= g.floorY + 0.04) {
            let landed = true
            if (this.envProbe) {
              const probeY = Math.max(g.pos.y + 0.22, Math.min(prevY + 0.15, g.floorY + 0.45))
              const fl = this.envProbe.findFloor(g.pos.x, probeY, g.pos.z, 16.0)
              if (!fl) {
                if (g.pos.y < -25) {
                  g.ttl = 0
                } else {
                  g.floorY = g.pos.y - 16.0
                  g.lastProbeX = g.pos.x
                  g.lastProbeZ = g.pos.z
                }
                landed = false
              } else if (fl.point.y < g.pos.y - 0.04 - 0.03) {
                g.floorY = fl.point.y
                g.floorNormal.copy(fl.normal)
                g.floorSurface = fl.surface
                g.lastProbeX = g.pos.x
                g.lastProbeZ = g.pos.z
                landed = false
              } else {
                g.floorY = fl.point.y
                g.floorNormal.copy(fl.normal)
                g.floorSurface = fl.surface
                g.lastProbeX = g.pos.x
                g.lastProbeZ = g.pos.z
              }
            }
            if (landed) {
              g.pos.y = g.floorY + 0.04
              g.vel.y = Math.abs(g.vel.y) * 0.34
              g.vel.x *= 0.56
              g.vel.z *= 0.56
              g.rot.multiplyScalar(0.5)
              g.bounces++
              if (g.isMeat && (g.bounces === 1 || g.bounces === 2)) {
                // Paint clustered instanced micro-spatters on meat gib bounces (zero draw-call bloat, never evicts corpse pools!)
                _poolPos.set(g.pos.x, g.floorY, g.pos.z)
                this.addMicroSpatter(
                  _poolPos,
                  g.floorNormal,
                  g.vel,
                  g.bounces === 1 ? 0.18 + Math.random() * 0.1 : 0.11 + Math.random() * 0.07,
                  false,
                  g.floorSurface,
                )
                if (g.bounces === 1) {
                  for (let k = 0; k < 2; k++) {
                    const a = Math.random() * Math.PI * 2
                    const r = 0.08 + Math.random() * 0.14
                    _poolPos.set(g.pos.x + Math.cos(a) * r, g.floorY, g.pos.z + Math.sin(a) * r)
                    this.addMicroSpatter(
                      _poolPos,
                      g.floorNormal,
                      g.vel,
                      0.085 + Math.random() * 0.06,
                      false,
                      g.floorSurface,
                    )
                  }
                }
              }
            }
          }
          moved = true
        }
        if (g.ttl < 0.7) {
          g.scale.multiplyScalar(Math.max(0.01, 1 - dt * 1.4))
          moved = true
        }
        if (moved) {
          _dummy.position.copy(g.pos)
          _dummy.rotation.copy(g.euler)
          _dummy.scale.copy(g.scale)
          _dummy.updateMatrix()
          this.gibMesh.setMatrixAt(i, _dummy.matrix)
          matDirty = true
        }
        i++
      }
      this.gibMesh.count = this.gibCount
      this.gibMesh.visible = this.gibCount > 0
      if (matDirty) markPrefixDirty(this.gibMesh.instanceMatrix, this.gibCount)
      if (colDirty) markPrefixDirty(this.gibMesh.instanceColor, this.gibCount)
    }

    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i]
      p.ttl -= dt
      if (p.ttl <= 0) {
        this.disposePiece(p)
        this.pieces.splice(i, 1)
        continue
      }
      if (p.bounces < 5) {
        const prevY = p.root.position.y
        p.root.position.addScaledVector(p.vel, dt)
        p.vel.y -= 18 * dt
        p.root.rotation.x += p.rot.x * dt
        p.root.rotation.y += p.rot.y * dt
        p.root.rotation.z += p.rot.z * dt
        if (p.bleeds || p.thermal) {
          p.trailTimer -= dt
          if (p.trailTimer <= 0 && p.bounces < 2) {
            p.trailTimer = p.thermal ? 0.045 : 0.032
            _dripVel.set(
              p.vel.x * 0.25 + (Math.random() - 0.5) * 1.4,
              p.vel.y * 0.25 + (p.thermal ? 0.9 : 0.5),
              p.vel.z * 0.25 + (Math.random() - 0.5) * 1.4,
            )
            this.spawnDrop(
              p.root.position,
              _dripVel,
              p.thermal ? EMBER_HOT : BLOOD_FRESH,
              0.42,
              p.thermal ? 0.015 : 0.012,
              !p.thermal,
              !!p.thermal,
              !p.thermal,
            )
          }
        }
        if (
          this.envProbe &&
          Math.hypot(p.root.position.x - p.lastProbeX, p.root.position.z - p.lastProbeZ) > 0.85
        ) {
          const fl = this.envProbe.findFloor(
            p.root.position.x,
            p.root.position.y + 0.4,
            p.root.position.z,
            16.0,
          )
          if (fl) {
            p.floorY = fl.point.y
            p.floorNormal.copy(fl.normal)
            p.floorSurface = fl.surface
          }
          p.lastProbeX = p.root.position.x
          p.lastProbeZ = p.root.position.z
        }
        if (p.root.position.y <= p.floorY + p.radius) {
          let landed = true
          if (this.envProbe) {
            const probeY = Math.max(p.root.position.y + 0.22, Math.min(prevY + 0.15, p.floorY + 0.45))
            const fl = this.envProbe.findFloor(p.root.position.x, probeY, p.root.position.z, 16.0)
            if (!fl) {
              if (p.root.position.y < -25) {
                this.disposePiece(p)
                this.pieces.splice(i, 1)
                continue
              }
              p.floorY = p.root.position.y - 16.0
              p.lastProbeX = p.root.position.x
              p.lastProbeZ = p.root.position.z
              landed = false
            } else if (fl.point.y < p.root.position.y - p.radius - 0.03) {
              p.floorY = fl.point.y
              p.floorNormal.copy(fl.normal)
              p.floorSurface = fl.surface
              p.lastProbeX = p.root.position.x
              p.lastProbeZ = p.root.position.z
              landed = false
            } else {
              p.floorY = fl.point.y
              p.floorNormal.copy(fl.normal)
              p.floorSurface = fl.surface
              p.lastProbeX = p.root.position.x
              p.lastProbeZ = p.root.position.z
            }
          }
          if (landed) {
            p.root.position.y = p.floorY + p.radius
            p.vel.y = Math.abs(p.vel.y) * 0.32
            p.vel.x *= 0.52
            p.vel.z *= 0.52
            p.rot.multiplyScalar(0.45)
            p.bounces++
            if (p.bleeds && (p.bounces === 1 || p.bounces === 2)) {
              _poolPos.set(p.root.position.x, p.floorY, p.root.position.z)
              this.addPool(_poolPos, p.bounces === 1 ? 0.92 : 0.62, p.floorNormal, false, false, {
                surface: p.floorSurface,
                slowBleed: p.bounces === 2,
                priority: p.bounces === 1 ? 2 : 1,
                style: p.bounces === 1 && p.vel.lengthSq() > 4 ? 'smear' : 'pool',
                dir: p.vel,
              })
            } else if (p.thermal && p.bounces === 1) {
              _poolPos.set(p.root.position.x, p.floorY, p.root.position.z)
              this.addPool(_poolPos, 0.54, p.floorNormal, true, false, {
                surface: p.floorSurface,
                priority: 1,
              })
            }
          }
        }
      }
    }

    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i]
      p.age += dt
      if (
        (p.parent !== this.scene && !this.isSpurtTargetLive(p.parent)) ||
        (Number.isFinite(p.maxAge) && p.age >= p.maxAge)
      ) {
        p.parent.remove(p.mesh)
        p.mat.dispose()
        if (p.ownedGeo) p.mesh.geometry.dispose()
        this.pools.splice(i, 1)
        continue
      }
      const fading = Number.isFinite(p.maxAge) && p.age > p.maxAge - 3.0
      if (p.settled && !fading) continue
      if (p.uniforms) {
        // Fluid blood pool / wall splatter: organic FBM capillary creeping + animated downward gravity wall drips!
        if (!p.isWall && p.uniforms.uFlow.value < 1.0) {
          const grow = Math.min(1, p.age * p.flowRate)
          const ease = 1 - Math.pow(1 - grow, 2.4)
          const startFlow = p.slowBleed ? 0.12 : 0.26
          p.uniforms.uFlow.value = Math.min(1, startFlow + (1 - startFlow) * ease)
        }
        if (p.isWall && p.uniforms.uDrip.value < 1.0) {
          const dripGrow = Math.min(1, p.age * p.dripRate)
          p.uniforms.uDrip.value = Math.min(1, 0.04 + 0.96 * (1 - Math.pow(1 - dripGrow, 1.85)))
        }
        // Gradual differential coagulation: sand absorbs faster, concrete/metal hold wet arterial gloss longer.
        // Anti-coagulated hyper-thinned blood (SR-01 Oracle) NEVER clots (uCoag stays 0, permanently mirror-wet!).
        const isSand = p.surface === 'sand'
        const isMetal = p.surface === 'metal'
        if (p.nonClotting) {
          p.uniforms.uCoag.value = 0
          p.mat.roughness = isSand ? 0.24 : isMetal ? 0.055 : 0.07
          p.mat.clearcoat = isSand ? 0.42 : isMetal ? 0.94 : 0.88
          p.mat.clearcoatRoughness = isSand ? 0.14 : 0.035
          p.mat.envMapIntensity = isSand ? 0.22 : p.isWall ? 0.32 : 0.28
          p.uniforms.uFade.value = fading ? Math.max(0, (p.maxAge - p.age) / 3.0) : 1.0
          if (p.uniforms.uFlow.value >= 1.0 && p.uniforms.uDrip.value >= 1.0 && !fading) {
            p.settled = true
          }
        } else {
          const coagDur = isSand ? 14.0 : p.slowBleed ? 24.0 : p.isWall ? 16.0 : 18.0
          const coagT = Math.min(1, p.age / coagDur)
          p.uniforms.uCoag.value = coagT
          // Keep physical material properties aligned for reflections & tests (never milky fog, always >= 0.20 clearcoat!)
          p.mat.roughness = isSand ? 0.36 + coagT * 0.52 : (isMetal ? 0.065 : 0.09) + coagT * 0.44
          p.mat.clearcoat = isSand
            ? Math.max(0.2, 0.28 - coagT * 0.08)
            : Math.max(0.24, (isMetal ? 0.9 : 0.82) - coagT * 0.56)
          p.mat.clearcoatRoughness = (isSand ? 0.22 : 0.05) + coagT * 0.18
          p.mat.envMapIntensity = (isSand ? 0.12 : p.isWall ? 0.26 : 0.22) - coagT * (isSand ? 0.06 : 0.1)
          p.uniforms.uFade.value = fading ? Math.max(0, (p.maxAge - p.age) / 3.0) : 1.0
          if (coagT >= 1.0 && p.uniforms.uFlow.value >= 1.0 && p.uniforms.uDrip.value >= 1.0 && !fading) {
            p.settled = true
          }
        }
      } else {
        // Thermal scorch / electric char decal expansion & cooling (skip scale animation on 3D projected meshes)
        if (!p.isWall && !p.ownedGeo) {
          const grow = Math.min(1, p.age * 2.1)
          const ease = 1 - (1 - grow) ** 3
          p.mesh.scale.set(0.22 + (p.targetScaleX - 0.22) * ease, 0.22 + (p.targetScaleY - 0.22) * ease, 1)
        }
        const clotT = Math.min(1, p.age / (p.thermal ? 0.95 : 0.85))
        if (p.thermal) {
          p.mat.color.copy(emberCol).lerp(charCol, clotT)
          p.mat.emissiveIntensity = Math.max(0, 1.6 * (1 - clotT) * (1 - clotT))
        } else if (p.electric) {
          p.mat.color.copy(arcCol).lerp(charCol, clotT)
          p.mat.emissiveIntensity = Math.max(0, 1.4 * (1 - clotT) * (0.6 + 0.4 * Math.sin(p.age * 42)))
        }
        if (fading) p.mat.opacity = 0.9 * Math.max(0, (p.maxAge - p.age) / 3.0)
        if (clotT >= 1.0 && p.age >= 0.6 && !fading) p.settled = true
      }
    }

    // Update weapon-specific on-body wound cooling: animated downward blood rivulets + clotting, or thermal/arc cooling!
    for (let wi = this.coolingWounds.length - 1; wi >= 0; wi--) {
      const w = this.coolingWounds[wi]
      w.age += dt
      let allDone = true
      for (const tr of w.tracks) {
        if (tr.done) continue
        const c = tr.cooling
        if (c.mode === 'static') {
          tr.done = true
          continue
        }
        if (w.age >= c.duration) {
          const cooled = this.getCooledWoundMat(tr.kind)
          for (const m of tr.meshes) {
            m.material = cooled
            m.userData.sharedWoundMat = true
          }
          if (tr.owned) {
            tr.mat.dispose()
            tr.owned = false
          }
          tr.mat = cooled
          tr.done = true
          continue
        }
        allDone = false
        const t = w.age / c.duration
        if (c.mode === 'blood') {
          if (tr.ageUniform) tr.ageUniform.value = t
          _colorA.setHex(c.startColor)
          _colorB.setHex(c.endColor)
          tr.mat.color.copy(_colorA).lerp(_colorB, t)
          tr.mat.roughness = c.roughStart + (c.roughEnd - c.roughStart) * t
          if (tr.mat instanceof T.MeshPhysicalMaterial) {
            tr.mat.clearcoat = Math.max(0.18, 1.0 - t * 0.82)
            tr.mat.clearcoatRoughness = 0.03 + t * 0.16
            tr.mat.envMapIntensity = 0.85 - t * 0.22
          }
        } else {
          // Thermal / Railgun / Arc cooling curve
          _colorA.setHex(c.startColor)
          _colorB.setHex(c.endColor)
          tr.mat.color.copy(_colorA).lerp(_colorB, Math.min(1, t * 1.15))
          tr.mat.roughness = c.roughStart + (c.roughEnd - c.roughStart) * t
          if (c.emissivePeak > 0) {
            const coolCurve = (1 - t) * (1 - t)
            if (c.emissiveMid !== undefined) {
              _colorA.setHex(c.emissiveStart)
              _colorB.setHex(c.emissiveMid)
              const shift = c.mode === 'railgun' ? Math.min(1, t * 2.1) : Math.min(1, t * 1.4)
              tr.mat.emissive.copy(_colorA).lerp(_colorB, shift)
            }
            const flick = c.flicker
              ? 0.52 + 0.48 * Math.abs(Math.sin(w.age * 46 + w.seed) * Math.cos(w.age * 79))
              : 1
            tr.mat.emissiveIntensity = Math.max(0, c.emissivePeak * coolCurve * flick)
          }
        }
      }
      if (allDone) {
        const last = this.coolingWounds.length - 1
        if (wi !== last) this.coolingWounds[wi] = this.coolingWounds[last]
        this.coolingWounds.pop()
      }
    }

    // Cool molten cauterized stumps & railgun blown-open chest interiors smoothly into blackened char!
    for (let i = this.thermalStumps.length - 1; i >= 0; i--) {
      const ts = this.thermalStumps[i]
      if (ts.mesh.material !== ts.mat) {
        ts.mat.dispose()
        this.thermalStumps.splice(i, 1)
        continue
      }
      ts.age = Math.min(ts.duration, ts.age + dt)
      if (ts.age >= ts.duration) {
        ts.mesh.material = this.getCooledStumpMat(ts.mode)
        ts.mat.dispose()
        this.cooledStumpMeshes.add(ts.mesh)
        this.thermalStumps.splice(i, 1)
        continue
      }
      const t = ts.age / ts.duration
      const cool = (1 - t) * (1 - t)
      if (ts.mode === 'railgun') {
        _colorA.setHex(0x0cf2ff)
        _colorB.setHex(0xff6c12)
        ts.mat.emissive.copy(_colorA).lerp(_colorB, Math.min(1, t * 2.2))
        ts.mat.emissiveIntensity = 2.6 * cool
      } else {
        _colorA.setHex(0xff9a24)
        _colorB.setHex(0xc82a08)
        ts.mat.emissive.copy(_colorA).lerp(_colorB, Math.min(1, t * 1.5))
        ts.mat.emissiveIntensity = 2.8 * cool
      }
      ts.mat.roughness = 0.72 + t * 0.24
    }

    // Pulsing arterial stump jets (or rising thermal ember / ionized railgun / static arc wisps!)
    for (let i = this.spurts.length - 1; i >= 0; i--) {
      const s = this.spurts[i]
      s.ttl -= dt
      if (s.ttl <= 0 || !this.isSpurtTargetLive(s.target)) {
        this.spurts.splice(i, 1)
        continue
      }
      s.timer -= dt
      if (s.timer <= 0) {
        s.timer = s.thermal || s.railgun ? 0.065 : s.electric ? 0.08 : 0.038
        const basePressure = Math.max(0.25, s.ttl / s.maxTtl)
        // Rhythmic cardiac systolic pulse modulation on live arterial bleeding!
        const age = s.maxTtl - s.ttl
        const systolic =
          s.thermal || s.railgun || s.electric
            ? 1
            : 0.48 + 0.52 * Math.pow(Math.max(0, Math.sin(age * 16)), 2)
        const pressure = basePressure * systolic
        s.target.updateWorldMatrix(true, false)
        s.target.getWorldPosition(_spurtPos)
        s.target.getWorldQuaternion(_spurtQuat)
        _spurtDir.copy(s.localDir).applyQuaternion(_spurtQuat).normalize()
        const count = Math.max(1, Math.round((s.thermal || s.railgun ? 2 : 3) * s.intensity * pressure))
        const fl = this.resolveFloor(_spurtPos.x, _spurtPos.y, _spurtPos.z)
        for (let k = 0; k < count; k++) {
          _spurtVel
            .set(
              _spurtDir.x + (Math.random() - 0.5) * 0.42,
              _spurtDir.y + (s.thermal || s.railgun ? 0.75 : 0.34) + Math.random() * 0.42,
              _spurtDir.z + (Math.random() - 0.5) * 0.42,
            )
            .normalize()
            .multiplyScalar((s.thermal || s.railgun ? 1.45 : 2.6 + Math.random() * 3.1) * pressure)
          const isSpark = s.thermal || s.railgun || (s.electric && Math.random() < 0.75)
          const col = s.railgun
            ? k % 2 === 0
              ? ARC_CYAN
              : EMBER_HOT
            : s.thermal
              ? k % 2 === 0
                ? EMBER_HOT
                : CHAR_DARK
              : isSpark
                ? ARC_CYAN
                : basePressure < 0.4
                  ? BLOOD_CLOT
                  : k % 2
                    ? BLOOD_DARK
                    : BLOOD_FRESH
          this.spawnDrop(
            _spurtPos,
            _spurtVel,
            col,
            (s.thermal || s.railgun ? 0.42 : 0.36) + Math.random() * 0.24,
            isSpark ? 0.014 : 0.009 + pressure * 0.009,
            !isSpark,
            isSpark,
            !isSpark && Math.random() < 0.55,
            fl,
          )
          // Rhythmic cohesive liquid arterial jet tendril on systolic peak!
          if (!isSpark && k === 0 && pressure > 0.52) {
            this.spawnStrand(
              _spurtPos,
              _spurtVel,
              BLOOD_FRESH,
              0.36,
              0.0075 + pressure * 0.006,
              0.14 + pressure * 0.14,
              fl,
            )
          }
        }
        // Subtle warm visceral vapor or seared-tissue smoke curl rising off freshly opened stumps!
        if (Math.random() < (s.thermal || s.railgun ? 0.42 : 0.18)) {
          _mistVel.set((Math.random() - 0.5) * 0.45, 0.55 + Math.random() * 0.5, (Math.random() - 0.5) * 0.45)
          this.spawnMist(_spurtPos, _mistVel, {
            color: s.thermal ? 0x261e1a : s.railgun ? 0x70d8ec : 0x7e1418,
            size: s.thermal ? 0.15 : 0.13,
            grow: 0.42,
            life: 0.65,
            opacity: s.thermal ? 0.34 : 0.18,
            drag: 2.2,
            rise: 0.48,
          })
        }
      }
    }
  }

  /**
   * Vaporize / clear all gore artifacts (blood pools, severed limb pieces, gibs, mist, droplets)
   * inside a spherical radius (used by Forever War Nova vaporization & HE craters).
   */
  clearInSphere(center: Vec, radius: number): number {
    const rSq = radius * radius
    let removed = 0

    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i]
      p.mesh.getWorldPosition(_spurtPos)
      if (_spurtPos.distanceToSquared(center) <= rSq) {
        p.parent.remove(p.mesh)
        p.mat.dispose()
        if (p.ownedGeo) p.mesh.geometry.dispose()
        this.pools.splice(i, 1)
        removed++
      }
    }

    const pieceRSq = (radius + 0.55) * (radius + 0.55)
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i]
      if (p.root.position.distanceToSquared(center) <= pieceRSq) {
        this.disposePiece(p)
        this.pieces.splice(i, 1)
        removed++
      }
    }

    if (this.microSpatterCount > 0) {
      let minIdx = this.microSpatterCount
      let maxIdx = -1
      for (let i = 0; i < this.microSpatterCount; i++) {
        const ms = this.microSpatters[i]
        if (ms.age >= ms.maxAge) continue
        if (ms.pos.distanceToSquared(center) <= pieceRSq) {
          ms.age = ms.maxAge
          ms.pos.set(0, -999, 0)
          this.microSpatterWets[i] = 0
          _dummy.position.set(0, -999, 0)
          _dummy.quaternion.identity()
          _dummy.scale.set(0, 0, 0)
          _dummy.updateMatrix()
          this.microSpatterMesh.setMatrixAt(i, _dummy.matrix)
          if (i < minIdx) minIdx = i
          if (i > maxIdx) maxIdx = i
          removed++
        }
      }
      if (maxIdx >= minIdx) {
        markRangeDirty(this.microSpatterMesh.instanceMatrix, minIdx, maxIdx, this.microSpatterCount)
        markRangeDirty(this.microSpatterWetAttr, minIdx, maxIdx, this.microSpatterCount)
      }
    }

    for (let i = this.gibs.length - 1; i >= 0; i--) {
      if (i < this.gibCount && this.gibs[i].pos.distanceToSquared(center) <= rSq) {
        this.gibs[i].ttl = 0
        removed++
      }
    }
    for (let i = 0; i < this.dropCount; i++) {
      if (this.drops[i].pos.distanceToSquared(center) <= rSq) {
        this.drops[i].ttl = 0
      }
    }
    for (let i = 0; i < this.strandCount; i++) {
      if (this.strands[i].pos.distanceToSquared(center) <= rSq) {
        this.strands[i].ttl = 0
      }
    }

    return removed
  }

  clear() {
    this.dropCount = 0
    this.dropMesh.count = 0
    this.dropMesh.visible = false
    this.dropMesh.instanceMatrix.clearUpdateRanges()
    this.dropMesh.instanceColor!.clearUpdateRanges()
    this.strandCount = 0
    this.strandMesh.count = 0
    this.strandMesh.visible = false
    this.strandMesh.instanceMatrix.clearUpdateRanges()
    this.strandMesh.instanceColor!.clearUpdateRanges()
    this.sparkDropCount = 0
    this.sparkDropMesh.count = 0
    this.sparkDropMesh.visible = false
    this.sparkDropMesh.instanceMatrix.clearUpdateRanges()
    this.sparkDropMesh.instanceColor!.clearUpdateRanges()
    this.mistCount = 0
    this.mistMesh.count = 0
    this.mistMesh.visible = false
    this.mistMesh.instanceMatrix.clearUpdateRanges()
    this.mistMesh.instanceColor!.clearUpdateRanges()
    this.mistAlphaAttr.clearUpdateRanges()
    this.microSpatterCount = 0
    this.microSpatterCursor = 0
    this.wetMicroIndices.length = 0
    this.wetMicroFlag.fill(0)
    this.microSpatterMesh.count = 0
    this.microSpatterMesh.visible = false
    this.microSpatterMesh.instanceMatrix.clearUpdateRanges()
    this.microSpatterMesh.instanceColor!.clearUpdateRanges()
    this.microSpatterTileAttr.clearUpdateRanges()
    this.microSpatterWetAttr.clearUpdateRanges()
    this.microSpatterSurfaceAttr.clearUpdateRanges()
    for (let i = 0; i < MAX_MICRO_SPATTERS; i++) {
      this.microSpatters[i].age = 99
      this.microSpatterWets[i] = 0
      this.microSpatterSurfaces[i] = 0
    }
    this.gibCount = 0
    this.gibMesh.count = 0
    this.gibMesh.visible = false
    this.gibMesh.instanceMatrix.clearUpdateRanges()
    this.gibMesh.instanceColor!.clearUpdateRanges()
    for (const p of this.pieces) this.disposePiece(p)
    this.pieces = []
    for (const p of this.pools) {
      p.parent.remove(p.mesh)
      p.mat.dispose()
      if (p.ownedGeo) p.mesh.geometry.dispose()
    }
    this.pools = []
    for (const w of this.wounds) this.disposeWound(w)
    this.wounds = []
    this.coolingWounds.length = 0
    for (const ts of this.thermalStumps) {
      if (ts.mesh.userData.defaultMat) ts.mesh.material = ts.mesh.userData.defaultMat
      ts.mat.dispose()
    }
    this.thermalStumps = []
    for (const m of this.cooledStumpMeshes) {
      if (m.userData.defaultMat) m.material = m.userData.defaultMat
    }
    this.cooledStumpMeshes.clear()
    this.spurts = []
  }

  /**
   * Pre-build tier-1 gore & wound procedural textures and return lightweight temporary proxy meshes
   * for all dynamic gore materials (`oso-blood-pool-v4`, `oso-blood-wound-v1`, thermal wounds/stumps,
   * gib instanced shadow depth) so the first hit/kill triggers zero texture-gen or shader compile stalls!
   */
  buildPrewarmObjects(): {
    worldGroup: T.Group
    depthGroup: T.Group
    textures: T.Texture[]
    dispose: () => void
  } {
    const textures: T.Texture[] = [mistTexture, getMicroSpatterAtlas()]
    const p0 = (poolVariants[0] ??= buildFluidPoolVariant(POOL_SEEDS[0]))
    const p1 = (poolVariants[1] ??= buildFluidPoolVariant(POOL_SEEDS[1]))
    const w0 = (wallVariants[0] ??= buildWallSplatterVariant(WALL_SEEDS[0]))
    const b0 = (bladeVariants[0] ??= buildBladeSplatterVariant(BLADE_SEEDS[0]))
    const sm = getSmearVariant()
    for (const v of [p0, p1, w0, b0, sm]) {
      textures.push(v.map, v.normalMap, v.dataMap)
    }
    textures.push(...prewarmWoundTextures(CORE_WOUND_KINDS))

    const worldGroup = new T.Group()
    const depthGroup = new T.Group()

    if (!this.pinnedPrewarmMats) {
      // 1. Static world fluid blood pool (oso-blood-pool-v4 + carve discard)
      const staticPool = createBloodPoolMaterial(p0, false, 'concrete')
      if (this.carveUniforms) injectCarveDiscardOnly(staticPool.mat, this.carveUniforms, -0.005)

      // 2. Dynamic-prop fluid blood pool (oso-blood-pool-v4 without carve discard)
      const dynPool = createBloodPoolMaterial(p0, true, 'concrete')

      // 3. Static thermal/arc scorch pool (MeshPhysicalMaterial + carve discard)
      const thermalPoolMat = new T.MeshPhysicalMaterial({
        map: p0.map,
        normalMap: null,
        color: EMBER_HOT,
        emissive: EMBER_HOT,
        emissiveIntensity: 1.6,
        roughness: 0.85,
        metalness: 0.05,
        clearcoat: 0.0,
        envMapIntensity: 0.5,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
      if (this.carveUniforms) injectCarveDiscardOnly(thermalPoolMat, this.carveUniforms, -0.005)

      // 4. Active blood wound (MeshPhysicalMaterial + oso-blood-wound-v1)
      const bloodWound = makeWoundMaterial('bullet_small')

      // 5. Active energy/thermal wound (MeshStandardMaterial + emissiveMap + normalMap + roughnessMap)
      const energyWound = makeWoundMaterial('railgun')

      // 6. Active glowing thermal stump
      const glowingStumpMat = new T.MeshStandardMaterial({
        color: 0x201815,
        emissive: 0xff8c1c,
        emissiveIntensity: 2.8,
        roughness: 0.72,
        metalness: 0.08,
        envMapIntensity: 0.65,
      })

      // 7. Instanced shadow depth material for gibMesh (WebGLShadowMap flips FrontSide -> BackSide!)
      const instDepthMat = new T.MeshDepthMaterial({
        depthPacking: T.RGBADepthPacking,
        side: T.BackSide,
      })

      this.pinnedPrewarmMats = [
        staticPool.mat,
        dynPool.mat,
        thermalPoolMat,
        bloodWound.mat,
        energyWound.mat,
        glowingStumpMat,
        instDepthMat,
      ]
    }

    const [
      staticPoolMat,
      dynPoolMat,
      thermalPoolMat,
      bloodWoundMat,
      energyWoundMat,
      glowingStumpMat,
      instDepthMat,
    ] = this.pinnedPrewarmMats

    for (const mat of [staticPoolMat, dynPoolMat, thermalPoolMat]) {
      const m = new T.Mesh(this.poolGeo, mat)
      m.castShadow = m.receiveShadow = false
      worldGroup.add(m)
    }
    for (const mat of [bloodWoundMat, energyWoundMat, this.getCooledWoundMat('bullet_small')]) {
      const m = new T.Mesh(this.woundGeo, mat)
      m.castShadow = m.receiveShadow = false
      worldGroup.add(m)
    }
    worldGroup.add(
      new T.Mesh(this.chunkGeo, glowingStumpMat),
      new T.Mesh(this.chunkGeo, this.getCooledStumpMat('thermal')),
      new T.Mesh(this.chunkGeo, this.lambert(BLOOD_DARK)),
    )

    const instDepthProxy = new T.InstancedMesh(this.chunkGeo, instDepthMat, 1)
    instDepthProxy.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3), 3)
    depthGroup.add(instDepthProxy)

    return {
      worldGroup,
      depthGroup,
      textures,
      dispose: () => {},
    }
  }

  /**
   * Stagger remaining secondary gore variants (pool[2..3], wall[1..3], blade[1..2]) and remaining wound texture
   * sets across background idle ticks so subsequent kills & weapon switches never stall a combat frame.
   */
  startIdleTexturePrewarm(onTextures?: (textures: T.Texture[]) => void) {
    idleGoreEnabled = true
    idleGoreTextureUpload = onTextures ?? null
    for (let i = 2; i < POOL_SEEDS.length; i++) {
      if (!poolVariants[i]) {
        const idx = i
        enqueueIdleGoreTask(`pool:${idx}`, () => {
          if (poolVariants[idx]) return []
          const built = buildFluidPoolVariant(POOL_SEEDS[idx])
          poolVariants[idx] = built
          return [built.map, built.normalMap, built.dataMap]
        })
      }
    }
    for (let i = 1; i < WALL_SEEDS.length; i++) {
      if (!wallVariants[i]) {
        const idx = i
        enqueueIdleGoreTask(`wall:${idx}`, () => {
          if (wallVariants[idx]) return []
          const built = buildWallSplatterVariant(WALL_SEEDS[idx])
          wallVariants[idx] = built
          return [built.map, built.normalMap, built.dataMap]
        })
      }
    }
    for (let i = 1; i < BLADE_SEEDS.length; i++) {
      if (!bladeVariants[i]) {
        const idx = i
        enqueueIdleGoreTask(`blade:${idx}`, () => {
          if (bladeVariants[idx]) return []
          const built = buildBladeSplatterVariant(BLADE_SEEDS[idx])
          bladeVariants[idx] = built
          return [built.map, built.normalMap, built.dataMap]
        })
      }
    }
    for (let i = 0; i < ALL_WOUND_KINDS.length; i++) {
      const kind = ALL_WOUND_KINDS[i]
      if (!hasWoundTextureSet(kind)) {
        enqueueIdleGoreTask(`wound:${kind}`, () =>
          hasWoundTextureSet(kind) ? [] : prewarmWoundTextures([kind]),
        )
      }
    }
  }
}
