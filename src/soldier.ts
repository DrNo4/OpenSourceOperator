import * as T from 'three'
import {
  V,
  bake,
  boneMat,
  box,
  capsule,
  cylinder,
  fabric,
  fleshMat,
  glass,
  group,
  lathe,
  lit,
  mesh,
  metal,
  polymer,
  skinMat,
  sphere,
  tacticalCloth,
  texture,
  type Paint,
} from './art'
import { VITAL_CORE_CENTER, type LimbZone } from './anatomy'
import { muzzleFlashSprite, type HumanoidRig } from './models'
import {
  applyBisectionClipShader,
  applyDisintegrateShader,
  createXraySilhouetteMaterial,
  type DisintegrateUniforms,
} from './shaders'
import type { BoneId } from './ragdoll'

export type SoldierRole = 'rifleman' | 'recon' | 'heavy' | 'medic' | 'marksman' | 'grenadier' | 'director'
export type SoldierTeam = 'enemy' | 'friendly'
export type FriendlyResilience = 'standard' | 'hardened' | 'supersoldier'
export type SquadPreset = 'mixed' | SoldierRole

export type RoleSpec = {
  role: SoldierRole
  label: string
  plateMax: number
  helmetMax: number
  // Minimum weapon armorPen that punches straight through intact chest armor plate into heart vitals
  platePenThreshold: number
  // Minimum weapon armorPen that punches straight through an intact ballistic helmet (0 = soft cap/boonie)
  helmetPenThreshold: number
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
    helmetMax: 45,
    platePenThreshold: 0.85,
    helmetPenThreshold: 0.85,
    speedMul: 1.04,
    fireCooldown: [1.12, 0.78],
    shotSpeed: 88,
    shotDamage: 14,
    burst: 3,
    magSize: 24,
    reloadTime: 1.55,
    suppressResist: 0.78,
    accuracySpread: 0.013,
  },
  recon: {
    role: 'recon',
    label: 'RECON SCOUT',
    plateMax: 0,
    helmetMax: 0,
    platePenThreshold: 0,
    helmetPenThreshold: 0,
    speedMul: 1.32,
    fireCooldown: [0.95, 0.62],
    shotSpeed: 78,
    shotDamage: 11,
    burst: 4,
    magSize: 28,
    reloadTime: 1.35,
    suppressResist: 0.82,
    accuracySpread: 0.018,
  },
  heavy: {
    role: 'heavy',
    label: 'HEAVY BREACHER',
    plateMax: 95,
    helmetMax: 85,
    platePenThreshold: 1.2,
    helmetPenThreshold: 1.2,
    speedMul: 0.88,
    fireCooldown: [1.32, 0.82],
    shotSpeed: 84,
    shotDamage: 15,
    burst: 5,
    magSize: 40,
    reloadTime: 2.05,
    suppressResist: 0.2,
    accuracySpread: 0.02,
  },
  medic: {
    role: 'medic',
    label: 'FIELD MEDIC',
    plateMax: 35,
    helmetMax: 0,
    platePenThreshold: 0.85,
    helmetPenThreshold: 0,
    speedMul: 1.08,
    fireCooldown: [1.2, 0.75],
    shotSpeed: 82,
    shotDamage: 13,
    burst: 3,
    magSize: 24,
    reloadTime: 1.55,
    suppressResist: 0.92,
    accuracySpread: 0.014,
  },
  marksman: {
    role: 'marksman',
    label: 'DESIGNATED MARKSMAN',
    plateMax: 35,
    helmetMax: 40,
    platePenThreshold: 0.85,
    helmetPenThreshold: 0.85,
    speedMul: 0.96,
    fireCooldown: [1.6, 0.82],
    shotSpeed: 142,
    shotDamage: 38,
    burst: 1,
    magSize: 6,
    reloadTime: 1.85,
    suppressResist: 1.05,
    accuracySpread: 0.0028,
  },
  grenadier: {
    role: 'grenadier',
    label: 'ASSAULT GRENADIER',
    plateMax: 70,
    helmetMax: 55,
    platePenThreshold: 1.15,
    helmetPenThreshold: 1.15,
    speedMul: 1.0,
    fireCooldown: [1.22, 0.78],
    shotSpeed: 85,
    shotDamage: 14,
    burst: 3,
    magSize: 21,
    reloadTime: 1.65,
    suppressResist: 0.58,
    accuracySpread: 0.016,
  },
  director: {
    role: 'director',
    label: 'DR. KESTREL · DIRECTOR',
    plateMax: 45,
    helmetMax: 0,
    platePenThreshold: 0.85,
    helmetPenThreshold: 0,
    speedMul: 1.18,
    fireCooldown: [1.0, 0.65],
    shotSpeed: 86,
    shotDamage: 14,
    burst: 4,
    magSize: 24,
    reloadTime: 1.35,
    suppressResist: 0.78,
    accuracySpread: 0.012,
  },
}

export const ROLE_ORDER: SoldierRole[] = ['rifleman', 'recon', 'heavy', 'medic', 'marksman', 'grenadier']
export const FRIENDLY_ROLE_ORDER: readonly SoldierRole[] = [
  'rifleman',
  'recon',
  'heavy',
  'medic',
  'marksman',
  'grenadier',
  'rifleman',
  'heavy',
]

export function friendlyRoleForSlot(slot: number): SoldierRole {
  return FRIENDLY_ROLE_ORDER[
    ((slot % FRIENDLY_ROLE_ORDER.length) + FRIENDLY_ROLE_ORDER.length) % FRIENDLY_ROLE_ORDER.length
  ]
}

export type SoldierRig = HumanoidRig & {
  role: SoldierRole
  team: SoldierTeam
  variant: number
  armX: number
  pelvis: T.Group
  forearms: [T.Group, T.Group]
  shins: [T.Group, T.Group]
  torsoIntact: T.Group
  torsoDamaged: T.Group
  torsoRuptured: T.Group
  headgear: T.Group
  headgearDamaged: T.Group
  plateIntact: T.Group
  plateDamaged: T.Group
  plateBreached: T.Group
  limbWear: Record<LimbZone, T.Group>
  weaponMount: T.Group
  weapon: T.Group
  muzzle: T.Object3D
  muzzleFlash: T.Sprite
  rocketMuzzle?: T.Object3D
  cryoCrust?: T.Group
  cryoPlinth?: T.Group
  swappableMeshes: T.Mesh[]
  cryoState: 0 | 1 | 2
  charredMat?: T.MeshStandardMaterial
  charredHeat?: number
  disintegrateMats?: T.MeshStandardMaterial[]
  disintegrateUniforms?: DisintegrateUniforms
  skeletonFlash?: T.Group[]
  skeletonFlashMat?: T.MeshBasicMaterial
  bisectMats?: T.MeshStandardMaterial[]
  bisectCaps?: T.Object3D[]
  bisectActive?: boolean
  xrayOverlay: {
    meshes: T.Mesh[]
    mat: T.ShaderMaterial
    visible: boolean
  }
}

const skinTones = [0xdba480, 0xc38963, 0x8a583b, 0xe4b694, 0xa66e4c]
const hairTones = [0x241c17, 0x3b2a1e, 0x181615, 0x4f3b28, 0x2a211b]

// Calibrated PBR tactical soldier & wet anatomical viscera materials
const gunDark = polymer(0x1b2026, 0.52, 0.22),
  gunMetal = metal(0x36404a, 0.34, 0.8),
  gunEdge = metal(0x606d78, 0.28, 0.86),
  bootCol = polymer(0x231f1b, 0.6, 0.06),
  bootSole = polymer(0x141311, 0.82, 0.04),
  gloveCol = polymer(0x24282d, 0.64, 0.06),
  knuckleCol = polymer(0x16191d, 0.38, 0.24),
  strapCol = fabric(0x2a2722, 0.88),
  buckleMat = metal(0x4b535c, 0.36, 0.78),
  lensMat = glass(0x121d28, 0.96, 0.04, 2.1),
  amberLens = glass(0x9a6020, 0.94, 0.05, 2.0),
  nvgLens = glass(0x225c72, 0.96, 0.03, 2.2),
  whiteCloth = fabric(0xe4e0d5, 0.9),
  medRed = fabric(0xc62922, 0.84),
  brass = metal(0xc89e4c, 0.24, 0.9),
  eyeWhite = polymer(0xdcd6ce, 0.25, 0.02),
  eyePupil = polymer(0x161312, 0.14, 0.04),
  // Next-gen wet anatomical viscera, striated musculature & fractured cortical bone!
  meatDark = fleshMat(0x4b060a, 0.18),
  meatDeep = fleshMat(0x1b0203, 0.26),
  meatWall = fleshMat(0x3a0407, 0.22),
  meatBright = fleshMat(0x8c0a10, 0.12),
  fatTrim = fleshMat(0xb67252, 0.24),
  marrowCol = fleshMat(0x2b0406, 0.2),
  cartilageCol = polymer(0xc8b8a8, 0.34, 0.02),
  boneCol = boneMat(0xe2d6be)

const vitalHeadGeo = new T.BoxGeometry(0.36, 0.38, 0.36)
vitalHeadGeo.userData.shared = true
const vitalHeartGeo = new T.OctahedronGeometry(0.115, 0)
vitalHeartGeo.userData.shared = true
const vitalGraceGeo = new T.RingGeometry(0.86, 1.0, 28)
vitalGraceGeo.userData.shared = true

// Shared lightweight articulated silhouette proxies for SR-01 Oracle Terahertz X-Ray wall-vision
// Slightly proud of body contours so GreaterDepth draws cleanly behind walls without overdrawing open-LOS armor!
const xrayHeadGeo = new T.CapsuleGeometry(0.155, 0.14, 4, 10)
xrayHeadGeo.userData.shared = true
const xrayTorsoGeo = new T.BoxGeometry(0.49, 0.58, 0.34)
xrayTorsoGeo.userData.shared = true
const xrayPelvisGeo = new T.BoxGeometry(0.39, 0.25, 0.29)
xrayPelvisGeo.userData.shared = true
const xrayArmGeo = new T.CapsuleGeometry(0.088, 0.22, 3, 8)
xrayArmGeo.userData.shared = true
const xrayForearmGeo = new T.CapsuleGeometry(0.076, 0.21, 3, 8)
xrayForearmGeo.userData.shared = true
const xrayLegGeo = new T.CapsuleGeometry(0.112, 0.32, 3, 8)
xrayLegGeo.userData.shared = true
const xrayShinGeo = new T.CapsuleGeometry(0.094, 0.34, 3, 8)
xrayShinGeo.userData.shared = true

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

function collectSwappableMeshes(grp: T.Object3D): T.Mesh[] {
  const out: T.Mesh[] = []
  grp.traverse((o) => {
    if (
      o instanceof T.Mesh &&
      !o.userData.isVitalOverlay &&
      !o.userData.isCryoCrust &&
      !o.userData.isWoundSubmesh
    ) {
      if (o.userData.defaultMat === undefined) o.userData.defaultMat = o.material
      out.push(o)
    }
  })
  return out
}

function bindDefaultMats(grp: T.Object3D) {
  grp.traverse((o) => {
    if (
      o instanceof T.Mesh &&
      !o.userData.isVitalOverlay &&
      !o.userData.isCryoCrust &&
      !o.userData.isWoundSubmesh
    ) {
      if (o.userData.defaultMat === undefined) o.userData.defaultMat = o.material
    }
  })
}

let _cryoMats: {
  ice: T.MeshStandardMaterial
  cracked: T.MeshStandardMaterial
  crystal: T.MeshStandardMaterial
} | null = null

let _cryoCrustTemplate: T.Group | null = null
let _cryoPlinthTemplate: T.Group | null = null

function getCryoMaterials() {
  if (_cryoMats) return _cryoMats

  const iceTex = texture(256, 256, (c) => {
    const grad = c.createLinearGradient(0, 0, 256, 256)
    grad.addColorStop(0, '#dffaff')
    grad.addColorStop(0.45, '#9beeff')
    grad.addColorStop(1, '#68d4f4')
    c.fillStyle = grad
    c.fillRect(0, 0, 256, 256)
    // Crystalline frost veins & rime flecks
    c.strokeStyle = 'rgba(244, 254, 255, 0.52)'
    c.lineWidth = 1.6
    for (let i = 0; i < 36; i++) {
      const x = ((i * 73) % 240) + 8
      const y = ((i * 119) % 240) + 8
      const a = (i * 1.13) % (Math.PI * 2)
      const len = 18 + (i % 5) * 10
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
      c.stroke()
    }
  })

  const crackedTex = texture(256, 256, (c) => {
    c.fillStyle = '#c8f6ff'
    c.fillRect(0, 0, 256, 256)
    // Dense milky frost fractures & jagged internal shatter planes!
    c.fillStyle = 'rgba(255, 255, 255, 0.36)'
    for (let i = 0; i < 18; i++) {
      const x = (i * 59) % 256
      const y = (i * 97) % 256
      c.beginPath()
      c.arc(x, y, 16 + (i % 4) * 8, 0, Math.PI * 2)
      c.fill()
    }
    c.strokeStyle = 'rgba(255, 255, 255, 0.96)'
    c.lineWidth = 2.2
    for (let i = 0; i < 28; i++) {
      const cx = 36 + ((i * 67) % 184)
      const cy = 36 + ((i * 89) % 184)
      const a = (i * 0.87) % (Math.PI * 2)
      const len = 34 + (i % 4) * 18
      c.beginPath()
      c.moveTo(cx, cy)
      c.lineTo(cx + Math.cos(a + 0.14) * len * 0.5, cy + Math.sin(a + 0.14) * len * 0.5)
      c.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len)
      c.stroke()
    }
    c.strokeStyle = 'rgba(30, 118, 162, 0.65)'
    c.lineWidth = 1.2
    for (let i = 0; i < 20; i++) {
      const cx = 20 + ((i * 83) % 216)
      const cy = 20 + ((i * 47) % 216)
      const a = (i * 1.41) % (Math.PI * 2)
      c.beginPath()
      c.moveTo(cx, cy)
      c.lineTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44)
      c.stroke()
    }
  })

  // Glossy opaque MeshStandardMaterial avoids expensive clearcoat & transparent overdraw while matching standard PBR shader variants!
  _cryoMats = {
    ice: new T.MeshStandardMaterial({
      map: iceTex,
      color: 0xc2f6ff,
      roughness: 0.14,
      metalness: 0.16,
      emissive: new T.Color(0x1f8fb8),
      emissiveIntensity: 0.4,
      envMapIntensity: 2.1,
    }),
    cracked: new T.MeshStandardMaterial({
      map: crackedTex,
      color: 0xe2fbff,
      roughness: 0.22,
      metalness: 0.12,
      emissive: new T.Color(0x4ad0f8),
      emissiveIntensity: 0.56,
      envMapIntensity: 2.1,
    }),
    crystal: new T.MeshStandardMaterial({
      color: 0xd4faff,
      roughness: 0.09,
      metalness: 0.22,
      emissive: new T.Color(0x32b8e8),
      emissiveIntensity: 0.48,
      envMapIntensity: 2.35,
    }),
  }
  return _cryoMats
}

function getCryoCrustTemplate(): T.Group {
  if (_cryoCrustTemplate) return _cryoCrustTemplate
  const mats = getCryoMaterials()
  const g = new T.Group()
  // Jagged faceted ice crystal spikes budding off shoulders, upper chest & back pack!
  const spikes: readonly [number, number, number, number, number, number, number, number][] = [
    [-0.25, 0.44, 0.04, 0.046, 0.24, 0.28, 0.2, 0.62],
    [-0.21, 0.49, -0.05, 0.036, 0.18, -0.22, 0.1, 0.35],
    [0.26, 0.45, 0.03, 0.048, 0.25, 0.24, -0.15, -0.58],
    [0.2, 0.5, -0.06, 0.034, 0.17, -0.25, 0.1, -0.32],
    [0.06, 0.34, 0.21, 0.042, 0.2, 1.08, 0.18, -0.22],
    [-0.08, 0.22, 0.2, 0.038, 0.18, 1.16, -0.2, 0.26],
    [0.0, 0.42, -0.23, 0.052, 0.26, -0.95, 0.12, 0.14],
    [-0.12, 0.28, -0.22, 0.04, 0.2, -1.04, -0.22, 0.35],
  ]
  for (const [x, y, z, r, h, rx, ry, rz] of spikes) {
    const spike = cylinder(g, mats.crystal, x, y, z, 0.004, h, 5, r)
    spike.rotation.set(rx, ry, rz)
  }
  bakeShared(g)
  g.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.isCryoCrust = true
  })
  _cryoCrustTemplate = g
  return g
}

function getCryoPlinthTemplate(): T.Group {
  if (_cryoPlinthTemplate) return _cryoPlinthTemplate
  const mats = getCryoMaterials()
  const g = new T.Group()
  // Frosted crystalline ice anchor rim freezing boots straight into the terrain!
  cylinder(g, mats.ice, 0, 0.04, 0, 0.36, 0.085, 8, 0.48)
  const rimSpikes: readonly [number, number, number, number, number, number][] = [
    [-0.28, 0.16, 0.18, 0.055, 0.28, 0.36],
    [0.3, 0.14, 0.14, 0.05, 0.24, -0.4],
    [0.14, 0.18, -0.28, 0.052, 0.3, -0.28],
    [-0.24, 0.13, -0.22, 0.048, 0.22, 0.44],
    [0.0, 0.12, 0.32, 0.044, 0.2, 0.12],
  ]
  for (const [x, y, z, r, h, rz] of rimSpikes) {
    const s = cylinder(g, mats.crystal, x, y, z, 0.006, h, 5, r)
    s.rotation.set((z > 0 ? 1 : -1) * 0.24, 0, rz)
  }
  bakeShared(g)
  g.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.isCryoCrust = true
  })
  _cryoPlinthTemplate = g
  return g
}

/** Pre-bake shared Cryo-Stasis textures & crystal geometries at startup to avoid first-hit frame stalls. */
export function prewarmCryoAssets() {
  getCryoMaterials()
  getCryoCrustTemplate()
  getCryoPlinthTemplate()
}

/** Expose shared Cryo-Stasis materials for startup GPU shader precompilation. */
export function getCryoPrewarmMaterials(): T.Material[] {
  const m = getCryoMaterials()
  return [m.ice, m.cracked, m.crystal]
}

/** Freeze an entire soldier rig solid in crystalline glacial ice (preserving exact pose & weapon in hand). */
export function applyCryoFreezeRig(rig: SoldierRig) {
  const mats = getCryoMaterials()
  const meshes = rig.swappableMeshes
  for (let i = 0; i < meshes.length; i++) {
    meshes[i].material = mats.ice
  }
  rig.cryoState = 1
  if (!rig.cryoCrust) {
    rig.cryoCrust = getCryoCrustTemplate().clone(true)
    rig.cryoCrust.traverse((o) => {
      if (o instanceof T.Mesh) o.userData.isCryoCrust = true
      o.updateMatrix()
      o.matrixAutoUpdate = false
    })
    rig.body.add(rig.cryoCrust)
  }
  rig.cryoCrust.visible = true
  if (!rig.cryoPlinth) {
    rig.cryoPlinth = getCryoPlinthTemplate().clone(true)
    rig.cryoPlinth.traverse((o) => {
      if (o instanceof T.Mesh) o.userData.isCryoCrust = true
      o.updateMatrix()
      o.matrixAutoUpdate = false
    })
    rig.root.add(rig.cryoPlinth)
  }
  rig.cryoPlinth.visible = true
}

/** Swap frozen soldier's ice material to stress-fractured cracked ice when chipped by light gunfire. */
export function setCryoCrackedRig(rig: SoldierRig) {
  if (rig.cryoState === 2) return
  const mats = getCryoMaterials()
  const meshes = rig.swappableMeshes
  for (let i = 0; i < meshes.length; i++) {
    meshes[i].material = mats.cracked
  }
  rig.cryoState = 2
}

/** Restore every soldier mesh back to its original PBR material and hide ice crust meshes (O(1) fast-path when unfrozen). */
export function clearCryoFreezeRig(rig: SoldierRig) {
  if (rig.cryoState === 0) return
  const meshes = rig.swappableMeshes
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i]
    if (m.userData.defaultMat) m.material = m.userData.defaultMat
  }
  rig.cryoState = 0
  if (rig.cryoCrust) rig.cryoCrust.visible = false
  if (rig.cryoPlinth) rig.cryoPlinth.visible = false
}

// ============================================================================
// DRAGON'S BREATH CHARRED-EMBER CORPSE SHADER / MATERIAL SWAP
// ============================================================================

let _charredTextures: { albedo: T.CanvasTexture; emissive: T.CanvasTexture } | null = null

function getCharredTextures() {
  if (_charredTextures) return _charredTextures
  const albedo = texture(256, 256, (c) => {
    c.fillStyle = '#141110'
    c.fillRect(0, 0, 256, 256)
    // Sooty carbonized mottling & scorched armor ash scales
    for (let i = 0; i < 64; i++) {
      const x = (i * 53) % 256
      const y = (i * 89) % 256
      const r = 10 + (i % 5) * 6
      c.fillStyle = i % 2 === 0 ? 'rgba(38, 30, 26, 0.55)' : 'rgba(8, 6, 5, 0.65)'
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fill()
    }
  })
  const emissive = texture(256, 256, (c) => {
    c.fillStyle = '#000000'
    c.fillRect(0, 0, 256, 256)
    // Jagged glowing molten ember veins & smoldering slag fissures across charred body!
    c.lineCap = 'round'
    for (let i = 0; i < 34; i++) {
      let x = (i * 61) % 256
      let y = (i * 103) % 256
      c.strokeStyle = i % 3 === 0 ? '#ffbb34' : '#ff4d0a'
      c.lineWidth = i % 4 === 0 ? 3.2 : 1.7
      c.beginPath()
      c.moveTo(x, y)
      for (let s = 0; s < 4; s++) {
        const a = (i * 1.37 + s * 1.1) % (Math.PI * 2)
        x += Math.cos(a) * (14 + ((i + s) % 4) * 7)
        y += Math.sin(a) * (14 + ((i + s) % 4) * 7)
        c.lineTo(x, y)
      }
      c.stroke()
    }
    for (let i = 0; i < 42; i++) {
      const x = (i * 79 + 13) % 256
      const y = (i * 47 + 29) % 256
      c.fillStyle = i % 2 === 0 ? '#ff7c14' : '#ffdd66'
      c.beginPath()
      c.arc(x, y, 1.8 + (i % 3) * 1.1, 0, Math.PI * 2)
      c.fill()
    }
  })
  _charredTextures = { albedo, emissive }
  return _charredTextures
}

/** Swap a burning/incinerated soldier's rig into glowing-ember carbonized char (Dragon's Breath!). */
export function applyCharredRig(rig: SoldierRig, heat = 1.0) {
  const tex = getCharredTextures()
  if (!rig.charredMat) {
    rig.charredMat = new T.MeshStandardMaterial({
      map: tex.albedo,
      color: 0x261d19,
      roughness: 0.92,
      metalness: 0.08,
      emissive: new T.Color(0xff5a12),
      emissiveMap: tex.emissive,
      emissiveIntensity: 3.1 * heat,
    })
  } else {
    rig.charredMat.emissiveIntensity = 3.1 * heat
  }
  rig.charredHeat = heat
  const meshes = rig.swappableMeshes
  for (let i = 0; i < meshes.length; i++) {
    meshes[i].material = rig.charredMat
  }
}

/** Smoothly cool a charred corpse's glowing ember cracks down to blackened ash (O(1), zero allocs!). */
export function updateCharredRigHeat(rig: SoldierRig, heat: number) {
  if (!rig.charredMat) return
  rig.charredHeat = heat
  rig.charredMat.emissiveIntensity = 0.06 + Math.max(0, heat) * 3.15
}

/** Restore normal soldier PBR materials and dispose per-rig charred material cleanly. */
export function clearCharredRig(rig: SoldierRig) {
  if (!rig.charredMat) return
  const meshes = rig.swappableMeshes
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i]
    if (m.userData.defaultMat) m.material = m.userData.defaultMat
  }
  rig.charredMat.dispose()
  rig.charredMat = undefined
  rig.charredHeat = undefined
}

// ============================================================================
// X-4 PHASE DISINTEGRATOR — PROCEDURAL X-RAY SKELETON FLASH + GPU DISSOLVE
// ============================================================================

let _skelGeos: {
  skull: T.SphereGeometry
  jaw: T.BoxGeometry
  vertebra: T.CylinderGeometry
  rib: T.TorusGeometry
  pelvisArch: T.TorusGeometry
  boneLong: T.CylinderGeometry
  jointOrb: T.SphereGeometry
} | null = null

function getSkeletonGeos() {
  if (_skelGeos) return _skelGeos
  _skelGeos = {
    skull: new T.SphereGeometry(0.112, 12, 10),
    jaw: new T.BoxGeometry(0.11, 0.075, 0.11),
    vertebra: new T.CylinderGeometry(0.036, 0.038, 0.052, 8),
    rib: new T.TorusGeometry(0.145, 0.015, 6, 14, Math.PI * 1.55),
    pelvisArch: new T.TorusGeometry(0.14, 0.032, 6, 12, Math.PI),
    boneLong: new T.CylinderGeometry(0.025, 0.028, 0.29, 8),
    jointOrb: new T.SphereGeometry(0.042, 8, 6),
  }
  for (const g of Object.values(_skelGeos)) g.userData.shared = true
  return _skelGeos
}

/**
 * Activate X-4 Phase Disintegrator vaporization on a soldier rig:
 * 1) Swaps every mesh in `swappableMeshes` to cloned materials with directional GPU dissolve + Fresnel shell.
 * 2) Attaches a glowing procedural X-ray human skeleton directly onto the rig's articulated bone groups so it
 *    flashes straight through the silhouette in the soldier's exact mid-action pose!
 */
export function applyDisintegrateRig(rig: SoldierRig, hitPointWorld: T.Vector3): DisintegrateUniforms {
  clearDisintegrateRig(rig)
  const uniforms: DisintegrateUniforms = {
    uProgress: { value: 0 },
    uXrayReveal: { value: 1 },
    uOrigin: { value: hitPointWorld.clone() },
    uTime: { value: 0 },
  }
  const mats: T.MeshStandardMaterial[] = []
  const matMap = new Map<T.Material, T.MeshStandardMaterial>()
  const meshes = rig.swappableMeshes
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i]
    const orig = (m.userData.defaultMat ?? m.material) as T.Material
    if (Array.isArray(orig)) continue
    let cloned = matMap.get(orig)
    if (!cloned) {
      if (orig instanceof T.MeshStandardMaterial) {
        cloned = orig.clone()
      } else {
        cloned = new T.MeshStandardMaterial({ color: 0x3b444c, roughness: 0.72, metalness: 0.15 })
      }
      applyDisintegrateShader(cloned, uniforms)
      matMap.set(orig, cloned)
      mats.push(cloned)
    }
    m.material = cloned
  }

  // Procedural glowing white-cyan X-ray skeleton parented directly onto articulated rig groups!
  const geos = getSkeletonGeos()
  const skelMat = new T.MeshBasicMaterial({
    color: new T.Color(0xfff4ff).multiplyScalar(3.4),
    transparent: true,
    opacity: 0.96,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  const skelGroups: T.Group[] = []
  const attach = (parent: T.Object3D, build: (g: T.Group) => void) => {
    const g = new T.Group()
    g.userData.isSkeletonFlash = true
    build(g)
    g.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.userData.isSkeletonFlash = true
        o.renderOrder = 6
      }
    })
    parent.add(g)
    skelGroups.push(g)
  }

  if (rig.head.visible) {
    attach(rig.head, (g) => {
      const cranium = new T.Mesh(geos.skull, skelMat)
      cranium.position.set(0, 0.19, 0.015)
      cranium.scale.set(0.92, 1.06, 1.02)
      const jaw = new T.Mesh(geos.jaw, skelMat)
      jaw.position.set(0, 0.095, 0.055)
      g.add(cranium, jaw)
    })
  }
  if (rig.body.visible) {
    attach(rig.body, (g) => {
      // Thoracic spine vertebrae
      for (let i = 0; i < 6; i++) {
        const v = new T.Mesh(geos.vertebra, skelMat)
        v.position.set(0, 0.06 + i * 0.082, -0.055)
        g.add(v)
      }
      // 4 glowing curved ribcage arcs + collar clavicles
      for (let i = 0; i < 4; i++) {
        const rib = new T.Mesh(geos.rib, skelMat)
        rib.position.set(0, 0.16 + i * 0.072, 0.01)
        rib.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.725)
        const s = i === 0 ? 0.88 : i === 3 ? 0.92 : 1.04
        rib.scale.set(s * 1.08, s * 0.82, 1)
        g.add(rib)
      }
      for (const s of [-1, 1]) {
        const sh = new T.Mesh(geos.jointOrb, skelMat)
        sh.position.set(s * rig.armX * 0.82, 0.39, 0)
        g.add(sh)
      }
    })
  }
  if (rig.pelvis.visible) {
    attach(rig.pelvis, (g) => {
      const arch = new T.Mesh(geos.pelvisArch, skelMat)
      arch.position.set(0, -0.01, 0)
      arch.rotation.set(Math.PI * 0.5, 0, 0)
      arch.scale.set(1.1, 0.75, 1)
      g.add(arch)
    })
  }
  for (let i = 0; i < 2; i++) {
    if (rig.arms[i].visible) {
      attach(rig.arms[i], (g) => {
        const hum = new T.Mesh(geos.boneLong, skelMat)
        hum.position.set(0, -0.145, 0)
        hum.scale.set(0.85, 0.95, 0.85)
        g.add(hum)
      })
    }
    if (rig.forearms[i].visible) {
      attach(rig.forearms[i], (g) => {
        const s = i === 0 ? -1 : 1
        const rad = new T.Mesh(geos.boneLong, skelMat)
        rad.position.set(-s * 0.06, -0.06, 0.14)
        rad.rotation.set(1.15, 0, s * 0.25)
        rad.scale.set(0.75, 0.88, 0.75)
        g.add(rad)
      })
    }
    if (rig.legs[i].visible) {
      attach(rig.legs[i], (g) => {
        const fem = new T.Mesh(geos.boneLong, skelMat)
        fem.position.set(0, -0.22, 0)
        fem.scale.set(1.1, 1.38, 1.1)
        const knee = new T.Mesh(geos.jointOrb, skelMat)
        knee.position.set(0, -0.44, 0.02)
        g.add(fem, knee)
      })
    }
    if (rig.shins[i].visible) {
      attach(rig.shins[i], (g) => {
        const tib = new T.Mesh(geos.boneLong, skelMat)
        tib.position.set(0, -0.22, 0)
        tib.scale.set(0.95, 1.36, 0.95)
        g.add(tib)
      })
    }
  }

  rig.disintegrateMats = mats
  rig.disintegrateUniforms = uniforms
  rig.skeletonFlash = skelGroups
  rig.skeletonFlashMat = skelMat
  return uniforms
}

/** Update Phase Disintegrator dissolve wave & glowing X-ray skeleton flash over 0..1 progress. */
export function updateDisintegrateRig(rig: SoldierRig, progress: number, time: number) {
  const u = rig.disintegrateUniforms
  if (!u) return
  const p = T.MathUtils.clamp(progress, 0, 1)
  u.uProgress.value = p
  u.uTime.value = time
  // Strong X-ray translucent flash during early phase (0.0 -> 0.42), fading as the body finishes vaporizing
  const xrayIn = T.MathUtils.smoothstep(p, 0.0, 0.08)
  const xrayOut = 1 - T.MathUtils.smoothstep(p, 0.42, 0.78)
  u.uXrayReveal.value = xrayIn * xrayOut
  if (rig.skeletonFlashMat) {
    const skelAlpha = T.MathUtils.smoothstep(p, 0.0, 0.06) * (1 - T.MathUtils.smoothstep(p, 0.34, 0.66))
    const flicker = 0.85 + 0.15 * Math.sin(time * 58)
    rig.skeletonFlashMat.opacity = skelAlpha * flicker
    if (rig.skeletonFlash) {
      const vis = skelAlpha > 0.01
      for (let i = 0; i < rig.skeletonFlash.length; i++) rig.skeletonFlash[i].visible = vis
    }
  }
}

/** Clean up Phase Disintegrator materials & X-ray skeleton overlay and restore default PBR materials. */
export function clearDisintegrateRig(rig: SoldierRig) {
  if (rig.skeletonFlash) {
    for (let i = 0; i < rig.skeletonFlash.length; i++) rig.skeletonFlash[i].removeFromParent()
    rig.skeletonFlash = undefined
  }
  if (rig.skeletonFlashMat) {
    rig.skeletonFlashMat.dispose()
    rig.skeletonFlashMat = undefined
  }
  if (rig.disintegrateMats) {
    const meshes = rig.swappableMeshes
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i]
      if (m.userData.defaultMat) m.material = m.userData.defaultMat
    }
    for (let i = 0; i < rig.disintegrateMats.length; i++) rig.disintegrateMats[i].dispose()
    rig.disintegrateMats = undefined
    rig.disintegrateUniforms = undefined
  }
}

// ============================================================================
// M-77 SAWBLADE — EXACT-PLANE GPU BISECTION & ANATOMICAL CROSS-SECTION CAPS
// ============================================================================

let _bisectCapGeos: {
  fleshDisc: T.CylinderGeometry
  innerMeat: T.CylinderGeometry
  spineCore: T.CylinderGeometry
  ribArc: T.TorusGeometry
  seamRing: T.TorusGeometry
} | null = null

function getBisectCapGeos() {
  if (_bisectCapGeos) return _bisectCapGeos
  _bisectCapGeos = {
    fleshDisc: new T.CylinderGeometry(1.0, 0.96, 0.016, 18),
    innerMeat: new T.CylinderGeometry(0.82, 0.8, 0.02, 16),
    spineCore: new T.CylinderGeometry(0.18, 0.18, 0.028, 10),
    ribArc: new T.TorusGeometry(0.74, 0.055, 6, 14, Math.PI * 1.45),
    seamRing: new T.TorusGeometry(0.99, 0.036, 6, 20),
  }
  for (const g of Object.values(_bisectCapGeos)) g.userData.shared = true
  return _bisectCapGeos
}

/** Build a wet crimson anatomical cross-section cap (muscle, severed spine vertebra, rib rim & cooling seam glow). */
function buildBisectionCapMesh(
  rx: number,
  rz: number,
  seamGlowMat: T.MeshBasicMaterial,
  showSpine = true,
): T.Group {
  const g = new T.Group()
  const geos = getBisectCapGeos()
  const outer = new T.Mesh(geos.fleshDisc, meatDark)
  outer.scale.set(rx, 1, rz)
  const inner = new T.Mesh(geos.innerMeat, meatBright)
  inner.scale.set(rx, 1, rz)
  const ring = new T.Mesh(geos.seamRing, seamGlowMat)
  ring.rotation.x = Math.PI * 0.5
  ring.scale.set(rx, rz, 1)
  g.add(outer, inner, ring)
  if (showSpine) {
    const spine = new T.Mesh(geos.spineCore, boneCol)
    spine.position.set(0, 0, -rz * 0.34)
    spine.scale.set(rx * 0.85, 1, rz * 0.85)
    const ribs = new T.Mesh(geos.ribArc, boneCol)
    ribs.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.775)
    ribs.scale.set(rx * 0.92, rz * 0.82, 1)
    g.add(spine, ribs)
  }
  g.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.isBisectCap = true
  })
  return g
}

const _biInv = new T.Matrix4()
const _biLocalPt = new T.Vector3()
const _biLocalNorm = new T.Vector3()
const _biWorldCenter = new T.Vector3()
const _biUp = new T.Vector3(0, 1, 0)
const _biQuat = new T.Quaternion()

/**
 * Configure a soldier rig as one severed half (`side = +1` or `-1`) of an exact world-space cut plane!
 * - Classifies every anatomical bone relative to `(cutPointW, cutNormalW * side)`.
 * - Hides bones wholly on the opposite side of the plane.
 * - Injects exact mesh-local GPU clipping into every bone intersected by the plane (so the cut stays
 *   razor-locked to each bone even as both severed halves tumble in Rapier3D physics!).
 * - Attaches glistening wet anatomical flesh & severed spine cross-section caps right on the cut plane!
 */
export function applyBisectionHalf(
  rig: SoldierRig,
  cutPointW: T.Vector3,
  cutNormalW: T.Vector3,
  side: 1 | -1,
  seamGlowU: { value: number },
  seamRingMat: T.MeshBasicMaterial,
): { keptBones: Set<BoneId>; splitBones: Set<BoneId> } {
  clearBisectionRig(rig)
  rig.root.updateMatrixWorld(true)

  const signedNorm = cutNormalW.clone().normalize().multiplyScalar(side)
  const keptBones = new Set<BoneId>()
  const splitBones = new Set<BoneId>()
  const clipBones = new Set<BoneId>()

  type BoneCheck = { id: BoneId; obj: T.Object3D; localCenter: [number, number, number]; radius: number }
  const checks: BoneCheck[] = [
    { id: 'pelvis', obj: rig.pelvis, localCenter: [0, 0, 0], radius: 0.21 },
    { id: 'chest', obj: rig.body, localCenter: [0, 0.25, 0], radius: 0.31 },
    { id: 'head', obj: rig.head, localCenter: [0, 0.16, 0.02], radius: 0.18 },
    { id: 'armR', obj: rig.arms[0], localCenter: [0, -0.15, 0], radius: 0.18 },
    { id: 'forearmR', obj: rig.forearms[0], localCenter: [0.06, -0.06, 0.14], radius: 0.18 },
    { id: 'armL', obj: rig.arms[1], localCenter: [0, -0.15, 0], radius: 0.18 },
    { id: 'forearmL', obj: rig.forearms[1], localCenter: [-0.06, -0.06, 0.14], radius: 0.18 },
    { id: 'legR', obj: rig.legs[0], localCenter: [0, -0.22, 0], radius: 0.24 },
    { id: 'shinR', obj: rig.shins[0], localCenter: [0, -0.23, 0.02], radius: 0.25 },
    { id: 'legL', obj: rig.legs[1], localCenter: [0, -0.22, 0], radius: 0.24 },
    { id: 'shinL', obj: rig.shins[1], localCenter: [0, -0.23, 0.02], radius: 0.25 },
  ]

  for (const c of checks) {
    if (!c.obj.visible) continue
    _biWorldCenter.set(c.localCenter[0], c.localCenter[1], c.localCenter[2]).applyMatrix4(c.obj.matrixWorld)
    const sd = _biWorldCenter.sub(cutPointW).dot(signedNorm)
    if (sd < -c.radius) continue
    keptBones.add(c.id)
    if (sd <= c.radius) {
      splitBones.add(c.id)
      clipBones.add(c.id)
    }
  }

  // Keep arm/leg parent groups when their child segment is kept; head-only neck cuts do NOT force a 26kg chest collider!
  if (keptBones.has('forearmR') && !keptBones.has('armR')) {
    keptBones.add('armR')
    clipBones.add('armR')
  }
  if (keptBones.has('forearmL') && !keptBones.has('armL')) {
    keptBones.add('armL')
    clipBones.add('armL')
  }
  if (keptBones.has('shinR') && !keptBones.has('legR')) {
    keptBones.add('legR')
    clipBones.add('legR')
  }
  if (keptBones.has('shinL') && !keptBones.has('legL')) {
    keptBones.add('legL')
    clipBones.add('legL')
  }
  // Guarantee at least one core rigid body so neither half can ever be empty
  if (keptBones.size === 0) {
    keptBones.add(side > 0 ? 'chest' : 'pelvis')
    splitBones.add(side > 0 ? 'chest' : 'pelvis')
    clipBones.add(side > 0 ? 'chest' : 'pelvis')
  }

  // Hide wholly excluded bone groups on this half (keep rig.body visible as transform container if head/arms survived without chest!)
  const bodyNeededAsParent =
    !keptBones.has('chest') && (keptBones.has('head') || keptBones.has('armR') || keptBones.has('armL'))
  const groupByBone: Record<BoneId, T.Object3D> = {
    pelvis: rig.pelvis,
    chest: rig.body,
    head: rig.head,
    armR: rig.arms[0],
    forearmR: rig.forearms[0],
    armL: rig.arms[1],
    forearmL: rig.forearms[1],
    legR: rig.legs[0],
    shinR: rig.shins[0],
    legL: rig.legs[1],
    shinL: rig.shins[1],
  }
  for (const id of Object.keys(groupByBone) as BoneId[]) {
    if (!keptBones.has(id)) {
      if (id === 'chest' && bodyNeededAsParent) {
        // Hide torso visual sub-groups while keeping rig.body container visible for head/arms!
        rig.torsoIntact.visible = false
        rig.torsoDamaged.visible = false
        rig.torsoRuptured.visible = false
        rig.plateIntact.visible = false
        rig.plateDamaged.visible = false
        rig.plateBreached.visible = false
      } else {
        groupByBone[id].visible = false
      }
    }
  }
  // Hide held weapon on bisected halves (dropped separately)
  rig.weaponMount.visible = false

  // Apply exact mesh-local clip-plane shader ONLY to meshes belonging directly to clipped bones!
  const bisectMats: T.MeshStandardMaterial[] = []
  const childBoneRoots = new Set<T.Object3D>([
    rig.head,
    rig.arms[0],
    rig.arms[1],
    rig.forearms[0],
    rig.forearms[1],
    rig.shins[0],
    rig.shins[1],
  ])

  const clipDirectMeshes = (boneRoot: T.Object3D) => {
    const visit = (node: T.Object3D) => {
      if (node !== boneRoot && childBoneRoots.has(node)) return
      if (
        node instanceof T.Mesh &&
        !node.userData.isVitalOverlay &&
        !node.userData.isCryoCrust &&
        !node.userData.isBisectCap
      ) {
        const orig = (node.userData.defaultMat ?? node.material) as T.Material
        if (!Array.isArray(orig)) {
          _biInv.copy(node.matrixWorld).invert()
          _biLocalPt.copy(cutPointW).applyMatrix4(_biInv)
          // Transform normal cleanly into mesh-local space using inverse-transpose (= transpose of matrixWorld!)
          const e = node.matrixWorld.elements
          _biLocalNorm
            .set(
              e[0] * signedNorm.x + e[1] * signedNorm.y + e[2] * signedNorm.z,
              e[4] * signedNorm.x + e[5] * signedNorm.y + e[6] * signedNorm.z,
              e[8] * signedNorm.x + e[9] * signedNorm.y + e[10] * signedNorm.z,
            )
            .normalize()
          const planeD = -_biLocalNorm.dot(_biLocalPt)
          const cloned =
            orig instanceof T.MeshStandardMaterial
              ? orig.clone()
              : new T.MeshStandardMaterial({ color: 0x3b444c, roughness: 0.72 })
          applyBisectionClipShader(cloned, {
            uCutPlane: { value: new T.Vector4(_biLocalNorm.x, _biLocalNorm.y, _biLocalNorm.z, planeD) },
            uSeamGlow: seamGlowU,
          })
          node.material = cloned
          bisectMats.push(cloned)
        }
      }
      for (let i = 0; i < node.children.length; i++) visit(node.children[i])
    }
    visit(boneRoot)
  }

  for (const id of clipBones) {
    clipDirectMeshes(groupByBone[id])
  }

  // Attach wet crimson anatomical cross-section cap(s) onto split core bones right at the exact cut plane!
  const bisectCaps: T.Object3D[] = []
  const capTargets: readonly [BoneId, T.Object3D, number, number, boolean][] = [
    ['chest', rig.body, 0.165, 0.118, true],
    ['pelvis', rig.pelvis, 0.15, 0.105, true],
    ['head', rig.head, 0.092, 0.096, false],
  ]
  for (const [id, obj, rx, rz, showSpine] of capTargets) {
    if (!splitBones.has(id) || !obj.visible) continue
    _biInv.copy(obj.matrixWorld).invert()
    _biLocalPt.copy(cutPointW).applyMatrix4(_biInv)
    // Keep cap neatly clamped inside the bone's anatomical envelope so diagonal/vertical caps never poke outside!
    if (id === 'chest') {
      _biLocalPt.x = T.MathUtils.clamp(_biLocalPt.x, -0.14, 0.14)
      _biLocalPt.y = T.MathUtils.clamp(_biLocalPt.y, 0.03, 0.45)
      _biLocalPt.z = T.MathUtils.clamp(_biLocalPt.z, -0.09, 0.09)
    } else if (id === 'pelvis') {
      _biLocalPt.x = T.MathUtils.clamp(_biLocalPt.x, -0.12, 0.12)
      _biLocalPt.y = T.MathUtils.clamp(_biLocalPt.y, -0.06, 0.08)
      _biLocalPt.z = T.MathUtils.clamp(_biLocalPt.z, -0.08, 0.08)
    } else {
      _biLocalPt.x = T.MathUtils.clamp(_biLocalPt.x, -0.06, 0.06)
      _biLocalPt.y = T.MathUtils.clamp(_biLocalPt.y, 0.04, 0.28)
      _biLocalPt.z = T.MathUtils.clamp(_biLocalPt.z, -0.06, 0.07)
    }
    const e = obj.matrixWorld.elements
    _biLocalNorm
      .set(
        e[0] * signedNorm.x + e[1] * signedNorm.y + e[2] * signedNorm.z,
        e[4] * signedNorm.x + e[5] * signedNorm.y + e[6] * signedNorm.z,
        e[8] * signedNorm.x + e[9] * signedNorm.y + e[10] * signedNorm.z,
      )
      .normalize()
    // Orient cylinder cap (+Y axis) along the cut plane normal, sizing width based on vertical vs horizontal plane!
    const vertFactor = Math.abs(_biLocalNorm.y)
    const capRx = T.MathUtils.lerp(id === 'chest' ? 0.19 : rx, rx, vertFactor)
    const capRz = T.MathUtils.lerp(id === 'chest' ? 0.11 : rz, rz, vertFactor)
    const cap = buildBisectionCapMesh(capRx, capRz, seamRingMat, showSpine)
    cap.position.copy(_biLocalPt).addScaledVector(_biLocalNorm, 0.004)
    _biQuat.setFromUnitVectors(_biUp, _biLocalNorm)
    cap.quaternion.copy(_biQuat)
    obj.add(cap)
    bisectCaps.push(cap)
  }

  rig.bisectMats = bisectMats
  rig.bisectCaps = bisectCaps
  rig.bisectActive = true
  return { keptBones, splitBones }
}

/** Restore a soldier rig cleanly after bisection (on respawn, corpse clear, or disposal). */
export function clearBisectionRig(rig: SoldierRig) {
  if (!rig.bisectActive && !rig.bisectMats && !rig.bisectCaps) return
  if (rig.bisectCaps) {
    for (let i = 0; i < rig.bisectCaps.length; i++) rig.bisectCaps[i].removeFromParent()
    rig.bisectCaps = undefined
  }
  if (rig.bisectMats) {
    const meshes = rig.swappableMeshes
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i]
      if (m.userData.defaultMat) m.material = m.userData.defaultMat
    }
    for (let i = 0; i < rig.bisectMats.length; i++) rig.bisectMats[i].dispose()
    rig.bisectMats = undefined
  }
  rig.pelvis.visible = true
  rig.body.visible = true
  rig.head.visible = true
  rig.arms[0].visible = true
  rig.arms[1].visible = true
  rig.forearms[0].visible = true
  rig.forearms[1].visible = true
  rig.legs[0].visible = true
  rig.legs[1].visible = true
  rig.shins[0].visible = true
  rig.shins[1].visible = true
  rig.weaponMount.visible = true
  rig.bisectActive = false
}

function tube(p: T.Object3D, color: Paint, z: number, r: number, l: number, x = 0, y = 0) {
  return cylinder(p, color, x, y, z, r, l, 12).rotateX(Math.PI / 2)
}

/**
 * Anatomically sculpted dismemberment stump with shredded blood-soaked cloth cuff,
 * glistening wet muscle bundles, dangling tendon shreds, and jagged obliquely fractured marrow-cored bone!
 */
function makeStumpTemplate(
  x: number,
  y: number,
  z: number,
  r: number,
  dir: 'up' | 'down' | 'side',
  sideSign = 1,
  cuffColor = 0x2d2420,
) {
  const g = new T.Group()
  g.position.set(x, y, z)
  const cuffMat = fabric(cuffColor, 0.9)

  if (dir === 'up') {
    // Decapitated neck: frayed blood-soaked collar + layered sternocleidomastoid muscle lobes +
    // ringed hyaline-cartilage trachea + carotid stubs + fractured cervical vertebra!
    cylinder(g, cuffMat, 0, -0.006, 0, r * 1.14, 0.036, 12, r * 1.04)
    cylinder(g, fatTrim, 0, 0.014, 0, r * 1.02, 0.014, 12)
    cylinder(g, meatBright, 0, 0.026, 0, r * 0.96, 0.044, 12)
    // Uneven organic torn neck muscle lobes
    sphere(g, meatDark, 0.036, 0.044, 0.012, r * 0.42, 8, 6).scale.set(1.1, 0.65, 1.0)
    sphere(g, meatBright, -0.034, 0.042, 0.016, r * 0.4, 8, 6).scale.set(1.0, 0.62, 1.1)
    sphere(g, meatWall, 0, 0.046, -0.032, r * 0.48, 8, 6).scale.set(1.3, 0.6, 0.9)
    // Exposed ringed cartilage trachea & recessed dark esophagus lumen
    cylinder(g, cartilageCol, 0, 0.056, 0.03, r * 0.25, 0.034, 10)
    cylinder(g, meatDeep, 0, 0.06, 0.03, r * 0.17, 0.036, 8)
    for (const s of [-1, 1]) {
      cylinder(g, meatDeep, s * 0.028, 0.052, 0.014, r * 0.1, 0.024, 6) // Severed carotid artery lumens
    }
    // Fractured protruding cervical spine vertebra with dark spongy red marrow
    cylinder(g, boneCol, 0, 0.072, -0.022, r * 0.3, 0.072, 9, r * 0.24)
    cylinder(g, marrowCol, 0, 0.078, -0.022, r * 0.14, 0.072, 7)
    // Jagged oblique bone splinter shard
    const shard = cylinder(g, boneCol, 0.012, 0.098, -0.026, r * 0.12, 0.034, 5, 0.002)
    shard.rotation.z = -0.32
  } else if (dir === 'down') {
    // Severed thigh: tattered blood-soaked trouser flaps + layered quadriceps/hamstring lobes + splintered femur!
    cylinder(g, cuffMat, 0, 0.0, 0, r * 1.14, 0.048, 12, r * 1.02)
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3
      const flap = box(
        g,
        cuffMat,
        Math.cos(a) * r * 0.98,
        -0.028,
        Math.sin(a) * r * 0.98,
        0.048,
        0.052,
        0.014,
      )
      flap.rotation.set(Math.sin(a) * 0.28, -a, Math.cos(a) * 0.28)
    }
    cylinder(g, fatTrim, 0, -0.02, 0, r * 0.98, 0.014, 12)
    cylinder(g, meatBright, 0, -0.036, 0, r * 0.95, 0.052, 12)
    sphere(g, meatDark, -0.024, -0.056, 0.022, r * 0.48, 8, 6).scale.set(1.0, 0.72, 1.0)
    sphere(g, meatBright, 0.028, -0.058, -0.018, r * 0.45, 8, 6).scale.set(1.1, 0.7, 1.0)
    // Hanging torn sinew/artery shreds
    capsule(g, meatDark, 0.032, -0.088, 0.024, 0.011, 0.042, 3, 6).rotation.z = 0.22
    capsule(g, meatBright, -0.028, -0.082, -0.02, 0.009, 0.038, 3, 6).rotation.z = -0.18
    // Splintered cortical femur shaft + hollow red marrow + oblique jagged bone spike
    cylinder(g, boneCol, 0, -0.084, 0, r * 0.31, 0.084, 9, r * 0.26)
    cylinder(g, marrowCol, 0, -0.09, 0, r * 0.15, 0.084, 7)
    const spike = cylinder(g, boneCol, -0.012, -0.122, 0.008, r * 0.13, 0.042, 5, 0.003)
    spike.rotation.set(0.25, 0, 0.3)
  } else {
    // Severed shoulder/arm: frayed sleeve cuff + wet torn deltoid/biceps lobes + protruding splintered humerus!
    cylinder(g, cuffMat, -sideSign * 0.016, 0, 0, r * 1.14, 0.042, 12, r * 1.02).rotation.z = Math.PI / 2
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4
      const flap = box(
        g,
        cuffMat,
        sideSign * 0.012,
        Math.cos(a) * r * 0.96,
        Math.sin(a) * r * 0.96,
        0.046,
        0.044,
        0.014,
      )
      flap.rotation.x = a
    }
    cylinder(g, fatTrim, sideSign * 0.004, 0, 0, r * 0.98, 0.014, 12).rotation.z = Math.PI / 2
    cylinder(g, meatBright, sideSign * 0.014, 0, 0, r * 0.94, 0.05, 12).rotation.z = Math.PI / 2
    sphere(g, meatDark, sideSign * 0.038, -0.014, 0.016, r * 0.44, 8, 6).scale.set(0.7, 1.0, 1.0)
    sphere(g, meatBright, sideSign * 0.036, 0.018, -0.014, r * 0.42, 8, 6).scale.set(0.7, 1.0, 1.0)
    // Dangling torn wet bicep tendon strand
    capsule(g, meatDark, sideSign * 0.046, -0.044, 0.014, 0.009, 0.04, 3, 6).rotation.z = sideSign * 0.35
    // Protruding jagged fractured humerus bone + marrow core + sharp splinter
    cylinder(g, boneCol, sideSign * 0.058, 0, 0, r * 0.29, 0.078, 9, r * 0.24).rotation.z = Math.PI / 2
    cylinder(g, marrowCol, sideSign * 0.064, 0, 0, r * 0.14, 0.078, 7).rotation.z = Math.PI / 2
    const spike = cylinder(g, boneCol, sideSign * 0.094, 0.009, 0.005, r * 0.12, 0.036, 5, 0.002)
    spike.rotation.z = -sideSign * (Math.PI / 2 + 0.26)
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

export function soldierPalette(role: SoldierRole, variant = 0, team: SoldierTeam = 'enemy') {
  const skin = skinTones[variant % skinTones.length]
  if (team === 'friendly') {
    // Task Force Aegis: sleek dark navy-graphite / tactical slate uniforms with titanium plates
    // for instant high-contrast visual IFF against desert olive/tan Syndicate troops!
    switch (role) {
      case 'recon':
        return {
          skin,
          shirt: 0x2d3f50,
          shirtCamoA: 0x21303f,
          shirtCamoB: 0x41586c,
          pants: 0x1f2a36,
          pantsCamoA: 0x161f29,
          pantsCamoB: 0x2c3b4a,
          vest: 0x243444,
          plate: 0x354e64,
          helmet: 0x2a3b4c,
          trim: 0x3a6a84,
          pad: 0x19212a,
        }
      case 'heavy':
        return {
          skin,
          shirt: 0x1e2834,
          shirtCamoA: 0x161e28,
          shirtCamoB: 0x2a3746,
          pants: 0x19222c,
          pantsCamoA: 0x121922,
          pantsCamoB: 0x24303d,
          vest: 0x182430,
          plate: 0x365068,
          helmet: 0x213140,
          trim: 0x447c99,
          pad: 0x141b24,
        }
      case 'medic':
        return {
          skin,
          shirt: 0x324658,
          shirtCamoA: 0x253646,
          shirtCamoB: 0x486278,
          pants: 0x22303e,
          pantsCamoA: 0x19242f,
          pantsCamoB: 0x304252,
          vest: 0x26394a,
          plate: 0x3b5870,
          helmet: 0x293d4f,
          trim: 0x44809e,
          pad: 0x1a222b,
        }
      case 'marksman':
        return {
          skin,
          shirt: 0x283847,
          shirtCamoA: 0x1e2c39,
          shirtCamoB: 0x3b5064,
          pants: 0x202d3a,
          pantsCamoA: 0x17222c,
          pantsCamoB: 0x2d3e4e,
          vest: 0x243444,
          plate: 0x344e65,
          helmet: 0x283a4a,
          trim: 0x3f7894,
          pad: 0x182028,
        }
      case 'grenadier':
        return {
          skin,
          shirt: 0x243240,
          shirtCamoA: 0x1a2632,
          shirtCamoB: 0x35495c,
          pants: 0x1c2733,
          pantsCamoA: 0x151e28,
          pantsCamoB: 0x293746,
          vest: 0x283a4d,
          plate: 0x3a5670,
          helmet: 0x243647,
          trim: 0x427c9a,
          pad: 0x171f28,
        }
      default:
        return {
          skin,
          shirt: variant % 2 ? 0x263646 : 0x2c3e50,
          shirtCamoA: 0x1c2936,
          shirtCamoB: 0x3b5268,
          pants: 0x1f2b38,
          pantsCamoA: 0x17212c,
          pantsCamoB: 0x2d3d4e,
          vest: 0x233343,
          plate: 0x365068,
          helmet: 0x243546,
          trim: 0x3c7692,
          pad: 0x182028,
        }
    }
  }
  switch (role) {
    case 'rifleman':
      return {
        skin,
        shirt: variant % 2 ? 0x4d5940 : 0x556047,
        shirtCamoA: 0x3b4431,
        shirtCamoB: 0x7b6d52,
        pants: variant % 2 ? 0x8f7c5e : 0x7a6a50,
        pantsCamoA: 0x675740,
        pantsCamoB: 0x9e8c6e,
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
        shirtCamoA: 0x9b7e58,
        shirtCamoB: 0xd0b892,
        pants: 0x52594a,
        pantsCamoA: 0x3f4638,
        pantsCamoB: 0x6d6952,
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
        shirtCamoA: 0x262c32,
        shirtCamoB: 0x434d56,
        pants: 0x2a3036,
        pantsCamoA: 0x1f2429,
        pantsCamoB: 0x384048,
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
        shirtCamoA: 0x887454,
        shirtCamoB: 0xb9a480,
        pants: 0x6c5e47,
        pantsCamoA: 0x564b38,
        pantsCamoB: 0x827358,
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
        shirtCamoA: 0x635c41,
        shirtCamoB: 0xa69472,
        pants: 0x685c48,
        pantsCamoA: 0x524938,
        pantsCamoB: 0x7e7159,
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
        shirtCamoA: 0x464238,
        shirtCamoB: 0x746b58,
        pants: 0x49533f,
        pantsCamoA: 0x384130,
        pantsCamoB: 0x5e6750,
        vest: 0x8b7454,
        plate: 0x685942,
        helmet: 0x9c8663,
        trim: 0x3b4036,
        pad: 0x272a25,
      }
    case 'director':
      return {
        skin: 0xdcb394,
        shirt: 0xe6eaee,
        shirtCamoA: 0xdbe0e6,
        shirtCamoB: 0xf0f3f6,
        pants: 0x222933,
        pantsCamoA: 0x1c222a,
        pantsCamoB: 0x2c3440,
        vest: 0x1c222a,
        plate: 0x2c3642,
        helmet: 0x1c222a,
        trim: 0xd4a43c,
        pad: 0x1a1f26,
      }
  }
}

function buildWeaponTemplate(role: SoldierRole) {
  const w = new T.Group()
  const barrelLen =
    role === 'marksman'
      ? 0.52
      : role === 'recon' || role === 'director'
        ? 0.24
        : role === 'heavy'
          ? 0.36
          : 0.34
  const zMuzzle =
    role === 'marksman'
      ? 0.86
      : role === 'recon' || role === 'director'
        ? 0.56
        : role === 'heavy'
          ? 0.68
          : 0.66
  // Collapsible tactical stock + buffer tube
  tube(w, gunMetal, -0.1, 0.017, 0.14, 0, 0.032)
  box(w, gunDark, 0, 0.008, -0.2, 0.042, 0.098, 0.19, 0.009)
  // Upper & lower receiver + charging handle + top Picatinny rail
  box(w, gunMetal, 0, 0.032, 0.08, 0.054, 0.084, 0.32, 0.009)
  box(w, gunDark, 0, 0.076, 0.1, 0.028, 0.014, 0.36, 0.003)
  box(w, gunDark, 0, -0.055, -0.02, 0.036, 0.11, 0.05, 0.007).rotation.x = 0.26
  // Perforated tactical M-LOK handguard + cylindrical free-float barrel + flash hider
  box(
    w,
    role === 'marksman' ? polymer(0x6c5e47, 0.62) : role === 'director' ? gunEdge : gunDark,
    0,
    0.036,
    0.24 + barrelLen * 0.3,
    0.048,
    0.062,
    barrelLen * 0.72,
    0.009,
  )
  tube(
    w,
    gunMetal,
    0.24 + barrelLen * 0.72,
    role === 'recon' || role === 'director' ? 0.019 : 0.013,
    barrelLen * 0.58,
    0,
    0.042,
  )
  tube(w, gunEdge, zMuzzle - 0.025, 0.018, 0.055, 0, 0.042)
  if (role === 'recon' || role === 'director') {
    tube(w, gunDark, zMuzzle - 0.07, 0.024, 0.18, 0, 0.042)
    box(w, gunDark, 0, -0.02, 0.33, 0.026, 0.085, 0.028, 0.006)
    box(w, role === 'director' ? brass : gunMetal, 0, -0.07, 0.14, 0.028, 0.15, 0.038, 0.006).rotation.x =
      -0.12
    if (role === 'recon') {
      // Underslung compact CQB auto-scattergun tube (Super Soldier PDW + Scattergun combo!)
      tube(w, gunEdge, 0.36, 0.02, 0.24, 0, -0.004)
      box(w, polymer(0xc84624, 0.44, 0.14), 0, -0.004, 0.26, 0.032, 0.028, 0.056, 0.005)
    }
    if (role === 'director') {
      box(w, brass, 0, 0.082, 0.12, 0.038, 0.028, 0.09, 0.005)
    }
  } else if (role === 'heavy') {
    cylinder(w, gunDark, 0, -0.065, 0.16, 0.072, 0.068, 14).rotation.x = Math.PI / 2
    box(w, gunEdge, 0, 0.078, 0.24, 0.034, 0.022, 0.34, 0.004)
    box(w, gunDark, 0, 0.098, 0.12, 0.044, 0.046, 0.092, 0.006)
  } else if (role === 'marksman') {
    box(w, gunDark, 0, -0.055, 0.15, 0.034, 0.12, 0.068, 0.006)
    tube(w, gunDark, 0.12, 0.023, 0.28, 0, 0.114)
    tube(w, gunEdge, 0.25, 0.031, 0.058, 0, 0.114)
    tube(w, lensMat, 0.278, 0.025, 0.008, 0, 0.114)
    box(w, gunMetal, 0, 0.082, 0.06, 0.022, 0.034, 0.022)
    box(w, gunMetal, 0, 0.082, 0.17, 0.022, 0.034, 0.022)
    // EM hyper-velocity rail accelerator rails along barrel shroud
    for (const s of [-1, 1]) {
      tube(w, gunDark, 0.44, 0.009, 0.21, s * 0.034, 0.008)
      box(w, polymer(0x28c8e6, 0.32, 0.4), s * 0.028, 0.046, 0.56, 0.009, 0.014, 0.32, 0.002)
    }
  } else if (role === 'medic') {
    // Thermal Plasma Carbine coils + heat-sink shroud
    box(w, gunDark, 0, -0.068, 0.16, 0.034, 0.145, 0.062, 0.007).rotation.x = -0.16
    box(w, gunEdge, 0, 0.084, 0.11, 0.042, 0.042, 0.088, 0.007)
    for (let k = 0; k < 3; k++) {
      box(w, polymer(0xff7824, 0.35, 0.3), 0, 0.042, 0.31 + k * 0.068, 0.056, 0.024, 0.022, 0.004)
    }
  } else if (role === 'grenadier') {
    box(w, gunDark, 0, -0.068, 0.14, 0.036, 0.145, 0.064, 0.007).rotation.x = -0.15
    tube(w, gunDark, 0.36, 0.025, 0.28, 0, -0.004)
    box(w, gunEdge, 0, 0.084, 0.11, 0.044, 0.044, 0.09, 0.007)
    box(w, brass, 0, -0.004, 0.24, 0.04, 0.036, 0.052, 0.006)
  } else {
    box(w, gunDark, 0, -0.068, 0.16, 0.034, 0.145, 0.062, 0.007).rotation.x = -0.16
    box(w, gunEdge, 0, 0.084, 0.11, 0.042, 0.042, 0.088, 0.007)
    box(w, gunDark, 0, 0.074, 0.47, 0.016, 0.036, 0.024)
  }
  bakeShared(w)
  return { weapon: w, zMuzzle }
}

/** Smooth curved Ops-Core FAST / ACH ballistic helmet shell sculpted via LatheGeometry (NOT a box!) */
function addHelmetDome(
  parent: T.Object3D,
  mat: Paint,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  yOffset = 0.196,
) {
  const pts: [number, number][] = [
    [0.144, -0.028],
    [0.146, 0.012],
    [0.141, 0.054],
    [0.125, 0.092],
    [0.096, 0.12],
    [0.052, 0.138],
    [0.0, 0.144],
  ]
  const dome = lathe(parent, mat, pts, 0, yOffset, 0.008, 16)
  dome.scale.set(scaleX, scaleY, scaleZ)
  return dome
}

function buildHeadgear(role: SoldierRole, pal: ReturnType<typeof soldierPalette>) {
  const hg = new T.Group()
  const helmetMat =
    role === 'recon' || role === 'medic' ? fabric(pal.helmet, 0.9) : polymer(pal.helmet, 0.5, 0.12)
  const trimMat = polymer(pal.trim, 0.56, 0.14)
  if (role === 'rifleman') {
    // Contoured Ops-Core FAST high-cut ballistic helmet + rear occipital skirt + Wilcox NVG shroud + ARC rails
    addHelmetDome(hg, helmetMat, 1.0, 1.0, 1.06, 0.19)
    box(hg, helmetMat, 0, 0.162, -0.054, 0.256, 0.084, 0.14, 0.032)
    // Front Wilcox aluminum NVG shroud + Velcro top/rear ID patches + ARC rails
    box(hg, trimMat, 0, 0.244, 0.156, 0.054, 0.058, 0.024, 0.006)
    box(hg, buckleMat, 0, 0.244, 0.167, 0.034, 0.036, 0.008, 0.003)
    box(hg, trimMat, 0, 0.215, -0.144, 0.112, 0.056, 0.034, 0.008) // Rear counterweight battery pouch
    for (const s of [-1, 1]) {
      box(hg, trimMat, s * 0.142, 0.194, 0.014, 0.02, 0.036, 0.155, 0.006)
      box(hg, strapCol, s * 0.118, 0.1, 0.032, 0.013, 0.125, 0.016)
    }
    // Curved ballistic goggles parked on helmet brow
    box(hg, strapCol, 0, 0.224, 0.142, 0.226, 0.056, 0.048, 0.014)
    box(hg, lensMat, 0, 0.224, 0.164, 0.192, 0.038, 0.02, 0.008)
    cylinder(hg, strapCol, 0, 0.216, 0.008, 0.147, 0.026, 16)
  } else if (role === 'recon') {
    // Organic curved wide-brim tactical desert boonie hat with foliage band & chin cord
    const booniePts: [number, number][] = [
      [0.224, -0.008],
      [0.19, 0.004],
      [0.136, 0.014],
      [0.132, 0.052],
      [0.122, 0.094],
      [0.092, 0.104],
      [0.0, 0.102],
    ]
    lathe(hg, helmetMat, booniePts, 0, 0.218, 0.014, 18)
    cylinder(hg, trimMat, 0, 0.246, 0.014, 0.136, 0.024, 16)
    for (const s of [-1, 1])
      box(hg, trimMat, s * 0.17, 0.236, 0.016, 0.058, 0.016, 0.088, 0.005).rotation.z = -s * 0.34
  } else if (role === 'heavy') {
    // Reinforced Level III+ titanium-ceramic assault helmet + dual articulated PVS-31 night vision tubes!
    addHelmetDome(hg, helmetMat, 1.07, 1.08, 1.12, 0.19)
    box(hg, helmetMat, 0, 0.158, -0.05, 0.278, 0.11, 0.16, 0.034)
    box(hg, trimMat, 0, 0.268, 0.164, 0.072, 0.064, 0.044, 0.009)
    box(hg, trimMat, 0, 0.22, -0.158, 0.132, 0.068, 0.046, 0.01) // Counterweight battery pack
    for (const s of [-1, 1]) {
      const nvg = group(hg, s * 0.042, 0.322, 0.168)
      nvg.rotation.x = -0.62
      tube(nvg, gunDark, 0.022, 0.022, 0.098)
      tube(nvg, gunEdge, 0.066, 0.024, 0.016)
      tube(nvg, nvgLens, 0.074, 0.018, 0.012)
      box(hg, trimMat, s * 0.154, 0.194, 0.02, 0.024, 0.052, 0.165, 0.008)
    }
    box(hg, gunDark, 0, 0.196, 0.168, 0.236, 0.038, 0.04, 0.009)
  } else if (role === 'medic') {
    // Contoured tactical operator baseball cap with curved crown, curved visor brim & high-contrast med cross
    const capPts: [number, number][] = [
      [0.132, 0.0],
      [0.13, 0.046],
      [0.114, 0.088],
      [0.076, 0.114],
      [0.0, 0.122],
    ]
    lathe(hg, helmetMat, capPts, 0, 0.196, 0.01, 16).scale.set(1.0, 1.0, 1.06)
    box(hg, helmetMat, 0, 0.198, 0.168, 0.204, 0.018, 0.135, 0.009).rotation.x = 0.13
    box(hg, whiteCloth, 0, 0.244, 0.138, 0.058, 0.05, 0.014, 0.003)
    box(hg, medRed, 0, 0.244, 0.146, 0.036, 0.013, 0.006)
    box(hg, medRed, 0, 0.244, 0.146, 0.013, 0.036, 0.006)
  } else if (role === 'grenadier') {
    // Up-armored ECH/IHPS combat helmet + amber-tinted blast goggles + rear counterweight pack
    addHelmetDome(hg, helmetMat, 1.03, 1.03, 1.08, 0.19)
    box(hg, helmetMat, 0, 0.164, -0.052, 0.264, 0.092, 0.145, 0.032)
    box(hg, strapCol, 0, 0.222, 0.152, 0.234, 0.058, 0.048, 0.014)
    box(hg, amberLens, 0, 0.222, 0.172, 0.202, 0.04, 0.02, 0.008)
    box(hg, trimMat, 0, 0.24, -0.142, 0.132, 0.07, 0.046, 0.01)
  } else if (role === 'director') {
    // Swept sculpted silver executive hair + wireless gold/obsidian tactical comms earpiece
    const hairDome = sphere(hg, fabric(0xb6bec8, 0.82), 0, 0.214, 0.006, 0.13, 14, 10)
    hairDome.scale.set(0.98, 0.72, 1.06)
    box(hg, gunDark, 0.128, 0.156, 0.014, 0.028, 0.052, 0.048, 0.01)
    box(hg, brass, 0.142, 0.156, 0.02, 0.01, 0.024, 0.028, 0.003)
  } else {
    // Marksman scrimmed dome helmet draped with layered 3D arid-camo foliage strips
    addHelmetDome(hg, helmetMat, 1.0, 0.99, 1.05, 0.19)
    for (let i = 0; i < 8; i++) {
      const a = i * 0.82
      box(
        hg,
        i % 2 ? fabric(pal.trim, 0.94) : fabric(0x9b8a64, 0.94),
        Math.sin(a) * 0.122,
        0.24 + (i % 2) * 0.028,
        0.01 + Math.cos(a) * 0.132,
        0.072,
        0.032,
        0.068,
        0.009,
      ).rotation.set(0.24 * ((i % 3) - 1), a, 0.28)
    }
    cylinder(hg, strapCol, 0, 0.208, 0.008, 0.148, 0.024, 16)
  }
  return bakeShared(hg)
}

function buildHeadgearDamaged(role: SoldierRole, pal: ReturnType<typeof soldierPalette>) {
  const hg = new T.Group()
  if (ROLES[role].helmetMax <= 0) {
    hg.visible = false
    return hg
  }
  const kevlar = fabric(0x1f2225, 0.94)
  const crack = polymer(0x101113, 0.88)
  const shell = polymer(pal.helmet, 0.72, 0.06)
  const trimMat = polymer(pal.trim, 0.72, 0.08)

  if (role === 'heavy') {
    addHelmetDome(hg, kevlar, 1.02, 1.03, 1.06, 0.19)
    box(hg, kevlar, 0, 0.16, -0.048, 0.272, 0.104, 0.152, 0.028)
    box(hg, shell, 0.062, 0.242, 0.02, 0.175, 0.154, 0.28, 0.042).rotation.z = -0.06
    box(hg, shell, -0.095, 0.22, -0.045, 0.115, 0.135, 0.205, 0.03).rotation.z = 0.09
    box(hg, crack, -0.018, 0.262, 0.152, 0.145, 0.016, 0.018).rotation.z = 0.58
    box(hg, crack, 0.042, 0.215, 0.152, 0.11, 0.014, 0.016).rotation.z = -0.74
    box(hg, crack, -0.035, 0.312, 0.045, 0.16, 0.014, 0.018).rotation.y = 0.42
    box(hg, trimMat, 0.008, 0.268, 0.16, 0.062, 0.056, 0.04, 0.006).rotation.z = -0.14
    const nvgR = group(hg, -0.04, 0.316, 0.162)
    nvgR.rotation.set(-0.46, 0.18, 0.38)
    tube(nvgR, gunDark, 0.018, 0.021, 0.082)
    tube(nvgR, crack, 0.058, 0.016, 0.014)
    box(hg, trimMat, 0.15, 0.19, 0.025, 0.022, 0.048, 0.15, 0.005)
    box(hg, gunDark, 0.02, 0.194, 0.164, 0.185, 0.036, 0.036, 0.005).rotation.z = -0.08
  } else if (role === 'grenadier') {
    addHelmetDome(hg, kevlar, 0.99, 0.99, 1.04, 0.19)
    box(hg, shell, -0.058, 0.236, 0.015, 0.168, 0.146, 0.276, 0.04).rotation.z = 0.07
    box(hg, shell, 0.088, 0.218, -0.035, 0.115, 0.13, 0.215, 0.028).rotation.z = -0.08
    box(hg, shell, 0, 0.168, -0.046, 0.258, 0.086, 0.142, 0.026)
    box(hg, crack, 0.022, 0.256, 0.148, 0.135, 0.015, 0.016).rotation.z = -0.62
    box(hg, crack, -0.028, 0.296, 0.05, 0.14, 0.014, 0.016).rotation.y = -0.35
    box(hg, strapCol, -0.024, 0.22, 0.152, 0.175, 0.054, 0.042, 0.01).rotation.z = 0.09
    box(hg, amberLens, -0.052, 0.222, 0.168, 0.088, 0.036, 0.016, 0.006).rotation.z = 0.09
    box(hg, trimMat, 0, 0.244, -0.136, 0.125, 0.066, 0.042, 0.008)
  } else if (role === 'rifleman') {
    addHelmetDome(hg, kevlar, 0.97, 0.97, 1.03, 0.19)
    box(hg, shell, 0.052, 0.234, 0.016, 0.168, 0.144, 0.272, 0.04).rotation.z = -0.06
    box(hg, shell, -0.086, 0.215, -0.038, 0.108, 0.125, 0.21, 0.026).rotation.z = 0.08
    box(hg, shell, 0, 0.168, -0.046, 0.252, 0.084, 0.14, 0.026)
    box(hg, crack, -0.018, 0.252, 0.146, 0.128, 0.014, 0.016).rotation.z = 0.56
    box(hg, strapCol, 0.022, 0.222, 0.146, 0.17, 0.052, 0.042, 0.01).rotation.z = -0.11
    box(hg, lensMat, 0.046, 0.22, 0.164, 0.085, 0.034, 0.016, 0.006).rotation.z = -0.11
    for (const s of [-1, 1]) box(hg, strapCol, s * 0.12, 0.095, 0.035, 0.014, 0.115, 0.018)
  } else {
    addHelmetDome(hg, kevlar, 0.96, 0.96, 1.02, 0.19)
    box(hg, shell, -0.048, 0.232, 0.014, 0.168, 0.142, 0.268, 0.038).rotation.z = 0.06
    box(hg, shell, 0.08, 0.214, -0.036, 0.105, 0.12, 0.205, 0.024).rotation.z = -0.08
    box(hg, crack, 0.02, 0.25, 0.142, 0.122, 0.014, 0.016).rotation.z = -0.66
    for (let i = 0; i < 3; i++) {
      const a = i * 1.65 + 0.5
      box(
        hg,
        fabric(pal.trim, 0.94),
        Math.sin(a) * 0.115,
        0.242 + (i % 2) * 0.022,
        0.014 + Math.cos(a) * 0.124,
        0.068,
        0.032,
        0.064,
        0.006,
      ).rotation.set(0.32, a, 0.35)
    }
  }
  bakeShared(hg)
  hg.visible = false
  return hg
}

type SoldierTemplate = {
  armX: number
  zMuzzle: number
  pelvis: T.Group
  torsoBase: T.Group
  torsoIntact: T.Group
  torsoDamaged: T.Group
  torsoRuptured: T.Group
  plateIntact: T.Group
  plateDamaged: T.Group
  plateBreached: T.Group
  headMesh: T.Group
  headgear: T.Group
  headgearDamaged: T.Group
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
  limbWear: Record<LimbZone, T.Group>
  leftBlaster: T.Group
}

type RoleParts = {
  armX: number
  zMuzzle: number
  plateIntact: T.Group
  plateDamaged: T.Group
  plateBreached: T.Group
  headgear: T.Group
  headgearDamaged: T.Group
  openChest: T.Group
  weapon: T.Group
}

type ClothParts = {
  pelvis: T.Group
  torsoIntact: T.Group
  torsoDamaged: T.Group
  torsoRuptured: T.Group
  stumps: {
    head: T.Group
    armR: T.Group
    armL: T.Group
    legR: T.Group
    legL: T.Group
  }
  legs: [T.Group, T.Group]
  shins: [T.Group, T.Group]
  arms: [T.Group, T.Group]
  limbWear: Record<LimbZone, T.Group>
}

let sharedLeftBlaster: T.Group | null = null
const rolePartCache = new Map<string, RoleParts>()
const clothPartCache = new Map<string, ClothParts>()
const forearmPartCache = new Map<string, [T.Group, T.Group]>()
const torsoBaseCache = new Map<string, T.Group>()
const headMeshCache = new Map<string, T.Group>()
const soldierTemplates = new Map<string, SoldierTemplate>()

function roundedRectShape(w: number, h: number, r: number) {
  const s = new T.Shape()
  const hw = w * 0.5
  const hh = h * 0.5
  const cr = Math.min(r, hw * 0.45, hh * 0.45)
  s.moveTo(-hw + cr, -hh)
  s.lineTo(hw - cr, -hh)
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr)
  s.lineTo(hw, hh - cr)
  s.quadraticCurveTo(hw, hh, hw - cr, hh)
  s.lineTo(-hw + cr, hh)
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr)
  s.lineTo(-hw, -hh + cr)
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh)
  return s
}

const CAVITY_JITTER = [
  1.02, 0.88, 1.08, 0.94, 1.06, 0.91, 1.04, 0.96, 1.05, 0.89, 1.07, 0.92, 1.01, 0.95, 1.08, 0.9,
] as const

function buildRupturedChestShell(heavyScale: number, shirtMat: T.Material) {
  const g = new T.Group()
  const outerW = 0.49 * heavyScale
  const outerH = 0.29
  const shape = roundedRectShape(outerW, outerH, 0.044)

  const hole = new T.Path()
  const rx = 0.106 * heavyScale
  const ry = 0.084
  for (let i = 0; i <= CAVITY_JITTER.length; i++) {
    const idx = i % CAVITY_JITTER.length
    const a = (idx / CAVITY_JITTER.length) * Math.PI * 2
    const px = Math.cos(-a) * rx * CAVITY_JITTER[idx]
    const py = Math.sin(-a) * ry * CAVITY_JITTER[idx]
    if (i === 0) hole.moveTo(px, py)
    else hole.lineTo(px, py)
  }
  shape.holes.push(hole)

  const extrudeGeo = new T.ExtrudeGeometry(shape, {
    depth: 0.155 * heavyScale,
    bevelEnabled: true,
    bevelThickness: 0.015 * heavyScale,
    bevelSize: 0.012 * heavyScale,
    bevelSegments: 2,
    curveSegments: 6,
  })
  extrudeGeo.translate(0, 0.305, -0.018 * heavyScale)
  const frontMesh = new T.Mesh(extrudeGeo, shirtMat)
  frontMesh.castShadow = frontMesh.receiveShadow = true
  g.add(frontMesh)

  box(g, shirtMat, 0, 0.305, -0.084 * heavyScale, 0.514 * heavyScale, 0.314, 0.136 * heavyScale, 0.042)
  return g
}

function buildCavityWallLiner(heavyScale: number, mat: T.Material) {
  const rx = 0.106 * heavyScale
  const ry = 0.084
  const outer = new T.Shape()
  const inner = new T.Path()
  for (let i = 0; i <= CAVITY_JITTER.length; i++) {
    const idx = i % CAVITY_JITTER.length
    const a = (idx / CAVITY_JITTER.length) * Math.PI * 2
    const ox = Math.cos(a) * (rx + 0.01 * heavyScale) * CAVITY_JITTER[idx]
    const oy = Math.sin(a) * (ry + 0.01) * CAVITY_JITTER[idx]
    if (i === 0) outer.moveTo(ox, oy)
    else outer.lineTo(ox, oy)
  }
  for (let i = 0; i <= CAVITY_JITTER.length; i++) {
    const idx = i % CAVITY_JITTER.length
    const a = (idx / CAVITY_JITTER.length) * Math.PI * 2
    const ix = Math.cos(-a) * (rx - 0.015 * heavyScale) * CAVITY_JITTER[idx]
    const iy = Math.sin(-a) * (ry - 0.014) * CAVITY_JITTER[idx]
    if (i === 0) inner.moveTo(ix, iy)
    else inner.lineTo(ix, iy)
  }
  outer.holes.push(inner)
  const geo = new T.ExtrudeGeometry(outer, {
    depth: 0.168 * heavyScale,
    bevelEnabled: false,
    curveSegments: 6,
  })
  geo.translate(0, 0.305, -0.018 * heavyScale)
  const m = new T.Mesh(geo, mat)
  m.castShadow = m.receiveShadow = true
  return m
}

function getSharedLeftBlaster(): T.Group {
  if (!sharedLeftBlaster) {
    const lb = new T.Group()
    box(lb, gunDark, -0.12, -0.065, 0.41, 0.042, 0.056, 0.24, 0.01)
    box(lb, gunMetal, -0.12, -0.055, 0.42, 0.046, 0.032, 0.21, 0.008)
    box(lb, gunDark, -0.12, -0.125, 0.32, 0.036, 0.11, 0.052, 0.008).rotation.x = 0.25
    bakeShared(lb)
    lb.visible = false
    sharedLeftBlaster = lb
  }
  return sharedLeftBlaster
}

function getRoleParts(role: SoldierRole, team: SoldierTeam = 'enemy'): RoleParts {
  const roleKey = `${role}:${team}`
  let cached = rolePartCache.get(roleKey)
  if (cached) return cached

  const pal = soldierPalette(role, 0, team)
  const vestMat = fabric(pal.vest, 0.84)
  const plateMat = polymer(pal.plate, 0.42, 0.18)
  const heavyScale = role === 'heavy' ? 1.09 : role === 'recon' ? 0.96 : 1
  const armX = role === 'heavy' ? 0.385 : 0.361

  // Ballistic Armor Plate (Crye JPC/AVS SAPI beveled plate with MOLLE webbing -> damaged Kevlar -> breached frame)
  const plateIntact = new T.Group()
  const plateDamaged = new T.Group()
  const plateBreached = new T.Group()
  plateDamaged.visible = false
  plateBreached.visible = false
  if (ROLES[role].plateMax > 0) {
    const pw = (role === 'heavy' ? 0.4 : 0.35) * heavyScale
    const ph = role === 'heavy' ? 0.34 : 0.3
    const pd = role === 'heavy' ? 0.056 : 0.042
    const pz = 0.158 * heavyScale
    box(plateIntact, plateMat, 0, 0.295, pz, pw, ph, pd, 0.02)
    // Horizontal stitched PALS/MOLLE webbing strips across carrier front
    for (let r = 0; r < 3; r++) {
      box(plateIntact, strapCol, 0, 0.21 + r * 0.056, pz + pd * 0.48, pw * 0.86, 0.018, 0.01, 0.003)
    }
    box(plateIntact, vestMat, 0, 0.375, pz + pd * 0.45, pw * 0.56, 0.075, 0.024, 0.009)
    box(plateIntact, plateMat, 0, 0.295, -pz, pw * 0.94, ph * 0.94, pd * 0.8, 0.018)
    if (role === 'heavy') {
      box(plateIntact, metal(0x56626c, 0.34, 0.76), 0, 0.295, pz + 0.028, pw * 0.82, 0.165, 0.026, 0.01)
      box(plateIntact, polymer(0xd9842b, 0.46), 0.098, 0.39, pz + pd * 0.56, 0.074, 0.028, 0.008, 0.003)
      for (const s of [-1, 1]) box(plateIntact, plateMat, s * 0.252, 0.24, 0, 0.052, 0.22, 0.245, 0.014)
    } else if (role === 'grenadier') {
      for (let i = -2; i <= 2; i++) {
        cylinder(plateIntact, metal(0x3b4436, 0.4, 0.58), i * 0.064, 0.3, pz + pd * 0.58, 0.02, 0.082, 10)
        cylinder(plateIntact, brass, i * 0.064, 0.35, pz + pd * 0.58, 0.019, 0.028, 10, 0.012)
      }
    } else if (role === 'medic') {
      box(plateIntact, whiteCloth, 0.09, 0.375, pz + pd * 0.56, 0.062, 0.058, 0.008, 0.002)
      box(plateIntact, medRed, 0.09, 0.375, pz + pd * 0.62, 0.042, 0.014, 0.005)
      box(plateIntact, medRed, 0.09, 0.375, pz + pd * 0.62, 0.014, 0.042, 0.005)
    } else if (role === 'rifleman') {
      box(plateIntact, fabric(0xd89f43, 0.85), 0.086, 0.375, pz + pd * 0.56, 0.064, 0.034, 0.008, 0.002)
    }
    bakeShared(plateIntact)

    const kevlar = fabric(0x222426, 0.92)
    const crack = polymer(0x141416, 0.85)
    box(plateDamaged, kevlar, 0, 0.295, pz - 0.008, pw * 0.94, ph * 0.94, pd * 0.65, 0.014)
    box(
      plateDamaged,
      plateMat,
      -pw * 0.25,
      0.37,
      pz + 0.002,
      pw * 0.42,
      ph * 0.36,
      pd * 0.72,
      0.01,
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
      0.01,
    ).rotation.z = -0.1
    box(plateDamaged, crack, -0.022, 0.315, pz + pd * 0.32, 0.135, 0.018, 0.012).rotation.z = 0.62
    box(plateDamaged, crack, 0.036, 0.27, pz + pd * 0.32, 0.125, 0.016, 0.012).rotation.z = -0.78
    bakeShared(plateDamaged)

    box(plateBreached, plateMat, 0, 0.295, -pz, pw * 0.94, ph * 0.94, pd * 0.8, 0.016)
    if (role === 'heavy') {
      for (const s of [-1, 1]) box(plateBreached, plateMat, s * 0.252, 0.24, 0, 0.052, 0.22, 0.245, 0.014)
    }
    box(plateBreached, kevlar, -pw * 0.39, 0.295, pz - 0.01, pw * 0.2, ph * 0.88, pd * 0.52, 0.01)
    box(plateBreached, kevlar, pw * 0.39, 0.295, pz - 0.01, pw * 0.2, ph * 0.88, pd * 0.52, 0.01)
    box(
      plateBreached,
      plateMat,
      -pw * 0.34,
      0.395,
      pz - 0.004,
      pw * 0.26,
      ph * 0.24,
      pd * 0.58,
      0.008,
    ).rotation.z = 0.14
    box(
      plateBreached,
      plateMat,
      pw * 0.34,
      0.205,
      pz - 0.004,
      pw * 0.26,
      ph * 0.24,
      pd * 0.58,
      0.008,
    ).rotation.z = -0.16
    bakeShared(plateBreached)
  }

  const headgear = buildHeadgear(role, pal)
  const headgearDamaged = buildHeadgearDamaged(role, pal)

  // Hyper-Detailed Recessed Internal Thoracic Cavity (strictly recessed z <= 0.142*hs: ZERO outward protrusion!)
  const openChest = new T.Group()
  // Full-depth organic glistening visceral sleeve lining the carved cavity tunnel
  openChest.add(buildCavityWallLiner(heavyScale, meatWall))
  // Deep shadow-catching cavity interior floor
  box(openChest, meatDeep, 0, 0.305, -0.012 * heavyScale, 0.225 * heavyScale, 0.18, 0.024 * heavyScale, 0.008)
  // Anatomically contoured glistening collapsed lung lobes & torn pectoralis tissue inside the thoracic pit!
  sphere(
    openChest,
    meatBright,
    -0.058 * heavyScale,
    0.296,
    0.036 * heavyScale,
    0.046 * heavyScale,
    10,
    8,
  ).scale.set(0.76, 1.28, 0.82)
  sphere(
    openChest,
    meatDark,
    0.056 * heavyScale,
    0.312,
    0.034 * heavyScale,
    0.048 * heavyScale,
    10,
    8,
  ).scale.set(0.78, 1.24, 0.8)
  sphere(
    openChest,
    meatWall,
    -0.018 * heavyScale,
    0.264,
    0.028 * heavyScale,
    0.036 * heavyScale,
    8,
    6,
  ).scale.set(1.22, 0.9, 0.75)
  // Deep central mediastinum / segmented thoracic spinal column
  cylinder(openChest, meatWall, 0, 0.305, 0.008 * heavyScale, 0.022 * heavyScale, 0.156, 8)
  for (let i = 0; i < 4; i++) {
    cylinder(openChest, boneCol, 0, 0.244 + i * 0.038, 0.019 * heavyScale, 0.016 * heavyScale, 0.02, 8)
    cylinder(openChest, cartilageCol, 0, 0.263 + i * 0.038, 0.018 * heavyScale, 0.013 * heavyScale, 0.007, 8)
  }
  // Shattered upper manubrium & lower sternum bone shards recessed inside cavity lip
  box(
    openChest,
    boneCol,
    0.004 * heavyScale,
    0.376,
    0.068 * heavyScale,
    0.034 * heavyScale,
    0.015,
    0.012 * heavyScale,
    0.004,
  ).rotation.z = 0.18
  box(
    openChest,
    boneCol,
    -0.006 * heavyScale,
    0.232,
    0.064 * heavyScale,
    0.028 * heavyScale,
    0.014,
    0.011 * heavyScale,
    0.004,
  ).rotation.z = -0.22
  // True curved anatomical fractured ribcage arches built with TubeGeometry (all strictly recessed z <= 0.088*hs!)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const ry = 0.248 + i * 0.036
      const ribCurve = new T.QuadraticBezierCurve3(
        new V(s * 0.02 * heavyScale, ry - 0.006, 0.014 * heavyScale),
        new V(s * 0.094 * heavyScale, ry, 0.044 * heavyScale),
        new V(s * (0.036 + (i % 2) * 0.014) * heavyScale, ry + 0.005, 0.078 * heavyScale),
      )
      mesh(openChest, new T.TubeGeometry(ribCurve, 7, 0.0058 * heavyScale, 6, false), boneCol)
    }
  }
  bakeShared(openChest)
  openChest.traverse((o) => {
    if (o instanceof T.Mesh) o.castShadow = false
  })
  openChest.visible = false

  const { weapon, zMuzzle } = buildWeaponTemplate(role)

  cached = {
    armX,
    zMuzzle,
    plateIntact,
    plateDamaged,
    plateBreached,
    headgear,
    headgearDamaged,
    openChest,
    weapon,
  }
  rolePartCache.set(roleKey, cached)
  return cached
}

function getClothParts(role: SoldierRole, variant: number, team: SoldierTeam = 'enemy'): ClothParts {
  const clothKey = `${team}:${role === 'rifleman' ? `rifleman:${variant % 2}` : role}`
  let cached = clothPartCache.get(clothKey)
  if (cached) return cached

  const pal = soldierPalette(role, variant, team)
  const shirtMat =
    role === 'director' ? tacticalCloth(pal.shirt) : tacticalCloth(pal.shirt, pal.shirtCamoA, pal.shirtCamoB)
  const pantsMat =
    role === 'director' ? tacticalCloth(pal.pants) : tacticalCloth(pal.pants, pal.pantsCamoA, pal.pantsCamoB)
  const vestMat = fabric(pal.vest, 0.84)
  const plateMat = polymer(pal.plate, 0.42, 0.18)
  const trimMat = fabric(pal.trim, 0.86)
  const padMat = polymer(pal.pad, 0.58, 0.1)
  const heavyScale = role === 'heavy' ? 1.09 : role === 'recon' ? 0.96 : 1
  const armX = role === 'heavy' ? 0.385 : 0.361

  // Articulated pelvis (contoured hips, Cobra tactical duty belt, dump pouches, groin armor)
  const pelvis = new T.Group()
  pelvis.position.set(0, 0.965, 0)
  box(pelvis, pantsMat, 0, 0, 0, 0.43 * heavyScale, 0.185, 0.282 * heavyScale, 0.068)
  box(pelvis, strapCol, 0, 0.074, 0, 0.448 * heavyScale, 0.052, 0.298 * heavyScale, 0.012)
  // Machined AustriAlpin Cobra quick-release duty belt buckle
  box(pelvis, buckleMat, 0, 0.074, 0.154 * heavyScale, 0.072, 0.056, 0.022, 0.005).castShadow = false
  box(pelvis, brass, 0, 0.074, 0.165 * heavyScale, 0.028, 0.028, 0.008, 0.002).castShadow = false
  for (const s of [-1, 1]) {
    box(pelvis, vestMat, s * 0.224 * heavyScale, 0.055, 0.018, 0.056, 0.108, 0.112, 0.016)
    box(pelvis, strapCol, s * 0.246 * heavyScale, 0.065, 0.018, 0.016, 0.024, 0.095, 0.004)
  }
  // Rear tactical dump pouch
  box(pelvis, trimMat, 0.07, 0.025, -0.152 * heavyScale, 0.135, 0.13, 0.058, 0.018)
  if (role === 'heavy') {
    box(pelvis, plateMat, 0, -0.07, 0.148, 0.225, 0.16, 0.048, 0.022)
    box(pelvis, strapCol, 0, -0.045, 0.172, 0.16, 0.022, 0.012, 0.004)
  } else if (role === 'director') {
    for (const s of [-1, 1]) {
      box(pelvis, shirtMat, s * 0.212, -0.075, -0.02, 0.064, 0.24, 0.255, 0.018)
    }
    box(pelvis, shirtMat, 0, -0.085, -0.142, 0.435, 0.26, 0.048, 0.018)
  }
  bakeShared(pelvis)

  // Stage 0: Intact Upper Chest (anatomically contoured V-tapered upper torso + trapezius shoulder yoke!)
  const torsoIntact = new T.Group()
  box(torsoIntact, shirtMat, 0, 0.305, 0, 0.505 * heavyScale, 0.315, 0.298 * heavyScale, 0.072)
  // Smooth organic trapezius & clavicle shoulder yoke bridging cleanly from neck to deltoid sockets
  const trap = cylinder(torsoIntact, shirtMat, 0, 0.415, 0, 0.14 * heavyScale, 0.11, 14, 0.235 * heavyScale)
  trap.scale.set(1.16, 1.0, 0.62)
  for (const s of [-1, 1]) {
    sphere(torsoIntact, shirtMat, s * 0.22 * heavyScale, 0.376, 0, 0.095 * heavyScale, 10, 8).scale.set(
      1.05,
      0.92,
      1.08,
    )
  }
  if (role === 'recon' || role === 'marksman') {
    box(
      torsoIntact,
      fabric(role === 'recon' ? 0xa9926c : 0x565b41, 0.94),
      0,
      0.395,
      0.128,
      0.195,
      0.105,
      0.072,
      0.032,
    ).rotation.x = 0.28
  }
  bakeShared(torsoIntact)

  // Stage 1: Degraded / Torn Upper Chest — battle-worn, blood-drenched upper torso with shredded vest rips!
  const torsoDamaged = new T.Group()
  const wornShirtHex = new T.Color(pal.shirt).multiplyScalar(0.72).lerp(new T.Color(0x5a0a0e), 0.36).getHex()
  const wornShirtMat = fabric(wornShirtHex, 0.88)
  const soakedPatchMat = fabric(
    new T.Color(pal.shirt).multiplyScalar(0.42).lerp(new T.Color(0x6e060b), 0.68).getHex(),
    0.42,
  )
  const deepSoakMat = fabric(0x4b0509, 0.34)
  const ripMat = fabric(0x1f1918, 0.96)
  box(torsoDamaged, wornShirtMat, 0, 0.305, 0, 0.505 * heavyScale, 0.315, 0.298 * heavyScale, 0.072)
  box(
    torsoDamaged,
    soakedPatchMat,
    -0.045 * heavyScale,
    0.295,
    0.143 * heavyScale,
    0.26 * heavyScale,
    0.21,
    0.02,
    0.008,
  )
  box(
    torsoDamaged,
    deepSoakMat,
    -0.03 * heavyScale,
    0.28,
    0.149 * heavyScale,
    0.14 * heavyScale,
    0.13,
    0.012,
    0.005,
  )
  box(
    torsoDamaged,
    soakedPatchMat,
    0.06 * heavyScale,
    0.31,
    -0.143 * heavyScale,
    0.24 * heavyScale,
    0.19,
    0.02,
    0.008,
  )
  box(
    torsoDamaged,
    deepSoakMat,
    0.045 * heavyScale,
    0.295,
    -0.149 * heavyScale,
    0.13 * heavyScale,
    0.12,
    0.012,
    0.005,
  )
  box(
    torsoDamaged,
    ripMat,
    -0.055 * heavyScale,
    0.32,
    0.148 * heavyScale,
    0.11 * heavyScale,
    0.022,
    0.012,
  ).rotation.z = 0.38
  box(
    torsoDamaged,
    ripMat,
    0.045 * heavyScale,
    0.268,
    0.148 * heavyScale,
    0.095 * heavyScale,
    0.018,
    0.012,
  ).rotation.z = -0.46
  if (role === 'recon' || role === 'marksman') {
    box(
      torsoDamaged,
      fabric(role === 'recon' ? 0x8f7755 : 0x474a35, 0.95),
      0,
      0.402,
      0.124,
      0.185,
      0.082,
      0.064,
      0.024,
    ).rotation.set(0.27, 0, 0.1)
  }
  bakeShared(torsoDamaged)
  torsoDamaged.visible = false

  // Stage 2: Ruptured Upper Chest Frame — seamless ExtrudeGeometry torso with an organic jagged 3D hollow!
  const torsoRuptured = buildRupturedChestShell(heavyScale, wornShirtMat)
  if (role === 'recon' || role === 'marksman') {
    box(
      torsoRuptured,
      fabric(role === 'recon' ? 0x8f7755 : 0x474a35, 0.95),
      0,
      0.422,
      0.118,
      0.18,
      0.046,
      0.052,
      0.018,
    ).rotation.x = 0.22
  }
  bakeShared(torsoRuptured)
  torsoRuptured.visible = false

  const shirtCuffHex = new T.Color(pal.shirt).multiplyScalar(0.45).lerp(new T.Color(0x62060b), 0.62).getHex()
  const pantsCuffHex = new T.Color(pal.pants).multiplyScalar(0.45).lerp(new T.Color(0x62060b), 0.62).getHex()
  const stumps = {
    head: makeStumpTemplate(0, 0.5, 0, 0.102, 'up', 1, shirtCuffHex),
    armR: makeStumpTemplate(-0.28, 0.36, 0, 0.088, 'side', -1, shirtCuffHex),
    armL: makeStumpTemplate(0.28, 0.36, 0, 0.088, 'side', 1, shirtCuffHex),
    legR: makeStumpTemplate(-0.154, -0.065, 0, 0.102, 'down', 1, pantsCuffHex),
    legL: makeStumpTemplate(0.154, -0.065, 0, 0.102, 'down', 1, pantsCuffHex),
  }

  // Sculpted Anatomical Legs (s = -1 right leg, s = +1 left leg) — tapered muscular thighs, cargo pockets, Crye kneepads & combat boots!
  const legs: T.Group[] = []
  const shins: T.Group[] = []
  for (const s of [-1, 1]) {
    const leg = new T.Group()
    leg.position.set(s * 0.154, 0.922, 0)
    leg.rotation.z = s * 0.085
    // Anatomically tapered BDU thigh (wider hip musculature -> sleeker knee taper!)
    cylinder(leg, pantsMat, 0, -0.22, 0.006, 0.082 * heavyScale, 0.44, 14, 0.104 * heavyScale)
    sphere(leg, pantsMat, 0, -0.02, 0.006, 0.098 * heavyScale, 10, 8)
    // Slanted tactical thigh cargo pocket
    box(leg, pantsMat, s * 0.082 * heavyScale, -0.225, 0.01, 0.044, 0.145, 0.128, 0.016)
    if (s === -1) {
      // Safariland drop-leg holster + twin rubberized retention leg straps
      cylinder(leg, strapCol, 0, -0.14, 0.006, 0.098 * heavyScale, 0.026, 14)
      cylinder(leg, strapCol, 0, -0.22, 0.006, 0.092 * heavyScale, 0.026, 14)
      box(leg, gunDark, -0.098 * heavyScale, -0.185, 0.022, 0.052, 0.152, 0.102, 0.014)
    } else if (role === 'medic') {
      box(leg, vestMat, 0.094, -0.18, 0.01, 0.054, 0.145, 0.122, 0.016)
      box(leg, medRed, 0.122, -0.18, 0.01, 0.008, 0.038, 0.015)
      box(leg, medRed, 0.122, -0.18, 0.01, 0.008, 0.015, 0.038)
    }
    bakeShared(leg)

    const shin = new T.Group()
    shin.position.set(0, -0.45, 0)
    // Molded Crye AirFlex ergonomic knee pad + knee joint contour
    sphere(shin, pantsMat, 0, 0.005, 0.002, 0.084 * heavyScale, 10, 8)
    box(shin, padMat, 0, -0.002, 0.078 * heavyScale, 0.118, 0.126, 0.054, 0.028)
    // Tapered calf bloused into tactical boot cuff
    cylinder(shin, pantsMat, 0, -0.155, 0.002, 0.068 * heavyScale, 0.34, 14, 0.084 * heavyScale)
    if (role === 'heavy') {
      box(shin, plateMat, 0, -0.168, 0.064, 0.132, 0.245, 0.054, 0.022)
    }
    // Sculpted laced tactical combat boot (padded ankle collar, contoured vamp, tapered toe & lugged arch/heel outsole!)
    cylinder(shin, bootCol, 0, -0.33, 0.014, 0.072, 0.155, 12, 0.07)
    box(shin, bootCol, 0, -0.398, 0.068, 0.132, 0.096, 0.255, 0.04)
    sphere(shin, bootCol, 0, -0.408, 0.178, 0.062, 10, 8).scale.set(1.02, 0.68, 1.12)
    // Boot lacing panel & sculpted two-piece lugged rubber outsole (heel + forefoot, tapered toe)
    box(shin, strapCol, 0, -0.352, 0.082, 0.058, 0.09, 0.032, 0.008)
    box(shin, bootSole, 0, -0.45, -0.015, 0.132, 0.028, 0.105, 0.012)
    box(shin, bootSole, 0, -0.448, 0.128, 0.136, 0.024, 0.175, 0.014)
    bakeShared(shin)

    legs.push(leg)
    shins.push(shin)
  }

  // Sculpted Anatomical Upper Arms (s = -1 right arm, s = +1 left arm)
  const arms: T.Group[] = []
  for (const s of [-1, 1]) {
    const arm = new T.Group()
    arm.position.set(s * armX, 0.38, 0)
    // Rounded anatomical deltoid shoulder cap tucked organically into torso yoke across full 3D ragdoll articulation
    sphere(arm, shirtMat, -s * 0.038, 0.004, 0, 0.084 * heavyScale, 12, 10).scale.set(1.02, 1.02, 1.04)
    // Muscular tapered bicep/tricep sleeve
    cylinder(arm, shirtMat, -s * 0.012, -0.135, 0, 0.064 * heavyScale, 0.295, 12, 0.076 * heavyScale)
    if (role === 'heavy') {
      // Ergonomic curved ballistic deltoid guard angled snugly over upper shoulder (not a wide detached block!)
      const guard = box(arm, plateMat, s * 0.016, -0.052, 0, 0.138, 0.192, 0.178, 0.044)
      guard.rotation.z = s * 0.14
      const cap = box(arm, trimMat, s * 0.028, 0.006, 0, 0.118, 0.056, 0.152, 0.02)
      cap.rotation.z = s * 0.22
    } else if (role === 'medic' && s === 1) {
      cylinder(arm, whiteCloth, -0.012, -0.095, 0, 0.075, 0.088, 12).castShadow = false
      box(arm, medRed, 0.064, -0.095, 0, 0.01, 0.054, 0.02).castShadow = false
      box(arm, medRed, 0.064, -0.095, 0, 0.01, 0.02, 0.054).castShadow = false
    } else {
      box(arm, trimMat, s * 0.056 * heavyScale, -0.08, 0, 0.018, 0.058, 0.078, 0.006) // Sleeve Velcro flag patch
    }
    bakeShared(arm)
    arms.push(arm)
  }

  // Progressive pre-sever limb damage overlays (blood-soaked chewed sleeves & trousers shown when limb integrity <= 55%)
  const buildLimbWear = (isArm: boolean, side: number) => {
    const lw = new T.Group()
    const soakedMat = fabric(isArm ? shirtCuffHex : pantsCuffHex, 0.62)
    if (isArm) {
      cylinder(lw, soakedMat, 0, -0.14, 0, 0.076 * heavyScale, 0.165, 12, 0.081 * heavyScale)
      sphere(lw, meatDark, side * 0.052 * heavyScale, -0.145, 0.038, 0.038, 8, 6).scale.set(0.8, 1.15, 0.9)
      box(lw, ripMat, -side * 0.02 * heavyScale, -0.095, 0.072 * heavyScale, 0.09, 0.016, 0.014).rotation.z =
        -side * 0.42
    } else {
      cylinder(lw, soakedMat, 0, -0.22, 0.006, 0.094 * heavyScale, 0.225, 12, 0.102 * heavyScale)
      sphere(lw, meatDark, side * 0.048 * heavyScale, -0.21, 0.068 * heavyScale, 0.048, 8, 6).scale.set(
        0.9,
        1.2,
        0.8,
      )
      box(lw, ripMat, 0, -0.265, 0.096 * heavyScale, 0.11, 0.018, 0.016).rotation.z = side * 0.38
    }
    bakeShared(lw)
    lw.visible = false
    return lw
  }
  const limbWear: Record<LimbZone, T.Group> = {
    armR: buildLimbWear(true, -1),
    armL: buildLimbWear(true, 1),
    legR: buildLimbWear(false, -1),
    legL: buildLimbWear(false, 1),
  }

  cached = {
    pelvis,
    torsoIntact,
    torsoDamaged,
    torsoRuptured,
    stumps,
    legs: [legs[0], legs[1]],
    shins: [shins[0], shins[1]],
    arms: [arms[0], arms[1]],
    limbWear,
  }
  clothPartCache.set(clothKey, cached)
  return cached
}

function getForearmParts(
  role: SoldierRole,
  variant: number,
  team: SoldierTeam = 'enemy',
): [T.Group, T.Group] {
  const key = `${team}:${role === 'recon' ? `recon:${variant % 5}` : role === 'rifleman' ? `rifleman:${variant % 2}` : role}`
  let cached = forearmPartCache.get(key)
  if (cached) return cached

  const pal = soldierPalette(role, variant, team)
  const skin = skinMat(pal.skin)
  const shirtMat =
    role === 'director' ? tacticalCloth(pal.shirt) : tacticalCloth(pal.shirt, pal.shirtCamoA, pal.shirtCamoB)
  const padMat = polymer(pal.pad, 0.58, 0.1)
  const heavyScale = role === 'heavy' ? 1.09 : role === 'recon' ? 0.96 : 1
  const bareForearm = role === 'recon'

  const forearms: T.Group[] = []
  for (const s of [-1, 1]) {
    const forearm = new T.Group()
    forearm.position.set(0, -0.285, 0)
    // Sculpted elbow joint + tactical elbow pad
    sphere(forearm, shirtMat, 0, 0.002, 0, 0.066 * heavyScale, 10, 8)
    box(forearm, padMat, 0, -0.004, -0.032, 0.094, 0.092, 0.062, 0.026)
    // Anatomically tapered forearm (angled naturally toward weapon grip)
    const faCyl = capsule(
      forearm,
      bareForearm ? skin : shirtMat,
      -s * 0.064,
      -0.078,
      0.132,
      0.054 * heavyScale,
      0.188,
      4,
      12,
    )
    faCyl.rotation.set(Math.PI / 2 + 0.32, 0, s * 0.36)
    if (bareForearm && s === 1) {
      // Tactical GPS wrist watch on Recon's bare left forearm
      cylinder(forearm, gunDark, -0.104, -0.11, 0.214, 0.056, 0.028, 10).rotation.set(
        Math.PI / 2 + 0.32,
        0,
        0.36,
      )
    }
    // Sculpted Mechanix tactical glove with molded carbon-fiber knuckle guard & thumb!
    box(forearm, gloveCol, -s * 0.118, -0.124, 0.282, 0.098, 0.092, 0.114, 0.032)
    box(forearm, knuckleCol, -s * 0.118, -0.084, 0.292, 0.092, 0.022, 0.044, 0.008).castShadow = false
    bakeShared(forearm)
    forearms.push(forearm)
  }

  cached = [forearms[0], forearms[1]]
  forearmPartCache.set(key, cached)
  return cached
}

function getTorsoBase(role: SoldierRole, variant: number, team: SoldierTeam = 'enemy'): T.Group {
  const key =
    role === 'director'
      ? `${team}:director`
      : role === 'rifleman'
        ? `${team}:rifleman:${variant % 2}:${variant % 5}`
        : `${team}:${role}:${variant % 5}`
  let cached = torsoBaseCache.get(key)
  if (cached) return cached

  const pal = soldierPalette(role, variant, team)
  const skin = skinMat(pal.skin)
  const shirtMat =
    role === 'director' ? tacticalCloth(pal.shirt) : tacticalCloth(pal.shirt, pal.shirtCamoA, pal.shirtCamoB)
  const vestMat = fabric(pal.vest, 0.84)
  const plateMat = polymer(pal.plate, 0.42, 0.18)
  const trimMat = fabric(pal.trim, 0.86)
  const heavyScale = role === 'heavy' ? 1.09 : role === 'recon' ? 0.96 : 1

  // Always-visible torso substructure (tapered abdomen, Crye cummerbund, triple mag pouches, radio, collar, neck, assault pack)
  const torsoBase = new T.Group()

  // Tapered athletic torso waist + tactical cummerbund
  box(torsoBase, shirtMat, 0, 0.095, 0, 0.405 * heavyScale, 0.265, 0.268 * heavyScale, 0.068)
  if (role === 'recon') {
    for (let i = -1; i <= 1; i++) {
      box(torsoBase, vestMat, i * 0.102, 0.075, 0.144, 0.076, 0.132, 0.052, 0.014)
      box(torsoBase, gunDark, i * 0.102, 0.136, 0.144, 0.056, 0.036, 0.034, 0.006) // Visible magazine tops
    }
    box(torsoBase, strapCol, 0, 0.088, 0, 0.422, 0.048, 0.278, 0.01)
  } else {
    box(torsoBase, vestMat, 0, 0.088, 0, 0.43 * heavyScale, 0.21, 0.288 * heavyScale, 0.042)
    for (let i = -1; i <= 1; i++) {
      box(torsoBase, trimMat, i * 0.102, 0.07, 0.158 * heavyScale, 0.076, 0.132, 0.052, 0.014)
      box(torsoBase, gunDark, i * 0.102, 0.132, 0.158 * heavyScale, 0.054, 0.032, 0.032, 0.006)
      box(torsoBase, strapCol, i * 0.102, 0.09, 0.184 * heavyScale, 0.052, 0.022, 0.014, 0.004)
    }
  }

  // Contoured padded shoulder harness straps & trapezius slope
  for (const s of [-1, 1]) {
    box(torsoBase, vestMat, s * 0.152, 0.425, 0, 0.094, 0.115, 0.315 * heavyScale, 0.026)
    box(torsoBase, buckleMat, s * 0.152, 0.41, 0.158 * heavyScale, 0.044, 0.036, 0.016, 0.004)
  }
  // Collar / draped shemagh scarf / ballistic throat gorget + sculpted anatomical neck with sternocleidomastoid taper
  if (role === 'recon' || role === 'marksman') {
    cylinder(
      torsoBase,
      fabric(role === 'recon' ? 0xc8b28c : 0x6f7354, 0.94),
      0,
      0.456,
      0.012,
      0.132,
      0.092,
      14,
      0.118,
    )
  } else if (role === 'heavy') {
    cylinder(torsoBase, plateMat, 0, 0.458, 0.01, 0.146, 0.104, 14, 0.138)
  } else {
    cylinder(torsoBase, shirtMat, 0, 0.452, 0, 0.112, 0.068, 12, 0.104)
  }
  cylinder(torsoBase, skin, 0, 0.492, 0.01, 0.068, 0.112, 12, 0.062)

  // Rear tactical assault pack, PRC-152 radio & class silhouette detail
  if (role === 'medic') {
    box(torsoBase, vestMat, 0, 0.26, -0.228, 0.34, 0.405, 0.172, 0.045)
    box(torsoBase, whiteCloth, 0, 0.295, -0.318, 0.185, 0.17, 0.018, 0.005)
    box(torsoBase, medRed, 0, 0.295, -0.33, 0.122, 0.038, 0.008)
    box(torsoBase, medRed, 0, 0.295, -0.33, 0.038, 0.122, 0.008)
    cylinder(torsoBase, gunDark, 0.14, 0.58, -0.22, 0.007, 0.36, 8)
  } else if (role === 'heavy') {
    box(torsoBase, vestMat, 0, 0.27, -0.252, 0.39, 0.445, 0.198, 0.048)
    box(torsoBase, trimMat, 0, 0.39, -0.356, 0.272, 0.132, 0.044, 0.014)
    for (const h of [0.22, 0.32]) box(torsoBase, strapCol, 0, h, -0.354, 0.36, 0.024, 0.018, 0.004)
    cylinder(torsoBase, gunDark, -0.155, 0.62, -0.24, 0.009, 0.38, 8)
  } else if (role === 'marksman') {
    box(torsoBase, vestMat, 0, 0.255, -0.208, 0.29, 0.36, 0.142, 0.042)
    box(torsoBase, trimMat, 0, 0.41, -0.15, 0.5, 0.105, 0.205, 0.036).rotation.x = -0.22
    box(torsoBase, fabric(0xa8956e, 0.94), 0, 0.46, -0.212, 0.27, 0.084, 0.096, 0.032)
  } else if (role === 'recon') {
    box(torsoBase, vestMat, 0, 0.245, -0.198, 0.26, 0.315, 0.13, 0.038)
    cylinder(torsoBase, gunDark, 0.12, 0.56, -0.2, 0.007, 0.4, 8)
  } else if (role === 'director') {
    box(torsoBase, shirtMat, 0, 0.27, -0.172, 0.435, 0.42, 0.082, 0.032)
    box(torsoBase, brass, 0, 0.415, -0.218, 0.24, 0.036, 0.018, 0.005)
    box(torsoBase, brass, -0.14, 0.36, 0.175, 0.075, 0.044, 0.016, 0.005)
  } else {
    box(torsoBase, vestMat, 0, 0.26, -0.218, 0.315, 0.375, 0.154, 0.042)
    for (const h of [0.2, 0.31]) box(torsoBase, strapCol, 0, h, -0.296, 0.29, 0.022, 0.016, 0.004)
    box(torsoBase, gunDark, -0.155, 0.38, 0.168, 0.048, 0.098, 0.038, 0.009)
    cylinder(torsoBase, gunDark, -0.168, 0.54, 0.165, 0.005, 0.24, 6)
  }

  // Super Soldier exo shoulder-mounted rocket pods (Heavy dual micro-rocket pod / Grenadier AT rocket tube)
  if (role === 'heavy') {
    // Articulated exo-mount strut on left shoulder + dual-tube rocket pod!
    box(torsoBase, gunMetal, 0.24, 0.47, -0.04, 0.056, 0.16, 0.08, 0.01)
    box(torsoBase, gunDark, 0.27, 0.56, 0.02, 0.15, 0.12, 0.38, 0.014)
    for (const sx of [-0.034, 0.034]) {
      tube(torsoBase, gunEdge, 0.22, 0.028, 0.06, 0.27 + sx, 0.56)
      tube(torsoBase, polymer(0xaa281c, 0.42, 0.18), 0.23, 0.019, 0.035, 0.27 + sx, 0.56)
    }
    box(torsoBase, polymer(0xf08c24, 0.4, 0.2), 0.348, 0.57, 0.1, 0.014, 0.036, 0.08, 0.003)
  } else if (role === 'grenadier') {
    // Compact shoulder-mounted HE rocket launcher tube over left shoulder
    box(torsoBase, gunMetal, 0.21, 0.46, -0.05, 0.048, 0.13, 0.072, 0.008)
    tube(torsoBase, polymer(0x4b563c, 0.56, 0.18), 0.02, 0.048, 0.48, 0.24, 0.55)
    tube(torsoBase, gunEdge, 0.25, 0.054, 0.055, 0.24, 0.55)
    tube(torsoBase, gunEdge, -0.21, 0.054, 0.05, 0.24, 0.55)
    box(torsoBase, polymer(0xe85a20, 0.42, 0.18), 0.29, 0.56, 0.11, 0.012, 0.026, 0.072, 0.003)
  }
  if (team === 'friendly') {
    // High-visibility cyan Task Force Aegis shoulder & dorsal IFF strobes (unmistakable in combat & Bullet Time!)
    const iffCyan = lit(0x4cf4ff, 2.3)
    for (const s of [-1, 1]) {
      box(torsoBase, iffCyan, s * (0.245 * heavyScale), 0.435, 0.055, 0.048, 0.022, 0.092)
    }
    box(torsoBase, iffCyan, 0, 0.425, -0.215, 0.16, 0.028, 0.028)
  }
  bakeShared(torsoBase)

  torsoBaseCache.set(key, torsoBase)
  return torsoBase
}

function getHeadMesh(role: SoldierRole, variant: number, team: SoldierTeam = 'enemy'): T.Group {
  const key =
    role === 'director'
      ? `${team}:director`
      : role === 'heavy' || role === 'recon'
        ? `${team}:${role}:${variant % 5}`
        : role === 'rifleman'
          ? `${team}:rifleman:${variant % 5}:${variant % 3 === 1 ? 1 : 0}:${variant % 2}`
          : `${team}:${role}:${variant % 5}:${variant % 3 === 1 ? 1 : 0}`
  let cached = headMeshCache.get(key)
  if (cached) return cached

  const pal = soldierPalette(role, variant, team)
  const skin = skinMat(pal.skin)
  const hair =
    role === 'director'
      ? fabric(0xa6aeb8, 0.85)
      : fabric(hairTones[(variant * 2 + (role === 'recon' ? 1 : 0)) % hairTones.length], 0.88)

  // Sculpted Anatomical Human HEAD — contoured cranium, tapered jawline, nose bridge, brow ridge, ears & tactical optics!
  const headMesh = new T.Group()
  const masked = role === 'heavy'
  const maskMat = fabric(0x22272d, 0.9)
  const maskLower = fabric(0x1b2025, 0.9)
  const headMat = masked ? maskMat : skin
  // Smooth organic cranium & brow contour (Lathe/ellipsoid instead of flat cube!)
  const cranium = sphere(headMesh, headMat, 0, 0.184, 0.01, 0.124, 16, 12)
  cranium.scale.set(0.92, 0.96, 1.04)
  // Tapered anatomical jawline & sculpted chin (narrower lower jaw for natural human face proportions!)
  const jaw = capsule(headMesh, masked ? maskLower : skin, 0, 0.096, 0.036, 0.074, 0.064, 5, 12)
  jaw.scale.set(0.98, 0.94, 1.05)
  const chin = sphere(headMesh, masked ? maskLower : skin, 0, 0.056, 0.074, 0.038, 10, 8)
  chin.scale.set(1.06, 0.8, 0.96)
  // Subtle brow ridge & recessed orbital shadow crease
  box(headMesh, headMat, 0, 0.194, 0.104, 0.16, 0.03, 0.05, 0.014)
  if (!masked) {
    // Subtle dark orbital socket shading under brow for realistic facial depth
    const orbShade = skinMat(new T.Color(pal.skin).multiplyScalar(0.8).getHex())
    for (const s of [-1, 1]) {
      sphere(headMesh, orbShade, s * 0.042, 0.168, 0.114, 0.025, 8, 6).scale.set(1.25, 0.78, 0.62)
    }
  }

  if (masked) {
    // Exposed eye slit + armored breather grille on Heavy Breacher balaclava/mandible
    box(headMesh, skin, 0, 0.168, 0.124, 0.146, 0.048, 0.026, 0.01)
    cylinder(headMesh, gunDark, 0, 0.078, 0.126, 0.036, 0.026, 10).rotation.x = Math.PI / 2
    for (const s of [-1, 1]) {
      cylinder(headMesh, gunEdge, s * 0.058, 0.082, 0.114, 0.022, 0.024, 8).rotation.set(
        Math.PI / 2,
        0,
        -s * 0.35,
      )
    }
  } else {
    // Sculpted ears, realistic nose bridge, natural hair crown, subtle facial shadow & optional beard!
    for (const s of [-1, 1]) {
      const ear = sphere(headMesh, skin, s * 0.116, 0.152, 0.002, 0.026, 8, 6)
      ear.scale.set(0.55, 1.38, 0.88)
    }
    const nose = capsule(headMesh, skin, 0, 0.142, 0.132, 0.015, 0.032, 4, 8)
    nose.rotation.x = -0.24
    // Sculpted cranial hair cap
    const hairCap = sphere(headMesh, hair, 0, 0.205, -0.016, 0.129, 14, 10)
    hairCap.scale.set(0.95, 0.84, 1.02)
    // Subtle lip contour shadow
    box(
      headMesh,
      skinMat(new T.Color(pal.skin).multiplyScalar(0.74).getHex()),
      0,
      0.088,
      0.124,
      0.054,
      0.01,
      0.012,
      0.004,
    )
    if (variant % 3 === 1 && role !== 'recon' && role !== 'director') {
      // Sculpted tactical short beard wrapping jaw & chin
      const beard = capsule(headMesh, hair, 0, 0.084, 0.048, 0.083, 0.052, 4, 10)
      beard.scale.set(1.03, 0.84, 1.06)
    }
  }
  // Detailed recessed eyes (sclera + dark iris + arched eyebrows!)
  for (const s of [-1, 1]) {
    box(headMesh, hair, s * 0.044, 0.19, 0.129, 0.046, 0.012, 0.014, 0.004).rotation.z = -s * 0.08
    const ew = sphere(headMesh, eyeWhite, s * 0.042, 0.166, 0.124, 0.016, 8, 6)
    ew.scale.set(1.15, 0.72, 0.65)
    ew.castShadow = false
    sphere(headMesh, eyePupil, s * 0.042, 0.166, 0.133, 0.0085, 8, 6).castShadow = false
  }
  // Curved tactical ballistic sunglasses / goggles / ComTac active-hearing headsets
  if (role === 'recon' || role === 'marksman' || (role === 'rifleman' && variant % 2 === 1)) {
    box(headMesh, strapCol, 0, 0.172, 0.136, 0.198, 0.016, 0.022, 0.005)
    for (const s of [-1, 1]) {
      box(headMesh, lensMat, s * 0.048, 0.164, 0.142, 0.074, 0.04, 0.018, 0.008).rotation.y = s * 0.14
      box(headMesh, strapCol, s * 0.112, 0.168, 0.068, 0.013, 0.016, 0.136, 0.004)
    }
  } else if (role === 'director') {
    box(headMesh, brass, 0, 0.172, 0.138, 0.204, 0.012, 0.018, 0.003)
    for (const s of [-1, 1]) {
      box(headMesh, amberLens, s * 0.048, 0.165, 0.144, 0.076, 0.036, 0.016, 0.006).rotation.y = s * 0.12
      box(headMesh, brass, s * 0.112, 0.168, 0.07, 0.011, 0.012, 0.134)
    }
  } else if (role === 'heavy') {
    box(headMesh, strapCol, 0, 0.168, 0.138, 0.214, 0.064, 0.044, 0.014)
    box(headMesh, nvgLens, 0, 0.168, 0.158, 0.184, 0.044, 0.018, 0.008)
  }
  if (role === 'recon' || role === 'medic' || role === 'rifleman') {
    for (const s of [-1, 1]) {
      capsule(headMesh, gunDark, s * 0.132, 0.156, 0.004, 0.028, 0.044, 4, 8).scale.set(0.75, 1.0, 1.08)
    }
    cylinder(headMesh, gunDark, 0.088, 0.11, 0.102, 0.006, 0.132, 6).rotation.set(Math.PI / 2, 0, 0.52)
  }
  if (team === 'friendly') {
    // Glowing cyan Operator tactical HUD visor strip across eyewear/brow for unmistakable friendly face IFF!
    const friendlyVisor = lit(0x52f6ff, 2.1)
    box(headMesh, friendlyVisor, 0, 0.168, 0.152, 0.172, 0.026, 0.016)
  }
  bakeShared(headMesh)

  headMeshCache.set(key, headMesh)
  return headMesh
}

function buildSoldierTemplate(
  role: SoldierRole,
  variant: number,
  team: SoldierTeam = 'enemy',
): SoldierTemplate {
  const rp = getRoleParts(role, team)
  const cp = getClothParts(role, variant, team)
  const forearms = getForearmParts(role, variant, team)
  const torsoBase = getTorsoBase(role, variant, team)
  const headMesh = getHeadMesh(role, variant, team)
  const leftBlaster = getSharedLeftBlaster()

  return {
    armX: rp.armX,
    zMuzzle: rp.zMuzzle,
    pelvis: cp.pelvis,
    torsoBase,
    torsoIntact: cp.torsoIntact,
    torsoDamaged: cp.torsoDamaged,
    torsoRuptured: cp.torsoRuptured,
    plateIntact: rp.plateIntact,
    plateDamaged: rp.plateDamaged,
    plateBreached: rp.plateBreached,
    headMesh,
    headgear: rp.headgear,
    headgearDamaged: rp.headgearDamaged,
    openChest: rp.openChest,
    stumps: cp.stumps,
    weapon: rp.weapon,
    legs: cp.legs,
    shins: cp.shins,
    arms: cp.arms,
    forearms,
    limbWear: cp.limbWear,
    leftBlaster,
  }
}

function getSoldierTemplate(
  role: SoldierRole,
  variant: number,
  team: SoldierTeam = 'enemy',
): SoldierTemplate {
  const v = ((variant % 30) + 30) % 30
  const key = `${team}:${role}:${v}`
  let tpl = soldierTemplates.get(key)
  if (!tpl) {
    tpl = buildSoldierTemplate(role, v, team)
    soldierTemplates.set(key, tpl)
  }
  return tpl
}

/**
 * Build one of 7 distinct articulated human soldier target models, aligned to `src/anatomy.ts`'s
 * exact Super Soldier rig coordinates (`body` at y=1.09, `head` at body+0.50, `arms` at body+(±armX,0.38),
 * `legs` at root+(±0.154,0.922)) so Bullet Time vital overlays, OBB hitboxes, dismemberment stumps,
 * and GoreSystem decals line up to the millimeter!
 */
export function createSoldierTarget(role: SoldierRole, variant = 0, team: SoldierTeam = 'enemy'): SoldierRig {
  const tpl = getSoldierTemplate(role, variant, team)

  const root = new T.Group()

  const pelvis = tpl.pelvis.clone(true)
  root.add(pelvis)

  const body = group(root, 0, 1.09, 0)
  body.add(tpl.torsoBase.clone(true))
  const torsoIntact = tpl.torsoIntact.clone(true)
  body.add(torsoIntact)
  const torsoDamaged = tpl.torsoDamaged.clone(true)
  body.add(torsoDamaged)
  const torsoRuptured = tpl.torsoRuptured.clone(true)
  body.add(torsoRuptured)

  const plateIntact = tpl.plateIntact.clone(true)
  body.add(plateIntact)
  const plateDamaged = tpl.plateDamaged.clone(true)
  body.add(plateDamaged)
  const plateBreached = tpl.plateBreached.clone(true)
  body.add(plateBreached)

  const head = group(body, 0, 0.5, 0)
  head.add(tpl.headMesh.clone(true))
  const headgear = tpl.headgear.clone(true)
  head.add(headgear)
  const headgearDamaged = tpl.headgearDamaged.clone(true)
  head.add(headgearDamaged)

  const openChest = tpl.openChest.clone(true)
  bindDefaultMats(openChest)
  body.add(openChest)

  let rocketMuzzle: T.Object3D | undefined
  if (role === 'heavy' || role === 'grenadier') {
    rocketMuzzle = group(body, role === 'heavy' ? 0.27 : 0.24, role === 'heavy' ? 0.56 : 0.55, 0.29)
  }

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
    forceSinglePass: true,
    depthTest: false,
    toneMapped: false,
  })
  const vitalHead = new T.Mesh(vitalHeadGeo, vitalMatHead)
  vitalHead.position.set(0, 0.19, 0.03)
  vitalHead.visible = false
  vitalHead.renderOrder = 20
  vitalHead.userData.isVitalOverlay = true
  head.add(vitalHead)

  const vitalHeart = new T.Mesh(vitalHeartGeo, vitalMatHeart)
  vitalHeart.position.copy(VITAL_CORE_CENTER)
  vitalHeart.position.z += 0.12
  vitalHeart.visible = false
  vitalHeart.renderOrder = 20
  vitalHeart.userData.isVitalOverlay = true
  body.add(vitalHeart)

  const vitalGraceRing = new T.Mesh(vitalGraceGeo, vitalMatGrace)
  vitalGraceRing.position.set(VITAL_CORE_CENTER.x, VITAL_CORE_CENTER.y, 0.265)
  vitalGraceRing.visible = false
  vitalGraceRing.renderOrder = 21
  vitalGraceRing.userData.isVitalOverlay = true
  body.add(vitalGraceRing)

  const weaponMount = group(body, -0.06, 0.14, 0.29)
  const weapon = tpl.weapon.clone(true)
  weaponMount.add(weapon)
  const muzzle = group(weapon, 0, 0.042, tpl.zMuzzle)
  const muzzleFlash = muzzleFlashSprite(muzzle, team === 'friendly' ? 0x62f4ff : 0xffbe52, 0, 0, 0.04, 0.56)
  muzzleFlash.visible = false

  const leg0 = tpl.legs[0].clone(true)
  const shin0 = tpl.shins[0].clone(true)
  const wearLegR = tpl.limbWear.legR.clone(true)
  leg0.add(shin0, wearLegR)
  root.add(leg0)
  const leg1 = tpl.legs[1].clone(true)
  const shin1 = tpl.shins[1].clone(true)
  const wearLegL = tpl.limbWear.legL.clone(true)
  leg1.add(shin1, wearLegL)
  root.add(leg1)

  const arm0 = tpl.arms[0].clone(true)
  const forearm0 = tpl.forearms[0].clone(true)
  const wearArmR = tpl.limbWear.armR.clone(true)
  arm0.add(forearm0, wearArmR)
  body.add(arm0)
  const arm1 = tpl.arms[1].clone(true)
  const forearm1 = tpl.forearms[1].clone(true)
  const wearArmL = tpl.limbWear.armL.clone(true)
  arm1.add(forearm1, wearArmL)
  body.add(arm1)

  const limbWear: Record<LimbZone, T.Group> = {
    armR: wearArmR,
    armL: wearArmL,
    legR: wearLegR,
    legL: wearLegL,
  }

  const leftBlaster = tpl.leftBlaster.clone(true)
  forearm1.add(leftBlaster)

  // SR-01 Oracle Terahertz Through-Wall X-Ray Silhouette proxies (1 shared ShaderMaterial per soldier!)
  const xrayMat = createXraySilhouetteMaterial(team === 'friendly' ? 0x3ad8ff : 0xff4b78)
  const addXrayPart = (parent: T.Object3D, geo: T.BufferGeometry, x: number, y: number, z: number) => {
    const m = new T.Mesh(geo, xrayMat)
    m.position.set(x, y, z)
    m.visible = false
    m.renderOrder = 18
    m.userData.isVitalOverlay = true
    m.userData.isXrayOverlay = true
    parent.add(m)
    return m
  }
  const xrayMeshes: T.Mesh[] = [
    addXrayPart(head, xrayHeadGeo, 0, 0.19, 0.01),
    addXrayPart(body, xrayTorsoGeo, 0, 0.22, 0.02),
    addXrayPart(pelvis, xrayPelvisGeo, 0, 0.02, 0),
    addXrayPart(arm0, xrayArmGeo, 0, -0.14, 0),
    addXrayPart(arm1, xrayArmGeo, 0, -0.14, 0),
    addXrayPart(forearm0, xrayForearmGeo, 0, -0.14, 0),
    addXrayPart(forearm1, xrayForearmGeo, 0, -0.14, 0),
    addXrayPart(leg0, xrayLegGeo, 0, -0.22, 0),
    addXrayPart(leg1, xrayLegGeo, 0, -0.22, 0),
    addXrayPart(shin0, xrayShinGeo, 0, -0.24, 0),
    addXrayPart(shin1, xrayShinGeo, 0, -0.24, 0),
  ]

  const swappableMeshes = collectSwappableMeshes(root)

  // Freeze static child matrices (keep only the 13 animated joints + 2 animated vital overlays dynamic)
  root.traverse((o) => {
    if (
      o === root ||
      o === pelvis ||
      o === body ||
      o === head ||
      o === arm0 ||
      o === arm1 ||
      o === forearm0 ||
      o === forearm1 ||
      o === leg0 ||
      o === leg1 ||
      o === shin0 ||
      o === shin1 ||
      o === weaponMount ||
      o === vitalHeart ||
      o === vitalGraceRing
    ) {
      return
    }
    o.updateMatrix()
    o.matrixAutoUpdate = false
  })

  return {
    role,
    team,
    variant,
    armX: tpl.armX,
    root,
    pelvis,
    body,
    head,
    torsoIntact,
    torsoDamaged,
    torsoRuptured,
    headgear,
    headgearDamaged,
    plateIntact,
    plateDamaged,
    plateBreached,
    limbWear,
    weaponMount,
    weapon,
    muzzle,
    muzzleFlash,
    rocketMuzzle,
    swappableMeshes,
    cryoState: 0,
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
    xrayOverlay: {
      meshes: xrayMeshes,
      mat: xrayMat,
      visible: false,
    },
  }
}

export function setSoldierXrayVisible(rig: SoldierRig, visible: boolean): void {
  if (rig.xrayOverlay.visible === visible) return
  rig.xrayOverlay.visible = visible
  const meshes = rig.xrayOverlay.meshes
  for (let i = 0; i < meshes.length; i++) meshes[i].visible = visible
}

export function setSoldierMatrixAutoUpdate(rig: SoldierRig, auto: boolean): void {
  if (!auto) rig.root.updateMatrixWorld(true)
  rig.root.matrixAutoUpdate = auto
  rig.pelvis.matrixAutoUpdate = auto
  rig.body.matrixAutoUpdate = auto
  rig.head.matrixAutoUpdate = auto
  rig.weaponMount.matrixAutoUpdate = auto
  rig.arms[0].matrixAutoUpdate = auto
  rig.arms[1].matrixAutoUpdate = auto
  rig.forearms[0].matrixAutoUpdate = auto
  rig.forearms[1].matrixAutoUpdate = auto
  rig.legs[0].matrixAutoUpdate = auto
  rig.legs[1].matrixAutoUpdate = auto
  rig.shins[0].matrixAutoUpdate = auto
  rig.shins[1].matrixAutoUpdate = auto
}

export function resetSoldierPose(rig: SoldierRig) {
  if (!rig.root.matrixAutoUpdate) setSoldierMatrixAutoUpdate(rig, true)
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
  clearCharredRig(rig)
  clearDisintegrateRig(rig)
  clearBisectionRig(rig)
  rig.root.traverse((o) => {
    if (
      o instanceof T.Mesh &&
      !o.userData.isWoundSubmesh &&
      !o.userData.isSkeletonFlash &&
      !o.userData.isBisectCap &&
      !o.geometry.userData?.shared
    ) {
      o.geometry.dispose()
    }
  })
  ;(rig.vitalOverlay.head.material as T.Material).dispose()
  ;(rig.vitalOverlay.heart.material as T.Material).dispose()
  ;(rig.vitalOverlay.graceRing.material as T.Material).dispose()
  rig.xrayOverlay.mat.dispose()
}
