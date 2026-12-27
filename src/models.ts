import * as T from 'three'
import {
  V,
  bake,
  beam,
  box,
  cylinder,
  decal,
  fabric,
  glass,
  gripPolymer,
  group,
  gunmetal,
  label,
  lit,
  mesh,
  metal,
  polymer,
  texture,
  type Paint,
} from './art'
import type { ArchetypeSpec } from './archetypes'
import { VITAL_CORE_CENTER } from './anatomy'

// Calibrated PBR weapon & operator materials
const steel = gunmetal(0x323c46, 0.95, 0.78),
  receiverMetal = gunmetal(0x3d4a56, 1.0, 0.7),
  edge = metal(0x6e7f8c, 0.28, 0.86, 1.3),
  dark = polymer(0x161c26, 0.54, 0.14),
  black = gripPolymer(0x10151c),
  glove = gripPolymer(0x252a34),
  white = polymer(0xd8d5ca, 0.58),
  amber = polymer(0xf06d1a, 0.38, 0.18),
  brass = metal(0xdda942, 0.22, 0.92, 1.45),
  chrome = metal(0xc8d4de, 0.16, 0.94, 1.55),
  shellRed = polymer(0xb82222, 0.3, 0.12),
  meatDark = polymer(0x4b070b, 0.24, 0.04),
  meatBright = polymer(0xa81116, 0.18, 0.04),
  boneCol = polymer(0xe6dcc5, 0.45, 0.02),
  ice = lit(0x6af6ff, 2.2),
  mintLit = lit(0x6df5b8, 2.3),
  hot = lit(0xff3e14, 2.3),
  crimsonLit = lit(0xff3852, 2.2),
  goldLit = lit(0xffbc34, 2.15)

const halo = texture(128, 128, (c) => {
  const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, '#fff')
  grad.addColorStop(0.2, '#ffffff80')
  grad.addColorStop(0.55, '#ffffff26')
  grad.addColorStop(1, '#fff0')
  c.fillStyle = grad
  c.fillRect(0, 0, 128, 128)
})

// Crisp multi-lobe star muzzle flash texture for incandescent propellant gas
const flashTex = texture(128, 128, (c) => {
  c.clearRect(0, 0, 128, 128)
  const core = c.createRadialGradient(64, 64, 0, 64, 64, 48)
  core.addColorStop(0, 'rgba(255,255,255,1)')
  core.addColorStop(0.22, 'rgba(255,244,200,0.92)')
  core.addColorStop(0.55, 'rgba(255,180,70,0.34)')
  core.addColorStop(1, 'rgba(255,120,20,0)')
  c.fillStyle = core
  c.fillRect(0, 0, 128, 128)
  c.save()
  c.translate(64, 64)
  for (let i = 0; i < 6; i++) {
    c.rotate(Math.PI / 3)
    const g = c.createLinearGradient(0, 0, 58, 0)
    g.addColorStop(0, 'rgba(255,252,230,0.95)')
    g.addColorStop(0.45, 'rgba(255,195,90,0.45)')
    g.addColorStop(1, 'rgba(255,130,30,0)')
    c.fillStyle = g
    c.beginPath()
    c.moveTo(0, -7)
    c.lineTo(58, 0)
    c.lineTo(0, 7)
    c.closePath()
    c.fill()
  }
  c.restore()
})

const glowMats = new Map<number, T.SpriteMaterial>()
const flashMats = new Map<number, T.SpriteMaterial>()
const visorMats = new Map<number, T.MeshBasicMaterial>()
const playerAccentMat = new T.MeshStandardMaterial({
  roughness: 0.36,
  metalness: 0.38,
  envMapIntensity: 1.15,
})

function cachedVisor(color: number) {
  let m = visorMats.get(color)
  if (!m) {
    m = lit(color, 2.0)
    visorMats.set(color, m)
  }
  return m
}

export function glow(p: T.Object3D, color: number, x: number, y: number, z: number, size: number) {
  let mat = glowMats.get(color)
  if (!mat) {
    mat = new T.SpriteMaterial({
      map: halo,
      color: new T.Color(color).multiplyScalar(1.35),
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    })
    glowMats.set(color, mat)
  }
  const m = new T.Sprite(mat)
  m.position.set(x, y, z)
  m.scale.setScalar(size)
  p.add(m)
  return m
}

export function muzzleFlashSprite(
  p: T.Object3D,
  color: number,
  x: number,
  y: number,
  z: number,
  size: number,
) {
  let mat = flashMats.get(color)
  if (!mat) {
    mat = new T.SpriteMaterial({
      map: flashTex,
      color: new T.Color(color).multiplyScalar(1.75),
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    })
    flashMats.set(color, mat)
  }
  const m = new T.Sprite(mat)
  m.position.set(x, y, z)
  m.scale.setScalar(size)
  p.add(m)
  return m
}

function tube(p: T.Object3D, color: Paint, z: number, r: number, l: number, x = 0, y = 0) {
  return cylinder(p, color, x, y, z, r, l, 16).rotateX(Math.PI / 2)
}

// Slot 1: VX-07 5.56mm Carbine — tight vital grace precision rifle.
// The optic's aperture is at the local origin, for a true sight picture when aiming.
export function rifle() {
  const p = new T.Group()
  const gun = group(p, 0, -0.18, 0)
  box(gun, steel, 0, 0, 0.035, 0.157, 0.14, 0.516, 0.018)
  box(gun, dark, 0, -0.05, 0.095, 0.142, 0.117, 0.42, 0.016)
  box(gun, receiverMetal, 0, 0.026, -0.36, 0.132, 0.098, 0.39, 0.018)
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
  tube(gun, steel, -0.62, 0.039, 0.19, 0, 0.018)
  tube(gun, edge, -0.738, 0.052, 0.17, 0, 0.018)
  for (const z of [-0.652, -0.686, -0.8]) tube(gun, black, z, 0.055, 0.016, 0, 0.018)
  tube(gun, amber, -0.665, 0.054, 0.012, 0, 0.018)
  box(gun, black, 0, 0.073, -0.119, 0.083, 0.023, 0.82)
  for (let i = 0; i < 33; i++) box(gun, steel, 0, 0.088, -0.515 + i * 0.0245, 0.097, 0.017, 0.015, 0.002)
  box(gun, black, 0, 0.11, -0.523, 0.022, 0.045, 0.02)
  box(gun, amber, 0, 0.131, -0.517, 0.012, 0.012, 0.013)
  box(gun, black, 0, -0.146, 0.16, 0.088, 0.19, 0.104, 0.012).rotation.x = -0.23
  box(gun, dark, 0, -0.01, 0.39, 0.141, 0.148, 0.29, 0.021)
  box(gun, receiverMetal, 0, 0.02, 0.393, 0.15, 0.11, 0.19, 0.024)
  box(gun, amber, 0, 0.02, 0.317, 0.151, 0.113, 0.029, 0.014)
  for (let i = 0; i < 6; i++) box(gun, black, 0, 0.077, 0.355 + i * 0.023, 0.1, 0.005, 0.008)
  // Machined hood, mounting plate, lens and windage knobs.
  box(p, dark, 0, -0.063, 0, 0.178, 0.063, 0.195, 0.009)
  box(p, receiverMetal, 0, -0.047, 0, 0.156, 0.048, 0.143, 0.011)
  for (const s of [-1, 1]) {
    box(p, steel, s * 0.071, 0.006, 0, 0.022, 0.094, 0.112, 0.006)
    box(p, steel, s * 0.054, 0.056, 0, 0.022, 0.055, 0.112, 0.005).rotation.z = s * 0.79
    box(p, edge, s * 0.071, 0.008, 0.056, 0.017, 0.059, 0.005)
    box(p, black, s * 0.071, 0.008, 0.06, 0.013, 0.051, 0.004)
    box(p, amber, s * 0.071, 0.026, 0.063, 0.013, 0.012, 0.003)
    for (const y of [-0.009, 0.018]) tube(p, edge, 0.063, 0.003, 0.004, s * 0.071, y)
    cylinder(p, dark, s * 0.085, -0.026, 0, 0.026, 0.036, 16).rotation.z = Math.PI / 2
    cylinder(p, edge, s * 0.105, -0.026, 0, 0.02, 0.009, 16).rotation.z = Math.PI / 2
    for (let i = 0; i < 4; i++) box(p, edge, s * 0.077, -0.049, -0.058 + i * 0.032, 0.013, 0.022, 0.013)
  }
  box(p, steel, 0, 0.071, 0, 0.083, 0.022, 0.115, 0.005)
  box(p, receiverMetal, 0, 0.072, 0.057, 0.072, 0.01, 0.004)
  box(p, black, 0, -0.049, 0.098, 0.118, 0.03, 0.012, 0.005)
  for (let i = 0; i < 5; i++)
    box(p, i < 4 ? ice : edge, -0.039 + i * 0.019, -0.049, 0.106, 0.011, 0.006, 0.005)
  box(p, amber, 0.069, -0.055, 0.099, 0.019, 0.023, 0.008)
  label(p, 'VX-07', '#e4e4dc', 0, -0.077, 0.099, 0.055, 0.014)
  bake(p)

  // Separate animated reciprocating bolt carrier & detachable 5.56mm magazine
  const bolt = group(p, 0.092, -0.164, -0.03)
  box(bolt, edge, 0, 0, 0, 0.024, 0.028, 0.085, 0.004)
  cylinder(bolt, chrome, 0.022, 0, -0.022, 0.009, 0.032, 8).rotation.z = Math.PI / 2
  bake(bolt)

  const mag = group(p, 0, -0.33, -0.119)
  box(mag, receiverMetal, 0, 0, 0, 0.11, 0.198, 0.154, 0.014).rotation.x = 0.16
  box(mag, black, 0, -0.095, -0.016, 0.116, 0.028, 0.16, 0.006).rotation.x = 0.16
  bake(mag)

  decal(p, glass(0x3cb4c8, 0.16, 0.04, 1.4), 0, 0.016, -0.023, 0.124, 0.088)
  const dot = mesh(p, new T.RingGeometry(0.009, 0.0105, 32), hot, 0, 0.01, -0.02)
  mesh(dot, new T.CircleGeometry(0.0023, 12), lit(0xff4218, 2.6))
  glow(dot, 0xff4211, 0, 0, 0, 0.026)
  return { p, dot, bolt, mag }
}

// Slot 2: K-50 KODIAK (.50 BMG Heavy Anti-Materiel DMR) — huge vital grace & 1-shot dismemberment!
export function heavyRifle() {
  const p = new T.Group()
  const gun = group(p, 0, -0.2, 0)
  // Chunky machined heavy receiver & upper rail
  box(gun, dark, 0, 0.01, 0.06, 0.185, 0.165, 0.62, 0.02)
  box(gun, steel, 0, 0.04, -0.34, 0.16, 0.115, 0.56, 0.018)
  box(gun, black, 0, -0.04, -0.34, 0.14, 0.065, 0.54, 0.01)
  // Heavy fluted .50 barrel + angular twin-baffle muzzle brake
  tube(gun, steel, -0.82, 0.042, 0.52, 0, 0.03)
  tube(gun, black, -0.66, 0.056, 0.12, 0, 0.03)
  box(gun, steel, 0, 0.03, -1.14, 0.135, 0.092, 0.22, 0.012)
  for (const s of [-1, 1]) {
    // Muzzle brake vent baffles
    for (let i = 0; i < 3; i++) {
      box(gun, black, s * 0.064, 0.03, -1.07 - i * 0.062, 0.018, 0.062, 0.028)
    }
    // Side receiver ribs & brass .50 BMG accent plates
    box(gun, edge, s * 0.095, 0.022, 0.05, 0.016, 0.064, 0.44, 0.006)
    box(gun, brass, s * 0.098, -0.03, -0.08, 0.014, 0.042, 0.11, 0.004)
    for (let i = 0; i < 6; i++) {
      box(gun, black, s * 0.082, 0.04, -0.58 + i * 0.062, 0.01, 0.054, 0.036, 0.002)
    }
    // Folding bipod legs tucked along lower handguard
    tube(gun, receiverMetal, -0.44, 0.018, 0.34, s * 0.086, -0.045)
  }
  box(gun, black, 0, -0.155, 0.19, 0.094, 0.2, 0.115, 0.012).rotation.x = -0.22
  // Heavy recoil-pad stock
  box(gun, dark, 0, 0.0, 0.48, 0.162, 0.172, 0.34, 0.022)
  box(gun, amber, 0, 0.04, 0.39, 0.168, 0.09, 0.038, 0.01)
  // Top rail
  box(gun, black, 0, 0.095, -0.08, 0.09, 0.024, 0.98)
  // Heavy combat optic hood centered at (0,0,0) for crystal-clear ADS!
  box(p, dark, 0, -0.072, 0, 0.196, 0.068, 0.26, 0.01)
  box(p, receiverMetal, 0, -0.052, 0, 0.172, 0.048, 0.21, 0.01)
  for (const s of [-1, 1]) {
    box(p, steel, s * 0.08, 0.01, 0, 0.026, 0.112, 0.195, 0.007)
    box(p, edge, s * 0.062, 0.068, 0, 0.024, 0.056, 0.195, 0.005).rotation.z = s * 0.75
    box(p, brass, s * 0.085, 0.012, 0.096, 0.016, 0.06, 0.008)
    cylinder(p, brass, s * 0.098, -0.012, 0.01, 0.028, 0.032, 14).rotation.z = Math.PI / 2
  }
  box(p, dark, 0, 0.084, 0, 0.102, 0.024, 0.198, 0.005)
  box(p, amber, 0, 0.098, 0.04, 0.052, 0.014, 0.032, 0.004)
  for (let i = 0; i < 4; i++) box(p, goldLit, -0.036 + i * 0.024, -0.055, 0.132, 0.014, 0.007, 0.005)
  label(p, 'K-50', '#ffd27a', 0, -0.084, 0.133, 0.058, 0.016)
  bake(p)

  // Separate animated heavy brass charging bolt & detachable .50 BMG box magazine
  const bolt = group(p, 0.115, -0.165, 0.12)
  cylinder(bolt, brass, 0.01, 0, 0, 0.014, 0.065, 10).rotation.z = Math.PI / 2
  box(bolt, chrome, -0.02, 0, 0, 0.022, 0.032, 0.11, 0.004)
  bake(bolt)

  const mag = group(p, 0, -0.375, -0.11)
  box(mag, receiverMetal, 0, 0, 0, 0.132, 0.23, 0.21, 0.014)
  box(mag, brass, 0, -0.09, 0, 0.138, 0.03, 0.215, 0.006)
  bake(mag)

  decal(p, glass(0xffb84d, 0.12, 0.04, 1.35), 0, 0.016, -0.025, 0.142, 0.104)
  const dot = mesh(p, new T.RingGeometry(0.013, 0.0155, 24), goldLit, 0, 0.012, -0.02)
  mesh(dot, new T.CircleGeometry(0.003, 12), lit(0xff5216, 2.5))
  glow(dot, 0xff9a1a, 0, 0, 0, 0.034)
  return { p, dot, bolt, mag }
}

// Slot 3: SG-12 SHREDDER (12-Gauge Combat Shotgun) — brutal close-quarters dismemberment & gore!
export function shotgun() {
  const p = new T.Group()
  const gun = group(p, 0, -0.175, 0)
  // Wide chunky shotgun receiver
  box(gun, steel, 0, 0.006, 0.04, 0.175, 0.15, 0.46, 0.02)
  box(gun, dark, 0, -0.045, 0.08, 0.155, 0.105, 0.38, 0.014)
  // Upper heavy barrel + perforated heatshield + lower tube magazine
  tube(gun, steel, -0.49, 0.046, 0.64, 0, 0.035)
  tube(gun, edge, -0.78, 0.054, 0.1, 0, 0.035)
  tube(gun, receiverMetal, -0.45, 0.038, 0.58, 0, -0.038)
  tube(gun, amber, -0.74, 0.042, 0.035, 0, -0.038)
  // Heatshield shroud
  box(gun, receiverMetal, 0, 0.052, -0.37, 0.112, 0.048, 0.42, 0.012)
  // Iconic side-saddle shell rack holding 5 bright red brass-capped 12-gauge shells!
  for (const s of [-1, 1]) {
    box(gun, black, s * 0.092, 0.01, -0.02, 0.016, 0.072, 0.24, 0.004)
    if (s === -1) {
      for (let i = 0; i < 5; i++) {
        const z = -0.1 + i * 0.042
        cylinder(gun, shellRed, -0.106, 0.014, z, 0.014, 0.062, 10)
        cylinder(gun, brass, -0.106, -0.022, z, 0.0148, 0.02, 10)
      }
    }
  }
  // Angled shotgun pistol grip & heavy tactical buttstock
  box(gun, black, 0, -0.135, 0.2, 0.092, 0.185, 0.11, 0.014).rotation.x = -0.3
  box(gun, dark, 0, -0.012, 0.41, 0.145, 0.15, 0.28, 0.022)
  box(gun, shellRed, 0, 0.016, 0.34, 0.152, 0.06, 0.028, 0.008)
  // Wide ghost-ring reflex aperture at (0,0,0)
  box(p, dark, 0, -0.058, 0, 0.172, 0.056, 0.16, 0.008)
  for (const s of [-1, 1]) {
    box(p, steel, s * 0.068, 0.008, 0, 0.022, 0.088, 0.086, 0.006)
    box(p, shellRed, s * 0.072, 0.018, 0.045, 0.012, 0.032, 0.006)
  }
  box(p, steel, 0, 0.056, 0, 0.152, 0.02, 0.086, 0.005)
  label(p, 'SG-12', '#ff6454', 0, -0.068, 0.084, 0.056, 0.015)
  bake(p)

  // Animated ribbed tactical pump-action forend!
  const pump = group(p, 0, -0.217, -0.39)
  box(pump, black, 0, 0, 0, 0.142, 0.095, 0.28, 0.016)
  for (let i = 0; i < 6; i++) {
    box(pump, dark, 0, 0, -0.11 + i * 0.044, 0.152, 0.1, 0.018, 0.005)
  }
  bake(pump)

  const dot = mesh(p, new T.RingGeometry(0.022, 0.0255, 24), hot, 0, 0.01, -0.02)
  glow(dot, 0xff3c16, 0, 0, 0, 0.042)
  return { p, dot, pump }
}

// Slot 5: M-90 RAILGUN (Electromagnetic Hypersonic Lance) — skewers armor & squads!
export function railgun() {
  const p = new T.Group()
  const gun = group(p, 0, -0.195, 0)
  // Heavy angular magnetic receiver & rear capacitor stock
  box(gun, dark, 0, 0.01, 0.1, 0.185, 0.165, 0.56, 0.02)
  box(gun, steel, 0, 0.025, -0.16, 0.16, 0.145, 0.34, 0.016)
  box(gun, black, 0, -0.155, 0.21, 0.09, 0.195, 0.11, 0.012).rotation.x = -0.22
  box(gun, dark, 0, 0.0, 0.48, 0.16, 0.175, 0.32, 0.022)
  box(gun, ice, 0, 0.03, 0.36, 0.168, 0.06, 0.045, 0.006)
  // Twin parallel electromagnetic accelerator rails with open glowing central bore
  for (const s of [-1, 1]) {
    box(gun, steel, s * 0.062, 0.045, -0.72, 0.046, 0.044, 0.94, 0.008)
    box(gun, dark, s * 0.062, -0.018, -0.72, 0.046, 0.04, 0.94, 0.008)
    box(gun, edge, s * 0.088, 0.014, -0.58, 0.012, 0.082, 0.62, 0.004)
    // Glowing cyan induction coils running down the accelerator rails
    for (let i = 0; i < 6; i++) {
      box(gun, ice, s * 0.042, 0.014, -0.34 - i * 0.135, 0.024, 0.062, 0.046, 0.004)
    }
    // Side high-voltage battery pods
    box(gun, black, s * 0.105, -0.02, 0.05, 0.04, 0.095, 0.26, 0.008)
    box(gun, ice, s * 0.126, -0.02, 0.05, 0.008, 0.036, 0.19, 0.002)
  }
  // Muzzle magnetic stabilizer collar & central ionized bore rail
  box(gun, steel, 0, 0.014, -1.18, 0.18, 0.12, 0.08, 0.012)
  box(gun, ice, 0, 0.014, -0.74, 0.022, 0.022, 0.92)
  // Cyan holographic optic hood centered at (0,0,0) for ADS
  box(p, dark, 0, -0.068, 0, 0.19, 0.064, 0.22, 0.01)
  for (const s of [-1, 1]) {
    box(p, steel, s * 0.078, 0.01, 0, 0.024, 0.106, 0.16, 0.006)
    box(p, ice, s * 0.082, 0.018, 0.078, 0.01, 0.052, 0.006)
  }
  box(p, dark, 0, 0.076, 0, 0.118, 0.022, 0.16, 0.005)
  for (let i = 0; i < 4; i++) box(p, ice, -0.036 + i * 0.024, -0.052, 0.112, 0.014, 0.007, 0.005)
  label(p, 'M-90', '#73faff', 0, -0.082, 0.113, 0.058, 0.015)
  bake(p)

  // Detachable high-voltage sabot magazine cell
  const mag = group(p, 0, -0.34, -0.12)
  box(mag, receiverMetal, 0, 0, 0, 0.125, 0.18, 0.2, 0.014)
  box(mag, ice, 0, 0, 0, 0.132, 0.03, 0.15, 0.004)
  bake(mag)

  decal(p, glass(0x3cf4ff, 0.14, 0.04, 1.45), 0, 0.014, -0.024, 0.136, 0.096)
  const dot = mesh(p, new T.RingGeometry(0.012, 0.015, 24), ice, 0, 0.012, -0.02)
  mesh(dot, new T.CircleGeometry(0.003, 12), lit(0xffffff, 2.5))
  glow(dot, 0x38f2ff, 0, 0, 0, 0.034)
  glow(p, 0x38f2ff, 0, -0.18, -1.22, 0.26)
  return { p, dot, mag }
}

// Slot 6: X-4 PHASER (Directed Thermal Disintegrator) — melts plates & cauterizes wounds!
export function phaser() {
  const p = new T.Group()
  const gun = group(p, 0, -0.175, 0)
  const thermalGlow = lit(0xff8c24, 2.2)
  const hotCore = lit(0xffe69c, 2.4)
  // Sleek sculpted titanium & obsidian emitter body
  box(gun, edge, 0, 0.015, 0.04, 0.165, 0.14, 0.48, 0.032)
  box(gun, dark, 0, -0.042, 0.02, 0.145, 0.095, 0.44, 0.02)
  box(gun, steel, 0, 0.025, -0.34, 0.145, 0.115, 0.36, 0.026)
  // Exposed glowing thermal crystal chamber + ribbed heat-sink cooling rings
  tube(gun, hotCore, -0.44, 0.032, 0.36, 0, 0.02)
  for (let i = 0; i < 5; i++) {
    tube(gun, steel, -0.28 - i * 0.085, 0.064, 0.022, 0, 0.02)
    tube(gun, thermalGlow, -0.31 - i * 0.085, 0.048, 0.014, 0, 0.02)
  }
  // Curved forward focusing emitter prongs & nozzle dish
  tube(gun, black, -0.71, 0.068, 0.085, 0, 0.02)
  tube(gun, thermalGlow, -0.76, 0.052, 0.024, 0, 0.02)
  for (const s of [-1, 1]) {
    box(gun, edge, s * 0.072, 0.02, -0.58, 0.024, 0.056, 0.44, 0.008)
    box(gun, thermalGlow, s * 0.086, 0.018, 0.02, 0.01, 0.028, 0.28, 0.003)
  }
  // Angled energy-cell grip & compact contoured stock
  box(gun, black, 0, -0.135, 0.18, 0.086, 0.185, 0.105, 0.016).rotation.x = -0.26
  box(gun, dark, 0, -0.005, 0.39, 0.138, 0.142, 0.26, 0.028)
  // Amber holographic emitter sight centered at (0,0,0)
  box(p, dark, 0, -0.058, 0, 0.168, 0.052, 0.17, 0.01)
  for (const s of [-1, 1]) {
    box(p, edge, s * 0.066, 0.01, 0, 0.02, 0.088, 0.11, 0.006)
    box(p, thermalGlow, s * 0.07, 0.015, 0.056, 0.01, 0.042, 0.006)
  }
  box(p, dark, 0, 0.062, 0, 0.108, 0.018, 0.11, 0.005)
  label(p, 'X-4', '#ffaa44', 0, -0.07, 0.088, 0.048, 0.015)
  bake(p)

  // Detachable glowing thermal plasma power cell
  const mag = group(p, 0, -0.305, -0.08)
  box(mag, thermalGlow, 0, 0, 0, 0.096, 0.13, 0.13, 0.012)
  bake(mag)

  const dot = mesh(p, new T.RingGeometry(0.016, 0.0195, 24), thermalGlow, 0, 0.012, -0.02)
  mesh(dot, new T.CircleGeometry(0.0035, 12), hotCore)
  glow(dot, 0xff7b1c, 0, 0, 0, 0.036)
  glow(p, 0xff7b1c, 0, -0.155, -0.78, 0.28)
  return { p, dot, mag }
}

// Slot 8: P-42 LANCET (4.2mm Experimental HV-AP High-Capacity Pistol) — compact reciprocating slide, extended 60rd mag & micro-RMR!
export function pistol() {
  const p = new T.Group()
  const gun = group(p, 0, -0.105, 0)
  const mintTrim = polymer(0x52d89c, 0.34, 0.28)

  // Compact polymer tactical frame, full-length dustcover & undercut trigger guard
  box(gun, dark, 0, -0.036, -0.145, 0.088, 0.054, 0.44, 0.011)
  box(gun, black, 0, -0.012, -0.125, 0.082, 0.022, 0.42, 0.006)
  // Trigger guard + skeletonized straight match trigger
  box(gun, dark, 0, -0.1, -0.105, 0.04, 0.016, 0.13, 0.004)
  box(gun, dark, 0, -0.072, -0.165, 0.04, 0.058, 0.018, 0.004)
  box(gun, chrome, 0, -0.072, -0.085, 0.016, 0.046, 0.014, 0.003).rotation.x = 0.22
  // Ergonomic angled high-capacity double-stack pistol grip + flared tactical magwell
  box(gun, black, 0, -0.162, 0.008, 0.084, 0.215, 0.122, 0.015).rotation.x = -0.24
  for (const s of [-1, 1]) {
    box(gun, dark, s * 0.043, -0.16, 0.008, 0.01, 0.165, 0.088, 0.004).rotation.x = -0.24
    box(gun, edge, s * 0.047, -0.034, -0.022, 0.01, 0.016, 0.055, 0.003) // Slide stop lever
    box(gun, mintTrim, s * 0.046, -0.036, -0.2, 0.008, 0.014, 0.072, 0.002)
  }
  box(gun, receiverMetal, 0, -0.26, 0.032, 0.096, 0.028, 0.136, 0.007).rotation.x = -0.24

  // Under-barrel experimental HV-AP ballistic laser/capacitor module
  box(gun, receiverMetal, 0, -0.082, -0.275, 0.074, 0.044, 0.155, 0.008)
  box(gun, black, 0, -0.082, -0.355, 0.056, 0.032, 0.018, 0.004)
  tube(gun, mintLit, -0.362, 0.009, 0.01, 0, -0.082)
  for (const s of [-1, 1]) {
    box(gun, mintLit, s * 0.038, -0.082, -0.275, 0.005, 0.009, 0.082)
  }

  // Fixed precision fluted tungsten match barrel + angular micro-ported compensator
  tube(gun, chrome, -0.415, 0.021, 0.18, 0, 0.014)
  tube(gun, mintTrim, -0.432, 0.024, 0.014, 0, 0.014)
  box(gun, steel, 0, 0.01, -0.485, 0.078, 0.072, 0.112, 0.01)
  box(gun, black, 0, 0.044, -0.485, 0.038, 0.012, 0.064, 0.003) // Top gas port
  for (const s of [-1, 1]) {
    box(gun, black, s * 0.039, 0.012, -0.478, 0.008, 0.034, 0.042, 0.002) // Side baffle ports
  }
  tube(gun, black, -0.542, 0.014, 0.012, 0, 0.014) // Bore muzzle crown

  // Low-profile open-frame Micro-RMR reflex optic hood centered at (0, 0, 0) for razor-clear ADS!
  box(p, dark, 0, -0.042, -0.01, 0.108, 0.026, 0.125, 0.006)
  for (const s of [-1, 1]) {
    box(p, steel, s * 0.048, 0.006, -0.01, 0.014, 0.074, 0.076, 0.004)
    box(p, mintLit, s * 0.052, 0.01, 0.028, 0.006, 0.024, 0.005)
  }
  box(p, steel, 0, 0.044, -0.01, 0.098, 0.014, 0.076, 0.004)
  label(p, 'P-42', '#7cf5be', 0, -0.042, 0.054, 0.042, 0.012)
  bake(p)

  // Separate animated reciprocating machined top slide!
  const slide = group(p, 0, -0.092, 0)
  box(slide, steel, 0, 0, -0.175, 0.092, 0.07, 0.47, 0.012)
  box(slide, edge, 0, 0.032, -0.175, 0.072, 0.012, 0.45, 0.005)
  // Chrome breech chamber visible through right-side ejection port
  box(slide, chrome, 0.038, 0.012, -0.205, 0.024, 0.04, 0.11, 0.005)
  for (const s of [-1, 1]) {
    // Rear & front tactical slide cocking serrations
    for (let i = 0; i < 5; i++) {
      box(slide, black, s * 0.046, 0.002, -0.045 + i * 0.017, 0.006, 0.046, 0.007, 0.001).rotation.x = 0.24
    }
    for (let i = 0; i < 4; i++) {
      box(slide, black, s * 0.046, 0.002, -0.37 + i * 0.018, 0.006, 0.042, 0.007, 0.001).rotation.x = 0.24
    }
  }
  // Low co-witness front fiber-optic iron sight post (sits cleanly below the central RMR dot)
  box(slide, black, 0, 0.042, -0.388, 0.013, 0.02, 0.02, 0.002)
  box(slide, mintLit, 0, 0.047, -0.378, 0.007, 0.007, 0.006)
  bake(slide)

  // Separate animated extended 60-round quad-stack HV-AP pistol magazine!
  const mag = group(p, 0, -0.348, 0.045)
  box(mag, receiverMetal, 0, 0.06, -0.014, 0.068, 0.185, 0.098, 0.009).rotation.x = -0.24
  box(mag, dark, 0, -0.038, 0.01, 0.082, 0.052, 0.118, 0.008).rotation.x = -0.24
  box(mag, mintLit, 0, -0.046, 0.07, 0.044, 0.012, 0.008).rotation.x = -0.24
  bake(mag)

  decal(p, glass(0x52e8b4, 0.12, 0.04, 1.4), 0, 0.008, -0.02, 0.084, 0.062)
  const dot = mesh(p, new T.RingGeometry(0.0075, 0.0088, 28), mintLit, 0, 0.007, -0.018)
  mesh(dot, new T.CircleGeometry(0.0021, 12), lit(0xeafff6, 2.7))
  glow(dot, 0x52f5b4, 0, 0, 0, 0.022)
  return { p, dot, slide, mag }
}

// Slot 7: SOLARIS PLASMA LIGHTSABER — machined hero hilt, Fresnel GLSL plasma sheath & animated extension!
export function lightsaber() {
  const p = new T.Group()
  const hilt = group(p)

  // Machined mirror-chrome body + beveled pommel + D-ring cap
  cylinder(hilt, chrome, 0, -0.155, 0, 0.039, 0.33, 18)
  cylinder(hilt, dark, 0, -0.325, 0, 0.044, 0.042, 18)
  cylinder(hilt, brass, 0, -0.298, 0, 0.043, 0.011, 16)
  cylinder(hilt, chrome, 0, -0.352, 0, 0.031, 0.018, 14)
  // Tactile radial T-track grip splines around lower handle
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25
    const gripFin = box(
      hilt,
      black,
      Math.cos(a) * 0.041,
      -0.2,
      Math.sin(a) * 0.041,
      0.011,
      0.165,
      0.014,
      0.003,
    )
    gripFin.rotation.y = -a
  }
  for (const y of [-0.115, -0.285]) {
    cylinder(hilt, steel, 0, y, 0, 0.0445, 0.016, 16)
  }

  // Precision activator control clamp box with brushed gunmetal + brass contact strip + power LED
  box(hilt, steel, 0, -0.068, 0.041, 0.036, 0.094, 0.028, 0.005)
  box(hilt, brass, 0, -0.092, 0.056, 0.022, 0.022, 0.008, 0.002)
  box(hilt, lit(0x52f6ff, 2.5), 0, -0.048, 0.057, 0.016, 0.026, 0.007)

  // Narrowed brass thermal choke neck & stacked gunmetal heat-sink cooling discs
  cylinder(hilt, brass, 0, -0.006, 0, 0.03, 0.044, 16)
  for (let i = 0; i < 3; i++) {
    cylinder(hilt, dark, 0, -0.018 + i * 0.014, 0, 0.045, 0.0065, 16)
  }

  // Flared emitter shroud + angled twin chrome emitter blades + glowing crystal aperture vents
  cylinder(hilt, dark, 0, 0.032, 0, 0.052, 0.062, 18, 0.058)
  cylinder(hilt, chrome, 0, 0.058, 0, 0.054, 0.016, 18, 0.058)
  for (const s of [-1, 1]) {
    box(hilt, chrome, s * 0.056, 0.064, 0, 0.018, 0.088, 0.038, 0.004).rotation.z = -s * 0.22
    box(hilt, lit(0x46f2ff, 2.4), s * 0.048, 0.034, 0.016, 0.008, 0.03, 0.01)
    box(hilt, lit(0x46f2ff, 2.4), s * 0.048, 0.034, -0.016, 0.008, 0.03, 0.01)
  }
  bake(hilt)

  // Dynamic charge indicator LED on clamp box (brightens on guard/deflection)
  const chargeLedMat = new T.MeshBasicMaterial({
    color: new T.Color(0x5ef8ff).multiplyScalar(1.8),
    toneMapped: false,
  })
  const chargeLed = mesh(p, new T.BoxGeometry(0.014, 0.014, 0.008), chargeLedMat, 0, -0.072, 0.058)
  chargeLed.castShadow = chargeLed.receiveShadow = false

  // Emitter throat plasma aperture ring
  const throatMat = new T.MeshBasicMaterial({
    color: new T.Color(0xd8ffff).multiplyScalar(2.6),
    toneMapped: false,
  })
  const throatDisc = mesh(p, new T.CylinderGeometry(0.028, 0.022, 0.012, 14), throatMat, 0, 0.058, 0)
  throatDisc.castShadow = throatDisc.receiveShadow = false
  const throatGlow = glow(p, 0x52f6ff, 0, 0.066, 0, 0.34)

  // Animated plasma blade assembly (pivots cleanly at emitter throat y = 0.052 for physical extension/retraction!)
  const bladeLen = 1.28
  const bladeGroup = new T.Group()
  bladeGroup.name = 'saberBlade'
  bladeGroup.position.set(0, 0.052, 0)
  p.add(bladeGroup)

  // Blinding pure-white HDR rounded-tip inner plasma core (CapsuleGeometry eliminates flat cylinder top!)
  const coreMat = new T.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlare: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying float vY;
      void main() {
        vY = position.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlare;
      varying float vY;
      void main() {
        float pulse = 0.94 + 0.06 * sin(vY * 42.0 - uTime * 68.0);
        float boost = (2.65 + uFlare * 1.45) * pulse;
        vec3 col = vec3(0.94, 0.99, 1.0) * boost;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    toneMapped: false,
  })
  const coreGeo = new T.CapsuleGeometry(0.016, bladeLen - 0.032, 6, 14)
  const core = new T.Mesh(coreGeo, coreMat)
  core.position.set(0, bladeLen * 0.5, 0)
  core.castShadow = core.receiveShadow = false
  bladeGroup.add(core)

  // View-dependent Fresnel HDR electric-cyan plasma containment sheath (zero hard polygon edges!)
  const auraMat = new T.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlare: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vY;
      void main() {
        vY = position.y;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlare;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vY;
      void main() {
        float ndotv = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        // Smooth radial Gaussian-like falloff: blazing near white core, zero hard outer edge!
        float fresnel = pow(ndotv, 1.85);
        float waveA = sin(vY * 28.0 - uTime * 48.0);
        float waveB = sin(vY * 67.0 - uTime * 86.0 + 1.4);
        float turb = 0.86 + (0.14 + uFlare * 0.22) * (0.55 * waveA + 0.45 * waveB);
        vec3 outerCol = vec3(0.03, 0.48, 1.0);
        vec3 midCol = vec3(0.12, 0.88, 1.0);
        vec3 innerCol = vec3(0.84, 0.99, 1.0);
        vec3 col = mix(outerCol, midCol, smoothstep(0.12, 0.62, fresnel));
        col = mix(col, innerCol, smoothstep(0.68, 0.98, fresnel));
        float intensity = (1.55 + uFlare * 1.45) * turb;
        float alpha = clamp(fresnel * (0.82 + uFlare * 0.28) * turb, 0.0, 1.0);
        gl_FragColor = vec4(col * intensity, alpha);
      }
    `,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  const auraGeo = new T.CapsuleGeometry(0.056, bladeLen + 0.02, 8, 16)
  const aura = new T.Mesh(auraGeo, auraMat)
  aura.position.set(0, bladeLen * 0.5, 0)
  aura.castShadow = aura.receiveShadow = false
  bladeGroup.add(aura)

  // Luminous HDR bloom halos distributed along the extending blade
  for (const y of [0.16, 0.52, 0.88, 1.2]) {
    glow(bladeGroup, 0x26dcff, 0, y, 0, 0.42)
  }

  const bladeLight = new T.PointLight(0x38e4ff, 1.45, 3.0)
  bladeLight.position.set(0, 0.62, 0.1)
  p.add(bladeLight)
  return { p, aura, bladeGroup, coreMat, auraMat, bladeLight, throatGlow, chargeLedMat }
}

export function gauntlet(parent: T.Group, open: boolean, trimColor: number = 0xf06d1a) {
  const p = group(parent)
  const trimMat = polymer(trimColor, 0.36, 0.22)
  const arm = group(p, 0, -0.018, 0.21)
  tube(arm, dark, 0.124, 0.091, 0.34)
  tube(arm, steel, 0.026, 0.099, 0.219)
  tube(arm, black, -0.051, 0.103, 0.045)
  tube(arm, trimMat, -0.087, 0.088, 0.019)
  tube(arm, glove, -0.123, 0.074, 0.093)
  for (const s of [-1, 1]) box(arm, receiverMetal, s * 0.065, 0.04, 0.034, 0.052, 0.101, 0.196, 0.016)
  box(arm, receiverMetal, 0, 0.077, 0.003, 0.116, 0.053, 0.146, 0.014)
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
  const hand = gauntlet(p, true, 0x28d8ff)
  hand.rotation.z = 0.3
  const orb = group(p, 0.027, 0.238, -0.071)
  mesh(orb, new T.IcosahedronGeometry(0.073, 1), lit(0xd3ffff, 2.4))
  mesh(
    orb,
    new T.IcosahedronGeometry(0.098, 1),
    new T.MeshBasicMaterial({
      color: new T.Color(0x00eaff).multiplyScalar(2.0),
      wireframe: true,
      toneMapped: false,
    }),
  )
  for (let i = 0; i < 3; i++) {
    const loop = group(orb)
    loop.rotation.set(i * 1.22, 0, i * 2)
    mesh(loop, new T.TorusGeometry(0.135, 0.0024, 5, 48, 4.8), ice)
    for (let j = 0; j < 9; j++) {
      const a = j * 1.67
      box(
        loop,
        j % 2 ? ice : lit(0x478dff, 2.0),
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
  const light = new T.PointLight(0x00ffff, 0.55, 0.85)
  orb.add(light)
  return { p, orb }
}

export function breacherFist() {
  const p = new T.Group()
  // Heavy armored hydraulic ram gauntlet
  const arm = group(p, 0, -0.02, 0.24)
  tube(arm, dark, 0.14, 0.115, 0.38)
  box(arm, steel, 0, 0.06, 0.02, 0.22, 0.14, 0.32, 0.022)
  box(arm, amber, 0, 0.125, -0.02, 0.15, 0.036, 0.22, 0.008)
  for (const s of [-1, 1]) {
    cylinder(arm, brass, s * 0.11, 0.02, -0.03, 0.022, 0.26, 10).rotation.x = Math.PI / 2
    box(arm, receiverMetal, s * 0.11, -0.02, 0.08, 0.06, 0.13, 0.22, 0.014)
  }
  // Oversized kinetic impact knuckle block
  box(p, dark, 0, 0.02, -0.05, 0.24, 0.19, 0.22, 0.032)
  box(p, steel, 0, 0.03, -0.14, 0.26, 0.16, 0.09, 0.02)
  for (let i = 0; i < 4; i++) {
    box(p, goldLit, -0.09 + i * 0.06, 0.04, -0.19, 0.036, 0.085, 0.025, 0.006)
  }
  bake(p)
  glow(p, 0xffaa24, 0, 0.04, -0.2, 0.42)
  return p
}

export function sword(crimson = false) {
  const p = new T.Group()
  const edgeGlow = crimson ? crimsonLit : ice
  const guardAccent = crimson ? polymer(0xe02c40, 0.34, 0.3) : amber
  cylinder(p, black, 0, -0.168, 0, 0.047, 0.34)
  for (let i = 0; i < 8; i++) cylinder(p, edge, 0, -0.038 - i * 0.038, 0, 0.049, 0.016)
  box(p, steel, 0, 0, 0, crimson ? 0.28 : 0.37, 0.064, 0.093, 0.014)
  for (const s of [-1, 1]) {
    box(p, guardAccent, s * (crimson ? 0.095 : 0.12), 0, 0, 0.046, 0.067, 0.098, 0.006)
    box(p, receiverMetal, s * (crimson ? 0.15 : 0.193), 0.038, 0, 0.049, 0.129, 0.087, 0.009).rotation.z =
      -s * 0.51
  }
  const len = crimson ? 1.18 : 1.06
  const bladeCol = crimson ? metal(0x1b212a, 0.22, 0.88, 1.4) : chrome
  box(p, bladeCol, 0, len * 0.5, 0, crimson ? 0.115 : 0.145, len, 0.04, 0.01)
  box(p, steel, 0.012, len * 0.52, 0.018, 0.088, len - 0.01, 0.022)
  box(p, edgeGlow, crimson ? -0.052 : -0.062, len * 0.51, 0, 0.014, len - 0.02, 0.045)
  box(p, edgeGlow, -0.004, len * 0.55, 0.03, 0.009, len - 0.09, 0.005)
  for (let i = 0; i < 4; i++)
    box(p, guardAccent, 0.027, 0.119 + i * 0.039, 0.033, 0.03, 0.012, 0.006).rotation.z = 0.32
  cylinder(p, bladeCol, 0, len + 0.105, 0, 0.072, 0.22, 4, 0.001).scale.z = 0.35
  beam(p, edgeGlow, new V(crimson ? -0.05 : -0.061, len - 0.01, 0.01), new V(0, len + 0.21, 0.001), 0.007)
  bake(p)
  glow(p, crimson ? 0xff2848 : 0x00d3ff, -0.04, 0.18, 0.034, 0.3)
  return p
}

function makeStump(
  parent: T.Object3D,
  x: number,
  y: number,
  z: number,
  r: number,
  dir: 'up' | 'down' | 'side',
  sideSign = 1,
) {
  const g = group(parent, x, y, z)
  if (dir === 'up') {
    cylinder(g, meatBright, 0, 0.02, 0, r, 0.055, 10)
    cylinder(g, meatDark, 0, 0.05, 0, r * 0.88, 0.025, 10)
    cylinder(g, boneCol, 0, 0.065, 0, r * 0.34, 0.07, 8)
  } else if (dir === 'down') {
    cylinder(g, meatBright, 0, -0.03, 0, r, 0.06, 10)
    cylinder(g, meatDark, 0, -0.06, 0, r * 0.88, 0.03, 10)
    cylinder(g, boneCol, 0, -0.08, 0, r * 0.34, 0.08, 8)
  } else {
    cylinder(g, meatBright, 0, 0, 0, r, 0.06, 10).rotation.z = Math.PI / 2
    cylinder(g, meatDark, sideSign * 0.035, 0, 0, r * 0.88, 0.028, 10).rotation.z = Math.PI / 2
    cylinder(g, boneCol, sideSign * 0.055, 0, 0, r * 0.32, 0.075, 8).rotation.z = Math.PI / 2
  }
  bake(g)
  g.visible = false
  return g
}

export type HumanoidRig = {
  root: T.Group
  body: T.Group
  head: T.Group
  legs: [T.Group, T.Group]
  arms: [T.Group, T.Group]
  stumps: {
    head: T.Group
    armR: T.Group
    armL: T.Group
    legR: T.Group
    legL: T.Group
  }
  openChest: T.Group
  leftBlaster: T.Group
  vitalOverlay: {
    head: T.Mesh
    heart: T.Mesh
    graceRing: T.Mesh
  }
}

export function disposeHumanoid(rig: HumanoidRig) {
  rig.root.traverse((o) => {
    if (o instanceof T.Mesh) o.geometry.dispose()
  })
  ;(rig.vitalOverlay.head.material as T.Material).dispose()
  ;(rig.vitalOverlay.heart.material as T.Material).dispose()
  ;(rig.vitalOverlay.graceRing.material as T.Material).dispose()
}

export function humanoid(enemy: boolean, tint = 0xf27719, archetype?: ArchetypeSpec): HumanoidRig {
  const root = new T.Group()
  const suitHex = enemy ? 0xddd9cd : (archetype?.suitColor ?? 0x48545c)
  const suit = enemy ? fabric(suitHex, 0.82) : polymer(suitHex, 0.44, 0.32)
  const undersuit = fabric(0x181e27, 0.82)
  const opMetal = metal(0x3a4652, 0.38, 0.72)
  let accent: Paint
  if (enemy) {
    accent = polymer(0xcb3922, 0.48, 0.15)
  } else {
    playerAccentMat.color.setHex(tint)
    accent = playerAccentMat
  }
  const visorMat = enemy ? hot : cachedVisor(archetype?.visorColor ?? 0x73faff)
  const silhouette = enemy ? 'tactical' : (archetype?.silhouette ?? 'tactical')

  const body = group(root, 0, 1.09, 0)
  const chest = group(body)
  box(chest, undersuit, 0, 0.108, 0, 0.44, 0.51, 0.304, 0.07)
  for (let i = 0; i < 3; i++) box(chest, opMetal, 0, -0.058 + i * 0.082, 0.027, 0.456, 0.052, 0.32, 0.015)
  box(
    chest,
    suit,
    0,
    0.299,
    0,
    silhouette === 'heavy' ? 0.65 : 0.584,
    0.323,
    silhouette === 'heavy' ? 0.44 : 0.394,
    0.061,
  )
  box(chest, opMetal, 0, 0.312, 0.155, 0.368, 0.227, 0.14, 0.028)
  box(chest, dark, 0, 0.33, 0.231, 0.216, 0.057, 0.014)
  // Vital heart-core chest indicator
  box(chest, visorMat, 0, 0.31, 0.242, 0.174, 0.036, 0.012)
  if (enemy) {
    box(chest, accent, 0, 0.25, 0.235, 0.085, 0.085, 0.014, 0.008)
  }
  box(chest, black, 0, 0.48, 0, 0.21, 0.12, 0.21, 0.03)
  box(chest, opMetal, 0, 0.241, -0.243, 0.456, 0.56, 0.224, 0.034)
  box(chest, accent, 0, 0.312, -0.362, 0.344, 0.081, 0.026)
  box(chest, dark, 0, -0.125, 0, 0.51, 0.18, 0.349, 0.042)

  // Archetype-specific third-person torso armor details
  if (!enemy) {
    box(chest, dark, 0, 0.096, -0.353, 0.31, 0.214, 0.029, 0.016)
    for (let i = 0; i < 4; i++) box(chest, edge, 0, 0.029 + i * 0.045, -0.372, 0.26, 0.016, 0.016)
    for (let i = 0; i < 3; i++)
      box(chest, white, -0.058 + i * 0.058, 0.312, -0.381, 0.031, 0.06, 0.013).rotation.z = 0.42
    for (const s of [-1, 1]) {
      box(chest, black, s * 0.217, 0.22, -0.24, 0.067, 0.465, 0.228, 0.013)
      box(chest, edge, s * 0.165, 0.428, -0.351, 0.055, 0.086, 0.052, 0.009)
      box(chest, opMetal, s * 0.179, -0.115, -0.198, 0.146, 0.176, 0.114, 0.017)
      box(chest, edge, s * 0.179, -0.075, -0.249, 0.132, 0.044, 0.02)
    }
    if (silhouette === 'heavy') {
      box(chest, suit, 0, 0.48, -0.08, 0.48, 0.15, 0.34, 0.03)
      box(chest, accent, 0, 0.49, -0.26, 0.4, 0.1, 0.06, 0.014)
      for (const s of [-1, 1]) box(chest, opMetal, s * 0.26, 0.44, -0.28, 0.14, 0.34, 0.24, 0.022)
    } else if (silhouette === 'conduit') {
      for (const s of [-1, 1]) {
        cylinder(chest, dark, s * 0.13, 0.3, -0.38, 0.055, 0.44, 10)
        cylinder(chest, visorMat, s * 0.13, 0.3, -0.38, 0.062, 0.14, 10)
        cylinder(chest, visorMat, s * 0.13, 0.47, -0.38, 0.042, 0.08, 10)
      }
    } else if (silhouette === 'stealth') {
      for (const s of [-1, 1]) {
        box(chest, dark, s * 0.17, 0.36, -0.36, 0.11, 0.28, 0.12, 0.02).rotation.z = s * -0.24
        box(chest, visorMat, s * 0.17, 0.22, -0.39, 0.05, 0.05, 0.05)
      }
      box(chest, visorMat, 0, 0.24, -0.37, 0.04, 0.38, 0.025)
    } else {
      cylinder(chest, black, 0.201, 0.556, -0.218, 0.012, 0.296, 6)
    }
  }
  bake(chest)

  const head = group(body, 0, 0.5, 0)
  box(head, suit, 0, 0.187, 0.027, 0.379, 0.367, 0.365, 0.072)
  box(head, dark, 0, 0.16, 0.128, 0.384, 0.225, 0.238, 0.047)
  box(head, visorMat, 0, 0.188, 0.25, 0.298, 0.052, 0.022, 0.009)
  box(head, opMetal, 0, 0.057, 0.162, 0.196, 0.104, 0.158, 0.016)
  box(head, accent, 0, 0.35, 0.027, 0.13, 0.046, 0.226, 0.012)
  if (!enemy) {
    box(head, black, 0, 0.183, -0.155, 0.371, 0.073, 0.049, 0.012)
    box(head, accent, 0, 0.183, -0.184, 0.127, 0.027, 0.018)
    for (const s of [-1, 1]) {
      box(head, black, s * 0.193, 0.169, 0, 0.046, 0.187, 0.156, 0.015)
      box(head, opMetal, s * 0.21, 0.169, 0, 0.051, 0.125, 0.108, 0.015)
    }
    if (silhouette === 'stealth') {
      for (const s of [-1, 1]) {
        box(head, accent, s * 0.19, 0.32, -0.08, 0.032, 0.16, 0.18, 0.008).rotation.x = -0.45
      }
    } else if (silhouette === 'heavy') {
      box(head, opMetal, 0, 0.28, 0.18, 0.39, 0.09, 0.14, 0.02)
    } else if (silhouette === 'conduit') {
      box(head, visorMat, 0, 0.37, 0.03, 0.055, 0.055, 0.29, 0.01)
    }
  }
  bake(head)
  if (enemy) glow(head, 0xff2818, 0, 0.18, 0.287, 0.55)

  const openChest = group(body, 0, 0, 0)
  box(openChest, meatDark, 0, 0.3, 0.145, 0.22, 0.19, 0.055, 0.014)
  box(openChest, meatBright, 0, 0.3, 0.162, 0.16, 0.135, 0.032, 0.01)
  bake(openChest)
  openChest.visible = false

  const stumps = {
    head: makeStump(body, 0, 0.5, 0, 0.11, 'up'),
    armR: makeStump(body, -0.3, 0.36, 0, 0.095, 'side', -1),
    armL: makeStump(body, 0.3, 0.36, 0, 0.095, 'side', 1),
    legR: makeStump(root, -0.154, 0.9, 0, 0.105, 'down'),
    legL: makeStump(root, 0.154, 0.9, 0, 0.105, 'down'),
  }

  const vitalMatHead = new T.MeshBasicMaterial({
    color: 0xff3b24,
    wireframe: true,
    transparent: true,
    opacity: 0.65,
    depthTest: false,
    toneMapped: false,
  })
  const vitalMatHeart = new T.MeshBasicMaterial({
    color: 0xffa624,
    transparent: true,
    opacity: 0.42,
    depthTest: false,
    toneMapped: false,
  })
  const vitalMatGrace = new T.MeshBasicMaterial({
    color: 0xffe26a,
    transparent: true,
    opacity: 0.55,
    side: T.DoubleSide,
    depthTest: false,
    toneMapped: false,
  })
  const vitalHead = new T.Mesh(new T.BoxGeometry(0.41, 0.41, 0.41), vitalMatHead)
  vitalHead.position.set(0, 0.19, 0.03)
  vitalHead.visible = false
  vitalHead.renderOrder = 20
  head.add(vitalHead)

  const vitalHeart = new T.Mesh(new T.OctahedronGeometry(0.115, 0), vitalMatHeart)
  vitalHeart.position.copy(VITAL_CORE_CENTER)
  vitalHeart.position.z += 0.12
  vitalHeart.visible = false
  vitalHeart.renderOrder = 20
  body.add(vitalHeart)

  const vitalGraceRing = new T.Mesh(new T.RingGeometry(0.86, 1.0, 28), vitalMatGrace)
  vitalGraceRing.position.set(VITAL_CORE_CENTER.x, VITAL_CORE_CENTER.y, 0.265)
  vitalGraceRing.visible = false
  vitalGraceRing.renderOrder = 21
  body.add(vitalGraceRing)

  const legs: T.Group[] = []
  const arms: T.Group[] = []
  for (const s of [-1, 1]) {
    const leg = group(root, s * 0.154, 0.922, 0)
    leg.rotation.z = s * 0.125
    box(leg, undersuit, 0, -0.397, 0, 0.191, 0.758, 0.206, 0.049)
    box(leg, opMetal, 0, -0.196, 0.019, silhouette === 'heavy' ? 0.28 : 0.24, 0.329, 0.265, 0.03)
    box(leg, suit, 0, -0.597, 0.015, silhouette === 'heavy' ? 0.26 : 0.221, 0.331, 0.268, 0.04)
    if (!enemy) {
      box(leg, dark, 0, -0.263, 0.018, 0.247, 0.045, 0.275)
      box(leg, opMetal, s * 0.117, -0.181, 0.028, 0.089, 0.253, 0.185, 0.025)
      box(leg, opMetal, 0, -0.627, -0.101, 0.184, 0.163, 0.041, 0.015)
      box(leg, accent, 0, -0.594, -0.124, 0.104, 0.027, 0.015)
    }
    box(leg, dark, 0, -0.464, 0.142, 0.194, 0.204, 0.103, 0.029)
    box(leg, dark, 0, -0.831, 0.045, 0.247, 0.176, 0.399, 0.032)
    legs.push(bake(leg))

    const arm = group(body, s * (silhouette === 'heavy' ? 0.41 : 0.361), 0.387, 0)
    box(arm, undersuit, 0, -0.176, 0, 0.187, 0.485, 0.217, 0.042)
    box(
      arm,
      accent,
      0,
      -0.038,
      0,
      silhouette === 'heavy' ? 0.34 : 0.253,
      silhouette === 'heavy' ? 0.33 : 0.267,
      silhouette === 'heavy' ? 0.38 : 0.315,
      0.058,
    )
    box(arm, suit, 0, -0.104, 0.012, 0.259, 0.069, 0.308, 0.021)
    box(arm, suit, 0, -0.408, 0.138, 0.202, 0.222, 0.391, 0.043).rotation.x = 0.42
    box(arm, dark, 0, -0.477, 0.361, 0.191, 0.177, 0.182, 0.039)
    arms.push(bake(arm))
  }

  const leftBlaster = group(arms[1])
  if (enemy) {
    const blaster = arms[0]
    box(blaster, black, 0, -0.346, 0.435, 0.182, 0.176, 0.527, 0.026)
    tube(blaster, opMetal, 0.72, 0.067, 0.147, 0, -0.346)
    tube(blaster, hot, 0.798, 0.048, 0.016, 0, -0.346)
    bake(blaster)

    box(leftBlaster, black, 0, -0.36, 0.44, 0.14, 0.13, 0.36, 0.02)
    tube(leftBlaster, hot, 0.63, 0.038, 0.02, 0, -0.36)
    bake(leftBlaster)
  }
  leftBlaster.visible = false

  return {
    root,
    body,
    head,
    legs: [legs[0], legs[1]],
    arms: [arms[0], arms[1]],
    stumps,
    openChest,
    leftBlaster,
    vitalOverlay: {
      head: vitalHead,
      heart: vitalHeart,
      graceRing: vitalGraceRing,
    },
  }
}

// Slot 6: LD-9 VALKYRIE Tactical Laser Target Designator (SOFLAM binocular rangefinder & CAS strike uplink)
export function airstrikeDesignator() {
  const p = new T.Group()
  const olive = polymer(0x464e3e, 0.54, 0.14)
  const gunBody = group(p, 0, -0.04, 0)

  // Ruggedized twin-housing tactical SOFLAM body with shock-absorbing ribbed rubber side bumpers
  box(gunBody, olive, 0, 0, 0, 0.245, 0.125, 0.28, 0.018)
  box(gunBody, dark, 0, 0.018, -0.02, 0.215, 0.095, 0.295, 0.014)
  for (const s of [-1, 1]) {
    box(gunBody, black, s * 0.128, 0, 0.01, 0.036, 0.132, 0.24, 0.01)
    for (let i = 0; i < 4; i++) {
      box(gunBody, dark, s * 0.148, -0.04 + i * 0.026, 0.01, 0.008, 0.014, 0.19, 0.002)
    }
    // Dual tactical side grips
    box(gunBody, black, s * 0.118, -0.105, 0.06, 0.052, 0.125, 0.078, 0.012).rotation.z = s * -0.12
  }

  // Front armored twin optical objective shrouds (main emerald target acquisition optic + crimson laser emitter!)
  tube(gunBody, steel, -0.17, 0.048, 0.085, -0.056, 0.004)
  tube(gunBody, black, -0.195, 0.04, 0.022, -0.056, 0.004)
  cylinder(gunBody, glass(0x2cf2a2, 0.28, 0.05, 2.2), -0.056, 0.004, -0.184, 0.036, 0.008, 16).rotation.x =
    Math.PI / 2

  tube(gunBody, steel, -0.17, 0.036, 0.085, 0.064, 0.008)
  tube(gunBody, black, -0.195, 0.028, 0.022, 0.064, 0.008)
  cylinder(gunBody, lit(0xff2c1a, 2.5), 0.064, 0.008, -0.184, 0.016, 0.008, 14).rotation.x = Math.PI / 2

  // Top carry bridge, GPS dome, guarded red strike-designation switch & folding VHF comms whip antenna
  box(gunBody, steel, 0, 0.078, 0.01, 0.18, 0.022, 0.18, 0.005)
  cylinder(gunBody, dark, -0.05, 0.098, -0.02, 0.032, 0.024, 14)
  // Guarded crimson FIRE switch on upper right deck
  box(gunBody, amber, 0.052, 0.096, 0.038, 0.038, 0.022, 0.046, 0.004)
  box(gunBody, lit(0xff3422, 2.4), 0.052, 0.104, 0.038, 0.024, 0.014, 0.028, 0.003)
  // Folding VHF telemetry antenna mast
  cylinder(gunBody, chrome, 0.11, 0.11, -0.08, 0.012, 0.045, 10)
  cylinder(gunBody, black, 0.11, 0.24, -0.08, 0.0045, 0.24, 8)
  cylinder(gunBody, amber, 0.11, 0.36, -0.08, 0.007, 0.016, 8)

  // Rear rubber binocular eye-cup shrouds
  for (const s of [-1, 1]) {
    tube(gunBody, black, 0.165, 0.032, 0.05, s * 0.046, 0.018)
  }

  // Angled rear tactical OLED screen housing
  const screenHood = group(gunBody, 0, -0.026, 0.148)
  screenHood.rotation.x = -0.34
  box(screenHood, black, 0, 0, 0, 0.155, 0.082, 0.022, 0.005)
  const screenTex = texture(256, 128, (c) => {
    c.fillStyle = '#07131a'
    c.fillRect(0, 0, 256, 128)
    c.strokeStyle = '#ff5436'
    c.lineWidth = 4
    c.strokeRect(6, 6, 244, 116)
    c.fillStyle = '#ff5436'
    c.fillRect(6, 6, 244, 24)
    c.fillStyle = '#091118'
    c.font = '900 16px "Barlow Condensed", sans-serif'
    c.fillText('LD-9 VALKYRIE // CAS UPLINK', 14, 23)
    c.strokeStyle = '#ff8a48'
    c.lineWidth = 2
    c.beginPath()
    c.arc(128, 74, 24, 0, Math.PI * 2)
    c.stroke()
    c.beginPath()
    c.moveTo(92, 74)
    c.lineTo(164, 74)
    c.moveTo(128, 42)
    c.lineTo(128, 106)
    c.stroke()
    c.fillStyle = '#7ef8c2'
    c.font = '800 15px "Barlow Condensed", sans-serif'
    c.fillText('VALKYRIE-1 READY', 14, 112)
    c.fillStyle = '#ffd25a'
    c.fillText('LASER ARM', 176, 112)
  })
  const screenMat = new T.MeshBasicMaterial({ map: screenTex, toneMapped: false })
  decal(screenHood, screenMat, 0, 0, 0.013, 0.138, 0.068)
  label(gunBody, 'LD-9', '#ff7b5c', -0.072, 0.066, 0.144, 0.048, 0.016)
  bake(gunBody)

  const statusLedMat = new T.MeshBasicMaterial({
    color: new T.Color(0x4effa6).multiplyScalar(2.2),
    toneMapped: false,
  })
  const statusLed = mesh(p, new T.BoxGeometry(0.022, 0.011, 0.01), statusLedMat, 0.088, 0.022, 0.144)
  statusLed.castShadow = statusLed.receiveShadow = false

  const laserEmitGlow = glow(p, 0xff2818, 0.064, -0.032, -0.205, 0.12)

  return { p, screenMat, statusLedMat, laserEmitGlow }
}

/** Procedural low-observable twin-tail stealth strike fighter (Valkyrie CAS jet) */
export function valkyrieJet() {
  const root = new T.Group()
  const stealthHull = polymer(0x27303a, 0.44, 0.34)
  const stealthDark = polymer(0x161c24, 0.5, 0.24)
  const canopyMat = glass(0x3a647c, 0.85, 0.04, 2.2)

  // Nose & sleek stealth fuselage (pointing along -Z forward)
  const nose = cylinder(root, stealthDark, 0, 0, -5.8, 0.08, 3.4, 8, 0.68)
  nose.rotation.x = Math.PI / 2
  box(root, stealthHull, 0, 0.02, -0.6, 2.0, 0.95, 7.6, 0.14)
  // Bubble canopy
  box(root, canopyMat, 0, 0.64, -2.5, 0.98, 0.56, 2.5, 0.22)
  // Swept delta wings (left & right)
  for (const s of [-1, 1]) {
    const inner = box(root, stealthHull, s * 2.5, -0.04, -0.1, 3.6, 0.22, 3.9, 0.04)
    inner.rotation.y = s * -0.42
    const outer = box(root, stealthDark, s * 5.2, -0.08, 1.25, 3.2, 0.14, 2.1, 0.03)
    outer.rotation.y = s * -0.54
    // Canted twin stealth tail fins
    const fin = box(root, stealthHull, s * 1.18, 1.02, 2.7, 0.16, 1.9, 1.85, 0.03)
    fin.rotation.z = s * -0.34
    fin.rotation.y = s * -0.1
    // Horizontal rear tailerons
    const stab = box(root, stealthDark, s * 2.15, -0.06, 3.05, 1.9, 0.12, 1.25, 0.02)
    stab.rotation.y = s * -0.36
    // Twin vectoring exhaust nozzles
    const noz = cylinder(root, steel, s * 0.56, -0.02, 3.4, 0.42, 0.85, 12, 0.34)
    noz.rotation.x = Math.PI / 2
    // Wingtip nav strobe
    glow(root, s < 0 ? 0xff2820 : 0x38ff80, s * 6.5, -0.08, 1.9, 1.6)
  }
  bake(root)

  // Glowing HDR dual afterburner thruster plumes + additive halos (animated dynamically during flyover!)
  const afterburnerGroup = new T.Group()
  const plumeMat = new T.MeshBasicMaterial({
    color: new T.Color(0x6ad8ff).multiplyScalar(3.2),
    transparent: true,
    opacity: 0.9,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  const outerPlumeMat = new T.MeshBasicMaterial({
    color: new T.Color(0xff8424).multiplyScalar(2.4),
    transparent: true,
    opacity: 0.72,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  for (const s of [-1, 1]) {
    const coreCone = new T.Mesh(new T.ConeGeometry(0.32, 3.8, 10, 1, true), plumeMat)
    coreCone.rotation.x = Math.PI / 2
    coreCone.position.set(s * 0.56, -0.02, 5.7)
    const outerCone = new T.Mesh(new T.ConeGeometry(0.48, 5.4, 10, 1, true), outerPlumeMat)
    outerCone.rotation.x = Math.PI / 2
    outerCone.position.set(s * 0.56, -0.02, 6.5)
    afterburnerGroup.add(coreCone, outerCone)
    glow(afterburnerGroup, 0xff8c28, s * 0.56, -0.02, 4.1, 3.2)
    glow(afterburnerGroup, 0x7ce8ff, s * 0.56, -0.02, 3.9, 1.9)
  }
  root.add(afterburnerGroup)

  return { root, afterburnerGroup }
}

/** Heavy finned GBU-31 / Bunker-Buster guided bomb model */
export function jdamBomb() {
  const root = new T.Group()
  const oliveBomb = polymer(0x3a4332, 0.5, 0.25)
  const yellowBand = polymer(0xf2ba24, 0.42, 0.12)
  // Oriented with nose down (-Y) for ballistic drop alignment!
  cylinder(root, oliveBomb, 0, 0, 0, 0.22, 1.45, 10)
  cylinder(root, dark, 0, -0.95, 0, 0.22, 0.48, 10, 0.04)
  cylinder(root, yellowBand, 0, -0.52, 0, 0.228, 0.14, 10)
  // Cruciform JDAM guidance tail fins
  box(root, dark, 0, 0.58, 0, 0.88, 0.42, 0.05)
  box(root, dark, 0, 0.58, 0, 0.05, 0.42, 0.88)
  bake(root)
  glow(root, 0xff9228, 0, 0.88, 0, 1.45)
  glow(root, 0xfff0a8, 0, 0.82, 0, 0.72)
  return root
}
