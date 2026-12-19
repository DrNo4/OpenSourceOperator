import * as T from 'three'
import { V, bake, beam, box, cylinder, decal, group, label, lit, mesh, texture, type Paint } from './art'

const dark = 0x131923,
  metal = 0x35414c,
  edge = 0x61717c,
  black = 0x0a0e14,
  glove = 0x252934,
  white = 0xd9d7cc
const amber = 0xff731c,
  ice = lit(0x73faff),
  hot = lit(0xff3912)
const steel = new T.MeshStandardMaterial({ color: 0x303941, roughness: 0.48, metalness: 0.28 })
const halo = texture(128, 128, (c) => {
  const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, '#fff')
  grad.addColorStop(0.2, '#ffffff80')
  grad.addColorStop(0.55, '#ffffff26')
  grad.addColorStop(1, '#fff0')
  c.fillStyle = grad
  c.fillRect(0, 0, 128, 128)
})
export function glow(p: T.Object3D, color: number, x: number, y: number, z: number, size: number) {
  const m = new T.Sprite(
    new T.SpriteMaterial({
      map: halo,
      color,
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  )
  m.position.set(x, y, z)
  m.scale.setScalar(size)
  p.add(m)
  return m
}
function tube(p: T.Object3D, color: Paint, z: number, r: number, l: number, x = 0, y = 0) {
  return cylinder(p, color, x, y, z, r, l, 16).rotateX(Math.PI / 2)
}

// The optic's aperture is at the local origin, for a true sight picture when aiming.
export function rifle() {
  const p = new T.Group()
  const gun = group(p, 0, -0.18, 0)
  box(gun, steel, 0, 0, 0.035, 0.157, 0.14, 0.516, 0.018)
  box(gun, dark, 0, -0.05, 0.095, 0.142, 0.117, 0.42, 0.016)
  box(gun, metal, 0, 0.026, -0.36, 0.132, 0.098, 0.39, 0.018)
  box(gun, black, 0, -0.029, -0.371, 0.117, 0.048, 0.38, 0.009)
  for (const s of [-1, 1]) {
    box(gun, edge, s * 0.077, 0.016, 0.032, 0.012, 0.056, 0.36, 0.005)
    box(gun, dark, s * 0.084, 0.016, 0.032, 0.01, 0.037, 0.346, 0.004)
    box(gun, steel, s * 0.088, 0.016, 0.083, 0.01, 0.023, 0.212, 0.003)
    for (let i = 0; i < 8; i++) {
      box(gun, black, s * 0.066, 0.034, -0.523 + i * 0.043, 0.006, 0.043, 0.024, 0.002).rotation.x = 0.26
      box(gun, black, s * 0.071, -0.014, -0.515 + i * 0.043, 0.018, 0.02, 0.025, 0.002)
    }
    box(gun, amber, s * 0.078, -0.031, -0.128, 0.012, 0.037, 0.043)
    for (let i = 0; i < 3; i++)
      box(gun, white, s * 0.08, -0.03, -0.081 + i * 0.021, 0.009, 0.036, 0.011).rotation.x = 0.34
    for (const z of [-0.169, 0.144, 0.231]) {
      cylinder(gun, black, s * 0.079, -0.042, z, 0.012, 0.018, 8).rotation.z = Math.PI / 2
      cylinder(gun, edge, s * 0.089, -0.042, z, 0.005, 0.003, 6).rotation.z = Math.PI / 2
    }
  }
  tube(gun, dark, -0.62, 0.039, 0.19, 0, 0.018)
  tube(gun, steel, -0.738, 0.052, 0.17, 0, 0.018)
  for (const z of [-0.652, -0.686, -0.8]) tube(gun, black, z, 0.055, 0.016, 0, 0.018)
  tube(gun, amber, -0.665, 0.054, 0.012, 0, 0.018)
  box(gun, black, 0, 0.073, -0.119, 0.083, 0.023, 0.82)
  for (let i = 0; i < 33; i++) box(gun, steel, 0, 0.088, -0.515 + i * 0.0245, 0.097, 0.017, 0.015, 0.002)
  box(gun, black, 0, 0.11, -0.523, 0.022, 0.045, 0.02)
  box(gun, amber, 0, 0.131, -0.517, 0.012, 0.012, 0.013)
  box(gun, metal, 0, -0.15, -0.119, 0.11, 0.198, 0.154, 0.014).rotation.x = 0.16
  box(gun, black, 0, -0.146, 0.16, 0.088, 0.19, 0.104, 0.012).rotation.x = -0.23
  box(gun, dark, 0, -0.01, 0.39, 0.141, 0.148, 0.29, 0.021)
  box(gun, metal, 0, 0.02, 0.393, 0.15, 0.11, 0.19, 0.024)
  box(gun, amber, 0, 0.02, 0.317, 0.151, 0.113, 0.029, 0.014)
  for (let i = 0; i < 6; i++) box(gun, black, 0, 0.077, 0.355 + i * 0.023, 0.1, 0.005, 0.008)
  // Machined hood, mounting plate, lens and windage knobs.
  box(p, black, 0, -0.063, 0, 0.178, 0.063, 0.195, 0.009)
  box(p, metal, 0, -0.047, 0, 0.156, 0.048, 0.143, 0.011)
  for (const s of [-1, 1]) {
    box(p, steel, s * 0.071, 0.006, 0, 0.022, 0.094, 0.112, 0.006)
    box(p, steel, s * 0.054, 0.056, 0, 0.022, 0.055, 0.112, 0.005).rotation.z = s * 0.79
    box(p, edge, s * 0.071, 0.008, 0.056, 0.017, 0.059, 0.005)
    box(p, black, s * 0.071, 0.008, 0.06, 0.013, 0.051, 0.004)
    box(p, amber, s * 0.071, 0.026, 0.063, 0.013, 0.012, 0.003)
    for (const y of [-0.009, 0.018]) tube(p, edge, 0.063, 0.003, 0.004, s * 0.071, y)
    cylinder(p, dark, s * 0.085, -0.026, 0, 0.026, 0.036, 16).rotation.z = Math.PI / 2
    cylinder(p, metal, s * 0.105, -0.026, 0, 0.02, 0.009, 16).rotation.z = Math.PI / 2
    for (let i = 0; i < 4; i++) box(p, edge, s * 0.077, -0.049, -0.058 + i * 0.032, 0.013, 0.022, 0.013)
  }
  box(p, steel, 0, 0.071, 0, 0.083, 0.022, 0.115, 0.005)
  box(p, metal, 0, 0.072, 0.057, 0.072, 0.01, 0.004)
  box(p, black, 0, -0.049, 0.098, 0.118, 0.03, 0.012, 0.005)
  for (let i = 0; i < 5; i++)
    box(p, i < 4 ? ice : edge, -0.039 + i * 0.019, -0.049, 0.106, 0.011, 0.006, 0.005)
  box(p, amber, 0.069, -0.055, 0.099, 0.019, 0.023, 0.008)
  label(p, 'VX-07', '#e4e4dc', 0, -0.077, 0.099, 0.055, 0.014)
  bake(p)
  decal(
    p,
    new T.MeshBasicMaterial({ color: 0x45bccc, opacity: 0.13, transparent: true, depthWrite: false }),
    0,
    0.016,
    -0.023,
    0.124,
    0.088,
  )
  const dot = mesh(p, new T.RingGeometry(0.009, 0.0105, 32), hot, 0, 0.01, -0.02)
  mesh(dot, new T.CircleGeometry(0.0023, 12), lit(0xff3c16))
  glow(dot, 0xff4211, 0, 0, 0, 0.026)
  return { p, dot }
}

export function gauntlet(parent: T.Group, open: boolean) {
  const p = group(parent)
  const arm = group(p, 0, -0.018, 0.21)
  tube(arm, dark, 0.124, 0.091, 0.34)
  tube(arm, steel, 0.026, 0.099, 0.219)
  tube(arm, black, -0.051, 0.103, 0.045)
  tube(arm, amber, -0.087, 0.088, 0.019)
  tube(arm, glove, -0.123, 0.074, 0.093)
  for (const s of [-1, 1]) box(arm, metal, s * 0.065, 0.04, 0.034, 0.052, 0.101, 0.196, 0.016)
  box(arm, metal, 0, 0.077, 0.003, 0.116, 0.053, 0.146, 0.014)
  for (let i = 0; i < 3; i++) box(arm, open ? ice : black, 0, 0.105, -0.033 + i * 0.025, 0.059, 0.005, 0.014)
  box(p, glove, 0, 0, -0.007, 0.162, 0.09, 0.161, 0.031)
  for (let i = 0; i < 4; i++) {
    const finger = group(p, (i - 1.5) * 0.038, 0.01, -0.073)
    finger.rotation.y = (1.6 - i) * (open ? 0.19 : 0.05)
    finger.rotation.x = open ? 0.27 + i * 0.09 : 1.24
    box(finger, glove, 0, 0, -0.031, 0.037, 0.048, 0.088, 0.01)
    box(finger, black, 0, -0.012, -0.031, 0.038, 0.035, 0.044, 0.007)
    box(finger, glove, 0, 0.022, -0.095, 0.035, 0.047, 0.074, 0.011).rotation.x = open ? 0.65 : 1.48
  }
  box(p, glove, 0.084, 0.028, 0, 0.062, 0.091, 0.064, 0.02).rotation.z = -0.61
  box(p, dark, 0.109, 0.072, -0.025, 0.05, 0.06, 0.072, 0.014).rotation.x = 0.79
  return bake(p)
}
export function spell() {
  const p = new T.Group()
  const hand = gauntlet(p, true)
  hand.rotation.z = 0.3
  const orb = group(p, 0.027, 0.238, -0.071)
  mesh(orb, new T.IcosahedronGeometry(0.073, 1), lit(0xd3ffff))
  mesh(
    orb,
    new T.IcosahedronGeometry(0.098, 1),
    new T.MeshBasicMaterial({ color: 0x00eaff, wireframe: true }),
  )
  for (let i = 0; i < 3; i++) {
    const loop = group(orb)
    loop.rotation.set(i * 1.22, 0, i * 2)
    mesh(loop, new T.TorusGeometry(0.135, 0.0024, 5, 48, 4.8), ice)
    for (let j = 0; j < 9; j++) {
      const a = j * 1.67
      box(
        loop,
        j % 2 ? ice : lit(0x478dff),
        0.155 * Math.cos(a),
        0.155 * Math.sin(a),
        0,
        0.012,
        0.012,
        0.014,
      ).rotation.z = a
    }
  }
  glow(orb, 0x008aff, 0, 0, 0, 0.85)
  glow(orb, 0x00dfff, 0, 0, 0, 0.52)
  const light = new T.PointLight(0x00ffff, 0.25, 0.62)
  orb.add(light)
  return { p, orb }
}
export function sword() {
  const p = new T.Group()
  cylinder(p, black, 0, -0.168, 0, 0.047, 0.34)
  for (let i = 0; i < 8; i++) cylinder(p, metal, 0, -0.038 - i * 0.038, 0, 0.049, 0.016)
  box(p, steel, 0, 0, 0, 0.37, 0.064, 0.093, 0.014)
  for (const s of [-1, 1]) {
    box(p, amber, s * 0.12, 0, 0, 0.046, 0.067, 0.098, 0.006)
    box(p, metal, s * 0.193, 0.038, 0, 0.049, 0.129, 0.087, 0.009).rotation.z = -s * 0.51
  }
  box(p, edge, 0, 0.53, 0, 0.145, 1.06, 0.044, 0.011)
  box(p, steel, 0.012, 0.56, 0.018, 0.103, 1.05, 0.023)
  box(p, ice, -0.062, 0.536, 0, 0.014, 1.041, 0.047)
  box(p, ice, -0.004, 0.593, 0.032, 0.009, 0.97, 0.005)
  for (let i = 0; i < 4; i++)
    box(p, amber, 0.027, 0.119 + i * 0.039, 0.033, 0.03, 0.012, 0.006).rotation.z = 0.32
  cylinder(p, edge, 0, 1.165, 0, 0.078, 0.22, 4, 0.001).scale.z = 0.35
  beam(p, ice, new V(-0.061, 1.05, 0.01), new V(0, 1.27, 0.001), 0.007)
  bake(p)
  glow(p, 0x00d3ff, -0.04, 0.18, 0.034, 0.27)
  return p
}

export function humanoid(enemy: boolean, tint = 0xf27719) {
  const root = new T.Group()
  const suit = enemy ? 0xddd9cd : 0x48545c
  const accent = enemy ? 0xcb3922 : tint
  const body = group(root, 0, 1.09, 0)
  const chest = group(body)
  box(chest, dark, 0, 0.108, 0, 0.44, 0.51, 0.304, 0.07)
  for (let i = 0; i < 3; i++) box(chest, metal, 0, -0.058 + i * 0.082, 0.027, 0.456, 0.052, 0.32, 0.015)
  box(chest, suit, 0, 0.299, 0, 0.584, 0.323, 0.394, 0.061)
  box(chest, metal, 0, 0.312, 0.155, 0.368, 0.227, 0.14, 0.028)
  box(chest, dark, 0, 0.33, 0.231, 0.216, 0.057, 0.014)
  box(chest, enemy ? hot : ice, 0, 0.33, 0.242, 0.174, 0.024, 0.01)
  box(chest, black, 0, 0.51, 0, 0.21, 0.17, 0.21, 0.03)
  box(chest, suit, 0, 0.687, 0.027, 0.379, 0.367, 0.365, 0.072)
  box(chest, dark, 0, 0.66, 0.128, 0.384, 0.225, 0.238, 0.047)
  box(chest, enemy ? hot : ice, 0, 0.688, 0.25, 0.298, 0.052, 0.022, 0.009)
  box(chest, metal, 0, 0.557, 0.162, 0.196, 0.104, 0.158, 0.016)
  box(chest, accent, 0, 0.85, 0.027, 0.13, 0.046, 0.226, 0.012)
  box(chest, metal, 0, 0.241, -0.243, 0.456, 0.56, 0.224, 0.034)
  box(chest, accent, 0, 0.312, -0.362, 0.344, 0.081, 0.026)
  box(chest, dark, 0, -0.125, 0, 0.51, 0.18, 0.349, 0.042)
  if (!enemy) {
    box(chest, black, 0, 0.683, -0.155, 0.371, 0.073, 0.049, 0.012)
    box(chest, accent, 0, 0.683, -0.184, 0.127, 0.027, 0.018)
    box(chest, dark, 0, 0.096, -0.353, 0.31, 0.214, 0.029, 0.016)
    for (let i = 0; i < 4; i++) box(chest, edge, 0, 0.029 + i * 0.045, -0.372, 0.26, 0.016, 0.016)
    for (let i = 0; i < 3; i++)
      box(chest, white, -0.058 + i * 0.058, 0.312, -0.381, 0.031, 0.06, 0.013).rotation.z = 0.42
    for (const s of [-1, 1]) {
      box(chest, black, s * 0.193, 0.669, 0, 0.046, 0.187, 0.156, 0.015)
      box(chest, metal, s * 0.21, 0.669, 0, 0.051, 0.125, 0.108, 0.015)
      box(chest, black, s * 0.217, 0.22, -0.24, 0.067, 0.465, 0.228, 0.013)
      box(chest, edge, s * 0.165, 0.428, -0.351, 0.055, 0.086, 0.052, 0.009)
      box(chest, metal, s * 0.179, -0.115, -0.198, 0.146, 0.176, 0.114, 0.017)
      box(chest, edge, s * 0.179, -0.075, -0.249, 0.132, 0.044, 0.02)
    }
    cylinder(chest, black, 0.201, 0.556, -0.218, 0.012, 0.296, 6)
  }
  const legs: T.Group[] = [],
    arms: T.Group[] = []
  for (const s of [-1, 1]) {
    const leg = group(root, s * 0.154, 0.922, 0)
    leg.rotation.z = s * 0.125
    box(leg, dark, 0, -0.397, 0, 0.191, 0.758, 0.206, 0.049)
    box(leg, metal, 0, -0.196, 0.019, 0.24, 0.329, 0.265, 0.03)
    box(leg, suit, 0, -0.597, 0.015, 0.221, 0.331, 0.268, 0.04)
    if (!enemy) {
      box(leg, dark, 0, -0.263, 0.018, 0.247, 0.045, 0.275)
      box(leg, metal, s * 0.117, -0.181, 0.028, 0.089, 0.253, 0.185, 0.025)
      box(leg, metal, 0, -0.627, -0.101, 0.184, 0.163, 0.041, 0.015)
      box(leg, accent, 0, -0.594, -0.124, 0.104, 0.027, 0.015)
    }
    box(leg, dark, 0, -0.464, 0.142, 0.194, 0.204, 0.103, 0.029)
    box(leg, dark, 0, -0.831, 0.045, 0.247, 0.176, 0.399, 0.032)
    legs.push(bake(leg))
    const arm = group(body, s * 0.361, 0.387, 0)
    box(arm, dark, 0, -0.176, 0, 0.187, 0.485, 0.217, 0.042)
    box(arm, accent, 0, -0.038, 0, 0.253, 0.267, 0.315, 0.058)
    box(arm, suit, 0, -0.104, 0.012, 0.259, 0.069, 0.308, 0.021)
    box(arm, suit, 0, -0.408, 0.138, 0.202, 0.222, 0.391, 0.043).rotation.x = 0.42
    box(arm, dark, 0, -0.477, 0.361, 0.191, 0.177, 0.182, 0.039)
    arms.push(bake(arm))
  }
  if (enemy) {
    const blaster = arms[0]
    box(blaster, black, 0, -0.346, 0.435, 0.182, 0.176, 0.527, 0.026)
    tube(blaster, metal, 0.72, 0.067, 0.147, 0, -0.346)
    tube(blaster, hot, 0.798, 0.048, 0.016, 0, -0.346)
    bake(blaster)
    glow(body, 0xff2818, 0, 0.68, 0.287, 0.57)
  }
  bake(chest)
  return { root, legs, arms, body }
}
