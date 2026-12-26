import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const V = T.Vector3
export type Vec = T.Vector3

export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const rng = random(1585)
export type Paint = number | T.Material

const paints = new Map<string, T.Material>()

function cachedStd(key: string, color: number, roughness: number, metalness: number, envMapIntensity = 1) {
  let m = paints.get(key)
  if (!m) {
    m = new T.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity })
    paints.set(key, m)
  }
  return m
}

export function matte(color: Paint) {
  if (typeof color !== 'number') return color
  return cachedStd(`m:${color}`, color, 0.78, 0.05, 0.85)
}

export function metal(color: number, roughness = 0.34, metalness = 0.78, envMapIntensity = 1.2) {
  const k = `mt:${color}:${Math.round(roughness * 100)}:${Math.round(metalness * 100)}`
  return cachedStd(k, color, roughness, metalness, envMapIntensity)
}

export function polymer(color: number, roughness = 0.62, metalness = 0.08) {
  const k = `pl:${color}:${Math.round(roughness * 100)}`
  return cachedStd(k, color, roughness, metalness, 0.92)
}

export function fabric(color: number, roughness = 0.92) {
  const k = `fb:${color}:${Math.round(roughness * 100)}`
  return cachedStd(k, color, roughness, 0.02, 0.68)
}

export function skinMat(color: number) {
  return cachedStd(`sk:${color}`, color, 0.72, 0.02, 0.72)
}

export function glass(color: number, opacity = 0.34, roughness = 0.06, envMapIntensity = 1.55) {
  const k = `gl:${color}:${Math.round(opacity * 100)}:${Math.round(roughness * 100)}`
  let m = paints.get(k)
  if (!m) {
    m = new T.MeshPhysicalMaterial({
      color,
      roughness,
      metalness: 0.12,
      transparent: opacity < 0.99,
      opacity,
      reflectivity: 0.95,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity,
      depthWrite: opacity >= 0.99,
    })
    paints.set(k, m)
  }
  return m
}

// HDR-capable emissive material (outputs > 1.0 linear energy so HDR bloom halos catch it naturally).
export const lit = (color: number, intensity = 1.75) => {
  const c = new T.Color(color).multiplyScalar(intensity)
  return new T.MeshBasicMaterial({ color: c, toneMapped: false })
}

export function mesh(parent: T.Object3D, geo: T.BufferGeometry, color: Paint, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, matte(color))
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  parent.add(m)
  return m
}

export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

const cube = new T.BoxGeometry()

export function box(
  parent: T.Object3D,
  color: Paint,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  bevel = 0,
) {
  if (bevel) return mesh(parent, new RoundedBoxGeometry(w, h, d, 1, bevel), color, x, y, z)
  const m = mesh(parent, cube, color, x, y, z)
  m.scale.set(w, h, d)
  return m
}

export function cylinder(
  parent: T.Object3D,
  color: Paint,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  n = 12,
  rt = r,
) {
  return mesh(parent, new T.CylinderGeometry(rt, r, h, n), color, x, y, z)
}

export function beam(parent: T.Object3D, color: Paint, a: Vec, b: Vec, r: number) {
  const p = a.clone().lerp(b, 0.5)
  const m = cylinder(parent, color, p.x, p.y, p.z, r, a.distanceTo(b), 6)
  m.quaternion.setFromUnitVectors(new V(0, 1, 0), b.clone().sub(a).normalize())
  return m
}

// Bake non-moving parts into PBR material-tiered batches, preserving metalness/roughness/IBL response.
const batchTiers = new Map<string, T.MeshStandardMaterial>()
function getBatchMaterial(roughness: number, metalness: number, envMapIntensity: number) {
  const rq = Math.round(roughness * 20) / 20
  const mq = Math.round(metalness * 20) / 20
  const eq = Math.round(envMapIntensity * 10) / 10
  const key = `${rq}:${mq}:${eq}`
  let m = batchTiers.get(key)
  if (!m) {
    m = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: rq,
      metalness: mq,
      envMapIntensity: eq,
    })
    batchTiers.set(key, m)
  }
  return m
}

export function bake(root: T.Group) {
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert()
  const batches = new Map<T.Material, T.BufferGeometry[]>()
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const geo: T.BufferGeometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld))
    let mat = o.material as T.Material
    if (
      mat instanceof T.MeshStandardMaterial &&
      !(mat instanceof T.MeshPhysicalMaterial) &&
      !mat.map &&
      !mat.normalMap &&
      !mat.roughnessMap &&
      !mat.vertexColors &&
      !mat.transparent &&
      mat.side === T.FrontSide &&
      mat.emissiveIntensity === 0
    ) {
      const rgb = new Float32Array(geo.attributes.position.count * 3)
      for (let i = 0; i < rgb.length; i += 3) mat.color.toArray(rgb, i)
      geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
      mat = getBatchMaterial(mat.roughness, mat.metalness, mat.envMapIntensity)
    } else if (
      mat instanceof T.MeshLambertMaterial &&
      !mat.map &&
      !mat.vertexColors &&
      !mat.transparent &&
      mat.side === T.FrontSide
    ) {
      const rgb = new Float32Array(geo.attributes.position.count * 3)
      for (let i = 0; i < rgb.length; i += 3) mat.color.toArray(rgb, i)
      geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
      mat = getBatchMaterial(0.8, 0.04, 0.85)
    }
    if (!batches.has(mat)) batches.set(mat, [])
    batches.get(mat)!.push(geo)
  })
  root.clear()
  for (const [mat, geos] of batches) {
    // Normalize optional attributes across geometries merged into the same batch
    const hasColor = geos.some((g) => !!g.attributes.color)
    const hasUv = geos.every((g) => !!g.attributes.uv)
    for (const g of geos) {
      if (!g.attributes.normal) g.computeVertexNormals()
      if (!hasUv && g.attributes.uv) g.deleteAttribute('uv')
      if (hasColor && !g.attributes.color) {
        const rgb = new Float32Array(g.attributes.position.count * 3).fill(1)
        g.setAttribute('color', new T.BufferAttribute(rgb, 3))
      }
    }
    const m = mesh(root, mergeGeometries(geos), mat)
    if (mat.transparent || mat.alphaTest || mat instanceof T.MeshBasicMaterial) m.castShadow = false
  }
  return root
}

export function texture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function buildNormalAndRoughness(
  height: Float32Array,
  size: number,
  normalStrength: number,
  roughBase: number,
  roughAmp: number,
  u: number,
  v: number,
) {
  const nData = new Uint8Array(size * size * 4)
  const rData = new Uint8Array(size * size * 4)
  const mask = size - 1
  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask
    const yp = (y + 1) & mask
    const row = y * size
    const rowM = ym * size
    const rowP = yp * size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask
      const xp = (x + 1) & mask
      // 3x3 Sobel gradient for crisp grazing-light micro-normals
      const tl = height[rowM + xm]
      const tc = height[rowM + x]
      const tr = height[rowM + xp]
      const ml = height[row + xm]
      const mc = height[row + x]
      const mr = height[row + xp]
      const bl = height[rowP + xm]
      const bc = height[rowP + x]
      const br = height[rowP + xp]

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * normalStrength
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * normalStrength
      const invLen = 1 / Math.hypot(dx, dy, 1)
      const off = (row + x) * 4
      nData[off] = Math.max(0, Math.min(255, (-dx * invLen * 0.5 + 0.5) * 255))
      // flipY=true maps row 0 to top of image (positive V = up -> invert dy sign)
      nData[off + 1] = Math.max(0, Math.min(255, (dy * invLen * 0.5 + 0.5) * 255))
      nData[off + 2] = Math.max(0, Math.min(255, (invLen * 0.5 + 0.5) * 255))
      nData[off + 3] = 255

      const rv = Math.max(0.08, Math.min(0.98, roughBase + (0.5 - mc) * roughAmp))
      const rb = Math.round(rv * 255)
      rData[off] = rb
      rData[off + 1] = rb
      rData[off + 2] = rb
      rData[off + 3] = 255
    }
  }
  const normalMap = new T.DataTexture(nData, size, size, T.RGBAFormat)
  normalMap.flipY = true
  normalMap.wrapS = normalMap.wrapT = T.RepeatWrapping
  normalMap.repeat.set(u, v)
  normalMap.anisotropy = 8
  normalMap.generateMipmaps = true
  normalMap.minFilter = T.LinearMipmapLinearFilter
  normalMap.needsUpdate = true

  const roughnessMap = new T.DataTexture(rData, size, size, T.RGBAFormat)
  roughnessMap.flipY = true
  roughnessMap.wrapS = roughnessMap.wrapT = T.RepeatWrapping
  roughnessMap.repeat.set(u, v)
  roughnessMap.anisotropy = 4
  roughnessMap.generateMipmaps = true
  roughnessMap.minFilter = T.LinearMipmapLinearFilter
  roughnessMap.needsUpdate = true

  return { normalMap, roughnessMap }
}

export type SurfaceStyle = 'sand' | 'stone' | 'paint' | 'slab' | 'metal'

const SURFACE_CFG: Record<
  SurfaceStyle,
  {
    seed: number
    normalStrength: number
    roughBase: number
    roughAmp: number
    metalness: number
    env: number
    scale: number
  }
> = {
  sand: {
    seed: 1585,
    normalStrength: 1.55,
    roughBase: 0.9,
    roughAmp: 0.14,
    metalness: 0.02,
    env: 0.65,
    scale: 0.95,
  },
  stone: {
    seed: 2689,
    normalStrength: 1.45,
    roughBase: 0.86,
    roughAmp: 0.2,
    metalness: 0.03,
    env: 0.75,
    scale: 0.9,
  },
  slab: {
    seed: 3793,
    normalStrength: 1.2,
    roughBase: 0.72,
    roughAmp: 0.28,
    metalness: 0.06,
    env: 0.9,
    scale: 0.85,
  },
  metal: {
    seed: 4897,
    normalStrength: 0.85,
    roughBase: 0.36,
    roughAmp: 0.24,
    metalness: 0.76,
    env: 1.25,
    scale: 0.6,
  },
  paint: {
    seed: 6001,
    normalStrength: 0.95,
    roughBase: 0.52,
    roughAmp: 0.32,
    metalness: 0.34,
    env: 1.05,
    scale: 0.72,
  },
}

const surfaceBaseCache = new Map<
  SurfaceStyle,
  { map: T.CanvasTexture; normalMap: T.DataTexture; roughnessMap: T.DataTexture }
>()

function getSurfaceBase(style: SurfaceStyle) {
  const cached = surfaceBaseCache.get(style)
  if (cached) return cached

  const cfg = SURFACE_CFG[style]
  const r = random(cfg.seed)
  const size = 512
  const height = new Float32Array(size * size)
  const map = texture(size, size, (c) => {
    const image = c.createImageData(size, size)
    const data = image.data
    const noise = new Float64Array(65536)
    for (let k = 0; k < 65536; k++) noise[k] = r()
    const rowSum = new Float64Array(size)
    const gain = style === 'paint' ? 0.5 : style === 'metal' ? 0.34 : 1

    for (let y = 0; y < size; y++) {
      rowSum.fill(0)
      for (let n = 4; n <= 256; n *= 2) {
        const mask = n - 1
        const b = (y * n) / size
        const j = b | 0
        const fb = b - j
        const fb0 = 1 - b + j
        const r0 = (j & mask) << 8
        const r1 = ((j + 1) & mask) << 8
        const stepX = n / size
        for (let x = 0; x < size; x++) {
          const a = x * stepX
          const i = a | 0
          const fa = a - i
          const fa0 = 1 - a + i
          const c0 = i & mask
          const c1 = (i + 1) & mask
          rowSum[x] +=
            ((noise[r0 + c0] * fa0 + noise[r0 + c1] * fa) * fb0 +
              (noise[r1 + c0] * fa0 + noise[r1 + c1] * fa) * fb -
              0.5) *
            17
        }
      }
      let off = y * size * 4
      const hRow = y * size
      for (let x = 0; x < size; x++) {
        let fbm = rowSum[x]
        const grain = (r() - 0.5) * (style === 'metal' ? 18 : 38)
        let extra = 0
        if (style === 'sand') {
          // Wind-sculpted desert sand ripples warped organically by fBm
          const phase = x * 0.049 + y * 0.0245 + fbm * 0.055
          const ripple = Math.sin(phase) * 0.65 + Math.sin(phase * 2 + 0.8) * 0.22
          extra = ripple * 13
        } else if (style === 'metal') {
          // Fine anisotropic brushed-metal streaks along X
          const streak = (noise[(((y * 2) & 255) << 8) | ((x >> 4) & 255)] - 0.5) * 28
          extra = streak
        }
        const g = Math.max(0, Math.min(255, 218 + (fbm + grain) * gain + extra))
        // Warm/cool subtle chroma variation in sand & stone
        if (style === 'sand') {
          data[off] = Math.min(255, g * 1.02)
          data[off + 1] = g * 0.99
          data[off + 2] = g * 0.94
        } else if (style === 'stone' || style === 'slab') {
          data[off] = g * 1.005
          data[off + 1] = g
          data[off + 2] = g * 0.985
        } else {
          data[off] = g
          data[off + 1] = g
          data[off + 2] = g
        }
        data[off + 3] = 255
        height[hRow + x] = g / 255
        off += 4
      }
    }
    c.putImageData(image, 0, 0)

    // Micro-speckles, mineral grit, pebbles & dust
    const specks = style === 'sand' ? 6200 : style === 'metal' ? 400 : 1200
    for (let i = 0; i < specks; i++) {
      const px = r() * size
      const py = r() * size
      const darkSpeck = r() < 0.72
      c.fillStyle = darkSpeck ? '#37211432' : '#fff6da52'
      const sw = r() * (style === 'sand' ? 3.2 : 2.6)
      const sh = r() * (style === 'sand' ? 2.4 : 2.2)
      c.fillRect(px, py, sw, sh)
      const ix = px | 0
      const iy = py | 0
      if (ix >= 0 && ix < size && iy >= 0 && iy < size) {
        height[iy * size + ix] = Math.max(0, Math.min(1, height[iy * size + ix] + (darkSpeck ? -0.09 : 0.08)))
      }
    }

    if (style === 'slab' || style === 'stone') {
      // Recessed concrete panel formwork seams + chamfer highlight
      c.strokeStyle = '#3b2e237a'
      c.lineWidth = 4
      c.strokeRect(0, 0, size, size)
      if (style === 'stone') {
        c.beginPath()
        c.moveTo(0, 256)
        c.lineTo(size, 256)
        c.moveTo(256, 0)
        c.lineTo(256, size)
        c.strokeStyle = '#40332854'
        c.lineWidth = 2.5
        c.stroke()
      }
      c.strokeStyle = '#fff6e758'
      c.lineWidth = 1.2
      c.strokeRect(3, 3, size - 6, size - 6)

      // Carve seam depth directly into heightfield for authentic normal-mapped mortar joints!
      for (let k = 0; k < size; k++) {
        for (const e of [0, 1, 2, size - 1, size - 2]) {
          height[e * size + k] *= 0.45
          height[k * size + e] *= 0.45
        }
        if (style === 'stone') {
          height[256 * size + k] *= 0.62
          height[255 * size + k] *= 0.75
          height[k * size + 256] *= 0.62
          height[k * size + 255] *= 0.75
        }
      }

      // Formwork tie-rod recessed dimples
      const holes = style === 'stone' ? [32, 224, 288, 480] : [32, 480]
      for (const hx of holes)
        for (const hy of holes) {
          c.fillStyle = '#362b2180'
          c.beginPath()
          c.arc(hx, hy, 3.4, 0, Math.PI * 2)
          c.fill()
          for (let dy = -3; dy <= 3; dy++)
            for (let dx = -3; dx <= 3; dx++) {
              if (dx * dx + dy * dy <= 9) {
                const px = (hx + dx) & 511
                const py = (hy + dy) & 511
                height[py * size + px] *= 0.5
              }
            }
        }

      // Subtle hairline cracks & oil/weathering blotches on concrete slabs
      if (style === 'slab') {
        for (let i = 0; i < 6; i++) {
          const ox = r() * size
          const oy = r() * size
          const or = 18 + r() * 44
          const gr = c.createRadialGradient(ox, oy, 2, ox, oy, or)
          gr.addColorStop(0, '#2a221c22')
          gr.addColorStop(1, '#2a221c00')
          c.fillStyle = gr
          c.fillRect(ox - or, oy - or, or * 2, or * 2)
        }
      }
    }

    if (style === 'paint' || style === 'metal') {
      // Industrial weathering streaks, scuffs & bare-metal micro-scratches
      for (let i = 0; i < 520; i++) {
        c.fillStyle = style === 'paint' ? '#4f2c1b0e' : '#1b222a14'
        c.fillRect(r() * size, r() * size, r() * 4, r() * 90)
      }
      for (let i = 0; i < 65; i++) {
        const sx = r() * size
        const sy = r() * size
        const sl = 8 + r() * 34
        const sa = (r() - 0.5) * 0.45
        c.strokeStyle = style === 'paint' ? '#d8dde234' : '#ffffff26'
        c.lineWidth = 1
        c.beginPath()
        c.moveTo(sx, sy)
        c.lineTo(sx + Math.cos(sa) * sl, sy + Math.sin(sa) * sl)
        c.stroke()
      }
    } else if (style !== 'sand') {
      for (let i = 0; i < 420; i++) {
        c.fillStyle = '#5838280d'
        c.fillRect(r() * size, r() * size, r() * 4, r() * 82)
      }
    }
  })

  map.wrapS = map.wrapT = T.RepeatWrapping

  const { normalMap, roughnessMap } = buildNormalAndRoughness(
    height,
    size,
    cfg.normalStrength,
    cfg.roughBase,
    cfg.roughAmp,
    1,
    1,
  )

  const entry = { map, normalMap, roughnessMap }
  surfaceBaseCache.set(style, entry)
  return entry
}

export function surface(color: number, style: SurfaceStyle, u = 1, v = 1) {
  const cfg = SURFACE_CFG[style]
  const base = getSurfaceBase(style)

  const map = base.map.clone()
  map.repeat.set(u, v)
  map.needsUpdate = true

  const normalMap = base.normalMap.clone()
  normalMap.repeat.set(u, v)
  normalMap.needsUpdate = true

  const roughnessMap = base.roughnessMap.clone()
  roughnessMap.repeat.set(u, v)
  roughnessMap.needsUpdate = true

  return new T.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new T.Vector2(cfg.scale, cfg.scale),
    roughnessMap,
    roughness: 1,
    metalness: cfg.metalness,
    envMapIntensity: cfg.env,
    color,
  })
}

// Cached tactile gunmetal & stippled-polymer PBR materials for up-close first-person viewmodels!
let _gunmetalMaps: { normalMap: T.DataTexture; roughnessMap: T.DataTexture } | null = null
function getGunmetalMaps() {
  if (_gunmetalMaps) return _gunmetalMaps
  const size = 128
  const h = new Float32Array(size * size)
  const r = random(9921)
  for (let y = 0; y < size; y++) {
    const rowJitter = (r() - 0.5) * 0.26
    for (let x = 0; x < size; x++) {
      h[y * size + x] = Math.max(0, Math.min(1, 0.5 + rowJitter + (r() - 0.5) * 0.22))
    }
  }
  _gunmetalMaps = buildNormalAndRoughness(h, size, 0.75, 0.34, 0.22, 3, 3)
  return _gunmetalMaps
}

const gunmetalCache = new Map<string, T.MeshStandardMaterial>()
export function gunmetal(color: number, roughness = 1, metalness = 0.74) {
  const key = `${color}:${Math.round(roughness * 100)}:${Math.round(metalness * 100)}`
  let m = gunmetalCache.get(key)
  if (!m) {
    const { normalMap, roughnessMap } = getGunmetalMaps()
    m = new T.MeshStandardMaterial({
      color,
      normalMap,
      normalScale: new T.Vector2(0.32, 0.32),
      roughnessMap,
      roughness,
      metalness,
      envMapIntensity: 1.25,
    })
    gunmetalCache.set(key, m)
  }
  return m
}

let _stippleMaps: { normalMap: T.DataTexture; roughnessMap: T.DataTexture } | null = null
function getStippleMaps() {
  if (_stippleMaps) return _stippleMaps
  const size = 128
  const h = new Float32Array(size * size)
  const r = random(7417)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cell = ((x & 3) === 0 || (y & 3) === 0 ? -0.18 : 0.14) + (r() - 0.5) * 0.35
      h[y * size + x] = Math.max(0, Math.min(1, 0.5 + cell))
    }
  }
  _stippleMaps = buildNormalAndRoughness(h, size, 0.95, 0.72, 0.18, 4, 4)
  return _stippleMaps
}

const gripCache = new Map<number, T.MeshStandardMaterial>()
export function gripPolymer(color: number) {
  let m = gripCache.get(color)
  if (!m) {
    const { normalMap, roughnessMap } = getStippleMaps()
    m = new T.MeshStandardMaterial({
      color,
      normalMap,
      normalScale: new T.Vector2(0.42, 0.42),
      roughnessMap,
      roughness: 1,
      metalness: 0.06,
      envMapIntensity: 0.85,
    })
    gripCache.set(color, m)
  }
  return m
}

export function decal(
  parent: T.Object3D,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
) {
  const m = mesh(parent, new T.PlaneGeometry(w, h), mat, x, y, z)
  m.castShadow = false
  return m
}

const labelMats = new Map<string, T.MeshStandardMaterial>()

export function label(
  parent: T.Object3D,
  text: string,
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
) {
  const key = `${text}\0${color}`
  let mat = labelMats.get(key)
  if (!mat) {
    const map = texture(512, 256, (c) => {
      c.font = '900 240px "Barlow Condensed", sans-serif'
      c.fillStyle = color
      c.textAlign = 'center'
      c.scale(490 / c.measureText(text).width, 1.38)
      c.fillText(text, (c.measureText(text).width * 256) / 490, 176)
      c.globalCompositeOperation = 'destination-out'
      for (let i = 0; i < 2400; i++) c.fillRect(rng() * 512, rng() * 256, rng() * 4, rng() * 3)
    })
    mat = new T.MeshStandardMaterial({
      map,
      alphaTest: 0.4,
      roughness: 0.85,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
    labelMats.set(key, mat)
  }
  return decal(parent, mat, x, y, z, w, h)
}

const contact = new T.MeshBasicMaterial({
  map: texture(128, 128, (c) => {
    const grad = c.createRadialGradient(64, 64, 2, 64, 64, 64)
    grad.addColorStop(0, '#180c08e0')
    grad.addColorStop(0.48, '#24141078')
    grad.addColorStop(1, '#32160700')
    c.fillStyle = grad
    c.fillRect(0, 0, 128, 128)
  }),
  transparent: true,
  depthWrite: false,
})

export function shadow(parent: T.Object3D, x: number, z: number, w: number, d: number, y = 0.014) {
  const m = decal(parent, contact, x, y, z, w, d)
  m.rotation.x = -Math.PI / 2
  return m
}
