import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {
  V,
  bake,
  beam,
  boneMat,
  box,
  capsule,
  cylinder,
  decal,
  fabric,
  fleshMat,
  glass,
  gripPolymer,
  group,
  gunmetal,
  label,
  lathe,
  lit,
  mesh,
  metal,
  polymer,
  random,
  sphere,
  texture,
  type Paint,
} from './art'
import {
  applyNaniteDissolveShader,
  createDropPodPlasmaMaterial,
  createDropPodThrusterMaterial,
  createHardLightShieldMaterial,
  createHolographicOpticMaterial,
  type NaniteDissolveUniforms,
} from './shaders'
import type { ArchetypeSpec } from './archetypes'
import { VITAL_CORE_CENTER } from './anatomy'

// Calibrated PBR weapon & operator materials
const steel = gunmetal(0x323c46, 0.92, 0.8),
  receiverMetal = gunmetal(0x3e4b58, 0.96, 0.74),
  edge = metal(0x768896, 0.24, 0.88, 1.4),
  dark = gunmetal(0x1b222c, 0.94, 0.52),
  black = gripPolymer(0x11161d),
  glove = gripPolymer(0x252a34),
  white = polymer(0xd8d5ca, 0.56),
  amber = polymer(0xf06d1a, 0.34, 0.24),
  brass = metal(0xe2ae46, 0.2, 0.94, 1.55),
  chrome = metal(0xcfdbe6, 0.14, 0.96, 1.65),
  shellRed = polymer(0xbc2222, 0.26, 0.14),
  meatDark = fleshMat(0x4b070b, 0.18),
  meatBright = fleshMat(0x9a0e14, 0.12),
  boneCol = boneMat(0xe6dcc5),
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

// Crisp multi-lobe supersonic muzzle flash texture with incandescent Mach shock diamond & gas spikes
const flashTex = texture(256, 256, (c) => {
  c.clearRect(0, 0, 256, 256)
  const core = c.createRadialGradient(128, 128, 0, 128, 128, 108)
  core.addColorStop(0, 'rgba(255,255,255,1)')
  core.addColorStop(0.16, 'rgba(255,250,224,0.96)')
  core.addColorStop(0.42, 'rgba(255,192,82,0.5)')
  core.addColorStop(0.75, 'rgba(255,124,28,0.14)')
  core.addColorStop(1, 'rgba(255,90,10,0)')
  c.fillStyle = core
  c.fillRect(0, 0, 256, 256)
  c.save()
  c.translate(128, 128)
  for (let i = 0; i < 8; i++) {
    c.rotate(Math.PI / 4)
    const len = i % 2 === 0 ? 122 : 86
    const w = i % 2 === 0 ? 15 : 10
    const g = c.createLinearGradient(0, 0, len, 0)
    g.addColorStop(0, 'rgba(255,255,244,0.98)')
    g.addColorStop(0.32, 'rgba(255,214,118,0.68)')
    g.addColorStop(0.72, 'rgba(255,142,42,0.22)')
    g.addColorStop(1, 'rgba(255,100,20,0)')
    c.fillStyle = g
    c.beginPath()
    c.moveTo(0, -w)
    c.quadraticCurveTo(len * 0.45, -w * 0.35, len, 0)
    c.quadraticCurveTo(len * 0.45, w * 0.35, 0, w)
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

export function glow(
  p: T.Object3D,
  color: number,
  x: number,
  y: number,
  z: number,
  size: number,
  unique = false,
) {
  let mat = unique ? undefined : glowMats.get(color)
  if (!mat) {
    mat = new T.SpriteMaterial({
      map: halo,
      color: new T.Color(color).multiplyScalar(1.35),
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    })
    if (!unique) glowMats.set(color, mat)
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

  const dot = decal(
    p,
    createHolographicOpticMaterial('eotech', 0xff4218, 0x3cb4c8),
    0,
    0.014,
    -0.022,
    0.126,
    0.092,
  )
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

  const dot = decal(
    p,
    createHolographicOpticMaterial('milDot', 0xffae26, 0xffb84d),
    0,
    0.014,
    -0.024,
    0.144,
    0.106,
  )
  return { p, dot, bolt, mag }
}

// Slot 1 (Stack 3): SR-01 ORACLE — Skunkworks Omnimatter Smart Rifle.
// Featherweight ceramic-white & matte-carbon chassis, exposed quartz Zero-Delay Micro-Forge chamber,
// dynamic suspended Omnimatter crystal core, frameless floating AR terahertz optic, and solid-state feed core!
export function smartRifle() {
  const p = new T.Group()
  const gun = group(p, 0, -0.168, 0)
  const ceramic = polymer(0xe2e7ef, 0.28, 0.14)
  const ceramicSlate = polymer(0x9ca9b8, 0.34, 0.22)
  const carbon = gripPolymer(0x161c26)
  const titanium = metal(0xc4d2e0, 0.18, 0.92, 1.5)
  const chamberGlass = glass(0x3a6486, 0.34, 0.04, 2.0)

  // Sleek tapered matte-carbon internal spine & trigger assembly
  box(gun, carbon, 0, -0.022, -0.04, 0.104, 0.094, 0.72, 0.016)
  box(gun, dark, 0, -0.056, 0.12, 0.096, 0.072, 0.34, 0.012)
  // Sculpted featherweight Aegis ceramic-white upper carapace (open mid-receiver for Micro-Forge window!)
  box(gun, ceramic, 0, 0.032, 0.18, 0.118, 0.076, 0.27, 0.02)
  box(gun, ceramic, 0, 0.03, -0.34, 0.112, 0.072, 0.34, 0.02)
  box(gun, ceramicSlate, 0, 0.058, -0.19, 0.072, 0.024, 0.16, 0.008)
  // Fluted skeletonized micro-rail barrel shroud + open precision vent ports
  box(gun, carbon, 0, 0.022, -0.57, 0.088, 0.068, 0.24, 0.014)
  box(gun, ceramic, 0, 0.046, -0.56, 0.076, 0.026, 0.26, 0.01)
  tube(gun, titanium, -0.66, 0.022, 0.34, 0, 0.026)
  tube(gun, carbon, -0.78, 0.031, 0.11, 0, 0.026)
  // Sleek twin-blade micro-compensator & aerodynamic ceramic/titanium ribs
  for (const s of [-1, 1]) {
    box(gun, titanium, s * 0.032, 0.026, -0.82, 0.012, 0.044, 0.096, 0.004)
    box(gun, ceramic, s * 0.056, 0.006, 0.14, 0.016, 0.046, 0.26, 0.006)
    box(gun, titanium, s * 0.054, 0.008, -0.34, 0.014, 0.022, 0.3, 0.004)
    for (let i = 0; i < 5; i++) {
      box(gun, carbon, s * 0.046, 0.024, -0.45 - i * 0.048, 0.008, 0.032, 0.022, 0.002).rotation.x = 0.32
    }
    // Exposed Micro-Forge quartz side pillars
    box(gun, titanium, s * 0.052, 0.022, -0.055, 0.012, 0.068, 0.018, 0.003)
    box(gun, titanium, s * 0.052, 0.022, -0.175, 0.012, 0.068, 0.018, 0.003)
  }
  // Exposed quartz Micro-Forge chamber glass enclosure
  box(gun, chamberGlass, 0, 0.026, -0.115, 0.096, 0.062, 0.135, 0.008)
  // Slim ergonomic swept grip & lightweight skeletonized cheek stock
  box(gun, carbon, 0, -0.134, 0.12, 0.072, 0.176, 0.088, 0.014).rotation.x = -0.26
  box(gun, ceramic, 0, 0.006, 0.39, 0.106, 0.112, 0.26, 0.022)
  box(gun, carbon, 0, -0.046, 0.38, 0.082, 0.054, 0.21, 0.012)
  box(gun, titanium, 0, 0.058, 0.35, 0.068, 0.012, 0.17, 0.005)
  // Ultra-slim titanium under-rail terahertz wall-scanner emitter bar
  box(gun, carbon, 0, -0.034, -0.42, 0.064, 0.032, 0.26, 0.008)
  box(gun, titanium, 0, -0.034, -0.556, 0.046, 0.022, 0.016, 0.004)

  // Frameless Floating AR Terahertz Smart-Optic centered at (0, 0, 0) — open top, zero bulky box hood!
  box(p, carbon, 0, -0.056, -0.008, 0.138, 0.028, 0.155, 0.007)
  box(p, ceramic, 0, -0.044, -0.01, 0.126, 0.016, 0.12, 0.006)
  for (const s of [-1, 1]) {
    box(p, ceramic, s * 0.068, -0.016, -0.014, 0.013, 0.058, 0.042, 0.005).rotation.z = -s * 0.14
    box(p, titanium, s * 0.064, 0.02, -0.014, 0.01, 0.026, 0.032, 0.003).rotation.z = s * 0.28
  }
  label(p, 'SR-01', '#9cf8ff', 0, -0.056, 0.072, 0.048, 0.013)
  bake(p)

  // Dynamic live-tinted Micro-Forge telemetry strips + terahertz emitter lens (live color updates!)
  const statusMat = lit(0x76f6ff, 2.35)
  for (const s of [-1, 1]) {
    const strip = box(p, statusMat, s * 0.059, -0.156, -0.34, 0.006, 0.009, 0.22, 0.002)
    strip.name = 'oracleStatusStrip'
    box(p, statusMat, s * 0.067, -0.026, 0.008, 0.006, 0.022, 0.006)
  }
  tube(p, statusMat, -0.566, 0.009, 0.008, 0, -0.202)
  box(p, statusMat, 0, -0.041, 0.056, 0.068, 0.006, 0.006)

  // Exposed suspended Omnimatter Micro-Forge Crystal Core (spins & shifts color live with synthesized cartridge!)
  const forgeCoreMat = new T.MeshStandardMaterial({
    color: 0xd8fcff,
    emissive: 0x76f6ff,
    emissiveIntensity: 2.6,
    roughness: 0.12,
    metalness: 0.35,
    toneMapped: false,
  })
  const forgeCore = new T.Group()
  forgeCore.position.set(0, -0.142, -0.115)
  const coreCrystal = new T.Mesh(new T.OctahedronGeometry(0.022, 0), forgeCoreMat)
  coreCrystal.scale.set(0.85, 0.85, 1.85)
  const coreRing = new T.Mesh(new T.TorusGeometry(0.026, 0.0032, 8, 18), statusMat)
  forgeCore.add(coreCrystal, coreRing)
  p.add(forgeCore)

  // Separate animated Solid-State Omnimatter Feed Core magazine
  const mag = group(p, 0, -0.295, -0.105)
  box(mag, carbon, 0, 0.012, 0, 0.082, 0.155, 0.118, 0.012).rotation.x = 0.14
  box(mag, ceramic, 0, -0.072, -0.012, 0.09, 0.03, 0.128, 0.008).rotation.x = 0.14
  bake(mag)
  for (const s of [-1, 1]) {
    box(mag, statusMat, s * 0.042, 0.01, -0.002, 0.006, 0.112, 0.044, 0.002).rotation.x = 0.14
  }

  const dot = decal(
    p,
    createHolographicOpticMaterial('oracleSmart', 0x76f6ff, 0x52c8ff),
    0,
    0.012,
    -0.014,
    0.138,
    0.096,
  )
  return { p, dot, mag, forgeCore, forgeCoreMat, statusMat }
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

  const dot = decal(
    p,
    createHolographicOpticMaterial('shotgunRing', 0xff3e1a, 0xff7048),
    0,
    0.01,
    -0.02,
    0.118,
    0.076,
  )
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

  const dot = decal(
    p,
    createHolographicOpticMaterial('railCross', 0x48f6ff, 0x3cf4ff),
    0,
    0.013,
    -0.024,
    0.138,
    0.098,
  )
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

  const dot = decal(
    p,
    createHolographicOpticMaterial('phaserHex', 0xff8c24, 0xff9a44),
    0,
    0.012,
    -0.02,
    0.116,
    0.082,
  )
  glow(p, 0xff7b1c, 0, -0.155, -0.78, 0.28)
  return { p, dot, mag }
}

/** Shared procedural 180mm monomolecular serrated tungsten-carbide saw disc (viewmodel chamber + flying world projectiles). */
export function buildSawDiscMesh(radius = 0.155, glowing = true): T.Group {
  const g = new T.Group()
  const discSteel = metal(0x7c8e9c, 0.18, 0.94, 1.55)
  const rimHot = lit(0xff7228, glowing ? 2.6 : 1.5)
  const coreDark = gunmetal(0x202730, 0.92, 0.62)
  // Thin razor body plate
  cylinder(g, discSteel, 0, 0, 0, radius * 0.88, 0.011, 24)
  // Recessed center magnetic drive hub
  cylinder(g, coreDark, 0, 0, 0, radius * 0.34, 0.018, 14)
  cylinder(g, rimHot, 0, 0, 0, radius * 0.18, 0.022, 12)
  // Incandescent superheated outer cutting bevel ring
  const ring = new T.Mesh(new T.TorusGeometry(radius * 0.91, 0.0085, 8, 28), rimHot)
  ring.rotation.x = Math.PI / 2
  g.add(ring)
  // 12 swept monomolecular saw teeth around perimeter
  const toothCount = 12
  for (let i = 0; i < toothCount; i++) {
    const a = (i / toothCount) * Math.PI * 2
    const t = box(
      g,
      i % 2 === 0 ? rimHot : edge,
      Math.cos(a) * radius * 0.97,
      0,
      Math.sin(a) * radius * 0.97,
      radius * 0.22,
      0.009,
      radius * 0.13,
      0.002,
    )
    t.rotation.y = -a + 0.42
  }
  bake(g)
  return g
}

// Slot 5 (Exotic): M-77 SAWBLADE (Magnetic Monomolecular Disc Launcher) — rotating cleavage rail + spinning disc!
export function sawblade() {
  const p = new T.Group()
  const gun = group(p, 0, -0.185, 0)
  const sawGlow = lit(0xff6c38, 2.35)
  // Heavy angular magnetic chassis & rear capacitor stock
  box(gun, dark, 0, 0.012, 0.08, 0.19, 0.155, 0.54, 0.022)
  box(gun, receiverMetal, 0, 0.032, -0.18, 0.175, 0.135, 0.28, 0.018)
  box(gun, black, 0, -0.145, 0.2, 0.09, 0.19, 0.11, 0.014).rotation.x = -0.24
  box(gun, dark, 0, 0.002, 0.44, 0.155, 0.165, 0.28, 0.024)
  for (const s of [-1, 1]) {
    box(gun, black, s * 0.108, -0.01, 0.06, 0.038, 0.092, 0.28, 0.008)
    box(gun, sawGlow, s * 0.128, -0.01, 0.06, 0.009, 0.032, 0.21, 0.003)
  }
  // Cylindrical rotary collar connecting receiver to the tiltable magnetic launch jaws
  tube(gun, steel, -0.34, 0.088, 0.11, 0, 0.015)
  tube(gun, sawGlow, -0.38, 0.091, 0.016, 0, 0.015)

  // Holographic blade-plane sight hood centered at (0,0,0) for ADS
  box(p, dark, 0, -0.064, 0, 0.186, 0.056, 0.19, 0.01)
  for (const s of [-1, 1]) {
    box(p, steel, s * 0.074, 0.01, 0, 0.022, 0.098, 0.13, 0.006)
    box(p, sawGlow, s * 0.078, 0.016, 0.064, 0.009, 0.046, 0.006)
  }
  box(p, dark, 0, 0.07, 0, 0.116, 0.02, 0.13, 0.005)
  label(p, 'M-77', '#ff8048', 0, -0.076, 0.098, 0.054, 0.015)
  bake(p)

  // Rotating twin-jaw magnetic launch rail (tilts smoothly on Z-axis for HORIZ / DIAG / VERT!)
  const rail = group(p, 0, -0.17, -0.42)
  for (const s of [-1, 1]) {
    // Wide flared magnetic accelerator prongs framing the spinning saw disc
    box(rail, steel, s * 0.125, 0.028, -0.26, 0.042, 0.026, 0.56, 0.006)
    box(rail, dark, s * 0.125, -0.028, -0.26, 0.042, 0.026, 0.56, 0.006)
    box(rail, edge, s * 0.148, 0, -0.22, 0.012, 0.058, 0.44, 0.004)
    for (let i = 0; i < 4; i++) {
      box(rail, sawGlow, s * 0.102, 0, -0.08 - i * 0.125, 0.018, 0.046, 0.036, 0.003)
    }
  }
  // Upper/lower magnetic shroud bridge near rear of rail
  box(rail, dark, 0, 0.048, -0.08, 0.24, 0.024, 0.16, 0.006)
  box(rail, dark, 0, -0.048, -0.08, 0.24, 0.024, 0.16, 0.006)
  bake(rail)

  // Visible spinning monomolecular saw disc suspended in the magnetic rail slot!
  const disc = buildSawDiscMesh(0.118, true)
  disc.position.set(0, 0, -0.34)
  rail.add(disc)

  // Detachable drum-stack disc magazine under receiver
  const mag = group(p, 0, -0.335, -0.12)
  cylinder(mag, receiverMetal, 0, 0, 0, 0.12, 0.14, 18)
  cylinder(mag, sawGlow, 0, 0, 0, 0.124, 0.024, 18)
  bake(mag)

  const dot = decal(
    p,
    createHolographicOpticMaterial('sawSlot', 0xff6c38, 0xff9448),
    0,
    0.012,
    -0.022,
    0.132,
    0.092,
  )
  glow(p, 0xff6c38, 0, -0.17, -0.94, 0.26)
  return { p, dot, mag, rail, disc }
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

  const dot = decal(
    p,
    createHolographicOpticMaterial('pistolDot', 0x5effbe, 0x52e8b4),
    0,
    0.007,
    -0.018,
    0.086,
    0.064,
  )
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

  return { p, aura, bladeGroup, coreMat, auraMat, throatGlow, chargeLedMat }
}

export function gauntlet(parent: T.Group, open: boolean, trimColor: number = 0xf06d1a) {
  const p = group(parent)
  const trimMat = polymer(trimColor, 0.36, 0.22)
  const sleeveCarbon = polymer(0x1f252e, 0.46, 0.24)
  const arm = group(p, 0, -0.018, 0.21)
  tube(arm, sleeveCarbon, 0.124, 0.091, 0.34)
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
  const blueLit = lit(0x478dff, 2.0)
  for (let i = 0; i < 3; i++) {
    const loop = group(orb)
    loop.rotation.set(i * 1.22, 0, i * 2)
    mesh(loop, new T.TorusGeometry(0.135, 0.0024, 5, 48, 4.8), ice)
    for (let j = 0; j < 9; j++) {
      const a = j * 1.67
      box(
        loop,
        j % 2 ? ice : blueLit,
        0.155 * Math.cos(a),
        0.155 * Math.sin(a),
        0,
        0.012,
        0.012,
        0.014,
      ).rotation.z = a
    }
  }
  bake(orb)
  glow(orb, 0x008aff, 0, 0, 0, 0.85)
  glow(orb, 0x00dfff, 0, 0, 0, 0.52)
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

let cachedBladeBloodTex: T.CanvasTexture | null = null
function getBladeBloodTexture() {
  if (cachedBladeBloodTex) return cachedBladeBloodTex
  const r = random(5839)
  cachedBladeBloodTex = texture(128, 512, (c) => {
    c.clearRect(0, 0, 128, 512)
    // Glossy sheared arterial blood film clinging along the steel cutting edge (left side x ~ 0..76)
    const base = c.createLinearGradient(0, 0, 118, 0)
    base.addColorStop(0, 'rgba(136, 7, 12, 0.94)')
    base.addColorStop(0.32, 'rgba(156, 10, 15, 0.82)')
    base.addColorStop(0.62, 'rgba(116, 7, 11, 0.34)')
    base.addColorStop(1, 'rgba(72, 4, 8, 0)')
    c.fillStyle = base
    c.beginPath()
    c.moveTo(0, 18)
    for (let y = 18; y <= 496; y += 14) {
      const u = (y - 18) / 478
      const w = (30 + Math.sin(u * Math.PI) * 58) * (0.65 + r() * 0.52)
      c.lineTo(w, y)
    }
    c.lineTo(0, 496)
    c.closePath()
    c.fill()
    // Sheared diagonal velocity smear streaks & arterial micro-beads across the fuller
    for (let i = 0; i < 36; i++) {
      const y = 26 + r() * 452
      const x = 10 + r() * 88
      const rx = 4 + r() * 14
      const ry = 1.8 + r() * 6.5
      c.fillStyle = i % 3 === 0 ? 'rgba(84, 4, 8, 0.88)' : 'rgba(164, 11, 16, 0.78)'
      c.beginPath()
      c.ellipse(x, y, rx, ry, -0.35 + (r() - 0.5) * 0.3, 0, Math.PI * 2)
      c.fill()
    }
  })
  cachedBladeBloodTex.colorSpace = T.SRGBColorSpace
  return cachedBladeBloodTex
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

  // Dynamic glistening arterial blood coating hugging both brushed-steel flats along the blade (shown on flesh cleaves!)
  const bloodMat = new T.MeshPhysicalMaterial({
    map: getBladeBloodTexture(),
    color: 0xffffff,
    roughness: 0.055,
    metalness: 0.01,
    ior: 1.36,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 0.55,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
  const bloodGroup = new T.Group()
  bloodGroup.name = 'bladeBlood'
  bloodGroup.visible = false
  const bloodGeo = new T.PlaneGeometry(crimson ? 0.092 : 0.114, len * 0.86)
  for (const sideZ of [0.023, -0.023]) {
    const face = new T.Mesh(bloodGeo, bloodMat)
    face.position.set(crimson ? 0.008 : 0.006, len * 0.56, sideZ)
    face.castShadow = face.receiveShadow = false
    face.renderOrder = 2
    bloodGroup.add(face)
  }
  bloodGroup.userData.bloodMat = bloodMat
  p.add(bloodGroup)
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
  // Tapered athletic carbon-weave tactical undersuit core & sculpted abdominal plates
  cylinder(chest, undersuit, 0, 0.12, 0, 0.18, 0.48, 14, 0.225).scale.set(1.16, 1, 0.82)
  for (let i = 0; i < 3; i++)
    box(chest, opMetal, 0, -0.05 + i * 0.08, 0.032, 0.39 - i * 0.015, 0.046, 0.28, 0.018)
  // Sculpted angular ballistic chest cuirass + upper clavicle yoke
  box(
    chest,
    suit,
    0,
    0.3,
    0.01,
    silhouette === 'heavy' ? 0.61 : 0.54,
    0.31,
    silhouette === 'heavy' ? 0.41 : 0.36,
    0.082,
  )
  box(chest, opMetal, 0, 0.314, 0.15, 0.35, 0.22, 0.125, 0.036)
  box(chest, dark, 0, 0.33, 0.218, 0.208, 0.056, 0.018, 0.008)
  // Vital heart-core chest energy indicator
  box(chest, visorMat, 0, 0.31, 0.23, 0.168, 0.032, 0.012, 0.004)
  if (enemy) {
    box(chest, accent, 0, 0.25, 0.224, 0.082, 0.082, 0.014, 0.008)
  }
  // Contoured armored gorget / neck seal
  cylinder(chest, black, 0, 0.478, 0, 0.105, 0.115, 14, 0.094)
  // Sculpted ergonomic dorsal power/exo pack with tapered flanks
  box(chest, opMetal, 0, 0.245, -0.228, 0.42, 0.52, 0.205, 0.055)
  box(chest, accent, 0, 0.312, -0.34, 0.32, 0.078, 0.028, 0.01)
  box(chest, dark, 0, -0.118, 0, 0.47, 0.175, 0.32, 0.058)

  // Archetype-specific third-person exosuit armor details
  if (!enemy) {
    box(chest, dark, 0, 0.096, -0.334, 0.29, 0.208, 0.032, 0.018)
    for (let i = 0; i < 4; i++) box(chest, edge, 0, 0.03 + i * 0.044, -0.354, 0.245, 0.016, 0.016, 0.004)
    for (let i = 0; i < 3; i++)
      box(chest, white, -0.058 + i * 0.058, 0.312, -0.36, 0.031, 0.06, 0.013).rotation.z = 0.42
    for (const s of [-1, 1]) {
      box(chest, black, s * 0.202, 0.22, -0.224, 0.064, 0.44, 0.205, 0.022)
      box(chest, edge, s * 0.158, 0.428, -0.332, 0.052, 0.086, 0.052, 0.012)
      box(chest, opMetal, s * 0.17, -0.115, -0.188, 0.138, 0.17, 0.108, 0.022)
      box(chest, edge, s * 0.17, -0.075, -0.236, 0.125, 0.042, 0.02, 0.006)
    }
    if (silhouette === 'heavy') {
      box(chest, suit, 0, 0.475, -0.08, 0.45, 0.145, 0.32, 0.042)
      box(chest, accent, 0, 0.488, -0.248, 0.38, 0.096, 0.06, 0.018)
      for (const s of [-1, 1]) box(chest, opMetal, s * 0.245, 0.44, -0.265, 0.132, 0.32, 0.225, 0.032)
    } else if (silhouette === 'conduit') {
      for (const s of [-1, 1]) {
        cylinder(chest, dark, s * 0.128, 0.3, -0.36, 0.052, 0.42, 12)
        cylinder(chest, visorMat, s * 0.128, 0.3, -0.36, 0.06, 0.14, 12)
        cylinder(chest, visorMat, s * 0.128, 0.465, -0.36, 0.04, 0.08, 12)
      }
    } else if (silhouette === 'stealth') {
      for (const s of [-1, 1]) {
        box(chest, dark, s * 0.165, 0.36, -0.34, 0.105, 0.27, 0.11, 0.028).rotation.z = s * -0.24
        box(chest, visorMat, s * 0.165, 0.22, -0.37, 0.048, 0.048, 0.048, 0.01)
      }
      box(chest, visorMat, 0, 0.24, -0.352, 0.038, 0.37, 0.024, 0.006)
    } else {
      cylinder(chest, black, 0.195, 0.556, -0.206, 0.01, 0.296, 8)
    }
  }
  bake(chest)

  // Sculpted futuristic tactical exosuit helmet (curved dome + polarized curved visor + armored jaw!)
  const head = group(body, 0, 0.5, 0)
  const helmPts: [number, number][] = [
    [0.145, 0.01],
    [0.168, 0.06],
    [0.18, 0.155],
    [0.172, 0.245],
    [0.142, 0.31],
    [0.086, 0.352],
    [0.0, 0.366],
  ]
  lathe(head, suit, helmPts, 0, 0.015, 0.015, 18).scale.set(1.0, 1.0, 1.08)
  // Swept polarized helmet faceplate + glowing tactical visor slit + sculpted mandible breather
  const visorShell = sphere(head, dark, 0, 0.186, 0.078, 0.152, 16, 12)
  visorShell.scale.set(1.04, 0.72, 0.92)
  box(head, visorMat, 0, 0.19, 0.214, 0.252, 0.042, 0.028, 0.012)
  box(head, opMetal, 0, 0.072, 0.132, 0.175, 0.098, 0.148, 0.032)
  box(head, accent, 0, 0.352, 0.012, 0.118, 0.044, 0.22, 0.018)
  if (!enemy) {
    box(head, black, 0, 0.186, -0.146, 0.31, 0.072, 0.052, 0.018)
    box(head, accent, 0, 0.186, -0.174, 0.12, 0.026, 0.018, 0.006)
    for (const s of [-1, 1]) {
      capsule(head, black, s * 0.178, 0.172, 0, 0.044, 0.095, 5, 10).scale.set(0.68, 1.0, 1.1)
      cylinder(head, opMetal, s * 0.194, 0.172, 0, 0.052, 0.032, 12).rotation.z = Math.PI / 2
    }
    if (silhouette === 'stealth') {
      for (const s of [-1, 1]) {
        box(head, accent, s * 0.174, 0.32, -0.075, 0.03, 0.15, 0.165, 0.01).rotation.x = -0.45
      }
    } else if (silhouette === 'heavy') {
      box(head, opMetal, 0, 0.278, 0.155, 0.34, 0.082, 0.135, 0.028)
    } else if (silhouette === 'conduit') {
      box(head, visorMat, 0, 0.366, 0.02, 0.05, 0.05, 0.27, 0.012)
    }
  }
  bake(head)
  if (enemy) glow(head, 0xff2818, 0, 0.18, 0.26, 0.55)

  const openChest = group(body, 0, 0, 0)
  box(openChest, meatDark, 0, 0.3, 0.145, 0.22, 0.19, 0.055, 0.018)
  box(openChest, meatBright, 0, 0.3, 0.162, 0.16, 0.135, 0.032, 0.012)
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
    forceSinglePass: true,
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

  // Sculpted armored exosuit legs & arms (tapered organic limbs + beveled armor greaves & pauldrons!)
  const legs: T.Group[] = []
  const arms: T.Group[] = []
  for (const s of [-1, 1]) {
    const leg = group(root, s * 0.154, 0.922, 0)
    leg.rotation.z = s * 0.105
    cylinder(leg, undersuit, 0, -0.39, 0, 0.088, 0.74, 14, 0.108)
    cylinder(
      leg,
      opMetal,
      0,
      -0.195,
      0.014,
      silhouette === 'heavy' ? 0.125 : 0.11,
      0.32,
      14,
      silhouette === 'heavy' ? 0.14 : 0.122,
    )
    cylinder(
      leg,
      suit,
      0,
      -0.59,
      0.012,
      silhouette === 'heavy' ? 0.115 : 0.1,
      0.33,
      14,
      silhouette === 'heavy' ? 0.126 : 0.11,
    )
    if (!enemy) {
      cylinder(leg, dark, 0, -0.265, 0.014, 0.118, 0.044, 14)
      box(leg, opMetal, s * 0.105, -0.18, 0.022, 0.075, 0.24, 0.175, 0.028)
      box(leg, opMetal, 0, -0.625, -0.095, 0.165, 0.155, 0.042, 0.018)
      box(leg, accent, 0, -0.594, -0.118, 0.098, 0.026, 0.015, 0.005)
    }
    box(leg, dark, 0, -0.455, 0.125, 0.175, 0.185, 0.088, 0.036)
    box(leg, dark, 0, -0.825, 0.044, 0.215, 0.162, 0.375, 0.048)
    legs.push(bake(leg))

    const arm = group(body, s * (silhouette === 'heavy' ? 0.39 : 0.348), 0.387, 0)
    cylinder(arm, undersuit, -s * 0.012, -0.172, 0, 0.08, 0.46, 12, 0.096)
    // Sleek layered beveled tactical armored pauldron (matte obsidian base + angled accent armor plate!)
    const basePauldron = box(
      arm,
      opMetal,
      s * 0.006,
      -0.028,
      0,
      silhouette === 'heavy' ? 0.25 : 0.205,
      silhouette === 'heavy' ? 0.22 : 0.185,
      silhouette === 'heavy' ? 0.24 : 0.205,
      0.048,
    )
    basePauldron.rotation.z = s * 0.16
    const accentPauldron = box(
      arm,
      accent,
      s * 0.024,
      -0.012,
      0,
      silhouette === 'heavy' ? 0.22 : 0.175,
      silhouette === 'heavy' ? 0.13 : 0.108,
      silhouette === 'heavy' ? 0.215 : 0.182,
      0.036,
    )
    accentPauldron.rotation.z = s * 0.22
    cylinder(arm, suit, -s * 0.01, -0.112, 0.01, 0.106, 0.068, 12)
    const forearmExo = capsule(arm, suit, 0, -0.405, 0.135, 0.092, 0.22, 5, 12)
    forearmExo.rotation.x = Math.PI / 2 + 0.42
    box(arm, dark, 0, -0.475, 0.355, 0.168, 0.155, 0.17, 0.042)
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

  const laserEmitGlow = glow(p, 0xff2818, 0.064, -0.032, -0.205, 0.12, true)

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
  afterburnerGroup.name = 'afterburnerGroup'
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

/** Forever War aerial Nova Bomb (high-yield plasma containment warhead) */
export function novaBomb() {
  return novaDrone(true).root
}

type NovaDroneTemplate = {
  bodyParts: BakedMeshTemplate[]
  coreBandsGeo: T.BufferGeometry
  plumeGeo: T.ConeGeometry
  corePlumeGeo: T.ConeGeometry
}

const _novaDroneTemplates: { standard: NovaDroneTemplate | null; heavy: NovaDroneTemplate | null } = {
  standard: null,
  heavy: null,
}

let _novaDroneCorePlumeMat: T.MeshBasicMaterial | null = null
function getNovaDroneCorePlumeMat() {
  if (!_novaDroneCorePlumeMat) {
    _novaDroneCorePlumeMat = new T.MeshBasicMaterial({
      color: new T.Color(0xffffff).multiplyScalar(3.0),
      transparent: true,
      opacity: 0.95,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  }
  return _novaDroneCorePlumeMat
}

function getNovaDroneTemplate(heavy: boolean): NovaDroneTemplate {
  const key = heavy ? 'heavy' : 'standard'
  const existing = _novaDroneTemplates[key]
  if (existing) return existing

  const s = heavy ? 1.85 : 1.0
  const titanium = metal(0x283440, 0.24, 0.86, 1.4)
  const obsidian = polymer(0x111720, 0.38, 0.32)
  const slate = metal(0x3a4958, 0.32, 0.78, 1.2)

  // Main angular stealth fuselage oriented along +Z (nose at +Z, rocket booster at -Z)
  const body = new T.Group()
  const hull = cylinder(body, obsidian, 0, 0, 0, 0.085 * s, 0.62 * s, 10)
  hull.rotation.x = Math.PI / 2
  // Streamlined payload nose cone (+Z)
  const nose = cylinder(body, titanium, 0, 0, 0.42 * s, 0.022 * s, 0.24 * s, 10, 0.085 * s)
  nose.rotation.x = Math.PI / 2
  // Upper dorsal guidance spine & optical seeker sensor
  box(body, slate, 0, 0.072 * s, 0.04 * s, 0.052 * s, 0.036 * s, 0.42 * s, 0.008 * s)
  // Swept delta wings (left & right)
  for (const side of [-1, 1]) {
    const wing = box(
      body,
      titanium,
      side * 0.21 * s,
      -0.008 * s,
      -0.05 * s,
      0.36 * s,
      0.016 * s,
      0.16 * s,
      0.004 * s,
    )
    wing.rotation.y = side * -0.38
    // Canted V-tail control fins
    const fin = box(
      body,
      slate,
      side * 0.11 * s,
      0.068 * s,
      -0.25 * s,
      0.14 * s,
      0.014 * s,
      0.11 * s,
      0.003 * s,
    )
    fin.rotation.z = side * 0.68
    fin.rotation.y = side * -0.2
  }
  // Rear rocket thruster nozzle collar (-Z)
  const nozzle = cylinder(body, slate, 0, 0, -0.35 * s, 0.068 * s, 0.1 * s, 10, 0.054 * s)
  nozzle.rotation.x = Math.PI / 2
  const bodyParts = extractBakedTemplate(body)

  // Forward Nova containment rings (shared baked geometry; per-instance mutable coreMat applied per drone)
  const coreBandGroup = new T.Group()
  for (const rz of [0.16 * s, 0.26 * s]) {
    const band = cylinder(coreBandGroup, ice, 0, 0, rz, 0.091 * s, 0.024 * s, 12)
    band.rotation.x = Math.PI / 2
  }
  const coreBandsGeo = extractBakedTemplate(coreBandGroup)[0].geo

  const plumeGeo = markSharedGeo(new T.ConeGeometry(0.078 * s, 0.72 * s, 10))
  plumeGeo.rotateX(-Math.PI / 2)

  const corePlumeGeo = markSharedGeo(new T.ConeGeometry(0.042 * s, 0.44 * s, 8))
  corePlumeGeo.rotateX(-Math.PI / 2)

  const tpl: NovaDroneTemplate = { bodyParts, coreBandsGeo, plumeGeo, corePlumeGeo }
  _novaDroneTemplates[key] = tpl
  return tpl
}

/**
 * Fast rocket-propelled Nova Strike Drone (oriented forward along +Z for lookAt flight alignment).
 * Used for both tactical [G] Nova drones (player-launched or orbital) and heavy [6] LD-9 Nova strikes.
 */
export function novaDrone(heavy = false) {
  const root = new T.Group()
  const s = heavy ? 1.85 : 1.0
  const tpl = getNovaDroneTemplate(heavy)

  // Shared baked stealth fuselage + per-instance mutable forward Nova containment rings
  const body = group(root)
  appendBakedTemplate(body, tpl.bodyParts)
  const coreMat = lit(0x66f4ff, 3.0)
  const coreBands = new T.Mesh(tpl.coreBandsGeo, coreMat)
  coreBands.castShadow = coreBands.receiveShadow = false
  body.add(coreBands)

  // Blazing rocket-booster exhaust plume (-Z)
  const plumeMat = new T.MeshBasicMaterial({
    color: new T.Color(0x9cf8ff).multiplyScalar(2.6),
    transparent: true,
    opacity: 0.92,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  const plume = new T.Mesh(tpl.plumeGeo, plumeMat)
  plume.position.z = -0.74 * s
  plume.castShadow = plume.receiveShadow = false
  root.add(plume)

  // Inner white-hot thrust core cone
  const corePlume = new T.Mesh(tpl.corePlumeGeo, getNovaDroneCorePlumeMat())
  corePlume.position.z = -0.58 * s
  corePlume.castShadow = corePlume.receiveShadow = false
  plume.add(corePlume)

  const halo = glow(root, 0x62f4ff, 0, 0, -0.38 * s, 1.45 * s, true)
  const noseGlow = glow(root, 0xd8ffff, 0, 0, 0.22 * s, 0.55 * s, true)
  return { root, coreMat, plume, plumeMat, halo, noseGlow }
}

let _podHeatShieldTex: { map: T.CanvasTexture; emissiveMap: T.CanvasTexture } | null = null
function getPodHeatShieldTextures() {
  if (_podHeatShieldTex) return _podHeatShieldTex
  const size = 256
  const drawHex = (
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    fill: string,
    stroke: string,
    lw: number,
  ) => {
    c.beginPath()
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + Math.PI / 6
      const px = cx + Math.cos(a) * r
      const py = cy + Math.sin(a) * r
      if (k === 0) c.moveTo(px, py)
      else c.lineTo(px, py)
    }
    c.closePath()
    c.fillStyle = fill
    c.fill()
    c.strokeStyle = stroke
    c.lineWidth = lw
    c.stroke()
  }

  const map = texture(size, size, (c) => {
    c.fillStyle = '#0e1013'
    c.fillRect(0, 0, size, size)
    const r = 18
    const dx = r * Math.sqrt(3)
    const dy = r * 1.5
    let row = 0
    for (let y = -r; y < size + r * 2; y += dy, row++) {
      const ox = (row & 1) * (dx * 0.5)
      for (let x = -r; x < size + r * 2; x += dx) {
        const shade = 26 + ((Math.round(x * 7 + y * 13) & 15) - 7)
        drawHex(c, x + ox, y, r - 1.4, `rgb(${shade}, ${shade + 2}, ${shade + 5})`, '#090a0c', 2.6)
      }
    }
    // Scorched re-entry charring sheen
    const gr = c.createRadialGradient(size * 0.5, size * 0.5, 16, size * 0.5, size * 0.5, size * 0.55)
    gr.addColorStop(0, 'rgba(30, 14, 8, 0.35)')
    gr.addColorStop(1, 'rgba(8, 10, 12, 0.25)')
    c.fillStyle = gr
    c.fillRect(0, 0, size, size)
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(2, 1)

  const emissiveMap = texture(size, size, (c) => {
    // Glowing hot seams + warm tile interiors when heated after orbital re-entry!
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, size, size)
    const r = 18
    const dx = r * Math.sqrt(3)
    const dy = r * 1.5
    let row = 0
    for (let y = -r; y < size + r * 2; y += dy, row++) {
      const ox = (row & 1) * (dx * 0.5)
      for (let x = -r; x < size + r * 2; x += dx) {
        const core = 128 + (Math.round(x * 11 + y * 5) & 31) * 2
        drawHex(
          c,
          x + ox,
          y,
          r - 2.6,
          `rgb(${core}, ${Math.round(core * 0.72)}, ${Math.round(core * 0.42)})`,
          '#ffffff',
          3.4,
        )
      }
    }
  })
  emissiveMap.wrapS = emissiveMap.wrapT = T.RepeatWrapping
  emissiveMap.repeat.set(2, 1)

  _podHeatShieldTex = { map, emissiveMap }
  return _podHeatShieldTex
}

const _podPanelMats = new Map<number, T.MeshStandardMaterial>()
function getAegisPodPanelMaterial(slotIdx: number): T.MeshStandardMaterial {
  const num = (slotIdx % 8) + 1
  let mat = _podPanelMats.get(num)
  if (!mat) {
    const code = `0${num}`
    const map = texture(256, 512, (c) => {
      // Aerospace Ceramic-White matte composite base
      c.fillStyle = '#dfe5ea'
      c.fillRect(0, 0, 256, 512)

      // Subtle composite panel seams & inspection plate recess
      c.strokeStyle = '#9aa8b4'
      c.lineWidth = 3
      c.strokeRect(10, 14, 236, 484)
      c.fillStyle = '#cfd7df'
      c.fillRect(22, 198, 212, 152)
      c.strokeStyle = '#7e8e9d'
      c.lineWidth = 2
      c.strokeRect(22, 198, 212, 152)

      // Dark carbon top stealth collar band
      c.fillStyle = '#1a222b'
      c.fillRect(0, 0, 256, 94)
      // Electric cyan corporate identity bar
      c.fillStyle = '#38eeff'
      c.fillRect(16, 78, 224, 10)

      // Crisp corporate AEGIS DYNAMICS header + unit stencil
      c.fillStyle = '#e8f4fa'
      c.font = '800 30px "Barlow Condensed", sans-serif'
      c.textAlign = 'left'
      c.fillText('AEGIS', 22, 46)
      c.fillStyle = '#4cf4ff'
      c.font = '700 18px "Barlow Condensed", sans-serif'
      c.fillText('ORBITAL MK-IV', 22, 68)
      c.textAlign = 'right'
      c.fillStyle = '#dfe8f0'
      c.font = '900 44px "Barlow Condensed", sans-serif'
      c.fillText(code, 234, 58)

      // Large crisp unit number on ceramic fuselage
      c.textAlign = 'center'
      c.fillStyle = '#1a232d'
      c.font = '900 104px "Barlow Condensed", sans-serif'
      c.fillText(code, 128, 308)

      // Micro aerospace telemetry lines & caution stamp
      c.fillStyle = '#3a4957'
      c.font = '700 16px "Barlow Condensed", sans-serif'
      c.fillText('AUTONOMOUS RECOVERY', 128, 336)
      c.fillStyle = '#25313d'
      for (let i = 0; i < 6; i++) {
        c.fillRect(28 + i * 16, 124, 10, 5)
      }
      c.fillStyle = '#32d9ef'
      c.fillRect(28, 138, 92, 6)

      // Diagonal carbon/cyan corporate hazard chevron stripe along lower skirt
      c.save()
      c.beginPath()
      c.rect(14, 416, 228, 42)
      c.clip()
      c.fillStyle = '#182029'
      c.fillRect(14, 416, 228, 42)
      c.fillStyle = '#38eeff'
      for (let x = -40; x < 300; x += 38) {
        c.beginPath()
        c.moveTo(x, 458)
        c.lineTo(x + 18, 458)
        c.lineTo(x + 36, 416)
        c.lineTo(x + 18, 416)
        c.closePath()
        c.fill()
      }
      c.restore()

      // Corner fastener rivets
      c.fillStyle = '#687684'
      for (const rx of [20, 236]) {
        for (const ry of [112, 184, 366, 482]) {
          c.beginPath()
          c.arc(rx, ry, 3.2, 0, Math.PI * 2)
          c.fill()
        }
      }
    })
    mat = new T.MeshStandardMaterial({
      map,
      roughness: 0.4,
      metalness: 0.16,
      envMapIntensity: 1.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
    _podPanelMats.set(num, mat)
  }
  return mat
}

let _plinthBadgeTex: T.CanvasTexture | null = null
function getPlinthBadgeTexture(): T.CanvasTexture {
  if (_plinthBadgeTex) return _plinthBadgeTex
  _plinthBadgeTex = texture(256, 64, (c) => {
    c.fillStyle = '#19212a'
    c.fillRect(0, 0, 256, 64)
    c.fillStyle = '#38eeff'
    c.fillRect(8, 8, 240, 4)
    c.fillRect(8, 52, 240, 4)
    c.fillStyle = '#e4edf4'
    c.font = '800 26px "Barlow Condensed", sans-serif'
    c.textAlign = 'center'
    c.fillText('AEGIS // HARD-LIGHT COVER', 128, 41)
  })
  return _plinthBadgeTex
}

let _sharedPodShieldGeo: T.CylinderGeometry | null = null
let _sharedPodBowGeo: T.LatheGeometry | null = null
let _sharedPodPlumeGeo: T.LatheGeometry | null = null

const podCyanLit = lit(0x4cf4ff, 2.8)
const podCabinLit = lit(0x70f8ff, 2.4)
const podRadiatorWarm = lit(0xff7c34, 1.4)
const gunshipCrimsonLit = lit(0xff2e20, 2.8)
const gunshipCabinLit = lit(0xff381c, 2.2)

type BakedMeshTemplate = {
  geo: T.BufferGeometry
  mat: T.Material
  castShadow: boolean
  receiveShadow: boolean
}

type PodGeometryTemplate = {
  heatCollarGeo: T.CylinderGeometry
  plinthRingGeo: T.CylinderGeometry
  dockCollarGeo: T.CylinderGeometry
  clawGeo: RoundedBoxGeometry
  glacisGeo: RoundedBoxGeometry
  glacisCapGeo: RoundedBoxGeometry
  badgeGeo: T.PlaneGeometry
  pylonBaseGeo: RoundedBoxGeometry
  pylonArmGeo: RoundedBoxGeometry
  pylonRailGeo: RoundedBoxGeometry
  pylonCapGeo: RoundedBoxGeometry
  sideDecalGeo: T.PlaneGeometry
  capsuleParts: BakedMeshTemplate[]
  doorLeftParts: BakedMeshTemplate[]
  doorRightParts: BakedMeshTemplate[]
  legUpperParts: BakedMeshTemplate[]
  footBodyParts: BakedMeshTemplate[]
}

let _podGeoTemplate: PodGeometryTemplate | null = null

function markSharedGeo<G extends T.BufferGeometry>(geo: G): G {
  geo.userData.shared = true
  return geo
}

function extractBakedTemplate(grp: T.Group): BakedMeshTemplate[] {
  bake(grp)
  const parts: BakedMeshTemplate[] = []
  for (const child of grp.children) {
    if (child instanceof T.Mesh) {
      markSharedGeo(child.geometry)
      parts.push({
        geo: child.geometry,
        mat: child.material as T.Material,
        castShadow: child.castShadow,
        receiveShadow: child.receiveShadow,
      })
    }
  }
  return parts
}

function appendBakedTemplate(parent: T.Object3D, parts: readonly BakedMeshTemplate[]) {
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    const m = new T.Mesh(p.geo, p.mat)
    m.castShadow = p.castShadow
    m.receiveShadow = p.receiveShadow
    parent.add(m)
  }
}

function getPodGeometryTemplate(): PodGeometryTemplate {
  if (_podGeoTemplate) return _podGeoTemplate

  const ceramicWhite = polymer(0xe3e8ed, 0.36, 0.12)
  const ceramicTrim = polymer(0xc8d2dc, 0.42, 0.16)
  const carbonDark = polymer(0x182029, 0.48, 0.3)
  const carbonDeep = polymer(0x11171f, 0.56, 0.24)
  const titanium = metal(0x6d7d8c, 0.26, 0.86, 1.45)
  const darkAlloy = metal(0x2d3844, 0.34, 0.82, 1.3)
  const viewportGlass = glass(0x163c4c, 0.84, 0.05, 1.9)

  // Baked upper capsule hull template (shared across all 24 pooled drop pods)
  const capsuleBody = new T.Group()
  cylinder(capsuleBody, carbonDark, 0, 0.36, 0, 0.62, 0.16, 8, 0.64)
  cylinder(capsuleBody, darkAlloy, 0, 0.48, 0, 0.6, 0.12, 8, 0.58)
  box(capsuleBody, darkAlloy, 0, 0.42, 0.06, 0.72, 0.08, 0.82, 0.01)

  const rearWall = box(capsuleBody, ceramicWhite, 0, 1.24, -0.48, 0.68, 1.48, 0.18, 0.03)
  rearWall.rotation.x = 0.08
  for (const s of [-1, 1]) {
    const rearDiag = box(capsuleBody, ceramicWhite, s * 0.44, 1.22, -0.28, 0.44, 1.46, 0.16, 0.025)
    rearDiag.rotation.y = s * -0.74
    rearDiag.rotation.x = 0.06

    const sideWall = box(capsuleBody, ceramicWhite, s * 0.5, 1.2, 0.14, 0.16, 1.44, 0.62, 0.025)
    sideWall.rotation.z = s * 0.075
    box(capsuleBody, carbonDeep, s * 0.4, 1.16, 0.12, 0.06, 1.42, 0.66)
    box(capsuleBody, titanium, s * 0.39, 1.16, 0.48, 0.08, 1.48, 0.1, 0.015)

    const ribRear = box(capsuleBody, titanium, s * 0.54, 1.22, -0.42, 0.09, 1.46, 0.14, 0.015)
    ribRear.rotation.y = s * -0.68
    ribRear.rotation.z = s * 0.06

    const louver = box(capsuleBody, carbonDark, s * 0.56, 1.02, -0.22, 0.12, 0.56, 0.24, 0.015)
    louver.rotation.y = s * -0.6
    for (let lv = 0; lv < 4; lv++) {
      const fin = box(capsuleBody, titanium, s * 0.6, 0.84 + lv * 0.12, -0.23, 0.08, 0.028, 0.2)
      fin.rotation.y = s * -0.6
      fin.rotation.z = s * 0.32
    }
    const ventGlow = box(capsuleBody, podRadiatorWarm, s * 0.58, 1.02, -0.22, 0.04, 0.44, 0.12)
    ventGlow.rotation.y = s * -0.6

    cylinder(capsuleBody, titanium, s * 0.33, 1.16, 0.39, 0.018, 0.88, 8)
    box(capsuleBody, ceramicTrim, s * 0.15, 1.32, -0.24, 0.1, 0.42, 0.06, 0.015)
  }

  box(capsuleBody, carbonDeep, 0, 1.16, -0.34, 0.68, 1.42, 0.08)
  box(capsuleBody, carbonDark, 0, 1.12, -0.27, 0.44, 0.96, 0.1, 0.03)
  box(capsuleBody, ceramicTrim, 0, 1.56, -0.24, 0.28, 0.2, 0.1, 0.025)
  box(capsuleBody, titanium, 0, 0.92, -0.21, 0.34, 0.08, 0.05, 0.01)
  box(capsuleBody, podCabinLit, 0, 1.84, 0.14, 0.52, 0.04, 0.28)
  box(capsuleBody, podCyanLit, 0, 1.72, -0.29, 0.38, 0.045, 0.03)

  cylinder(capsuleBody, carbonDark, 0, 1.98, 0, 0.44, 0.24, 8, 0.56)
  cylinder(capsuleBody, ceramicWhite, 0, 2.16, 0, 0.32, 0.18, 8, 0.44)
  cylinder(capsuleBody, carbonDark, 0, 2.32, 0, 0.22, 0.16, 8, 0.31)
  cylinder(capsuleBody, titanium, 0, 2.44, 0, 0.11, 0.1, 8, 0.19)
  cylinder(capsuleBody, podCyanLit, 0, 1.9, 0, 0.56, 0.055, 8, 0.57)

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    const nacelle = box(capsuleBody, carbonDark, ca * 0.62, 1.66, sa * 0.62, 0.22, 0.44, 0.24, 0.03)
    nacelle.rotation.y = -a
    const nozzle = cylinder(capsuleBody, titanium, ca * 0.65, 1.38, sa * 0.65, 0.125, 0.2, 10, 0.085)
    nozzle.rotation.z = ca * 0.22
    nozzle.rotation.x = -sa * 0.22
    const nRing = cylinder(capsuleBody, podCyanLit, ca * 0.64, 1.46, sa * 0.64, 0.1, 0.035, 8)
    nRing.rotation.z = ca * 0.22
    nRing.rotation.x = -sa * 0.22
    const vane = box(capsuleBody, ceramicTrim, ca * 0.46, 2.18, sa * 0.46, 0.24, 0.34, 0.055, 0.01)
    vane.rotation.y = -a
    vane.rotation.z = -ca * 0.34
    vane.rotation.x = sa * 0.34
  }
  for (const s of [-1, 1]) {
    const ant = cylinder(capsuleBody, titanium, s * 0.15, 2.58, -0.14, 0.012, 0.44, 6, 0.006)
    ant.rotation.x = -0.22
    ant.rotation.z = s * -0.1
  }
  const capsuleParts = extractBakedTemplate(capsuleBody)

  const buildDoorTemplate = (side: -1 | 1) => {
    const doorBody = new T.Group()
    const innerX = -side * 0.19
    box(doorBody, ceramicWhite, innerX, 0.72, 0.04, 0.37, 1.44, 0.09, 0.02)
    box(doorBody, carbonDark, innerX, 0.72, -0.01, 0.34, 1.38, 0.04)
    box(doorBody, carbonDark, innerX, 1.34, 0.08, 0.34, 0.16, 0.04, 0.01)
    box(doorBody, carbonDark, innerX, 0.14, 0.08, 0.34, 0.22, 0.04, 0.01)
    box(doorBody, viewportGlass, innerX - side * 0.02, 1.1, 0.085, 0.26, 0.14, 0.03, 0.01)
    box(doorBody, titanium, -side * 0.03, 1.2, 0.06, 0.06, 0.18, 0.08, 0.01)
    box(doorBody, titanium, -side * 0.03, 0.3, 0.06, 0.06, 0.18, 0.08, 0.01)
    box(doorBody, podCyanLit, -side * 0.365, 0.72, 0.085, 0.028, 0.88, 0.03)
    box(doorBody, podCyanLit, innerX, 0.32, 0.092, 0.28, 0.04, 0.02)
    return extractBakedTemplate(doorBody)
  }
  const doorLeftParts = buildDoorTemplate(-1)
  const doorRightParts = buildDoorTemplate(1)

  const legUpper = new T.Group()
  box(legUpper, carbonDark, 0.02, -0.26, 0, 0.12, 0.48, 0.15, 0.02)
  box(legUpper, ceramicTrim, 0.06, -0.22, 0, 0.06, 0.36, 0.11, 0.01)
  cylinder(legUpper, titanium, 0, -0.58, 0, 0.042, 0.48, 8, 0.048)
  cylinder(legUpper, podCyanLit, 0, -0.44, 0, 0.049, 0.03, 8)
  const legUpperParts = extractBakedTemplate(legUpper)

  const footBody = new T.Group()
  box(footBody, darkAlloy, 0.04, -0.02, 0, 0.26, 0.07, 0.2, 0.015)
  box(footBody, carbonDark, 0.04, -0.06, 0, 0.22, 0.03, 0.18)
  const footBodyParts = extractBakedTemplate(footBody)

  _podGeoTemplate = {
    heatCollarGeo: markSharedGeo(new T.CylinderGeometry(0.68, 0.76, 0.15, 8)),
    plinthRingGeo: markSharedGeo(new T.CylinderGeometry(0.63, 0.69, 0.14, 8)),
    dockCollarGeo: markSharedGeo(new T.CylinderGeometry(0.45, 0.48, 0.05, 8)),
    clawGeo: markSharedGeo(new RoundedBoxGeometry(0.16, 0.14, 0.24, 2, 0.02)),
    glacisGeo: markSharedGeo(new RoundedBoxGeometry(1.18, 0.34, 0.14, 2, 0.025)),
    glacisCapGeo: markSharedGeo(new RoundedBoxGeometry(1.24, 0.08, 0.12, 2, 0.015)),
    badgeGeo: markSharedGeo(new T.PlaneGeometry(0.72, 0.18)),
    pylonBaseGeo: markSharedGeo(new RoundedBoxGeometry(0.14, 0.24, 0.16, 2, 0.02)),
    pylonArmGeo: markSharedGeo(new RoundedBoxGeometry(0.11, 0.58, 0.14, 2, 0.02)),
    pylonRailGeo: markSharedGeo(new RoundedBoxGeometry(0.05, 0.64, 0.08, 2, 0.01)),
    pylonCapGeo: markSharedGeo(new RoundedBoxGeometry(0.13, 0.1, 0.15, 2, 0.015)),
    sideDecalGeo: markSharedGeo(new T.PlaneGeometry(0.54, 1.18)),
    capsuleParts,
    doorLeftParts,
    doorRightParts,
    legUpperParts,
    footBodyParts,
  }
  return _podGeoTemplate
}

function getSharedPodGeos() {
  if (!_sharedPodShieldGeo) {
    _sharedPodShieldGeo = new T.CylinderGeometry(0.87, 0.87, 0.84, 24, 1, true, -0.82, 1.64)
    _sharedPodShieldGeo.userData.shared = true
  }
  if (!_sharedPodBowGeo) {
    const bowPts: T.Vector2[] = [
      new T.Vector2(0.01, -0.24),
      new T.Vector2(0.46, -0.17),
      new T.Vector2(0.84, 0.06),
      new T.Vector2(1.04, 0.46),
      new T.Vector2(1.13, 1.05),
      new T.Vector2(1.19, 1.68),
      new T.Vector2(1.24, 2.28),
    ]
    _sharedPodBowGeo = new T.LatheGeometry(bowPts, 24)
    _sharedPodBowGeo.computeVertexNormals()
    _sharedPodBowGeo.userData.shared = true
  }
  if (!_sharedPodPlumeGeo) {
    const plumePts: T.Vector2[] = [
      new T.Vector2(0.012, -2.15),
      new T.Vector2(0.055, -1.68),
      new T.Vector2(0.098, -1.12),
      new T.Vector2(0.125, -0.58),
      new T.Vector2(0.118, -0.18),
      new T.Vector2(0.082, 0.0),
    ]
    _sharedPodPlumeGeo = new T.LatheGeometry(plumePts, 14)
    _sharedPodPlumeGeo.computeVertexNormals()
    _sharedPodPlumeGeo.userData.shared = true
  }
  return {
    shieldGeo: _sharedPodShieldGeo,
    bowGeo: _sharedPodBowGeo,
    plumeGeo: _sharedPodPlumeGeo,
  }
}

export type OrbitalDropPodLeg = {
  hipPivot: T.Group
  footPivot: T.Group
}

/**
 * Aegis Mk-IV Two-Stage Reusable Orbital Insertion Drop Pod (friendly reinforcements).
 * Seated cleanly at y = 0 (height ~2.52m), facing +Z toward the threat vector:
 * - `plinthGroup`: Lower armored crash-anchor plinth with hex carbon-ceramic heat shield,
 *   twin folding emitter pylons, curved GLSL hard-light ballistic barricade, and IP-denial nanite-dissolve shader.
 * - `capsuleGroup`: Upper reusable aerospace ceramic-white & dark carbon stealth flight capsule with
 *   4 articulated hydraulic landing legs, split-clamshell armored blast doors, illuminated troop bay interior,
 *   molten-amber GLSL re-entry bow-shock, and 4 electric-cyan Mach-diamond vectored thrusters for retro & boost-back!
 */
export function orbitalDropPod(podIndex = 0) {
  const root = new T.Group()
  const tpl = getPodGeometryTemplate()

  // =========================================================================
  // 1. LOWER STAGE — TACTICAL HARD-LIGHT COVER PLINTH (stays anchored on LZ, then nanite-dissolves!)
  // =========================================================================
  const plinthGroup = group(root)
  const naniteUniforms: NaniteDissolveUniforms = {
    uDissolve: { value: 0 },
    uTime: { value: 0 },
    uBaseY: { value: 0 },
  }

  const heatTex = getPodHeatShieldTextures()
  const heatShieldMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: heatTex.map,
    emissive: new T.Color(0xff7a24),
    emissiveMap: heatTex.emissiveMap,
    emissiveIntensity: 0,
    roughness: 0.72,
    metalness: 0.18,
    envMapIntensity: 0.9,
  })
  applyNaniteDissolveShader(heatShieldMat, naniteUniforms)

  const plinthCarbonMat = new T.MeshStandardMaterial({
    color: 0x19212a,
    roughness: 0.48,
    metalness: 0.34,
    envMapIntensity: 1.05,
  })
  applyNaniteDissolveShader(plinthCarbonMat, naniteUniforms)

  const plinthCeramicMat = new T.MeshStandardMaterial({
    color: 0xdfe6ec,
    roughness: 0.36,
    metalness: 0.14,
    envMapIntensity: 1.15,
  })
  applyNaniteDissolveShader(plinthCeramicMat, naniteUniforms)

  const plinthTitaniumMat = new T.MeshStandardMaterial({
    color: 0x708190,
    roughness: 0.28,
    metalness: 0.86,
    envMapIntensity: 1.4,
  })
  applyNaniteDissolveShader(plinthTitaniumMat, naniteUniforms)

  const plinthBadgeMat = new T.MeshStandardMaterial({
    map: getPlinthBadgeTexture(),
    roughness: 0.42,
    metalness: 0.2,
    envMapIntensity: 1.0,
  })
  applyNaniteDissolveShader(plinthBadgeMat, naniteUniforms)

  // Charred hex-tiled carbon-ceramic ablative heat-shield collar (glows orange-hot after touchdown!)
  mesh(plinthGroup, tpl.heatCollarGeo, heatShieldMat, 0, 0.075, 0)
  // Heavy carbon crash-anchor plinth ring + titanium magnetic docking collar
  mesh(plinthGroup, tpl.plinthRingGeo, plinthCarbonMat, 0, 0.2, 0)
  mesh(plinthGroup, tpl.dockCollarGeo, plinthTitaniumMat, 0, 0.28, 0)

  // 4 ground-biting titanium anchor claws locking the plinth into the desert sand
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    const claw = mesh(plinthGroup, tpl.clawGeo, plinthTitaniumMat, Math.cos(a) * 0.74, 0.09, Math.sin(a) * 0.74)
    claw.rotation.y = -a
    claw.rotation.z = -0.34
  }

  // Front angled ceramic-white armored ballistic kick-plate facing enemy threat (+Z)
  const glacis = mesh(plinthGroup, tpl.glacisGeo, plinthCeramicMat, 0, 0.2, 0.56)
  glacis.rotation.x = -0.24
  const glacisCap = mesh(plinthGroup, tpl.glacisCapGeo, plinthCarbonMat, 0, 0.35, 0.51)
  glacisCap.rotation.x = -0.15
  // Front Aegis Barricade corporate nameplate
  const badge = mesh(plinthGroup, tpl.badgeGeo, plinthBadgeMat, 0, 0.19, 0.64)
  badge.castShadow = false
  badge.rotation.x = -0.24
  // Horizontal glowing cyan emitter bar along top of kick-plate
  const plinthEmitterMat = new T.MeshBasicMaterial({
    color: new T.Color(0x4cf4ff).multiplyScalar(2.6),
    transparent: true,
    opacity: 0.95,
    toneMapped: false,
  })
  const emitterBar = box(plinthGroup, plinthEmitterMat, 0, 0.34, 0.54, 1.06, 0.036, 0.05)
  emitterBar.castShadow = emitterBar.receiveShadow = false

  // Twin articulated Hard-Light Projector Pylons (folded tucked during drop, swing upright on capsule liftoff!)
  const makePylon = (side: -1 | 1) => {
    const pivot = group(plinthGroup, side * 0.64, 0.24, 0.24)
    // Main ceramic-white & titanium housing arm (length ~0.82m along +Y when upright)
    mesh(pivot, tpl.pylonBaseGeo, plinthCarbonMat, 0, 0.12, 0)
    mesh(pivot, tpl.pylonArmGeo, plinthCeramicMat, side * 0.02, 0.44, 0)
    mesh(pivot, tpl.pylonRailGeo, plinthTitaniumMat, side * -0.03, 0.48, 0.02)
    // Emitter tip cap
    mesh(pivot, tpl.pylonCapGeo, plinthCarbonMat, 0, 0.78, 0)
    // Inner glowing cyan hard-light projector lens bar
    const lens = box(pivot, plinthEmitterMat, -side * 0.058, 0.44, 0.02, 0.026, 0.62, 0.05)
    lens.castShadow = lens.receiveShadow = false
    return pivot
  }
  const pylonLeft = makePylon(-1)
  const pylonRight = makePylon(1)

  // Curved Aegis Hard-Light Tactical Ballistic Shield Arc (waist-high crouch cover, y = 0.22..1.06m!)
  const { shieldGeo, bowGeo, plumeGeo } = getSharedPodGeos()
  const shieldMat = createHardLightShieldMaterial()
  const shieldMesh = new T.Mesh(shieldGeo, shieldMat)
  shieldMesh.position.set(0, 0.64, -0.36)
  shieldMesh.castShadow = shieldMesh.receiveShadow = false
  shieldMesh.visible = false
  plinthGroup.add(shieldMesh)

  // Subtle top emitter glow sprite on plinth center when shield is active
  const plinthGlow = glow(plinthGroup, 0x4cf4ff, 0, 0.58, 0.46, 1.35)
  plinthGlow.visible = false

  // =========================================================================
  // 2. UPPER STAGE — REUSABLE AEROSPACE STEALTH CAPSULE (detaches & boosts back to orbit!)
  // =========================================================================
  const capsuleGroup = group(root)

  const capsuleBody = group(capsuleGroup)
  appendBakedTemplate(capsuleBody, tpl.capsuleParts)

  // Procedural Aegis corporate livery stencil panels (`AEGIS // 01..08`) on Left & Right ceramic flanks
  const panelMat = getAegisPodPanelMaterial(podIndex)
  for (const s of [-1, 1]) {
    const sideDecal = mesh(capsuleGroup, tpl.sideDecalGeo, panelMat, s * 0.59, 1.2, 0.14)
    sideDecal.castShadow = false
    sideDecal.rotation.order = 'ZYX'
    sideDecal.rotation.y = s * (Math.PI / 2)
    sideDecal.rotation.x = 0
    sideDecal.rotation.z = s * 0.075
  }

  // Twin Split-Clamshell Armored Blast Doors (hinged on left/right vertical frames so front exit stays 100% clear!)
  const doorLeftPivot = group(capsuleGroup, -0.38, 0.4, 0.5)
  const doorLeftBody = group(doorLeftPivot)
  appendBakedTemplate(doorLeftBody, tpl.doorLeftParts)

  const doorRightPivot = group(capsuleGroup, 0.38, 0.4, 0.5)
  const doorRightBody = group(doorRightPivot)
  appendBakedTemplate(doorRightBody, tpl.doorRightParts)

  // 4 Articulated Hydraulic Shock-Absorbing Landing Legs (stowed flush during plunge, snap out during retro, retract on boost-back!)
  const legs: OrbitalDropPodLeg[] = []
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    const legMount = group(capsuleGroup)
    legMount.rotation.y = -a
    const hipPivot = group(legMount, 0.57, 0.78, 0)
    const legUpper = group(hipPivot)
    appendBakedTemplate(legUpper, tpl.legUpperParts)

    const footPivot = group(hipPivot, 0, -0.82, 0)
    const footBody = group(footPivot)
    appendBakedTemplate(footBody, tpl.footBodyParts)
    legs.push({ hipPivot, footPivot })
  }

  // Top IFF cyan orbital transponder beacon + subtle interior bay spill glow
  const beaconGlow = glow(capsuleGroup, 0x4cf4ff, 0, 2.58, 0, 0.95)
  const cabinGlow = glow(capsuleGroup, 0x52f6ff, 0, 1.25, 0.38, 1.65)
  cabinGlow.visible = false

  // Custom GLSL Molten-Amber Atmospheric Re-Entry Bow-Shock Envelope (parabolic Lathe shell wrapping nose & lower hull!)
  const reentryMat = createDropPodPlasmaMaterial()
  const reentryShield = new T.Mesh(bowGeo, reentryMat)
  reentryShield.castShadow = reentryShield.receiveShadow = false
  reentryShield.visible = false
  capsuleGroup.add(reentryShield)

  // Custom GLSL Electric-Cyan Mach-Diamond Vectored Thruster Plumes (pivoted cleanly at nozzle exit y = 1.34!)
  const retroGroup = new T.Group()
  retroGroup.position.y = 1.34
  const thrusterMat = createDropPodThrusterMaterial()
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    const plume = new T.Mesh(plumeGeo, thrusterMat)
    // Pivot pinned directly at nozzle exit (ca * 0.65, 0, sa * 0.65), flaring cleanly OUTWARD away from hull!
    plume.position.set(ca * 0.65, 0, sa * 0.65)
    plume.rotation.z = ca * 0.22
    plume.rotation.x = -sa * 0.22
    plume.castShadow = plume.receiveShadow = false
    retroGroup.add(plume)
    glow(retroGroup, 0x8ef8ff, ca * 0.66, -0.06, sa * 0.66, 0.58)
  }
  const retroGlow = glow(retroGroup, 0x4ef2ff, 0, -1.25, 0, 2.0)
  retroGroup.visible = false
  capsuleGroup.add(retroGroup)

  const ownedMaterials: T.Material[] = [
    heatShieldMat,
    plinthCarbonMat,
    plinthCeramicMat,
    plinthTitaniumMat,
    plinthBadgeMat,
    plinthEmitterMat,
    shieldMat,
    reentryMat,
    thrusterMat,
  ]

  return {
    root,
    plinthGroup,
    capsuleGroup,
    pylonLeft,
    pylonRight,
    shieldMesh,
    shieldMat,
    plinthGlow,
    plinthEmitterMat,
    heatShieldMat,
    naniteUniforms,
    doorLeftPivot,
    doorRightPivot,
    legs,
    beaconGlow,
    cabinGlow,
    reentryShield,
    reentryMat,
    retroGroup,
    thrusterMat,
    retroGlow,
    ownedMaterials,
  }
}

/**
 * Heavy Armored Syndicate QRF Transport Gunship / Tiltrotor (enemy reinforcements).
 * Oriented nose-forward along -Z (matching valkyrieJet). Features twin shrouded tilt-rotors,
 * animated spinning blades + blur discs, crimson wingtip strobes, red cabin glow, ventral searchlight,
 * and deployable fast-ropes for hover insertion!
 */
export function qrfGunship() {
  const root = new T.Group()
  const hullDark = polymer(0x1b2026, 0.5, 0.3)
  const armorPlate = metal(0x2d343d, 0.4, 0.72, 1.2)
  const trimSteel = metal(0x4b5561, 0.34, 0.8, 1.3)
  const cockpitGlass = glass(0x3a1818, 0.88, 0.05, 2.0)
  const crimsonLit = gunshipCrimsonLit
  const cabinLit = gunshipCabinLit

  const chassis = group(root)
  // Heavy angular armored fuselage (-Z forward, +Z tail)
  box(chassis, hullDark, 0, 0.1, -0.35, 2.3, 1.85, 6.2, 0.16)
  // Sloped armored nose & cockpit brow
  box(chassis, armorPlate, 0, -0.18, -3.7, 1.9, 1.05, 1.75, 0.12).rotation.x = 0.2
  box(chassis, cockpitGlass, 0, 0.52, -3.15, 1.65, 0.72, 1.85, 0.14).rotation.x = 0.34
  // Chin EO/IR targeting pod & stub nose cannon
  cylinder(chassis, trimSteel, 0, -0.82, -3.75, 0.28, 0.38, 10)
  const gun = cylinder(chassis, trimSteel, 0, -0.88, -4.45, 0.065, 1.1, 8)
  gun.rotation.x = Math.PI / 2
  // Dorsal twin turbine cowlings & exhaust ports
  for (const s of [-1, 1]) {
    box(chassis, armorPlate, s * 0.72, 1.18, 0.25, 0.72, 0.62, 3.1, 0.08)
    const exh = cylinder(chassis, trimSteel, s * 0.72, 1.15, 1.95, 0.24, 0.5, 10, 0.2)
    exh.rotation.x = Math.PI / 2
    // Stub rotor wings & armored nacelles
    box(chassis, armorPlate, s * 2.55, 0.62, -0.4, 3.15, 0.34, 1.55, 0.05).rotation.z = s * -0.06
    box(chassis, hullDark, s * 4.15, 0.68, -0.4, 1.15, 1.05, 1.95, 0.1)
    // Open side troop-bay red interior lighting strips & landing skids
    box(chassis, cabinLit, s * 1.14, 0.02, 0.1, 0.06, 0.85, 2.2)
    box(chassis, trimSteel, s * 1.25, -1.08, -0.3, 0.12, 0.12, 4.2)
    box(chassis, trimSteel, s * 1.1, -0.82, -1.5, 0.1, 0.55, 0.12)
    box(chassis, trimSteel, s * 1.1, -0.82, 0.9, 0.1, 0.55, 0.12)
  }
  // Swept twin-boom armored tail & canted H-tail stabilizers
  box(chassis, hullDark, 0, 0.32, 4.25, 1.15, 0.92, 3.8, 0.08)
  box(chassis, armorPlate, 0, 0.72, 6.0, 3.9, 0.22, 1.05, 0.04)
  for (const s of [-1, 1]) {
    const vfin = box(chassis, armorPlate, s * 1.92, 1.12, 6.05, 0.18, 1.65, 1.25, 0.03)
    vfin.rotation.z = s * -0.18
    box(chassis, crimsonLit, s * 4.74, 0.68, -0.4, 0.14, 0.14, 0.28)
  }
  bake(chassis)

  // Twin animated spinning rotor assemblies on left & right nacelles
  const rotorBlurMat = new T.MeshBasicMaterial({
    color: 0x3b444e,
    transparent: true,
    opacity: 0.28,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
  })
  const rotorHubs: T.Group[] = []
  const bladeGeo = new T.BoxGeometry(5.6, 0.04, 0.28)
  const blurGeo = new T.RingGeometry(0.45, 2.85, 24)
  for (const s of [-1, 1]) {
    const hub = group(root, s * 4.15, 1.38, -0.4)
    const mast = cylinder(hub, trimSteel, 0, -0.14, 0, 0.16, 0.38, 10)
    mast.castShadow = false
    for (let b = 0; b < 3; b++) {
      const blade = new T.Mesh(bladeGeo, hullDark)
      blade.rotation.y = (b * Math.PI) / 3
      blade.castShadow = false
      hub.add(blade)
    }
    const disc = new T.Mesh(blurGeo, rotorBlurMat)
    disc.rotation.x = -Math.PI / 2
    disc.position.y = 0.02
    disc.castShadow = false
    hub.add(disc)
    rotorHubs.push(hub)
  }

  // Crimson wingtip strobes + ventral red searchlight cone
  const strobes = [
    glow(root, 0xff281c, -4.82, 0.68, -0.4, 2.2),
    glow(root, 0xff281c, 4.82, 0.68, -0.4, 2.2),
    glow(root, 0xff3c24, 0, 1.95, 6.05, 1.4),
  ]
  const searchlightMat = new T.MeshBasicMaterial({
    color: new T.Color(0xff2c1a).multiplyScalar(1.9),
    transparent: true,
    opacity: 0.18,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  const searchlight = new T.Mesh(new T.ConeGeometry(3.2, 10.5, 18, 1, true), searchlightMat)
  searchlight.position.set(0, -5.8, -1.1)
  searchlight.castShadow = searchlight.receiveShadow = false
  root.add(searchlight)

  // Deployable fast-ropes hanging from left & right troop bays during hover insertion
  const fastRopes = new T.Group()
  const ropeMat = polymer(0x282420, 0.88, 0.05)
  const ropeGeo = new T.CylinderGeometry(0.036, 0.036, 8.2, 6)
  for (const [rx, rz] of [
    [-1.22, -0.35],
    [1.22, -0.35],
    [-1.22, 0.55],
    [1.22, 0.55],
  ] as const) {
    const rope = new T.Mesh(ropeGeo, ropeMat)
    rope.position.set(rx, -4.2, rz)
    rope.castShadow = false
    fastRopes.add(rope)
  }
  fastRopes.visible = false
  root.add(fastRopes)

  return {
    root,
    rotorHubs,
    rotorBlurMat,
    strobes,
    searchlight,
    searchlightMat,
    fastRopes,
    ownedMaterials: [rotorBlurMat, searchlightMat] as T.Material[],
  }
}

/**
 * First-person left-hand tactical ordnance rig:
 * - M-67 Frag & M-99 High Explosive throwable grenades
 * - M-1000 Nova compact handheld Laser Designator & Drone Uplink (NEVER hand-thrown!)
 */
export function handGrenadeRig() {
  const root = new T.Group()
  const hand = gauntlet(root, false, 0xff7824)
  hand.position.set(0.015, -0.14, 0.09)
  hand.rotation.set(0.45, 0.32, 0.12)

  const mount = group(root, 0, 0, 0)
  const olive = polymer(0x3f4e36, 0.56, 0.18)
  const heBody = polymer(0x222830, 0.48, 0.34)
  const heOrange = polymer(0xee6418, 0.4, 0.16)
  const novaShell = metal(0x263240, 0.22, 0.88, 1.45)

  // 1. M-67 Fragmentation Grenade
  const frag = group(mount)
  cylinder(frag, olive, 0, 0, 0, 0.056, 0.115, 12)
  cylinder(frag, olive, 0, 0.062, 0, 0.036, 0.026, 10, 0.052)
  cylinder(frag, olive, 0, -0.062, 0, 0.052, 0.026, 10, 0.034)
  cylinder(frag, steel, 0, 0.082, 0, 0.022, 0.032, 10)
  // Safety spoon & pull ring
  box(frag, steel, 0.044, 0.028, 0, 0.014, 0.095, 0.022, 0.003).rotation.z = -0.18
  box(frag, amber, 0, 0.034, 0, 0.118, 0.014, 0.118, 0.002)
  bake(frag)
  const fragLedMat = lit(0xff4222, 2.4)
  mesh(frag, new T.TorusGeometry(0.057, 0.006, 6, 14), fragLedMat, 0, 0.042, 0).rotation.x = Math.PI / 2

  // 2. M-99 High Explosive Demolition Canister
  const he = group(mount)
  cylinder(he, heBody, 0, 0, 0, 0.062, 0.145, 8)
  cylinder(he, heOrange, 0, 0.028, 0, 0.066, 0.032, 8)
  cylinder(he, heOrange, 0, -0.032, 0, 0.066, 0.024, 8)
  cylinder(he, steel, 0, 0.088, 0, 0.032, 0.034, 8)
  box(he, steel, 0.056, 0.025, 0, 0.018, 0.115, 0.026, 0.004)
  bake(he)
  const heLedMat = lit(0xff8e1c, 2.8)
  mesh(he, new T.TorusGeometry(0.065, 0.008, 6, 14), heLedMat, 0, 0.056, 0).rotation.x = Math.PI / 2
  he.visible = false

  // 3. M-1000 Nova Handheld Tactical Laser Target Designator / Drone Uplink
  const nova = group(mount)
  box(nova, novaShell, 0, 0.01, -0.01, 0.072, 0.058, 0.165, 0.008)
  box(nova, heBody, 0, -0.012, 0.01, 0.056, 0.048, 0.12, 0.006)
  // Front laser aperture shroud pointing forward (-Z)
  const lensShroud = cylinder(nova, steel, 0, 0.014, -0.1, 0.022, 0.046, 12)
  lensShroud.rotation.x = Math.PI / 2
  // Compact tactical drone-uplink antenna mast
  cylinder(nova, steel, -0.028, 0.072, 0.04, 0.004, 0.095, 8)
  bake(nova)
  const novaCoreMat = lit(0x66f4ff, 3.0)
  // Top uplink status bar + front laser emitter diode
  box(nova, novaCoreMat, 0, 0.041, -0.005, 0.048, 0.007, 0.065)
  const emitter = cylinder(nova, novaCoreMat, 0, 0.014, -0.124, 0.012, 0.006, 12)
  emitter.rotation.x = Math.PI / 2
  const novaGlow = glow(nova, 0x62f4ff, 0, 0.014, -0.132, 0.22, true)
  nova.visible = false

  root.visible = false
  return { root, mount, frag, he, nova, fragLedMat, heLedMat, novaCoreMat, novaGlow }
}
