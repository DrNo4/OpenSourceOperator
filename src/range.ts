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
} from './art'

const steel = metal(0x2f3c46, 0.38, 0.78),
  trim = metal(0x52606b, 0.42, 0.66),
  galv = metal(0x7c868d, 0.34, 0.82),
  black = polymer(0x161d25, 0.56),
  orange = polymer(0xe65c19, 0.44, 0.14),
  white = matte(0xe8dec9),
  yellow = polymer(0xeb9f18, 0.46, 0.12)

const towerGlass = glass(0x163042, 0.96, 0.04, 2.25)
const glassGlint = glass(0x456e85, 0.96, 0.03, 2.4)
const lampGlow = lit(0xfff0cc, 2.2)

type RangeMaterials = {
  concrete: T.MeshStandardMaterial
  cement: T.MeshStandardMaterial
  rust: T.MeshStandardMaterial
  grey: T.MeshStandardMaterial
  stripes: T.MeshStandardMaterial
}

let _rangeMaterials: RangeMaterials | null = null

function getRangeMaterials(): RangeMaterials {
  if (!_rangeMaterials) {
    _rangeMaterials = {
      concrete: surface(0xd4cdc0, 'stone', 4, 2),
      cement: surface(0xcec3b0, 'stone', 2, 1),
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
    }
  }
  return _rangeMaterials
}

export function range(scene: T.Scene, world: R.World) {
  const { concrete, cement, rust, grey, stripes } = getRangeMaterials()
  const g = group(scene)
  const rng = random(541)
  const beacons: T.MeshBasicMaterial[] = []

  const solid = (x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) => {
    world.createCollider(
      R.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(x, y, z)
        .setRotation(new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw)),
    )
  }
  function wall(c: Paint, x: number, y: number, z: number, w: number, h: number, d: number) {
    solid(x, y, z, w, h, d)
    return box(g, c, x, y, z, w, h, d)
  }
  solid(0, -0.25, 0, 90, 0.5, 90)
  wall(surface(0xaba49a, 'slab', 4, 7), 0, -0.1, 10, 11, 0.2, 18)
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
    const beaconMat = lit(0xff2c12, 2.5)
    beacons.push(beaconMat)
    cylinder(g, beaconMat, x, y + h, z, 0.085, 0.18)
  }
  const flags: T.PlaneGeometry[] = []
  const cloth = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    roughness: 0.9,
    metalness: 0.02,
    map: texture(128, 32, (c) => {
      c.fillStyle = '#e85b18'
      c.fillRect(0, 0, 128, 32)
      c.fillStyle = '#f2e6cc'
      c.fillRect(19, 0, 19, 32)
    }),
  })
  function flag(x: number, y: number, z: number) {
    cylinder(g, galv, x, y + 1.85, z, 0.046, 3.7)
    const geo = new T.PlaneGeometry(2.4, 1.05, 18, 4)
    geo.translate(1.2, 0, 0)
    flags.push(geo)
    mesh(scene, geo, cloth, x, y + 2.94, z)
  }
  // Range control bunker, with an upper observation gallery and reflective sky-tinted glass.
  wall(concrete, -10.5, 2.1, -2.7, 10.6, 4.2, 7.2)
  wall(steel, -10.5, 4.24, -2.7, 11, 0.26, 7.6)
  wall(cement, -11.3, 5.38, -3.4, 8.55, 2.3, 5.6)
  wall(steel, -11.3, 6.61, -3.4, 9.15, 0.22, 6.24)
  box(g, orange, -11.3, 6.45, -0.38, 9, 0.13, 0.14)
  for (let i = 0; i < 6; i++) {
    box(g, black, -14.73 + i * 1.37, 5.43, -0.58, 1.35, 1.38, 0.08)
    box(g, towerGlass, -14.73 + i * 1.37, 5.44, -0.52, 1.24, 1.22, 0.065)
    box(g, glassGlint, -14.73 + i * 1.37, 5.87, -0.475, 1.24, 0.26, 0.03)
  }
  for (let i = 0; i < 4; i++) {
    box(g, black, -7.01, 5.43, -1.4 - i * 1.29, 0.16, 1.38, 1.24)
    box(g, towerGlass, -6.97, 5.44, -1.4 - i * 1.29, 0.06, 1.22, 1.12)
  }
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
    for (let i = 0; i < 4; i++)
      for (const h of [9.24, 9.8])
        box(g, lampGlow, x - 0.89 + i * 0.59, h, z + 0.22, 0.49, 0.44, 0.16).rotation.x = 0.28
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
  function barrier(x: number, z: number, rot = 0) {
    const p = group(g, x, 0, z)
    p.rotation.y = rot
    solid(x, 0.56, z, 3.55, 1.12, 0.72, rot)
    box(p, cement, 0, 0.37, 0, 3.55, 0.74, 0.78, 0.09)
    box(p, cement, 0, 0.86, 0, 3.5, 0.58, 0.52, 0.07)
    box(p, orange, 0, 0.88, 0, 3.51, 0.26, 0.528)
    for (const s of [-1, 1]) {
      decal(p, stripes, 0, 0.88, s * 0.27, 3.44, 0.27).rotation.y = s < 0 ? Math.PI : 0
      box(p, trim, s * 1.16, 0.074, 0, 0.4, 0.15, 0.79)
    }
    shadow(p, 0, 0, 5.68, 1.71)
  }
  barrier(5.72, 6.43, -0.18)
  barrier(-2.84, -5.22, 0.1)
  barrier(-9, 7.2)
  barrier(8, -8.82, 0.7)
  barrier(-5.5, 16)
  barrier(-15, -9)
  // Short platform with a walkable stair approach.
  wall(concrete, 17, 1, -3, 5, 2, 7)
  for (let i = 0; i < 10; i++) wall(cement, 17, (10 - i) * 0.1, 0.7 + i * 0.4, 4, 2 - i * 0.2, 0.4)
  rail(19.45, 2, -3, 7, Math.PI / 2)
  for (let i = 0; i < 105; i++) {
    const x = (rng() - 0.5) * 40,
      z = (rng() - 0.5) * 41
    if (Math.abs(x) < 6 && z > 0) continue
    const r = 0.15 + rng() * 0.38
    cylinder(g, fabric(0xb88154, 0.94), x, 0.005, z, r, 0.008, 7).scale.z = 0.23
  }
  bake(g)
  return (time: number) => {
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
    // Realistic aviation obstruction beacon pulse atop radio masts
    for (let i = 0; i < beacons.length; i++) {
      const pulse = 0.65 + 2.4 * Math.pow(Math.max(0, Math.sin(time * 2.4 + i * 1.7)), 4)
      beacons[i].color.setRGB(1.0 * pulse, 0.16 * pulse, 0.07 * pulse)
    }
  }
}

export function propModel(barrel: boolean) {
  const { rust, grey } = getRangeMaterials()
  const p = new T.Group()
  if (barrel) {
    cylinder(p, rust, 0, 0, 0, 0.362, 1.04, 20)
    for (const h of [-0.51, -0.23, 0.23, 0.51]) cylinder(p, steel, 0, h, 0, 0.38, 0.048, 20)
    cylinder(p, white, 0, 0.32, 0, 0.365, 0.1, 20)
    cylinder(p, galv, 0.19, 0.53, 0, 0.056, 0.045)
  } else {
    box(p, grey, 0, 0, 0, 1.17, 1.13, 1.17, 0.07)
    for (const s of [-1, 1]) {
      for (const d of [-1, 1]) {
        box(p, trim, s * 0.526, 0, d * 0.526, 0.152, 1.2, 0.152, 0.022)
        for (const h of [-0.39, 0.39]) box(p, galv, s * 0.526, h, d * 0.526, 0.157, 0.064, 0.157)
        box(p, black, s * 0.37, d * 0.505, 0, 0.092, 0.2, 1.197)
        box(p, black, 0, d * 0.505, s * 0.37, 1.197, 0.2, 0.092)
      }
      box(p, steel, 0, s * 0.527, 0, 1.22, 0.148, 1.22, 0.025)
      for (let j = 0; j < 4; j++) box(p, steel, 0, -0.315 + j * 0.21, s * 0.59, 0.87, 0.072, 0.025)
      box(p, yellow, 0, 0.21, s * 0.605, 0.38, 0.154, 0.016)
      for (let j = 0; j < 3; j++)
        box(p, black, -0.105 + j * 0.075, 0.21, s * 0.616, 0.036, 0.115, 0.01).rotation.z = -0.42
      box(p, white, 0, -0.26, s * 0.603, 0.17, 0.062, 0.018)
      box(p, yellow, s * 0.59, 0.21, 0, 0.016, 0.154, 0.38)
    }
  }
  return bake(p)
}
