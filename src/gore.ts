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
import { getWoundTextureSet, type WoundCoolingSpec, type WoundKind } from './impacts'

const BLOOD_FRESH = 0xa40910
const BLOOD_DARK = 0x560509
const BLOOD_CLOT = 0x2e0508
const EMBER_HOT = 0xff8a24
const EMBER_BRIGHT = 0xffe06e
const CHAR_DARK = 0x1a1513
const BONE = 0xd6c7ae
const ARMOR_OLIVE = 0x525849
const ARMOR_TAN = 0x8f7c5e
const ARC_CYAN = 0x4df4ff
const ARC_WHITE = 0xdcfbff

const MAX_DROPS = 480
const MAX_STRANDS = 160
const MAX_SPARK_DROPS = 180
const MAX_MIST = 112
const MAX_GIBS = 88
const MAX_WOUNDS = 96
const MAX_MICRO_SPATTERS = 360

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
  uDataMap: { value: T.DataTexture }
}

type BloodPool = {
  mesh: T.Mesh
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
  flowRate: number
  dripRate: number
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
function shadeBeerLambertCanvas(canvas: HTMLCanvasElement, thicknessScale = 1) {
  const ctx = canvas.getContext('2d')!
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
      for (const lb of lobes) {
        const dx = wu - lb.x
        const dy = wv - lb.y
        const ca = Math.cos(lb.ang)
        const sa = Math.sin(lb.ang)
        const lx = (dx * ca + dy * sa) / lb.rx
        const ly = (-dx * sa + dy * ca) / lb.ry
        const d = 1 - Math.hypot(lx, ly)
        const vLobe = d * lb.w
        if (vLobe > bestVal) bestVal = vLobe
      }
      const signed = bestVal + fineFinger
      const idx = y * nSize + x
      if (signed > -0.055) {
        // Crisp surface-tension meniscus ramp at puddle edge + porous capillary fringe
        const a = Math.max(0, Math.min(1, (signed + 0.055) / 0.115))
        const thick = Math.max(0, Math.min(1, Math.pow(Math.max(0, signed + 0.02) / 0.58, 0.58)))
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
  const ctx = canvas.getContext('2d')!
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
  const sCtx = satCanvas.getContext('2d')!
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
  const ctx = canvas.getContext('2d')!

  // Dedicated 256px drip-progress buffer: 0 = instant burst/streaks, 16..250 = gravity rivulet progress!
  const dripCanvas = document.createElement('canvas')
  dripCanvas.width = nSize
  dripCanvas.height = nSize
  const dCtx = dripCanvas.getContext('2d')!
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

  shadeBeerLambertCanvas(canvas, 1.04)

  const fullImg = ctx.getImageData(0, 0, size, size).data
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
  const ctx = canvas.getContext('2d')!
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

  shadeBeerLambertCanvas(canvas, 0.96)

  const img = ctx.getImageData(0, 0, size, size).data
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
  const ctx = canvas.getContext('2d')!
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

  shadeBeerLambertCanvas(canvas, 0.88)

  const img = ctx.getImageData(0, 0, size, size).data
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
  const ctx = canvas.getContext('2d')!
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

const POOL_SEEDS = [8813, 4177, 9203] as const
const WALL_SEEDS = [5527, 2791, 7433] as const
const BLADE_SEEDS = [3109, 6197] as const
const poolVariants: (FluidDecalVariant | undefined)[] = []
const wallVariants: (FluidDecalVariant | undefined)[] = []
const bladeVariants: (FluidDecalVariant | undefined)[] = []
let smearVariantCache: FluidDecalVariant | null = null
let microSpatterAtlasCache: T.CanvasTexture | null = null

function getPoolVariant(idx: number): FluidDecalVariant {
  const i = idx % POOL_SEEDS.length
  return (poolVariants[i] ??= buildFluidPoolVariant(POOL_SEEDS[i]))
}
function getWallVariant(idx: number): FluidDecalVariant {
  const i = idx % WALL_SEEDS.length
  return (wallVariants[i] ??= buildWallSplatterVariant(WALL_SEEDS[i]))
}
function getBladeVariant(idx: number): FluidDecalVariant {
  const i = idx % BLADE_SEEDS.length
  return (bladeVariants[i] ??= buildBladeSplatterVariant(BLADE_SEEDS[i]))
}
function getSmearVariant(): FluidDecalVariant {
  return (smearVariantCache ??= buildSmearVariant(4909))
}
function getMicroSpatterAtlas(): T.CanvasTexture {
  return (microSpatterAtlasCache ??= buildMicroSpatterAtlas())
}

/**
 * Physically-based creeping blood pool & animated gravity wall-drip shader!
 * - Organic FBM capillary expansion without sliding/zooming stickers
 * - Live gravity-driven wall rivulets with raised glossy advancing meniscus tear beads
 * - True Beer-Lambert hemoglobin absorption (deep venous cherry core -> bright ruby edge, NEVER pitch black!)
 * - Differential edge-first coagulation + calibrated blood IOR 1.36 clearcoat (NEVER milky pink sky haze!)
 */
function createBloodPoolMaterial(
  variant: FluidDecalVariant,
  isWall: boolean,
): { mat: T.MeshPhysicalMaterial; uniforms: BloodPoolUniforms } {
  const uniforms: BloodPoolUniforms = {
    uFlow: { value: isWall ? 1.0 : 0.08 },
    uDrip: { value: isWall ? 0.0 : 1.0 },
    uCoag: { value: 0.0 },
    uFade: { value: 1.0 },
    uSeed: { value: Math.random() * 100 },
    uIsWall: { value: isWall ? 1.0 : 0.0 },
    uDataMap: { value: variant.dataMap },
  }

  const mat = new T.MeshPhysicalMaterial({
    map: variant.map,
    normalMap: variant.normalMap,
    normalScale: new T.Vector2(isWall ? 0.85 : 0.95, isWall ? 0.85 : 0.95),
    clearcoatNormalMap: variant.normalMap,
    clearcoatNormalScale: new T.Vector2(isWall ? 0.75 : 0.85, isWall ? 0.75 : 0.85),
    color: 0xffffff,
    roughness: 0.08,
    metalness: 0.0,
    ior: 1.35,
    specularIntensity: isWall ? 0.58 : 0.52,
    clearcoat: 0.92,
    clearcoatRoughness: 0.045,
    envMapIntensity: isWall ? 0.42 : 0.34,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })

  mat.customProgramCacheKey = () => (isSoftwareRenderMode() ? '' : 'oso-blood-pool-v2')
  mat.onBeforeCompile = (shader) => {
    if (isSoftwareRenderMode()) return
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBloodWorldPos;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vBloodWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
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
        varying vec3 vBloodWorldPos;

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

          // World-space surface micro-porosity (bonds blood edges organically into sand & concrete grain!)
          vec2 surfCoord = uIsWall > 0.5 ? vec2(vBloodWorldPos.x + vBloodWorldPos.z, vBloodWorldPos.y) : vBloodWorldPos.xz;
          float pore = bloodNoise2(surfCoord * 24.0 + uSeed) * 0.65 + bloodNoise2(surfCoord * 62.0 - uSeed) * 0.35;

          float reveal = 1.0;
          float activeBead = 0.0;
          if (uIsWall > 0.5) {
            // Core burst + velocity streaks appear immediately (bThird < 0.04); gravity rivulets trickle down over time!
            if (bThird > 0.04) {
              float dripFront = uDrip + (pore - 0.5) * 0.03;
              reveal = smoothstep(bThird - 0.035, bThird + 0.015, dripFront);
              // Plump glistening wet tear bead right at the descending rivulet tip!
              activeBead = exp(-pow((bThird - dripFront + 0.025) / 0.045, 2.0)) * reveal;
            }
          } else {
            // Floor pools: impact satellites (bFlowOrder < 0.02) hit immediately; central puddle creeps along channels!
            if (bFlowOrder > 0.02) {
              float front = uFlow + (pore - 0.5) * 0.055;
              reveal = smoothstep(bFlowOrder - 0.075, bFlowOrder + 0.035, front);
              activeBead = exp(-pow((bFlowOrder - front + 0.03) / 0.055, 2.0)) * reveal * (1.0 - smoothstep(0.88, 1.0, uFlow));
            }
          }

          float effMask = clamp(bMask * reveal, 0.0, 1.0);
          // Break up ultra-thin fringe slightly along concrete/sand micro-pores
          float porousCut = smoothstep(0.06, 0.24, effMask + (pore - 0.5) * 0.14);
          if (porousCut * uFade < 0.012) discard;

          float effThick = clamp(bThick * reveal + activeBead * 0.38, 0.0, 1.0);
          float edgePriority = uIsWall > 0.5 ? (1.0 - effThick) : bThird;
          // Differential edge-first coagulation: thin rims dry & darken first while deep core stays wet!
          float localCoag = clamp(uCoag * mix(0.45, 1.35, edgePriority) - effThick * 0.25, 0.0, 1.0);

          // Linear-space Beer-Lambert hemoglobin RGB: rich deep glossy arterial/venous crimson (NEVER bright paint-red or chocolate brown!)
          vec3 freshRim = vec3(0.115, 0.0020, 0.0028);
          vec3 freshMid = vec3(0.155, 0.0024, 0.0035);
          vec3 freshCore = vec3(0.048, 0.0009, 0.0014);
          vec3 freshRgb = effThick < 0.36
            ? mix(freshRim, freshMid, effThick / 0.36)
            : mix(freshMid, freshCore, (effThick - 0.36) / 0.64);

          // Oxidized dried arterial oxblood (authentic dark dried crimson-maroon, ZERO muddy brown or black soot!)
          vec3 dryEdge = vec3(0.068, 0.0022, 0.0028);
          vec3 dryCore = vec3(0.034, 0.0010, 0.0015);
          vec3 dryRgb = mix(dryEdge, dryCore, smoothstep(0.15, 0.85, effThick));

          vec3 bloodRgb = mix(freshRgb, dryRgb, localCoag);
          // Subtle porous wet-soak darkening along outer capillary perimeter (blends seamlessly into sand & concrete!)
          float soakRing = smoothstep(0.04, 0.28, effMask) * (1.0 - smoothstep(0.28, 0.65, effMask));
          bloodRgb *= mix(1.0, 0.68, soakRing * (0.55 + 0.45 * pore));

          // Alpha: glossy thick liquid is near-opaque; capillary soak fringe blends cleanly over sand/concrete!
          float liquidAlpha = smoothstep(0.26, 0.66, effMask);
          float finalAlpha = clamp(mix(porousCut * 0.58, 0.96, liquidAlpha) * uFade, 0.0, 0.97);
          diffuseColor = vec4(bloodRgb, finalAlpha);
          float bloodWetness = clamp((1.0 - localCoag) * mix(0.22, 1.0, liquidAlpha) + activeBead * 0.38, 0.0, 1.0);
          float bloodMeniscus = smoothstep(0.28, 0.62, effMask) * (1.0 - smoothstep(0.62, 0.9, effMask)) + activeBead * 0.55;
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.72, 0.075, bloodWetness) + (pore - 0.5) * 0.05 * (1.0 - bloodWetness);`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          // Crisp mirror-sharp clearcoat ONLY on thick interior liquid (kills white edge halo & milky lilac sky fog!)
          float interiorWet = smoothstep(0.38, 0.78, effMask);
          material.clearcoat = mix(0.04, 0.86, bloodWetness) * interiorWet;
          material.clearcoatRoughness = mix(0.24, 0.042, bloodWetness);
          material.clearcoatF0 = vec3(0.022);
        #endif`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Subtle sunlit crimson rim gleam on raised wet liquid meniscus & advancing drip tips!
        float bNdv = clamp(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0, 1.0);
        float rimSparkle = pow(1.0 - bNdv, 3.6) * bloodWetness * (0.18 + bloodMeniscus * 0.48) * smoothstep(0.35, 0.72, effMask);
        reflectedLight.indirectSpecular += vec3(0.16, 0.015, 0.018) * rimSparkle;`,
      )
  }

  return { mat, uniforms }
}

/** Instanced micro-spatter material with per-instance UV atlas tile + live wet-to-dried coagulation! */
function createMicroSpatterMaterial() {
  const mat = new T.MeshPhysicalMaterial({
    map: getMicroSpatterAtlas(),
    color: 0xffffff,
    roughness: 0.08,
    metalness: 0.01,
    ior: 1.36,
    clearcoat: 0.92,
    clearcoatRoughness: 0.03,
    envMapIntensity: 0.48,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  })
  mat.customProgramCacheKey = () => 'oso-micro-spatter-v1'
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aTile;
        attribute float aWet;
        varying vec2 vSpatterUv;
        varying float vSpatterWet;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vSpatterUv = aTile.xy + uv * aTile.zw;
        vSpatterWet = aWet;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vSpatterUv;
        varying float vSpatterWet;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 sp = texture2D(map, vSpatterUv);
          if (sp.a < 0.04) discard;
          // Shift smoothly from fresh glossy crimson to oxidized dark oxblood as droplet dries
          vec3 freshColS = sp.rgb * vec3(0.95, 0.72, 0.72);
          vec3 dryColS = sp.rgb * vec3(0.48, 0.42, 0.42);
          diffuseColor.rgb *= mix(dryColS, freshColS, vSpatterWet);
          diffuseColor.a *= sp.a;
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.72, 0.06, vSpatterWet);`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat = mix(0.05, 0.9, vSpatterWet);
          material.clearcoatRoughness = mix(0.22, 0.03, vSpatterWet);
          material.clearcoatF0 = vec3(0.025);
        #endif`,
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
  private microSpatterTiles = new Float32Array(MAX_MICRO_SPATTERS * 4)
  private microSpatterWets = new Float32Array(MAX_MICRO_SPATTERS)
  private microSpatterTileAttr: T.InstancedBufferAttribute
  private microSpatterWetAttr: T.InstancedBufferAttribute
  private gibs: Gib[] = []
  private gibCount = 0
  private pieces: SeveredPiece[] = []
  private pools: BloodPool[] = []
  private poolVariantIdx = 0
  private wallVariantIdx = 0
  private bladeVariantIdx = 0
  private wounds: BodyWound[] = []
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
    this.microSpatterGeo.setAttribute('aTile', this.microSpatterTileAttr)
    this.microSpatterGeo.setAttribute('aWet', this.microSpatterWetAttr)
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

  /** Stamp a crisp pooled wet micro-spatter droplet onto a floor or wall surface (1 draw call!) */
  addMicroSpatter(pos: Vec, normal: Vec, dir?: Vec | null, scale = 0.11, isWall = false) {
    const idx = this.microSpatterCursor
    this.microSpatterCursor = (this.microSpatterCursor + 1) % MAX_MICRO_SPATTERS
    if (this.microSpatterCount < MAX_MICRO_SPATTERS) this.microSpatterCount++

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

    const s = this.microSpatters[idx]
    s.pos.copy(pos)
    s.age = 0
    s.maxAge = 18 + Math.random() * 8
    s.wetDur = 2.6 + Math.random() * 2.4

    _dummy.position.copy(pos)
    if (isWall) {
      _dummy.position.addScaledVector(normal, 0.02 + (idx % 16) * 0.0002)
      buildWoundQuaternion(normal, _dummy.quaternion, null, true)
    } else {
      _dummy.position.y = Math.max(0.017, pos.y) + (idx % 24) * 0.00012
      _dummy.rotation.set(
        -Math.PI / 2,
        0,
        dir && speedH > 0.4 ? Math.atan2(dir.x, dir.z) : Math.random() * Math.PI * 2,
      )
    }
    const elong = speedH > 1.8 ? Math.min(2.15, 1.0 + speedH * 0.14) : 0.85 + Math.random() * 0.35
    _dummy.scale.set(scale * (0.75 + Math.random() * 0.45), scale * elong, 1)
    _dummy.updateMatrix()
    this.microSpatterMesh.setMatrixAt(idx, _dummy.matrix)
    const shade = 0.82 + Math.random() * 0.3
    _color.setRGB(shade, shade * 0.92, shade * 0.92)
    this.microSpatterMesh.setColorAt(idx, _color)

    markRangeDirty(this.microSpatterMesh.instanceMatrix, idx, idx, this.microSpatterCount)
    markRangeDirty(this.microSpatterMesh.instanceColor, idx, idx, this.microSpatterCount)
    markRangeDirty(this.microSpatterTileAttr, idx, idx, this.microSpatterCount)
    markRangeDirty(this.microSpatterWetAttr, idx, idx, this.microSpatterCount)
    this.microSpatterMesh.count = this.microSpatterCount
    this.microSpatterMesh.visible = true
  }

  /** Spawn a glistening cohesive sinuous Plateau-Rayleigh arterial liquid tendril streaking along velocity */
  private spawnStrand(pos: Vec, vel: Vec, color: number, ttl: number, radius: number, length: number) {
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

  private spawnGib(pos: Vec, vel: Vec, color: number, scale: number, isMeat: boolean, flatShard = false) {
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
    const g = this.gibs[idx]
    g.ttl = 7.5 + Math.random() * 4
    g.bounces = 0
    g.color = color
    g.isMeat = isMeat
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
  ) {
    const baseDir = dir.clone().normalize()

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
        this.spawnDrop(pos, vel, col, 0.24 + Math.random() * 0.2, 0.022, false, true)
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
        this.spawnDrop(pos, vel, col, 0.26 + Math.random() * 0.3, 0.02 + Math.random() * 0.016, false, true)
      }
      return
    }

    const mult =
      style === 'heavy' || style === 'railgun'
        ? 1.35
        : style === 'shotgun'
          ? 1.18
          : style === 'pinhole'
            ? 0.62
            : 1
    const n = Math.min(
      54,
      Math.max(style === 'pinhole' ? 4 : 6, Math.round((lethal ? 26 : 13) * intensity * mult)),
    )
    const tan = slashTangent && slashTangent.lengthSq() > 1e-6 ? slashTangent.clone().normalize() : null

    for (let i = 0; i < n; i++) {
      let vel: Vec
      if (style === 'blade' && tan) {
        // Directional arterial ribbon fanning along the Katana / Monoblade cut plane!
        const arc = (i / Math.max(1, n - 1) - 0.5) * 2
        vel = tan
          .clone()
          .multiplyScalar(arc * 4.8)
          .addScaledVector(baseDir, 2.2 + Math.random() * 2.4)
          .add(new V((Math.random() - 0.5) * 0.5, 1.2 + Math.random() * 1.8, (Math.random() - 0.5) * 0.5))
      } else {
        const spread =
          style === 'shotgun'
            ? 1.15
            : style === 'heavy' || style === 'railgun'
              ? 0.96
              : style === 'pinhole'
                ? 0.24
                : style === 'ballistic'
                  ? 0.46
                  : lethal
                    ? 0.85
                    : 0.62
        const speedBase =
          style === 'railgun' ? 6.8 : style === 'pinhole' ? 5.2 : style === 'heavy' ? 5.6 : lethal ? 4.4 : 2.9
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
        vel.y += style === 'pinhole' ? 0.5 + Math.random() * 0.9 : 1.3 + Math.random() * 2.1
      }

      const isRailSpark = style === 'railgun' && (i % 3 === 0 || i % 7 === 0)
      const isRailEmber = style === 'railgun' && i % 5 === 0
      const isShrapSmoke = style === 'shrapnel' && i % 3 === 0
      const isSpark = isRailSpark || isRailEmber || (electric && i % 4 === 0)
      const col = isRailSpark
        ? i % 6 === 0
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
      // Realistic multi-scale liquid droplets: mix of fine 7-13mm beads & dramatic 15-26mm arterial globs (NEVER giant crayons!)
      const size = isSpark
        ? 0.015
        : style === 'pinhole'
          ? 0.008 + Math.random() * (lethal ? 0.008 : 0.005)
          : (style === 'heavy' || style === 'railgun' ? 0.014 : 0.01) +
            Math.pow(Math.random(), 1.35) * (lethal ? 0.018 : 0.012)
      this.spawnDrop(
        pos,
        vel,
        col,
        (lethal ? 0.56 : 0.36) + Math.random() * 0.36,
        size,
        !isSpark,
        isSpark,
        !isSpark && !isShrapSmoke && Math.random() < 0.48,
      )
    }

    // Cohesive high-velocity Plateau-Rayleigh beaded arterial liquid tendrils whipping through air!
    const strandCount =
      style === 'pinhole'
        ? 0
        : style === 'heavy' || style === 'railgun' || style === 'shotgun'
          ? Math.min(18, Math.max(5, Math.round((lethal ? 13 : 6) * intensity)))
          : style === 'blade'
            ? Math.min(14, Math.max(5, Math.round((lethal ? 11 : 6) * intensity)))
            : lethal
              ? Math.min(8, Math.max(3, Math.round(5 * intensity)))
              : 3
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
      const rad = 0.0105 + Math.random() * 0.011
      const len = (style === 'blade' ? 0.32 : 0.23) + Math.random() * 0.22
      this.spawnStrand(
        pos,
        sVel,
        i % 3 === 0 ? BLOOD_DARK : BLOOD_FRESH,
        (lethal ? 0.54 : 0.36) + Math.random() * 0.26,
        rad,
        len,
      )
    }

    // Two-stage volumetric arterial aerosol mist: fast directional hydrostatic spray flash + lingering sunlit crimson cloud!
    const mistPuffs =
      style === 'heavy' || style === 'railgun'
        ? lethal
          ? 6
          : 3
        : style === 'shotgun'
          ? lethal
            ? 5
            : 3
          : style === 'pinhole'
            ? 1
            : style === 'blade'
              ? lethal
                ? 4
                : 2
              : lethal
                ? 3
                : 2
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
          this.spawnDrop(pos, vel, ARC_CYAN, 0.3 + Math.random() * 0.18, 0.015, false, true, false)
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
  thermalSpray(pos: Vec, dir: Vec, intensity: number, lethal: boolean, slagScale = 1, slashTangent?: Vec) {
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
      this.spawnDrop(pos, vel, col, (lethal ? 0.45 : 0.28) + Math.random() * 0.3, size, false, true)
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
      this.spawnGib(pos, vel, color, (lethal ? 0.95 : 0.68) * (0.7 + Math.random() * 0.5), false)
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
    if (thermal) {
      this.thermalSpray(neckPos, dir, intensity * 1.6, true)
      for (let i = 0; i < Math.min(10, Math.round(6 * intensity)); i++) {
        const vel = dir
          .clone()
          .normalize()
          .multiplyScalar(3.2 + Math.random() * 3.8)
          .add(new V((Math.random() - 0.5) * 3.5, 2.2 + Math.random() * 3, (Math.random() - 0.5) * 3.5))
        this.spawnGib(neckPos, vel, i % 2 === 0 ? EMBER_HOT : CHAR_DARK, 1.2, false)
      }
      return
    }
    this.spray(neckPos, dir, intensity * 1.55, true, electric, 1, style)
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
      this.spawnGib(neckPos, vel, col, isBoneShard ? 1.15 : 1.28, isMeatChunk, isBoneShard)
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
      this.spawnGib(spawnPos, vel, color, scale, false, true)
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
    this.pieces.push({
      root,
      vel,
      rot,
      ttl: 11,
      trailTimer: 0,
      bounces: 0,
      radius,
      bleeds: !thermal,
      thermal,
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
    root.add(clone)
    this.scene.add(root)

    if (this.pieces.length >= 18) {
      const oldest = this.pieces.shift()!
      this.disposePiece(oldest)
    }
    this.pieces.push({
      root,
      vel: vel.clone(),
      rot: rot.clone(),
      ttl,
      trailTimer: 0,
      bounces: 0,
      radius,
      bleeds: false,
      ownedMats: ownedMats.length ? ownedMats : undefined,
      ownedGeos: ownedGeos.length ? ownedGeos : undefined,
    })
  }

  /**
   * Ground organically-creeping arterial pool, animated gravity-dripping directional wall exit splatter,
   * diagonal blade cast-off arc, or directional blood drag smear (or thermal scorch / electric char!).
   */
  addPool(
    pos: Vec,
    targetScale = 1.15,
    normal?: Vec,
    thermal = false,
    electric = false,
    opts?: {
      bladeTangent?: Vec | null
      slowBleed?: boolean
      style?: 'pool' | 'wall' | 'blade' | 'smear'
      dir?: Vec | null
    },
  ) {
    if (this.pools.length >= 72) {
      const old = this.pools.shift()!
      this.scene.remove(old.mesh)
      old.mat.dispose()
    }
    const isWall = !!normal && Math.abs(normal.y) < 0.7
    const isFluidBlood = !thermal && !electric
    const isBlade =
      isFluidBlood &&
      (opts?.style === 'blade' || (!!opts?.bladeTangent && opts.bladeTangent.lengthSq() > 1e-6))
    const isSmear = isFluidBlood && opts?.style === 'smear'
    const isWallDrip = isFluidBlood && isWall && !isBlade && !isSmear

    const variant: FluidDecalVariant = isBlade
      ? getBladeVariant(this.bladeVariantIdx++)
      : isSmear
        ? getSmearVariant()
        : isWallDrip
          ? getWallVariant(this.wallVariantIdx++)
          : getPoolVariant(this.poolVariantIdx++)

    let mat: T.MeshPhysicalMaterial
    let uniforms: BloodPoolUniforms | undefined
    if (isFluidBlood) {
      const made = createBloodPoolMaterial(variant, isWallDrip)
      mat = made.mat
      uniforms = made.uniforms
      if (isBlade || isSmear) {
        // Blade cast-off & drag smears stamp fully on impact!
        uniforms.uFlow.value = 1.0
        uniforms.uDrip.value = 1.0
      } else if (isWallDrip) {
        uniforms.uFlow.value = 1.0
        uniforms.uDrip.value = 0.04
      } else {
        // Floor pools start with immediate splash satellites + tight core, then creep organically outward!
        uniforms.uFlow.value = opts?.slowBleed ? 0.1 : 0.22
        uniforms.uDrip.value = 1.0
      }
    } else {
      mat = new T.MeshPhysicalMaterial({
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
        polygonOffsetFactor: -2,
      })
    }

    const m = mesh(this.scene, this.poolGeo, mat, pos.x, pos.y, pos.z)
    m.castShadow = m.receiveShadow = false
    const scaleX = isBlade ? targetScale * 1.9 : isSmear ? targetScale * 1.65 : targetScale
    const scaleY = isBlade
      ? targetScale * 0.58
      : isSmear
        ? targetScale * 0.68
        : isWall
          ? targetScale * 1.38
          : targetScale

    if (isWall && normal) {
      m.position.addScaledVector(normal, 0.022 + (this.pools.length % 12) * 0.0003)
      // Orient with world +Y upward so vertical wall blood drips ALWAYS run straight downward!
      const tan = isBlade ? opts?.bladeTangent : isSmear ? opts?.dir : null
      buildWoundQuaternion(normal, m.quaternion, tan, thermal || electric)
      m.scale.set(scaleX, scaleY, 1)
    } else {
      m.position.y = Math.max(0.019, pos.y) + this.pools.length * 0.0002
      const alignVec = isBlade ? opts?.bladeTangent : isSmear ? opts?.dir : null
      if (alignVec && alignVec.lengthSq() > 1e-6) {
        buildWoundQuaternion(_upRef.set(0, 1, 0), m.quaternion, alignVec, false)
      } else {
        m.rotation.x = -Math.PI / 2
        m.rotation.z = Math.random() * Math.PI * 2
      }
      // Fluid blood pools stamp at FULL final scale so shader uFlow creeps organically without sliding droplets!
      if (isFluidBlood) m.scale.set(scaleX, scaleY, 1)
      else m.scale.set(0.22, 0.22, 1)
    }

    this.pools.push({
      mesh: m,
      age: 0,
      targetScaleX: scaleX,
      targetScaleY: scaleY,
      maxAge: opts?.slowBleed ? 32 : 24,
      mat,
      uniforms,
      thermal,
      electric,
      isWall,
      slowBleed: !!opts?.slowBleed,
      flowRate: opts?.slowBleed ? 0.22 : 0.78,
      dripRate: 0.24 + Math.random() * 0.14,
    })

    // Scatter 3-5 crisp forensic micro-spatter droplets around wall splatters & heavy floor impacts!
    if (isFluidBlood && targetScale >= 0.45 && !isSmear) {
      const spCount = isWall ? 5 : 3
      const surfN = isWall && normal ? normal : _upRef.set(0, 1, 0)
      for (let i = 0; i < spCount; i++) {
        const a = Math.random() * Math.PI * 2
        const dist = targetScale * (0.48 + Math.random() * 0.46)
        _poolPos.copy(pos)
        if (isWall && normal) {
          buildWoundQuaternion(normal, _spurtQuat, null, false)
          _localPos.set(Math.cos(a) * dist, Math.sin(a) * dist * 1.1, 0).applyQuaternion(_spurtQuat)
          _poolPos.add(_localPos)
        } else {
          _poolPos.x += Math.cos(a) * dist
          _poolPos.z += Math.sin(a) * dist
        }
        this.addMicroSpatter(
          _poolPos,
          surfN,
          new V(Math.cos(a) * 3.0, 0, Math.sin(a) * 3.0),
          0.075 + Math.random() * 0.085,
          isWall,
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
    this.wounds.push({ group: woundGroup, age: 0, seed: Math.random() * 100, tracks })

    // Rising smoke / ember / crackling arc wisp directly off superheated or electrified wounds!
    if (
      spec.kind === 'phaser' ||
      spec.kind === 'saber_slash' ||
      spec.kind === 'armor_melt' ||
      spec.kind === 'railgun' ||
      spec.kind === 'arc_burn' ||
      spec.kind === 'chest_cavity_rim_thermal' ||
      spec.kind === 'chest_cavity_rim_railgun'
    ) {
      const isRail = spec.kind === 'railgun' || spec.kind === 'chest_cavity_rim_railgun'
      const isTherm =
        spec.kind === 'phaser' ||
        spec.kind === 'saber_slash' ||
        spec.kind === 'armor_melt' ||
        spec.kind === 'chest_cavity_rim_thermal'
      this.addArterialSpurt(
        woundGroup,
        new V(0, 0.45, 0.85),
        spec.kind === 'arc_burn' ? 1.15 : 1.35,
        0.55,
        spec.kind === 'arc_burn' || isRail,
        isTherm,
        isRail,
      )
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
          d.pos.addScaledVector(d.vel, dt)
          d.vel.y -= d.gravity * dt
          // Gentle aerodynamic drag on airborne fluid droplets/strands for lifelike ballistic arcs!
          if (kind !== 'spark') {
            const drag = Math.exp(-0.95 * dt)
            d.vel.x *= drag
            d.vel.z *= drag
          }
          if (d.pos.y <= 0.025) {
            // Paint crisp velocity-aligned wet micro-spatter where blood drops/strands hit the ground (ZERO frozen floor logs!)
            if (d.canSpatter && !d.electric) {
              _poolPos.set(d.pos.x, 0.017, d.pos.z)
              const spScale =
                kind === 'strand'
                  ? 0.095 + Math.random() * 0.085
                  : Math.max(0.045, d.baseSize * (4.8 + Math.random() * 2.8))
              this.addMicroSpatter(_poolPos, _upRef.set(0, 1, 0), d.vel, spScale, false)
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
    if (this.microSpatterCount > 0) {
      let wetDirty = false
      for (let i = 0; i < this.microSpatterCount; i++) {
        const s = this.microSpatters[i]
        if (s.age < s.wetDur) {
          s.age += dt
          const w = Math.max(0, 1 - s.age / s.wetDur)
          this.microSpatterWets[i] = w * w
          wetDirty = true
        }
      }
      if (wetDirty) markPrefixDirty(this.microSpatterWetAttr, this.microSpatterCount)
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
          g.pos.addScaledVector(g.vel, dt)
          g.vel.y -= 17 * dt
          g.euler.x += g.rot.x * dt
          g.euler.y += g.rot.y * dt
          g.euler.z += g.rot.z * dt
          if (g.pos.y <= 0.04) {
            g.pos.y = 0.04
            g.vel.y = Math.abs(g.vel.y) * 0.34
            g.vel.x *= 0.56
            g.vel.z *= 0.56
            g.rot.multiplyScalar(0.5)
            g.bounces++
            if (g.bounces === 1 && g.isMeat) {
              this.addPool(_poolPos.set(g.pos.x, 0.02, g.pos.z), 0.32 + Math.random() * 0.24)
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
        p.root.position.addScaledVector(p.vel, dt)
        p.vel.y -= 18 * dt
        p.root.rotation.x += p.rot.x * dt
        p.root.rotation.y += p.rot.y * dt
        p.root.rotation.z += p.rot.z * dt
        if (p.bleeds || p.thermal) {
          p.trailTimer -= dt
          if (p.trailTimer <= 0 && p.bounces < 2) {
            p.trailTimer = p.thermal ? 0.045 : 0.032
            const drip = p.vel
              .clone()
              .multiplyScalar(0.25)
              .add(new V((Math.random() - 0.5) * 1.4, p.thermal ? 0.9 : 0.5, (Math.random() - 0.5) * 1.4))
            this.spawnDrop(
              p.root.position,
              drip,
              p.thermal ? EMBER_HOT : BLOOD_FRESH,
              0.42,
              p.thermal ? 0.015 : 0.012,
              !p.thermal,
              !!p.thermal,
              !p.thermal,
            )
          }
        }
        if (p.root.position.y <= p.radius) {
          p.root.position.y = p.radius
          p.vel.y = Math.abs(p.vel.y) * 0.32
          p.vel.x *= 0.52
          p.vel.z *= 0.52
          p.rot.multiplyScalar(0.45)
          p.bounces++
          if (p.bleeds && (p.bounces === 1 || p.bounces === 2)) {
            this.addPool(new V(p.root.position.x, 0.02, p.root.position.z), p.bounces === 1 ? 0.78 : 0.44)
          } else if (p.thermal && p.bounces === 1) {
            this.addPool(new V(p.root.position.x, 0.02, p.root.position.z), 0.52, undefined, true)
          }
        }
      }
    }

    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i]
      p.age += dt
      if (p.age >= p.maxAge) {
        this.scene.remove(p.mesh)
        p.mat.dispose()
        this.pools.splice(i, 1)
        continue
      }
      if (p.uniforms) {
        // Fluid blood pool / wall splatter: organic FBM capillary creeping + animated downward gravity wall drips!
        if (!p.isWall && p.uniforms.uFlow.value < 1.0) {
          const grow = Math.min(1, p.age * p.flowRate)
          const ease = 1 - Math.pow(1 - grow, 2.4)
          const startFlow = p.slowBleed ? 0.1 : 0.22
          p.uniforms.uFlow.value = Math.min(1, startFlow + (1 - startFlow) * ease)
        }
        if (p.isWall && p.uniforms.uDrip.value < 1.0) {
          const dripGrow = Math.min(1, p.age * p.dripRate)
          p.uniforms.uDrip.value = Math.min(1, 0.04 + 0.96 * (1 - Math.pow(1 - dripGrow, 1.85)))
        }
        // Gradual differential coagulation: edges dry over ~6-14s while thick core stays rich glossy crimson!
        const coagDur = p.slowBleed ? 14.0 : p.isWall ? 9.5 : 10.0
        const coagT = Math.min(1, p.age / coagDur)
        p.uniforms.uCoag.value = coagT
        // Keep physical material properties aligned for reflections & tests (never milky fog, always >= 0.22 clearcoat!)
        p.mat.roughness = 0.075 + coagT * 0.44
        p.mat.clearcoat = Math.max(0.24, 0.92 - coagT * 0.68)
        p.mat.clearcoatRoughness = 0.042 + coagT * 0.16
        p.mat.envMapIntensity = (p.isWall ? 0.42 : 0.34) - coagT * 0.16
        p.uniforms.uFade.value = p.age > p.maxAge - 2.5 ? Math.max(0, (p.maxAge - p.age) / 2.5) : 1.0
      } else {
        // Thermal scorch / electric char decal expansion & cooling
        if (!p.isWall) {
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
        if (p.age > p.maxAge - 2) p.mat.opacity = 0.9 * ((p.maxAge - p.age) / 2)
      }
    }

    // Update weapon-specific on-body wound cooling: animated downward blood rivulets + clotting, or thermal/arc cooling!
    for (const w of this.wounds) {
      w.age += dt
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
    }

    // Cool molten cauterized stumps & railgun blown-open chest interiors smoothly into blackened char!
    for (let i = this.thermalStumps.length - 1; i >= 0; i--) {
      const ts = this.thermalStumps[i]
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
        for (let k = 0; k < count; k++) {
          const vel = _spurtDir
            .clone()
            .add(
              new V(
                (Math.random() - 0.5) * 0.42,
                (s.thermal || s.railgun ? 0.75 : 0.34) + Math.random() * 0.42,
                (Math.random() - 0.5) * 0.42,
              ),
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
            vel,
            col,
            (s.thermal || s.railgun ? 0.42 : 0.36) + Math.random() * 0.24,
            isSpark ? 0.014 : 0.009 + pressure * 0.009,
            !isSpark,
            isSpark,
            !isSpark && Math.random() < 0.55,
          )
          // Rhythmic cohesive liquid arterial jet tendril on systolic peak!
          if (!isSpark && k === 0 && pressure > 0.52) {
            this.spawnStrand(
              _spurtPos,
              vel,
              BLOOD_FRESH,
              0.36,
              0.0075 + pressure * 0.006,
              0.14 + pressure * 0.14,
            )
          }
        }
        // Subtle warm visceral vapor or seared-tissue smoke curl rising off freshly opened stumps!
        if (Math.random() < (s.thermal || s.railgun ? 0.42 : 0.18)) {
          this.spawnMist(
            _spurtPos,
            new V((Math.random() - 0.5) * 0.45, 0.55 + Math.random() * 0.5, (Math.random() - 0.5) * 0.45),
            {
              color: s.thermal ? 0x261e1a : s.railgun ? 0x70d8ec : 0x7e1418,
              size: s.thermal ? 0.15 : 0.13,
              grow: 0.42,
              life: 0.65,
              opacity: s.thermal ? 0.34 : 0.18,
              drag: 2.2,
              rise: 0.48,
            },
          )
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
      if (p.mesh.position.distanceToSquared(center) <= rSq) {
        this.scene.remove(p.mesh)
        p.mat.dispose()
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
          this.microSpatterWets[i] = 0
          _dummy.position.set(0, -999, 0)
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
    this.microSpatterMesh.count = 0
    this.microSpatterMesh.visible = false
    this.microSpatterMesh.instanceMatrix.clearUpdateRanges()
    this.microSpatterMesh.instanceColor!.clearUpdateRanges()
    this.microSpatterTileAttr.clearUpdateRanges()
    this.microSpatterWetAttr.clearUpdateRanges()
    for (let i = 0; i < MAX_MICRO_SPATTERS; i++) {
      this.microSpatters[i].age = 99
      this.microSpatterWets[i] = 0
    }
    this.gibCount = 0
    this.gibMesh.count = 0
    this.gibMesh.visible = false
    this.gibMesh.instanceMatrix.clearUpdateRanges()
    this.gibMesh.instanceColor!.clearUpdateRanges()
    for (const p of this.pieces) this.disposePiece(p)
    this.pieces = []
    for (const p of this.pools) {
      this.scene.remove(p.mesh)
      p.mat.dispose()
    }
    this.pools = []
    for (const w of this.wounds) this.disposeWound(w)
    this.wounds = []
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
}
