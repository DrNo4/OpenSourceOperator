import * as T from 'three'
import { random } from './art'
import { isSoftwareRenderMode } from './shaders'
import type { SurfaceType } from './audio'

export type ImpactSurface = SurfaceType | 'glass'

export type WeaponImpactKind =
  | 'vx07'
  | 'k50'
  | 'sr01'
  | 'sg12'
  | 'm90'
  | 'x4'
  | 'p42'
  | 'm77'
  | 'bolter'
  | 'cryo'
  | 'singularity'
  | 'dragons_breath'
  | 'breacher_slug'
  | 'disintegrator'
  | 'saber'
  | 'katana'
  | 'blade'
  | 'breacher'
  | 'arc'
  | 'grenade'
  | 'he_grenade'
  | 'frag_shrapnel'
  | 'enemy_rifle'
  | 'enemy_marksman'
  | 'blunt_prop'

export type WoundKind =
  | 'bullet_pinhole'
  | 'smart_micro'
  | 'bullet_small'
  | 'bullet_exit'
  | 'bullet_heavy'
  | 'buckshot_cqb'
  | 'buckshot_pellet'
  | 'railgun'
  | 'phaser'
  | 'saber_slash'
  | 'katana_slash'
  | 'blade_slash'
  | 'arc_burn'
  | 'blunt_bruise'
  | 'shrapnel'
  | 'armor_ballistic'
  | 'armor_melt'
  | 'chest_cavity_rim'
  | 'chest_cavity_rim_thermal'
  | 'chest_cavity_rim_railgun'

export type WorldDecalTile =
  | 'concrete_small'
  | 'concrete_heavy'
  | 'concrete_pellet'
  | 'concrete_blunt'
  | 'metal_small'
  | 'metal_heavy'
  | 'metal_pellet'
  | 'metal_slash'
  | 'sand_crater'
  | 'glass_shatter'
  | 'concrete_slash'
  | 'blast_crater'
  | 'railgun_bore'
  | 'phaser_melt'
  | 'saber_slash'
  | 'arc_web'
  | 'concrete_rebar'
  | 'metal_breach'
  | 'thermal_slag'
  | 'oil_spill'

export const WORLD_TILE_INDEX: Record<WorldDecalTile, number> = {
  concrete_small: 0,
  concrete_heavy: 1,
  concrete_pellet: 2,
  concrete_blunt: 3,
  metal_small: 4,
  metal_heavy: 5,
  metal_pellet: 6,
  metal_slash: 7,
  sand_crater: 8,
  glass_shatter: 9,
  concrete_slash: 10,
  blast_crater: 11,
  railgun_bore: 12,
  phaser_melt: 13,
  saber_slash: 14,
  arc_web: 15,
  concrete_rebar: 16,
  metal_breach: 17,
  thermal_slag: 18,
  oil_spill: 19,
}

export type DestructibleMaterial = 'concrete' | 'crate' | 'barrel' | 'glass' | 'fixture'

export type StructureDamageSpec = {
  damage: number
  chew: number
  heat: number
  chipScale: number
  punctureLeak: boolean
  ignite: boolean
  instantExplode: boolean
  crush: boolean
  cleave: boolean
  shatterGlassInstant: boolean
}

export type WoundCoolingSpec = {
  mode: 'blood' | 'thermal' | 'railgun' | 'arc' | 'static'
  duration: number
  startColor: number
  endColor: number
  emissiveStart: number
  emissiveMid?: number
  emissivePeak: number
  roughStart: number
  roughEnd: number
  metalness: number
  flicker?: boolean
}

export type WoundTextureSet = {
  map: T.CanvasTexture
  normalMap: T.DataTexture
  roughnessMap: T.DataTexture
  emissiveMap: T.CanvasTexture | null
  aspect: readonly [number, number]
  cooling: WoundCoolingSpec
}

export type WorldDecalAtlas = {
  map: T.CanvasTexture
  normalMap: T.DataTexture
  roughnessMap: T.DataTexture
  emissiveMap: T.CanvasTexture
  propStaticMat: T.MeshStandardMaterial
  tileGeos: Record<WorldDecalTile, T.PlaneGeometry>
  barrelTileGeos: Record<WorldDecalTile, readonly [T.BufferGeometry, T.BufferGeometry, T.BufferGeometry]>
}

export const BARREL_DECAL_RADIUS = 0.388
export const BARREL_DECAL_WIDTHS = [0.13, 0.25, 0.38] as const

export function pickBarrelDecalBucket(width: number): 0 | 1 | 2 {
  if (width <= 0.18) return 0
  if (width <= 0.31) return 1
  return 2
}

/**
 * Centralized, tunable weapon-vs-object damage & visual impact parameters.
 * Fine-tuning scales, grazing/ricochet physics, corner-wrap chipping, surface chewing,
 * parallax crater depth, or material damage profiles happens right here.
 */
export const OBJECT_IMPACT_CONFIG = {
  grazing: {
    /** cos(incidence) below which bullet holes elongate into oblique keyholes / ricochet furrows. */
    stretchStartCos: 0.64,
    /** Maximum lengthwise elongation multiplier for grazing furrows. */
    maxStretch: 2.15,
    /** Width compression at extreme shallow grazing angles. */
    minWidthScale: 0.68,
    /** cos(incidence) below which heavy masonry/metal structural damage drops due to deflection. */
    damageFalloffCos: 0.52,
    /** Minimum structural damage fraction on extreme glancing hits. */
    minDamageMul: 0.45,
    /** cos(incidence) below which metal/concrete impacts trigger directional ricochet sparks & zing. */
    ricochetCos: 0.44,
  },
  chew: {
    mergeRadius: 0.54,
    concreteRebarThreshold: 82,
    metalBreachThreshold: 82,
    thermalSlagThreshold: 62,
    sandCraterThreshold: 64,
    rebarScaleMul: 1.32,
    breachScaleMul: 1.28,
    slagScaleMul: 1.24,
    sandScaleMul: 1.32,
  },
  cornerWrap: {
    /** Trigger wrapped edge-chipping when impact lands closer than edgeRatio * decalRadius to an exposed corner. */
    edgeRatio: 0.78,
    /** Minimum perpendicular slab thickness (meters) required to wrap a chip onto the adjacent face. */
    minThickness: 0.14,
    /** Scale multiplier for the wrapped side-face edge chip. */
    sideScaleMul: 0.68,
    /** Skip corner-wrap on ultra-glancing parallel grazes. */
    minCos: 0.3,
  },
  parallax: {
    strength: 0.054,
    cavityAoWeight: 0.84,
  },
  surfaceTints: {
    concrete: 0xf4efe7,
    darkConcrete: 0xaab0b6,
    asphalt: 0x8f949c,
    metal: 0xffffff,
    sand: 0xe6c8a0,
    glass: 0xffffff,
  },
  rebarSpark: {
    sparkCount: 16,
    sparkSpeed: 6.4,
  },
} as const

export type DecalGlowConfig = {
  startColor: number
  midColor?: number
  intensity: number
  duration: number
  flicker?: boolean
}

export type ResolvedSurfaceImpact = {
  tile: WorldDecalTile
  scaleX: number
  scaleY: number
  tint: number
  alignToTangent: boolean
  glow?: DecalGlowConfig
  passThroughBarrel: boolean
  exitTile?: WorldDecalTile
  exitScale?: number
  smokeWisp?: { color: number; hot: boolean; electric?: boolean }
}

const ATLAS_GRID_X = 4
const ATLAS_GRID_Y = 5
const ATLAS_LOGICAL_TILE_PX = 256
export const WOUND_PX = 512
const WOUND_NR_PX = 256
const _woundHeightScratch = new Float32Array(WOUND_NR_PX * WOUND_NR_PX)
const _woundRoughScratch = new Float32Array(WOUND_NR_PX * WOUND_NR_PX)

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return { canvas, ctx: canvas.getContext('2d')! }
}

function finalizeCanvasTexture(canvas: HTMLCanvasElement, srgb = true) {
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace
  tex.anisotropy = 8
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}

/**
 * Derive crisp PBR normalMap + roughnessMap DataTextures from a 2D height + roughness buffer.
 */
function buildDecalPbrMaps(
  height: Float32Array,
  rough: Float32Array,
  width: number,
  heightPx: number,
  normalStrength: number,
  gridX = 1,
  gridY = 1,
) {
  const nData = new Uint8Array(width * heightPx * 4)
  const rData = new Uint8Array(width * heightPx * 4)
  const tileW = width / gridX
  const tileH = heightPx / gridY

  for (let y = 0; y < heightPx; y++) {
    const ty0 = Math.floor(y / tileH) * tileH
    const ty1 = ty0 + tileH - 1
    const ym = Math.max(ty0, y - 1)
    const yp = Math.min(ty1, y + 1)
    const row = y * width
    const rowM = ym * width
    const rowP = yp * width
    for (let x = 0; x < width; x++) {
      const tx0 = Math.floor(x / tileW) * tileW
      const tx1 = tx0 + tileW - 1
      const xm = Math.max(tx0, x - 1)
      const xp = Math.min(tx1, x + 1)

      const tl = height[rowM + xm]
      const tc = height[rowM + x]
      const tr = height[rowM + xp]
      const ml = height[row + xm]
      const mr = height[row + xp]
      const bl = height[rowP + xm]
      const bc = height[rowP + x]
      const br = height[rowP + xp]

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * normalStrength
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * normalStrength
      const invLen = 1 / Math.hypot(dx, dy, 1)
      const off = (row + x) * 4
      nData[off] = Math.max(0, Math.min(255, (-dx * invLen * 0.5 + 0.5) * 255))
      nData[off + 1] = Math.max(0, Math.min(255, (dy * invLen * 0.5 + 0.5) * 255))
      nData[off + 2] = Math.max(0, Math.min(255, (invLen * 0.5 + 0.5) * 255))
      nData[off + 3] = 255

      const hVal = Math.max(0, Math.min(1, height[row + x]))
      const hb = Math.round(hVal * 255)
      const rv = Math.max(0.06, Math.min(0.98, rough[row + x]))
      const rb = Math.round(rv * 255)
      // Cavity AO packed in .b (Three.js roughnessMap natively reads .g; .r stores height for 3D parallax!)
      const cavDepth = Math.max(0, 0.5 - hVal)
      const ao = Math.max(0.08, Math.min(1, 1 - cavDepth * 1.95))
      const aob = Math.round(ao * 255)
      rData[off] = hb
      rData[off + 1] = rb
      rData[off + 2] = aob
      rData[off + 3] = 255
    }
  }

  const normalMap = new T.DataTexture(nData, width, heightPx, T.RGBAFormat)
  normalMap.flipY = true
  normalMap.anisotropy = 8
  normalMap.generateMipmaps = true
  normalMap.minFilter = T.LinearMipmapLinearFilter
  normalMap.needsUpdate = true

  const roughnessMap = new T.DataTexture(rData, width, heightPx, T.RGBAFormat)
  roughnessMap.flipY = true
  roughnessMap.anisotropy = 4
  roughnessMap.generateMipmaps = true
  roughnessMap.minFilter = T.LinearMipmapLinearFilter
  roughnessMap.needsUpdate = true

  return { normalMap, roughnessMap }
}

/** Draw an organic jagged polygon loop centered at (cx, cy). */
function jaggedLoop(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  points: number,
  jitter: number,
  rng: () => number,
) {
  c.beginPath()
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * Math.PI * 2
    const j = 1 + (rng() - 0.5) * 2 * jitter
    const px = cx + Math.cos(a) * rx * j
    const py = cy + Math.sin(a) * ry * j
    if (i === 0) c.moveTo(px, py)
    else c.lineTo(px, py)
  }
  c.closePath()
}

/** Draw branching electrical Lichtenberg lightning bolts from (cx, cy). */
function drawLichtenberg(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  branches: number,
  rng: () => number,
  strokeStyle: string,
  baseWidth: number,
) {
  const recurse = (x: number, y: number, ang: number, len: number, width: number, depth: number) => {
    if (depth <= 0 || len < 4) return
    const segs = 3 + Math.floor(rng() * 3)
    let px = x
    let py = y
    let curAng = ang
    c.strokeStyle = strokeStyle
    c.lineWidth = width
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(px, py)
    for (let s = 0; s < segs; s++) {
      curAng += (rng() - 0.5) * 0.72
      const step = (len / segs) * (0.75 + rng() * 0.5)
      px += Math.cos(curAng) * step
      py += Math.sin(curAng) * step
      c.lineTo(px, py)
      if (depth > 1 && s > 0 && rng() < 0.62) {
        const forkAng = curAng + (rng() < 0.5 ? -1 : 1) * (0.42 + rng() * 0.55)
        recurse(px, py, forkAng, len * 0.58, width * 0.62, depth - 1)
      }
    }
    c.stroke()
  }
  for (let i = 0; i < branches; i++) {
    const a = (i / branches) * Math.PI * 2 + (rng() - 0.5) * 0.35
    recurse(cx, cy, a, radius * (0.65 + rng() * 0.35), baseWidth, 3)
  }
}

/** Draw sinuous, gravity-tapered organic blood drip rivulets with plump tear-drop tips anchored below (cx, cy). */
function drawBloodDrips(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spreadX: number,
  maxLen: number,
  count: number,
  rng: () => number,
  color: string,
) {
  c.save()
  for (let i = 0; i < count; i++) {
    const lane = count > 1 ? (i / (count - 1) - 0.5) * 2 : 0
    const dx = lane * spreadX * 0.72 + (rng() - 0.5) * spreadX * 0.65
    const len = maxLen * (0.38 + rng() * 0.62)
    const baseW = 1.2 + rng() * 2.1
    const startY = cy + (rng() - 0.2) * 5.5
    const segs = 5
    const pts: [number, number][] = []
    let x = cx + dx
    let y = startY
    const drift = (rng() - 0.5) * 2.8
    pts.push([x, y])
    for (let s = 1; s <= segs; s++) {
      const t = s / segs
      x += Math.sin(t * Math.PI * 1.8 + i * 2.3) * 1.15 + drift * 0.18
      y = startY + len * t
      pts.push([x, y])
    }

    // Outer arterial rivulet silhouette (thick anchor -> slender neck -> plump hanging tear bead)
    c.fillStyle = color
    c.beginPath()
    c.moveTo(pts[0][0] - baseW, pts[0][1])
    for (let s = 1; s < pts.length; s++) {
      const t = s / segs
      const w = baseW * (1 - t * 0.68) + (t > 0.8 ? baseW * 0.34 * ((t - 0.8) / 0.2) : 0)
      c.lineTo(pts[s][0] - w, pts[s][1])
    }
    const tip = pts[pts.length - 1]
    const beadR = baseW * (0.62 + rng() * 0.25)
    c.arc(tip[0], tip[1], beadR, Math.PI, 0, true)
    for (let s = pts.length - 1; s >= 0; s--) {
      const t = s / segs
      const w = baseW * (1 - t * 0.68) + (t > 0.8 ? baseW * 0.34 * ((t - 0.8) / 0.2) : 0)
      c.lineTo(pts[s][0] + w, pts[s][1])
    }
    c.closePath()
    c.fill()

    // Deep venous inner core along the thickest part of the rivulet + bead (Beer-Lambert depth!)
    c.strokeStyle = 'rgba(42, 3, 6, 0.56)'
    c.lineWidth = Math.max(0.65, baseW * 0.48)
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(pts[0][0], pts[0][1] + 1)
    for (let s = 1; s < pts.length; s++) c.lineTo(pts[s][0], pts[s][1])
    c.stroke()
    c.fillStyle = 'rgba(38, 2, 5, 0.72)'
    c.beginPath()
    c.arc(tip[0], tip[1] + beadR * 0.12, beadR * 0.58, 0, Math.PI * 2)
    c.fill()
  }
  c.restore()
}

/**
 * Paint an organic multi-lobe capillary cloth/skin blood soak stain (eliminates flat circular airbrush stickers!).
 */
function drawOrganicBloodSoak(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rng: () => number,
  opts: { lobes?: number; alpha?: number; darkCore?: boolean } = {},
) {
  const lobes = opts.lobes ?? 7
  const alpha = opts.alpha ?? 0.96
  c.save()

  // Irregular capillary outer wicking lobes (asymmetric cloth absorption)
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + (rng() - 0.5) * 0.65
    const dist = (0.14 + rng() * 0.3) * Math.min(rx, ry)
    const lx = cx + Math.cos(a) * dist
    const ly = cy + Math.sin(a) * dist * (ry / Math.max(1, rx))
    const lr = (0.62 + rng() * 0.44) * Math.max(rx, ry)
    const g = c.createRadialGradient(lx, ly, lr * 0.08, lx, ly, lr)
    g.addColorStop(0, `rgba(142, 6, 11, ${Math.min(1, alpha * 0.86)})`)
    g.addColorStop(0.54, `rgba(164, 9, 14, ${Math.min(1, alpha * 0.58)})`)
    g.addColorStop(0.84, `rgba(112, 7, 11, ${Math.min(1, alpha * 0.24)})`)
    g.addColorStop(1, 'rgba(62, 5, 8, 0)')
    c.fillStyle = g
    c.beginPath()
    c.ellipse(lx, ly, lr * (rx / Math.max(rx, ry)), lr * (ry / Math.max(rx, ry)), a * 0.4, 0, Math.PI * 2)
    c.fill()
  }

  // Deep saturated arterial core with organic jagged perimeter (no smooth gradient dot!)
  jaggedLoop(c, cx, cy, rx * 0.68, ry * 0.68, 18, 0.24, rng)
  const coreG = c.createRadialGradient(cx, cy, rx * 0.05, cx, cy, Math.max(rx, ry) * 0.78)
  coreG.addColorStop(0, opts.darkCore ? `rgba(74, 4, 8, ${alpha})` : `rgba(156, 8, 13, ${alpha})`)
  coreG.addColorStop(0.6, `rgba(136, 7, 12, ${Math.min(1, alpha * 0.88)})`)
  coreG.addColorStop(1, 'rgba(92, 6, 10, 0)')
  c.fillStyle = coreG
  c.fill()

  // Fine capillary fabric-wicking micro-specks along the soaked perimeter
  for (let i = 0; i < 18; i++) {
    const a = rng() * Math.PI * 2
    const d = 0.52 + rng() * 0.46
    const sx = cx + Math.cos(a) * rx * d
    const sy = cy + Math.sin(a) * ry * d
    c.fillStyle = i % 2 === 0 ? 'rgba(138, 9, 14, 0.52)' : 'rgba(84, 6, 10, 0.42)'
    c.beginPath()
    c.ellipse(sx, sy, 1.1 + rng() * 2.2, 0.7 + rng() * 1.4, a, 0, Math.PI * 2)
    c.fill()
  }
  c.restore()
}

/** Paint a radial depression/lip into height & roughness arrays inside a tile region. */
function stampRadialProfile(
  height: Float32Array,
  rough: Float32Array,
  bufSize: number,
  ox: number,
  oy: number,
  tileSize: number,
  cxNorm: number,
  cyNorm: number,
  rInner: number,
  rOuter: number,
  depth: number,
  rimHeight: number,
  innerRough: number,
  outerRough: number,
) {
  const cx = ox + cxNorm * tileSize
  const cy = oy + cyNorm * tileSize
  const rInPx = rInner * tileSize
  const rOutPx = rOuter * tileSize
  const y0 = Math.max(oy, Math.floor(cy - rOutPx - 2))
  const y1 = Math.min(oy + tileSize - 1, Math.ceil(cy + rOutPx + 2))
  const x0 = Math.max(ox, Math.floor(cx - rOutPx - 2))
  const x1 = Math.min(ox + tileSize - 1, Math.ceil(cx + rOutPx + 2))
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy
    const row = y * bufSize
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx
      const d = Math.hypot(dx, dy)
      if (d > rOutPx) continue
      const idx = row + x
      if (d < rInPx) {
        const t = d / Math.max(1e-4, rInPx)
        const h = -depth * (1 - t * t)
        height[idx] = Math.min(height[idx], 0.5 + h)
        rough[idx] = Math.min(rough[idx], innerRough)
      } else {
        const t = (d - rInPx) / Math.max(1e-4, rOutPx - rInPx)
        const ridge = Math.sin(t * Math.PI) * rimHeight
        height[idx] = Math.max(0.02, Math.min(0.98, height[idx] + ridge))
        const rBlend = innerRough + (outerRough - innerRough) * t
        rough[idx] = rough[idx] * t + rBlend * (1 - t)
      }
    }
  }
}

/** Paint a carved horizontal/oriented trench furrow into height & roughness arrays. */
function stampSlashProfile(
  height: Float32Array,
  rough: Float32Array,
  bufSize: number,
  ox: number,
  oy: number,
  tileSize: number,
  halfLenNorm: number,
  halfWidthNorm: number,
  depth: number,
  rimHeight: number,
  cutRough: number,
) {
  const cx = ox + tileSize * 0.5
  const cy = oy + tileSize * 0.5
  const hl = halfLenNorm * tileSize
  const hw = halfWidthNorm * tileSize
  const rimW = hw * 2.2
  for (let y = oy; y < oy + tileSize; y++) {
    const dy = Math.abs(y - cy)
    if (dy > rimW + 2) continue
    const row = y * bufSize
    for (let x = ox; x < ox + tileSize; x++) {
      const dx = Math.abs(x - cx)
      if (dx > hl) continue
      const along = 1 - (dx / hl) ** 2
      const localW = hw * (0.25 + 0.75 * along)
      const localRim = rimW * (0.25 + 0.75 * along)
      const idx = row + x
      if (dy < localW) {
        const t = dy / Math.max(1e-4, localW)
        height[idx] = Math.min(height[idx], 0.5 - depth * (1 - t * t) * along)
        rough[idx] = Math.min(rough[idx], cutRough)
      } else if (dy < localRim) {
        const t = (dy - localW) / Math.max(1e-4, localRim - localW)
        height[idx] = Math.min(0.98, height[idx] + Math.sin(t * Math.PI) * rimHeight * along)
        rough[idx] = rough[idx] * t + cutRough * (1 - t)
      }
    }
  }
}

// ============================================================================
// PART 1: PROCEDURAL 256x256 PBR WOUND TEXTURE LIBRARY (19 DISTINCT WOUND KINDS)
// ============================================================================

/** Draw ragged frayed uniform cloth/tissue fibers peeling outward around a puncture or cut. */
function drawFrayedTissueEdge(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  count: number,
  rng: () => number,
  color: string,
  width = 0.85,
) {
  c.save()
  c.strokeStyle = color
  c.lineWidth = width
  c.lineCap = 'round'
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.35
    const r0 = rInner * (0.85 + rng() * 0.28)
    const r1 = rOuter * (0.78 + rng() * 0.42)
    const bend = (rng() - 0.5) * 0.32
    c.beginPath()
    c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0)
    c.quadraticCurveTo(
      cx + Math.cos(a + bend) * ((r0 + r1) * 0.54),
      cy + Math.sin(a + bend) * ((r0 + r1) * 0.54),
      cx + Math.cos(a + bend * 1.4) * r1,
      cy + Math.sin(a + bend * 1.4) * r1,
    )
    c.stroke()
  }
  c.restore()
}

/** Paint fibrous torn crimson muscle strands + pale subcutaneous dermis margin + fine glossy blood beads. */
function drawAnatomicalFleshDetail(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rCore: number,
  rRim: number,
  rng: () => number,
  opts: { boneShards?: number; arterialSpatter?: number; stipple?: number } = {},
) {
  // Subtle pale-pink torn dermis / subcutaneous margin between soaked cloth and torn muscle
  c.save()
  c.strokeStyle = 'rgba(202, 134, 122, 0.42)'
  c.lineWidth = 1.65
  jaggedLoop(c, cx, cy, rRim * 0.92, rRim * 0.88, 22, 0.14, rng)
  c.stroke()

  // Torn radial striated crimson muscle fibers pulling away from the bore
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + (rng() - 0.5) * 0.25
    const len = rCore + (rRim - rCore) * (0.65 + rng() * 0.55)
    c.strokeStyle = i % 3 === 0 ? 'rgba(218, 26, 30, 0.86)' : 'rgba(128, 10, 14, 0.82)'
    c.lineWidth = 0.7 + rng() * 0.9
    c.beginPath()
    c.moveTo(cx + Math.cos(a) * (rCore * 0.82), cy + Math.sin(a) * (rCore * 0.82))
    c.lineTo(cx + Math.cos(a + (rng() - 0.5) * 0.18) * len, cy + Math.sin(a + (rng() - 0.5) * 0.18) * len)
    c.stroke()
  }

  // Dark frayed ripstop cloth shreds peeling back around the wound
  drawFrayedTissueEdge(c, cx, cy, rRim * 0.72, rRim * 1.32, 16, rng, 'rgba(28, 16, 16, 0.62)', 0.75)

  // Tiny satellite arterial micro-splatter droplets sprayed outward around the rim
  const spatter = opts.arterialSpatter ?? 14
  for (let i = 0; i < spatter; i++) {
    const a = rng() * Math.PI * 2
    const d = rRim * (1.05 + rng() * 0.85)
    const px = cx + Math.cos(a) * d
    const py = cy + Math.sin(a) * d
    const rad = 0.75 + rng() * 1.65
    c.fillStyle = i % 3 === 0 ? 'rgba(182, 14, 18, 0.9)' : 'rgba(118, 8, 12, 0.78)'
    c.beginPath()
    c.ellipse(px, py, rad * 1.35, rad * 0.72, a, 0, Math.PI * 2)
    c.fill()
  }

  // Optional gunpowder stippling / soot tattooing around close ballistic entries
  if (opts.stipple) {
    c.fillStyle = 'rgba(20, 14, 12, 0.62)'
    for (let i = 0; i < opts.stipple; i++) {
      const a = rng() * Math.PI * 2
      const d = rRim * (0.75 + rng() * 0.95)
      c.beginPath()
      c.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0.55 + rng() * 0.8, 0, Math.PI * 2)
      c.fill()
    }
  }

  // Optional exposed fractured ivory bone / cartilage micro-splinters embedded in cavity lip
  if (opts.boneShards) {
    for (let i = 0; i < opts.boneShards; i++) {
      const a = (i / opts.boneShards) * Math.PI * 2 + rng() * 0.6
      const d = rCore * (0.72 + rng() * 0.34)
      const bx = cx + Math.cos(a) * d
      const by = cy + Math.sin(a) * d
      c.save()
      c.translate(bx, by)
      c.rotate(a + (rng() - 0.5) * 0.9)
      c.fillStyle = i % 2 === 0 ? 'rgba(238, 224, 198, 0.92)' : 'rgba(204, 186, 158, 0.88)'
      c.beginPath()
      c.moveTo(-2.4, -0.7)
      c.lineTo(2.8, 0)
      c.lineTo(-1.8, 1.1)
      c.closePath()
      c.fill()
      c.restore()
    }
  }
  c.restore()
}

const woundCache = new Map<WoundKind, WoundTextureSet>()

function buildWoundTextureSet(kind: WoundKind): WoundTextureSet {
  const PX = WOUND_PX
  const S = 128
  const scale = PX / S
  const mid = S * 0.5
  const rng = random(
    1337 + kind.length * 919 + kind.charCodeAt(0) * 131 + kind.charCodeAt(kind.length - 1) * 53,
  )
  const { canvas: albCanvas, ctx: c } = makeCanvas(PX, PX)
  c.scale(scale, scale)
  let emCanvas: HTMLCanvasElement | null = null
  let ec: CanvasRenderingContext2D | null = null
  const needEmissive =
    kind === 'smart_micro' ||
    kind === 'railgun' ||
    kind === 'phaser' ||
    kind === 'saber_slash' ||
    kind === 'arc_burn' ||
    kind === 'armor_melt' ||
    kind === 'chest_cavity_rim_thermal' ||
    kind === 'chest_cavity_rim_railgun'
  if (needEmissive) {
    const made = makeCanvas(PX, PX)
    emCanvas = made.canvas
    ec = made.ctx
    ec.fillStyle = '#000000'
    ec.fillRect(0, 0, PX, PX)
    ec.scale(scale, scale)
  }

  const NR_PX = WOUND_NR_PX
  const height = _woundHeightScratch
  const rough = _woundRoughScratch
  height.fill(0.5)
  rough.fill(0.86)

  // Subtle organic micro-grain in heightfield so sun grazing highlights look fleshy/tactile
  for (let i = 0; i < height.length; i++) height[i] += (rng() - 0.5) * 0.036

  let aspect: [number, number] = [1, 1]
  let cooling: WoundCoolingSpec = {
    mode: 'blood',
    duration: 1.55,
    startColor: 0xffffff,
    endColor: 0x76262a,
    emissiveStart: 0x000000,
    emissivePeak: 0,
    roughStart: 0.1,
    roughEnd: 0.62,
    metalness: 0.03,
  }

  switch (kind) {
    case 'bullet_pinhole': {
      // Experimental 4.2mm HV-AP micro-caliber needle puncture: razor-tiny circular bore, organic capillary seep, delicate trickle
      aspect = [0.84, 1.28]
      const cy = mid * 0.76
      drawOrganicBloodSoak(c, mid, cy, 24, 22, rng, { lobes: 6, alpha: 0.92 })

      // Delicate thin downward arterial trickle
      drawBloodDrips(c, mid, cy + 4, 4.5, 42, 3, rng, 'rgba(148, 8, 13, 0.93)')

      // Tight crisp dark abrasion collar
      jaggedLoop(c, mid, cy, 7.8, 7.5, 14, 0.14, rng)
      c.fillStyle = 'rgba(42, 5, 9, 0.97)'
      c.fill()

      // Ultra-clean needle bore hole
      const bore = c.createRadialGradient(mid, cy, 0.5, mid, cy, 5.1)
      bore.addColorStop(0, 'rgba(4, 1, 2, 1)')
      bore.addColorStop(0.7, 'rgba(14, 2, 4, 0.99)')
      bore.addColorStop(1, 'rgba(72, 6, 10, 0.92)')
      c.fillStyle = bore
      c.beginPath()
      c.arc(mid, cy, 5.1, 0, Math.PI * 2)
      c.fill()

      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, cy / S, 0.042, 0.15, 0.44, 0.12, 0.08, 0.74)
      cooling = {
        mode: 'blood',
        duration: 1.5,
        startColor: 0xffffff,
        endColor: 0x7a2a2e,
        emissiveStart: 0x000000,
        emissivePeak: 0,
        roughStart: 0.1,
        roughEnd: 0.62,
        metalness: 0.03,
      }
      break
    }

    case 'smart_micro': {
      // SR-01 Oracle surgical micro-hole: ultra-clean dark micro-bore with glowing iridescent cyan-violet disruptor halo,
      // delicate neural veins, and thin glossy unclotted arterial bleed rivulets!
      aspect = [0.92, 1.38]
      const cy = mid * 0.72
      // Thin unclotted crimson blood seep + glossy downward rivulets draining freely from the puncture
      drawOrganicBloodSoak(c, mid, cy + 2, 26, 24, rng, { lobes: 7, alpha: 0.9 })
      drawBloodDrips(c, mid, cy + 4, 8.5, 56, 5, rng, 'rgba(176, 10, 18, 0.95)')

      const halo = c.createRadialGradient(mid, cy, 2.5, mid, cy, 24)
      halo.addColorStop(0, 'rgba(18, 12, 34, 0.96)')
      halo.addColorStop(0.28, 'rgba(64, 42, 118, 0.84)')
      halo.addColorStop(0.62, 'rgba(42, 122, 152, 0.36)')
      halo.addColorStop(1, 'rgba(30, 80, 110, 0)')
      c.fillStyle = halo
      c.beginPath()
      c.arc(mid, cy, 24, 0, Math.PI * 2)
      c.fill()

      // Fine radiating iridescent neural-collapse micro-filaments
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + (rng() - 0.5) * 0.4
        const len = 14 + rng() * 14
        const mx = mid + Math.cos(a + 0.18) * (len * 0.55)
        const my = cy + Math.sin(a + 0.18) * (len * 0.55)
        const ex = mid + Math.cos(a) * len
        const ey = cy + Math.sin(a) * len
        c.strokeStyle = i % 2 === 0 ? 'rgba(148, 246, 255, 0.72)' : 'rgba(210, 132, 255, 0.68)'
        c.lineWidth = 1.35
        c.beginPath()
        c.moveTo(mid + Math.cos(a) * 4.5, cy + Math.sin(a) * 4.5)
        c.quadraticCurveTo(mx, my, ex, ey)
        c.stroke()
        if (ec) {
          ec.strokeStyle = i % 2 === 0 ? 'rgba(140, 248, 255, 0.95)' : 'rgba(216, 128, 255, 0.92)'
          ec.lineWidth = 1.65
          ec.beginPath()
          ec.moveTo(mid + Math.cos(a) * 4.2, cy + Math.sin(a) * 4.2)
          ec.quadraticCurveTo(mx, my, ex, ey)
          ec.stroke()
        }
      }

      // Razor-clean surgical micro-bore center + glowing cyan-violet rim
      const rim = c.createRadialGradient(mid, cy, 3.4, mid, cy, 8.8)
      rim.addColorStop(0, 'rgba(235, 252, 255, 0.98)')
      rim.addColorStop(0.5, 'rgba(182, 124, 255, 0.85)')
      rim.addColorStop(1, 'rgba(72, 210, 255, 0)')
      c.fillStyle = rim
      c.beginPath()
      c.arc(mid, cy, 8.8, 0, Math.PI * 2)
      c.fill()

      c.fillStyle = 'rgba(5, 4, 10, 0.99)'
      c.beginPath()
      c.arc(mid, cy, 4.3, 0, Math.PI * 2)
      c.fill()

      if (ec) {
        const emRim = ec.createRadialGradient(mid, cy, 3.2, mid, cy, 13.5)
        emRim.addColorStop(0, 'rgba(255, 255, 255, 1)')
        emRim.addColorStop(0.38, 'rgba(148, 246, 255, 0.96)')
        emRim.addColorStop(0.72, 'rgba(208, 122, 255, 0.56)')
        emRim.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ec.fillStyle = emRim
        ec.beginPath()
        ec.arc(mid, cy, 13.5, 0, Math.PI * 2)
        ec.fill()
      }

      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, cy / S, 0.038, 0.14, 0.42, 0.12, 0.08, 0.34)
      cooling = {
        mode: 'thermal',
        duration: 3.4,
        startColor: 0xffffff,
        endColor: 0x922a32,
        emissiveStart: 0x9cf6ff,
        emissivePeak: 2.9,
        roughStart: 0.08,
        roughEnd: 0.18,
        metalness: 0.14,
      }
      break
    }

    case 'bullet_small': {
      // Crisp 5.56mm NATO entry wound: organic capillary cloth soak, tight dark bore, abrasion collar + sinuous downward drips
      aspect = [1.08, 1.54]
      const cy = mid * 0.74
      drawOrganicBloodSoak(c, mid, cy, 42, 39, rng, { lobes: 9, alpha: 0.97 })

      // Sinuous downward wet arterial blood rivulets
      drawBloodDrips(c, mid, cy + 7, 16.5, 58, 5, rng, 'rgba(154, 8, 13, 0.96)')

      // Dark purplish-crimson abrasion collar & torn fabric rim
      jaggedLoop(c, mid, cy, 15.2, 14.5, 18, 0.22, rng)
      c.fillStyle = 'rgba(54, 6, 10, 0.97)'
      c.fill()

      c.strokeStyle = 'rgba(22, 2, 4, 0.9)'
      c.lineWidth = 1.7
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + rng() * 0.45
        c.beginPath()
        c.moveTo(mid + Math.cos(a) * 6, cy + Math.sin(a) * 6)
        c.lineTo(mid + Math.cos(a) * (14 + rng() * 6), cy + Math.sin(a) * (14 + rng() * 6))
        c.stroke()
      }

      drawAnatomicalFleshDetail(c, mid, cy, 10.5, 16.8, rng, { arterialSpatter: 18, stipple: 22 })

      // Deep crisp 5.56mm central entry puncture
      const hole = c.createRadialGradient(mid, cy, 1, mid, cy, 10.6)
      hole.addColorStop(0, 'rgba(5, 1, 2, 1)')
      hole.addColorStop(0.65, 'rgba(18, 2, 4, 0.99)')
      hole.addColorStop(1, 'rgba(92, 6, 10, 0.95)')
      c.fillStyle = hole
      c.beginPath()
      c.arc(mid, cy, 10.6, 0, Math.PI * 2)
      c.fill()

      c.fillStyle = 'rgba(22, 12, 10, 0.5)'
      for (let i = 0; i < 18; i++) {
        const a = rng() * Math.PI * 2
        const r = 12 + rng() * 14
        c.fillRect(mid + Math.cos(a) * r, cy + Math.sin(a) * r, 1.4, 1.4)
      }

      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, cy / S, 0.085, 0.3, 0.48, 0.24, 0.07, 0.68)
      cooling = {
        mode: 'blood',
        duration: 1.65,
        startColor: 0xffffff,
        endColor: 0x762428,
        emissiveStart: 0x000000,
        emissivePeak: 0,
        roughStart: 0.09,
        roughEnd: 0.6,
        metalness: 0.03,
      }
      break
    }

    case 'bullet_exit': {
      // Stellate ragged blown-out exit wound: asymmetric arterial burst, everted tissue tears, heavy splatter & pouring drips
      aspect = [1.44, 1.72]
      const cy = mid * 0.72
      drawOrganicBloodSoak(c, mid, cy, 56, 52, rng, { lobes: 10, alpha: 0.98, darkCore: true })

      c.fillStyle = 'rgba(148, 9, 14, 0.88)'
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + (rng() - 0.5) * 0.34
        const len = 24 + rng() * 32
        c.beginPath()
        c.moveTo(mid + Math.cos(a - 0.09) * 12, cy + Math.sin(a - 0.09) * 12)
        c.lineTo(mid + Math.cos(a) * len, cy + Math.sin(a) * len)
        c.lineTo(mid + Math.cos(a + 0.09) * 12, cy + Math.sin(a + 0.09) * 12)
        c.closePath()
        c.fill()
      }

      drawBloodDrips(c, mid, cy + 12, 23, 58, 6, rng, 'rgba(148, 8, 13, 0.95)')

      jaggedLoop(c, mid, cy, 26, 24, 16, 0.34, rng)
      c.fillStyle = 'rgba(124, 9, 14, 0.98)'
      c.fill()

      drawAnatomicalFleshDetail(c, mid, cy, 17, 26, rng, { boneShards: 4, arterialSpatter: 26 })

      jaggedLoop(c, mid, cy, 17.5, 16.5, 12, 0.38, rng)
      c.fillStyle = 'rgba(9, 1, 3, 1)'
      c.fill()

      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, cy / S, 0.15, 0.44, 0.5, 0.34, 0.07, 0.62)
      cooling = {
        mode: 'blood',
        duration: 1.85,
        startColor: 0xffffff,
        endColor: 0x722226,
        emissiveStart: 0x000000,
        emissivePeak: 0,
        roughStart: 0.08,
        roughEnd: 0.58,
        metalness: 0.03,
      }
      break
    }

    case 'bullet_heavy': {
      // Massive .50 BMG anti-materiel cavitation crater: gaping dark hole, exposed torn meat/bone rim, brutal organic splatter
      aspect = [1.34, 1.56]
      const cy = mid * 0.76
      drawOrganicBloodSoak(c, mid, cy, 55, 50, rng, { lobes: 10, alpha: 0.98, darkCore: true })

      drawBloodDrips(c, mid, cy + 16, 27, 58, 7, rng, 'rgba(150, 9, 14, 0.96)')

      jaggedLoop(c, mid, cy, 34, 32, 22, 0.24, rng)
      c.fillStyle = 'rgba(78, 6, 10, 0.99)'
      c.fill()

      jaggedLoop(c, mid, cy, 27, 25.5, 20, 0.2, rng)
      c.fillStyle = 'rgba(164, 14, 18, 0.97)'
      c.fill()

      drawAnatomicalFleshDetail(c, mid, cy, 20, 31, rng, { boneShards: 7, arterialSpatter: 28, stipple: 16 })

      jaggedLoop(c, mid, cy, 21, 20, 16, 0.18, rng)
      c.fillStyle = 'rgba(7, 1, 2, 1)'
      c.fill()

      // Exposed ivory bone / tendon splinter specks inside torn cavity rim
      c.fillStyle = 'rgba(235, 220, 196, 0.88)'
      for (let i = 0; i < 6; i++) {
        const a = rng() * Math.PI * 2
        c.beginPath()
        c.arc(mid + Math.cos(a) * 19, cy + Math.sin(a) * 19, 1.8 + rng() * 1.5, 0, Math.PI * 2)
        c.fill()
      }

      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, cy / S, 0.18, 0.46, 0.52, 0.36, 0.07, 0.58)
      cooling = {
        mode: 'blood',
        duration: 1.95,
        startColor: 0xffffff,
        endColor: 0x6e2024,
        emissiveStart: 0x000000,
        emissivePeak: 0,
        roughStart: 0.08,
        roughEnd: 0.58,
        metalness: 0.03,
      }
      break
    }

    case 'buckshot_cqb': {
      // Concentrated close-range 12-gauge shred cluster: mangled honeycomb of 7 overlapping pellet cavities
      aspect = [1.26, 1.36]
      drawOrganicBloodSoak(c, mid, mid * 0.92, 54, 48, rng, { lobes: 9, alpha: 0.96, darkCore: true })

      drawBloodDrips(c, mid, mid + 12, 26, 44, 6, rng, 'rgba(140, 8, 13, 0.92)')

      const pellets: readonly [number, number, number][] = [
        [0, 0, 11],
        [-17, -11, 8.5],
        [16, -13, 9],
        [-19, 12, 8],
        [15, 14, 9.5],
        [2, -21, 7.5],
        [-4, 20, 8],
      ]
      for (const [ox, oy, r] of pellets) {
        jaggedLoop(c, mid + ox, mid + oy, r * 1.45, r * 1.4, 12, 0.26, rng)
        c.fillStyle = 'rgba(78, 7, 11, 0.95)'
        c.fill()
        jaggedLoop(c, mid + ox, mid + oy, r * 0.9, r * 0.86, 10, 0.24, rng)
        c.fillStyle = 'rgba(9, 1, 2, 1)'
        c.fill()
        stampRadialProfile(
          height,
          rough,
          NR_PX,
          0,
          0,
          NR_PX,
          (mid + ox) / S,
          (mid + oy) / S,
          (r * 0.8) / S,
          (r * 1.9) / S,
          0.46,
          0.26,
          0.08,
          0.62,
        )
      }
      drawAnatomicalFleshDetail(c, mid, mid, 14, 34, rng, { boneShards: 5, arterialSpatter: 26 })
      cooling = {
        mode: 'blood',
        duration: 1.65,
        startColor: 0xffffff,
        endColor: 0x702226,
        emissiveStart: 0x000000,
        emissivePeak: 0,
        roughStart: 0.09,
        roughEnd: 0.6,
        metalness: 0.03,
      }
      break
    }

    case 'buckshot_pellet': {
      // Compact single 00-buck pellet puncture (used in multi-pellet spread patterns!)
      aspect = [0.85, 0.98]
      drawOrganicBloodSoak(c, mid, mid, 28, 28, rng, { lobes: 5, alpha: 0.9 })

      jaggedLoop(c, mid, mid, 12, 12, 12, 0.2, rng)
      c.fillStyle = 'rgba(42, 8, 10, 0.96)'
      c.fill()
      c.fillStyle = 'rgba(8, 1, 2, 1)'
      c.beginPath()
      c.arc(mid, mid, 7.5, 0, Math.PI * 2)
      c.fill()
      drawFrayedTissueEdge(c, mid, mid, 8, 15, 10, rng, 'rgba(38, 8, 12, 0.72)', 0.65)
      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, 0.5, 0.07, 0.22, 0.4, 0.16, 0.1, 0.72)
      break
    }

    case 'railgun': {
      // 14mm Hypersonic EM sabot: clean oversized carbonized bore + blinding glowing molten cyan/orange rim + violent outer shock bleed
      aspect = [1.18, 1.18]
      // Outer hydrostatic red shock hemorrhage
      const shock = c.createRadialGradient(mid, mid, 18, mid, mid, 58)
      shock.addColorStop(0, 'rgba(20, 14, 14, 0.98)')
      shock.addColorStop(0.46, 'rgba(32, 16, 14, 0.92)')
      shock.addColorStop(0.7, 'rgba(132, 14, 18, 0.76)')
      shock.addColorStop(0.88, 'rgba(86, 10, 14, 0.28)')
      shock.addColorStop(1, 'rgba(40, 4, 6, 0)')
      c.fillStyle = shock
      c.fillRect(0, 0, S, S)

      // Radial charred shock fractures
      c.strokeStyle = 'rgba(18, 12, 12, 0.92)'
      c.lineWidth = 2.4
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + (rng() - 0.5) * 0.2
        c.beginPath()
        c.moveTo(mid + Math.cos(a) * 16, mid + Math.sin(a) * 16)
        c.lineTo(mid + Math.cos(a) * (34 + rng() * 14), mid + Math.sin(a) * (34 + rng() * 14))
        c.stroke()
      }

      // Carbonized vitrified rim
      jaggedLoop(c, mid, mid, 26, 26, 20, 0.12, rng)
      c.fillStyle = 'rgba(14, 13, 15, 0.98)'
      c.fill()

      // Deep hypervelocity clean circular bore
      c.fillStyle = 'rgba(4, 5, 8, 1)'
      c.beginPath()
      c.arc(mid, mid, 16.5, 0, Math.PI * 2)
      c.fill()

      // Glowing superheated inner bore ring & crack embers in emissiveMap!
      if (ec) {
        const eg = ec.createRadialGradient(mid, mid, 10, mid, mid, 30)
        eg.addColorStop(0, 'rgba(140, 140, 140, 1)')
        eg.addColorStop(0.42, 'rgba(255, 255, 255, 1)')
        eg.addColorStop(0.68, 'rgba(185, 185, 185, 0.85)')
        eg.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ec.fillStyle = eg
        ec.fillRect(0, 0, S, S)
      }

      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, 0.5, 0.14, 0.42, 0.48, 0.28, 0.32, 0.88)
      cooling = {
        mode: 'railgun',
        duration: 3.0,
        startColor: 0xffffff,
        endColor: 0xc2b8b8,
        emissiveStart: 0x0ef4ff,
        emissiveMid: 0xff6e14,
        emissivePeak: 2.6,
        roughStart: 0.42,
        roughEnd: 0.88,
        metalness: 0.08,
      }
      break
    }

    case 'phaser': {
      // Directed thermal plasma burn: ZERO blood — blackened carbon crater, glowing magma cracks, blistered char ring
      aspect = [1.14, 1.14]
      const charHalo = c.createRadialGradient(mid, mid, 10, mid, mid, 58)
      charHalo.addColorStop(0, 'rgba(16, 10, 8, 0.99)')
      charHalo.addColorStop(0.5, 'rgba(26, 18, 15, 0.94)')
      charHalo.addColorStop(0.76, 'rgba(42, 28, 22, 0.54)')
      charHalo.addColorStop(1, 'rgba(24, 16, 12, 0)')
      c.fillStyle = charHalo
      c.fillRect(0, 0, S, S)

      // Blistered cracked carbon rim
      jaggedLoop(c, mid, mid, 32, 30, 20, 0.2, rng)
      c.fillStyle = 'rgba(22, 16, 14, 0.98)'
      c.fill()
      jaggedLoop(c, mid, mid, 21, 20, 16, 0.18, rng)
      c.fillStyle = 'rgba(10, 7, 6, 1)'
      c.fill()

      // Glowing magma fissures & molten crater floor in emissiveMap!
      if (ec) {
        const core = ec.createRadialGradient(mid, mid, 2, mid, mid, 32)
        core.addColorStop(0, 'rgba(255, 255, 255, 1)')
        core.addColorStop(0.5, 'rgba(210, 210, 210, 0.92)')
        core.addColorStop(0.78, 'rgba(90, 90, 90, 0.45)')
        core.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ec.fillStyle = core
        ec.fillRect(0, 0, S, S)
        // Dark cracked char islands over molten pool
        ec.fillStyle = 'rgba(0, 0, 0, 0.72)'
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + rng() * 0.4
          const r = 8 + rng() * 14
          ec.beginPath()
          ec.arc(mid + Math.cos(a) * r, mid + Math.sin(a) * r, 3.5 + rng() * 3.5, 0, Math.PI * 2)
          ec.fill()
        }
      }

      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, 0.5, 0.16, 0.42, 0.44, 0.22, 0.85, 0.96)
      cooling = {
        mode: 'thermal',
        duration: 2.5,
        startColor: 0xffffff,
        endColor: 0x26201e,
        emissiveStart: 0xff9a24,
        emissiveMid: 0xd9380c,
        emissivePeak: 2.6,
        roughStart: 0.78,
        roughEnd: 0.95,
        metalness: 0.04,
      }
      break
    }

    case 'saber_slash': {
      // Solaris Lightsaber plasma cleave: dramatic elongated glowing molten trench flanked by blackened carbon char
      aspect = [2.45, 0.68]
      // Outer soot scorch band
      const band = c.createLinearGradient(0, mid - 38, 0, mid + 38)
      band.addColorStop(0, 'rgba(18, 12, 10, 0)')
      band.addColorStop(0.24, 'rgba(22, 15, 12, 0.78)')
      band.addColorStop(0.5, 'rgba(10, 7, 6, 0.99)')
      band.addColorStop(0.76, 'rgba(22, 15, 12, 0.78)')
      band.addColorStop(1, 'rgba(18, 12, 10, 0)')
      c.save()
      c.beginPath()
      c.ellipse(mid, mid, 58, 34, 0, 0, Math.PI * 2)
      c.clip()
      c.fillStyle = band
      c.fillRect(0, 0, S, S)
      c.restore()

      // Deep dark seared groove
      c.fillStyle = 'rgba(8, 5, 4, 1)'
      c.beginPath()
      c.moveTo(10, mid)
      c.quadraticCurveTo(mid, mid - 12, S - 10, mid)
      c.quadraticCurveTo(mid, mid + 12, 10, mid)
      c.closePath()
      c.fill()

      // Blinding white-orange incandescent inner cut seam in emissiveMap
      if (ec) {
        const eg = ec.createLinearGradient(0, mid - 16, 0, mid + 16)
        eg.addColorStop(0, 'rgba(0,0,0,0)')
        eg.addColorStop(0.32, 'rgba(195,195,195,0.85)')
        eg.addColorStop(0.5, 'rgba(255,255,255,1)')
        eg.addColorStop(0.68, 'rgba(195,195,195,0.85)')
        eg.addColorStop(1, 'rgba(0,0,0,0)')
        ec.save()
        ec.beginPath()
        ec.moveTo(10, mid)
        ec.quadraticCurveTo(mid, mid - 16, S - 10, mid)
        ec.quadraticCurveTo(mid, mid + 16, 10, mid)
        ec.closePath()
        ec.clip()
        ec.fillStyle = eg
        ec.fillRect(0, 0, S, S)
        ec.restore()
      }

      stampSlashProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.44, 0.08, 0.46, 0.24, 0.88)
      cooling = {
        mode: 'thermal',
        duration: 2.9,
        startColor: 0xffffff,
        endColor: 0x201916,
        emissiveStart: 0xffba44,
        emissiveMid: 0xe8420e,
        emissivePeak: 3.0,
        roughStart: 0.72,
        roughEnd: 0.94,
        metalness: 0.05,
      }
      break
    }

    case 'katana_slash': {
      // Reaper Phantom Katana: ultra-sleek razor-narrow surgical incision with organic capillary seep & sinuous drips
      aspect = [2.45, 0.68]
      drawOrganicBloodSoak(c, mid, mid, 52, 22, rng, { lobes: 7, alpha: 0.92 })

      drawBloodDrips(c, mid, mid + 3, 34, 42, 6, rng, 'rgba(142, 8, 13, 0.92)')

      // Razor-narrow parted arterial cut
      c.fillStyle = 'rgba(155, 14, 18, 0.97)'
      c.beginPath()
      c.moveTo(8, mid)
      c.quadraticCurveTo(mid, mid - 7.5, S - 8, mid)
      c.quadraticCurveTo(mid, mid + 7.5, 8, mid)
      c.closePath()
      c.fill()

      c.fillStyle = 'rgba(12, 1, 3, 1)'
      c.beginPath()
      c.moveTo(11, mid)
      c.quadraticCurveTo(mid, mid - 3.6, S - 11, mid)
      c.quadraticCurveTo(mid, mid + 3.6, 11, mid)
      c.closePath()
      c.fill()

      // Subtle parted pale-dermis edge + glossy arterial seam along razor incision
      c.strokeStyle = 'rgba(210, 146, 134, 0.48)'
      c.lineWidth = 1.1
      c.beginPath()
      c.moveTo(10, mid)
      c.quadraticCurveTo(mid, mid - 8.2, S - 10, mid)
      c.quadraticCurveTo(mid, mid + 8.2, 10, mid)
      c.stroke()
      stampSlashProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.44, 0.045, 0.46, 0.18, 0.07)
      cooling = {
        mode: 'blood',
        duration: 1.6,
        startColor: 0xffffff,
        endColor: 0x722428,
        emissiveStart: 0x000000,
        emissivePeak: 0,
        roughStart: 0.09,
        roughEnd: 0.6,
        metalness: 0.03,
      }
      break
    }

    case 'blade_slash': {
      // Vanguard Rift Monoblade: heavy ragged tactical gash with torn cloth lip & deep crimson cavity
      aspect = [2.15, 0.84]
      drawOrganicBloodSoak(c, mid, mid, 55, 32, rng, { lobes: 8, alpha: 0.95, darkCore: true })

      drawBloodDrips(c, mid, mid + 5, 32, 46, 7, rng, 'rgba(138, 8, 13, 0.93)')

      // Wider jagged gash lip
      c.fillStyle = 'rgba(126, 10, 14, 0.98)'
      c.beginPath()
      c.moveTo(10, mid)
      c.quadraticCurveTo(mid, mid - 14, S - 10, mid)
      c.quadraticCurveTo(mid, mid + 14, 10, mid)
      c.closePath()
      c.fill()

      // Deep dark incised meat furrow
      c.fillStyle = 'rgba(10, 1, 3, 1)'
      c.beginPath()
      c.moveTo(15, mid)
      c.quadraticCurveTo(mid, mid - 7.5, S - 15, mid)
      c.quadraticCurveTo(mid, mid + 7.5, 15, mid)
      c.closePath()
      c.fill()

      // Torn cloth fibers + ragged striated muscle edges framing the heavy monoblade gash
      drawFrayedTissueEdge(c, mid, mid, 14, 24, 14, rng, 'rgba(32, 10, 12, 0.68)', 0.75)
      stampSlashProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.41, 0.075, 0.49, 0.27, 0.07)
      cooling = {
        mode: 'blood',
        duration: 1.65,
        startColor: 0xffffff,
        endColor: 0x6e2226,
        emissiveStart: 0x000000,
        emissivePeak: 0,
        roughStart: 0.09,
        roughEnd: 0.6,
        metalness: 0.03,
      }
      break
    }

    case 'arc_burn': {
      // High-voltage Lichtenberg dendritic lightning burn — branching electric veins & charred core
      aspect = [1.38, 1.38]
      const charCore = c.createRadialGradient(mid, mid, 3, mid, mid, 44)
      charCore.addColorStop(0, 'rgba(14, 16, 22, 0.96)')
      charCore.addColorStop(0.35, 'rgba(26, 28, 34, 0.76)')
      charCore.addColorStop(0.75, 'rgba(32, 26, 28, 0.25)')
      charCore.addColorStop(1, 'rgba(20, 20, 24, 0)')
      c.fillStyle = charCore
      c.fillRect(0, 0, S, S)

      // Dark charred fractal branches on albedo
      const seedRng = random(4201)
      drawLichtenberg(c, mid, mid, 54, 9, seedRng, 'rgba(14, 16, 22, 0.96)', 4.2)
      // Matching glowing electric-cyan veins on emissiveMap!
      if (ec) {
        const emRng = random(4201)
        const eCore = ec.createRadialGradient(mid, mid, 2, mid, mid, 20)
        eCore.addColorStop(0, 'rgba(255, 255, 255, 1)')
        eCore.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ec.fillStyle = eCore
        ec.fillRect(0, 0, S, S)
        drawLichtenberg(ec, mid, mid, 54, 9, emRng, 'rgba(255, 255, 255, 1)', 3.2)
      }

      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, 0.5, 0.08, 0.34, 0.22, 0.1, 0.86, 0.94)
      cooling = {
        mode: 'arc',
        duration: 2.3,
        startColor: 0xffffff,
        endColor: 0x26282e,
        emissiveStart: 0x10f2ff,
        emissiveMid: 0x107eff,
        emissivePeak: 2.9,
        roughStart: 0.78,
        roughEnd: 0.92,
        metalness: 0.06,
        flicker: true,
      }
      break
    }

    case 'blunt_bruise': {
      // Titan Shock Fist / Seismic Slam / Thrown Crate: bruised purple-crimson contusion & crushed scuff (NO hole!)
      aspect = [1.32, 1.24]
      const bruise = c.createRadialGradient(mid, mid, 4, mid, mid, 56)
      bruise.addColorStop(0, 'rgba(42, 12, 28, 0.88)')
      bruise.addColorStop(0.38, 'rgba(66, 18, 36, 0.74)')
      bruise.addColorStop(0.68, 'rgba(84, 34, 42, 0.38)')
      bruise.addColorStop(1, 'rgba(54, 24, 30, 0)')
      c.fillStyle = bruise
      c.fillRect(0, 0, S, S)

      // Mottled subcutaneous hematoma patches & radial crushed fabric creases
      for (let i = 0; i < 10; i++) {
        const a = rng() * Math.PI * 2
        const r = 6 + rng() * 24
        const rad = 8 + rng() * 14
        const g = c.createRadialGradient(
          mid + Math.cos(a) * r,
          mid + Math.sin(a) * r,
          1,
          mid + Math.cos(a) * r,
          mid + Math.sin(a) * r,
          rad,
        )
        g.addColorStop(0, i % 2 ? 'rgba(34, 10, 24, 0.45)' : 'rgba(98, 18, 28, 0.35)')
        g.addColorStop(1, 'rgba(34, 10, 24, 0)')
        c.fillStyle = g
        c.fillRect(0, 0, S, S)
      }
      c.strokeStyle = 'rgba(28, 12, 18, 0.36)'
      c.lineWidth = 1.6
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + rng() * 0.3
        c.beginPath()
        c.moveTo(mid + Math.cos(a) * 10, mid + Math.sin(a) * 10)
        c.lineTo(mid + Math.cos(a) * (32 + rng() * 14), mid + Math.sin(a) * (32 + rng() * 14))
        c.stroke()
      }

      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, 0.5, 0.22, 0.42, 0.2, 0.1, 0.84, 0.92)
      cooling = {
        mode: 'static',
        duration: 1,
        startColor: 0xffffff,
        endColor: 0xffffff,
        emissiveStart: 0x000000,
        emissivePeak: 0,
        roughStart: 0.84,
        roughEnd: 0.88,
        metalness: 0.02,
      }
      break
    }

    case 'shrapnel': {
      // Frag grenade: charred grey-black blast soot peppered with ragged irregular shrapnel punctures & blood seep
      aspect = [1.4, 1.4]
      const soot = c.createRadialGradient(mid, mid, 6, mid, mid, 58)
      soot.addColorStop(0, 'rgba(20, 16, 14, 0.94)')
      soot.addColorStop(0.5, 'rgba(36, 26, 22, 0.72)')
      soot.addColorStop(0.82, 'rgba(48, 34, 28, 0.26)')
      soot.addColorStop(1, 'rgba(30, 22, 18, 0)')
      c.fillStyle = soot
      c.fillRect(0, 0, S, S)

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + rng() * 0.5
        const r = i === 0 ? 4 : 14 + rng() * 22
        const px = mid + Math.cos(a) * r
        const py = mid + Math.sin(a) * r
        const sr = 4.5 + rng() * 4.5
        const bg = c.createRadialGradient(px, py, 1, px, py, sr * 2.1)
        bg.addColorStop(0, 'rgba(128, 12, 16, 0.9)')
        bg.addColorStop(1, 'rgba(80, 8, 10, 0)')
        c.fillStyle = bg
        c.fillRect(px - sr * 2.2, py - sr * 2.2, sr * 4.4, sr * 4.4)
        jaggedLoop(c, px, py, sr, sr * 0.65, 7, 0.35, rng)
        c.fillStyle = 'rgba(10, 4, 4, 1)'
        c.fill()
        stampRadialProfile(
          height,
          rough,
          NR_PX,
          0,
          0,
          NR_PX,
          px / S,
          py / S,
          sr / S,
          (sr * 2.1) / S,
          0.36,
          0.18,
          0.16,
          0.88,
        )
      }
      drawFrayedTissueEdge(c, mid, mid, 16, 38, 16, rng, 'rgba(24, 14, 12, 0.72)', 0.85)
      cooling = {
        mode: 'blood',
        duration: 1.2,
        startColor: 0xffffff,
        endColor: 0x5c3638,
        emissiveStart: 0x000000,
        emissivePeak: 0,
        roughStart: 0.45,
        roughEnd: 0.9,
        metalness: 0.04,
      }
      break
    }

    case 'armor_ballistic': {
      // Ceramic armor plate crater / helmet ricochet dent: dark lead core, pale radial ceramic fractures, exposed Kevlar/steel glint
      aspect = [1.05, 1.05]
      const dust = c.createRadialGradient(mid, mid, 6, mid, mid, 50)
      dust.addColorStop(0, 'rgba(28, 30, 32, 0.96)')
      dust.addColorStop(0.32, 'rgba(175, 178, 174, 0.82)')
      dust.addColorStop(0.62, 'rgba(120, 124, 120, 0.36)')
      dust.addColorStop(1, 'rgba(80, 82, 80, 0)')
      c.fillStyle = dust
      c.fillRect(0, 0, S, S)

      // Stark radial spiderweb ceramic fractures
      c.strokeStyle = 'rgba(22, 24, 26, 0.92)'
      c.lineWidth = 2.1
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + (rng() - 0.5) * 0.25
        const len = 26 + rng() * 24
        c.beginPath()
        c.moveTo(mid + Math.cos(a) * 8, mid + Math.sin(a) * 8)
        c.lineTo(mid + Math.cos(a + 0.08) * (len * 0.55), mid + Math.sin(a + 0.08) * (len * 0.55))
        c.lineTo(mid + Math.cos(a) * len, mid + Math.sin(a) * len)
        c.stroke()
      }
      // Pale chipped ceramic lip
      jaggedLoop(c, mid, mid, 16, 15, 14, 0.2, rng)
      c.fillStyle = 'rgba(205, 208, 204, 0.92)'
      c.fill()
      // Dark bullet impact core
      jaggedLoop(c, mid, mid, 10, 9.5, 12, 0.16, rng)
      c.fillStyle = 'rgba(16, 18, 20, 1)'
      c.fill()

      // Exposed woven Kevlar fiber strands inside the fractured ceramic crater
      drawFrayedTissueEdge(c, mid, mid, 8, 17, 14, rng, 'rgba(182, 168, 120, 0.55)', 0.7)
      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, 0.5, 0.09, 0.34, 0.42, 0.26, 0.26, 0.86)
      cooling = {
        mode: 'static',
        duration: 1,
        startColor: 0xffffff,
        endColor: 0xffffff,
        emissiveStart: 0x000000,
        emissivePeak: 0,
        roughStart: 0.46,
        roughEnd: 0.46,
        metalness: 0.42,
      }
      break
    }

    case 'armor_melt': {
      // X-4 Phaser bubbling molten slag crater eating into ceramic plate / helmet
      aspect = [1.1, 1.1]
      const scorch = c.createRadialGradient(mid, mid, 8, mid, mid, 56)
      scorch.addColorStop(0, 'rgba(14, 10, 8, 1)')
      scorch.addColorStop(0.45, 'rgba(28, 20, 16, 0.95)')
      scorch.addColorStop(0.76, 'rgba(46, 32, 24, 0.52)')
      scorch.addColorStop(1, 'rgba(24, 18, 14, 0)')
      c.fillStyle = scorch
      c.fillRect(0, 0, S, S)

      jaggedLoop(c, mid, mid, 24, 23, 18, 0.18, rng)
      c.fillStyle = 'rgba(12, 9, 8, 1)'
      c.fill()

      if (ec) {
        const mg = ec.createRadialGradient(mid, mid, 3, mid, mid, 30)
        mg.addColorStop(0, 'rgba(255, 255, 255, 1)')
        mg.addColorStop(0.55, 'rgba(235, 235, 235, 0.95)')
        mg.addColorStop(0.82, 'rgba(110, 110, 110, 0.42)')
        mg.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ec.fillStyle = mg
        ec.fillRect(0, 0, S, S)
      }

      stampRadialProfile(height, rough, NR_PX, 0, 0, NR_PX, 0.5, 0.5, 0.16, 0.38, 0.44, 0.28, 0.35, 0.92)
      cooling = {
        mode: 'thermal',
        duration: 2.7,
        startColor: 0xffffff,
        endColor: 0x241e1c,
        emissiveStart: 0xff9a22,
        emissiveMid: 0xdc3c0c,
        emissivePeak: 2.7,
        roughStart: 0.45,
        roughEnd: 0.88,
        metalness: 0.35,
      }
      break
    }

    case 'chest_cavity_rim':
    case 'chest_cavity_rim_thermal':
    case 'chest_cavity_rim_railgun': {
      // Hollow-center perimeter rim that blends the recessed 3D chest cavity seamlessly into surrounding cloth/armor:
      // Smooth normal profile (zero micro-grain speckle) & transparent jagged center cutout!
      const isThermal = kind === 'chest_cavity_rim_thermal'
      const isRail = kind === 'chest_cavity_rim_railgun'
      height.fill(0.5)
      rough.fill(0.84)
      aspect = [1.85, 1.92]
      const cy = mid * 0.84

      if (isThermal || isRail) {
        const halo = c.createRadialGradient(mid, cy, 24, mid, cy, 58)
        if (isThermal) {
          halo.addColorStop(0, 'rgba(16, 11, 9, 0.96)')
          halo.addColorStop(0.56, 'rgba(26, 18, 15, 0.84)')
          halo.addColorStop(0.82, 'rgba(38, 26, 20, 0.38)')
          halo.addColorStop(1, 'rgba(24, 16, 12, 0)')
        } else {
          halo.addColorStop(0, 'rgba(15, 12, 14, 0.98)')
          halo.addColorStop(0.48, 'rgba(34, 14, 16, 0.88)')
          halo.addColorStop(0.76, 'rgba(110, 12, 16, 0.64)')
          halo.addColorStop(1, 'rgba(40, 4, 6, 0)')
        }
        c.fillStyle = halo
        c.fillRect(0, 0, S, S)
      } else {
        drawOrganicBloodSoak(c, mid, cy, 56, 52, rng, { lobes: 10, alpha: 0.95, darkCore: true })
      }

      if (!isThermal) {
        // Organic arterial splatter & downward wet drips trailing off the lower cavity rim
        drawBloodDrips(c, mid, cy + 20, 26, 40, 6, rng, 'rgba(148, 11, 15, 0.92)')
      }

      // Torn ragged dark cloth/tissue lip framing the organic hollow
      jaggedLoop(c, mid, cy, 37, 32, 20, 0.12, rng)
      c.fillStyle = isThermal
        ? 'rgba(14, 10, 9, 0.96)'
        : isRail
          ? 'rgba(16, 13, 15, 0.96)'
          : 'rgba(74, 7, 11, 0.96)'
      c.fill()

      // Punch clean transparent center window matching the organic ExtrudeGeometry hole!
      c.save()
      c.globalCompositeOperation = 'destination-out'
      jaggedLoop(c, mid, cy, 29.5, 25, 18, 0.09, rng)
      c.fillStyle = '#000000'
      c.fill()
      c.restore()

      if (ec && (isThermal || isRail)) {
        const eg = ec.createRadialGradient(mid, cy, 23, mid, cy, 41)
        eg.addColorStop(0, 'rgba(0, 0, 0, 0)')
        eg.addColorStop(0.32, 'rgba(255, 255, 255, 1)')
        eg.addColorStop(0.68, 'rgba(170, 170, 170, 0.72)')
        eg.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ec.fillStyle = eg
        ec.fillRect(0, 0, S, S)
        ec.save()
        ec.globalCompositeOperation = 'destination-out'
        jaggedLoop(ec, mid, cy, 29, 24.5, 18, 0.09, rng)
        ec.fillStyle = '#000000'
        ec.fill()
        ec.restore()
      }

      stampRadialProfile(
        height,
        rough,
        NR_PX,
        0,
        0,
        NR_PX,
        0.5,
        cy / S,
        0.25,
        0.44,
        0.16,
        0.08,
        isThermal ? 0.84 : 0.34,
        0.86,
      )
      cooling = isRail
        ? {
            mode: 'railgun',
            duration: 3.0,
            startColor: 0xffffff,
            endColor: 0xbcb2b2,
            emissiveStart: 0x0ef4ff,
            emissiveMid: 0xff6e14,
            emissivePeak: 2.5,
            roughStart: 0.52,
            roughEnd: 0.9,
            metalness: 0.06,
          }
        : isThermal
          ? {
              mode: 'thermal',
              duration: 2.8,
              startColor: 0xffffff,
              endColor: 0x241d1b,
              emissiveStart: 0xff9a24,
              emissiveMid: 0xd9380c,
              emissivePeak: 2.6,
              roughStart: 0.8,
              roughEnd: 0.95,
              metalness: 0.04,
            }
          : {
              mode: 'blood',
              duration: 1.9,
              startColor: 0xffffff,
              endColor: 0x8e4e52,
              emissiveStart: 0x000000,
              emissivePeak: 0,
              roughStart: 0.18,
              roughEnd: 0.68,
              metalness: 0.03,
            }
      break
    }
  }

  const map = finalizeCanvasTexture(albCanvas, true)
  const emissiveMap = emCanvas ? finalizeCanvasTexture(emCanvas, true) : null
  const { normalMap, roughnessMap } = buildDecalPbrMaps(height, rough, NR_PX, NR_PX, 2.75, 1, 1)

  return { map, normalMap, roughnessMap, emissiveMap, aspect, cooling }
}

export const CORE_WOUND_KINDS: readonly WoundKind[] = [
  'bullet_pinhole',
  'smart_micro',
  'bullet_small',
  'bullet_heavy',
  'bullet_exit',
  'railgun',
  'shrapnel',
  'chest_cavity_rim',
  'chest_cavity_rim_railgun',
]

export const ALL_WOUND_KINDS: readonly WoundKind[] = [
  'bullet_pinhole',
  'smart_micro',
  'bullet_small',
  'bullet_exit',
  'bullet_heavy',
  'buckshot_cqb',
  'buckshot_pellet',
  'railgun',
  'phaser',
  'saber_slash',
  'katana_slash',
  'blade_slash',
  'arc_burn',
  'blunt_bruise',
  'shrapnel',
  'armor_ballistic',
  'armor_melt',
  'chest_cavity_rim',
  'chest_cavity_rim_thermal',
  'chest_cavity_rim_railgun',
]

export function getWoundTextureSet(kind: WoundKind): WoundTextureSet {
  let set = woundCache.get(kind)
  if (!set) {
    set = buildWoundTextureSet(kind)
    woundCache.set(kind, set)
  }
  return set
}

export function hasWoundTextureSet(kind: WoundKind): boolean {
  return woundCache.has(kind)
}

/** Pre-build requested wound texture sets and return all generated GPU textures for eager upload. */
export function prewarmWoundTextures(kinds: readonly WoundKind[] = CORE_WOUND_KINDS): T.Texture[] {
  const out: T.Texture[] = []
  for (let i = 0; i < kinds.length; i++) {
    const set = getWoundTextureSet(kinds[i])
    out.push(set.map, set.normalMap, set.roughnessMap)
    if (set.emissiveMap) out.push(set.emissiveMap)
  }
  return out
}

// ============================================================================
// PART 2: 20-TILE (4×5, 1024×1280) PBR WORLD & PROP IMPACT DECAL ATLAS
// ============================================================================

let cachedAtlas: WorldDecalAtlas | null = null

export function tileUvRect(tile: WorldDecalTile): [number, number, number, number] {
  const idx = WORLD_TILE_INDEX[tile]
  const col = idx % ATLAS_GRID_X
  const row = Math.floor(idx / ATLAS_GRID_X)
  const insetX = 0.0025
  const insetY = 0.002
  const stepX = 1 / ATLAS_GRID_X
  const stepY = 1 / ATLAS_GRID_Y
  return [
    col * stepX + insetX,
    (ATLAS_GRID_Y - 1 - row) * stepY + insetY,
    stepX - insetX * 2,
    stepY - insetY * 2,
  ]
}

/**
 * Paint an organic jagged tapered masonry stress fissure (never a uniform cartoon spoke line!).
 */
function drawTaperedFracture(
  c: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  angle: number,
  length: number,
  startWidth: number,
  rng: () => number,
  color: string,
  subBranch = true,
) {
  const segs = 5 + Math.floor(rng() * 3)
  let px = x0
  let py = y0
  let ang = angle
  c.save()
  c.strokeStyle = color
  c.lineCap = 'round'
  for (let s = 0; s < segs; s++) {
    const t = s / segs
    ang += (rng() - 0.5) * 0.44
    const stepLen = (length / segs) * (0.72 + rng() * 0.56)
    const nx = px + Math.cos(ang) * stepLen
    const ny = py + Math.sin(ang) * stepLen
    c.lineWidth = Math.max(0.45, startWidth * (1 - t * 0.88))
    c.beginPath()
    c.moveTo(px, py)
    c.lineTo(nx, ny)
    c.stroke()
    if (subBranch && s >= 1 && s <= segs - 2 && rng() < 0.48) {
      const fork = ang + (rng() < 0.5 ? -1 : 1) * (0.38 + rng() * 0.52)
      drawTaperedFracture(
        c,
        nx,
        ny,
        fork,
        length * (0.32 + rng() * 0.22),
        startWidth * 0.46,
        rng,
        color,
        false,
      )
    }
    px = nx
    py = ny
  }
  c.restore()
}

/**
 * Paint an irregular multi-lobe pulverized mortar/dust apron (eliminates smooth circular airbrush blobs!).
 */
function drawOrganicDustApron(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rng: () => number,
  rgb: readonly [number, number, number],
  maxAlpha: number,
  lobes = 7,
) {
  const [cr, cg, cb] = rgb
  c.save()
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + (rng() - 0.5) * 0.65
    const dist = radius * (0.1 + rng() * 0.28)
    const lx = cx + Math.cos(a) * dist
    const ly = cy + Math.sin(a) * dist
    const lr = radius * (0.48 + rng() * 0.42)
    const g = c.createRadialGradient(lx, ly, lr * 0.08, lx, ly, lr)
    g.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${maxAlpha * 0.72})`)
    g.addColorStop(0.55, `rgba(${cr}, ${cg}, ${cb}, ${maxAlpha * 0.34})`)
    g.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`)
    c.fillStyle = g
    c.beginPath()
    c.ellipse(lx, ly, lr, lr * (0.72 + rng() * 0.36), a, 0, Math.PI * 2)
    c.fill()
  }
  // Fine pulverized powder micro-specks scattered asymmetrically around impact rim
  for (let i = 0; i < 28; i++) {
    const a = rng() * Math.PI * 2
    const d = radius * (0.28 + rng() * 0.68)
    const sx = cx + Math.cos(a) * d
    const sy = cy + Math.sin(a) * d
    c.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${maxAlpha * (0.18 + rng() * 0.36)})`
    c.beginPath()
    c.arc(sx, sy, 0.9 + rng() * 2.2, 0, Math.PI * 2)
    c.fill()
  }
  c.restore()
}

/**
 * Paint realistic fractured aggregate grit & micro-chips inside a spalled masonry pocket.
 */
function drawConcreteAggregate(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  count: number,
  rng: () => number,
) {
  c.save()
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2
    const d = rInner + rng() * Math.max(2, rOuter - rInner)
    const gx = cx + Math.cos(a) * d
    const gy = cy + Math.sin(a) * d
    const rx = 1.4 + rng() * 3.4
    const ry = 1.0 + rng() * 2.4
    const tone =
      i % 3 === 0
        ? 'rgba(226, 220, 208, 0.88)'
        : i % 3 === 1
          ? 'rgba(138, 130, 120, 0.86)'
          : 'rgba(64, 58, 52, 0.85)'
    c.fillStyle = tone
    c.beginPath()
    c.ellipse(gx, gy, rx, ry, rng() * Math.PI, 0, Math.PI * 2)
    c.fill()
  }
  c.restore()
}

/**
 * Build a shared curved cylindrical patch geometry that wraps flush around dynamic steel fuel barrels
 * (`R = BARREL_DECAL_RADIUS`) with exact atlas tile UVs — zero sticking-out flat quad corners!
 */
function buildBarrelCurvedPatchGeo(
  tile: WorldDecalTile,
  arcWidth: number,
  radius = BARREL_DECAL_RADIUS,
  segsX = 8,
): T.BufferGeometry {
  const [ox, oy, sx, sy] = tileUvRect(tile)
  const cols = segsX + 1
  const positions = new Float32Array(cols * 2 * 3)
  const normals = new Float32Array(cols * 2 * 3)
  const uvs = new Float32Array(cols * 2 * 2)
  const indices: number[] = []
  const maxTheta = arcWidth / radius

  for (let i = 0; i < cols; i++) {
    const u = i / segsX
    const theta = (u - 0.5) * maxTheta
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    const px = sinT * radius
    const pz = (cosT - 1) * radius
    const nx = sinT
    const nz = cosT

    for (let row = 0; row < 2; row++) {
      const v = row === 0 ? 1 : 0 // row 0 top (+0.5), row 1 bottom (-0.5)
      const py = row === 0 ? 0.5 : -0.5
      const vi = i * 2 + row
      positions[vi * 3] = px
      positions[vi * 3 + 1] = py
      positions[vi * 3 + 2] = pz
      normals[vi * 3] = nx
      normals[vi * 3 + 1] = 0
      normals[vi * 3 + 2] = nz
      uvs[vi * 2] = ox + u * sx
      uvs[vi * 2 + 1] = oy + v * sy
    }
    if (i < segsX) {
      const a = i * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      indices.push(a, b, c, b, d, c)
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3))
  geo.setAttribute('normal', new T.BufferAttribute(normals, 3))
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeBoundingSphere()
  geo.userData.shared = true
  return geo
}

export function getWorldDecalAtlas(): WorldDecalAtlas {
  if (cachedAtlas) return cachedAtlas

  const hiRes = !isSoftwareRenderMode()
  const tilePx = hiRes ? 512 : 256
  const tileScale = tilePx / ATLAS_LOGICAL_TILE_PX
  const atlasW = ATLAS_GRID_X * tilePx
  const atlasH = ATLAS_GRID_Y * tilePx
  const nrTilePx = hiRes ? 256 : 128
  const nrW = ATLAS_GRID_X * nrTilePx
  const nrH = ATLAS_GRID_Y * nrTilePx

  const { canvas: albCanvas, ctx: c } = makeCanvas(atlasW, atlasH)
  const { canvas: emCanvas, ctx: ec } = makeCanvas(atlasW, atlasH)
  ec.fillStyle = '#000000'
  ec.fillRect(0, 0, atlasW, atlasH)
  c.scale(tileScale, tileScale)
  ec.scale(tileScale, tileScale)

  const height = new Float32Array(nrW * nrH).fill(0.5)
  const rough = new Float32Array(nrW * nrH).fill(0.86)
  const rng = random(9041)

  const drawTile = (
    tile: WorldDecalTile,
    fn: (
      cx: number,
      cy: number,
      ox: number,
      oy: number,
      nrOx: number,
      nrOy: number,
      tRng: () => number,
    ) => void,
  ) => {
    const idx = WORLD_TILE_INDEX[tile]
    const col = idx % ATLAS_GRID_X
    const row = Math.floor(idx / ATLAS_GRID_X)
    const ox = col * ATLAS_LOGICAL_TILE_PX
    const oy = row * ATLAS_LOGICAL_TILE_PX
    const nrOx = col * nrTilePx
    const nrOy = row * nrTilePx
    const pad = 12
    c.save()
    c.beginPath()
    c.rect(ox + pad, oy + pad, ATLAS_LOGICAL_TILE_PX - pad * 2, ATLAS_LOGICAL_TILE_PX - pad * 2)
    c.clip()
    ec.save()
    ec.beginPath()
    ec.rect(ox + pad, oy + pad, ATLAS_LOGICAL_TILE_PX - pad * 2, ATLAS_LOGICAL_TILE_PX - pad * 2)
    ec.clip()
    fn(
      ox + ATLAS_LOGICAL_TILE_PX * 0.5,
      oy + ATLAS_LOGICAL_TILE_PX * 0.5,
      ox,
      oy,
      nrOx,
      nrOy,
      random(7100 + idx * 337),
    )
    c.restore()
    ec.restore()
  }

  // Tile 0: concrete_small (photorealistic 5.56mm spall cone: pale fractured mortar collar, fine hairline cracks, crisp dark bore!)
  drawTile('concrete_small', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 86, r, [204, 198, 188], 0.48, 7)

    // Irregular stepped outer chipped concrete lip
    jaggedLoop(c, cx + 1.5, cy - 1, 46, 42, 22, 0.22, r)
    const lipG = c.createRadialGradient(cx + 5, cy + 7, 8, cx, cy, 52)
    lipG.addColorStop(0, 'rgba(136, 128, 118, 0.96)')
    lipG.addColorStop(0.55, 'rgba(210, 204, 192, 0.94)')
    lipG.addColorStop(1, 'rgba(176, 168, 156, 0.72)')
    c.fillStyle = lipG
    c.fill()

    // Fine tapered hairline stress fractures (organic, delicate, zero stick-figure lines!)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (r() - 0.5) * 0.65
      drawTaperedFracture(
        c,
        cx + Math.cos(a) * 18,
        cy + Math.sin(a) * 18,
        a,
        28 + r() * 34,
        1.65,
        r,
        'rgba(46, 42, 38, 0.76)',
        i % 2 === 0,
      )
    }

    // Inner recessed shadowed fracture shelf + subtle sunlit lower bevel
    jaggedLoop(c, cx, cy, 29, 27, 18, 0.2, r)
    const wallG = c.createLinearGradient(cx, cy - 28, cx, cy + 28)
    wallG.addColorStop(0, 'rgba(42, 38, 34, 0.98)')
    wallG.addColorStop(0.55, 'rgba(92, 86, 78, 0.96)')
    wallG.addColorStop(1, 'rgba(186, 178, 166, 0.94)')
    c.fillStyle = wallG
    c.fill()

    drawConcreteAggregate(c, cx, cy, 16, 44, 24, r)

    // Deep dark crisp 5.56mm bullet bore + faint propellant carbon smudge
    const soot = c.createRadialGradient(cx, cy, 6, cx, cy, 24)
    soot.addColorStop(0, 'rgba(12, 11, 10, 0.98)')
    soot.addColorStop(0.55, 'rgba(26, 23, 20, 0.65)')
    soot.addColorStop(1, 'rgba(26, 23, 20, 0)')
    c.fillStyle = soot
    c.beginPath()
    c.arc(cx, cy, 24, 0, Math.PI * 2)
    c.fill()

    jaggedLoop(c, cx - 0.5, cy + 0.5, 14, 13.5, 14, 0.16, r)
    c.fillStyle = 'rgba(10, 9, 8, 1)'
    c.fill()

    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.08, 0.28, 0.45, 0.14, 0.94, 0.96)
  })

  // Tile 1: concrete_heavy (visceral .50 BMG terraced masonry blowout: exposed aggregate shelves, deep shadowed cavity, delicate branching cracks!)
  drawTile('concrete_heavy', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 106, r, [198, 192, 180], 0.56, 8)

    // Outer stepped chipped limestone spall apron (asymmetric blown-out chunks!)
    jaggedLoop(c, cx + 2, cy - 2, 72, 65, 26, 0.24, r)
    const shelfG = c.createLinearGradient(cx - 20, cy - 68, cx + 20, cy + 68)
    shelfG.addColorStop(0, 'rgba(122, 115, 106, 0.92)')
    shelfG.addColorStop(0.45, 'rgba(196, 189, 178, 0.95)')
    shelfG.addColorStop(1, 'rgba(218, 212, 200, 0.96)')
    c.fillStyle = shelfG
    c.fill()

    // Branching tapered structural cracks radiating naturally into intact wall
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (r() - 0.5) * 0.55
      drawTaperedFracture(
        c,
        cx + Math.cos(a) * 28,
        cy + Math.sin(a) * 28,
        a,
        42 + r() * 44,
        2.15,
        r,
        'rgba(34, 30, 26, 0.84)',
        true,
      )
    }

    // Secondary recessed concrete fracture terrace
    jaggedLoop(c, cx - 1, cy + 1, 47, 43, 22, 0.22, r)
    const midG = c.createLinearGradient(cx, cy - 45, cx, cy + 45)
    midG.addColorStop(0, 'rgba(36, 33, 30, 0.98)')
    midG.addColorStop(0.55, 'rgba(78, 72, 66, 0.97)')
    midG.addColorStop(1, 'rgba(154, 146, 136, 0.95)')
    c.fillStyle = midG
    c.fill()

    drawConcreteAggregate(c, cx, cy, 24, 68, 42, r)

    // Deep shadowed anti-materiel entry core
    jaggedLoop(c, cx - 1.5, cy + 1.5, 25, 23, 16, 0.2, r)
    const coreG = c.createRadialGradient(cx, cy, 3, cx, cy, 28)
    coreG.addColorStop(0, 'rgba(7, 6, 5, 1)')
    coreG.addColorStop(0.72, 'rgba(16, 14, 12, 0.99)')
    coreG.addColorStop(1, 'rgba(48, 44, 39, 0.92)')
    c.fillStyle = coreG
    c.fill()

    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.13, 0.39, 0.49, 0.22, 0.95, 0.97)
  })

  // Tile 2: concrete_pellet (crisp compact buckshot / 4.2mm concrete chip pockmark)
  drawTile('concrete_pellet', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 62, r, [196, 190, 178], 0.42, 5)
    jaggedLoop(c, cx, cy, 28, 25, 16, 0.22, r)
    const g = c.createLinearGradient(cx, cy - 26, cx, cy + 26)
    g.addColorStop(0, 'rgba(78, 72, 66, 0.94)')
    g.addColorStop(0.6, 'rgba(176, 168, 156, 0.92)')
    g.addColorStop(1, 'rgba(208, 202, 190, 0.9)')
    c.fillStyle = g
    c.fill()
    drawConcreteAggregate(c, cx, cy, 10, 28, 12, r)
    jaggedLoop(c, cx, cy, 12, 11.5, 12, 0.18, r)
    c.fillStyle = 'rgba(14, 13, 12, 1)'
    c.fill()
    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.06, 0.2, 0.38, 0.1, 0.93, 0.96)
  })

  // Tile 3: concrete_blunt (Titan Shock Fist / heavy blunt impact: spiderweb crushed concrete fracture)
  drawTile('concrete_blunt', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 104, r, [178, 170, 158], 0.44, 7)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + (r() - 0.5) * 0.28
      drawTaperedFracture(
        c,
        cx + Math.cos(a) * 6,
        cy + Math.sin(a) * 6,
        a,
        44 + r() * 52,
        2.3,
        r,
        'rgba(30, 26, 23, 0.84)',
        i % 2 === 0,
      )
    }
    c.strokeStyle = 'rgba(40, 36, 32, 0.58)'
    c.lineWidth = 1.6
    for (const rad of [22, 44, 68]) {
      jaggedLoop(c, cx, cy, rad, rad * 0.93, 20, 0.14, r)
      c.stroke()
    }
    drawConcreteAggregate(c, cx, cy, 8, 52, 22, r)
    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.14, 0.4, 0.3, 0.14, 0.93, 0.96)
  })

  // Tile 4: metal_small (crisp 5.56mm steel perforation: dark bore, specular curled silver burr, chipped paint collar & carbon ring!)
  drawTile('metal_small', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    // Subtle dark carbon-propellant & flaked paint collar
    const scorch = c.createRadialGradient(cx, cy, 10, cx, cy, 74)
    scorch.addColorStop(0, 'rgba(14, 16, 18, 0.94)')
    scorch.addColorStop(0.38, 'rgba(30, 33, 38, 0.54)')
    scorch.addColorStop(0.72, 'rgba(42, 44, 48, 0.14)')
    scorch.addColorStop(1, 'rgba(24, 26, 28, 0)')
    c.fillStyle = scorch
    c.beginPath()
    c.arc(cx, cy, 74, 0, Math.PI * 2)
    c.fill()

    // Irregular flaked-off paint border revealing brushed raw galvanized steel underneath
    jaggedLoop(c, cx, cy, 35, 33, 22, 0.22, r)
    const rimG = c.createLinearGradient(cx - 28, cy - 28, cx + 28, cy + 28)
    rimG.addColorStop(0, 'rgba(244, 248, 252, 0.98)')
    rimG.addColorStop(0.45, 'rgba(176, 184, 194, 0.94)')
    rimG.addColorStop(0.8, 'rgba(94, 100, 108, 0.9)')
    rimG.addColorStop(1, 'rgba(222, 230, 238, 0.94)')
    c.fillStyle = rimG
    c.fill()

    // Fine metallic radial scratch streaks
    c.strokeStyle = 'rgba(232, 238, 246, 0.58)'
    for (let i = 0; i < 8; i++) {
      const a = r() * Math.PI * 2
      c.lineWidth = 0.8 + r() * 1.1
      c.beginPath()
      c.moveTo(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18)
      c.lineTo(cx + Math.cos(a) * (36 + r() * 24), cy + Math.sin(a) * (36 + r() * 24))
      c.stroke()
    }

    // Crisp dark metal bore + upturned silver inner burr highlight
    jaggedLoop(c, cx, cy, 17, 16, 16, 0.14, r)
    c.fillStyle = 'rgba(7, 8, 10, 1)'
    c.fill()
    c.strokeStyle = 'rgba(246, 250, 255, 0.85)'
    c.lineWidth = 1.6
    c.beginPath()
    c.arc(cx - 1, cy - 1, 17.5, -Math.PI * 0.85, Math.PI * 0.2)
    c.stroke()

    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.08, 0.25, 0.44, 0.34, 0.16, 0.78)
  })

  // Tile 5: metal_heavy (.50 BMG torn-steel breach: peeled metallic burrs, heat-blued rim & crisp dark penetration!)
  drawTile('metal_heavy', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    const scorch = c.createRadialGradient(cx, cy, 18, cx, cy, 98)
    scorch.addColorStop(0, 'rgba(8, 9, 11, 0.98)')
    scorch.addColorStop(0.42, 'rgba(24, 26, 30, 0.72)')
    scorch.addColorStop(0.75, 'rgba(42, 38, 36, 0.24)')
    scorch.addColorStop(1, 'rgba(20, 20, 22, 0)')
    c.fillStyle = scorch
    c.beginPath()
    c.arc(cx, cy, 98, 0, Math.PI * 2)
    c.fill()

    // Irregular chipped-paint steel halo
    jaggedLoop(c, cx, cy, 56, 53, 24, 0.2, r)
    c.fillStyle = 'rgba(116, 124, 134, 0.88)'
    c.fill()

    // Asymmetric curled bare-steel tear flaps (organic widths & bevel shading, never uniform star points!)
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + (r() - 0.5) * 0.42
      const spread = 0.2 + r() * 0.16
      const rTip = 46 + r() * 24
      const g = c.createLinearGradient(
        cx + Math.cos(a) * 20,
        cy + Math.sin(a) * 20,
        cx + Math.cos(a) * rTip,
        cy + Math.sin(a) * rTip,
      )
      g.addColorStop(0, 'rgba(72, 78, 86, 0.96)')
      g.addColorStop(0.55, 'rgba(218, 226, 236, 0.96)')
      g.addColorStop(1, 'rgba(248, 252, 255, 0.98)')
      c.fillStyle = g
      c.beginPath()
      c.moveTo(cx + Math.cos(a - spread) * 22, cy + Math.sin(a - spread) * 22)
      c.lineTo(cx + Math.cos(a - spread * 0.3) * rTip, cy + Math.sin(a - spread * 0.3) * rTip)
      c.lineTo(
        cx + Math.cos(a + spread * 0.4) * (rTip * 0.92),
        cy + Math.sin(a + spread * 0.4) * (rTip * 0.92),
      )
      c.lineTo(cx + Math.cos(a + spread) * 22, cy + Math.sin(a + spread) * 22)
      c.closePath()
      c.fill()
      c.strokeStyle = 'rgba(26, 30, 34, 0.72)'
      c.lineWidth = 1.4
      c.stroke()
    }

    // Deep ragged blown-in metal breach hole
    jaggedLoop(c, cx, cy, 32, 30, 18, 0.22, r)
    c.fillStyle = 'rgba(5, 6, 8, 1)'
    c.fill()

    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.14, 0.38, 0.48, 0.4, 0.15, 0.74)
  })

  // Tile 6: metal_pellet (hammered buckshot dimple with gleaming bare-steel scuff)
  drawTile('metal_pellet', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    const dent = c.createRadialGradient(cx, cy, 4, cx, cy, 48)
    dent.addColorStop(0, 'rgba(26, 30, 34, 0.95)')
    dent.addColorStop(0.42, 'rgba(206, 214, 224, 0.88)')
    dent.addColorStop(0.74, 'rgba(72, 76, 82, 0.28)')
    dent.addColorStop(1, 'rgba(34, 36, 40, 0)')
    c.fillStyle = dent
    c.beginPath()
    c.arc(cx, cy, 48, 0, Math.PI * 2)
    c.fill()
    jaggedLoop(c, cx, cy, 15, 14, 12, 0.16, r)
    c.fillStyle = 'rgba(22, 26, 30, 0.96)'
    c.fill()
    c.fillStyle = 'rgba(242, 248, 255, 0.88)'
    c.beginPath()
    c.arc(cx - 4, cy - 4, 4.8, 0, Math.PI * 2)
    c.fill()
    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.07, 0.21, 0.32, 0.22, 0.16, 0.76)
  })

  // Tile 7: metal_slash (Katana / Monoblade razor silver steel gouge with chipped paint edge)
  drawTile('metal_slash', (cx, cy, ox, oy, nrOx, nrOy, _r) => {
    c.fillStyle = 'rgba(24, 26, 30, 0.68)'
    c.beginPath()
    c.moveTo(ox + 18, cy)
    c.quadraticCurveTo(cx, cy - 22, ox + ATLAS_LOGICAL_TILE_PX - 18, cy)
    c.quadraticCurveTo(cx, cy + 22, ox + 18, cy)
    c.closePath()
    c.fill()

    const steelGrad = c.createLinearGradient(0, cy - 14, 0, cy + 14)
    steelGrad.addColorStop(0, 'rgba(148, 158, 168, 0.9)')
    steelGrad.addColorStop(0.32, 'rgba(250, 253, 255, 1)')
    steelGrad.addColorStop(0.54, 'rgba(22, 25, 29, 1)')
    steelGrad.addColorStop(0.76, 'rgba(232, 238, 246, 0.96)')
    steelGrad.addColorStop(1, 'rgba(136, 144, 154, 0.84)')
    c.fillStyle = steelGrad
    c.beginPath()
    c.moveTo(ox + 22, cy)
    c.quadraticCurveTo(cx, cy - 13, ox + ATLAS_LOGICAL_TILE_PX - 22, cy)
    c.quadraticCurveTo(cx, cy + 13, ox + 22, cy)
    c.closePath()
    c.fill()
    stampSlashProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.42, 0.055, 0.38, 0.26, 0.15)
  })

  // Tile 8: sand_crater (natural disturbed desert sand pit with organic asymmetric ejecta rim)
  drawTile('sand_crater', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 104, r, [218, 178, 128], 0.54, 8)
    const rim = c.createRadialGradient(cx, cy, 18, cx, cy, 94)
    rim.addColorStop(0, 'rgba(84, 52, 30, 0.94)')
    rim.addColorStop(0.38, 'rgba(122, 82, 48, 0.82)')
    rim.addColorStop(0.66, 'rgba(224, 184, 134, 0.64)')
    rim.addColorStop(1, 'rgba(196, 152, 102, 0)')
    c.fillStyle = rim
    c.beginPath()
    c.arc(cx, cy, 94, 0, Math.PI * 2)
    c.fill()

    // Organic sand splash streaks
    c.fillStyle = 'rgba(226, 188, 138, 0.38)'
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + (r() - 0.5) * 0.35
      const len = 54 + r() * 44
      c.beginPath()
      c.moveTo(cx + Math.cos(a - 0.1) * 26, cy + Math.sin(a - 0.1) * 26)
      c.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len)
      c.lineTo(cx + Math.cos(a + 0.1) * 26, cy + Math.sin(a + 0.1) * 26)
      c.closePath()
      c.fill()
    }
    jaggedLoop(c, cx, cy, 30, 28, 18, 0.2, r)
    c.fillStyle = 'rgba(68, 42, 22, 0.95)'
    c.fill()
    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.14, 0.39, 0.42, 0.24, 0.94, 0.92)
  })

  // Tile 9: glass_shatter (razor-crisp tempered glass spiderweb + powdery frosted bullseye collar, zero muddy grey blob!)
  drawTile('glass_shatter', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    const frost = c.createRadialGradient(cx, cy, 6, cx, cy, 46)
    frost.addColorStop(0, 'rgba(12, 18, 24, 0.92)')
    frost.addColorStop(0.32, 'rgba(232, 248, 255, 0.88)')
    frost.addColorStop(0.68, 'rgba(210, 238, 252, 0.32)')
    frost.addColorStop(1, 'rgba(200, 232, 248, 0)')
    c.fillStyle = frost
    c.beginPath()
    c.arc(cx, cy, 46, 0, Math.PI * 2)
    c.fill()

    // Crisp tapered crystalline radial stress cracks
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (r() - 0.5) * 0.24
      drawTaperedFracture(
        c,
        cx + Math.cos(a) * 9,
        cy + Math.sin(a) * 9,
        a,
        44 + r() * 58,
        1.7,
        r,
        'rgba(244, 252, 255, 0.92)',
        i % 3 === 0,
      )
    }
    c.strokeStyle = 'rgba(234, 248, 255, 0.72)'
    c.lineWidth = 1.25
    for (const rad of [20, 38, 60]) {
      jaggedLoop(c, cx, cy, rad, rad * 0.95, 18, 0.1, r)
      c.stroke()
    }
    jaggedLoop(c, cx, cy, 12, 11.5, 12, 0.18, r)
    c.fillStyle = 'rgba(6, 12, 18, 0.96)'
    c.fill()
    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.07, 0.34, 0.34, 0.12, 0.12, 0.28)
  })

  // Tile 10: concrete_slash (cold-steel chisel score mark on concrete)
  drawTile('concrete_slash', (cx, cy, ox, oy, nrOx, nrOy, _r) => {
    c.fillStyle = 'rgba(186, 178, 166, 0.68)'
    c.beginPath()
    c.moveTo(ox + 22, cy)
    c.quadraticCurveTo(cx, cy - 18, ox + ATLAS_LOGICAL_TILE_PX - 22, cy)
    c.quadraticCurveTo(cx, cy + 18, ox + 22, cy)
    c.closePath()
    c.fill()
    c.fillStyle = 'rgba(24, 21, 18, 0.96)'
    c.beginPath()
    c.moveTo(ox + 26, cy)
    c.quadraticCurveTo(cx, cy - 6.5, ox + ATLAS_LOGICAL_TILE_PX - 26, cy)
    c.quadraticCurveTo(cx, cy + 6.5, ox + 26, cy)
    c.closePath()
    c.fill()
    stampSlashProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.4, 0.045, 0.34, 0.14, 0.92)
  })

  // Tile 11: blast_crater (Grenade / rocket detonation soot blast crater with shrapnel pockmarks)
  drawTile('blast_crater', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 112, r, [26, 22, 19], 0.88, 9)
    const soot = c.createRadialGradient(cx, cy, 12, cx, cy, 98)
    soot.addColorStop(0, 'rgba(9, 8, 7, 0.98)')
    soot.addColorStop(0.4, 'rgba(22, 19, 16, 0.86)')
    soot.addColorStop(0.72, 'rgba(38, 32, 28, 0.36)')
    soot.addColorStop(1, 'rgba(26, 22, 18, 0)')
    c.fillStyle = soot
    c.beginPath()
    c.arc(cx, cy, 98, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = 'rgba(18, 15, 13, 0.52)'
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + (r() - 0.5) * 0.24
      const len = 64 + r() * 44
      c.beginPath()
      c.moveTo(cx + Math.cos(a - 0.07) * 24, cy + Math.sin(a - 0.07) * 24)
      c.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len)
      c.lineTo(cx + Math.cos(a + 0.07) * 24, cy + Math.sin(a + 0.07) * 24)
      c.closePath()
      c.fill()
    }
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2
      const d = 22 + r() * 58
      c.fillStyle = 'rgba(8, 7, 6, 0.96)'
      c.beginPath()
      c.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2.2 + r() * 3.8, 0, Math.PI * 2)
      c.fill()
    }
    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.16, 0.44, 0.42, 0.16, 0.96, 0.96)
  })

  // Tile 12: railgun_bore (M-90 hypersonic vitrified bore + organic supersonic fissures + glowing heated collar!)
  drawTile('railgun_bore', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 98, r, [44, 46, 52], 0.62, 7)

    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + (r() - 0.5) * 0.42
      drawTaperedFracture(
        c,
        cx + Math.cos(a) * 26,
        cy + Math.sin(a) * 26,
        a,
        42 + r() * 44,
        2.2,
        r,
        'rgba(18, 20, 24, 0.86)',
        i % 2 === 0,
      )
    }

    jaggedLoop(c, cx, cy, 44, 42, 22, 0.13, r)
    c.fillStyle = 'rgba(22, 26, 32, 0.98)'
    c.fill()
    c.fillStyle = 'rgba(4, 6, 10, 1)'
    c.beginPath()
    c.arc(cx, cy, 26, 0, Math.PI * 2)
    c.fill()

    const eg = ec.createRadialGradient(cx, cy, 12, cx, cy, 56)
    eg.addColorStop(0, 'rgba(40, 40, 40, 1)')
    eg.addColorStop(0.42, 'rgba(255, 255, 255, 1)')
    eg.addColorStop(0.66, 'rgba(205, 205, 205, 0.88)')
    eg.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ec.fillStyle = eg
    ec.fillRect(cx - 70, cy - 70, 140, 140)

    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.12, 0.38, 0.49, 0.28, 0.22, 0.88)
  })

  // Tile 13: phaser_melt (X-4 Phaser bubbling molten slag melt pit + organic char soot halo)
  drawTile('phaser_melt', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 98, r, [24, 18, 15], 0.78, 8)
    jaggedLoop(c, cx, cy, 48, 44, 22, 0.2, r)
    c.fillStyle = 'rgba(11, 8, 7, 1)'
    c.fill()

    const mg = ec.createRadialGradient(cx, cy, 5, cx, cy, 58)
    mg.addColorStop(0, 'rgba(255, 255, 255, 1)')
    mg.addColorStop(0.54, 'rgba(228, 228, 228, 0.9)')
    mg.addColorStop(0.8, 'rgba(98, 98, 98, 0.42)')
    mg.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ec.fillStyle = mg
    ec.fillRect(cx - 72, cy - 72, 144, 144)
    ec.fillStyle = 'rgba(0, 0, 0, 0.72)'
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + r() * 0.45
      const d = 14 + r() * 22
      ec.beginPath()
      ec.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 5.5 + r() * 6.5, 0, Math.PI * 2)
      ec.fill()
    }
    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.15, 0.39, 0.44, 0.24, 0.3, 0.94)
  })

  // Tile 14: saber_slash (Solaris Lightsaber glowing diagonal molten plasma cut trench + HAZ char border!)
  drawTile('saber_slash', (cx, cy, ox, oy, nrOx, nrOy, _r) => {
    const band = c.createLinearGradient(0, cy - 58, 0, cy + 58)
    band.addColorStop(0, 'rgba(16, 12, 10, 0)')
    band.addColorStop(0.24, 'rgba(24, 18, 15, 0.82)')
    band.addColorStop(0.5, 'rgba(7, 5, 4, 1)')
    band.addColorStop(0.76, 'rgba(24, 18, 15, 0.82)')
    band.addColorStop(1, 'rgba(16, 12, 10, 0)')
    c.save()
    c.beginPath()
    c.ellipse(cx, cy, 114, 56, 0, 0, Math.PI * 2)
    c.clip()
    c.fillStyle = band
    c.fillRect(ox, oy, ATLAS_LOGICAL_TILE_PX, ATLAS_LOGICAL_TILE_PX)
    c.restore()

    c.fillStyle = 'rgba(6, 4, 4, 1)'
    c.beginPath()
    c.moveTo(ox + 16, cy)
    c.quadraticCurveTo(cx, cy - 19, ox + ATLAS_LOGICAL_TILE_PX - 16, cy)
    c.quadraticCurveTo(cx, cy + 19, ox + 16, cy)
    c.closePath()
    c.fill()

    const eg = ec.createLinearGradient(0, cy - 26, 0, cy + 26)
    eg.addColorStop(0, 'rgba(0,0,0,0)')
    eg.addColorStop(0.28, 'rgba(180,180,180,0.85)')
    eg.addColorStop(0.5, 'rgba(255,255,255,1)')
    eg.addColorStop(0.72, 'rgba(180,180,180,0.85)')
    eg.addColorStop(1, 'rgba(0,0,0,0)')
    ec.save()
    ec.beginPath()
    ec.moveTo(ox + 16, cy)
    ec.quadraticCurveTo(cx, cy - 24, ox + ATLAS_LOGICAL_TILE_PX - 16, cy)
    ec.quadraticCurveTo(cx, cy + 24, ox + 16, cy)
    ec.closePath()
    ec.clip()
    ec.fillStyle = eg
    ec.fillRect(ox, oy, ATLAS_LOGICAL_TILE_PX, ATLAS_LOGICAL_TILE_PX)
    ec.restore()

    stampSlashProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.44, 0.075, 0.46, 0.26, 0.88)
  })

  // Tile 15: arc_web (Arc Conduit fine high-voltage Lichtenberg carbonization tree!)
  drawTile('arc_web', (cx, cy, _ox, _oy, nrOx, nrOy, _r) => {
    const core = c.createRadialGradient(cx, cy, 4, cx, cy, 78)
    core.addColorStop(0, 'rgba(12, 16, 22, 0.94)')
    core.addColorStop(0.4, 'rgba(24, 28, 34, 0.62)')
    core.addColorStop(1, 'rgba(20, 22, 26, 0)')
    c.fillStyle = core
    c.beginPath()
    c.arc(cx, cy, 78, 0, Math.PI * 2)
    c.fill()

    drawLichtenberg(c, cx, cy, 98, 9, random(6081), 'rgba(16, 18, 22, 0.94)', 4.2)

    const eCore = ec.createRadialGradient(cx, cy, 3, cx, cy, 30)
    eCore.addColorStop(0, 'rgba(255, 255, 255, 1)')
    eCore.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ec.fillStyle = eCore
    ec.fillRect(cx - 38, cy - 38, 76, 76)
    drawLichtenberg(ec, cx, cy, 98, 9, random(6081), 'rgba(255, 255, 255, 0.98)', 3.0)

    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.07, 0.32, 0.22, 0.1, 0.86, 0.94)
  })

  // Tile 16: concrete_rebar (Deeply chewed concrete cavity exposing recessed corroded steel rebar & rough masonry aggregate!)
  drawTile('concrete_rebar', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 112, r, [196, 189, 176], 0.62, 9)

    jaggedLoop(c, cx + 2, cy - 2, 84, 76, 26, 0.22, r)
    const shelfG = c.createLinearGradient(cx, cy - 78, cx, cy + 78)
    shelfG.addColorStop(0, 'rgba(128, 120, 110, 0.94)')
    shelfG.addColorStop(0.55, 'rgba(196, 188, 176, 0.96)')
    shelfG.addColorStop(1, 'rgba(216, 208, 196, 0.96)')
    c.fillStyle = shelfG
    c.fill()

    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + (r() - 0.5) * 0.45
      drawTaperedFracture(
        c,
        cx + Math.cos(a) * 34,
        cy + Math.sin(a) * 34,
        a,
        44 + r() * 44,
        2.4,
        r,
        'rgba(28, 24, 21, 0.86)',
        true,
      )
    }

    jaggedLoop(c, cx, cy, 58, 53, 22, 0.22, r)
    c.fillStyle = 'rgba(48, 44, 39, 0.99)'
    c.fill()
    jaggedLoop(c, cx - 2, cy + 2, 42, 38, 18, 0.22, r)
    c.fillStyle = 'rgba(11, 10, 9, 1)'
    c.fill()

    // Recessed crossed corroded ribbed steel rebar inside the blown masonry pocket
    c.save()
    jaggedLoop(c, cx, cy, 56, 51, 20, 0.18, random(9912))
    c.clip()
    const bars: readonly [number, number, number, number][] = [
      [cx - 60, cy - 14, cx + 60, cy - 10],
      [cx - 60, cy + 18, cx + 60, cy + 14],
      [cx - 16, cy - 58, cx - 10, cy + 58],
      [cx + 20, cy - 58, cx + 16, cy + 58],
    ]
    for (const [x0, y0, x1, y1] of bars) {
      c.strokeStyle = 'rgba(58, 38, 28, 0.98)'
      c.lineWidth = 7.2
      c.beginPath()
      c.moveTo(x0, y0)
      c.lineTo(x1, y1)
      c.stroke()
      c.strokeStyle = 'rgba(134, 88, 58, 0.88)'
      c.lineWidth = 2.6
      c.beginPath()
      c.moveTo(x0 - 1.2, y0 - 1.2)
      c.lineTo(x1 - 1.2, y1 - 1.2)
      c.stroke()
    }
    c.restore()

    drawConcreteAggregate(c, cx, cy, 38, 76, 36, r)
    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.2, 0.44, 0.49, 0.3, 0.95, 0.96)
  })

  // Tile 17: metal_breach (Torn sheet-metal rupture with curled specular silver burrs & dark interior void!)
  drawTile('metal_breach', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 108, r, [24, 26, 30], 0.72, 8)

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (r() - 0.5) * 0.32
      const tip = 68 + r() * 28
      const sp = 0.2 + r() * 0.14
      c.fillStyle = i % 2 === 0 ? 'rgba(238, 244, 250, 0.96)' : 'rgba(162, 172, 184, 0.94)'
      c.beginPath()
      c.moveTo(cx + Math.cos(a - sp) * 34, cy + Math.sin(a - sp) * 34)
      c.lineTo(cx + Math.cos(a) * tip, cy + Math.sin(a) * tip)
      c.lineTo(cx + Math.cos(a + sp) * 34, cy + Math.sin(a + sp) * 34)
      c.closePath()
      c.fill()
      c.strokeStyle = 'rgba(26, 30, 34, 0.82)'
      c.lineWidth = 1.8
      c.stroke()
    }

    jaggedLoop(c, cx, cy, 48, 45, 20, 0.24, r)
    c.fillStyle = 'rgba(4, 5, 7, 1)'
    c.fill()

    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.21, 0.43, 0.49, 0.42, 0.14, 0.72)
  })

  // Tile 18: thermal_slag (Sustained superheated dripping molten slag crater!)
  drawTile('thermal_slag', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    drawOrganicDustApron(c, cx, cy, 112, r, [20, 14, 12], 0.84, 9)

    c.fillStyle = 'rgba(18, 12, 10, 0.96)'
    for (let i = 0; i < 6; i++) {
      const dx = (r() - 0.5) * 56
      const len = 32 + r() * 52
      c.beginPath()
      c.ellipse(cx + dx, cy + 26 + len * 0.44, 4.5 + r() * 5.2, len * 0.5, 0, 0, Math.PI * 2)
      c.fill()
    }

    jaggedLoop(c, cx, cy, 58, 54, 22, 0.2, r)
    c.fillStyle = 'rgba(11, 8, 7, 1)'
    c.fill()

    const mg = ec.createRadialGradient(cx, cy, 8, cx, cy, 70)
    mg.addColorStop(0, 'rgba(255, 255, 255, 1)')
    mg.addColorStop(0.58, 'rgba(232, 232, 232, 0.92)')
    mg.addColorStop(0.84, 'rgba(112, 112, 112, 0.46)')
    mg.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ec.fillStyle = mg
    ec.fillRect(cx - 82, cy - 82, 164, 164)
    ec.fillStyle = 'rgba(240, 240, 240, 0.84)'
    for (let i = 0; i < 4; i++) {
      const dx = (i - 1.5) * 16
      ec.beginPath()
      ec.ellipse(cx + dx, cy + 40 + (i % 2) * 14, 4.0, 22, 0, 0, Math.PI * 2)
      ec.fill()
    }
    ec.fillStyle = 'rgba(0, 0, 0, 0.68)'
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + r() * 0.4
      const d = 16 + r() * 30
      ec.beginPath()
      ec.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 6.5 + r() * 7.5, 0, Math.PI * 2)
      ec.fill()
    }

    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.2, 0.42, 0.46, 0.28, 0.24, 0.94)
  })

  // Tile 19: oil_spill (Glossy dark iridescent oil/fuel puddle & leak stain from punctured drums!)
  drawTile('oil_spill', (cx, cy, _ox, _oy, nrOx, nrOy, r) => {
    const spill = c.createRadialGradient(cx, cy, 12, cx, cy, 108)
    spill.addColorStop(0, 'rgba(10, 12, 15, 0.95)')
    spill.addColorStop(0.45, 'rgba(18, 22, 26, 0.88)')
    spill.addColorStop(0.75, 'rgba(26, 28, 30, 0.5)')
    spill.addColorStop(1, 'rgba(16, 18, 20, 0)')
    c.fillStyle = spill
    c.beginPath()
    c.arc(cx, cy, 108, 0, Math.PI * 2)
    c.fill()

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + r() * 0.45
      const d = 30 + r() * 42
      c.fillStyle = 'rgba(12, 14, 18, 0.82)'
      c.beginPath()
      c.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 18 + r() * 20, 11 + r() * 14, a, 0, Math.PI * 2)
      c.fill()
    }
    const sheen = c.createRadialGradient(cx - 16, cy - 12, 4, cx, cy, 56)
    sheen.addColorStop(0, 'rgba(42, 76, 86, 0.24)')
    sheen.addColorStop(0.55, 'rgba(72, 48, 86, 0.16)')
    sheen.addColorStop(1, 'rgba(12, 14, 18, 0)')
    c.fillStyle = sheen
    c.beginPath()
    c.arc(cx, cy, 60, 0, Math.PI * 2)
    c.fill()

    stampRadialProfile(height, rough, nrW, nrOx, nrOy, nrTilePx, 0.5, 0.5, 0.34, 0.46, 0.04, 0.02, 0.08, 0.52)
  })

  // Subtle surface grain across atlas heightfield for crisp grazing sun highlights
  for (let i = 0; i < height.length; i++)
    height[i] = Math.max(0.02, Math.min(0.98, height[i] + (rng() - 0.5) * 0.028))

  const map = finalizeCanvasTexture(albCanvas, true)
  const emissiveMap = finalizeCanvasTexture(emCanvas, true)
  const { normalMap, roughnessMap } = buildDecalPbrMaps(
    height,
    rough,
    nrW,
    nrH,
    hiRes ? 2.85 : 2.35,
    ATLAS_GRID_X,
    ATLAS_GRID_Y,
  )

  // Shared PBR material for static non-glowing decals attached to dynamic props (barrels & crates)
  const propStaticMat = new T.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new T.Vector2(1.25, 1.25),
    roughnessMap,
    roughness: 1,
    metalness: 0.24,
    emissive: 0x000000,
    emissiveIntensity: 0,
    envMapIntensity: 1.15,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  })

  // Pre-build 20 flat tile PlaneGeometries (crates/lids) + 20×3 curved cylindrical barrel patches (zero leaks!)
  const tileGeos = {} as Record<WorldDecalTile, T.PlaneGeometry>
  const barrelTileGeos = {} as Record<
    WorldDecalTile,
    readonly [T.BufferGeometry, T.BufferGeometry, T.BufferGeometry]
  >
  for (const key of Object.keys(WORLD_TILE_INDEX) as WorldDecalTile[]) {
    const geo = new T.PlaneGeometry(1, 1)
    geo.userData.shared = true
    const [ox, oy, sx, sy] = tileUvRect(key)
    const uvAttr = geo.attributes.uv as T.BufferAttribute
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, ox + uvAttr.getX(i) * sx, oy + uvAttr.getY(i) * sy)
    }
    uvAttr.needsUpdate = true
    tileGeos[key] = geo
    barrelTileGeos[key] = [
      buildBarrelCurvedPatchGeo(key, BARREL_DECAL_WIDTHS[0]),
      buildBarrelCurvedPatchGeo(key, BARREL_DECAL_WIDTHS[1]),
      buildBarrelCurvedPatchGeo(key, BARREL_DECAL_WIDTHS[2]),
    ]
  }

  cachedAtlas = { map, normalMap, roughnessMap, emissiveMap, propStaticMat, tileGeos, barrelTileGeos }
  return cachedAtlas
}

/**
 * Create the single-draw-call InstancedMesh PBR material supporting:
 * - per-instance UV atlas tiles (`aTile`)
 * - per-instance cooling HDR emissive glow (`aGlow`)
 * - exact per-instance geometric surface face clipping (`aClip`: [uMin, uMax, vMin, vMax]) — ZERO edge overhang!
 * - per-instance UV spin/aspect/mirror transform (`aUvXform`: 2x2 matrix inside face-aligned clip quad)
 * - view-dependent 3D parallax interior depth & cavity ambient occlusion from packed roughnessMap (.r/.b)!
 */
export function createInstancedDecalAtlasMaterial(atlas: WorldDecalAtlas): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    map: atlas.map,
    normalMap: atlas.normalMap,
    normalScale: new T.Vector2(1.3, 1.3),
    roughnessMap: atlas.roughnessMap,
    roughness: 1,
    metalness: 0.2,
    emissive: 0xffffff,
    emissiveMap: atlas.emissiveMap,
    emissiveIntensity: 1,
    envMapIntensity: 1.1,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
  const parallaxStrength = OBJECT_IMPACT_CONFIG.parallax.strength.toFixed(4)
  const cavityAoWeight = OBJECT_IMPACT_CONFIG.parallax.cavityAoWeight.toFixed(3)
  mat.customProgramCacheKey = () => 'oso-impact-atlas-v2-clipped-parallax'
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aTile;
        attribute vec4 aGlow;
        attribute vec4 aClip;
        attribute vec4 aUvXform;
        varying vec2 vQuadUv;
        varying vec2 vTileLocalUv;
        varying vec4 vDecalTile;
        varying vec4 vDecalGlow;
        varying vec4 vDecalClip;
        varying vec4 vDecalUvXform;
        varying vec3 vDecalViewTS;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vQuadUv = uv;
        vec2 dq = uv - 0.5;
        vec2 tileLocal = vec2(dq.x * aUvXform.x + dq.y * aUvXform.y, dq.x * aUvXform.z + dq.y * aUvXform.w) + 0.5;
        vTileLocalUv = tileLocal;
        vDecalTile = aTile;
        vDecalGlow = aGlow;
        vDecalClip = aClip;
        vDecalUvXform = aUvXform;
        vec2 atlasUv = tileLocal * aTile.zw + aTile.xy;
        #ifdef USE_MAP
          vMapUv = atlasUv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = atlasUv;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = atlasUv;
        #endif
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv = atlasUv;
        #endif`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        mat3 instMV3 = mat3(modelViewMatrix) * mat3(instanceMatrix);
        vec3 tsX = normalize(instMV3[0] + vec3(1e-6, 0.0, 0.0));
        vec3 tsY = normalize(instMV3[1] + vec3(0.0, 1e-6, 0.0));
        vec3 tsZ = normalize(instMV3[2] + vec3(0.0, 0.0, 1e-6));
        vec3 toCamVS = -mvPosition.xyz;
        vDecalViewTS = vec3(dot(toCamVS, tsX), dot(toCamVS, tsY), dot(toCamVS, tsZ));`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vQuadUv;
        varying vec2 vTileLocalUv;
        varying vec4 vDecalTile;
        varying vec4 vDecalGlow;
        varying vec4 vDecalClip;
        varying vec4 vDecalUvXform;
        varying vec3 vDecalViewTS;`,
      )
      .replace(
        '#include <map_fragment>',
        `if (
          vQuadUv.x < vDecalClip.x || vQuadUv.x > vDecalClip.y ||
          vQuadUv.y < vDecalClip.z || vQuadUv.y > vDecalClip.w ||
          vTileLocalUv.x < 0.004 || vTileLocalUv.x > 0.996 ||
          vTileLocalUv.y < 0.004 || vTileLocalUv.y > 0.996
        ) discard;
        vec2 baseTileClamped = clamp(vTileLocalUv, vec2(0.012), vec2(0.988));
        vec2 baseAtlasUv = baseTileClamped * vDecalTile.zw + vDecalTile.xy;
        vec4 basePbr = texture2D(roughnessMap, baseAtlasUv);
        float craterDepth = max(0.0, 0.5 - basePbr.r);
        vec3 viewTS = normalize(vDecalViewTS);
        vec2 rawViewTile = vec2(
          viewTS.x * vDecalUvXform.x + viewTS.y * vDecalUvXform.y,
          viewTS.x * vDecalUvXform.z + viewTS.y * vDecalUvXform.w
        );
        float rvLen = length(rawViewTile);
        vec2 viewTileXY = rvLen > 1e-4 ? rawViewTile * (length(viewTS.xy) / rvLen) : vec2(0.0);
        vec2 parallaxOff = -(viewTileXY / max(abs(viewTS.z), 0.42)) * craterDepth * ${parallaxStrength};
        vec2 parallaxTileUv = clamp(vTileLocalUv + parallaxOff, vec2(0.012), vec2(0.988));
        vec2 decalSampleUv = parallaxTileUv * vDecalTile.zw + vDecalTile.xy;
        vec4 decalPbr = texture2D(roughnessMap, decalSampleUv);
        #ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D(map, decalSampleUv);
          #ifdef DECODE_VIDEO_TEXTURE
            sampledDiffuseColor = sRGBTransferEOTF(sampledDiffuseColor);
          #endif
          diffuseColor *= sampledDiffuseColor;
        #endif
        diffuseColor.rgb *= mix(1.0, decalPbr.b, ${cavityAoWeight});
        float clipAa = 1.0;
        if (vDecalClip.x > 0.002) clipAa *= smoothstep(vDecalClip.x, vDecalClip.x + 0.012, vQuadUv.x);
        if (vDecalClip.y < 0.998) clipAa *= 1.0 - smoothstep(vDecalClip.y - 0.012, vDecalClip.y, vQuadUv.x);
        if (vDecalClip.z > 0.002) clipAa *= smoothstep(vDecalClip.z, vDecalClip.z + 0.012, vQuadUv.y);
        if (vDecalClip.w < 0.998) clipAa *= 1.0 - smoothstep(vDecalClip.w - 0.012, vDecalClip.w, vQuadUv.y);
        diffuseColor.a *= clipAa;
        if (diffuseColor.a < 0.015) discard;`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * decalPbr.g;`)
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 mapN = texture2D(normalMap, decalSampleUv).xyz * 2.0 - 1.0;
          mapN.xy *= normalScale;
          normal = normalize(tbn * mapN);
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#ifdef USE_EMISSIVEMAP
          vec4 emissiveColor = texture2D(emissiveMap, decalSampleUv);
          #ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
            emissiveColor = sRGBTransferEOTF(emissiveColor);
          #endif
          totalEmissiveRadiance *= emissiveColor.rgb * vDecalGlow.rgb * vDecalGlow.a;
        #endif`,
      )
  }
  return mat
}

// ============================================================================
// PART 3: WEAPON HIT PROFILE RESOLVERS (OBJECTS/SURFACES & PEOPLE)
// ============================================================================

export function resolveSurfaceImpact(
  weapon: WeaponImpactKind,
  surface: ImpactSurface,
  power = 1,
): ResolvedSurfaceImpact {
  switch (weapon) {
    case 'm90':
      return {
        tile: 'railgun_bore',
        scaleX: surface === 'sand' ? 0.46 : surface === 'metal' ? 0.28 : 0.34,
        scaleY: surface === 'sand' ? 0.46 : surface === 'metal' ? 0.28 : 0.34,
        tint: surface === 'sand' ? 0xc2aa90 : 0xffffff,
        alignToTangent: false,
        glow: { startColor: 0x0cf2ff, midColor: 0xff6e14, intensity: 2.7, duration: 3.6 },
        passThroughBarrel: true,
        exitTile: 'railgun_bore',
        exitScale: 0.34,
        smokeWisp: { color: 0xbef6ff, hot: true, electric: true },
      }

    case 'x4':
      return {
        tile: 'phaser_melt',
        scaleX: surface === 'sand' ? 0.34 : 0.27,
        scaleY: surface === 'sand' ? 0.34 : 0.27,
        tint: 0xffffff,
        alignToTangent: false,
        glow: { startColor: 0xff8a18, midColor: 0xd42c06, intensity: 2.9, duration: 3.3 },
        passThroughBarrel: false,
        smokeWisp: { color: 0x2d2420, hot: true },
      }

    case 'disintegrator':
      return {
        tile: 'phaser_melt',
        scaleX: surface === 'sand' ? 0.56 : 0.44,
        scaleY: surface === 'sand' ? 0.56 : 0.44,
        tint: 0xffd2f4,
        alignToTangent: false,
        glow: { startColor: 0xff54c4, midColor: 0x9c28ff, intensity: 3.4, duration: 4.0, flicker: true },
        passThroughBarrel: false,
        smokeWisp: { color: 0xd69cff, hot: true, electric: true },
      }

    case 'dragons_breath':
      return {
        tile: 'phaser_melt',
        scaleX: surface === 'sand' ? 0.34 : 0.26,
        scaleY: surface === 'sand' ? 0.34 : 0.26,
        tint: 0xffe2b8,
        alignToTangent: false,
        glow: { startColor: 0xffbe38, midColor: 0xff4608, intensity: 3.2, duration: 3.8 },
        passThroughBarrel: false,
        smokeWisp: { color: 0x2b2019, hot: true },
      }

    case 'breacher_slug':
      return {
        tile:
          surface === 'metal'
            ? 'metal_heavy'
            : surface === 'glass'
              ? 'glass_shatter'
              : 'blast_crater',
        scaleX: surface === 'glass' ? 0.65 : 0.96,
        scaleY: surface === 'glass' ? 0.65 : 0.96,
        tint: 0xffffff,
        alignToTangent: false,
        glow: { startColor: 0xff7824, midColor: 0x9e3210, intensity: 1.9, duration: 1.8 },
        passThroughBarrel: true,
        exitTile: 'metal_heavy',
        exitScale: 0.42,
        smokeWisp: { color: 0x7a7066, hot: false },
      }

    case 'm77':
      return {
        tile: surface === 'glass' ? 'glass_shatter' : 'saber_slash',
        scaleX: surface === 'glass' ? 0.44 : 0.72,
        scaleY: surface === 'glass' ? 0.44 : 0.14,
        tint: 0xffe6cc,
        alignToTangent: surface !== 'glass',
        glow: { startColor: 0xff9a38, midColor: 0xc83a10, intensity: 2.8, duration: 2.8 },
        passThroughBarrel: false,
        smokeWisp: { color: 0x423832, hot: true },
      }

    case 'saber':
      return {
        tile: 'saber_slash',
        scaleX: 0.88,
        scaleY: 0.22,
        tint: 0xffffff,
        alignToTangent: true,
        glow: { startColor: 0xffa828, midColor: 0xe23208, intensity: 3.2, duration: 3.8 },
        passThroughBarrel: false,
        smokeWisp: { color: 0x2c2420, hot: true },
      }

    case 'arc':
      return {
        tile: 'arc_web',
        scaleX: 0.48,
        scaleY: 0.48,
        tint: 0xffffff,
        alignToTangent: false,
        glow: { startColor: 0x10f0ff, midColor: 0x0e78ff, intensity: 2.8, duration: 2.4, flicker: true },
        passThroughBarrel: false,
        smokeWisp: { color: 0x9deeff, hot: false, electric: true },
      }

    case 'katana':
      return {
        tile: surface === 'metal' ? 'metal_slash' : surface === 'glass' ? 'glass_shatter' : 'concrete_slash',
        scaleX: surface === 'glass' ? 0.32 : 0.62,
        scaleY: surface === 'glass' ? 0.32 : 0.12,
        tint: 0xffffff,
        alignToTangent: surface !== 'glass',
        passThroughBarrel: false,
      }

    case 'blade':
      return {
        tile: surface === 'metal' ? 'metal_slash' : surface === 'glass' ? 'glass_shatter' : 'concrete_slash',
        scaleX: surface === 'glass' ? 0.3 : 0.52,
        scaleY: surface === 'glass' ? 0.3 : 0.15,
        tint: 0xffffff,
        alignToTangent: surface !== 'glass',
        passThroughBarrel: false,
      }

    case 'breacher':
    case 'blunt_prop':
      return {
        tile: surface === 'metal' ? 'metal_pellet' : surface === 'sand' ? 'sand_crater' : 'concrete_blunt',
        scaleX: surface === 'sand' ? 0.48 : 0.38,
        scaleY: surface === 'sand' ? 0.48 : 0.38,
        tint: surface === 'metal' ? 0xd4dae0 : 0xe4dcd0,
        alignToTangent: false,
        passThroughBarrel: false,
      }

    case 'grenade':
    case 'he_grenade':
      return {
        tile: 'blast_crater',
        scaleX: weapon === 'he_grenade' ? 2.15 : 1.55,
        scaleY: weapon === 'he_grenade' ? 2.15 : 1.55,
        tint: 0xffffff,
        alignToTangent: false,
        glow: { startColor: 0xff7818, intensity: weapon === 'he_grenade' ? 2.1 : 1.4, duration: 1.8 },
        passThroughBarrel: false,
      }

    case 'frag_shrapnel':
      return {
        tile:
          surface === 'metal'
            ? 'metal_pellet'
            : surface === 'sand'
              ? 'sand_crater'
              : surface === 'glass'
                ? 'glass_shatter'
                : 'concrete_pellet',
        scaleX: surface === 'sand' ? 0.24 : 0.14,
        scaleY: surface === 'sand' ? 0.24 : 0.14,
        tint: 0xffffff,
        alignToTangent: false,
        passThroughBarrel: false,
      }

    case 'bolter':
      return {
        tile: 'blast_crater',
        scaleX: surface === 'glass' ? 0.56 : 0.92,
        scaleY: surface === 'glass' ? 0.56 : 0.92,
        tint: 0xffffff,
        alignToTangent: false,
        glow: { startColor: 0xff8224, midColor: 0xd83208, intensity: 2.35, duration: 2.4 },
        passThroughBarrel: false,
        smokeWisp: { color: 0x3b312b, hot: true },
      }

    case 'cryo':
      return {
        tile: surface === 'glass' ? 'glass_shatter' : 'arc_web',
        scaleX: surface === 'sand' ? 0.62 : 0.52,
        scaleY: surface === 'sand' ? 0.62 : 0.52,
        tint: 0xd8faff,
        alignToTangent: false,
        glow: { startColor: 0x98faff, midColor: 0x2ec8ff, intensity: 2.4, duration: 4.2 },
        passThroughBarrel: false,
        smokeWisp: { color: 0xd4f8ff, hot: false },
      }

    case 'singularity':
      return {
        tile: 'blast_crater',
        scaleX: 1.65,
        scaleY: 1.65,
        tint: 0xd8c8ff,
        alignToTangent: false,
        glow: { startColor: 0xc864ff, midColor: 0x4e18b8, intensity: 3.1, duration: 4.5, flicker: true },
        passThroughBarrel: false,
        smokeWisp: { color: 0xb688ff, hot: false, electric: true },
      }

    case 'k50':
      return {
        tile:
          surface === 'metal'
            ? 'metal_heavy'
            : surface === 'sand'
              ? 'sand_crater'
              : surface === 'glass'
                ? 'glass_shatter'
                : 'concrete_heavy',
        scaleX: surface === 'sand' ? 0.36 : surface === 'glass' ? 0.44 : surface === 'metal' ? 0.22 : 0.25,
        scaleY: surface === 'sand' ? 0.36 : surface === 'glass' ? 0.44 : surface === 'metal' ? 0.22 : 0.25,
        tint: 0xffffff,
        alignToTangent: false,
        passThroughBarrel: true,
        exitTile: 'metal_heavy',
        exitScale: 0.28,
      }

    case 'sg12':
      return {
        tile:
          surface === 'metal'
            ? 'metal_pellet'
            : surface === 'sand'
              ? 'sand_crater'
              : surface === 'glass'
                ? 'glass_shatter'
                : 'concrete_pellet',
        scaleX: surface === 'sand' ? 0.13 : surface === 'glass' ? 0.17 : 0.088,
        scaleY: surface === 'sand' ? 0.13 : surface === 'glass' ? 0.17 : 0.088,
        tint: 0xffffff,
        alignToTangent: false,
        passThroughBarrel: false,
      }

    case 'enemy_marksman':
      return {
        tile:
          surface === 'metal'
            ? 'metal_small'
            : surface === 'sand'
              ? 'sand_crater'
              : surface === 'glass'
                ? 'glass_shatter'
                : 'concrete_small',
        scaleX: surface === 'sand' ? 0.23 : surface === 'glass' ? 0.3 : 0.17,
        scaleY: surface === 'sand' ? 0.23 : surface === 'glass' ? 0.3 : 0.17,
        tint: 0xffffff,
        alignToTangent: false,
        passThroughBarrel: false,
      }

    case 'sr01':
      return {
        tile:
          surface === 'metal'
            ? 'metal_small'
            : surface === 'sand'
              ? 'sand_crater'
              : surface === 'glass'
                ? 'glass_shatter'
                : 'concrete_pellet',
        scaleX: surface === 'sand' ? 0.105 : surface === 'glass' ? 0.14 : 0.078,
        scaleY: surface === 'sand' ? 0.105 : surface === 'glass' ? 0.14 : 0.078,
        tint: 0xd8f6ff,
        alignToTangent: false,
        passThroughBarrel: false,
      }

    case 'p42':
      return {
        tile:
          surface === 'metal'
            ? 'metal_small'
            : surface === 'sand'
              ? 'sand_crater'
              : surface === 'glass'
                ? 'glass_shatter'
                : 'concrete_pellet',
        scaleX: surface === 'sand' ? 0.085 : surface === 'glass' ? 0.11 : 0.062,
        scaleY: surface === 'sand' ? 0.085 : surface === 'glass' ? 0.11 : 0.062,
        tint: 0xffffff,
        alignToTangent: false,
        passThroughBarrel: false,
      }

    case 'vx07':
    case 'enemy_rifle':
    default: {
      const s = 0.88 + Math.min(0.32, (power - 0.8) * 0.22)
      return {
        tile:
          surface === 'metal'
            ? 'metal_small'
            : surface === 'sand'
              ? 'sand_crater'
              : surface === 'glass'
                ? 'glass_shatter'
                : 'concrete_small',
        scaleX: (surface === 'sand' ? 0.18 : surface === 'glass' ? 0.24 : 0.132) * s,
        scaleY: (surface === 'sand' ? 0.18 : surface === 'glass' ? 0.24 : 0.132) * s,
        tint: 0xffffff,
        alignToTangent: false,
        passThroughBarrel: false,
      }
    }
  }
}

export function resolveBodyWound(
  weapon: WeaponImpactKind,
  opts: { cqbShotgun?: boolean; armorSurface?: boolean } = {},
): {
  kind: WoundKind
  scale: number
  exitKind?: WoundKind
  exitScale?: number
  alignToTangent: boolean
} {
  if (opts.armorSurface) {
    if (weapon === 'x4' || weapon === 'saber' || weapon === 'dragons_breath' || weapon === 'disintegrator') {
      return {
        kind: weapon === 'saber' ? 'saber_slash' : 'armor_melt',
        scale: weapon === 'saber' ? 1.15 : weapon === 'disintegrator' ? 1.25 : 0.95,
        alignToTangent: weapon === 'saber',
      }
    }
    if (weapon === 'sr01') {
      return { kind: 'smart_micro', scale: 0.58, alignToTangent: false }
    }
    if (weapon === 'm90') {
      return { kind: 'railgun', scale: 1.05, alignToTangent: false }
    }
    if (weapon === 'arc') {
      return { kind: 'arc_burn', scale: 1.05, alignToTangent: false }
    }
    return {
      kind: 'armor_ballistic',
      scale:
        weapon === 'k50'
          ? 1.35
          : weapon === 'p42'
            ? 0.34
            : weapon === 'sg12'
              ? opts.cqbShotgun
                ? 1.25
                : 0.62
              : 0.82,
      alignToTangent: false,
    }
  }

  switch (weapon) {
    case 'sr01':
      return {
        kind: 'smart_micro',
        scale: 0.82,
        exitKind: 'smart_micro',
        exitScale: 0.9,
        alignToTangent: false,
      }
    case 'p42':
      return {
        kind: 'bullet_pinhole',
        scale: 0.62,
        exitKind: 'bullet_pinhole',
        exitScale: 0.72,
        alignToTangent: false,
      }
    case 'k50':
      return {
        kind: 'bullet_heavy',
        scale: 1.62,
        exitKind: 'bullet_exit',
        exitScale: 1.92,
        alignToTangent: false,
      }
    case 'm90':
    case 'singularity':
      return {
        kind: 'railgun',
        scale: 1.52,
        exitKind: 'railgun',
        exitScale: 1.78,
        alignToTangent: false,
      }
    case 'bolter':
      return {
        kind: 'shrapnel',
        scale: 1.68,
        exitKind: 'bullet_exit',
        exitScale: 1.85,
        alignToTangent: false,
      }
    case 'sg12':
      return opts.cqbShotgun
        ? {
            kind: 'buckshot_cqb',
            scale: 1.58,
            exitKind: 'bullet_exit',
            exitScale: 1.48,
            alignToTangent: false,
          }
        : {
            kind: 'buckshot_pellet',
            scale: 0.84,
            alignToTangent: false,
          }
    case 'x4':
    case 'dragons_breath':
    case 'disintegrator':
      return { kind: 'phaser', scale: weapon === 'dragons_breath' ? 1.15 : 1.28, alignToTangent: false }
    case 'breacher_slug':
      return {
        kind: 'bullet_heavy',
        scale: 1.72,
        exitKind: 'bullet_exit',
        exitScale: 1.96,
        alignToTangent: false,
      }
    case 'm77':
      return { kind: 'blade_slash', scale: 1.32, alignToTangent: true }
    case 'saber':
      return { kind: 'saber_slash', scale: 1.05, alignToTangent: true }
    case 'katana':
      return { kind: 'katana_slash', scale: 1.18, alignToTangent: true }
    case 'blade':
      return { kind: 'blade_slash', scale: 1.18, alignToTangent: true }
    case 'arc':
      return { kind: 'arc_burn', scale: 1.42, alignToTangent: false }
    case 'breacher':
    case 'blunt_prop':
      return { kind: 'blunt_bruise', scale: 1.48, alignToTangent: false }
    case 'grenade':
    case 'he_grenade':
      return { kind: 'shrapnel', scale: weapon === 'he_grenade' ? 1.8 : 1.62, alignToTangent: false }
    case 'frag_shrapnel':
      return { kind: 'shrapnel', scale: 1.02, alignToTangent: false }
    case 'enemy_marksman':
      return {
        kind: 'bullet_small',
        scale: 1.24,
        exitKind: 'bullet_exit',
        exitScale: 1.42,
        alignToTangent: false,
      }
    case 'vx07':
    case 'enemy_rifle':
    default:
      return {
        kind: 'bullet_small',
        scale: 1.16,
        exitKind: 'bullet_exit',
        exitScale: 1.44,
        alignToTangent: false,
      }
  }
}

/**
 * Resolve realistic weapon-vs-material structural chewing & failure-mode profiles across
 * destructible concrete barriers, supply crates, pressurized fuel barrels, bunker glass, and range fixtures.
 */
export function resolveStructureDamage(
  weapon: WeaponImpactKind,
  material: DestructibleMaterial,
  dist = 8,
): StructureDamageSpec {
  const closeMul = dist <= 8.5 ? 1 : dist <= 15 ? 0.52 : 0.3
  switch (weapon) {
    case 'sr01':
      // SR-01 Oracle adaptive breaching payload: punches clean through cover while rapidly shredding crates/barriers & igniting fuel barrels!
      return {
        damage:
          material === 'glass'
            ? 100
            : material === 'fixture'
              ? 100
              : material === 'barrel'
                ? 55
                : material === 'crate'
                  ? 42
                  : 24,
        chew: 22,
        heat: material === 'barrel' ? 36 : 12,
        chipScale: 0.65,
        punctureLeak: material === 'barrel',
        ignite: material === 'barrel',
        instantExplode: false,
        shatterGlassInstant: material === 'glass',
        crush: false,
        cleave: false,
      }

    case 'p42':
      // Surgical 4.2mm tungsten AP needle: punches tiny clean holes with minimal structural crumbling!
      return {
        damage:
          material === 'glass'
            ? 24
            : material === 'fixture'
              ? 35
              : material === 'barrel'
                ? 8
                : material === 'crate'
                  ? 6
                  : 4,
        chew: 4,
        heat: 0,
        chipScale: 0.42,
        punctureLeak: material === 'barrel',
        ignite: false,
        instantExplode: false,
        crush: false,
        cleave: false,
        shatterGlassInstant: false,
      }
    case 'k50':
      // .50 BMG anti-materiel: blows massive concrete chunks, breaches barrels (explodes on 2nd shot), shatters crates & glass!
      return {
        damage:
          material === 'glass' || material === 'fixture'
            ? 100
            : material === 'barrel'
              ? 62
              : material === 'crate'
                ? 56
                : 44,
        chew: 42,
        heat: 8,
        chipScale: 1.45,
        punctureLeak: material === 'barrel',
        ignite: material === 'barrel',
        instantExplode: false,
        crush: false,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'm90':
      // 14mm Hypersonic Railgun: obliterates cover & crates, instantly detonates fuel barrels with superheated shock!
      return {
        damage: material === 'concrete' ? 78 : 120,
        chew: 68,
        heat: 38,
        chipScale: 1.75,
        punctureLeak: false,
        ignite: true,
        instantExplode: true,
        crush: false,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'sg12':
      // 12-Ga Buckshot (per pellet!): devastating CQB shredding & paint stripping, drops off sharply at range
      return {
        damage:
          material === 'glass' || material === 'fixture'
            ? Math.round(28 * closeMul)
            : material === 'barrel'
              ? Math.max(2, Math.round(10 * closeMul))
              : material === 'crate'
                ? Math.max(2, Math.round(10 * closeMul))
                : Math.max(2, Math.round(8 * closeMul)),
        chew: Math.max(2, Math.round(6 * closeMul)),
        heat: 0,
        chipScale: 0.72 * closeMul + 0.28,
        punctureLeak: material === 'barrel' && dist <= 13,
        ignite: false,
        instantExplode: false,
        crush: false,
        cleave: false,
        shatterGlassInstant: dist <= 10,
      }
    case 'x4':
      // X-4 Phaser thermal plasma: melts slag into steel/concrete & rapidly ignites pressurized fuel drums!
      return {
        damage:
          material === 'glass' || material === 'fixture'
            ? 60
            : material === 'barrel'
              ? 48
              : material === 'crate'
                ? 28
                : 16,
        chew: 14,
        heat: 26,
        chipScale: 0.78,
        punctureLeak: false,
        ignite: true,
        instantExplode: false,
        crush: false,
        cleave: true,
        shatterGlassInstant: true,
      }
    case 'dragons_breath':
      // Molten magnesium slag: instantly ignites barrels, scorches crates & shatters glass!
      return {
        damage:
          material === 'glass' || material === 'fixture'
            ? 56
            : material === 'barrel'
              ? 95
              : material === 'crate'
                ? 36
                : 12,
        chew: 10,
        heat: 58,
        chipScale: 0.85,
        punctureLeak: false,
        ignite: true,
        instantExplode: material === 'barrel',
        crush: false,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'breacher_slug':
      // 12-Ga CSG Breacher Sabot: obliterates Jersey barriers, crates, glass & explodes barrels!
      return {
        damage: material === 'concrete' ? 92 : 135,
        chew: 88,
        heat: 18,
        chipScale: 1.85,
        punctureLeak: false,
        ignite: material === 'barrel',
        instantExplode: material === 'barrel',
        crush: true,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'disintegrator':
      // Overcharged Molecular Disruptor: vaporizes glass/fixtures/crates cleanly!
      return {
        damage: material === 'concrete' ? 42 : 125,
        chew: 36,
        heat: 65,
        chipScale: 1.1,
        punctureLeak: false,
        ignite: true,
        instantExplode: material === 'barrel',
        crush: false,
        cleave: true,
        shatterGlassInstant: true,
      }
    case 'm77':
      // 180mm Monomolecular Sawblade Disc: cleanly cleaves crates, shatters glass & slices barrels!
      return {
        damage:
          material === 'glass' || material === 'fixture'
            ? 100
            : material === 'barrel'
              ? 64
              : material === 'crate'
                ? 76
                : 24,
        chew: 22,
        heat: 16,
        chipScale: 1.1,
        punctureLeak: material === 'barrel',
        ignite: false,
        instantExplode: false,
        crush: false,
        cleave: true,
        shatterGlassInstant: true,
      }
    case 'saber':
      // Solaris Lightsaber: plasma cleave carves molten trenches, cleaves crates in 2 slashes, ignites fuel barrels!
      return {
        damage:
          material === 'glass' || material === 'fixture'
            ? 100
            : material === 'barrel'
              ? 68
              : material === 'crate'
                ? 58
                : 42,
        chew: 32,
        heat: 42,
        chipScale: 1.0,
        punctureLeak: false,
        ignite: true,
        instantExplode: false,
        crush: false,
        cleave: true,
        shatterGlassInstant: true,
      }
    case 'katana':
    case 'blade':
      // Cold steel melee: deep metallic gashes & clean barrel splits (NO explosion!), light flint scoring on concrete
      return {
        damage:
          material === 'glass' || material === 'fixture'
            ? 48
            : material === 'barrel'
              ? weapon === 'blade'
                ? 48
                : 42
              : material === 'crate'
                ? weapon === 'blade'
                  ? 42
                  : 36
                : weapon === 'blade'
                  ? 9
                  : 7,
        chew: 7,
        heat: 0,
        chipScale: 0.72,
        punctureLeak: material === 'barrel',
        ignite: false,
        instantExplode: false,
        crush: false,
        cleave: true,
        shatterGlassInstant: false,
      }
    case 'breacher':
    case 'blunt_prop':
      // Kinetic shock fist / Seismic Slam: crushes barrels inward, collapses concrete barriers, smashes crates!
      return {
        damage:
          material === 'glass' || material === 'fixture'
            ? 100
            : weapon === 'blunt_prop'
              ? 36
              : material === 'concrete'
                ? 58
                : material === 'crate'
                  ? 78
                  : 72,
        chew: weapon === 'blunt_prop' ? 24 : 48,
        heat: 0,
        chipScale: 1.35,
        punctureLeak: false,
        ignite: false,
        instantExplode: false,
        crush: true,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'arc':
      // Arc Conduit: electro-thermal spall + sparks ignite fuel barrels & blow electrical fixtures!
      return {
        damage:
          material === 'glass' || material === 'fixture'
            ? 100
            : material === 'barrel'
              ? 56
              : material === 'crate'
                ? 38
                : 22,
        chew: 20,
        heat: 16,
        chipScale: 0.9,
        punctureLeak: false,
        ignite: true,
        instantExplode: false,
        crush: false,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'he_grenade':
      // High Explosive concussive wave: instant structural demolition & fuel barrel chain-detonation!
      return {
        damage: material === 'concrete' ? 160 : 180,
        chew: 120,
        heat: 48,
        chipScale: 2.1,
        punctureLeak: false,
        ignite: true,
        instantExplode: true,
        crush: true,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'frag_shrapnel':
      // Individual ballistic shrapnel fragment: light surface wear, cracks glass, dents barrels
      return {
        damage: material === 'glass' ? 22 : material === 'fixture' ? 40 : material === 'concrete' ? 10 : 14,
        chew: 8,
        heat: 0,
        chipScale: 0.65,
        punctureLeak: material === 'barrel',
        ignite: false,
        instantExplode: false,
        crush: false,
        cleave: false,
        shatterGlassInstant: false,
      }
    case 'grenade':
      // Standard grenade detonation: structural damage + barrel chain detonation
      return {
        damage: material === 'concrete' ? 48 : 85,
        chew: 44,
        heat: 24,
        chipScale: 1.35,
        punctureLeak: false,
        ignite: true,
        instantExplode: material === 'barrel',
        crush: true,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'bolter':
      // 18mm Mass-Reactive Micro-RPG: rapidly chews cover, shatters crates & glass, ignites/blasts fuel barrels!
      return {
        damage:
          material === 'glass' || material === 'fixture'
            ? 100
            : material === 'barrel'
              ? 95
              : material === 'crate'
                ? 82
                : 58,
        chew: 58,
        heat: 28,
        chipScale: 1.5,
        punctureLeak: false,
        ignite: true,
        instantExplode: material === 'barrel',
        crush: true,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'cryo':
      // Zero-Kelvin Cryo-Stasis dart: brittle-shatters glass & fixtures, frosts surfaces without exploding fuel barrels!
      return {
        damage: material === 'glass' || material === 'fixture' ? 100 : material === 'crate' ? 18 : 10,
        chew: 10,
        heat: 0,
        chipScale: 0.8,
        punctureLeak: false,
        ignite: false,
        instantExplode: false,
        crush: false,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'singularity':
      // Micro-Black-Hole implosion & Hawking collapse: tears cover apart, crushes crates & ruptures fuel barrels!
      return {
        damage: material === 'concrete' ? 98 : 130,
        chew: 88,
        heat: 22,
        chipScale: 1.85,
        punctureLeak: false,
        ignite: true,
        instantExplode: true,
        crush: true,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'enemy_marksman':
      return {
        damage: material === 'glass' || material === 'fixture' ? 60 : material === 'concrete' ? 20 : 30,
        chew: 18,
        heat: 0,
        chipScale: 0.92,
        punctureLeak: material === 'barrel',
        ignite: false,
        instantExplode: false,
        crush: false,
        cleave: false,
        shatterGlassInstant: true,
      }
    case 'vx07':
    case 'enemy_rifle':
    default: {
      const isEnemy = weapon === 'enemy_rifle'
      return {
        damage:
          material === 'glass'
            ? 24
            : material === 'fixture'
              ? 40
              : material === 'barrel'
                ? isEnemy
                  ? 14
                  : 22
                : material === 'crate'
                  ? isEnemy
                    ? 12
                    : 18
                  : isEnemy
                    ? 7
                    : 11,
        chew: isEnemy ? 7 : 12,
        heat: 0,
        chipScale: 0.72,
        punctureLeak: material === 'barrel',
        ignite: false,
        instantExplode: false,
        crush: false,
        cleave: false,
        shatterGlassInstant: false,
      }
    }
  }
}

export type GrazingProfile = {
  /** Whether the round grazed the surface obliquely enough to elongate into a keyhole/furrow. */
  isGrazing: boolean
  /** Whether the shallow deflection triggers a ricochet spark shower & zing on metal/concrete. */
  isRicochet: boolean
  /** Lengthwise stretch along surface-projected bullet trajectory (1..maxStretch). */
  stretchX: number
  /** Width compression perpendicular to trajectory (minWidthScale..1). */
  squeezeY: number
  /** Structural damage multiplier (1 for direct hits, reduced for extreme grazing deflections). */
  damageMul: number
}

/**
 * Compute physically grounded oblique-angle response for a projectile striking a surface at incidence `cosTheta` (`0..1`).
 * Direct perpendicular hits (`cosTheta >= 0.64`) produce exact full-strength craters;
 * shallow glancing hits stretch into realistic keyhole / ricochet gouges and deflect sparks along the reflection vector!
 */
export function resolveGrazingProfile(
  cosTheta: number,
  weapon: WeaponImpactKind,
  surface: ImpactSurface,
): GrazingProfile {
  const c = Math.max(0, Math.min(1, cosTheta))
  const ballistic =
    weapon === 'vx07' ||
    weapon === 'k50' ||
    weapon === 'sr01' ||
    weapon === 'sg12' ||
    weapon === 'p42' ||
    weapon === 'm90' ||
    weapon === 'enemy_rifle' ||
    weapon === 'enemy_marksman'
  if (!ballistic || surface === 'glass' || c >= OBJECT_IMPACT_CONFIG.grazing.stretchStartCos) {
    return { isGrazing: false, isRicochet: false, stretchX: 1, squeezeY: 1, damageMul: 1 }
  }
  const cfg = OBJECT_IMPACT_CONFIG.grazing
  const t = Math.max(0, Math.min(1, (cfg.stretchStartCos - c) / Math.max(0.05, cfg.stretchStartCos - 0.14)))
  const stretchX = 1 + (cfg.maxStretch - 1) * t
  const squeezeY = 1 - (1 - cfg.minWidthScale) * t
  const damageMul =
    c >= cfg.damageFalloffCos || weapon === 'm90' || weapon === 'sr01'
      ? 1
      : cfg.minDamageMul + (1 - cfg.minDamageMul) * (c / Math.max(0.05, cfg.damageFalloffCos))
  const isRicochet =
    c <= cfg.ricochetCos &&
    (surface === 'metal' || surface === 'concrete') &&
    weapon !== 'm90' &&
    weapon !== 'sr01'
  return { isGrazing: true, isRicochet, stretchX, squeezeY, damageMul }
}
