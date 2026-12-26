import * as T from 'three'
import { bake, box, cylinder, fabric, glass, group, metal, polymer, skinMat, type Paint } from './art'
import { VITAL_CORE_CENTER } from './anatomy'
import { muzzleFlashSprite, type HumanoidRig } from './models'

export type SoldierRole = 'rifleman' | 'recon' | 'heavy' | 'medic' | 'marksman' | 'grenadier'
export type SquadPreset = 'mixed' | SoldierRole

export type RoleSpec = {
  role: SoldierRole
  label: string
  plateMax: number
  helmetMax: number
  // Minimum weapon armorPen that punches straight through intact chest armor plate into heart vitals
  platePenThreshold: number
  speedMul: number
  fireCooldown: [number, number]
  shotSpeed: number
  shotDamage: number
  burst: number
  magSize: number
  reloadTime: number
  suppressResist: number // 0..1 multiplier on incoming near-miss suppression
  accuracySpread: number // base angular spread (rad) when planted
}

export const ROLES: Record<SoldierRole, RoleSpec> = {
  rifleman: {
    role: 'rifleman',
    label: 'INFANTRY RIFLEMAN',
    plateMax: 50,
    helmetMax: 0,
    platePenThreshold: 0.85,
    speedMul: 1,
    fireCooldown: [1.55, 1.15],
    shotSpeed: 16,
    shotDamage: 13,
    burst: 2,
    magSize: 18,
    reloadTime: 1.65,
    suppressResist: 0.85,
    accuracySpread: 0.014,
  },
  recon: {
    role: 'recon',
    label: 'RECON SCOUT',
    plateMax: 0,
    helmetMax: 0,
    platePenThreshold: 0,
    speedMul: 1.28,
    fireCooldown: [1.2, 0.9],
    shotSpeed: 16,
    shotDamage: 10,
    burst: 3,
    magSize: 24,
    reloadTime: 1.45,
    suppressResist: 0.9,
    accuracySpread: 0.02,
  },
  heavy: {
    role: 'heavy',
    label: 'HEAVY BREACHER',
    plateMax: 95,
    helmetMax: 45,
    // Level IV ceramic plate stops 5.56mm (0.9) and distant buckshot until shattered; .50 BMG (1.9) & close 12ga blasts punch through!
    platePenThreshold: 1.2,
    speedMul: 0.85,
    fireCooldown: [1.85, 1.15],
    shotSpeed: 15,
    shotDamage: 15,
    burst: 3,
    magSize: 30,
    reloadTime: 2.15,
    suppressResist: 0.25,
    accuracySpread: 0.022,
  },
  medic: {
    role: 'medic',
    label: 'FIELD MEDIC',
    plateMax: 35,
    helmetMax: 0,
    platePenThreshold: 0.85,
    speedMul: 1.06,
    fireCooldown: [1.65, 1.1],
    shotSpeed: 16,
    shotDamage: 12,
    burst: 2,
    magSize: 16,
    reloadTime: 1.65,
    suppressResist: 1.0,
    accuracySpread: 0.016,
  },
  marksman: {
    role: 'marksman',
    label: 'DESIGNATED MARKSMAN',
    plateMax: 35,
    helmetMax: 0,
    platePenThreshold: 0.85,
    speedMul: 0.92,
    fireCooldown: [2.25, 1.15],
    shotSpeed: 34,
    shotDamage: 22,
    burst: 1,
    magSize: 5,
    reloadTime: 1.95,
    suppressResist: 1.05,
    accuracySpread: 0.004,
  },
  grenadier: {
    role: 'grenadier',
    label: 'ASSAULT GRENADIER',
    plateMax: 70,
    helmetMax: 0,
    platePenThreshold: 1.15,
    speedMul: 0.96,
    fireCooldown: [1.65, 1.05],
    shotSpeed: 15,
    shotDamage: 14,
    burst: 2,
    magSize: 16,
    reloadTime: 1.75,
    suppressResist: 0.65,
    accuracySpread: 0.018,
  },
}

export const ROLE_ORDER: SoldierRole[] = ['rifleman', 'recon', 'heavy', 'medic', 'marksman', 'grenadier']

export type SoldierRig = HumanoidRig & {
  role: SoldierRole
  variant: number
  armX: number
  pelvis: T.Group
  forearms: [T.Group, T.Group]
  shins: [T.Group, T.Group]
  headgear: T.Group
  plateIntact: T.Group
  plateDamaged: T.Group
  weaponMount: T.Group
  weapon: T.Group
  muzzle: T.Object3D
  muzzleFlash: T.Sprite
}

const skinTones = [0xdba784, 0xc48b66, 0x8f5d3e, 0xe4b897, 0xa8714e]
const hairTones = [0x241c17, 0x3b2a1e, 0x181615, 0x4f3b28, 0x2a211b]

// Calibrated PBR tactical soldier materials (matte ripstop cloth, satin ceramic plates, metallic firearms & reflective optics)
const gunDark = polymer(0x1b2026, 0.56, 0.2),
  gunMetal = metal(0x343e48, 0.36, 0.78),
  gunEdge = metal(0x5a6670, 0.32, 0.84),
  bootCol = polymer(0x23201d, 0.64, 0.06),
  gloveCol = polymer(0x25282c, 0.7, 0.05),
  strapCol = fabric(0x2b2924, 0.88),
  lensMat = glass(0x131d26, 0.96, 0.05, 1.9),
  amberLens = glass(0x88561e, 0.94, 0.06, 1.8),
  nvgLens = glass(0x224a5e, 0.96, 0.04, 2.0),
  whiteCloth = fabric(0xe4e0d5, 0.9),
  medRed = fabric(0xc62922, 0.86),
  brass = metal(0xc29848, 0.26, 0.88),
  meatDark = polymer(0x4b070b, 0.24, 0.04),
  meatBright = polymer(0xa81116, 0.18, 0.04),
  boneCol = polymer(0xe6dcc5, 0.45, 0.02)

const vitalHeadGeo = new T.BoxGeometry(0.36, 0.38, 0.36)
vitalHeadGeo.userData.shared = true
const vitalHeartGeo = new T.OctahedronGeometry(0.115, 0)
vitalHeartGeo.userData.shared = true
const vitalGraceGeo = new T.RingGeometry(0.86, 1.0, 28)
vitalGraceGeo.userData.shared = true

function markSharedGeos(root: T.Object3D) {
  root.traverse((o) => {
    if (o instanceof T.Mesh) o.geometry.userData.shared = true
  })
}

function bakeShared(root: T.Group) {
  bake(root)
  markSharedGeos(root)
  return root
}

function bindDefaultMats(grp: T.Object3D) {
  grp.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.defaultMat = o.material
  })
}

function tube(p: T.Object3D, color: Paint, z: number, r: number, l: number, x = 0, y = 0) {
  return cylinder(p, color, x, y, z, r, l, 10).rotateX(Math.PI / 2)
}

function makeStumpTemplate(
  x: number,
  y: number,
  z: number,
  r: number,
  dir: 'up' | 'down' | 'side',
  sideSign = 1,
) {
  const g = new T.Group()
  g.position.set(x, y, z)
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
  bakeShared(g)
  g.visible = false
  return g
}

export function restoreStumpMaterials(rig: SoldierRig) {
  const restore = (grp: T.Object3D) => {
    grp.traverse((o) => {
      if (o instanceof T.Mesh && o.userData.defaultMat) {
        o.material = o.userData.defaultMat
      }
    })
  }
  restore(rig.stumps.head)
  restore(rig.stumps.armR)
  restore(rig.stumps.armL)
  restore(rig.stumps.legR)
  restore(rig.stumps.legL)
  restore(rig.openChest)
}

export function soldierPalette(role: SoldierRole, variant = 0) {
  const skin = skinTones[variant % skinTones.length]
  switch (role) {
    case 'rifleman':
      return {
        skin,
        shirt: variant % 2 ? 0x4d5940 : 0x556047,
        pants: variant % 2 ? 0x8f7c5e : 0x7a6a50,
        vest: 0x7c694d,
        plate: 0x525849,
        helmet: 0x45503b,
        trim: 0x32392d,
        pad: 0x2d302b,
      }
    case 'recon':
      return {
        skin,
        shirt: 0xba9e76,
        pants: 0x52594a,
        vest: 0x6c5a43,
        plate: 0x6c5a43,
        helmet: 0xa68c64,
        trim: 0x806a4c,
        pad: 0x33352f,
      }
    case 'heavy':
      return {
        skin,
        shirt: 0x333b42,
        pants: 0x2a3036,
        vest: 0x22272c,
        plate: 0x3e474f,
        helmet: 0x282f36,
        trim: 0x4f5a63,
        pad: 0x1d2126,
      }
    case 'medic':
      return {
        skin,
        shirt: 0xa48e6a,
        pants: 0x6c5e47,
        vest: 0x4b5742,
        plate: 0x414d39,
        helmet: 0x4e5942,
        trim: 0x384130,
        pad: 0x2e312b,
      }
    case 'marksman':
      return {
        skin,
        shirt: 0x8d7a5c,
        pants: 0x685c48,
        vest: 0x5c5340,
        plate: 0x4e4838,
        helmet: 0x7b6c4e,
        trim: 0x4a553d,
        pad: 0x2f2d27,
      }
    case 'grenadier':
      return {
        skin,
        shirt: 0x5d5749,
        pants: 0x49533f,
        vest: 0x8b7454,
        plate: 0x685942,
        helmet: 0x9c8663,
        trim: 0x3b4036,
        pad: 0x272a25,
      }
  }
}

function buildWeaponTemplate(role: SoldierRole) {
  const w = new T.Group()
  const barrelLen = role === 'marksman' ? 0.52 : role === 'recon' ? 0.24 : role === 'heavy' ? 0.36 : 0.34
  const zMuzzle = role === 'marksman' ? 0.86 : role === 'recon' ? 0.56 : role === 'heavy' ? 0.68 : 0.66
  box(w, gunDark, 0, 0.01, -0.18, 0.044, 0.095, 0.22, 0.008)
  box(w, gunMetal, 0, 0.03, 0.08, 0.056, 0.088, 0.32, 0.009)
  box(w, gunDark, 0, -0.055, -0.02, 0.038, 0.11, 0.052, 0.006).rotation.x = 0.26
  box(
    w,
    role === 'marksman' ? polymer(0x6c5e47, 0.62) : gunDark,
    0,
    0.036,
    0.24 + barrelLen * 0.3,
    0.05,
    0.064,
    barrelLen * 0.72,
    0.007,
  )
  tube(w, gunMetal, 0.24 + barrelLen * 0.72, role === 'recon' ? 0.02 : 0.014, barrelLen * 0.55, 0, 0.042)
  if (role === 'recon') {
    tube(w, gunDark, zMuzzle - 0.07, 0.024, 0.17, 0, 0.042)
    box(w, gunDark, 0, -0.02, 0.33, 0.028, 0.085, 0.03, 0.005)
    box(w, gunMetal, 0, -0.07, 0.14, 0.03, 0.15, 0.038, 0.005).rotation.x = -0.12
  } else if (role === 'heavy') {
    cylinder(w, gunDark, 0, -0.065, 0.16, 0.072, 0.068, 12).rotation.x = Math.PI / 2
    box(w, gunEdge, 0, 0.078, 0.24, 0.036, 0.022, 0.34)
    box(w, gunDark, 0, 0.096, 0.12, 0.044, 0.046, 0.09, 0.005)
  } else if (role === 'marksman') {
    box(w, gunDark, 0, -0.055, 0.15, 0.034, 0.12, 0.068, 0.005)
    tube(w, gunDark, 0.12, 0.024, 0.26, 0, 0.112)
    tube(w, gunEdge, 0.24, 0.03, 0.055, 0, 0.112)
    box(w, gunMetal, 0, 0.082, 0.06, 0.022, 0.034, 0.022)
    box(w, gunMetal, 0, 0.082, 0.17, 0.022, 0.034, 0.022)
    for (const s of [-1, 1]) box(w, gunDark, s * 0.034, 0.008, 0.44, 0.014, 0.018, 0.2)
  } else if (role === 'grenadier') {
    box(w, gunDark, 0, -0.068, 0.14, 0.036, 0.145, 0.064, 0.006).rotation.x = -0.15
    tube(w, gunDark, 0.36, 0.025, 0.28, 0, -0.004)
    box(w, gunEdge, 0, 0.082, 0.11, 0.044, 0.044, 0.09, 0.006)
    box(w, brass, 0, -0.004, 0.24, 0.04, 0.036, 0.052, 0.005)
  } else {
    box(w, gunDark, 0, -0.068, 0.16, 0.034, 0.145, 0.062, 0.006).rotation.x = -0.16
    box(w, gunEdge, 0, 0.082, 0.11, 0.042, 0.042, 0.086, 0.006)
    box(w, gunDark, 0, 0.074, 0.47, 0.016, 0.036, 0.024)
  }
  bakeShared(w)
  return { weapon: w, zMuzzle }
}

function buildHeadgear(role: SoldierRole, pal: ReturnType<typeof soldierPalette>) {
  const hg = new T.Group()
  const helmetMat =
    role === 'recon' || role === 'medic' ? fabric(pal.helmet, 0.9) : polymer(pal.helmet, 0.56, 0.1)
  const trimMat = polymer(pal.trim, 0.62, 0.12)
  if (role === 'rifleman') {
    box(hg, helmetMat, 0, 0.23, 0.015, 0.28, 0.155, 0.295, 0.056)
    box(hg, helmetMat, 0, 0.17, -0.026, 0.278, 0.096, 0.22, 0.024)
    box(hg, trimMat, 0, 0.245, 0.156, 0.062, 0.062, 0.03, 0.006)
    for (const s of [-1, 1]) {
      box(hg, strapCol, s * 0.142, 0.185, 0.025, 0.02, 0.038, 0.145, 0.004)
      box(hg, strapCol, s * 0.12, 0.095, 0.035, 0.014, 0.115, 0.018)
    }
    box(hg, strapCol, 0, 0.224, 0.148, 0.23, 0.058, 0.046, 0.01)
    box(hg, lensMat, 0, 0.224, 0.168, 0.195, 0.04, 0.018, 0.006)
    box(hg, strapCol, 0, 0.216, 0.015, 0.288, 0.03, 0.295)
  } else if (role === 'recon') {
    cylinder(hg, helmetMat, 0, 0.226, 0.02, 0.22, 0.02, 12, 0.212)
    cylinder(hg, helmetMat, 0, 0.274, 0.016, 0.132, 0.092, 12, 0.118)
    cylinder(hg, trimMat, 0, 0.244, 0.016, 0.136, 0.026, 12, 0.135)
    for (const s of [-1, 1])
      box(hg, trimMat, s * 0.175, 0.238, 0.02, 0.064, 0.02, 0.092, 0.004).rotation.z = -s * 0.35
  } else if (role === 'heavy') {
    box(hg, helmetMat, 0, 0.236, 0.014, 0.3, 0.17, 0.312, 0.056)
    box(hg, helmetMat, 0, 0.165, -0.024, 0.298, 0.118, 0.232, 0.026)
    box(hg, trimMat, 0, 0.27, 0.164, 0.075, 0.068, 0.046, 0.008)
    for (const s of [-1, 1]) {
      const nvg = group(hg, s * 0.038, 0.324, 0.166)
      nvg.rotation.x = -0.68
      tube(nvg, gunDark, 0.02, 0.022, 0.094)
      tube(nvg, nvgLens, 0.068, 0.017, 0.014)
      box(hg, trimMat, s * 0.152, 0.19, 0.025, 0.024, 0.052, 0.16, 0.006)
    }
    box(hg, gunDark, 0, 0.196, 0.168, 0.238, 0.04, 0.04, 0.006)
  } else if (role === 'medic') {
    box(hg, helmetMat, 0, 0.242, 0.012, 0.252, 0.118, 0.262, 0.046)
    box(hg, helmetMat, 0, 0.194, 0.168, 0.21, 0.022, 0.135, 0.008).rotation.x = 0.12
    box(hg, whiteCloth, 0, 0.244, 0.142, 0.058, 0.05, 0.014)
    box(hg, medRed, 0, 0.244, 0.15, 0.036, 0.013, 0.006)
    box(hg, medRed, 0, 0.244, 0.15, 0.013, 0.036, 0.006)
  } else if (role === 'grenadier') {
    box(hg, helmetMat, 0, 0.234, 0.015, 0.286, 0.16, 0.3, 0.056)
    box(hg, helmetMat, 0, 0.17, -0.026, 0.284, 0.098, 0.228, 0.024)
    box(hg, strapCol, 0, 0.222, 0.155, 0.236, 0.06, 0.046, 0.01)
    box(hg, amberLens, 0, 0.222, 0.172, 0.204, 0.042, 0.018, 0.006)
    box(hg, trimMat, 0, 0.246, -0.118, 0.134, 0.072, 0.046, 0.008)
  } else {
    box(hg, helmetMat, 0, 0.23, 0.014, 0.276, 0.152, 0.292, 0.052)
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05
      box(
        hg,
        i % 2 ? fabric(pal.trim, 0.94) : fabric(0x9b8a64, 0.94),
        Math.sin(a) * 0.118,
        0.244 + (i % 2) * 0.028,
        0.014 + Math.cos(a) * 0.128,
        0.076,
        0.038,
        0.072,
        0.008,
      ).rotation.set(0.2 * ((i % 3) - 1), a, 0.25)
    }
    box(hg, strapCol, 0, 0.208, 0.01, 0.284, 0.026, 0.3)
  }
  return bakeShared(hg)
}

type SoldierTemplate = {
  armX: number
  zMuzzle: number
  pelvis: T.Group
  torso: T.Group
  plateIntact: T.Group
  plateDamaged: T.Group
  headMesh: T.Group
  headgear: T.Group
  openChest: T.Group
  stumps: {
    head: T.Group
    armR: T.Group
    armL: T.Group
    legR: T.Group
    legL: T.Group
  }
  weapon: T.Group
  legs: [T.Group, T.Group]
  shins: [T.Group, T.Group]
  arms: [T.Group, T.Group]
  forearms: [T.Group, T.Group]
  leftBlaster: T.Group
}

const soldierTemplates = new Map<string, SoldierTemplate>()

function buildSoldierTemplate(role: SoldierRole, variant: number): SoldierTemplate {
  const pal = soldierPalette(role, variant)
  const skin = skinMat(pal.skin)
  const hair = fabric(hairTones[(variant * 2 + (role === 'recon' ? 1 : 0)) % hairTones.length], 0.88)
  const shirtMat = fabric(pal.shirt, 0.92)
  const pantsMat = fabric(pal.pants, 0.92)
  const vestMat = fabric(pal.vest, 0.84)
  const plateMat = polymer(pal.plate, 0.44, 0.16)
  const trimMat = fabric(pal.trim, 0.86)
  const padMat = polymer(pal.pad, 0.62, 0.08)

  const heavyScale = role === 'heavy' ? 1.09 : role === 'recon' ? 0.96 : 1
  const armX = role === 'heavy' ? 0.385 : 0.361

  // Articulated pelvis (hips, combat belt, groin guard) — separate rigid body in ragdoll!
  const pelvis = new T.Group()
  pelvis.position.set(0, 0.965, 0)
  box(pelvis, pantsMat, 0, 0, 0, 0.44 * heavyScale, 0.185, 0.29 * heavyScale, 0.04)
  box(pelvis, strapCol, 0, 0.075, 0, 0.455 * heavyScale, 0.052, 0.305 * heavyScale, 0.008)
  box(pelvis, gunEdge, 0, 0.075, 0.158 * heavyScale, 0.072, 0.056, 0.022, 0.004)
  for (const s of [-1, 1]) {
    box(pelvis, vestMat, s * 0.228 * heavyScale, 0.06, 0.02, 0.054, 0.105, 0.11, 0.01)
  }
  if (role === 'heavy') {
    box(pelvis, plateMat, 0, -0.07, 0.152, 0.225, 0.16, 0.048, 0.014)
  }
  bakeShared(pelvis)

  // Upper Torso (abdomen + upper chest + collar + pack)
  const torso = new T.Group()

  // Abdomen + lower vest / pouches
  box(torso, shirtMat, 0, 0.095, 0, 0.415 * heavyScale, 0.265, 0.275 * heavyScale, 0.042)
  if (role === 'recon') {
    for (let i = -1; i <= 1; i++) {
      box(torso, vestMat, i * 0.102, 0.075, 0.148, 0.078, 0.13, 0.052, 0.008)
    }
    box(torso, strapCol, 0, 0.088, 0, 0.43, 0.046, 0.285)
  } else {
    box(torso, vestMat, 0, 0.088, 0, 0.438 * heavyScale, 0.21, 0.295 * heavyScale, 0.026)
    for (let i = -1; i <= 1; i++) {
      box(torso, trimMat, i * 0.102, 0.07, 0.162 * heavyScale, 0.078, 0.13, 0.052, 0.008)
      box(torso, strapCol, i * 0.102, 0.09, 0.186 * heavyScale, 0.05, 0.024, 0.014)
    }
  }

  // Upper chest & shoulders
  box(torso, shirtMat, 0, 0.305, 0, 0.515 * heavyScale, 0.315, 0.305 * heavyScale, 0.048)
  for (const s of [-1, 1]) {
    box(torso, vestMat, s * 0.155, 0.425, 0, 0.095, 0.12, 0.325 * heavyScale, 0.016)
  }
  // Collar / shemagh / throat armor + neck base
  if (role === 'recon' || role === 'marksman') {
    box(
      torso,
      fabric(role === 'recon' ? 0xc8b28c : 0x6f7354, 0.94),
      0,
      0.455,
      0.014,
      0.25,
      0.092,
      0.245,
      0.034,
    )
    box(
      torso,
      fabric(role === 'recon' ? 0xa9926c : 0x565b41, 0.94),
      0,
      0.395,
      0.13,
      0.2,
      0.105,
      0.072,
      0.026,
    ).rotation.x = 0.28
  } else if (role === 'heavy') {
    box(torso, plateMat, 0, 0.458, 0.01, 0.285, 0.105, 0.265, 0.024)
  } else {
    box(torso, shirtMat, 0, 0.452, 0, 0.22, 0.068, 0.215, 0.022)
  }
  cylinder(torso, skin, 0, 0.49, 0.01, 0.075, 0.11, 10, 0.07)

  // Rear pack / class silhouette detail
  if (role === 'medic') {
    box(torso, vestMat, 0, 0.26, -0.23, 0.35, 0.41, 0.175, 0.03)
    box(torso, whiteCloth, 0, 0.295, -0.32, 0.185, 0.17, 0.018, 0.004)
    box(torso, medRed, 0, 0.295, -0.332, 0.122, 0.038, 0.008)
    box(torso, medRed, 0, 0.295, -0.332, 0.038, 0.122, 0.008)
    cylinder(torso, gunDark, 0.14, 0.58, -0.22, 0.008, 0.36, 6)
  } else if (role === 'heavy') {
    box(torso, vestMat, 0, 0.27, -0.255, 0.4, 0.45, 0.2, 0.03)
    box(torso, trimMat, 0, 0.39, -0.36, 0.275, 0.135, 0.04, 0.008)
    cylinder(torso, gunDark, -0.155, 0.62, -0.24, 0.01, 0.38, 6)
  } else if (role === 'marksman') {
    box(torso, vestMat, 0, 0.255, -0.21, 0.295, 0.365, 0.145, 0.026)
    box(torso, trimMat, 0, 0.41, -0.15, 0.51, 0.105, 0.21, 0.024).rotation.x = -0.22
    box(torso, fabric(0xa8956e, 0.94), 0, 0.46, -0.215, 0.275, 0.085, 0.098, 0.024)
  } else if (role === 'recon') {
    box(torso, vestMat, 0, 0.245, -0.2, 0.265, 0.32, 0.132, 0.024)
    cylinder(torso, gunDark, 0.12, 0.56, -0.2, 0.007, 0.4, 6)
  } else {
    box(torso, vestMat, 0, 0.26, -0.22, 0.32, 0.38, 0.158, 0.028)
    box(torso, gunDark, -0.155, 0.38, 0.17, 0.05, 0.1, 0.038, 0.006)
  }
  bakeShared(torso)

  // Ballistic Armor Plate (intact vs jagged fractured Kevlar backing)
  const plateIntact = new T.Group()
  const plateDamaged = new T.Group()
  plateDamaged.visible = false
  if (ROLES[role].plateMax > 0) {
    const pw = (role === 'heavy' ? 0.41 : 0.355) * heavyScale
    const ph = role === 'heavy' ? 0.34 : 0.3
    const pd = role === 'heavy' ? 0.058 : 0.042
    const pz = 0.16 * heavyScale
    box(plateIntact, plateMat, 0, 0.295, pz, pw, ph, pd, 0.016)
    box(plateIntact, vestMat, 0, 0.375, pz + pd * 0.45, pw * 0.54, 0.075, 0.024, 0.006)
    box(plateIntact, plateMat, 0, 0.295, -pz, pw * 0.94, ph * 0.94, pd * 0.8, 0.012)
    if (role === 'heavy') {
      box(plateIntact, metal(0x56626c, 0.36, 0.72), 0, 0.295, pz + 0.03, pw * 0.82, 0.165, 0.026, 0.008)
      box(plateIntact, polymer(0xd9842b, 0.48), 0.098, 0.39, pz + pd * 0.56, 0.074, 0.028, 0.008)
      for (const s of [-1, 1]) box(plateIntact, plateMat, s * 0.255, 0.24, 0, 0.052, 0.22, 0.25, 0.01)
    } else if (role === 'grenadier') {
      for (let i = -2; i <= 2; i++) {
        cylinder(plateIntact, metal(0x3b4436, 0.42, 0.55), i * 0.064, 0.3, pz + pd * 0.58, 0.02, 0.082, 8)
        cylinder(plateIntact, brass, i * 0.064, 0.35, pz + pd * 0.58, 0.019, 0.028, 8, 0.012)
      }
    } else if (role === 'medic') {
      box(plateIntact, whiteCloth, 0.09, 0.375, pz + pd * 0.56, 0.062, 0.058, 0.008)
      box(plateIntact, medRed, 0.09, 0.375, pz + pd * 0.62, 0.042, 0.014, 0.005)
      box(plateIntact, medRed, 0.09, 0.375, pz + pd * 0.62, 0.014, 0.042, 0.005)
    } else if (role === 'rifleman') {
      box(plateIntact, fabric(0xd89f43, 0.85), 0.086, 0.375, pz + pd * 0.56, 0.064, 0.034, 0.008)
    }
    bakeShared(plateIntact)

    const kevlar = fabric(0x222426, 0.92)
    const crack = polymer(0x141416, 0.85)
    box(plateDamaged, kevlar, 0, 0.295, pz - 0.008, pw * 0.94, ph * 0.94, pd * 0.65, 0.01)
    box(
      plateDamaged,
      plateMat,
      -pw * 0.25,
      0.37,
      pz + 0.002,
      pw * 0.42,
      ph * 0.36,
      pd * 0.72,
      0.008,
    ).rotation.z = 0.08
    box(
      plateDamaged,
      plateMat,
      pw * 0.24,
      0.225,
      pz + 0.002,
      pw * 0.4,
      ph * 0.38,
      pd * 0.72,
      0.008,
    ).rotation.z = -0.1
    box(plateDamaged, crack, -0.022, 0.315, pz + pd * 0.32, 0.135, 0.018, 0.012).rotation.z = 0.62
    box(plateDamaged, crack, 0.036, 0.27, pz + pd * 0.32, 0.125, 0.016, 0.012).rotation.z = -0.78
    bakeShared(plateDamaged)
  }

  // Separate articulated HEAD mesh — severable / poppable!
  const headMesh = new T.Group()
  const masked = role === 'heavy'
  const maskMat = fabric(0x22272d, 0.9)
  const maskLower = fabric(0x1c2126, 0.9)
  box(headMesh, masked ? maskMat : skin, 0, 0.17, 0.02, 0.235, 0.195, 0.245, 0.052)
  box(headMesh, masked ? maskLower : skin, 0, 0.082, 0.04, 0.18, 0.112, 0.195, 0.036)
  if (masked) {
    box(headMesh, skin, 0, 0.168, 0.135, 0.165, 0.062, 0.026, 0.008)
  } else {
    for (const s of [-1, 1]) box(headMesh, skin, s * 0.12, 0.152, 0.008, 0.032, 0.072, 0.048, 0.008)
    box(headMesh, skin, 0, 0.145, 0.145, 0.034, 0.052, 0.038, 0.01)
    box(headMesh, hair, 0, 0.208, -0.038, 0.238, 0.132, 0.15, 0.028)
    if (variant % 3 === 1 && role !== 'recon') {
      box(headMesh, hair, 0, 0.072, 0.05, 0.182, 0.082, 0.185, 0.024)
    }
  }
  for (const s of [-1, 1]) {
    box(headMesh, hair, s * 0.048, 0.19, 0.14, 0.052, 0.016, 0.014)
    box(headMesh, polymer(0x171413, 0.2), s * 0.046, 0.166, 0.138, 0.03, 0.022, 0.012)
  }
  if (role === 'recon' || role === 'marksman' || (role === 'rifleman' && variant % 2 === 1)) {
    box(headMesh, strapCol, 0, 0.168, 0.144, 0.21, 0.018, 0.02)
    for (const s of [-1, 1]) {
      box(headMesh, lensMat, s * 0.052, 0.164, 0.15, 0.078, 0.042, 0.016, 0.005)
      box(headMesh, strapCol, s * 0.112, 0.168, 0.07, 0.014, 0.018, 0.142)
    }
  } else if (role === 'heavy') {
    box(headMesh, strapCol, 0, 0.168, 0.146, 0.224, 0.066, 0.042, 0.01)
    box(headMesh, nvgLens, 0, 0.168, 0.166, 0.192, 0.046, 0.016, 0.005)
  }
  if (role === 'recon' || role === 'medic') {
    for (const s of [-1, 1]) {
      box(headMesh, gunDark, s * 0.135, 0.156, 0.008, 0.042, 0.088, 0.074, 0.014)
    }
    box(headMesh, gunDark, 0.09, 0.108, 0.106, 0.014, 0.014, 0.136).rotation.y = -0.52
  }
  bakeShared(headMesh)

  const headgear = buildHeadgear(role, pal)

  const openChest = new T.Group()
  openChest.position.set(0, 0.29, 0.175)
  box(openChest, meatDark, 0, 0, 0.01, 0.25, 0.23, 0.14, 0.02)
  box(openChest, meatBright, 0, 0, 0.06, 0.18, 0.16, 0.07, 0.015)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      box(openChest, boneCol, s * 0.092, -0.055 + i * 0.056, 0.085, 0.072, 0.018, 0.025).rotation.z = s * 0.25
    }
  }
  bakeShared(openChest)
  openChest.visible = false

  const stumps = {
    head: makeStumpTemplate(0, 0.5, 0, 0.105, 'up'),
    armR: makeStumpTemplate(-0.28, 0.36, 0, 0.09, 'side', -1),
    armL: makeStumpTemplate(0.28, 0.36, 0, 0.09, 'side', 1),
    legR: makeStumpTemplate(-0.154, -0.065, 0, 0.105, 'down'),
    legL: makeStumpTemplate(0.154, -0.065, 0, 0.105, 'down'),
  }

  const { weapon, zMuzzle } = buildWeaponTemplate(role)

  // Legs (s = -1 right leg, s = +1 left leg) — articulated thigh + knee-hinged shin!
  const legs: T.Group[] = []
  const shins: T.Group[] = []
  for (const s of [-1, 1]) {
    const leg = new T.Group()
    leg.position.set(s * 0.154, 0.922, 0)
    leg.rotation.z = s * 0.085
    box(leg, pantsMat, 0, -0.22, 0.008, 0.185 * heavyScale, 0.45, 0.198 * heavyScale, 0.04)
    box(leg, pantsMat, s * 0.082 * heavyScale, -0.23, 0.012, 0.044, 0.145, 0.135, 0.012)
    if (s === -1) {
      box(leg, strapCol, 0, -0.165, 0.008, 0.194 * heavyScale, 0.034, 0.208 * heavyScale)
      box(leg, gunDark, -0.098 * heavyScale, -0.185, 0.022, 0.052, 0.155, 0.105, 0.012)
    } else if (role === 'medic') {
      box(leg, vestMat, 0.095, -0.18, 0.012, 0.056, 0.145, 0.125, 0.012)
      box(leg, medRed, 0.124, -0.18, 0.012, 0.008, 0.038, 0.015)
      box(leg, medRed, 0.124, -0.18, 0.012, 0.008, 0.015, 0.038)
    }
    bakeShared(leg)

    const shin = new T.Group()
    shin.position.set(0, -0.45, 0)
    box(shin, padMat, 0, 0, 0.088 * heavyScale, 0.132, 0.13, 0.06, 0.024)
    box(shin, pantsMat, 0, -0.16, 0.004, 0.155 * heavyScale, 0.35, 0.164 * heavyScale, 0.034)
    if (role === 'heavy') {
      box(shin, plateMat, 0, -0.17, 0.068, 0.138, 0.25, 0.056, 0.014)
    }
    box(shin, bootCol, 0, -0.335, 0.02, 0.152, 0.15, 0.185, 0.024)
    box(shin, bootCol, 0, -0.408, 0.082, 0.158, 0.104, 0.305, 0.026)
    box(shin, polymer(0x151412, 0.78), 0, -0.452, 0.082, 0.162, 0.024, 0.312, 0.006)
    bakeShared(shin)

    legs.push(leg)
    shins.push(shin)
  }

  // Arms (s = -1 right arm, s = +1 left arm) — articulated upper arm + elbow-hinged forearm!
  const arms: T.Group[] = []
  const forearms: T.Group[] = []
  for (const s of [-1, 1]) {
    const arm = new T.Group()
    arm.position.set(s * armX, 0.38, 0)
    const bareForearm = role === 'recon'
    // Rounded deltoid shoulder cap bridges the glenohumeral socket cleanly across full 3D ragdoll articulation
    box(arm, shirtMat, -s * 0.032, 0.008, 0, 0.155 * heavyScale, 0.155, 0.158 * heavyScale, 0.052)
    box(arm, shirtMat, 0, -0.13, 0, 0.145 * heavyScale, 0.31, 0.152 * heavyScale, 0.036)
    if (role === 'heavy') {
      box(arm, plateMat, s * 0.03, -0.055, 0, 0.175, 0.21, 0.195, 0.026)
    } else if (role === 'medic' && s === 1) {
      box(arm, whiteCloth, s * 0.022, -0.095, 0, 0.138, 0.092, 0.158, 0.008)
      box(arm, medRed, s * 0.09, -0.095, 0, 0.01, 0.056, 0.02)
      box(arm, medRed, s * 0.09, -0.095, 0, 0.01, 0.02, 0.056)
    } else {
      box(arm, trimMat, s * 0.014, -0.08, 0, 0.135, 0.06, 0.146, 0.008)
    }
    bakeShared(arm)

    const forearm = new T.Group()
    forearm.position.set(0, -0.285, 0)
    box(forearm, padMat, 0, 0, -0.025, 0.105, 0.095, 0.068, 0.018)
    box(
      forearm,
      bareForearm ? skin : shirtMat,
      -s * 0.065,
      -0.08,
      0.13,
      0.118 * heavyScale,
      0.132,
      0.285,
      0.032,
    ).rotation.set(0.32, -s * 0.36, 0)
    if (bareForearm && s === 1) {
      box(forearm, gunDark, -0.105, -0.11, 0.21, 0.125, 0.138, 0.03, 0.006)
    }
    box(forearm, gloveCol, -s * 0.12, -0.125, 0.285, 0.105, 0.108, 0.118, 0.024)
    bakeShared(forearm)

    arms.push(arm)
    forearms.push(forearm)
  }

  const leftBlaster = new T.Group()
  box(leftBlaster, gunDark, -0.12, -0.065, 0.41, 0.044, 0.058, 0.24, 0.008)
  box(leftBlaster, gunMetal, -0.12, -0.055, 0.42, 0.048, 0.032, 0.21, 0.006)
  box(leftBlaster, gunDark, -0.12, -0.125, 0.32, 0.038, 0.11, 0.055, 0.006).rotation.x = 0.25
  bakeShared(leftBlaster)
  leftBlaster.visible = false

  return {
    armX,
    zMuzzle,
    pelvis,
    torso,
    plateIntact,
    plateDamaged,
    headMesh,
    headgear,
    openChest,
    stumps,
    weapon,
    legs: [legs[0], legs[1]],
    shins: [shins[0], shins[1]],
    arms: [arms[0], arms[1]],
    forearms: [forearms[0], forearms[1]],
    leftBlaster,
  }
}

function getSoldierTemplate(role: SoldierRole, variant: number): SoldierTemplate {
  const v = ((variant % 30) + 30) % 30
  const key = `${role}:${v}`
  let tpl = soldierTemplates.get(key)
  if (!tpl) {
    tpl = buildSoldierTemplate(role, v)
    soldierTemplates.set(key, tpl)
  }
  return tpl
}

/**
 * Build one of 6 distinct articulated human soldier target models, aligned to `src/anatomy.ts`'s
 * exact Super Soldier rig coordinates (`body` at y=1.09, `head` at body+0.50, `arms` at body+(±0.35,0.36),
 * `legs` at root+(±0.154,0.922)) so Bullet Time vital overlays, OBB hitboxes, dismemberment stumps,
 * and GoreSystem decals line up to the millimeter!
 */
export function createSoldierTarget(role: SoldierRole, variant = 0): SoldierRig {
  const tpl = getSoldierTemplate(role, variant)

  const root = new T.Group()

  const pelvis = tpl.pelvis.clone(true)
  root.add(pelvis)

  const body = group(root, 0, 1.09, 0)
  body.add(tpl.torso.clone(true))

  const plateIntact = tpl.plateIntact.clone(true)
  body.add(plateIntact)
  const plateDamaged = tpl.plateDamaged.clone(true)
  body.add(plateDamaged)

  const head = group(body, 0, 0.5, 0)
  head.add(tpl.headMesh.clone(true))
  const headgear = tpl.headgear.clone(true)
  head.add(headgear)

  const openChest = tpl.openChest.clone(true)
  bindDefaultMats(openChest)
  body.add(openChest)

  const stumpHead = tpl.stumps.head.clone(true)
  const stumpArmR = tpl.stumps.armR.clone(true)
  const stumpArmL = tpl.stumps.armL.clone(true)
  const stumpLegR = tpl.stumps.legR.clone(true)
  const stumpLegL = tpl.stumps.legL.clone(true)
  bindDefaultMats(stumpHead)
  bindDefaultMats(stumpArmR)
  bindDefaultMats(stumpArmL)
  bindDefaultMats(stumpLegR)
  bindDefaultMats(stumpLegL)
  body.add(stumpHead, stumpArmR, stumpArmL)
  pelvis.add(stumpLegR, stumpLegL)
  const stumps = {
    head: stumpHead,
    armR: stumpArmR,
    armL: stumpArmL,
    legR: stumpLegR,
    legL: stumpLegL,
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
  const vitalHead = new T.Mesh(vitalHeadGeo, vitalMatHead)
  vitalHead.position.set(0, 0.19, 0.03)
  vitalHead.visible = false
  vitalHead.renderOrder = 20
  head.add(vitalHead)

  const vitalHeart = new T.Mesh(vitalHeartGeo, vitalMatHeart)
  vitalHeart.position.copy(VITAL_CORE_CENTER)
  vitalHeart.position.z += 0.12
  vitalHeart.visible = false
  vitalHeart.renderOrder = 20
  body.add(vitalHeart)

  const vitalGraceRing = new T.Mesh(vitalGraceGeo, vitalMatGrace)
  vitalGraceRing.position.set(VITAL_CORE_CENTER.x, VITAL_CORE_CENTER.y, 0.265)
  vitalGraceRing.visible = false
  vitalGraceRing.renderOrder = 21
  body.add(vitalGraceRing)

  const weaponMount = group(body, -0.06, 0.14, 0.29)
  const weapon = tpl.weapon.clone(true)
  weaponMount.add(weapon)
  const muzzle = group(weapon, 0, 0.042, tpl.zMuzzle)
  const muzzleFlash = muzzleFlashSprite(muzzle, 0xffbe52, 0, 0, 0.04, 0.56)
  muzzleFlash.visible = false

  const leg0 = tpl.legs[0].clone(true)
  const shin0 = tpl.shins[0].clone(true)
  leg0.add(shin0)
  root.add(leg0)
  const leg1 = tpl.legs[1].clone(true)
  const shin1 = tpl.shins[1].clone(true)
  leg1.add(shin1)
  root.add(leg1)

  const arm0 = tpl.arms[0].clone(true)
  const forearm0 = tpl.forearms[0].clone(true)
  arm0.add(forearm0)
  body.add(arm0)
  const arm1 = tpl.arms[1].clone(true)
  const forearm1 = tpl.forearms[1].clone(true)
  arm1.add(forearm1)
  body.add(arm1)

  const leftBlaster = tpl.leftBlaster.clone(true)
  forearm1.add(leftBlaster)

  return {
    role,
    variant,
    armX: tpl.armX,
    root,
    pelvis,
    body,
    head,
    headgear,
    plateIntact,
    plateDamaged,
    weaponMount,
    weapon,
    muzzle,
    muzzleFlash,
    legs: [leg0, leg1],
    shins: [shin0, shin1],
    arms: [arm0, arm1],
    forearms: [forearm0, forearm1],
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

export function resetSoldierPose(rig: SoldierRig) {
  rig.root.rotation.set(0, 0, 0)
  rig.pelvis.position.set(0, 0.965, 0)
  rig.pelvis.rotation.set(0, 0, 0)
  rig.body.position.set(0, 1.09, 0)
  rig.body.rotation.set(0, 0, 0)
  rig.head.position.set(0, 0.5, 0)
  rig.head.rotation.set(0, 0, 0)
  rig.arms[0].position.set(-rig.armX, 0.38, 0)
  rig.arms[1].position.set(rig.armX, 0.38, 0)
  rig.arms[0].rotation.set(-0.26, 0, 0)
  rig.arms[1].rotation.set(-0.22, 0, 0)
  rig.forearms[0].position.set(0, -0.285, 0)
  rig.forearms[1].position.set(0, -0.285, 0)
  rig.forearms[0].rotation.set(0, 0, 0)
  rig.forearms[1].rotation.set(0, 0, 0)
  rig.legs[0].position.set(-0.154, 0.922, 0)
  rig.legs[1].position.set(0.154, 0.922, 0)
  rig.legs[0].rotation.set(0, 0, -0.085)
  rig.legs[1].rotation.set(0, 0, 0.085)
  rig.shins[0].position.set(0, -0.45, 0)
  rig.shins[1].position.set(0, -0.45, 0)
  rig.shins[0].rotation.set(0, 0, 0)
  rig.shins[1].rotation.set(0, 0, 0)
}

export function disposeSoldier(rig: SoldierRig) {
  rig.root.traverse((o) => {
    if (o instanceof T.Mesh && !o.userData.isWoundSubmesh && !o.geometry.userData?.shared) {
      o.geometry.dispose()
    }
  })
  ;(rig.vitalOverlay.head.material as T.Material).dispose()
  ;(rig.vitalOverlay.heart.material as T.Material).dispose()
  ;(rig.vitalOverlay.graceRing.material as T.Material).dispose()
}
