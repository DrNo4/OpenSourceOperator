import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import {
  V,
  bake,
  beam,
  box,
  cylinder,
  decal,
  fabric,
  freezeStatic,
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
} from './art'
import { DestructibleEnvironment } from './destructibles'
import type { CarvableBoxSpec } from './destruction'
import { RANGE_COVER } from './ai'
import { TacticalNav } from './nav'
import type { SurfaceType } from './effects'
import { buildFieldConsole, disposeSectorObject, type PropSpawnSpec, type SectorInstance } from './sector'

const steel = metal(0x2f3c46, 0.38, 0.78),
  trim = metal(0x52606b, 0.42, 0.66),
  galv = metal(0x7c868d, 0.34, 0.82),
  bareSteel = metal(0xa8b4be, 0.24, 0.9, 1.35),
  darkVoid = polymer(0x101316, 0.88, 0.08),
  oilStain = polymer(0x16191c, 0.16, 0.12),
  cargoOlive = polymer(0x4b533e, 0.74, 0.08),
  black = polymer(0x161d25, 0.56),
  orange = polymer(0xe65c19, 0.44, 0.14),
  white = matte(0xe8dec9),
  yellow = polymer(0xeb9f18, 0.46, 0.12)

const lampGlow = lit(0xfff0cc, 2.2)

type RangeMaterials = {
  concrete: T.MeshStandardMaterial
  cement: T.MeshStandardMaterial
  slab: T.MeshStandardMaterial
  rust: T.MeshStandardMaterial
  grey: T.MeshStandardMaterial
  stripes: T.MeshStandardMaterial
  cloth: T.MeshStandardMaterial
}

let _rangeMaterials: RangeMaterials | null = null

function getRangeMaterials(): RangeMaterials {
  if (!_rangeMaterials) {
    _rangeMaterials = {
      concrete: surface(0xd4cdc0, 'stone', 4, 2),
      cement: surface(0xcec3b0, 'stone', 2, 1),
      slab: surface(0xaba49a, 'slab', 4, 7),
      rust: surface(0xd95b1e, 'paint', 1, 1),
      grey: surface(0x4d5963, 'paint', 1, 1),
      stripes: new T.MeshStandardMaterial({
        map: texture(512, 64, (c) => {
          c.fillStyle = '#252420'
          c.fillRect(0, 0, 512, 64)
          c.transform(1, 0, -0.65, 1, 0, 0)
          c.fillStyle = '#efa218'
          for (let i = 0; i <= 8; i++) c.fillRect(i * 64, 0, 32, 64)
          // Subtle weathering grit over hazard stripes
          c.setTransform(1, 0, 0, 1, 0, 0)
          c.fillStyle = '#1b181426'
          for (let i = 0; i < 160; i++) {
            c.fillRect((i * 73) % 512, (i * 29) % 64, 4 + (i % 7), 2 + (i % 3))
          }
        }),
        roughness: 0.64,
        metalness: 0.12,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      cloth: new T.MeshStandardMaterial({
        side: T.DoubleSide,
        roughness: 0.9,
        metalness: 0.02,
        map: texture(128, 32, (c) => {
          c.fillStyle = '#e85b18'
          c.fillRect(0, 0, 128, 32)
          c.fillStyle = '#f2e6cc'
          c.fillRect(19, 0, 19, 32)
        }),
      }),
    }
  }
  return _rangeMaterials
}

export const RANGE_SUPPLIES: readonly PropSpawnSpec[] = [
  [-5.75, 7.39],
  [-4.42, 7.32],
  [-5.75, 7.39, 1.22],
  [-3.34, 6.88, 0, 1],
  [6.64, 4.55],
  [6.64, 4.55, 1.22],
  [7.9, 4.5],
  [3.86, 5.7, 0, 1],
  [-4, -1.14],
  [-3.04, -1.38, 0, 1],
  [3.65, -6],
  [4.89, -6],
  [3.65, -6, 1.22],
  [-8.3, 13, 0, 1],
  [-8.7, 14],
  [10, 13],
  [11.25, 13],
  [-3.55, -13, 0, 1],
  [11, -4, 0, 1],
]

export function range(scene: T.Scene, world: R.World): SectorInstance {
  const { concrete, cement, slab, rust, grey, stripes, cloth } = getRangeMaterials()
  const root = group(scene)
  const g = group(root)
  const rng = random(541)
  const destructibles = new DestructibleEnvironment(scene, world)
  const colliders: R.Collider[] = []
  const carvableBoxes: CarvableBoxSpec[] = []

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
  function wall(c: Paint, x: number, y: number, z: number, w: number, h: number, d: number) {
    solid(x, y, z, w, h, d)
    return box(g, c, x, y, z, w, h, d)
  }
  solid(0, -0.25, 0, 90, 0.5, 90, 0, { isFloor: true })
  // Visual-only flush slab: the 90x90 ground solid above already supplies the y=0 floor collider.
  box(g, slab, 0, -0.1, 10, 11, 0.2, 18).castShadow = false
  for (const s of [-1, 1]) {
    box(g, yellow, s * 4.96, 0.004, 10, 0.1, 0.008, 18)
    box(g, white, s * 2.34, 0.004, 10, 0.064, 0.008, 18)
    for (let i = 0; i < 18; i++)
      box(g, white, s * 2.18, 0.004, i + 1.12, i % 3 === 0 ? 0.32 : 0.14, 0.008, 0.048)
    for (let i = 0; i < 12; i++)
      box(g, white, s * 4.62, 0.004, i * 1.5 + 1.5, 0.19, 0.008, 0.78).rotation.y = -s * 0.53
    for (const z of [6.9, 7.5, 15, 15.6])
      box(g, white, s * 0.44, 0.005, z, 1.03, 0.008, 0.17).rotation.y = -s * 0.5
    for (let i = 0; i < 11; i++) {
      const p = (i - 5) * 4
      wall(concrete, p, 1.44, s * 22, 4, 2.88, 0.42)
      wall(concrete, s * 22, 1.44, p, 0.42, 2.88, 4)
      for (const dir of [0, 1]) {
        const k = group(g)
        k.rotation.y = (dir * Math.PI) / 2
        box(k, steel, p, 2.92, s * 22, 4, 0.13, 0.48)
        box(k, steel, p, 3.44, s * 22, 0.09, 1.22, 0.09)
        for (let j = 0; j < 3; j++) box(k, galv, p, 3.3 + j * 0.32, s * 22, 4, 0.024, 0.022)
      }
    }
  }
  function rail(x: number, y: number, z: number, w: number, dir = 0) {
    const a = group(g, x, y, z)
    a.rotation.y = dir
    for (let i = 0; i <= Math.ceil(w / 2); i++)
      box(a, steel, (i * w) / Math.ceil(w / 2) - w / 2, 0.55, 0, 0.064, 1.1, 0.064)
    for (const h of [0.52, 1.06]) box(a, h === 0.52 ? steel : yellow, 0, h, 0, w, 0.064, 0.064)
  }
  function door(x: number, z: number, w: number, h: number) {
    box(g, black, x, h / 2, z, w + 0.32, h + 0.4, 0.28)
    for (let j = 0; j < 10; j++) box(g, steel, x, (h * (j + 0.5)) / 10, z + 0.15, w, h / 10 - 0.016, 0.04)
    box(g, trim, x, h + 0.24, z, w + 0.53, 0.14, 0.65)
    box(g, lampGlow, x, h + 0.145, z + 0.24, w * 0.6, 0.06, 0.05)
    for (const s of [-1, 1]) {
      box(g, trim, x + s * (w / 2 + 0.11), h / 2, z + 0.13, 0.22, h, 0.21)
      box(g, yellow, x + s * (w / 2 + 0.11), 0.6, z + 0.26, 0.21, 1.2, 0.05)
      for (let i = 0; i < 3; i++)
        box(g, black, x + s * (w / 2 + 0.11), 0.21 + i * 0.32, z + 0.3, 0.21, 0.14, 0.02)
    }
  }
  function mast(x: number, y: number, z: number, h: number) {
    for (let i = 0; i < 4; i++) {
      cylinder(g, i % 2 === 0 ? white : orange, x, y + (h * (i + 0.5)) / 4, z, 0.074, h / 4)
      if (i > 1)
        beam(g, black, new V(x - 0.62, y + (h * i) / 4, z), new V(x + 0.62, y + (h * i) / 4, z), 0.036)
    }
    for (const s of [-1, 1]) {
      box(g, cement, x + s * 0.57, y + h * 0.72, z, 0.23, 1.48, 0.22)
      beam(g, galv, new V(x, y + h * 0.65, z), new V(x + s * 1.6, y, z), 0.021)
    }
    carvableBoxes.push({
      x,
      y: y + h * 0.5,
      z,
      w: 1.6,
      h: h + 0.1,
      d: 1.6,
      yaw: 0,
      visualOnly: true,
      structureMaterial: 'metal',
    })
  }
  const flags: T.PlaneGeometry[] = []
  function flag(x: number, y: number, z: number) {
    cylinder(g, galv, x, y + 1.85, z, 0.046, 3.7)
    const geo = new T.PlaneGeometry(2.4, 1.05, 18, 4)
    geo.translate(1.2, 0, 0)
    flags.push(geo)
    const clothMesh = mesh(root, geo, cloth, x, y + 2.94, z)
    carvableBoxes.push({
      x,
      y: y + 1.85,
      z,
      w: 0.4,
      h: 3.75,
      d: 0.4,
      yaw: 0,
      visualOnly: true,
      structureMaterial: 'metal',
      attachedObjects: [clothMesh],
    })
  }
  // Range control bunker, with an upper observation gallery (glass panes are first-class destructibles!).
  wall(concrete, -10.5, 2.1, -2.7, 10.6, 4.2, 7.2)
  shadow(g, -10.5, -2.7, 12.8, 9.2)
  wall(steel, -10.5, 4.24, -2.7, 11, 0.26, 7.6)
  // Corner structural steel I-beam pilasters & roof drainage conduits on Bunker 01
  for (const sx of [-15.82, -5.18]) {
    for (const sz of [-6.32, 0.92]) {
      box(g, steel, sx, 2.1, sz, 0.22, 4.24, 0.22)
    }
  }
  cylinder(g, galv, -15.72, 2.1, 0.94, 0.055, 4.2, 8)
  cylinder(g, galv, -5.28, 2.1, -6.28, 0.055, 4.2, 8)
  wall(cement, -11.3, 5.38, -3.4, 8.55, 2.3, 5.6)
  wall(steel, -11.3, 6.61, -3.4, 9.15, 0.22, 6.24)
  box(g, orange, -11.3, 6.45, -0.38, 9, 0.13, 0.14)
  // Rooftop galvanized HVAC ducting & junction boxes
  box(g, galv, -12.6, 6.95, -4.4, 2.4, 0.48, 0.62)
  cylinder(g, steel, -10.8, 7.1, -4.8, 0.18, 0.65, 10)
  rail(-10.5, 4.37, 0.92, 10.8)
  rail(-5.28, 4.37, -2.8, 7.4, Math.PI / 2)
  label(g, '01', '#242f34', -7.45, 2.27, 0.919, 2.43, 2.57)
  box(g, rust, -5.71, 2.1, 0.928, 0.67, 4.2, 0.07)
  box(g, rust, -5.16, 2.1, 0.12, 0.1, 4.2, 1.6)
  box(g, steel, -10.5, 0.25, 0.941, 10.6, 0.5, 0.08)
  door(-12.1, 0.91, 3.65, 3.25)
  mast(-9.3, 6.72, -3.8, 4.26)
  for (let i = 0; i < 3; i++) {
    const x = -14.26 + i * 1.05
    box(g, trim, x, 6.99, -2.6, 0.98, 0.52, 0.85)
    for (let j = 0; j < 4; j++) box(g, black, x, 6.82 + j * 0.103, -2.16, 0.86, 0.033, 0.055)
  }
  flag(-5.58, 4.36, -0.55)
  // Backstop and access gate.
  wall(concrete, 1.6, 2.38, -18, 14, 4.76, 4)
  shadow(g, 1.6, -18, 16.2, 6.4)
  for (const sx of [-5.42, 8.62]) box(g, steel, sx, 2.38, -15.98, 0.22, 4.78, 0.22)
  door(1.58, -15.93, 5.7, 3.78)
  label(g, 'RANGE', '#b4b2a2', 1.58, 2.53, -15.749, 3, 0.74)
  decal(g, stripes, 1.58, 0.28, -15.747, 5.68, 0.24)
  wall(steel, 1.6, 4.87, -18, 14.4, 0.22, 4.55)
  rail(1.6, 5, -16, 14)
  label(g, '02', '#384040', 6.6, 2.47, -15.985, 2.42, 2.62)
  box(g, rust, -4.87, 2.38, -15.97, 0.96, 4.76, 0.1)
  flag(6.9, 4.98, -16.6)
  mast(4.7, 4.98, -19, 6)
  for (const x of [-16, 15]) {
    const z = x > 0 ? -8 : 7
    cylinder(g, galv, x, 4.85, z, 0.11, 9.7)
    cylinder(g, steel, x, 0.8, z, 0.25, 1.6)
    box(g, steel, x, 9.5, z, 2.52, 1.25, 0.33)
    carvableBoxes.push(
      { x, y: 4.85, z, w: 0.52, h: 9.7, d: 0.52, yaw: 0, visualOnly: true, structureMaterial: 'metal' },
      { x, y: 9.5, z, w: 2.6, h: 1.32, d: 0.5, yaw: 0, visualOnly: true, structureMaterial: 'metal' },
    )
  }
  for (const [a, b] of [
    [new V(-15, 6.35, -3), new V(-16, 9.2, 7)],
    [new V(-12, 6.41, -5), new V(-4.5, 4.68, -18)],
    [new V(7, 4.6, -17), new V(15, 9, -8)],
    [new V(15, 9, -8), new V(13, 6, 2)],
  ]) {
    for (const sag of [1.3, 1.7]) {
      const mid = a.clone().lerp(b, 0.5)
      mid.y -= sag
      const path = new T.QuadraticBezierCurve3(a, mid, b)
      mesh(g, new T.TubeGeometry(path, 18, 0.021, 5, false), black)
    }
  }
  function freight(x: number, y: number, z: number, turn: boolean, c: Paint) {
    const p = group(g, x, y, z)
    if (turn) p.rotation.y = Math.PI / 2
    solid(x, y + 1.45, z, turn ? 3 : 7, 2.9, turn ? 7 : 3)
    carvableBoxes[carvableBoxes.length - 1].structureMaterial = 'metal'
    carvableBoxes[carvableBoxes.length - 1].collapsePad = 0.24
    box(p, c, 0, 1.45, 0, 6.98, 2.84, 2.87)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 24; i++) box(p, c, -3.28 + i * 0.284, 1.43, s * 1.45, 0.155, 2.61, 0.102)
      for (const h of [0.095, 2.81]) box(p, c, 0, h, s * 1.461, 7.06, 0.19, 0.16)
      for (const d of [-1, 1]) {
        box(p, c, d * 3.43, 1.42, s * 1.46, 0.17, 2.9, 0.17)
        box(p, steel, d * 3.51, 1.45, s * 0.682, 0.06, 2.68, 1.34)
        box(p, c, d * 3.56, 1.45, s * 0.682, 0.06, 2.56, 1.29)
        for (const k of [0.26, 1.05]) cylinder(p, galv, d * 3.61, 1.45, s * k, 0.04, 2.62)
        for (const h of [0.68, 2.2]) box(p, black, d * 3.63, h, s * 0.66, 0.075, 0.09, 0.98)
        box(p, steel, d * 3.44, 2.82, s * 1.46, 0.16, 0.2, 0.21)
      }
    }
    for (let i = 0; i < 3; i++)
      box(p, white, -2.5 + i * 0.35, 2.1, 1.504, 0.21, 0.82, 0.015).rotation.z = -0.42
    label(p, 'OSO  427  06', '#f2e8cf', 2.56, 2.26, 1.512, 1.1, 0.19)
    box(p, yellow, 2.88, 0.62, 1.51, 0.38, 0.35, 0.018)
    if (y === 0) shadow(p, 0, 0, 11, 5.5)
  }
  freight(11.4, 0, 0.95, false, grey)
  freight(11.72, 2.9, 1, false, rust)
  freight(13, 0, -9, true, rust)
  freight(-12, 0, -13, false, grey)
  freight(15, 0, 12, true, rust)
  freight(-15, 0, 14, true, grey)
  freight(5, 0, 18, false, grey)
  // Short platform with a walkable stair approach.
  wall(concrete, 17, 1, -3, 5, 2, 7)
  for (let i = 0; i < 10; i++) wall(cement, 17, (10 - i) * 0.1, 0.7 + i * 0.4, 4, 2 - i * 0.2, 0.4)
  rail(19.45, 2, -3, 7, Math.PI / 2)
  for (let i = 0; i < 105; i++) {
    const x = (rng() - 0.5) * 40,
      z = (rng() - 0.5) * 41
    if (Math.abs(x) < 6 && z > 0) continue
    const r = 0.15 + rng() * 0.38
    const pebble = cylinder(g, fabric(0xb88154, 0.94), x, 0.005, z, r, 0.008, 7)
    pebble.scale.z = 0.23
    pebble.castShadow = false
  }
  bake(g)
  freezeStatic(g)

  // In-world Sector 02 Level Test Dispatch Console on south-west tarmac shoulder (tucked behind Barrier 4, clear of all firing lanes)
  const dispatchPos = new V(-4.8, 0, 18.4)
  const dispatchConsole = buildFieldConsole(
    root,
    dispatchPos.x,
    0,
    dispatchPos.z,
    Math.PI * 0.22,
    'SECTOR 02 // LEVEL TEST',
    'BLACKGLASS COMPOUND',
    '#ff9330',
    0xff8c24,
  )
  solid(dispatchPos.x, 0.75, dispatchPos.z, 0.92, 1.5, 0.72, Math.PI * 0.22, { indestructible: true })

  const surfaceAt = (pos: T.Vector3, normal?: T.Vector3, dynamicBody = false): SurfaceType => {
    if (dynamicBody) return 'metal'
    const x = pos.x
    const z = pos.z
    if (pos.y < 0.12 && (!normal || normal.y > 0.7)) {
      return Math.abs(x) <= 5.58 && z >= 0.9 && z <= 19.1 ? 'concrete' : 'sand'
    }
    if (
      (x > 7.7 && x < 15.6 && z > -0.7 && z < 2.7) ||
      (x > 11.3 && x < 14.8 && z > -12.7 && z < -5.3) ||
      (x > -15.7 && x < -8.3 && z > -14.7 && z < -11.3) ||
      (x > 13.3 && x < 16.8 && z > 8.3 && z < 15.7) ||
      (x > -16.8 && x < -13.3 && z > 10.3 && z < 17.7) ||
      (x > 1.3 && x < 8.7 && z > 16.3 && z < 19.7)
    ) {
      return 'metal'
    }
    return 'concrete'
  }

  const groundSurfaceAt = (pos: T.Vector3): SurfaceType => {
    const footY = pos.y - 0.99
    if (footY > 0.28) {
      const x = pos.x
      const z = pos.z
      if (
        (x > 7.7 && x < 15.6 && z > -0.7 && z < 2.7) ||
        (x > 11.3 && x < 14.8 && z > -12.7 && z < -5.3) ||
        (x > -15.7 && x < -8.3 && z > -14.7 && z < -11.3) ||
        (x > 13.3 && x < 16.8 && z > 8.3 && z < 15.7) ||
        (x > -16.8 && x < -13.3 && z > 10.3 && z < 17.7) ||
        (x > 1.3 && x < 8.7 && z > 16.3 && z < 19.7)
      ) {
        return 'metal'
      }
      return 'concrete'
    }
    return Math.abs(pos.x) <= 5.58 && pos.z >= 0.9 && pos.z <= 19.1 ? 'concrete' : 'sand'
  }

  const animate = (time: number) => {
    for (const geo of flags) {
      const { position, uv } = geo.attributes
      for (let i = 0; i < position.count; i++) {
        const u = uv.getX(i),
          v = uv.getY(i)
        const wave = u * 8 + v * 0.6 - time * 4.5
        position.setY(i, (v - 0.5) * 1.05 + u * (Math.sin(wave) * 0.085 - 0.28))
        position.setZ(i, u * (Math.sin(wave) * 0.235 + Math.sin(wave * 2.2) * 0.042))
      }
      position.needsUpdate = true
      geo.computeVertexNormals()
    }
    dispatchConsole.animate(time)
    destructibles.animateBeacons(time)
  }

  const dispose = () => {
    for (const c of colliders) world.removeCollider(c, true)
    colliders.length = 0
    dispatchConsole.dispose()
    destructibles.dispose()
    disposeSectorObject(scene, root)
  }

  return {
    id: 'sandbox',
    title: 'Dustfall Range',
    locationHtml: 'SANDBOX <b>/</b> DUSTFALL RANGE',
    root,
    spawn: new V(0, 0.93, 14.3),
    spawnYaw: 0,
    boundsRadius: 23,
    navBoundsLimit: 20.3,
    flankBoundsLimit: 19.2,
    destructibles,
    carvableBoxes,
    nav: new TacticalNav(),
    cover: RANGE_COVER,
    crateCoverIds: [6, 7, 8, 9],
    barrierCount: 6,
    propsSpec: RANGE_SUPPLIES,
    qrfLzPoints: [new V(-11.5, 0, -16.5), new V(12.5, 0, -14.5), new V(0, 0, -15.5)],
    terminals: [
      {
        id: 'dispatch',
        pos: dispatchPos.clone(),
        radius: 3.1,
        label: 'LAUNCH LEVEL TEST · BLACKGLASS COMPOUND',
      },
    ],
    surfaceAt,
    groundSurfaceAt,
    animate,
    dispose,
  }
}

/**
 * Multi-stage destructible prop model (pre-built Stage 0 intact, Stage 1 dented/buckled, Stage 2 wrecked/ruptured).
 * All 3 stage groups are children from construction so toggling visibility never changes child counts or decal order!
 */
export function propModel(barrel: boolean) {
  const { rust, grey } = getRangeMaterials()
  const root = new T.Group()

  if (barrel) {
    // Stage 0: Intact pressurized steel fuel drum
    const s0 = new T.Group()
    cylinder(s0, rust, 0, 0, 0, 0.362, 1.04, 20)
    for (const h of [-0.51, -0.23, 0.23, 0.51]) cylinder(s0, steel, 0, h, 0, 0.38, 0.048, 20)
    cylinder(s0, white, 0, 0.32, 0, 0.365, 0.1, 20)
    cylinder(s0, galv, 0.19, 0.53, 0, 0.056, 0.045)
    bake(s0)

    // Stage 1: Dented / creased steel drum with scraped bare-silver folds & leaking dark oil streaks!
    const s1 = new T.Group()
    cylinder(s1, rust, 0, -0.28, 0, 0.362, 0.48, 16, 0.334)
    cylinder(s1, rust, 0.015, 0.26, -0.01, 0.334, 0.52, 16, 0.36)
    for (const h of [-0.51, -0.23, 0.23, 0.51]) {
      const rib = cylinder(s1, steel, 0, h, 0, 0.376, 0.048, 16)
      if (Math.abs(h) < 0.3) rib.rotation.z = h > 0 ? 0.06 : -0.07
    }
    cylinder(s1, white, 0.015, 0.32, -0.01, 0.352, 0.095, 16)
    cylinder(s1, galv, 0.19, 0.53, 0, 0.056, 0.045)
    // Bare-metal buckle creases + dark weeping oil trails down the drum wall
    box(s1, bareSteel, 0.04, 0.02, 0.34, 0.32, 0.045, 0.032).rotation.z = 0.26
    box(s1, bareSteel, -0.08, -0.08, -0.335, 0.28, 0.04, 0.032).rotation.z = -0.32
    box(s1, oilStain, 0.08, -0.18, 0.348, 0.09, 0.42, 0.022)
    box(s1, oilStain, -0.12, -0.22, 0.335, 0.065, 0.34, 0.022)
    bake(s1)
    s1.visible = false

    // Stage 2: Critically crushed & ruptured steel drum with torn black breach seam & buckled top!
    const s2 = new T.Group()
    const lower = cylinder(s2, rust, 0, -0.26, 0, 0.368, 0.5, 14, 0.29)
    lower.scale.set(1.06, 1, 0.86)
    const upper = cylinder(s2, rust, 0.03, 0.24, -0.02, 0.29, 0.5, 14, 0.35)
    upper.scale.set(1.08, 1, 0.84)
    upper.rotation.z = -0.1
    for (const h of [-0.5, 0.49]) {
      const r = cylinder(s2, steel, h > 0 ? 0.05 : 0, h, 0, 0.37, 0.046, 14)
      r.scale.set(1.05, 1, 0.86)
      if (h > 0) r.rotation.set(0.08, 0, -0.12)
    }
    // Torn jagged steel rupture split revealing dark interior + bright peeled lip
    box(s2, darkVoid, 0.02, 0.02, 0.295, 0.32, 0.22, 0.06).rotation.z = 0.22
    box(s2, bareSteel, 0.02, 0.14, 0.315, 0.36, 0.04, 0.035).rotation.z = 0.22
    box(s2, bareSteel, 0.02, -0.1, 0.315, 0.34, 0.04, 0.035).rotation.z = 0.22
    box(s2, oilStain, 0, -0.22, 0.325, 0.24, 0.46, 0.024)
    bake(s2)
    s2.visible = false

    root.add(s0, s1, s2)
    return root
  }

  // Heavy Supply Crate — Stage 0 (intact)
  const c0 = new T.Group()
  box(c0, grey, 0, 0, 0, 1.17, 1.13, 1.17, 0.07)
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) {
      box(c0, trim, s * 0.526, 0, d * 0.526, 0.152, 1.2, 0.152, 0.022)
      for (const h of [-0.39, 0.39]) box(c0, galv, s * 0.526, h, d * 0.526, 0.157, 0.064, 0.157)
      box(c0, black, s * 0.37, d * 0.505, 0, 0.092, 0.2, 1.197)
      box(c0, black, 0, d * 0.505, s * 0.37, 1.197, 0.2, 0.092)
    }
    box(c0, steel, 0, s * 0.527, 0, 1.22, 0.148, 1.22, 0.025)
    for (let j = 0; j < 4; j++) box(c0, steel, 0, -0.315 + j * 0.21, s * 0.59, 0.87, 0.072, 0.025)
    box(c0, yellow, 0, 0.21, s * 0.605, 0.38, 0.154, 0.016)
    for (let j = 0; j < 3; j++)
      box(c0, black, -0.105 + j * 0.075, 0.21, s * 0.616, 0.036, 0.115, 0.01).rotation.z = -0.42
    box(c0, white, 0, -0.26, s * 0.603, 0.17, 0.062, 0.018)
    box(c0, yellow, s * 0.59, 0.21, 0, 0.016, 0.154, 0.38)
  }
  bake(c0)

  // Stage 1: Dented / Buckled Supply Crate — warped slats, cracked panel opening revealing dark interior, bare-steel gouges!
  const c1 = new T.Group()
  box(c1, grey, 0, 0, 0, 1.14, 1.1, 1.14, 0.05)
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) {
      const col = box(c1, trim, s * 0.526, 0, d * 0.526, 0.15, 1.19, 0.15, 0.02)
      if (s === 1 && d === 1) col.rotation.set(0.05, 0, -0.07)
      box(c1, black, s * 0.37, d * 0.505, 0, 0.092, 0.2, 1.18)
    }
    const cap = box(c1, steel, 0, s * 0.522, 0, 1.21, 0.142, 1.21, 0.02)
    if (s === 1) cap.rotation.z = -0.04
    for (let j = 0; j < 4; j++) {
      if (j === 2 && s === 1) continue // Missing ripped slat
      const slat = box(c1, steel, 0, -0.315 + j * 0.21, s * 0.585, 0.84, 0.068, 0.024)
      if (j === 1) slat.rotation.z = s * 0.09
    }
  }
  // Torn panel breaches showing dark interior void + bare steel torn edges
  box(c1, darkVoid, 0.08, 0.08, 0.555, 0.54, 0.34, 0.06).rotation.z = -0.08
  box(c1, bareSteel, 0.08, 0.26, 0.575, 0.56, 0.036, 0.03).rotation.z = -0.08
  box(c1, bareSteel, -0.22, -0.06, -0.565, 0.44, 0.04, 0.03).rotation.z = 0.2
  box(c1, yellow, -0.1, 0.21, 0.59, 0.24, 0.14, 0.015)
  bake(c1)
  c1.visible = false

  // Stage 2: Heavily Wrecked Crate Frame — side panels blown open, twisted frame bars, exposed internal olive cargo crates!
  const c2 = new T.Group()
  // Internal dark interior + stacked military supply boxes peeking out of broken frame
  box(c2, darkVoid, 0, -0.05, 0, 0.94, 0.9, 0.94, 0.03)
  box(c2, cargoOlive, -0.18, -0.16, 0.12, 0.44, 0.38, 0.52, 0.02).rotation.y = 0.18
  box(c2, cargoOlive, 0.2, -0.12, -0.1, 0.42, 0.44, 0.48, 0.02).rotation.y = -0.24
  box(c2, cargoOlive, 0.04, 0.22, 0.06, 0.5, 0.26, 0.44, 0.02).rotation.set(0.12, 0.22, -0.15)
  // Bent steel base, buckled corner posts, and crooked hanging top frame
  box(c2, steel, 0, -0.52, 0, 1.2, 0.13, 1.2, 0.02)
  box(c2, steel, 0.04, 0.5, -0.03, 1.16, 0.12, 1.14, 0.02).rotation.set(0.08, 0.05, -0.11)
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) {
      const post = box(c2, trim, s * 0.51, 0, d * 0.51, 0.13, 1.14, 0.13, 0.018)
      post.rotation.set(d * 0.08, 0, -s * 0.09)
    }
    // Single dangling torn steel slat per side
    box(c2, bareSteel, 0.06 * s, -0.22, s * 0.56, 0.78, 0.065, 0.025).rotation.z = s * 0.24
  }
  bake(c2)
  c2.visible = false

  root.add(c0, c1, c2)
  return root
}
