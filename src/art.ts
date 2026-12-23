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
const paints = new Map<number, T.Material>()
export function matte(color: Paint) {
  if (typeof color !== 'number') return color
  if (!paints.has(color)) paints.set(color, new T.MeshLambertMaterial({ color }))
  return paints.get(color)!
}
export const lit = (color: number) => new T.MeshBasicMaterial({ color })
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

// Bake non-moving parts into batches, preserving local coordinates and painted surfaces.
const batchPaint = new T.MeshLambertMaterial({ vertexColors: true })
export function bake(root: T.Group) {
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert()
  const batches = new Map<T.Material, T.BufferGeometry[]>()
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const geo: T.BufferGeometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld))
    let mat = o.material
    if (mat.isMeshLambertMaterial && !mat.map && !mat.vertexColors && mat.side === T.FrontSide) {
      const rgb = new Float32Array(geo.attributes.position.count * 3)
      for (let i = 0; i < rgb.length; i += 3) mat.color.toArray(rgb, i)
      geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
      mat = batchPaint
    }
    if (!batches.has(mat)) batches.set(mat, [])
    batches.get(mat)!.push(geo)
  })
  root.clear()
  for (const [mat, geos] of batches) {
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
export function surface(color: number, style: 'sand' | 'stone' | 'paint' | 'slab', u = 1, v = 1) {
  const map = texture(512, 512, (c) => {
    const image = c.createImageData(512, 512)
    const data = image.data
    const noise = new Float64Array(65536)
    for (let k = 0; k < 65536; k++) noise[k] = rng()
    const rowSum = new Float64Array(512)
    const gain = style === 'paint' ? 0.42 : 1
    for (let y = 0; y < 512; y++) {
      rowSum.fill(0)
      for (let n = 4; n <= 256; n *= 2) {
        const mask = n - 1
        const b = (y * n) / 512
        const j = b | 0
        const fb = b - j
        const fb0 = 1 - b + j
        const r0 = (j & mask) << 8
        const r1 = ((j + 1) & mask) << 8
        const stepX = n / 512
        for (let x = 0; x < 512; x++) {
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
      let off = y * 512 * 4
      for (let x = 0; x < 512; x++) {
        const g = 219 + (rowSum[x] + (rng() - 0.5) * 42) * gain
        data[off] = g
        data[off + 1] = g
        data[off + 2] = g
        data[off + 3] = 255
        off += 4
      }
    }
    c.putImageData(image, 0, 0)
    for (let i = 0; i < (style === 'sand' ? 5000 : 950); i++) {
      c.fillStyle = rng() < 0.7 ? '#37211430' : '#fff6da59'
      c.fillRect(rng() * 512, rng() * 512, rng() * 3, rng() * 2)
    }
    if (style === 'slab' || style === 'stone') {
      c.strokeStyle = '#4b392c66'
      c.lineWidth = 3
      c.strokeRect(0, 0, 512, 512)
      c.strokeStyle = '#fff6e766'
      c.lineWidth = 1
      c.strokeRect(2, 2, 508, 508)
      for (const x of [32, 480])
        for (const y of [32, 480]) {
          c.fillStyle = '#45392970'
          c.beginPath()
          c.arc(x, y, 3, 0, 7)
          c.fill()
        }
    }
    if (style !== 'sand')
      for (let i = 0; i < 500; i++) {
        c.fillStyle = '#5838280b'
        c.fillRect(rng() * 512, rng() * 512, rng() * 4, rng() * 80)
      }
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(u, v)
  return new T.MeshLambertMaterial({ map, color })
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
  const map = texture(512, 256, (c) => {
    c.font = '900 240px "Barlow Condensed", sans-serif'
    c.fillStyle = color
    c.textAlign = 'center'
    c.scale(490 / c.measureText(text).width, 1.38)
    c.fillText(text, (c.measureText(text).width * 256) / 490, 176)
    c.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 2400; i++) c.fillRect(rng() * 512, rng() * 256, rng() * 4, rng() * 3)
  })
  return decal(parent, new T.MeshLambertMaterial({ map, alphaTest: 0.4 }), x, y, z, w, h)
}
const contact = new T.MeshBasicMaterial({
  map: texture(128, 128, (c) => {
    const grad = c.createRadialGradient(64, 64, 2, 64, 64, 64)
    grad.addColorStop(0, '#1e0f0be6')
    grad.addColorStop(0.48, '#29171386')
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
