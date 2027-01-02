import * as T from 'three'
import { V, type Vec } from './art'

export type LimbZone = 'armR' | 'armL' | 'legR' | 'legL'
export type HitZone = 'head' | 'vitals' | 'torso' | LimbZone
export type HitSubPart =
  'head' | 'body' | 'pelvis' | 'armR' | 'armL' | 'forearmR' | 'forearmL' | 'legR' | 'legL' | 'shinR' | 'shinL'

export type TorsoStage = 0 | 1 | 2

export type DeathPoolMode = 'bleed' | 'thermal' | 'electric' | 'blunt' | 'railgun' | 'cryo' | 'disintegrated'

export type AnatomyState = {
  alive: boolean
  headIntact: boolean
  chestRuptured: boolean
  torsoIntegrity: number // 0..100 structural torso integrity (degrades intact -> torn -> caved-in cavity)
  torsoStage: TorsoStage // 0 = intact, 1 = torn/degraded, 2 = caved-in thoracic cavity
  limbs: Record<LimbZone, number> // 0..100 structural integrity; 0 = severed
  severed: Record<LimbZone, boolean>
  stagger: number
  staggerDir: Vec
  headSnap: Vec
  torsoTwist: number
  armKick: [number, number]
  legBuckle: [number, number]
  clotFlash: number // >0 right after non-vital hit, fades to 0 as clot seals
  clotCount: number
  electrified: number // >0 when hit by Arc-Soldier rounds
  // Ballistic armor & equipment state
  plateHp: number
  plateMax: number
  helmetHp: number
  helmetMax: number
  headgearOn: boolean
  weaponHeld: boolean
  // Accumulated bleeding trauma & lethal weapon signature for realistic corpse pooling
  bleedTrauma: number
  deathWeapon?: string
  deathZone?: HitZone
  deathPoolMode?: DeathPoolMode
  // Corpse collapse state once killed by a vital hit
  corpseVel: Vec
  corpseFall: number // 0 -> 1 collapse progress
  corpseDir: number // fall direction pitch/roll seed
  corpseRoll: number
  corpsePoolSpawned: boolean
  // Cryo-Stasis solid freeze state
  frozen: boolean
  frozenShattered: boolean
  iceHp: number
  iceMaxHp: number
  // Dragon's Breath anti-clot thermal burn & charring state
  burnLevel: number
  burning: boolean
  burnTimer: number
  charred: number
  // Sawblade exact-plane bisection & X-4 Phase Disintegrator state
  bisected: boolean
  disintegrating: boolean
  disintegrated: boolean
}

export function createAnatomy(plateMax = 0, helmetMax = 0): AnatomyState {
  return {
    alive: true,
    headIntact: true,
    chestRuptured: false,
    torsoIntegrity: 100,
    torsoStage: 0,
    limbs: { armR: 100, armL: 100, legR: 100, legL: 100 },
    severed: { armR: false, armL: false, legR: false, legL: false },
    stagger: 0,
    staggerDir: new V(),
    headSnap: new V(),
    torsoTwist: 0,
    armKick: [0, 0],
    legBuckle: [0, 0],
    clotFlash: 0,
    clotCount: 0,
    electrified: 0,
    plateHp: plateMax,
    plateMax,
    helmetHp: helmetMax,
    helmetMax,
    headgearOn: true,
    weaponHeld: true,
    bleedTrauma: 0,
    deathWeapon: undefined,
    deathZone: undefined,
    deathPoolMode: undefined,
    corpseVel: new V(),
    corpseFall: 0,
    corpseDir: 1,
    corpseRoll: 0,
    corpsePoolSpawned: false,
    frozen: false,
    frozenShattered: false,
    iceHp: 0,
    iceMaxHp: 100,
    burnLevel: 0,
    burning: false,
    burnTimer: 0,
    charred: 0,
    bisected: false,
    disintegrating: false,
    disintegrated: false,
  }
}

export function resetAnatomy(a: AnatomyState) {
  a.alive = true
  a.headIntact = true
  a.chestRuptured = false
  a.torsoIntegrity = 100
  a.torsoStage = 0
  a.limbs.armR = a.limbs.armL = a.limbs.legR = a.limbs.legL = 100
  a.severed.armR = a.severed.armL = a.severed.legR = a.severed.legL = false
  a.stagger = 0
  a.staggerDir.setScalar(0)
  a.headSnap.setScalar(0)
  a.torsoTwist = 0
  a.armKick[0] = a.armKick[1] = 0
  a.legBuckle[0] = a.legBuckle[1] = 0
  a.clotFlash = 0
  a.clotCount = 0
  a.electrified = 0
  a.plateHp = a.plateMax
  a.helmetHp = a.helmetMax
  a.headgearOn = true
  a.weaponHeld = true
  a.bleedTrauma = 0
  a.deathWeapon = undefined
  a.deathZone = undefined
  a.deathPoolMode = undefined
  a.corpseVel.setScalar(0)
  a.corpseFall = 0
  a.corpseDir = 1
  a.corpseRoll = 0
  a.corpsePoolSpawned = false
  a.frozen = false
  a.frozenShattered = false
  a.iceHp = 0
  a.iceMaxHp = 100
  a.burnLevel = 0
  a.burning = false
  a.burnTimer = 0
  a.charred = 0
  a.bisected = false
  a.disintegrating = false
  a.disintegrated = false
}

export type RigParts = {
  root: T.Group
  pelvis?: T.Group
  body: T.Group
  head: T.Group
  arms: [T.Group, T.Group] // [0]=armR (s=-1, blaster), [1]=armL (s=+1)
  forearms?: [T.Group, T.Group]
  legs: [T.Group, T.Group] // [0]=legR (s=-1), [1]=legL (s=+1)
  shins?: [T.Group, T.Group]
}

export type ZoneHit = {
  zone: HitZone
  subPart: HitSubPart
  partObj: T.Object3D
  distance: number
  point: Vec
  normal: Vec
  localPoint: Vec
  graceKill: boolean
}

// Local-space bounds aligned tightly to the procedural humanoid meshes in src/models.ts.
// Vital heart/spine core inside `body` local space:
export const VITAL_CORE_CENTER = new V(0, 0.28, 0.02)
export const VITAL_CORE_HALF = new V(0.11, 0.135, 0.19)

const _inv = new T.Matrix4()
const _ro = new V()
const _rd = new V()
const _nWorld = new V()
const _pLocal = new V()

function updateBoneMatrix(bone: T.Object3D, parent: T.Object3D) {
  if (bone.matrixAutoUpdate) bone.updateMatrix()
  bone.matrixWorld.multiplyMatrices(parent.matrixWorld, bone.matrix)
  bone.matrixWorldNeedsUpdate = false
}

export function updateRigBoneMatrices(rig: RigParts): void {
  const root = rig.root
  if (root.matrixAutoUpdate) root.updateMatrix()
  if (root.parent) {
    root.parent.updateWorldMatrix(true, false)
    root.matrixWorld.multiplyMatrices(root.parent.matrixWorld, root.matrix)
  } else {
    root.matrixWorld.copy(root.matrix)
  }
  root.matrixWorldNeedsUpdate = false

  if (rig.pelvis) updateBoneMatrix(rig.pelvis, root)
  const body = rig.body
  updateBoneMatrix(body, root)
  updateBoneMatrix(rig.head, body)
  const arm0 = rig.arms[0]
  const arm1 = rig.arms[1]
  updateBoneMatrix(arm0, body)
  updateBoneMatrix(arm1, body)
  if (rig.forearms) {
    updateBoneMatrix(rig.forearms[0], arm0)
    updateBoneMatrix(rig.forearms[1], arm1)
  }
  const leg0 = rig.legs[0]
  const leg1 = rig.legs[1]
  updateBoneMatrix(leg0, root)
  updateBoneMatrix(leg1, root)
  if (rig.shins) {
    updateBoneMatrix(rig.shins[0], leg0)
    updateBoneMatrix(rig.shins[1], leg1)
  }
}

function rayObb(
  origin: Vec,
  dir: Vec,
  maxDist: number,
  parent: T.Object3D,
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
): number {
  const e = parent.matrixWorld.elements
  const isRigid =
    e[3] === 0 &&
    e[7] === 0 &&
    e[11] === 0 &&
    e[15] === 1 &&
    Math.abs(e[0] * e[0] + e[1] * e[1] + e[2] * e[2] - 1) < 1e-4 &&
    Math.abs(e[4] * e[4] + e[5] * e[5] + e[6] * e[6] - 1) < 1e-4 &&
    Math.abs(e[8] * e[8] + e[9] * e[9] + e[10] * e[10] - 1) < 1e-4 &&
    Math.abs(e[0] * e[4] + e[1] * e[5] + e[2] * e[6]) < 1e-4 &&
    Math.abs(e[0] * e[8] + e[1] * e[9] + e[2] * e[10]) < 1e-4 &&
    Math.abs(e[4] * e[8] + e[5] * e[9] + e[6] * e[10]) < 1e-4

  if (isRigid) {
    const ox = origin.x - e[12]
    const oy = origin.y - e[13]
    const oz = origin.z - e[14]
    _ro.set(
      e[0] * ox + e[1] * oy + e[2] * oz,
      e[4] * ox + e[5] * oy + e[6] * oz,
      e[8] * ox + e[9] * oy + e[10] * oz,
    )
    _rd.set(
      e[0] * dir.x + e[1] * dir.y + e[2] * dir.z,
      e[4] * dir.x + e[5] * dir.y + e[6] * dir.z,
      e[8] * dir.x + e[9] * dir.y + e[10] * dir.z,
    )
    const dLenSq = _rd.lengthSq()
    if (Math.abs(dLenSq - 1) > 1e-6) _rd.normalize()
  } else {
    _inv.copy(parent.matrixWorld).invert()
    _ro.copy(origin).applyMatrix4(_inv)
    // Transform direction vector without translation (humanoid parts are unit-scaled).
    _rd.copy(dir).transformDirection(_inv)
  }
  if (
    !Number.isFinite(_ro.x + _ro.y + _ro.z + _rd.x + _rd.y + _rd.z) ||
    !Number.isFinite(cx + cy + cz + hx + hy + hz) ||
    !(_rd.lengthSq() > 1e-12) ||
    !(maxDist >= 0)
  ) {
    return -1
  }
  let tmin = 0
  let tmax = maxDist
  let hitAxis = -1
  let hitSign = 1

  // X slab
  if (Math.abs(_rd.x) < 1e-7) {
    if (_ro.x < cx - hx || _ro.x > cx + hx) return -1
  } else {
    let t1 = (cx - hx - _ro.x) / _rd.x
    let t2 = (cx + hx - _ro.x) / _rd.x
    let sign = -1
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
      sign = 1
    }
    if (t1 > tmin) {
      tmin = t1
      hitAxis = 0
      hitSign = sign
    }
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return -1
  }

  // Y slab
  if (Math.abs(_rd.y) < 1e-7) {
    if (_ro.y < cy - hy || _ro.y > cy + hy) return -1
  } else {
    let t1 = (cy - hy - _ro.y) / _rd.y
    let t2 = (cy + hy - _ro.y) / _rd.y
    let sign = -1
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
      sign = 1
    }
    if (t1 > tmin) {
      tmin = t1
      hitAxis = 1
      hitSign = sign
    }
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return -1
  }

  // Z slab
  if (Math.abs(_rd.z) < 1e-7) {
    if (_ro.z < cz - hz || _ro.z > cz + hz) return -1
  } else {
    let t1 = (cz - hz - _ro.z) / _rd.z
    let t2 = (cz + hz - _ro.z) / _rd.z
    let sign = -1
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
      sign = 1
    }
    if (t1 > tmin) {
      tmin = t1
      hitAxis = 2
      hitSign = sign
    }
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return -1
  }

  if (tmin < 0 || tmin > maxDist) return -1
  _pLocal.copy(_ro).addScaledVector(_rd, tmin)
  if (isRigid && hitAxis !== -1) {
    const col = hitAxis * 4
    _nWorld.set(e[col] * hitSign, e[col + 1] * hitSign, e[col + 2] * hitSign)
  } else {
    if (hitAxis === -1) _nWorld.copy(_rd).negate().normalize()
    else _nWorld.set(hitAxis === 0 ? hitSign : 0, hitAxis === 1 ? hitSign : 0, hitAxis === 2 ? hitSign : 0)
    _nWorld.transformDirection(parent.matrixWorld)
  }
  return tmin
}

function distToBoxCoords(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
) {
  const dx = Math.max(0, Math.abs(px - cx) - hx)
  const dy = Math.max(0, Math.abs(py - cy) - hy)
  const dz = Math.max(0, Math.abs(pz - cz) - hz)
  return Math.hypot(dx, dy, dz)
}

/**
 * Cast a ray against a Super Soldier's exact articulated anatomical zones.
 * `vitalGrace` expands the heart/sternum vital core radius (higher caliber hydrostatic shock).
 * `headGrace` expands the cranium lethal zone slightly for high-caliber shockwaves.
 * If `penetratesLimb` is true (e.g. .50 cal), an arm hit in front of the torso/head will
 * resolve against the vital zone behind it when both are intersected!
 */
export function raycastAnatomy(
  origin: Vec,
  dir: Vec,
  maxDist: number,
  rig: RigParts,
  anatomy: AnatomyState,
  vitalGrace: number,
  headGrace: number,
  penetratesLimb: boolean,
  skipMatrixUpdate = false,
): ZoneHit | null {
  if (!skipMatrixUpdate) updateRigBoneMatrices(rig)

  let bestZone: HitZone | null = null
  let bestSub: HitSubPart = 'body'
  let bestPart: T.Object3D = rig.body
  let bestDist = Infinity
  let bestGrace = false
  let bestLx = 0,
    bestLy = 0,
    bestLz = 0,
    bestNx = 0,
    bestNy = 0,
    bestNz = 0

  let vitalZone: HitZone | null = null
  let vitalSub: HitSubPart = 'body'
  let vitalPart: T.Object3D = rig.body
  let vitalDist = Infinity
  let vitalGraceHit = false
  let vitalLx = 0,
    vitalLy = 0,
    vitalLz = 0,
    vitalNx = 0,
    vitalNy = 0,
    vitalNz = 0

  const downed = isDowned(anatomy)
  const useArticulatedParts = !anatomy.alive || downed

  // Test zones in exact [head, torso, armR, armL, legR, legL] order for stable tie-breaking.
  if (anatomy.headIntact) {
    const t = rayObb(
      origin,
      dir,
      maxDist,
      rig.head,
      0,
      0.19,
      0.03,
      0.2 + headGrace,
      0.21 + headGrace * 0.8,
      0.2 + headGrace,
    )
    if (t >= 0) {
      const graceKill =
        distToBoxCoords(_pLocal.x, _pLocal.y, _pLocal.z, 0, 0.19, 0.03, 0.2, 0.21, 0.2) > 0.005
      if (t < bestDist) {
        bestZone = 'head'
        bestSub = 'head'
        bestPart = rig.head
        bestDist = t
        bestGrace = graceKill
        bestLx = _pLocal.x
        bestLy = _pLocal.y
        bestLz = _pLocal.z
        bestNx = _nWorld.x
        bestNy = _nWorld.y
        bestNz = _nWorld.z
      }
      if (t < vitalDist) {
        vitalZone = 'head'
        vitalSub = 'head'
        vitalPart = rig.head
        vitalDist = t
        vitalGraceHit = graceKill
        vitalLx = _pLocal.x
        vitalLy = _pLocal.y
        vitalLz = _pLocal.z
        vitalNx = _nWorld.x
        vitalNy = _nWorld.y
        vitalNz = _nWorld.z
      }
    }
  }

  // Torso (chest + gut; pelvis is tested separately on corpses & downed soldiers so bent waist/neck never occlude head)
  {
    const t =
      useArticulatedParts && rig.pelvis
        ? rayObb(origin, dir, maxDist, rig.body, 0, 0.19, 0.01, 0.25, 0.245, 0.16)
        : rayObb(origin, dir, maxDist, rig.body, 0, 0.14, 0.01, 0.265, 0.325, 0.17)
    if (t >= 0) {
      let zone: HitZone = 'torso'
      let graceKill = false
      // `_rd` already holds the normalized ray direction in `rig.body` local space from `rayObb`.
      let minCoreDist = Infinity
      for (let stepIdx = 0; stepIdx < 5; stepIdx++) {
        const s = stepIdx * 0.09
        const d = distToBoxCoords(
          _pLocal.x + _rd.x * s,
          _pLocal.y + _rd.y * s,
          _pLocal.z + _rd.z * s,
          VITAL_CORE_CENTER.x,
          VITAL_CORE_CENTER.y,
          VITAL_CORE_CENTER.z,
          VITAL_CORE_HALF.x,
          VITAL_CORE_HALF.y,
          VITAL_CORE_HALF.z,
        )
        if (d < minCoreDist) minCoreDist = d
      }
      if (minCoreDist <= 0.001) {
        zone = 'vitals'
      } else if (minCoreDist <= vitalGrace) {
        zone = 'vitals'
        graceKill = true
      }
      if (t < bestDist) {
        bestZone = zone
        bestSub = 'body'
        bestPart = rig.body
        bestDist = t
        bestGrace = graceKill
        bestLx = _pLocal.x
        bestLy = _pLocal.y
        bestLz = _pLocal.z
        bestNx = _nWorld.x
        bestNy = _nWorld.y
        bestNz = _nWorld.z
      }
      if (zone === 'vitals' && t < vitalDist) {
        vitalZone = zone
        vitalSub = 'body'
        vitalPart = rig.body
        vitalDist = t
        vitalGraceHit = graceKill
        vitalLx = _pLocal.x
        vitalLy = _pLocal.y
        vitalLz = _pLocal.z
        vitalNx = _nWorld.x
        vitalNy = _nWorld.y
        vitalNz = _nWorld.z
      }
    }
  }

  if (!anatomy.severed.armR) {
    const t = rayObb(origin, dir, maxDist, rig.arms[0], 0, -0.22, 0.14, 0.145, 0.34, 0.28)
    if (t >= 0 && t < bestDist) {
      bestZone = 'armR'
      bestSub = 'armR'
      bestPart = rig.arms[0]
      bestDist = t
      bestGrace = false
      bestLx = _pLocal.x
      bestLy = _pLocal.y
      bestLz = _pLocal.z
      bestNx = _nWorld.x
      bestNy = _nWorld.y
      bestNz = _nWorld.z
    }
    if (useArticulatedParts && rig.forearms) {
      const tf = rayObb(origin, dir, maxDist, rig.forearms[0], 0.06, -0.09, 0.14, 0.11, 0.14, 0.2)
      if (tf >= 0 && tf < bestDist) {
        bestZone = 'armR'
        bestSub = 'forearmR'
        bestPart = rig.forearms[0]
        bestDist = tf
        bestGrace = false
        bestLx = _pLocal.x
        bestLy = _pLocal.y
        bestLz = _pLocal.z
        bestNx = _nWorld.x
        bestNy = _nWorld.y
        bestNz = _nWorld.z
      }
    }
  }
  if (!anatomy.severed.armL) {
    const t = rayObb(origin, dir, maxDist, rig.arms[1], 0, -0.22, 0.12, 0.145, 0.34, 0.25)
    if (t >= 0 && t < bestDist) {
      bestZone = 'armL'
      bestSub = 'armL'
      bestPart = rig.arms[1]
      bestDist = t
      bestGrace = false
      bestLx = _pLocal.x
      bestLy = _pLocal.y
      bestLz = _pLocal.z
      bestNx = _nWorld.x
      bestNy = _nWorld.y
      bestNz = _nWorld.z
    }
    if (useArticulatedParts && rig.forearms) {
      const tf = rayObb(origin, dir, maxDist, rig.forearms[1], -0.06, -0.09, 0.14, 0.11, 0.14, 0.2)
      if (tf >= 0 && tf < bestDist) {
        bestZone = 'armL'
        bestSub = 'forearmL'
        bestPart = rig.forearms[1]
        bestDist = tf
        bestGrace = false
        bestLx = _pLocal.x
        bestLy = _pLocal.y
        bestLz = _pLocal.z
        bestNx = _nWorld.x
        bestNy = _nWorld.y
        bestNz = _nWorld.z
      }
    }
  }
  if (!anatomy.severed.legR) {
    if (rig.shins) {
      const t = rayObb(origin, dir, maxDist, rig.legs[0], 0, -0.22, 0.01, 0.14, 0.25, 0.15)
      if (t >= 0 && t < bestDist) {
        bestZone = 'legR'
        bestSub = 'legR'
        bestPart = rig.legs[0]
        bestDist = t
        bestGrace = false
        bestLx = _pLocal.x
        bestLy = _pLocal.y
        bestLz = _pLocal.z
        bestNx = _nWorld.x
        bestNy = _nWorld.y
        bestNz = _nWorld.z
      }
      const ts = rayObb(origin, dir, maxDist, rig.shins[0], 0, -0.22, 0.03, 0.13, 0.26, 0.17)
      if (ts >= 0 && ts < bestDist) {
        bestZone = 'legR'
        bestSub = 'shinR'
        bestPart = rig.shins[0]
        bestDist = ts
        bestGrace = false
        bestLx = _pLocal.x
        bestLy = _pLocal.y
        bestLz = _pLocal.z
        bestNx = _nWorld.x
        bestNy = _nWorld.y
        bestNz = _nWorld.z
      }
    } else {
      const t = rayObb(origin, dir, maxDist, rig.legs[0], 0, -0.45, 0.02, 0.14, 0.46, 0.17)
      if (t >= 0 && t < bestDist) {
        bestZone = 'legR'
        bestSub = 'legR'
        bestPart = rig.legs[0]
        bestDist = t
        bestGrace = false
        bestLx = _pLocal.x
        bestLy = _pLocal.y
        bestLz = _pLocal.z
        bestNx = _nWorld.x
        bestNy = _nWorld.y
        bestNz = _nWorld.z
      }
    }
  }
  if (!anatomy.severed.legL) {
    if (rig.shins) {
      const t = rayObb(origin, dir, maxDist, rig.legs[1], 0, -0.22, 0.01, 0.14, 0.25, 0.15)
      if (t >= 0 && t < bestDist) {
        bestZone = 'legL'
        bestSub = 'legL'
        bestPart = rig.legs[1]
        bestDist = t
        bestGrace = false
        bestLx = _pLocal.x
        bestLy = _pLocal.y
        bestLz = _pLocal.z
        bestNx = _nWorld.x
        bestNy = _nWorld.y
        bestNz = _nWorld.z
      }
      const ts = rayObb(origin, dir, maxDist, rig.shins[1], 0, -0.22, 0.03, 0.13, 0.26, 0.17)
      if (ts >= 0 && ts < bestDist) {
        bestZone = 'legL'
        bestSub = 'shinL'
        bestPart = rig.shins[1]
        bestDist = ts
        bestGrace = false
        bestLx = _pLocal.x
        bestLy = _pLocal.y
        bestLz = _pLocal.z
        bestNx = _nWorld.x
        bestNy = _nWorld.y
        bestNz = _nWorld.z
      }
    } else {
      const t = rayObb(origin, dir, maxDist, rig.legs[1], 0, -0.45, 0.02, 0.14, 0.46, 0.17)
      if (t >= 0 && t < bestDist) {
        bestZone = 'legL'
        bestSub = 'legL'
        bestPart = rig.legs[1]
        bestDist = t
        bestGrace = false
        bestLx = _pLocal.x
        bestLy = _pLocal.y
        bestLz = _pLocal.z
        bestNx = _nWorld.x
        bestNy = _nWorld.y
        bestNz = _nWorld.z
      }
    }
  }
  if (useArticulatedParts && rig.pelvis) {
    const tp = rayObb(origin, dir, maxDist, rig.pelvis, 0, 0, 0, 0.24, 0.12, 0.17)
    if (tp >= 0 && tp < bestDist) {
      bestZone = 'torso'
      bestSub = 'pelvis'
      bestPart = rig.pelvis
      bestDist = tp
      bestGrace = false
      bestLx = _pLocal.x
      bestLy = _pLocal.y
      bestLz = _pLocal.z
      bestNx = _nWorld.x
      bestNy = _nWorld.y
      bestNz = _nWorld.z
    }
  }

  if (!bestZone) return null

  // High-caliber over-penetration: on living targets, if the first hit is an arm, resolve against the vital zone behind it!
  if (anatomy.alive && penetratesLimb && (bestZone === 'armR' || bestZone === 'armL') && vitalZone) {
    return {
      zone: vitalZone,
      subPart: vitalSub,
      partObj: vitalPart,
      distance: vitalDist,
      point: origin.clone().addScaledVector(dir, vitalDist),
      normal: new V(vitalNx, vitalNy, vitalNz),
      localPoint: new V(vitalLx, vitalLy, vitalLz),
      graceKill: vitalGraceHit,
    }
  }

  return {
    zone: bestZone,
    subPart: bestSub,
    partObj: bestPart,
    distance: bestDist,
    point: origin.clone().addScaledVector(dir, bestDist),
    normal: new V(bestNx, bestNy, bestNz),
    localPoint: new V(bestLx, bestLy, bestLz),
    graceKill: bestGrace,
  }
}

export type CrippleMode = 'intact' | 'limp' | 'oneLegDown' | 'noLegsDown'

export function severedLegCount(a: AnatomyState) {
  return +a.severed.legR + +a.severed.legL
}

export function fracturedLegCount(a: AnatomyState) {
  return +(!a.severed.legR && a.limbs.legR <= 15) + +(!a.severed.legL && a.limbs.legL <= 15)
}

export function severedArmCount(a: AnatomyState) {
  return +a.severed.armR + +a.severed.armL
}

/**
 * True when bipedal upright stance is physically impossible (any severed leg or both femurs fractured).
 * Downed super soldiers collapse to the floor and continue fighting/crawling from the ground.
 */
export function isDowned(a: AnatomyState) {
  return severedLegCount(a) >= 1 || fracturedLegCount(a) >= 2
}

export function crippleMode(a: AnatomyState): CrippleMode {
  const legsLost = severedLegCount(a)
  if (legsLost >= 2) return 'noLegsDown'
  if (legsLost === 1) return 'oneLegDown'
  const frac = fracturedLegCount(a)
  if (frac >= 2) return 'noLegsDown'
  if (frac === 1) return 'limp'
  return 'intact'
}

/**
 * Vertical stance/eye drop (meters) for crippled bots (limping, seated hip-brace, or prone/crawling on floor).
 */
export function stanceDrop(a: AnatomyState) {
  const mode = crippleMode(a)
  if (mode === 'intact') return 0
  if (mode === 'limp') return 0.1
  if (mode === 'oneLegDown') return 0.78
  return 1.02
}

export type LocalBoxBounds = readonly [cx: number, cy: number, cz: number, hx: number, hy: number, hz: number]

/**
 * Rendered mesh local AABB bounds matching `src/soldier.ts` so entry & exit wounds snap flush to clothing,
 * skin, or armor rather than floating on padded hitboxes.
 */
export function renderedPartBounds(sub: HitSubPart, heavyScale = 1, hasPlateFront = false): LocalBoxBounds {
  switch (sub) {
    case 'head':
      return [0, 0.165, 0.022, 0.125, 0.12, 0.132]
    case 'body': {
      // Clear front steel chest plate / mag pouches cleanly without floating!
      const hz = hasPlateFront ? (heavyScale > 1.04 ? 0.222 : 0.198) : 0.166 * heavyScale
      return [0, 0.225, 0, 0.256 * heavyScale, 0.225, hz]
    }
    case 'pelvis':
      return [0, 0, 0, 0.225 * heavyScale, 0.095, 0.155 * heavyScale]
    case 'armR':
    case 'armL':
      return [0, -0.13, 0, 0.08 * heavyScale, 0.155, 0.084 * heavyScale]
    case 'forearmR':
      return [0.065, -0.08, 0.13, 0.068 * heavyScale, 0.072, 0.145]
    case 'forearmL':
      return [-0.065, -0.08, 0.13, 0.068 * heavyScale, 0.072, 0.145]
    case 'legR':
    case 'legL':
      return [0, -0.22, 0.008, 0.098 * heavyScale, 0.225, 0.104 * heavyScale]
    case 'shinR':
    case 'shinL':
      return [0, -0.18, 0.012, 0.082 * heavyScale, 0.23, 0.092 * heavyScale]
  }
}

/**
 * Snap a local impact point flush onto the rendered surface AABB face aligned with `localNormal`,
 * and optionally compute the exact opposite-side exit point + outward exit normal along `localDir`.
 */
export function snapWoundAndComputeExit(
  localPt: Vec,
  localNormal: Vec,
  localDir: Vec,
  bounds: LocalBoxBounds,
): {
  entryPt: Vec
  entryNormal: Vec
  exitPt: Vec | null
  exitNormal: Vec | null
} {
  const [cx, cy, cz, hx, hy, hz] = bounds
  const tx = hx * 0.86
  const ty = hy * 0.86
  const tz = hz * 0.86
  const ex = T.MathUtils.clamp(localPt.x, cx - tx, cx + tx)
  const ey = T.MathUtils.clamp(localPt.y, cy - ty, cy + ty)
  const ez = T.MathUtils.clamp(localPt.z, cz - tz, cz + tz)

  const ax = Math.abs(localNormal.x)
  const ay = Math.abs(localNormal.y)
  const az = Math.abs(localNormal.z)

  const entryPt = new V(ex, ey, ez)
  const entryNormal = new V()
  if (ax >= ay && ax >= az) {
    const s = localNormal.x >= 0 ? 1 : -1
    entryPt.x = cx + s * hx
    entryNormal.set(s, 0, 0)
  } else if (ay >= ax && ay >= az) {
    const s = localNormal.y >= 0 ? 1 : -1
    entryPt.y = cy + s * hy
    entryNormal.set(0, s, 0)
  } else {
    const s = localNormal.z >= 0 ? 1 : -1
    entryPt.z = cz + s * hz
    entryNormal.set(0, 0, s)
  }

  // Compute exit face by intersecting ray (entryPt + t * localDir) with the 6 AABB boundary planes (t > 0.04)
  let exitT = Infinity
  let exitAxis = -1
  let exitSign = 1
  const dirLen = localDir.length()
  if (dirLen > 1e-5) {
    const dx = localDir.x / dirLen
    const dy = localDir.y / dirLen
    const dz = localDir.z / dirLen

    const checkAxis = (p: number, d: number, c: number, h: number, axis: number) => {
      if (Math.abs(d) < 1e-5) return
      const s = d > 0 ? 1 : -1
      const plane = c + s * h
      const t = (plane - p) / d
      if (t > 0.04 && t < exitT) {
        exitT = t
        exitAxis = axis
        exitSign = s
      }
    }
    checkAxis(entryPt.x, dx, cx, hx, 0)
    checkAxis(entryPt.y, dy, cy, hy, 1)
    checkAxis(entryPt.z, dz, cz, hz, 2)

    if (exitAxis >= 0 && exitT < 0.75) {
      const exitPt = new V(
        exitAxis === 0 ? cx + exitSign * hx : T.MathUtils.clamp(entryPt.x + dx * exitT, cx - tx, cx + tx),
        exitAxis === 1 ? cy + exitSign * hy : T.MathUtils.clamp(entryPt.y + dy * exitT, cy - ty, cy + ty),
        exitAxis === 2 ? cz + exitSign * hz : T.MathUtils.clamp(entryPt.z + dz * exitT, cz - tz, cz + tz),
      )
      const exitNormal = new V(
        exitAxis === 0 ? exitSign : 0,
        exitAxis === 1 ? exitSign : 0,
        exitAxis === 2 ? exitSign : 0,
      )
      // Avoid degenerate overlapping exit if grazing hit exited same face
      if (exitNormal.dot(entryNormal) < 0.5 && exitPt.distanceTo(entryPt) > 0.07) {
        return { entryPt, entryNormal, exitPt, exitNormal }
      }
    }
  }

  return { entryPt, entryNormal, exitPt: null, exitNormal: null }
}
