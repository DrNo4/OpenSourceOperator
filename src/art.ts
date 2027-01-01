import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  enhanceBatchMaterial,
  enhanceWorldSurfaceMaterial,
  type BatchMaterialKind,
  type WorldSurfaceStyle,
} from './shaders'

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

function cachedStd(
  key: string,
  color: number,
  roughness: number,
  metalness: number,
  envMapIntensity = 1,
  matKind: BatchMaterialKind = 'matte',
) {
  let m = paints.get(key)
  if (!m) {
    const std = new T.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity })
    std.userData.matKind = matKind
    enhanceBatchMaterial(std, matKind)
    m = std
    paints.set(key, m)
  }
  return m
}

export function matte(color: Paint) {
  if (typeof color !== 'number') return color
  return cachedStd(`m:${color}`, color, 0.78, 0.05, 0.85, 'matte')
}

export function metal(color: number, roughness = 0.34, metalness = 0.78, envMapIntensity = 1.25) {
  const k = `mt:${color}:${Math.round(roughness * 100)}:${Math.round(metalness * 100)}`
  return cachedStd(k, color, roughness, metalness, envMapIntensity, 'metal')
}

export function polymer(color: number, roughness = 0.62, metalness = 0.08) {
  const k = `pl:${color}:${Math.round(roughness * 100)}`
  return cachedStd(k, color, roughness, metalness, 0.92, 'polymer')
}

export function fabric(color: number, roughness = 0.92) {
  const k = `fb:${color}:${Math.round(roughness * 100)}`
  return cachedStd(k, color, roughness, 0.02, 0.68, 'fabric')
}

export function skinMat(color: number) {
  return cachedStd(`sk:${color}`, color, 0.68, 0.02, 0.76, 'skin')
}

/** Wet anatomical viscera / exposed striated muscle & blood-slick tissue (MeshPhysicalMaterial clearcoat + sheen!) */
export function fleshMat(color = 0x6c080d, roughness = 0.16) {
  const k = `fl:${color}:${Math.round(roughness * 100)}`
  let m = paints.get(k)
  if (!m) {
    const phys = new T.MeshPhysicalMaterial({
      color,
      roughness,
      metalness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      sheen: 0.72,
      sheenRoughness: 0.28,
      sheenColor: new T.Color(0xb81018),
      envMapIntensity: 1.55,
    })
    phys.userData.matKind = 'flesh'
    enhanceBatchMaterial(phys, 'flesh')
    m = phys
    paints.set(k, m)
  }
  return m
}

/** Porous fractured cortical bone material */
export function boneMat(color = 0xddd1bc) {
  return cachedStd(`bn:${color}`, color, 0.44, 0.02, 0.92, 'bone')
}

export function glass(color: number, opacity = 0.34, roughness = 0.06, envMapIntensity = 1.65) {
  const k = `gl:${color}:${Math.round(opacity * 100)}:${Math.round(roughness * 100)}`
  let m = paints.get(k)
  if (!m) {
    m = new T.MeshPhysicalMaterial({
      color,
      roughness,
      metalness: 0.12,
      transparent: opacity < 0.99,
      opacity,
      reflectivity: 0.96,
      ior: 1.52,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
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
  const mat = matte(color)
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  m.castShadow = !(mat.transparent || mat.alphaTest || mat instanceof T.MeshBasicMaterial)
  m.receiveShadow = !(mat instanceof T.MeshBasicMaterial)
  parent.add(m)
  return m
}

export function freezeStatic(root: T.Object3D) {
  root.updateWorldMatrix(true, true)
  root.traverse((o) => {
    o.matrixAutoUpdate = false
  })
  return root
}

export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

const cube = new T.BoxGeometry()
cube.userData.shared = true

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
  if (bevel) return mesh(parent, new RoundedBoxGeometry(w, h, d, 2, bevel), color, x, y, z)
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
  n = 14,
  rt = r,
) {
  return mesh(parent, new T.CylinderGeometry(rt, r, h, n), color, x, y, z)
}

export function capsule(
  parent: T.Object3D,
  color: Paint,
  x: number,
  y: number,
  z: number,
  r: number,
  length: number,
  capSegs = 5,
  radSegs = 12,
) {
  return mesh(parent, new T.CapsuleGeometry(r, length, capSegs, radSegs), color, x, y, z)
}

export function sphere(
  parent: T.Object3D,
  color: Paint,
  x: number,
  y: number,
  z: number,
  r: number,
  wSeg = 14,
  hSeg = 10,
) {
  return mesh(parent, new T.SphereGeometry(r, wSeg, hSeg), color, x, y, z)
}

export function lathe(
  parent: T.Object3D,
  color: Paint,
  pts: readonly [number, number][],
  x = 0,
  y = 0,
  z = 0,
  segs = 14,
) {
  const v2 = pts.map(([rx, py]) => new T.Vector2(rx, py))
  const geo = new T.LatheGeometry(v2, segs)
  geo.computeVertexNormals()
  return mesh(parent, geo, color, x, y, z)
}

export function beam(parent: T.Object3D, color: Paint, a: Vec, b: Vec, r: number) {
  const p = a.clone().lerp(b, 0.5)
  const m = cylinder(parent, color, p.x, p.y, p.z, r, a.distanceTo(b), 8)
  m.quaternion.setFromUnitVectors(new V(0, 1, 0), b.clone().sub(a).normalize())
  return m
}

// Bake non-moving parts into PBR material-tiered batches, preserving metalness/roughness/IBL AND procedural micro-detail shaders!
const batchTiers = new Map<string, T.MeshStandardMaterial>()
function getBatchMaterial(
  roughness: number,
  metalness: number,
  envMapIntensity: number,
  kind: BatchMaterialKind = 'matte',
) {
  const rq = Math.round(roughness * 20) / 20
  const mq = Math.round(metalness * 20) / 20
  const eq = Math.round(envMapIntensity * 10) / 10
  const key = `${kind}:${rq}:${mq}:${eq}`
  let m = batchTiers.get(key)
  if (!m) {
    if (kind === 'flesh') {
      const phys = new T.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: rq,
        metalness: mq,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        sheen: 0.72,
        sheenRoughness: 0.28,
        sheenColor: new T.Color(0xb81018),
        envMapIntensity: Math.max(eq, 1.5),
      })
      phys.userData.matKind = kind
      enhanceBatchMaterial(phys, kind)
      m = phys
    } else {
      m = new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: rq,
        metalness: mq,
        envMapIntensity: eq,
      })
      m.userData.matKind = kind
      enhanceBatchMaterial(m, kind)
    }
    batchTiers.set(key, m)
  }
  return m
}

const _bakeInv = new T.Matrix4()
const _bakeMat = new T.Matrix4()

type BakeBucket = {
  mat: T.Material
  castShadow: boolean
  receiveShadow: boolean
  geos: T.BufferGeometry[]
}

export function bake(root: T.Group) {
  root.updateWorldMatrix(true, true)
  _bakeInv.copy(root.matrixWorld).invert()
  const batches = new Map<T.Material, (BakeBucket | undefined)[]>()
  const sourceGeosToDispose = new Set<T.BufferGeometry>()
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const srcGeo = o.geometry
    if (!srcGeo.userData?.shared) sourceGeosToDispose.add(srcGeo)
    const geo = srcGeo.clone()
    if (geo.userData?.shared) {
      geo.userData = { ...geo.userData }
      delete geo.userData.shared
    }
    geo.applyMatrix4(_bakeMat.multiplyMatrices(_bakeInv, o.matrixWorld))
    let mat = o.material as T.Material
    const kind = (mat.userData?.matKind as BatchMaterialKind | undefined) ?? 'matte'
    const isBatchableFlesh = mat instanceof T.MeshPhysicalMaterial && kind === 'flesh'
    if (mat instanceof T.MeshStandardMaterial) {
      const hasEmissive =
        mat.emissiveIntensity > 0 &&
        (mat.emissive.r > 0 || mat.emissive.g > 0 || mat.emissive.b > 0 || !!mat.emissiveMap)
      if (
        (!(mat instanceof T.MeshPhysicalMaterial) || isBatchableFlesh) &&
        !hasEmissive &&
        !mat.map &&
        !mat.roughnessMap &&
        !mat.normalMap &&
        !mat.metalnessMap &&
        !mat.bumpMap &&
        !mat.aoMap &&
        !mat.alphaMap &&
        !mat.vertexColors &&
        !mat.transparent &&
        mat.opacity >= 1 &&
        mat.alphaTest === 0 &&
        !mat.polygonOffset &&
        mat.depthWrite &&
        !mat.flatShading &&
        !mat.wireframe &&
        !mat.userData?.carveInPlace &&
        mat.side === T.FrontSide &&
        (mat.userData?.matKind !== undefined || mat.onBeforeCompile === T.Material.prototype.onBeforeCompile)
      ) {
        const rgb = new Float32Array(geo.attributes.position.count * 3)
        for (let i = 0; i < rgb.length; i += 3) mat.color.toArray(rgb, i)
        geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
        mat = getBatchMaterial(mat.roughness, mat.metalness, mat.envMapIntensity, kind)
      }
    } else if (mat instanceof T.MeshLambertMaterial) {
      const hasEmissive =
        mat.emissiveIntensity > 0 &&
        (mat.emissive.r > 0 || mat.emissive.g > 0 || mat.emissive.b > 0 || !!mat.emissiveMap)
      if (
        !hasEmissive &&
        !mat.map &&
        !mat.normalMap &&
        !mat.bumpMap &&
        !mat.aoMap &&
        !mat.alphaMap &&
        !mat.vertexColors &&
        !mat.transparent &&
        mat.opacity >= 1 &&
        mat.alphaTest === 0 &&
        !mat.polygonOffset &&
        mat.depthWrite &&
        !mat.flatShading &&
        !mat.wireframe &&
        !mat.userData?.carveInPlace &&
        mat.side === T.FrontSide &&
        (mat.userData?.matKind !== undefined || mat.onBeforeCompile === T.Material.prototype.onBeforeCompile)
      ) {
        const rgb = new Float32Array(geo.attributes.position.count * 3)
        for (let i = 0; i < rgb.length; i += 3) mat.color.toArray(rgb, i)
        geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
        mat = getBatchMaterial(0.8, 0.04, 0.85, 'matte')
      }
    }
    const effectiveCastShadow =
      o.castShadow && !(mat.transparent || mat.alphaTest || mat instanceof T.MeshBasicMaterial)
    const receiveShadow = o.receiveShadow
    const flags = (effectiveCastShadow ? 1 : 0) | (receiveShadow ? 2 : 0)
    let byFlags = batches.get(mat)
    if (!byFlags) {
      byFlags = []
      batches.set(mat, byFlags)
    }
    let bucket = byFlags[flags]
    if (!bucket) {
      bucket = { mat, castShadow: effectiveCastShadow, receiveShadow, geos: [] }
      byFlags[flags] = bucket
    }
    bucket.geos.push(geo)
  })
  root.clear()
  for (const g of sourceGeosToDispose) g.dispose()
  for (const byFlags of batches.values()) {
    for (const bucket of byFlags) {
      if (!bucket) continue
      const { mat, castShadow, receiveShadow, geos } = bucket
      let merged: T.BufferGeometry | null
      if (geos.length === 1) {
        if (!geos[0].attributes.normal) geos[0].computeVertexNormals()
        merged = geos[0]
      } else {
        // Normalize optional attributes & index presence across geometries merged into the same batch
        const hasColor = geos.some((g) => !!g.attributes.color)
        const anyIndexed = geos.some((g) => g.index !== null)
        for (const g of geos) {
          if (!g.attributes.normal) g.computeVertexNormals()
          if (hasColor && !g.attributes.color) {
            const rgb = new Float32Array(g.attributes.position.count * 3).fill(1)
            g.setAttribute('color', new T.BufferAttribute(rgb, 3))
          }
          if (anyIndexed && g.index === null) {
            const count = g.attributes.position.count
            const idxArr = count <= 65535 ? new Uint16Array(count) : new Uint32Array(count)
            for (let i = 0; i < count; i++) idxArr[i] = i
            g.setIndex(new T.BufferAttribute(idxArr, 1))
          }
        }
        // Intersect attribute sets (and strip incompatible optional attributes) so mergeGeometries never fails
        const commonAttrs = new Set<string>(Object.keys(geos[0].attributes))
        for (let i = 1; i < geos.length; i++) {
          const attrs = geos[i].attributes
          for (const name of commonAttrs) {
            if (name === 'position') continue
            const a0 = geos[0].attributes[name]
            const ai = attrs[name]
            const gpu0 = a0 instanceof T.BufferAttribute ? a0.gpuType : undefined
            const gpui = ai instanceof T.BufferAttribute ? ai.gpuType : undefined
            if (
              !ai ||
              ai.itemSize !== a0.itemSize ||
              ai.array.constructor !== a0.array.constructor ||
              ai.normalized !== a0.normalized ||
              gpui !== gpu0
            ) {
              commonAttrs.delete(name)
            }
          }
        }
        for (const g of geos) {
          for (const name of Object.keys(g.attributes)) {
            if (!commonAttrs.has(name)) g.deleteAttribute(name)
          }
        }
        merged = mergeGeometries(geos, false)
        if (merged) {
          for (const g of geos) g.dispose()
        } else {
          for (const g of geos) {
            const m = mesh(root, g, mat)
            m.castShadow = castShadow
            m.receiveShadow = receiveShadow
          }
          continue
        }
      }
      if (!merged) continue
      const m = mesh(root, merged, mat)
      m.castShadow = castShadow
      m.receiveShadow = receiveShadow
    }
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
  tex.anisotropy = 16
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
  normalMap.anisotropy = 16
  normalMap.generateMipmaps = true
  normalMap.minFilter = T.LinearMipmapLinearFilter
  normalMap.needsUpdate = true

  const roughnessMap = new T.DataTexture(rData, size, size, T.RGBAFormat)
  roughnessMap.flipY = true
  roughnessMap.wrapS = roughnessMap.wrapT = T.RepeatWrapping
  roughnessMap.repeat.set(u, v)
  roughnessMap.anisotropy = 8
  roughnessMap.generateMipmaps = true
  roughnessMap.minFilter = T.LinearMipmapLinearFilter
  roughnessMap.needsUpdate = true

  return { normalMap, roughnessMap }
}

export type SurfaceStyle = WorldSurfaceStyle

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
    normalStrength: 1.85,
    roughBase: 0.88,
    roughAmp: 0.16,
    metalness: 0.02,
    env: 0.68,
    scale: 1.12,
  },
  terrain: {
    seed: 2049,
    normalStrength: 1.9,
    roughBase: 0.89,
    roughAmp: 0.16,
    metalness: 0.02,
    env: 0.72,
    scale: 1.1,
  },
  strata: {
    seed: 7321,
    normalStrength: 2.15,
    roughBase: 0.9,
    roughAmp: 0.18,
    metalness: 0.02,
    env: 0.64,
    scale: 1.25,
  },
  stone: {
    seed: 2689,
    normalStrength: 1.72,
    roughBase: 0.84,
    roughAmp: 0.24,
    metalness: 0.03,
    env: 0.78,
    scale: 1.05,
  },
  slab: {
    seed: 3793,
    normalStrength: 1.45,
    roughBase: 0.72,
    roughAmp: 0.32,
    metalness: 0.06,
    env: 0.92,
    scale: 0.96,
  },
  metal: {
    seed: 4897,
    normalStrength: 1.05,
    roughBase: 0.34,
    roughAmp: 0.26,
    metalness: 0.8,
    env: 1.32,
    scale: 0.72,
  },
  paint: {
    seed: 6001,
    normalStrength: 1.18,
    roughBase: 0.5,
    roughAmp: 0.34,
    metalness: 0.36,
    env: 1.1,
    scale: 0.82,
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
    const gain = style === 'paint' ? 0.54 : style === 'metal' ? 0.38 : style === 'strata' ? 1.15 : 1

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
        const fbm = rowSum[x]
        const grain = (r() - 0.5) * (style === 'metal' ? 20 : 42)
        let extra = 0
        if (style === 'sand') {
          // Multi-harmonic wind-sculpted desert sand ripples warped organically by fBm
          const phase = x * 0.049 + y * 0.0245 + fbm * 0.06
          const ripple =
            Math.sin(phase) * 0.65 + Math.sin(phase * 2.0 + 0.9) * 0.25 + Math.sin(phase * 4.0) * 0.1
          extra = ripple * 16
        } else if (style === 'strata') {
          // Layered sedimentary sandstone bedding planes + wind-carved horizontal ledges
          const bed = Math.sin(y * 0.147 + fbm * 0.09) * 0.6 + Math.sin(y * 0.39 + fbm * 0.05) * 0.32
          const crack = Math.sin(x * 0.098 + fbm * 0.08) * 0.22
          extra = (bed + crack) * 20
        } else if (style === 'metal') {
          // Fine anisotropic brushed-metal streaks along X
          const streak = (noise[(((y * 2) & 255) << 8) | ((x >> 4) & 255)] - 0.5) * 34
          extra = streak
        }
        const g = Math.max(0, Math.min(255, 218 + (fbm + grain) * gain + extra))
        // Warm/cool subtle chroma variation in sand, strata & stone
        if (style === 'sand') {
          data[off] = Math.min(255, g * 1.03)
          data[off + 1] = g * 0.985
          data[off + 2] = g * 0.925
        } else if (style === 'strata') {
          const warm = 0.96 + 0.08 * Math.sin(y * 0.11 + fbm * 0.04)
          data[off] = Math.min(255, g * 1.04 * warm)
          data[off + 1] = g * 0.97
          data[off + 2] = g * 0.9
        } else if (style === 'stone' || style === 'slab') {
          data[off] = g * 1.008
          data[off + 1] = g
          data[off + 2] = g * 0.982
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

    // Micro-speckles, mineral grit, quartz sparkles, pebbles & dust
    const specks = style === 'sand' ? 7600 : style === 'strata' ? 4200 : style === 'metal' ? 500 : 1800
    for (let i = 0; i < specks; i++) {
      const px = r() * size
      const py = r() * size
      const darkSpeck = r() < 0.7
      c.fillStyle = darkSpeck ? '#37211438' : '#fff7dc5c'
      const sw = r() * (style === 'sand' ? 3.4 : 2.8)
      const sh = r() * (style === 'sand' ? 2.6 : 2.2)
      c.fillRect(px, py, sw, sh)
      const ix = px | 0
      const iy = py | 0
      if (ix >= 0 && ix < size && iy >= 0 && iy < size) {
        height[iy * size + ix] = Math.max(0, Math.min(1, height[iy * size + ix] + (darkSpeck ? -0.11 : 0.1)))
      }
    }

    if (style === 'slab' || style === 'stone') {
      // Recessed concrete panel formwork seams + chamfer bevel highlight + fine aggregate cracks
      c.strokeStyle = '#31261e8c'
      c.lineWidth = 4.5
      c.strokeRect(0, 0, size, size)
      if (style === 'stone') {
        c.beginPath()
        c.moveTo(0, 256)
        c.lineTo(size, 256)
        c.moveTo(256, 0)
        c.lineTo(256, size)
        c.strokeStyle = '#382c2266'
        c.lineWidth = 3
        c.stroke()
      }
      c.strokeStyle = '#fff8ea62'
      c.lineWidth = 1.4
      c.strokeRect(3, 3, size - 6, size - 6)

      // Carve seam depth directly into heightfield for crisp grazing-light mortar joints!
      for (let k = 0; k < size; k++) {
        for (const e of [0, 1, 2, size - 1, size - 2]) {
          height[e * size + k] *= 0.4
          height[k * size + e] *= 0.4
        }
        if (style === 'stone') {
          height[256 * size + k] *= 0.56
          height[255 * size + k] *= 0.72
          height[k * size + 256] *= 0.56
          height[k * size + 255] *= 0.72
        }
      }

      // Formwork tie-rod recessed dimples with subtle vertical rust/water bleed streaks!
      const holes = style === 'stone' ? [32, 224, 288, 480] : [32, 480]
      for (const hx of holes)
        for (const hy of holes) {
          c.fillStyle = '#2d231b8e'
          c.beginPath()
          c.arc(hx, hy, 3.8, 0, Math.PI * 2)
          c.fill()
          // Subtle downward water/rust drip from tie-rod hole
          const drip = c.createLinearGradient(hx, hy, hx, hy + 46)
          drip.addColorStop(0, '#4a32223c')
          drip.addColorStop(1, '#4a322200')
          c.fillStyle = drip
          c.fillRect(hx - 2.4, hy, 4.8, 46)
          for (let dy = -3; dy <= 3; dy++)
            for (let dx = -3; dx <= 3; dx++) {
              if (dx * dx + dy * dy <= 10) {
                const px = (hx + dx) & 511
                const py = (hy + dy) & 511
                height[py * size + px] *= 0.44
              }
            }
        }

      // Realistic branched stress cracks carved into both albedo AND heightfield!
      const crackCount = style === 'slab' ? 4 : 3
      for (let ci = 0; ci < crackCount; ci++) {
        let cx = r() * size
        let cy = r() * size
        let ang = r() * Math.PI * 2
        c.strokeStyle = '#2a221c58'
        c.lineWidth = 1.2
        c.beginPath()
        c.moveTo(cx, cy)
        for (let s = 0; s < 14; s++) {
          ang += (r() - 0.5) * 0.7
          const nx = cx + Math.cos(ang) * (8 + r() * 12)
          const ny = cy + Math.sin(ang) * (8 + r() * 12)
          c.lineTo(nx, ny)
          const steps = 6
          for (let t = 0; t <= steps; t++) {
            const ix = Math.round(cx + ((nx - cx) * t) / steps) & 511
            const iy = Math.round(cy + ((ny - cy) * t) / steps) & 511
            height[iy * size + ix] *= 0.72
          }
          cx = nx
          cy = ny
        }
        c.stroke()
      }

      // Oil/weathering blotches on tarmac slabs
      if (style === 'slab') {
        for (let i = 0; i < 8; i++) {
          const ox = r() * size
          const oy = r() * size
          const or = 20 + r() * 48
          const gr = c.createRadialGradient(ox, oy, 2, ox, oy, or)
          gr.addColorStop(0, '#261f1a28')
          gr.addColorStop(1, '#261f1a00')
          c.fillStyle = gr
          c.fillRect(ox - or, oy - or, or * 2, or * 2)
        }
      }
    }

    if (style === 'paint' || style === 'metal') {
      // Industrial weathering streaks, scuffs, rivet lines & bare-metal micro-scratches
      for (let i = 0; i < 620; i++) {
        c.fillStyle = style === 'paint' ? '#4a261414' : '#18202818'
        c.fillRect(r() * size, r() * size, r() * 4.5, r() * 96)
      }
      // Faint panel seam + rivet rows on industrial paint/metal
      c.strokeStyle = '#181c2034'
      c.lineWidth = 2
      c.strokeRect(1, 1, size - 2, size - 2)
      for (let k = 16; k < size; k += 32) {
        for (const ry of [12, size - 12]) {
          c.fillStyle = '#1d222848'
          c.beginPath()
          c.arc(k, ry, 2.2, 0, Math.PI * 2)
          c.fill()
          height[ry * size + k] = Math.min(1, height[ry * size + k] + 0.22)
        }
      }
      for (let i = 0; i < 85; i++) {
        const sx = r() * size
        const sy = r() * size
        const sl = 10 + r() * 42
        const sa = (r() - 0.5) * 0.45
        c.strokeStyle = style === 'paint' ? '#dde2e840' : '#ffffff30'
        c.lineWidth = 1.1
        c.beginPath()
        c.moveTo(sx, sy)
        c.lineTo(sx + Math.cos(sa) * sl, sy + Math.sin(sa) * sl)
        c.stroke()
      }
    } else if (style !== 'sand' && style !== 'strata') {
      for (let i = 0; i < 420; i++) {
        c.fillStyle = '#5838280f'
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

  const mat = new T.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new T.Vector2(cfg.scale, cfg.scale),
    roughnessMap,
    roughness: 1,
    metalness: cfg.metalness,
    envMapIntensity: cfg.env,
    color,
  })
  enhanceWorldSurfaceMaterial(mat, style)
  return mat
}

// High-definition tactile parkerized/brushed gunmetal PBR maps for close-up first-person viewmodels!
let _gunmetalMaps: { map: T.CanvasTexture; normalMap: T.DataTexture; roughnessMap: T.DataTexture } | null =
  null
function getGunmetalMaps() {
  if (_gunmetalMaps) return _gunmetalMaps
  const size = 256
  const h = new Float32Array(size * size)
  const r = random(9921)
  const map = texture(size, size, (c) => {
    const img = c.createImageData(size, size)
    const d = img.data
    for (let y = 0; y < size; y++) {
      const rowStreak = (r() - 0.5) * 0.28
      for (let x = 0; x < size; x++) {
        const fine = (r() - 0.5) * 0.16
        const v = Math.max(0, Math.min(1, 0.52 + rowStreak * 0.65 + fine))
        h[y * size + x] = v
        const lum = Math.round(218 + (v - 0.5) * 42)
        const off = (y * size + x) * 4
        d[off] = lum
        d[off + 1] = lum
        d[off + 2] = Math.min(255, Math.round(lum * 1.02))
        d[off + 3] = 255
      }
    }
    c.putImageData(img, 0, 0)
    // Micro-scratches & burnished handling marks on machined steel receivers
    for (let i = 0; i < 42; i++) {
      const sx = r() * size
      const sy = r() * size
      const len = 10 + r() * 44
      const ang = (r() - 0.5) * 0.24
      c.strokeStyle = i % 3 === 0 ? '#ffffff28' : '#10141a24'
      c.lineWidth = 0.8 + r() * 0.7
      c.beginPath()
      c.moveTo(sx, sy)
      c.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len)
      c.stroke()
    }
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(2, 2)
  const { normalMap, roughnessMap } = buildNormalAndRoughness(h, size, 1.05, 0.3, 0.26, 2, 2)
  _gunmetalMaps = { map, normalMap, roughnessMap }
  return _gunmetalMaps
}

const gunmetalCache = new Map<string, T.MeshStandardMaterial>()
export function gunmetal(color: number, roughness = 1, metalness = 0.78) {
  const key = `${color}:${Math.round(roughness * 100)}:${Math.round(metalness * 100)}`
  let m = gunmetalCache.get(key)
  if (!m) {
    const { map, normalMap, roughnessMap } = getGunmetalMaps()
    m = new T.MeshStandardMaterial({
      color,
      map,
      normalMap,
      normalScale: new T.Vector2(0.45, 0.45),
      roughnessMap,
      roughness,
      metalness,
      envMapIntensity: 1.38,
    })
    m.userData.matKind = 'metal'
    gunmetalCache.set(key, m)
  }
  return m
}

// High-definition diamond-knurled stippled tactical grip polymer for firearms & gloves!
let _stippleMaps: { normalMap: T.DataTexture; roughnessMap: T.DataTexture } | null = null
function getStippleMaps() {
  if (_stippleMaps) return _stippleMaps
  const size = 256
  const h = new Float32Array(size * size)
  const r = random(7417)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Tactical diamond checkering + micro-bead stipple
      const d1 = ((x + y) & 7) - 3.5
      const d2 = ((x - y) & 7) - 3.5
      const pyr = 1 - Math.min(1, (Math.abs(d1) + Math.abs(d2)) * 0.22)
      h[y * size + x] = Math.max(0, Math.min(1, 0.25 + pyr * 0.55 + (r() - 0.5) * 0.16))
    }
  }
  _stippleMaps = buildNormalAndRoughness(h, size, 1.35, 0.68, 0.22, 4, 4)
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
      normalScale: new T.Vector2(0.58, 0.58),
      roughnessMap,
      roughness: 1,
      metalness: 0.08,
      envMapIntensity: 0.95,
    })
    m.userData.matKind = 'polymer'
    gripCache.set(color, m)
  }
  return m
}

// High-definition woven ripstop tactical BDU fabric maps (optional camo patterning!)
let _ripstopMaps: { normalMap: T.DataTexture; roughnessMap: T.DataTexture } | null = null
function getRipstopMaps() {
  if (_ripstopMaps) return _ripstopMaps
  const size = 256
  const h = new Float32Array(size * size)
  const r = random(5123)
  for (let y = 0; y < size; y++) {
    const gridY = (y & 15) === 0 ? 0.14 : 0
    for (let x = 0; x < size; x++) {
      const gridX = (x & 15) === 0 ? 0.14 : 0
      const weave = ((x ^ y) & 1) === 0 ? 0.08 : -0.08
      const fold = Math.sin(x * 0.075 + y * 0.05) * 0.12 + Math.sin(y * 0.11 - x * 0.04) * 0.08
      h[y * size + x] = Math.max(0, Math.min(1, 0.5 + weave + gridX + gridY + fold + (r() - 0.5) * 0.08))
    }
  }
  _ripstopMaps = buildNormalAndRoughness(h, size, 1.15, 0.88, 0.14, 3, 3)
  return _ripstopMaps
}

const tacticalClothCache = new Map<string, T.MeshStandardMaterial>()
export function tacticalCloth(baseHex: number, camoHexA?: number, camoHexB?: number) {
  const key = `${baseHex}:${camoHexA ?? -1}:${camoHexB ?? -1}`
  let m = tacticalClothCache.get(key)
  if (!m) {
    const { normalMap, roughnessMap } = getRipstopMaps()
    let map: T.CanvasTexture | undefined
    if (camoHexA !== undefined) {
      const r = random(baseHex ^ (camoHexA * 17))
      const baseC = new T.Color(baseHex)
      const cA = new T.Color(camoHexA)
      const cB = new T.Color(camoHexB ?? baseHex)
      map = texture(256, 256, (c) => {
        c.fillStyle = `#${baseC.getHexString()}`
        c.fillRect(0, 0, 256, 256)
        // Organic MultiCam / Desert-Woodland disruptive camo patches
        for (let i = 0; i < 42; i++) {
          const cx = r() * 256
          const cy = r() * 256
          const rx = 14 + r() * 34
          const ry = 8 + r() * 22
          const ang = r() * Math.PI
          c.fillStyle = i % 3 === 0 ? `#${cB.getHexString()}d8` : `#${cA.getHexString()}cc`
          c.beginPath()
          c.ellipse(cx, cy, rx, ry, ang, 0, Math.PI * 2)
          c.fill()
        }
        // Subtle stitched seam lines & ripstop micro-texture
        c.strokeStyle = 'rgba(18, 16, 14, 0.16)'
        c.lineWidth = 1
        for (let k = 0; k < 256; k += 16) {
          c.beginPath()
          c.moveTo(k, 0)
          c.lineTo(k, 256)
          c.moveTo(0, k)
          c.lineTo(256, k)
          c.stroke()
        }
      })
      map.wrapS = map.wrapT = T.RepeatWrapping
      map.repeat.set(2, 2)
    }
    m = new T.MeshStandardMaterial({
      color: map ? 0xffffff : baseHex,
      ...(map ? { map } : {}),
      normalMap,
      normalScale: new T.Vector2(0.52, 0.52),
      roughnessMap,
      roughness: 1,
      metalness: 0.02,
      envMapIntensity: 0.7,
    })
    m.userData.matKind = 'fabric'
    tacticalClothCache.set(key, m)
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
    grad.addColorStop(0, '#120804e8')
    grad.addColorStop(0.45, '#1e100a84')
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
