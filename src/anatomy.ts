import * as T from 'three'
import { V, type Vec } from './art'

export type LimbZone = 'armR' | 'armL' | 'legR' | 'legL'
export type HitZone = 'head' | 'vitals' | 'torso' | LimbZone

export type AnatomyState = {
  alive: boolean
  headIntact: boolean
  chestRuptured: boolean
  limbs: Record<LimbZone, number> // 0..100 structural integrity; 0 = severed
  severed: Record<LimbZone, boolean>
  stagger: number
  staggerDir: Vec
  clotFlash: number // >0 right after non-vital hit, fades to 0 as clot seals
  clotCount: number
  electrified: number // >0 when hit by Arc-Soldier rounds
  // Corpse collapse state once killed by a vital hit
  corpseVel: Vec
  corpseFall: number // 0 -> 1 collapse progress
  corpseDir: number // fall direction pitch/roll seed
  corpseRoll: number
  corpsePoolSpawned: boolean
}

export function createAnatomy(): AnatomyState {
  return {
    alive: true,
    headIntact: true,
    chestRuptured: false,
    limbs: { armR: 100, armL: 100, legR: 100, legL: 100 },
    severed: { armR: false, armL: false, legR: false, legL: false },
    stagger: 0,
    staggerDir: new V(),
    clotFlash: 0,
    clotCount: 0,
    electrified: 0,
    corpseVel: new V(),
    corpseFall: 0,
    corpseDir: 1,
    corpseRoll: 0,
    corpsePoolSpawned: false,
  }
}

export function resetAnatomy(a: AnatomyState) {
  a.alive = true
  a.headIntact = true
  a.chestRuptured = false
  a.limbs.armR = a.limbs.armL = a.limbs.legR = a.limbs.legL = 100
  a.severed.armR = a.severed.armL = a.severed.legR = a.severed.legL = false
  a.stagger = 0
  a.staggerDir.setScalar(0)
  a.clotFlash = 0
  a.clotCount = 0
  a.electrified = 0
  a.corpseVel.setScalar(0)
  a.corpseFall = 0
  a.corpseDir = 1
  a.corpseRoll = 0
  a.corpsePoolSpawned = false
}

export type RigParts = {
  root: T.Group
  body: T.Group
  head: T.Group
  arms: [T.Group, T.Group] // [0]=armR (s=-1, blaster), [1]=armL (s=+1)
  legs: [T.Group, T.Group] // [0]=legR (s=-1), [1]=legL (s=+1)
}

export type ZoneHit = {
  zone: HitZone
  distance: number
  point: Vec
  normal: Vec
  localPoint: Vec
  graceKill: boolean
}

type ObbDef = {
  zone: Exclude<HitZone, 'vitals'>
  parent: T.Object3D
  center: [number, number, number]
  half: [number, number, number]
}

// Local-space bounds aligned tightly to the procedural humanoid meshes in src/models.ts.
// Vital heart/spine core inside `body` local space:
export const VITAL_CORE_CENTER = new V(0, 0.28, 0.02)
export const VITAL_CORE_HALF = new V(0.11, 0.135, 0.19)

const _inv = new T.Matrix4()
const _ro = new V()
const _rd = new V()
const _nLocal = new V()
const _pLocal = new V()
const _qWorld = new T.Quaternion()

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
): { t: number; localPoint: Vec; normal: Vec } | null {
  _inv.copy(parent.matrixWorld).invert()
  _ro.copy(origin).applyMatrix4(_inv)
  // Transform direction vector without translation
  _rd.copy(dir).transformDirection(_inv)
  // Account for any scale on parent (our humanoid parts are unit-scaled, so transformDirection is exact).
  let tmin = 0
  let tmax = maxDist
  let hitAxis = -1
  let hitSign = 1

  const mins = [cx - hx, cy - hy, cz - hz]
  const maxs = [cx + hx, cy + hy, cz + hz]
  const ros = [_ro.x, _ro.y, _ro.z]
  const rds = [_rd.x, _rd.y, _rd.z]

  for (let axis = 0; axis < 3; axis++) {
    const o = ros[axis]
    const d = rds[axis]
    if (Math.abs(d) < 1e-7) {
      if (o < mins[axis] || o > maxs[axis]) return null
    } else {
      let t1 = (mins[axis] - o) / d
      let t2 = (maxs[axis] - o) / d
      let sign = -1
      if (t1 > t2) {
        const tmp = t1
        t1 = t2
        t2 = tmp
        sign = 1
      }
      if (t1 > tmin) {
        tmin = t1
        hitAxis = axis
        hitSign = sign
      }
      if (t2 < tmax) tmax = t2
      if (tmin > tmax) return null
    }
  }
  if (tmin < 0 || tmin > maxDist) return null
  _pLocal.copy(_ro).addScaledVector(_rd, tmin)
  _nLocal.set(hitAxis === 0 ? hitSign : 0, hitAxis === 1 ? hitSign : 0, hitAxis === 2 ? hitSign : 0)
  if (hitAxis === -1) _nLocal.copy(_rd).negate().normalize()
  parent.getWorldQuaternion(_qWorld)
  return {
    t: tmin,
    localPoint: _pLocal.clone(),
    normal: _nLocal.clone().applyQuaternion(_qWorld).normalize(),
  }
}

function distToBox(p: Vec, c: Vec, h: Vec) {
  const dx = Math.max(0, Math.abs(p.x - c.x) - h.x)
  const dy = Math.max(0, Math.abs(p.y - c.y) - h.y)
  const dz = Math.max(0, Math.abs(p.z - c.z) - h.z)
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
): ZoneHit | null {
  rig.root.updateMatrixWorld(true)

  const defs: ObbDef[] = []
  if (anatomy.headIntact) {
    defs.push({
      zone: 'head',
      parent: rig.head,
      center: [0, 0.19, 0.03],
      half: [0.2 + headGrace, 0.21 + headGrace * 0.8, 0.2 + headGrace],
    })
  }
  // Torso (chest + gut + pelvis)
  defs.push({
    zone: 'torso',
    parent: rig.body,
    center: [0, 0.14, 0.01],
    half: [0.295, 0.355, 0.215],
  })
  if (!anatomy.severed.armR) {
    defs.push({
      zone: 'armR',
      parent: rig.arms[0],
      center: [0, -0.22, 0.14],
      half: [0.145, 0.34, 0.28],
    })
  }
  if (!anatomy.severed.armL) {
    defs.push({
      zone: 'armL',
      parent: rig.arms[1],
      center: [0, -0.22, 0.12],
      half: [0.145, 0.34, 0.25],
    })
  }
  if (!anatomy.severed.legR) {
    defs.push({
      zone: 'legR',
      parent: rig.legs[0],
      center: [0, -0.45, 0.02],
      half: [0.14, 0.46, 0.17],
    })
  }
  if (!anatomy.severed.legL) {
    defs.push({
      zone: 'legL',
      parent: rig.legs[1],
      center: [0, -0.45, 0.02],
      half: [0.14, 0.46, 0.17],
    })
  }

  const hits: ZoneHit[] = []
  for (const def of defs) {
    const res = rayObb(
      origin,
      dir,
      maxDist,
      def.parent,
      def.center[0],
      def.center[1],
      def.center[2],
      def.half[0],
      def.half[1],
      def.half[2],
    )
    if (!res) continue
    let zone: HitZone = def.zone
    let graceKill = false

    if (def.zone === 'head') {
      // Check whether it hit true cranium or the caliber head-grace shell
      const coreHeadDist = distToBox(res.localPoint, new V(0, 0.19, 0.03), new V(0.2, 0.21, 0.2))
      graceKill = coreHeadDist > 0.005
    } else if (def.zone === 'torso') {
      // Evaluate distance to the vital heart/mediastinum core inside the torso!
      // Sample along the ray segment through the torso so angled shots that pierce the core count!
      const localRayDir = dir.clone().transformDirection(_inv.copy(rig.body.matrixWorld).invert()).normalize()
      let minCoreDist = Infinity
      for (const s of [0, 0.09, 0.18, 0.27, 0.36]) {
        const sample = res.localPoint.clone().addScaledVector(localRayDir, s)
        const d = distToBox(sample, VITAL_CORE_CENTER, VITAL_CORE_HALF)
        if (d < minCoreDist) minCoreDist = d
      }
      if (minCoreDist <= 0.001) {
        zone = 'vitals'
        graceKill = false
      } else if (minCoreDist <= vitalGrace) {
        zone = 'vitals'
        graceKill = true
      }
    }

    hits.push({
      zone,
      distance: res.t,
      point: origin.clone().addScaledVector(dir, res.t),
      normal: res.normal,
      localPoint: res.localPoint,
      graceKill,
    })
  }

  if (!hits.length) return null
  hits.sort((a, b) => a.distance - b.distance)

  // High-caliber over-penetration: if the first hit is an arm, check if the shot also passes through head/vitals!
  if (penetratesLimb && (hits[0].zone === 'armR' || hits[0].zone === 'armL')) {
    const vitalBehind = hits.find((h) => h.zone === 'head' || h.zone === 'vitals')
    if (vitalBehind) return vitalBehind
  }

  return hits[0]
}

export function severedLegCount(a: AnatomyState) {
  return +a.severed.legR + +a.severed.legL
}

export function severedArmCount(a: AnatomyState) {
  return +a.severed.armR + +a.severed.armL
}

/**
 * Vertical stance offset (meters) for bots missing legs so they visibly drop to a limp/kneel/crawl!
 */
export function stanceDrop(a: AnatomyState) {
  const legsLost = severedLegCount(a)
  if (legsLost === 0) return 0
  if (legsLost === 1) return 0.44
  return 0.78
}
