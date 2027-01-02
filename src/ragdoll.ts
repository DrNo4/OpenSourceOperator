import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Vec } from './art'
import type { AnatomyState, HitSubPart, HitZone, LimbZone } from './anatomy'
import { setSoldierMatrixAutoUpdate, type SoldierRig, type SoldierRole } from './soldier'

// Collision group layout (upper 16 bits = membership, lower 16 bits = filter):
// - Environment & dynamic props keep Rapier default (0xFFFF_FFFF): collide with everything (including ragdolls!).
// - Player & living bots: membership = bit 1 (0x0002), filter = bits 0..1 (0x0003) -> never snag on any ragdoll lane.
// - Each Ragdoll instance gets one of 12 rotating lane bits (bits 2..13):
//   membership = (1 << bit), filter = (0xFFFD & ~(1 << bit)) -> collides with world, props, and OTHER ragdolls
//   (corpse piling/draping!), while disabling intra-ragdoll self-contacts (eliminating forearm/chest floor-pinch
//   explosions, crouched thigh-vs-chest pops, and delayed arm-promotion jitter!).
export const PLAYER_BOT_GROUPS = ((0x0002 << 16) | 0x0003) >>> 0
export const RAGDOLL_GROUPS = ((0x0004 << 16) | 0xfff9) >>> 0
export const QUERY_NO_RAGDOLL = ((0xffff << 16) | 0x0003) >>> 0

const RAGDOLL_LANE_COUNT = 12
let nextRagdollLane = 0

function allocateRagdollGroups(): number {
  const bit = 1 << (2 + (nextRagdollLane++ % RAGDOLL_LANE_COUNT))
  const filter = (0xfffd & ~bit) >>> 0
  return ((bit << 16) | filter) >>> 0
}

export type BoneId =
  | 'pelvis'
  | 'chest'
  | 'head'
  | 'armR'
  | 'forearmR'
  | 'armL'
  | 'forearmL'
  | 'legR'
  | 'shinR'
  | 'legL'
  | 'shinL'

export type ImpactStyle = 'ballistic' | 'railgun' | 'thermal' | 'electric' | 'blade' | 'blast' | 'blunt'

export type RagdollImpactEvent = {
  boneId: BoneId
  pos: Vec
  normal: Vec
  speed: number
  kind: 'heavy' | 'head' | 'limb'
  horizontal: boolean
}

type BoneState = {
  id: BoneId
  body: R.RigidBody
  colliders: R.Collider[]
  parent?: BoneId
  prevPos: Vec
  prevQuat: T.Quaternion
  preStepVel: Vec
  curPos: { x: number; y: number; z: number }
  curQuat: { x: number; y: number; z: number; w: number }
  curLinvel: { x: number; y: number; z: number }
  curAngvel: { x: number; y: number; z: number }
  sleeping: boolean
  snapped: boolean
  angDirty: boolean
  mass: number
  baseLinearDamp: number
  baseAngularDamp: number
  maxAngVel: number
}

const IMPACT_CHECK_ORDER: readonly [BoneId, 'heavy' | 'head' | 'limb', number][] = [
  ['chest', 'heavy', 2.05],
  ['pelvis', 'heavy', 2.15],
  ['head', 'head', 2.55],
  ['legR', 'limb', 3.1],
  ['legL', 'limb', 3.1],
  ['armR', 'limb', 3.3],
  ['armL', 'limb', 3.3],
]

type SwingTwistLimit = {
  parent: BoneId
  child: BoneId
  parentBone: BoneState
  childBone: BoneState
  // Longitudinal bone axis in parent & child local space: +1 for +Y (spine/neck), -1 for -Y (arms/legs)
  twistAxisY: 1 | -1
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  minTwist: number
  maxTwist: number
  damping: number
  stiffness: number
  toneTarget: T.Quaternion
  toneStrength: number
}

type HingeMotor = {
  joint: R.RevoluteImpulseJoint
  kind: 'knee' | 'elbow'
  baseDamping: number
  targetAngle: number
  motorMode: 'none' | 'vel' | 'pos'
  motorArg0: number
  motorArg1: number
  motorArg2: number
}

export type RagdollDeathImpulse = {
  zone: HitZone
  hitPoint: Vec
  dir: Vec
  impulse: number
  baseVelocity: Vec
  role?: SoldierRole
  impactStyle?: ImpactStyle
  slashTangent?: Vec
  blastOrigin?: Vec
  decapitate?: boolean
  stridePhase?: number
  moveSpeed?: number
  headgearOn?: boolean
  floorY?: number
  boundsLimit?: number
  rand?: () => number
  /** Optional subset of bones to build (used by M-77 Sawblade dual-half exact-plane bisection!). */
  includeBones?: ReadonlySet<BoneId>
  /** Optional collider offset/shrink for split torso/pelvis halves so dual ragdoll halves never interpenetrate on spawn. */
  bisectHalf?: { normal: Vec; side: 1 | -1; splitBones?: ReadonlySet<BoneId> }
}

// Ragdoll gravity scale: Sandbox uses 21 m/s^2 for snappy Super Soldier jumps, while realistic
// heavy Earth-weight human collapses sit around ~12.2 m/s^2 (21 * 0.58). Still scales proportionally
// with the user's Gravity tuning slider!
const RAGDOLL_GRAVITY_SCALE = 0.58
const RAGDOLL_SOLVER_ITERS = 10
const MAX_RAGDOLL_LIN_VEL = 16.0

const ROLE_MASS_SCALE: Record<SoldierRole, number> = {
  recon: 0.86,
  director: 0.94,
  medic: 0.95,
  marksman: 0.97,
  rifleman: 1.0,
  grenadier: 1.08,
  heavy: 1.28,
}

// Reusable scratch objects (zero per-tick heap allocations)
const _pos = new V()
const _quat = new T.Quaternion()
const _scale = new V()
const _pPos = new V()
const _pQuat = new T.Quaternion()
const _pInvQuat = new T.Quaternion()
const _chestPos = new V()
const _chestQuat = new T.Quaternion()
const _chestInvQuat = new T.Quaternion()
const _cPos = new V()
const _cQuat = new T.Quaternion()
const _relQuat = new T.Quaternion()
const _twistQuat = new T.Quaternion()
const _swingQuat = new T.Quaternion()
const _clampSwing = new T.Quaternion()
const _clampTwist = new T.Quaternion()
const _clampQuat = new T.Quaternion()
const _errQuat = new T.Quaternion()
const _errWorld = new V()
const _poseErrQuat = new T.Quaternion()
const _poseErrWorld = new V()
const _angVelP = new V()
const _angVelC = new V()
const _relAngVel = new V()
const _imp = new V()
const _dir = new V()
const _armVec = new V()
const _upAxis = new V(0, 1, 0)
const _forearmDir = new V()
const _forearmQuat = new T.Quaternion()
const _dv = new V()
const _normal = new V()
const _linvelScratch = { x: 0, y: 0, z: 0 }

function setBodyState(
  world: R.World,
  obj: T.Object3D,
  baseVel: Vec,
  linearDamp: number,
  angularDamp: number,
  ccd: boolean,
  liftY = 0,
) {
  obj.matrixWorld.decompose(_pos, _quat, _scale)
  _pos.y += liftY
  const desc = R.RigidBodyDesc.dynamic()
    .setTranslation(_pos.x, _pos.y, _pos.z)
    .setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w })
    .setLinvel(baseVel.x, baseVel.y, baseVel.z)
    .setLinearDamping(linearDamp)
    .setAngularDamping(angularDamp)
    .setGravityScale(RAGDOLL_GRAVITY_SCALE)
    .setAdditionalSolverIterations(RAGDOLL_SOLVER_ITERS)
    .setCcdEnabled(ccd)
  return {
    body: world.createRigidBody(desc),
    pos: _pos.clone(),
    quat: _quat.clone(),
  }
}

function makeTargetQuat(rx: number, ry: number, rz: number) {
  return new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'XYZ'))
}

function configureColliderSurface(
  desc: R.ColliderDesc,
  mass: number,
  friction: number,
  groups: number,
  restitution = 0.0,
) {
  return desc
    .setMass(mass)
    .setFriction(friction)
    .setFrictionCombineRule(R.CoefficientCombineRule.Max)
    .setRestitution(restitution)
    .setRestitutionCombineRule(R.CoefficientCombineRule.Min)
    .setCollisionGroups(groups)
    .setSolverGroups(groups)
}

export class Ragdoll {
  readonly bones = new Map<BoneId, BoneState>()
  private boneList: BoneState[] = []
  private anchorBone: BoneState | undefined
  readonly role: SoldierRole
  readonly massScale: number
  private readonly oobLimit: number
  private joints = new Map<string, R.ImpulseJoint>()
  private limits: SwingTwistLimit[] = []
  private hinges: HingeMotor[] = []
  private destroyed = false
  private coreThudCd = 0
  private headThudCd = 0
  private limbThudCd = 0
  private settleAccum = 0
  private quietAccum = 0
  private sleepBlend = 0
  private groundAbsorb = 0
  private muscleTone = 0
  private toneDecay = 0.28
  private spasmTimer = 0
  private spasmPhase: number
  private readonly rand: () => number
  private externalImpulseGuard = 0
  private lastLinExtra = NaN
  private lastAngExtra = NaN
  private postStepCached = false
  age = 0
  settled = false
  poolSpawned = false
  public sleepSynced = false

  constructor(
    private world: R.World,
    rig: SoldierRig,
    anatomy: AnatomyState,
    death: RagdollDeathImpulse,
  ) {
    this.rand = death.rand ?? Math.random
    this.spasmPhase = this.rand() * Math.PI * 2
    rig.root.updateMatrixWorld(true)

    this.role = death.role ?? rig.role
    this.massScale = ROLE_MASS_SCALE[this.role] ?? 1.0
    this.oobLimit = death.boundsLimit ?? 22.5
    const hs = this.role === 'heavy' ? 1.07 : this.role === 'recon' ? 0.96 : 1.0
    const heavyArmorBonus = this.role === 'heavy' ? 1.15 : 1.0
    const ragdollGroups = allocateRagdollGroups()
    const keepBone = (id: BoneId) => !death.includeBones || death.includeBones.has(id)
    const isSplitBone = (id: BoneId) => !!death.bisectHalf?.splitBones?.has(id)
    const splitScale = (id: BoneId) => (isSplitBone(id) ? 0.68 : 1.0)

    // Ensure no bone collider starts embedded below the local floor plane (prevents underground ejection pops
    // when dying mid-kneel, downed seated/prone/crawling, missing a leg, or stepping over uneven terrain!)
    let spawnLiftY = 0
    if (death.floorY !== undefined && Number.isFinite(death.floorY)) {
      let minColliderY = Infinity
      const samplePoint = (obj: T.Object3D, lx: number, ly: number, lz: number, pad = 0) => {
        _pos.set(lx, ly, lz).applyMatrix4(obj.matrixWorld)
        const y = _pos.y - pad
        if (y < minColliderY) minColliderY = y
      }
      if (keepBone('pelvis')) {
        samplePoint(rig.pelvis, 0, -0.1, 0)
        samplePoint(rig.pelvis, 0, 0, 0.13 * hs)
        samplePoint(rig.pelvis, 0, 0, -0.13 * hs)
      }
      if (keepBone('chest')) {
        samplePoint(rig.body, 0, 0.25, 0, 0.15 * hs)
        samplePoint(rig.body, 0, 0.42, 0.12 * hs, 0.05)
      }
      if (anatomy.headIntact && keepBone('head')) {
        samplePoint(rig.head, 0, 0.164, 0.024, 0.115)
      }
      for (const [zone, idx] of [
        ['armR', 0],
        ['armL', 1],
      ] as const) {
        if (anatomy.severed[zone] || !keepBone(zone)) continue
        const s = idx === 0 ? -1 : 1
        samplePoint(rig.arms[idx], 0, -0.22, 0, 0.068 * hs)
        const fId: BoneId = zone === 'armR' ? 'forearmR' : 'forearmL'
        if (keepBone(fId)) samplePoint(rig.forearms[idx], -s * 0.06, -0.065, 0.145, 0.062 * hs)
      }
      for (const [zone, idx] of [
        ['legR', 0],
        ['legL', 1],
      ] as const) {
        if (anatomy.severed[zone] || !keepBone(zone)) continue
        samplePoint(rig.legs[idx], 0, -0.225, 0, 0.088 * hs)
        samplePoint(rig.legs[idx], 0, -0.44, 0, 0.075 * hs)
        const sId: BoneId = zone === 'legR' ? 'shinR' : 'shinL'
        if (keepBone(sId)) {
          for (const zOff of [-0.064, 0.076, 0.216]) {
            samplePoint(rig.shins[idx], 0, -0.462, zOff)
          }
        }
      }
      const targetMinY = death.floorY + 0.008
      if (minColliderY < targetMinY) {
        spawnLiftY = Math.min(0.45, targetMinY - minColliderY)
      }
    }

    const v0 =
      Number.isFinite(death.baseVelocity.x) &&
      Number.isFinite(death.baseVelocity.y) &&
      Number.isFinite(death.baseVelocity.z)
        ? death.baseVelocity.clone().clampLength(0, 8.5)
        : new V()
    const addBone = (
      id: BoneId,
      obj: T.Object3D,
      colliderDescs: { desc: R.ColliderDesc; mass: number; friction: number; restitution?: number }[],
      parent?: BoneId,
      linearDamp = 0.08,
      angularDamp = 1.0,
      ccd = false,
      maxAngVel = 14.0,
    ) => {
      const { body, pos, quat } = setBodyState(world, obj, v0, linearDamp, angularDamp, ccd, spawnLiftY)
      const colliders: R.Collider[] = []
      let totalMass = 0
      for (const c of colliderDescs) {
        const m = c.mass * this.massScale
        totalMass += m
        colliders.push(
          world.createCollider(
            configureColliderSurface(c.desc, m, c.friction, ragdollGroups, c.restitution ?? 0.0),
            body,
          ),
        )
      }
      const boneState: BoneState = {
        id,
        body,
        colliders,
        parent,
        prevPos: pos,
        prevQuat: quat,
        preStepVel: v0.clone(),
        curPos: { x: pos.x, y: pos.y, z: pos.z },
        curQuat: { x: quat.x, y: quat.y, z: quat.z, w: quat.w },
        curLinvel: { x: v0.x, y: v0.y, z: v0.z },
        curAngvel: { x: 0, y: 0, z: 0 },
        sleeping: false,
        snapped: false,
        angDirty: false,
        mass: totalMass,
        baseLinearDamp: linearDamp,
        baseAngularDamp: angularDamp,
        maxAngVel,
      }
      this.bones.set(id, boneState)
      this.boneList.push(boneState)
      if (id === 'chest' || (id === 'pelvis' && !this.anchorBone) || !this.anchorBone) {
        this.anchorBone = boneState
      }
      return body
    }

    const addSpherical = (
      key: string,
      pId: BoneId,
      cId: BoneId,
      a1: { x: number; y: number; z: number },
      a2: { x: number; y: number; z: number },
      limit: Omit<SwingTwistLimit, 'parent' | 'child' | 'parentBone' | 'childBone'>,
    ) => {
      const p = this.bones.get(pId)
      const c = this.bones.get(cId)
      if (!p || !c) return
      const j = world.createImpulseJoint(R.JointData.spherical(a1, a2), p.body, c.body, true)
      j.setContactsEnabled(false)
      this.joints.set(key, j)
      this.limits.push({ parent: pId, child: cId, parentBone: p, childBone: c, ...limit })
    }

    const addRevolute = (
      key: string,
      pId: BoneId,
      cId: BoneId,
      a1: { x: number; y: number; z: number },
      a2: { x: number; y: number; z: number },
      axis: { x: number; y: number; z: number },
      minLim: number,
      maxLim: number,
      kind: 'knee' | 'elbow',
      baseDamping: number,
      targetAngle: number,
    ) => {
      const p = this.bones.get(pId)
      const c = this.bones.get(cId)
      if (!p || !c) return
      const j = world.createImpulseJoint(
        R.JointData.revolute(a1, a2, axis),
        p.body,
        c.body,
        true,
      ) as R.RevoluteImpulseJoint
      j.setContactsEnabled(false)
      j.setLimits(minLim, maxLim)
      j.configureMotorModel(R.MotorModel.AccelerationBased)
      j.configureMotorVelocity(0, baseDamping)
      this.joints.set(key, j)
      this.hinges.push({
        joint: j,
        kind,
        baseDamping,
        targetAngle,
        motorMode: 'vel',
        motorArg0: 0,
        motorArg1: baseDamping,
        motorArg2: NaN,
      })
    }

    // 1. Pelvis & Chest (filtered cleanly when bisected into dual halves!)
    if (keepBone('pelvis')) {
      const ps = splitScale('pelvis')
      addBone(
        'pelvis',
        rig.pelvis,
        [
          {
            desc: R.ColliderDesc.roundCuboid(0.172 * hs * ps, 0.072 * ps, 0.106 * hs * ps, 0.022),
            mass: 16.0 * heavyArmorBonus * ps,
            friction: 0.92,
          },
        ],
        undefined,
        0.08,
        0.95,
        true,
        10.5,
      )
    }
    if (keepBone('chest')) {
      const cs = splitScale('chest')
      const chestColliders: { desc: R.ColliderDesc; mass: number; friction: number }[] = [
        {
          desc: R.ColliderDesc.roundCuboid(0.19 * hs * cs, 0.174 * cs, 0.114 * hs * cs, 0.028).setTranslation(
            0,
            0.25,
            0,
          ),
          mass: 26.8 * heavyArmorBonus * cs,
          friction: 0.9,
        },
      ]
      if (!isSplitBone('chest')) {
        // Tactical rear pack / plate carrier depth so supine bodies tilt naturally instead of lying flat like cardboard
        chestColliders.push({
          desc: R.ColliderDesc.roundCuboid(0.132 * hs, 0.145, 0.056, 0.024).setTranslation(
            0,
            0.26,
            -0.178 * hs,
          ),
          mass: 2.2,
          friction: 0.88,
        })
      }
      addBone(
        'chest',
        rig.body,
        chestColliders,
        keepBone('pelvis') ? 'pelvis' : undefined,
        0.08,
        0.95,
        true,
        10.5,
      )
    }
    if (keepBone('pelvis') && keepBone('chest')) {
      addSpherical(
        'spine',
        'pelvis',
        'chest',
        { x: 0, y: 0.125, z: 0 },
        { x: 0, y: 0, z: 0 },
        {
          twistAxisY: 1,
          minX: -0.44,
          maxX: 0.78,
          minZ: -0.42,
          maxZ: 0.42,
          minTwist: -0.56,
          maxTwist: 0.56,
          stiffness: 14,
          damping: 11.5,
          toneTarget: makeTargetQuat(0.24, 0, 0), // Dying torso hunches subtly forward
          toneStrength: 7.5,
        },
      )
    }

    // 2. Head (only if intact — short vertical capsule approximates skull+jaw so heads rest on cheek/temple!)
    if (anatomy.headIntact && keepBone('head')) {
      const helmetMass = death.headgearOn && this.role === 'heavy' ? 1.15 : 1.0
      const headScale = splitScale('head')
      addBone(
        'head',
        rig.head,
        [
          {
            desc: R.ColliderDesc.capsule(0.036 * headScale, 0.104 * headScale).setTranslation(0, 0.164, 0.024),
            mass: 5.0 * helmetMass * headScale,
            friction: 0.62,
            restitution: 0.0,
          },
        ],
        keepBone('chest') ? 'chest' : undefined,
        0.07,
        1.25,
        true,
        13.0,
      )
      addSpherical(
        'neck',
        'chest',
        'head',
        { x: 0, y: 0.5, z: 0 },
        { x: 0, y: 0, z: 0 },
        {
          twistAxisY: 1,
          minX: -0.56,
          maxX: 0.72,
          minZ: -0.5,
          maxZ: 0.5,
          minTwist: -0.92,
          maxTwist: 0.92,
          stiffness: 12,
          damping: 9.8,
          toneTarget: makeTargetQuat(0.28, 0, 0),
          toneStrength: 4.5,
        },
      )
    }

    // 3. Arms + Elbow-hinged Forearms
    const armDefs: readonly [LimbZone, BoneId, BoneId, 0 | 1, -1 | 1][] = [
      ['armR', 'armR', 'forearmR', 0, -1],
      ['armL', 'armL', 'forearmL', 1, 1],
    ]
    for (const [zone, uId, fId, idx, s] of armDefs) {
      if (anatomy.severed[zone] || !keepBone(uId)) continue
      addBone(
        uId,
        rig.arms[idx],
        [
          {
            desc: R.ColliderDesc.capsule(0.085, 0.064 * hs).setTranslation(0, -0.145, 0),
            mass: 2.55,
            friction: 0.56,
          },
        ],
        keepBone('chest') ? 'chest' : undefined,
        0.07,
        1.65,
        false,
        13.0,
      )
      addSpherical(
        zone,
        'chest',
        uId,
        { x: s * rig.armX, y: 0.38, z: 0 },
        { x: 0, y: 0, z: 0 },
        {
          twistAxisY: -1,
          minX: -1.8,
          maxX: 0.68,
          minZ: s < 0 ? -1.32 : -0.32,
          maxZ: s < 0 ? 0.32 : 1.32,
          minTwist: -0.78,
          maxTwist: 0.78,
          stiffness: 10.5,
          damping: 9.2,
          // Subtle protective curl inward toward chest during dying chest-shot muscle tone
          toneTarget: makeTargetQuat(-0.52, -s * 0.22, s * 0.16),
          toneStrength: 4.2,
        },
      )

      if (!keepBone(fId)) continue
      _forearmDir.set(-s * 0.12, -0.125, 0.285).normalize()
      _forearmQuat.setFromUnitVectors(_upAxis, _forearmDir)
      addBone(
        fId,
        rig.forearms[idx],
        [
          {
            desc: R.ColliderDesc.capsule(0.1, 0.054 * hs)
              .setTranslation(-s * 0.06, -0.065, 0.145)
              .setRotation({ x: _forearmQuat.x, y: _forearmQuat.y, z: _forearmQuat.z, w: _forearmQuat.w }),
            mass: 1.85,
            friction: 0.52,
          },
        ],
        uId,
        0.07,
        2.2,
        false,
        13.5,
      )
      // Elbow allows full curl (-1.28) AND limp relaxation flat onto the floor (+1.08), never hyperextending backward!
      addRevolute(
        `elbow_${zone}`,
        uId,
        fId,
        { x: 0, y: -0.285, z: 0 },
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        -1.28,
        1.08,
        'elbow',
        3.8,
        -0.42,
      )
    }

    // 4. Legs + Knee-hinged Shins with compound tactical boot colliders!
    const legDefs: readonly [LimbZone, BoneId, BoneId, 0 | 1, -1 | 1][] = [
      ['legR', 'legR', 'shinR', 0, -1],
      ['legL', 'legL', 'shinL', 1, 1],
    ]
    for (const [zone, uId, sId, idx, s] of legDefs) {
      if (anatomy.severed[zone] || !keepBone(uId)) continue
      addBone(
        uId,
        rig.legs[idx],
        [
          {
            desc: R.ColliderDesc.capsule(0.13, 0.084 * hs).setTranslation(0, -0.225, 0),
            mass: 8.2,
            friction: 0.72,
          },
        ],
        'pelvis',
        0.08,
        1.1,
        false,
        13.0,
      )
      addSpherical(
        zone,
        'pelvis',
        uId,
        { x: s * 0.154, y: -0.043, z: 0 },
        { x: 0, y: 0, z: 0 },
        {
          twistAxisY: -1,
          minX: -1.62,
          maxX: 0.38,
          minZ: s < 0 ? -0.72 : -0.18,
          maxZ: s < 0 ? 0.18 : 0.72,
          minTwist: -0.48,
          maxTwist: 0.48,
          stiffness: 12,
          damping: 9.5,
          toneTarget: makeTargetQuat(-0.22, 0, s * 0.1),
          toneStrength: 3.0,
        },
      )

      if (!keepBone(sId)) continue
      addBone(
        sId,
        rig.shins[idx],
        [
          {
            desc: R.ColliderDesc.capsule(0.135, 0.072 * hs).setTranslation(0, -0.21, 0.015),
            mass: 4.5,
            friction: 0.64,
          },
          // Compound tactical boot collider: eliminates toe clipping and lets boots grip/drag realistically on ground!
          {
            desc: R.ColliderDesc.roundCuboid(0.062, 0.036, 0.122, 0.018).setTranslation(0, -0.408, 0.076),
            mass: 0.75,
            friction: 0.96,
          },
        ],
        uId,
        0.08,
        1.5,
        false,
        13.5,
      )
      // Realistic human knee hinge: bends ONLY backward (-0.02 -> +2.35 rad), never hyperextends forward!
      addRevolute(
        `knee_${zone}`,
        uId,
        sId,
        { x: 0, y: -0.45, z: 0 },
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        -0.02,
        2.35,
        'knee',
        2.9,
        0.55,
      )
    }

    this.configureDyingTone(death)
    this.applyDeathMomentum(death)
    this.capturePrevious()
  }

  private configureDyingTone(death: RagdollDeathImpulse) {
    const style = death.impactStyle ?? 'ballistic'
    const power = T.MathUtils.clamp(death.impulse, 1.0, 18)

    if (style === 'electric') {
      // Bio-electric tetanus: brief rigid convulsive stiffening before sudden limp drop!
      this.muscleTone = 0.85
      this.toneDecay = 0.22
      this.spasmTimer = 0.32
      return
    }
    if (death.zone === 'head') {
      // Instant CNS severance: "strings cut" immediate collapse!
      this.muscleTone = style === 'thermal' ? 0.16 : 0.07
      this.toneDecay = 0.09
      return
    }
    if (style === 'railgun' || style === 'blast') {
      // Overwhelming kinetic force instantly breaks posture
      this.muscleTone = 0.12
      this.toneDecay = 0.16
      return
    }
    if (style === 'thermal') {
      this.muscleTone = 0.54
      this.toneDecay = 0.38
      return
    }
    if (style === 'blade') {
      this.muscleTone = 0.32
      this.toneDecay = 0.24
      return
    }
    if (style === 'blunt') {
      this.muscleTone = 0.24
      this.toneDecay = 0.22
      return
    }
    // Ballistic vitals: light calibers retain brief protective slump cohesion; .50 BMG shocks posture slack faster
    this.muscleTone = power > 5.5 ? 0.22 : 0.46
    this.toneDecay = power > 5.5 ? 0.22 : 0.36
  }

  /**
   * Apply a ballistic impulse split between center-of-mass linear transfer and off-center hit-point
   * leverage so oblique shots realistically whip/twist the struck shoulder or skull without
   * turning the torso into an unrealistic spinning top.
   */
  private applyLeveredImpulse(bone: BoneState, impulse: Vec, hitPoint: Vec, leverFraction: number) {
    if (!Number.isFinite(impulse.x + impulse.y + impulse.z)) return
    const validHit = Number.isFinite(hitPoint.x + hitPoint.y + hitPoint.z)
    const lf = validHit && Number.isFinite(leverFraction) ? T.MathUtils.clamp(leverFraction, 0, 1) : 0
    const comFrac = 1 - lf
    if (comFrac > 0.001) {
      bone.body.applyImpulse({ x: impulse.x * comFrac, y: impulse.y * comFrac, z: impulse.z * comFrac }, true)
    }
    if (lf > 0.001) {
      bone.body.applyImpulseAtPoint(
        { x: impulse.x * lf, y: impulse.y * lf, z: impulse.z * lf },
        hitPoint,
        true,
      )
    }
  }

  private applyDeathMomentum(death: RagdollDeathImpulse) {
    const style = death.impactStyle ?? 'ballistic'
    _dir.copy(death.dir)
    const dirLenSq = _dir.lengthSq()
    if (!(dirLenSq >= 1e-8) || !Number.isFinite(dirLenSq)) _dir.set(0, 0, -1)
    else _dir.normalize()

    const power = Number.isFinite(death.impulse) ? T.MathUtils.clamp(death.impulse, 1.2, 18) : 1.2
    const chest = this.bones.get('chest')
    const pelvis = this.bones.get('pelvis')
    const head = this.bones.get('head')
    const mScale = this.massScale
    const moveSpeed = Number.isFinite(death.moveSpeed) ? death.moveSpeed! : 0

    // Carry mid-stride angular momentum into legs so running soldiers trip & tumble seamlessly!
    if (moveSpeed > 0.7 && death.stridePhase !== undefined && Number.isFinite(death.stridePhase)) {
      const strideRate = Math.min(4.5, moveSpeed * 0.85)
      for (const [legId, off] of [
        ['legR', 0],
        ['legL', Math.PI],
      ] as const) {
        const leg = this.bones.get(legId)
        if (!leg) continue
        const swingVel = Math.cos(death.stridePhase + off) * strideRate
        const lr = leg.body.rotation()
        _cQuat.set(lr.x, lr.y, lr.z, lr.w)
        _armVec.set(swingVel, 0, 0).applyQuaternion(_cQuat)
        leg.body.setAngvel({ x: _armVec.x, y: _armVec.y, z: _armVec.z }, true)
      }
    }

    if (style === 'blast') {
      // True radial blast wave across all bones with realistic grounded overpressure heave & tumble
      const origin = death.blastOrigin ?? death.hitPoint
      const ct = chest?.body.translation()
      const dist = ct ? Math.hypot(ct.x - origin.x, ct.y - origin.y, ct.z - origin.z) : 0
      const blastRadius = Math.max(8, dist + 2.5)
      const blastPower = Math.max(4.0, power * 0.88)
      this.applyBlastImpulse(origin, blastRadius, blastPower)
      return
    }

    if (style === 'railgun') {
      // Hypersonic EM sabot: violent horizontal kinetic wall-slam without flailing limbs
      const coreScale = (15 + power * 15.5) * Math.pow(mScale, 0.65)
      if (head && death.zone === 'head') {
        _imp.copy(_dir).multiplyScalar(14 + power * 1.6)
        _imp.y += 1.4
        this.applyLeveredImpulse(head, _imp, death.hitPoint, 0.45)
      }
      if (chest) {
        _imp.copy(_dir).multiplyScalar(coreScale * 1.42)
        _imp.y += Math.max(6, coreScale * 0.065)
        this.applyLeveredImpulse(chest, _imp, death.hitPoint, 0.22)
      }
      if (pelvis) {
        _imp.copy(_dir).multiplyScalar(coreScale * 0.7)
        _imp.y += Math.max(3, coreScale * 0.035)
        pelvis.body.applyImpulse(_imp, true)
      }
      this.externalImpulseGuard = 2
      return
    }

    if (style === 'blade') {
      // Clean surgical slash: decapitation drops dead-weight straight down; chest cleave follows the slice cleanly!
      const tangent = death.slashTangent?.clone()
      if (tangent && tangent.lengthSq() > 1e-6) tangent.normalize()
      const isHeavyRush = power > 9.5
      if (death.zone === 'head') {
        if (head) {
          _imp.copy(tangent ?? _dir).multiplyScalar(4.5 + power * 0.7)
          head.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
        }
        if (chest) {
          _imp.copy(_dir).multiplyScalar(isHeavyRush ? 18 : 4)
          if (tangent) _imp.addScaledVector(tangent, isHeavyRush ? 14 : 6)
          chest.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
        }
      } else {
        if (chest) {
          _imp.copy(_dir).multiplyScalar(isHeavyRush ? 36 : 11)
          if (tangent) _imp.addScaledVector(tangent, isHeavyRush ? 20 : 10)
          chest.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
        }
        if (pelvis && isHeavyRush) {
          _imp.copy(_dir).multiplyScalar(14)
          pelvis.body.applyImpulse(_imp, true)
        }
      }
      this.applyKneeUnlockBuckle(chest, _dir, 1.05)
      this.externalImpulseGuard = 2
      return
    }

    if (style === 'thermal') {
      // Directed plasma beam: near-zero kinetic knockback — authentic seared slump where they stand!
      if (head && death.zone === 'head') {
        _imp.copy(_dir).multiplyScalar(2.6)
        head.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (chest) {
        _imp.copy(_dir).multiplyScalar(death.zone === 'head' ? 3.0 : 6.8)
        chest.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (pelvis) {
        _imp.copy(_dir).multiplyScalar(1.2)
        pelvis.body.applyImpulse(_imp, true)
      }
      this.applyKneeUnlockBuckle(chest, _dir, 1.15)
      this.externalImpulseGuard = 2
      return
    }

    if (style === 'electric') {
      // Bio-electric kill: brief tetanus lock & light shock jolt -> heavy limp drop!
      const jolt = Math.min(8, power)
      if (head && death.zone === 'head') {
        _imp.copy(_dir).multiplyScalar(4.5 + jolt * 1.1)
        head.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (chest) {
        _imp.copy(_dir).multiplyScalar(8 + jolt * 2.4)
        chest.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (pelvis) {
        _imp.copy(_dir).multiplyScalar(3 + jolt * 0.9)
        pelvis.body.applyImpulse(_imp, true)
      }
      this.applyKneeUnlockBuckle(chest, _dir, 0.72)
      this.externalImpulseGuard = 2
      return
    }

    if (style === 'blunt') {
      // Titan Shock Fist / thrown crate or barrel: broad physical momentum transfer across torso!
      const bluntForce = (18 + power * 8.5) * Math.pow(mScale, 0.4)
      if (chest) {
        _imp.copy(_dir).multiplyScalar(bluntForce)
        _imp.y += Math.max(4, bluntForce * 0.1)
        this.applyLeveredImpulse(chest, _imp, death.hitPoint, 0.24)
      }
      if (pelvis) {
        _imp.copy(_dir).multiplyScalar(bluntForce * 0.5)
        _imp.y += Math.max(2, bluntForce * 0.05)
        pelvis.body.applyImpulse(_imp, true)
      }
      this.applyKneeUnlockBuckle(chest, _dir, 0.75)
      this.externalImpulseGuard = 2
      return
    }

    // --- BALLISTIC FIREARMS (Physically grounded: 5.56mm drops in place -> 12ga CQB heavy knockdown -> .50 BMG violent snap!) ---
    // Real firearms obey conservation of momentum — ZERO Hollywood wire-fu blow-back or vertical launch:
    // - 5.56mm (power ~2.1): crisp localized head/chest impact + immediate dead-weight collapse right where they stand!
    // - 12ga CQB (power ~3.8..5.0): visceral upper-torso shock that drops them hard onto their back without flying across the room!
    // - .50 BMG (power ~7.4): violent anti-materiel chest punch & off-center shoulder twist while boots stay grounded!
    const heavyExcess = Math.max(0, power - 3.2)

    if (death.zone === 'head') {
      // Instant CNS severance: localized cranial snap along trajectory, body crumples straight down!
      if (head) {
        _imp.copy(_dir).multiplyScalar(4.8 + power * 1.9)
        if (_dir.y > 0) _imp.y += _dir.y * (0.5 + heavyExcess * 0.2)
        this.applyLeveredImpulse(head, _imp, death.hitPoint, 0.5)
      }
      if (chest) {
        const chestMag = 1.5 + power * 1.1 + heavyExcess * 4.5
        _imp.copy(_dir).multiplyScalar(chestMag)
        this.applyLeveredImpulse(chest, _imp, death.hitPoint, 0.26)
      }
      if (pelvis) {
        const pelMag = 0.5 + power * 0.4 + heavyExcess * 1.5
        _imp.copy(_dir).multiplyScalar(pelMag)
        pelvis.body.applyImpulse(_imp, true)
      }
      this.applyKneeUnlockBuckle(chest, _dir, heavyExcess < 1.2 ? 1.25 : 0.85)
    } else {
      // Heart / sternum vital hit: localized impact recoil & off-center lever twist without excessive backward flight!
      if (chest) {
        const chestMag = 5.5 + power * 4.2 + heavyExcess * 12.5
        _imp.copy(_dir).multiplyScalar(chestMag)
        this.applyLeveredImpulse(chest, _imp, death.hitPoint, 0.32)
      }
      if (pelvis) {
        // Modest pelvis transfer so heavy hits fold the upper torso back over planted boots rather than sliding them away!
        const pelMag = 1.2 + power * 0.9 + heavyExcess * 2.1
        _imp.copy(_dir).multiplyScalar(pelMag)
        pelvis.body.applyImpulse(_imp, true)
      }
      if (chest && heavyExcess < 1.5) {
        chest.body.applyTorqueImpulse(
          { x: 0, y: (this.rand() - 0.5) * 0.3, z: (this.rand() - 0.5) * 0.22 },
          true,
        )
      }
      this.applyKneeUnlockBuckle(chest, _dir, heavyExcess < 1.2 ? 1.15 : 0.42)
    }

    this.externalImpulseGuard = 2
  }

  /**
   * Immediately unlocks standing knees when CNS/postural support drops out so kills crumple
   * straight down under heavy body weight instead of vaulting backward or balancing stiffly on flat boots!
   */
  private applyKneeUnlockBuckle(chest: BoneState | undefined, shotDir: Vec, strength: number) {
    // Compute soldier's local forward axis from pelvis/chest orientation so knees flex along anatomical front (+Z)
    const ref = this.bones.get('pelvis') ?? chest
    if (!ref) return
    const pr = ref.body.rotation()
    _pQuat.set(pr.x, pr.y, pr.z, pr.w)
    _armVec.set(0, 0, 1).applyQuaternion(_pQuat)
    _armVec.y = 0
    if (_armVec.lengthSq() > 1e-6) _armVec.normalize()
    else _armVec.copy(shotDir).setY(0).negate().normalize()

    const asym = this.rand() < 0.5 ? -1 : 1
    // Pure downward postural sag breaks vertical equilibrium without artificially shoving hips backward!
    const pelvis = this.bones.get('pelvis')
    if (pelvis) {
      _imp
        .set(asym * 1.35 * strength, -13.5 * strength, 0)
        .addScaledVector(_armVec, -1.35 * strength)
        .multiplyScalar(this.massScale)
      pelvis.body.applyImpulse(_imp, true)
    }
    for (const [legId, shinId, sideSign] of [
      ['legR', 'shinR', -1],
      ['legL', 'shinL', 1],
    ] as const) {
      const leg = this.bones.get(legId)
      const shin = this.bones.get(shinId)
      if (!leg) continue
      const legBias = 1 + sideSign * asym * 0.28
      // Gentle forward-downward knee unlock so thighs fold directly under hips
      const lt = leg.body.translation()
      _pos.set(lt.x, lt.y - 0.36, lt.z)
      _imp.copy(_armVec).multiplyScalar(5.8 * strength * legBias * this.massScale)
      _imp.x += sideSign * (0.9 + this.rand() * 0.6) * strength * this.massScale
      _imp.y -= 2.8 * strength * this.massScale
      leg.body.applyImpulseAtPoint(_imp, _pos, true)
      if (shin) {
        _imp.copy(_armVec).multiplyScalar(-1.4 * strength * legBias * this.massScale)
        shin.body.applyImpulse(_imp, true)
      }
    }
  }

  private resolveStruckBone(zone: HitZone, worldPoint: Vec, subPart?: HitSubPart): BoneState | undefined {
    if (subPart) {
      const exactId: BoneId = subPart === 'body' ? 'chest' : subPart
      const exact = this.bones.get(exactId)
      if (exact) return exact
    }
    const pickCloser = (aId: BoneId, bId: BoneId) => {
      const a = this.bones.get(aId)
      const b = this.bones.get(bId)
      if (a && !b) return a
      if (!a && b) return b
      if (!a || !b) return undefined
      const at = a.body.translation()
      const bt = b.body.translation()
      const da = (at.x - worldPoint.x) ** 2 + (at.y - worldPoint.y) ** 2 + (at.z - worldPoint.z) ** 2
      const db = (bt.x - worldPoint.x) ** 2 + (bt.y - worldPoint.y) ** 2 + (bt.z - worldPoint.z) ** 2
      return da <= db ? a : b
    }

    if (zone === 'head') return this.bones.get('head') ?? this.bones.get('chest')
    if (zone === 'vitals') return this.bones.get('chest') ?? this.bones.get('pelvis')
    if (zone === 'torso') return pickCloser('chest', 'pelvis') ?? this.bones.get('chest')
    if (zone === 'armR') return pickCloser('armR', 'forearmR') ?? this.bones.get('chest')
    if (zone === 'armL') return pickCloser('armL', 'forearmL') ?? this.bones.get('chest')
    if (zone === 'legR') return pickCloser('legR', 'shinR') ?? this.bones.get('pelvis')
    return pickCloser('legL', 'shinL') ?? this.bones.get('pelvis')
  }

  private wakeForImpact() {
    this.settled = false
    this.settleAccum = 0
    this.quietAccum = 0
    this.sleepBlend = 0
    this.groundAbsorb = 0
    this.sleepSynced = false
    this.postStepCached = false
    this.externalImpulseGuard = 2
    this.lastLinExtra = 0
    this.lastAngExtra = 0
    for (const h of this.hinges) {
      h.motorMode = 'none'
      h.motorArg0 = NaN
      h.motorArg1 = NaN
      h.motorArg2 = NaN
    }
    for (let i = 0; i < this.boneList.length; i++) {
      const bone = this.boneList[i]
      bone.sleeping = false
      bone.snapped = false
      bone.body.setLinearDamping(bone.baseLinearDamp)
      bone.body.setAngularDamping(bone.baseAngularDamp)
      bone.body.wakeUp()
    }
  }

  /** Wake a sleeping ragdoll when ground or structure directly beneath it is carved or collapses. */
  wakeUp() {
    if (this.destroyed) return
    this.wakeForImpact()
  }

  /**
   * Freeze a ragdoll cleanly asleep (e.g., when its distant open-world terrain chunk streams out)
   * so it remains grounded in place instead of falling into the void.
   */
  forceSleep() {
    if (this.destroyed) return
    for (let i = 0; i < this.boneList.length; i++) {
      const bone = this.boneList[i]
      bone.curLinvel.x = bone.curLinvel.y = bone.curLinvel.z = 0
      bone.curAngvel.x = bone.curAngvel.y = bone.curAngvel.z = 0
      bone.preStepVel.set(0, 0, 0)
      if (!bone.body.isSleeping()) {
        bone.body.setLinvel(bone.curLinvel, false)
        bone.body.setAngvel(bone.curAngvel, false)
        bone.body.sleep()
      }
      bone.sleeping = true
    }
    this.settled = true
    this.sleepBlend = 1
    this.groundAbsorb = 1
    this.muscleTone = 0
    this.spasmTimer = 0
    this.quietAccum = 0
    this.postStepCached = false
  }

  /**
   * Apply a localized, bone-accurate physical impulse to a ragdoll when shot or cleaved post-mortem!
   */
  applyHitImpulse(
    zone: HitZone,
    worldPoint: Vec,
    dir: Vec,
    impulse: number,
    impactStyle: ImpactStyle = 'ballistic',
    hitSubPart?: HitSubPart,
  ) {
    if (this.destroyed) return
    const bone =
      this.resolveStruckBone(zone, worldPoint, hitSubPart) ??
      this.bones.get('chest') ??
      this.bones.get('pelvis')
    if (!bone) return

    this.wakeForImpact()
    _dir.copy(dir)
    const dirLenSq = _dir.lengthSq()
    if (!(dirLenSq >= 1e-8) || !Number.isFinite(dirLenSq)) _dir.set(0, 0, -1)
    else _dir.normalize()

    const mag = Number.isFinite(impulse) ? T.MathUtils.clamp(impulse, 1.2, 18) : 1.2
    const styleMul =
      impactStyle === 'thermal'
        ? 0.32
        : impactStyle === 'railgun'
          ? 1.4
          : impactStyle === 'blade'
            ? 0.58
            : 1.0
    const isCore = bone.id === 'chest' || bone.id === 'pelvis'
    const isExtremity =
      bone.id === 'forearmR' || bone.id === 'forearmL' || bone.id === 'shinR' || bone.id === 'shinL'
    // Mass-scaled limb impulse keeps small extremities (forearms/shins/head) twitching realistically
    // instead of whipping wildly at 20+ m/s and yanking the corpse off the floor!
    const limbMassRatio = Math.min(1.0, bone.mass / (6.0 * this.massScale))
    const baseScale = isCore
      ? mag >= 4.5
        ? 13.0
        : 9.4
      : (isExtremity ? 5.6 : 4.8) * Math.max(0.45, limbMassRatio)
    const hitMag = mag * baseScale * styleMul

    // Apply along shot trajectory without artificial trampoline launch; when striking a bone resting
    // on the ground at a steep downward angle, bleed off floor-pinning normal force so static friction
    // doesn't lock the struck limb/torso completely immovable!
    _imp.copy(_dir).multiplyScalar(hitMag)
    const bt = bone.body.translation()
    if (bt.y < 0.55) {
      const horiz = Math.hypot(_dir.x, _dir.z)
      if (isCore && mag >= 4.5) {
        if (_imp.y < 0) _imp.y = 0
        _imp.y += Math.min(hitMag * 0.16, hitMag * (0.09 + horiz * 0.08))
      } else {
        if (_imp.y < 0) _imp.y *= 0.1
        if (_dir.y > -0.25) _imp.y += Math.min(hitMag * 0.08, hitMag * horiz * 0.08)
      }
    }
    this.applyLeveredImpulse(bone, _imp, worldPoint, isCore ? 0.28 : 0.36)

    // Transfer authentic kinetic shockwave into torso when a round strikes an attached pelvis/limb/head:
    // light 5.56mm extremity hits stay tightly localized, while heavy calibers & pelvis spine hits jolt the torso!
    const chest = this.bones.get('chest')
    if (chest && chest !== bone) {
      const heavyTransfer = mag >= 4.5 ? 1.7 : 0.16
      const transferScale =
        (bone.id === 'pelvis' ? 6.8 : isExtremity ? (mag >= 4.5 ? 2.8 : 1.0) : 3.2) * heavyTransfer
      const transferMag = mag * transferScale * styleMul
      _imp.copy(_dir).multiplyScalar(transferMag)
      if (chest.body.translation().y < 0.55) {
        const horiz = Math.hypot(_dir.x, _dir.z)
        if (mag >= 4.5) {
          if (_imp.y < 0) _imp.y = 0
          _imp.y += transferMag * 0.16 * (0.45 + horiz * 0.55)
        } else if (_dir.y > -0.25) {
          _imp.y += transferMag * 0.08 * horiz
        }
      }
      this.applyLeveredImpulse(chest, _imp, worldPoint, 0.22)
    }
  }

  /**
   * Launch an entire ragdoll from an AOE blast (Frag Grenade, Seismic Slam, Arc Nova) with
   * radial per-bone pressure wave falloff, grounded lift, and physical tumbling torque!
   */
  applyBlastImpulse(origin: Vec, radius: number, power: number) {
    if (this.destroyed) return
    if (
      !Number.isFinite(origin.x + origin.y + origin.z) ||
      !(radius > 0) ||
      !Number.isFinite(radius) ||
      !Number.isFinite(power)
    ) {
      return
    }
    const chest = this.anchorBone
    if (!chest) return
    const cPos = chest.body.translation()
    const cdx = cPos.x - origin.x
    const cdy = cPos.y - origin.y
    const cdz = cPos.z - origin.z
    const centerDist = Math.hypot(cdx, cdy, cdz)
    if (!(centerDist <= radius)) return

    this.wakeForImpact()
    const normMass = Math.pow(this.massScale, 0.72)

    for (let i = 0; i < this.boneList.length; i++) {
      const bone = this.boneList[i]
      const bt = bone.body.translation()
      const dx = bt.x - origin.x
      const dy = bt.y - origin.y
      const dz = bt.z - origin.z
      const dist = Math.hypot(dx, dy, dz)
      if (!Number.isFinite(dist)) continue
      const falloff = Math.max(0.18, 1 - (Math.min(dist, radius) / radius) * 0.7)
      const inv = dist > 1e-4 ? 1 / dist : 0
      // Ground-reflected overpressure lifts bodies cleanly without comical orbit spikes
      const lift = T.MathUtils.clamp(
        0.2 + Math.max(0, dy * inv) * 0.18 + (1 - Math.min(1, bt.y)) * 0.12,
        0.16,
        0.44,
      )
      _imp.set(dx * inv, lift, dz * inv).normalize()
      const areaMul = bone.id === 'chest' || bone.id === 'pelvis' ? 0.62 : 0.5
      _imp.multiplyScalar(power * falloff * (bone.mass / this.massScale) * normMass * areaMul)
      if (Number.isFinite(_imp.x + _imp.y + _imp.z)) {
        bone.body.applyImpulse(_imp, true)
      }
    }

    // Physical tumbling torque derived from blast elevation vs torso height
    const horizDist = Math.hypot(cdx, cdz)
    if (horizDist > 0.05) {
      const invH = 1 / horizDist
      const ax = -cdz * invH
      const az = cdx * invH
      const heightBias = T.MathUtils.clamp((cPos.y - origin.y) * 1.2, -0.5, 1.0)
      const tumble = power * (1 - (centerDist / radius) * 0.6) * (0.22 + heightBias * 0.28)
      chest.body.applyTorqueImpulse(
        { x: ax * tumble, y: (this.rand() - 0.5) * tumble * 0.28, z: az * tumble },
        true,
      )
    }
  }

  /**
   * Pull and orbit every bone of a ragdoll into an active Singularity gravitational well!
   */
  applyGravityPull(origin: Vec, radius: number, strength: number, dt: number) {
    if (this.destroyed || dt <= 0) return
    const ox = origin.x
    const oy = origin.y
    const oz = origin.z
    if (
      !Number.isFinite(ox + oy + oz) ||
      !(radius > 0) ||
      !Number.isFinite(radius) ||
      !Number.isFinite(strength)
    ) {
      return
    }
    const chest = this.anchorBone
    if (!chest) return
    const cPos = chest.body.translation()
    const cdx = cPos.x - ox
    const cdy = cPos.y - oy
    const cdz = cPos.z - oz
    const radiusSq = radius * radius
    if (!(cdx * cdx + cdy * cdy + cdz * cdz <= radiusSq)) return

    // Only run full WASM damping/hinge reset when waking from sleep; otherwise just keep sleep timers fresh!
    if (this.settled || this.sleepSynced || this.sleepBlend > 0.01) {
      this.wakeForImpact()
    } else {
      this.settleAccum = 0
      this.quietAccum = 0
      this.externalImpulseGuard = 2
    }
    const dtStep = Math.min(0.05, dt)
    const invRadius = 1 / radius

    for (let i = 0; i < this.boneList.length; i++) {
      const bone = this.boneList[i]
      const bt = bone.body.translation()
      const dx = ox - bt.x
      const dy = oy - bt.y
      const dz = oz - bt.z
      const distSq = dx * dx + dy * dy + dz * dz
      if (!Number.isFinite(distSq)) continue
      const dist = Math.sqrt(distSq)
      const inv = dist > 0.08 ? 1 / dist : 0
      const radialFactor = Math.max(0.22, 1 - Math.min(1, dist * invRadius) * 0.65)
      // Gentle tangential swirl around Y + inward pull toward the dark event horizon!
      const hDistSq = dx * dx + dz * dz
      const invH = hDistSq > 0.0144 ? 1 / Math.sqrt(hDistSq) : 0
      const swirl = dist < 2.4 ? 0.52 : 0.26
      const pullMag = strength * radialFactor * bone.mass * dtStep
      const dampenPull = dist < 0.7 ? dist / 0.7 : 1
      _imp.set(
        (dx * inv * dampenPull - dz * invH * swirl) * pullMag,
        (dy * inv * dampenPull + (bt.y < oy ? 0.35 : 0.06)) * pullMag,
        (dz * inv * dampenPull + dx * invH * swirl) * pullMag,
      )
      if (Number.isFinite(_imp.x + _imp.y + _imp.z)) {
        bone.body.applyImpulse(_imp, true)
      }
      // Dampen excessive velocity near the event horizon so ragdolls orbit cleanly inside the vortex
      if (distSq < 1.8225) {
        const lv = bone.body.linvel()
        const spdSq = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z
        if (spdSq > 90.25) {
          const s = 9.5 / Math.sqrt(spdSq)
          _linvelScratch.x = lv.x * s
          _linvelScratch.y = lv.y * s
          _linvelScratch.z = lv.z * s
          bone.body.setLinvel(_linvelScratch, true)
        }
      }
    }
  }

  /** Apply a clean linear + slight angular impulse to every bone of a bisected half right as it separates! */
  applyUniformVelocityImpulse(velDelta: Vec, angDelta?: Vec) {
    if (this.destroyed) return
    this.wakeForImpact()
    for (let i = 0; i < this.boneList.length; i++) {
      const b = this.boneList[i]
      if (!b.body.isValid()) continue
      const cur = b.body.linvel()
      b.body.setLinvel({ x: cur.x + velDelta.x, y: cur.y + velDelta.y, z: cur.z + velDelta.z }, true)
      if (angDelta) {
        const av = b.body.angvel()
        b.body.setAngvel({ x: av.x + angDelta.x, y: av.y + angDelta.y, z: av.z + angDelta.z }, true)
      }
    }
    this.externalImpulseGuard = 2
  }

  /**
   * Dynamically sever a limb (or pop the head) directly off a live physics ragdoll!
   */
  detachPart(zone: LimbZone | 'head') {
    if (this.destroyed) return
    this.wakeForImpact()
    const removeBone = (id: BoneId) => {
      const b = this.bones.get(id)
      if (!b) return
      if (b.body.isValid()) this.world.removeRigidBody(b.body)
      this.bones.delete(id)
      const idx = this.boneList.indexOf(b)
      if (idx >= 0) this.boneList.splice(idx, 1)
      if (b === this.anchorBone) {
        this.anchorBone = this.bones.get('chest') ?? this.bones.get('pelvis')
      }
    }
    const removeJoint = (key: string) => {
      const j = this.joints.get(key)
      if (!j) return
      if (j.isValid()) this.world.removeImpulseJoint(j, true)
      this.joints.delete(key)
      this.hinges = this.hinges.filter((h) => h.joint !== j)
    }

    if (zone === 'head') {
      removeJoint('neck')
      removeBone('head')
      this.limits = this.limits.filter((l) => l.child !== 'head')
      return
    }
    if (zone === 'armR' || zone === 'armL') {
      const fore: BoneId = zone === 'armR' ? 'forearmR' : 'forearmL'
      removeJoint(`elbow_${zone}`)
      removeJoint(zone)
      removeBone(fore)
      removeBone(zone)
      this.limits = this.limits.filter((l) => l.child !== zone && l.parent !== zone)
      return
    }
    const shin: BoneId = zone === 'legR' ? 'shinR' : 'shinL'
    removeJoint(`knee_${zone}`)
    removeJoint(zone)
    removeBone(shin)
    removeBone(zone)
    this.limits = this.limits.filter((l) => l.child !== zone && l.parent !== zone)
  }

  /**
   * True once this ragdoll has fully settled, finished all damping/tone/arm-promotion ramps,
   * and every remaining Rapier bone body is sleeping (zero WASM vector allocations).
   */
  public isAsleep(): boolean {
    if (
      this.destroyed ||
      !this.settled ||
      this.sleepBlend < 1 ||
      this.groundAbsorb < 1 ||
      this.muscleTone > 0 ||
      this.spasmTimer > 0
    ) {
      return false
    }
    for (let i = 0; i < this.boneList.length; i++) {
      if (!this.boneList[i].body.isSleeping()) return false
    }
    return true
  }

  /**
   * Fast O(1) island sleep check using the cached anchor bone (`chest ?? pelvis`),
   * exploiting Rapier's atomic island sleep for connected impulse-joint hierarchies.
   */
  public isIslandAsleep(): boolean {
    if (
      this.destroyed ||
      !this.settled ||
      this.sleepBlend < 1 ||
      this.groundAbsorb < 1 ||
      this.muscleTone > 0 ||
      this.spasmTimer > 0
    ) {
      return false
    }
    return this.anchorBone ? this.anchorBone.body.isSleeping() : true
  }

  /**
   * Save pre-step bone transforms & velocities for smooth high-Hz interpolation and exact post-step
   * 3D collision impact detection. Call right before `world.step()`.
   */
  capturePrevious(useCache = false) {
    if (this.destroyed) return
    if (this.sleepSynced) {
      if (useCache || this.isAsleep()) return
      this.sleepSynced = false
    }
    const bones = this.boneList
    if (useCache && this.postStepCached) {
      for (let i = 0; i < bones.length; i++) {
        const bone = bones[i]
        if (!bone.snapped) this.snapBone(bone)
        const t = bone.curPos
        const r = bone.curQuat
        const v = bone.curLinvel
        bone.prevPos.set(t.x, t.y, t.z)
        bone.prevQuat.set(r.x, r.y, r.z, r.w)
        bone.preStepVel.set(v.x, v.y, v.z)
      }
      return
    }
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i]
      const t = bone.body.translation()
      const r = bone.body.rotation()
      const v = bone.body.linvel()
      bone.prevPos.set(t.x, t.y, t.z)
      bone.prevQuat.set(r.x, r.y, r.z, r.w)
      bone.preStepVel.set(v.x, v.y, v.z)
    }
  }

  private snapshotPostStep() {
    const bones = this.boneList
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i]
      const sleeping = bone.body.isSleeping()
      if (sleeping && bone.sleeping && bone.snapped) continue
      bone.sleeping = sleeping
      this.snapBone(bone)
    }
    this.postStepCached = true
  }

  /**
   * Clamp post-step solver velocity spikes right after `world.step()` so thin limb capsules and
   * high-iteration joint limits never windmill, bounce off the floor, or explode on contact!
   */
  private stabilizePostStep(useSnapshot = false) {
    const groundScale = 1 - this.groundAbsorb * 0.35
    const maxLinSq = MAX_RAGDOLL_LIN_VEL * MAX_RAGDOLL_LIN_VEL
    const bones = this.boneList
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i]
      const sleeping = useSnapshot ? bone.sleeping : bone.body.isSleeping()
      if (sleeping) continue
      const av = useSnapshot ? bone.curAngvel : bone.body.angvel()
      const maxA = bone.maxAngVel * groundScale
      const aSq = av.x * av.x + av.y * av.y + av.z * av.z
      if (!Number.isFinite(aSq)) {
        if (useSnapshot) av.x = av.y = av.z = 0
        bone.body.setAngvel({ x: 0, y: 0, z: 0 }, false)
      } else if (aSq > maxA * maxA) {
        const s = maxA / Math.sqrt(aSq)
        const nx = Math.fround(av.x * s)
        const ny = Math.fround(av.y * s)
        const nz = Math.fround(av.z * s)
        if (useSnapshot) {
          av.x = nx
          av.y = ny
          av.z = nz
        }
        bone.body.setAngvel({ x: nx, y: ny, z: nz }, false)
      }
      const lv = useSnapshot ? bone.curLinvel : bone.body.linvel()
      const lSq = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z
      if (!Number.isFinite(lSq)) {
        if (useSnapshot) lv.x = lv.y = lv.z = 0
        bone.body.setLinvel({ x: 0, y: 0, z: 0 }, false)
      } else if (lSq > maxLinSq) {
        const s = MAX_RAGDOLL_LIN_VEL / Math.sqrt(lSq)
        const nx = Math.fround(lv.x * s)
        const ny = Math.fround(lv.y * s)
        const nz = Math.fround(lv.z * s)
        if (useSnapshot) {
          lv.x = nx
          lv.y = ny
          lv.z = nz
        }
        bone.body.setLinvel({ x: nx, y: ny, z: nz }, false)
      }
    }
  }

  /**
   * Detect real 3D physical collisions (floor drops, wall/container slams, barrier drapes, prop hits,
   * secondary head/limb knocks) right AFTER `world.step()` using pure velocity-change deltas!
   * Appends structured impact events to `out` and returns the strongest core impact speed (> 0).
   */
  detectImpacts(worldDt: number, gravityY: number, out?: RagdollImpactEvent[]): number {
    if (this.destroyed) return 0
    if (!Number.isFinite(worldDt) || worldDt <= 1e-5 || !Number.isFinite(gravityY)) {
      this.postStepCached = false
      return 0
    }
    this.snapshotPostStep()
    if (this.externalImpulseGuard > 0) {
      this.externalImpulseGuard--
      this.stabilizePostStep(true)
      return 0
    }

    const effGy = gravityY * RAGDOLL_GRAVITY_SCALE
    let maxCoreSpeed = 0

    // Check torso/pelvis (heavy), head, and extremities (limbs) for authentic multi-beat impact sound & dust!
    for (const [id, kind, threshold] of IMPACT_CHECK_ORDER) {
      if (kind === 'heavy' && this.coreThudCd > 0) continue
      if (kind === 'head' && this.headThudCd > 0) continue
      if (kind === 'limb' && this.limbThudCd > 0) continue

      const bone = this.bones.get(id)
      if (!bone || bone.sleeping) continue

      const t = bone.curPos
      if (!Number.isFinite(t.x + t.y + t.z)) continue

      const v = bone.curLinvel
      // Subtract expected freefall velocity delta so pure gravity acceleration never triggers false impacts
      _dv.set(v.x - bone.preStepVel.x, v.y - (bone.preStepVel.y + effGy * worldDt), v.z - bone.preStepVel.z)
      const dvMag = _dv.length()
      if (!Number.isFinite(dvMag) || !(dvMag >= threshold)) continue

      // Must actually be a decelerating collision (velocity change opposes pre-step motion along contact normal)
      _normal.copy(_dv).divideScalar(dvMag)
      if (!Number.isFinite(_normal.x + _normal.y + _normal.z)) continue
      const approach = -(
        bone.preStepVel.x * _normal.x +
        bone.preStepVel.y * _normal.y +
        bone.preStepVel.z * _normal.z
      )
      if (!Number.isFinite(approach) || !(approach >= threshold * 0.55)) continue

      const impactSpeed = Math.min(14, Math.max(approach, dvMag * 0.85))
      const horizontal = Math.abs(_normal.y) < 0.55

      if (kind === 'heavy') {
        this.coreThudCd = 0.24
        this.groundAbsorb = Math.max(this.groundAbsorb, horizontal ? 0.35 : 0.72)
        if (impactSpeed > maxCoreSpeed) maxCoreSpeed = impactSpeed
      } else if (kind === 'head') {
        this.headThudCd = 0.22
      } else {
        this.limbThudCd = 0.18
      }

      if (out) {
        out.push({
          boneId: id,
          pos: new V(t.x, t.y, t.z),
          normal: _normal.clone(),
          speed: impactSpeed,
          kind,
          horizontal,
        })
      }
    }

    this.stabilizePostStep(true)
    return maxCoreSpeed
  }

  /**
   * Step gimbal-lock-free swing-twist joint constraints, dying neuromuscular tone decay,
   * arm self-collision promotion, anti-twitch sleep damping, and OOB safety in `worldDt`.
   * Returns heavy impact speed (> 0) for callers not using `detectImpacts()`.
   */
  update(
    worldDt: number,
    useCache = false,
    minFloorY = -3.5,
    recoverGroundY?: (x: number, z: number) => number,
  ): number {
    if (this.destroyed || worldDt <= 0) return 0
    this.age += worldDt
    this.coreThudCd = Math.max(0, this.coreThudCd - worldDt)
    this.headThudCd = Math.max(0, this.headThudCd - worldDt)
    this.limbThudCd = Math.max(0, this.limbThudCd - worldDt)

    if ((useCache && this.sleepSynced) || this.isAsleep()) return 0
    this.sleepSynced = false

    // Decay active dying muscle tone smoothly in worldDt (dramatic slow-motion collapse in Bullet Time!)
    const electricSpasm = this.spasmTimer > 0
    if (electricSpasm) {
      this.spasmTimer = Math.max(0, this.spasmTimer - worldDt)
      this.spasmPhase += worldDt * 175
      if (this.spasmTimer === 0) {
        // Sudden release when electric charge dissipates -> instant limp drop!
        this.muscleTone = 0.04
      }
    } else if (this.muscleTone > 0.004) {
      this.muscleTone *= Math.exp(-worldDt / this.toneDecay)
      if (this.muscleTone < 0.004) this.muscleTone = 0
    }

    // Update revolute knee/elbow motors: brief dying posture resistance -> viscous tendon friction -> quiet settle
    // Dirty-gated: calling configureMotor* every tick in Rapier 0.19.3 keeps the island permanently awake!
    for (const h of this.hinges) {
      if (!h.joint.isValid()) continue
      const settleDamp = h.baseDamping + this.sleepBlend * 5.0
      if (electricSpasm) {
        const tgt = h.kind === 'elbow' ? -0.78 : 0.35
        if (
          h.motorMode !== 'pos' ||
          !(Math.abs(tgt - h.motorArg0) <= 1e-4) ||
          !(Math.abs(28 - h.motorArg1) <= 1e-4) ||
          !(Math.abs(6.5 - h.motorArg2) <= 1e-4)
        ) {
          h.joint.configureMotorPosition(tgt, 28, 6.5)
          h.motorMode = 'pos'
          h.motorArg0 = tgt
          h.motorArg1 = 28
          h.motorArg2 = 6.5
        }
      } else if (this.muscleTone > 0.06 && h.kind === 'elbow') {
        // Subtle dying arm curl before relaxing flat onto the sand!
        const stiff = this.muscleTone * 14
        const damp = settleDamp + this.muscleTone * 2.5
        if (
          h.motorMode !== 'pos' ||
          !(Math.abs(h.targetAngle - h.motorArg0) <= 1e-4) ||
          !(Math.abs(stiff - h.motorArg1) <= 1e-4) ||
          !(Math.abs(damp - h.motorArg2) <= 1e-4)
        ) {
          h.joint.configureMotorPosition(h.targetAngle, stiff, damp)
          h.motorMode = 'pos'
          h.motorArg0 = h.targetAngle
          h.motorArg1 = stiff
          h.motorArg2 = damp
        }
      } else {
        const damp = settleDamp + this.muscleTone * 2.0
        if (
          h.motorMode !== 'vel' ||
          !(Math.abs(h.motorArg0) <= 1e-4) ||
          !(Math.abs(damp - h.motorArg1) <= 1e-4)
        ) {
          h.joint.configureMotorVelocity(0, damp)
          h.motorMode = 'vel'
          h.motorArg0 = 0
          h.motorArg1 = damp
          h.motorArg2 = NaN
        }
      }
    }

    // Snapshot awake bones once after hinges to avoid redundant Rapier WASM round-trips across passes!
    const chest = this.bones.get('chest')
    const pelvis = this.bones.get('pelvis')
    let cLinSq = 0
    let cAngSq = 0
    let cVy = 0
    let pLinSq = 0
    let maxLinSq = 0
    let maxAngSq = 0
    const checkSleepVel = this.settled && this.age > 0.55

    const bones = this.boneList
    const reuseSnapshot = useCache && this.postStepCached
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i]
      bone.angDirty = false
      if (reuseSnapshot) {
        if (bone.sleeping) continue
        if (!bone.snapped) this.snapBone(bone)
      } else {
        const sleeping = bone.body.isSleeping()
        bone.sleeping = sleeping
        if (sleeping) {
          bone.snapped = false
          continue
        }
        this.snapBone(bone)
      }
      if (checkSleepVel && chest) {
        const lv = bone.curLinvel
        const av = bone.curAngvel
        const lsq = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z
        const asq = av.x * av.x + av.y * av.y + av.z * av.z
        if (!Number.isFinite(lsq + asq)) {
          maxLinSq = Infinity
          maxAngSq = Infinity
        } else {
          if (lsq > maxLinSq) maxLinSq = lsq
          if (asq > maxAngSq) maxAngSq = asq
        }
      }
    }

    if (chest) {
      if (!chest.sleeping) {
        const cv = chest.curLinvel
        const cw = chest.curAngvel
        cLinSq = cv.x * cv.x + cv.y * cv.y + cv.z * cv.z
        cAngSq = cw.x * cw.x + cw.y * cw.y + cw.z * cw.z
        cVy = cv.y
      }
      if (pelvis && !pelvis.sleeping) {
        const pv = pelvis.curLinvel
        pLinSq = pv.x * pv.x + pv.y * pv.y + pv.z * pv.z
      }
    }

    // Gimbal-lock-free Swing-Twist Elliptical Cone & Twist Limits + Ligament Cushion + Dying Muscle Tone!
    const tone = this.muscleTone
    const settleExtraDamp = this.sleepBlend * 6.0
    const limits = this.limits
    for (let i = 0; i < limits.length; i++) {
      const lim = limits[i]
      const p = lim.parentBone
      const c = lim.childBone
      if (p.sleeping && c.sleeping) continue
      if (!p.snapped) this.snapBone(p)
      if (!c.snapped) this.snapBone(c)

      const pr = p.curQuat
      const cr = c.curQuat
      _pQuat.set(pr.x, pr.y, pr.z, pr.w)
      _cQuat.set(cr.x, cr.y, cr.z, cr.w)
      _pInvQuat.copy(_pQuat).invert()
      _relQuat.copy(_pInvQuat).multiply(_cQuat)
      if (_relQuat.w < 0) _relQuat.set(-_relQuat.x, -_relQuat.y, -_relQuat.z, -_relQuat.w)

      // 1. Decompose _relQuat = _swingQuat * _twistQuat around longitudinal axis (0, twistAxisY, 0)
      const ay = lim.twistAxisY
      const dotAxis = _relQuat.y * ay
      const tLen = Math.hypot(dotAxis, _relQuat.w)
      if (tLen > 1e-6) {
        _twistQuat.set(0, (ay * dotAxis) / tLen, 0, _relQuat.w / tLen)
      } else {
        _twistQuat.set(0, 0, 0, 1)
      }
      // _swingQuat = _relQuat * conj(_twistQuat) -> axis guaranteed strictly in XZ plane!
      _swingQuat.set(-_twistQuat.x, -_twistQuat.y, -_twistQuat.z, _twistQuat.w)
      _swingQuat.premultiply(_relQuat)
      if (_swingQuat.w < 0) _swingQuat.set(-_swingQuat.x, -_swingQuat.y, -_swingQuat.z, -_swingQuat.w)

      // 2. Measure twist angle & 2D asymmetric elliptical swing cone coordinates (su around X, sv around Z)
      const twistAng = 2 * Math.atan2(_twistQuat.y * ay, _twistQuat.w)
      const clampedTwist = T.MathUtils.clamp(twistAng, lim.minTwist, lim.maxTwist)
      const twistRatio =
        twistAng >= 0 ? twistAng / Math.max(0.05, lim.maxTwist) : twistAng / Math.min(-0.05, lim.minTwist)

      const sinHalf = Math.hypot(_swingQuat.x, _swingQuat.y, _swingQuat.z)
      let su = 0
      let sv = 0
      if (sinHalf > 1e-6) {
        const swingAng = 2 * Math.atan2(sinHalf, _swingQuat.w)
        const s = swingAng / sinHalf
        su = _swingQuat.x * s
        sv = _swingQuat.z * s
      }
      const ru = su >= 0 ? Math.max(0.05, lim.maxX) : Math.max(0.05, -lim.minX)
      const rv = sv >= 0 ? Math.max(0.05, lim.maxZ) : Math.max(0.05, -lim.minZ)
      const coneR = Math.hypot(su / ru, sv / rv)

      let cu = su
      let cv = sv
      if (coneR > 1) {
        cu = su / coneR
        cv = sv / coneR
      }

      const pw = p.curAngvel
      const cw = c.curAngvel
      _angVelP.set(pw.x, pw.y, pw.z)
      _angVelC.set(cw.x, cw.y, cw.z)
      _relAngVel.copy(_angVelC).sub(_angVelP)

      // 3. Viscoelastic ligament friction (dt-invariant exponential decay!) + progressive end-of-range cushion
      const edgeTension = Math.max(0, Math.max(coneR, twistRatio) - 0.78) * 3.2
      const effDamp = lim.damping + settleExtraDamp + edgeTension * 4.5 + tone * 3.5
      const dampFactor = 1 - Math.exp(-effDamp * worldDt)
      let corrX = -_relAngVel.x * dampFactor
      let corrY = -_relAngVel.y * dampFactor
      let corrZ = -_relAngVel.z * dampFactor

      // 4. Exact shortest-arc swing-twist limit restoration (dt-invariant Baumgarte + inelastic stop!)
      if (coneR > 1.001 || Math.abs(twistAng - clampedTwist) > 1e-3) {
        const cSwingAng = Math.hypot(cu, cv)
        if (cSwingAng > 1e-6) {
          const cs = Math.sin(cSwingAng * 0.5) / cSwingAng
          _clampSwing.set(cu * cs, 0, cv * cs, Math.cos(cSwingAng * 0.5))
        } else {
          _clampSwing.set(0, 0, 0, 1)
        }
        const ht = clampedTwist * 0.5
        _clampTwist.set(0, ay * Math.sin(ht), 0, Math.cos(ht))
        _clampQuat.copy(_clampSwing).multiply(_clampTwist)

        // _errQuat = _relQuat * conj(_clampQuat) -> shortest-arc penetration vector in parent frame!
        _errQuat.set(-_clampQuat.x, -_clampQuat.y, -_clampQuat.z, _clampQuat.w)
        _errQuat.premultiply(_relQuat)
        if (_errQuat.w < 0) _errQuat.set(-_errQuat.x, -_errQuat.y, -_errQuat.z, -_errQuat.w)
        const eSin = Math.hypot(_errQuat.x, _errQuat.y, _errQuat.z)
        if (eSin > 1e-5) {
          const eAng = 2 * Math.atan2(eSin, _errQuat.w)
          const invSin = 1 / eSin
          // World-space unit normal pointing OUT of the allowed cone/twist bound
          _errWorld.set(_errQuat.x * invSin, _errQuat.y * invSin, _errQuat.z * invSin).applyQuaternion(_pQuat)
          // Kill ONLY post-damping outward relative angular velocity (inelastic stop without reversing spin!)
          const outVel = _relAngVel.dot(_errWorld)
          const cancelOut = outVel > 0 ? outVel * (1 - dampFactor) * 0.92 * (1 - this.sleepBlend) : 0
          // Small 0.035 rad (~2 deg) Baumgarte slop eliminates floor-contact vs joint-limit fighting;
          // fade active spring out as sleepBlend -> 1 so resting limbs never fight floor contacts & block Rapier sleep.
          const penSlop = Math.max(0, eAng - 0.035)
          const restoreVel = Math.min(7.5, penSlop * lim.stiffness * 0.42) * (1 - this.sleepBlend)
          const totalLimCorr = cancelOut + restoreVel
          corrX -= _errWorld.x * totalLimCorr
          corrY -= _errWorld.y * totalLimCorr
          corrZ -= _errWorld.z * totalLimCorr
        }
      }

      // 5. Active dying neuromuscular tone (brief protective cohesion / bio-electric tetanus spasm!)
      if (tone > 0.01) {
        _poseErrQuat.copy(_relQuat).invert().premultiply(lim.toneTarget)
        if (_poseErrQuat.w < 0) {
          _poseErrQuat.set(-_poseErrQuat.x, -_poseErrQuat.y, -_poseErrQuat.z, -_poseErrQuat.w)
        }
        const pSin = Math.hypot(_poseErrQuat.x, _poseErrQuat.y, _poseErrQuat.z)
        if (pSin > 1e-4) {
          const pAng = Math.min(1.1, 2 * Math.atan2(pSin, _poseErrQuat.w))
          const scale = (pAng / pSin) * tone * lim.toneStrength * Math.min(0.35, worldDt * 7.5)
          _poseErrWorld
            .set(_poseErrQuat.x * scale, _poseErrQuat.y * scale, _poseErrQuat.z * scale)
            .applyQuaternion(_pQuat)
          corrX += _poseErrWorld.x
          corrY += _poseErrWorld.y
          corrZ += _poseErrWorld.z
        }
        if (electricSpasm) {
          const tremor = Math.sin(this.spasmPhase + lim.stiffness) * 1.45 * Math.min(1, worldDt * 60)
          corrX += tremor * 0.55
          corrZ += tremor * 0.35
        }
      }

      // Clamp total per-step angular velocity correction and distribute inversely by mass
      const maxCorr = 8.5
      const lenSq = corrX * corrX + corrY * corrY + corrZ * corrZ
      if (!Number.isFinite(lenSq)) {
        corrX = corrY = corrZ = 0
      } else if (lenSq > maxCorr * maxCorr) {
        const s = maxCorr / Math.sqrt(lenSq)
        corrX *= s
        corrY *= s
        corrZ *= s
      }
      if (Number.isFinite(lenSq) && lenSq > 1e-8) {
        const totalMass = p.mass + c.mass
        const shareC = p.mass / totalMass
        const shareP = c.mass / totalMass
        cw.x = Math.fround(cw.x + corrX * shareC)
        cw.y = Math.fround(cw.y + corrY * shareC)
        cw.z = Math.fround(cw.z + corrZ * shareC)
        pw.x = Math.fround(pw.x - corrX * shareP)
        pw.y = Math.fround(pw.y - corrY * shareP)
        pw.z = Math.fround(pw.z - corrZ * shareP)
        c.angDirty = true
        p.angDirty = true
      }
    }
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i]
      if (bone.sleeping) continue
      const av = bone.curAngvel
      const aSq = av.x * av.x + av.y * av.y + av.z * av.z
      const maxA = bone.maxAngVel
      if (!Number.isFinite(aSq)) {
        av.x = av.y = av.z = 0
        bone.angDirty = true
      } else if (aSq > maxA * maxA) {
        const s = maxA / Math.sqrt(aSq)
        av.x = Math.fround(av.x * s)
        av.y = Math.fround(av.y * s)
        av.z = Math.fround(av.z * s)
        bone.angDirty = true
      }
      if (bone.angDirty) {
        bone.body.setAngvel(av, false)
      }
      const lv = bone.curLinvel
      const lSq = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z
      if (!Number.isFinite(lSq)) {
        lv.x = lv.y = lv.z = 0
        bone.body.setLinvel(lv, false)
      } else if (lSq > MAX_RAGDOLL_LIN_VEL * MAX_RAGDOLL_LIN_VEL) {
        const s = MAX_RAGDOLL_LIN_VEL / Math.sqrt(lSq)
        lv.x = Math.fround(lv.x * s)
        lv.y = Math.fround(lv.y * s)
        lv.z = Math.fround(lv.z * s)
        bone.body.setLinvel(lv, false)
      }
    }

    // Height-agnostic settling detection + soft-tissue post-impact roll absorption
    // (In flight: ultra-crisp low air drag; once grounded: heavy tissue & gear absorb rocking fast instead of teetering!)
    if (chest) {
      // Ramp soft-tissue surface absorption smoothly once the torso contacts a resting surface
      if (this.age > 0.35 && Math.abs(cVy) < 0.55 && cLinSq < 2.2) {
        this.groundAbsorb = Math.min(1, this.groundAbsorb + worldDt * 2.8)
      } else if (cLinSq > 4.0) {
        this.groundAbsorb = Math.max(0, this.groundAbsorb - worldDt * 3.0)
      }

      const coreQuiet =
        this.age > 0.32 && cLinSq < 0.52 && pLinSq < 0.58 && Math.abs(cVy) < 0.36 && cAngSq < 3.4
      if (coreQuiet) {
        this.settleAccum += worldDt
        if (!this.settled && this.settleAccum >= 0.12) {
          this.settled = true
        }
      } else {
        this.settleAccum = Math.max(0, this.settleAccum - worldDt * 2.5)
        // If knocked hard by a rolling barrel/crate/falling comrade, immediately wake damping!
        if (cLinSq > 2.2) {
          this.settled = false
          this.quietAccum = 0
          this.sleepBlend = 0
          this.groundAbsorb = 0
          if (this.lastLinExtra !== 0 || this.lastAngExtra !== 0) {
            this.lastLinExtra = 0
            this.lastAngExtra = 0
            for (let i = 0; i < bones.length; i++) {
              const b = bones[i]
              b.body.setLinearDamping(b.baseLinearDamp)
              b.body.setAngularDamping(b.baseAngularDamp)
            }
          }
        }
      }

      // Smooth anti-twitch sleep-assist damping once settled so corpses rest dead-still without floor micro-jitter
      if (checkSleepVel && this.settled && this.sleepBlend < 1 && maxLinSq < 0.45 && maxAngSq < 2.4) {
        this.sleepBlend = Math.min(1, this.sleepBlend + worldDt * 2.8)
      }

      // Dead-still convergence hysteresis: prevents 1-tick PGS forearm micro-blips from resetting Rapier's 120-tick sleep timer forever
      const checkQuietSleep =
        checkSleepVel &&
        this.settled &&
        this.sleepBlend >= 1 &&
        this.groundAbsorb >= 1 &&
        this.muscleTone === 0 &&
        this.spasmTimer === 0
      if (checkQuietSleep && maxLinSq < 0.01 && maxAngSq < 0.5625 && cLinSq < 0.0025 && cAngSq < 0.09) {
        this.quietAccum += worldDt
      } else {
        this.quietAccum = Math.max(0, this.quietAccum - worldDt * 2)
      }

      if (this.groundAbsorb > 0.01 || this.sleepBlend > 0.01) {
        const linExtra = this.groundAbsorb * 0.95 + this.sleepBlend * 2.8
        const angExtra = this.groundAbsorb * 2.2 + this.sleepBlend * 4.5
        if (
          !(Math.abs(linExtra - this.lastLinExtra) <= 1e-4) ||
          !(Math.abs(angExtra - this.lastAngExtra) <= 1e-4)
        ) {
          this.lastLinExtra = linExtra
          this.lastAngExtra = angExtra
          for (let i = 0; i < bones.length; i++) {
            const bone = bones[i]
            bone.body.setLinearDamping(bone.baseLinearDamp + linExtra)
            bone.body.setAngularDamping(bone.baseAngularDamp + angExtra)
          }
        }
      }
    }

    // Joint-preserving whole-ragdoll safety recovery if any bone leaves sector bounds or hits NaN/degenerate state
    const oobLim = this.oobLimit
    const clampLim = Math.max(8, oobLim - 1.5)
    const anchorLim = Math.max(8, oobLim - 2.5)
    let hasBadPos = false
    let hasBadRotOrVel = false
    let hasOob = false
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i]
      if (bone.sleeping) continue
      const t = bone.curPos
      const r = bone.curQuat
      const lv = bone.curLinvel
      const av = bone.curAngvel
      const rLenSq = r.x * r.x + r.y * r.y + r.z * r.z + r.w * r.w
      if (!Number.isFinite(t.x + t.y + t.z)) {
        hasBadPos = true
        break
      }
      if (
        !Number.isFinite(r.x + r.y + r.z + r.w) ||
        !(rLenSq > 1e-6) ||
        !Number.isFinite(lv.x + lv.y + lv.z) ||
        !Number.isFinite(av.x + av.y + av.z)
      ) {
        hasBadRotOrVel = true
      }
      if (t.y < minFloorY || Math.abs(t.x) > oobLim || Math.abs(t.z) > oobLim) {
        hasOob = true
      }
    }

    if (hasBadPos || hasBadRotOrVel || hasOob) {
      let minX = Infinity
      let maxX = -Infinity
      let minY = Infinity
      let maxY = -Infinity
      let minZ = Infinity
      let maxZ = -Infinity
      for (let i = 0; i < bones.length; i++) {
        const bone = bones[i]
        if (!bone.snapped) this.snapBone(bone)
        const t = bone.curPos
        if (!Number.isFinite(t.x + t.y + t.z)) {
          hasBadPos = true
          continue
        }
        if (t.x < minX) minX = t.x
        if (t.x > maxX) maxX = t.x
        if (t.y < minY) minY = t.y
        if (t.y > maxY) maxY = t.y
        if (t.z < minZ) minZ = t.z
        if (t.z > maxZ) maxZ = t.z
        if (t.y < minFloorY || Math.abs(t.x) > oobLim || Math.abs(t.z) > oobLim) hasOob = true
      }

      const coherentSpan =
        !hasBadPos && maxX - minX <= 4 && maxY - minY <= 4 && maxZ - minZ <= 4 && Number.isFinite(minX)

      if (coherentSpan) {
        const dx = hasOob ? (maxX > clampLim ? clampLim - maxX : minX < -clampLim ? -clampLim - minX : 0) : 0
        const dz = hasOob ? (maxZ > clampLim ? clampLim - maxZ : minZ < -clampLim ? -clampLim - minZ : 0) : 0
        let floorRef = 0
        if (hasOob && recoverGroundY) {
          const g = recoverGroundY((minX + maxX) * 0.5 + dx, (minZ + maxZ) * 0.5 + dz)
          if (Number.isFinite(g)) floorRef = g
        }
        const dy = hasOob && minY < floorRef + 0.25 ? floorRef + 0.25 - minY : 0
        for (let i = 0; i < bones.length; i++) {
          const bone = bones[i]
          const t = bone.curPos
          const r = bone.curQuat
          const rLenSq = r.x * r.x + r.y * r.y + r.z * r.z + r.w * r.w
          if (dx !== 0 || dy !== 0 || dz !== 0) {
            t.x += dx
            t.y += dy
            t.z += dz
            bone.body.setTranslation(t, true)
            bone.prevPos.set(t.x, t.y, t.z)
          }
          if (!Number.isFinite(r.x + r.y + r.z + r.w) || !(rLenSq > 1e-6)) {
            r.x = r.y = r.z = 0
            r.w = 1
            bone.body.setRotation(r, true)
            bone.prevQuat.identity()
          }
          bone.curLinvel.x = bone.curLinvel.y = bone.curLinvel.z = 0
          bone.curAngvel.x = bone.curAngvel.y = bone.curAngvel.z = 0
          bone.body.setLinvel(bone.curLinvel, true)
          bone.body.setAngvel(bone.curAngvel, true)
          bone.preStepVel.set(0, 0, 0)
        }
      } else {
        let ax = 0
        let ay = 0.8
        let az = 0
        const anchorBone = this.anchorBone
        if (anchorBone && Number.isFinite(anchorBone.curPos.x + anchorBone.curPos.y + anchorBone.curPos.z)) {
          ax = T.MathUtils.clamp(anchorBone.curPos.x, -anchorLim, anchorLim)
          az = T.MathUtils.clamp(anchorBone.curPos.z, -anchorLim, anchorLim)
          const g = recoverGroundY ? recoverGroundY(ax, az) : 0
          const floorRef = Number.isFinite(g) ? g : 0
          ay = T.MathUtils.clamp(anchorBone.curPos.y, floorRef + 0.4, floorRef + 8)
        } else {
          for (let i = 0; i < bones.length; i++) {
            const t = bones[i].curPos
            if (Number.isFinite(t.x + t.y + t.z)) {
              ax = T.MathUtils.clamp(t.x, -anchorLim, anchorLim)
              az = T.MathUtils.clamp(t.z, -anchorLim, anchorLim)
              const g = recoverGroundY ? recoverGroundY(ax, az) : 0
              const floorRef = Number.isFinite(g) ? g : 0
              ay = T.MathUtils.clamp(t.y, floorRef + 0.4, floorRef + 8)
              break
            }
          }
        }
        for (let i = 0; i < bones.length; i++) {
          const bone = bones[i]
          bone.curPos.x = ax
          bone.curPos.y = ay
          bone.curPos.z = az
          bone.curQuat.x = bone.curQuat.y = bone.curQuat.z = 0
          bone.curQuat.w = 1
          bone.curLinvel.x = bone.curLinvel.y = bone.curLinvel.z = 0
          bone.curAngvel.x = bone.curAngvel.y = bone.curAngvel.z = 0
          bone.body.setTranslation(bone.curPos, true)
          bone.body.setRotation(bone.curQuat, true)
          bone.body.setLinvel(bone.curLinvel, true)
          bone.body.setAngvel(bone.curAngvel, true)
          bone.prevPos.set(ax, ay, az)
          bone.prevQuat.identity()
          bone.preStepVel.set(0, 0, 0)
        }
      }
      this.quietAccum = 0
      this.postStepCached = false
    } else if (
      this.quietAccum >= 1.5 &&
      this.settled &&
      this.sleepBlend >= 1 &&
      this.groundAbsorb >= 1 &&
      this.muscleTone === 0 &&
      this.spasmTimer === 0
    ) {
      for (let i = 0; i < bones.length; i++) {
        const bone = bones[i]
        bone.curLinvel.x = bone.curLinvel.y = bone.curLinvel.z = 0
        bone.curAngvel.x = bone.curAngvel.y = bone.curAngvel.z = 0
        bone.preStepVel.set(0, 0, 0)
        if (!bone.sleeping) {
          bone.body.setLinvel(bone.curLinvel, false)
          bone.body.setAngvel(bone.curAngvel, false)
          bone.body.sleep()
          bone.sleeping = true
        }
      }
      this.quietAccum = 0
    }

    return 0
  }

  private snapBone(bone: BoneState) {
    const t = bone.body.translation()
    const r = bone.body.rotation()
    const lv = bone.body.linvel()
    const av = bone.body.angvel()
    bone.curPos.x = t.x
    bone.curPos.y = t.y
    bone.curPos.z = t.z
    bone.curQuat.x = r.x
    bone.curQuat.y = r.y
    bone.curQuat.z = r.z
    bone.curQuat.w = r.w
    bone.curLinvel.x = lv.x
    bone.curLinvel.y = lv.y
    bone.curLinvel.z = lv.z
    bone.curAngvel.x = av.x
    bone.curAngvel.y = av.y
    bone.curAngvel.z = av.z
    bone.snapped = true
  }

  /**
   * Read the live world center of the ragdoll torso (used for corpsePos, blood pools, and broadphase).
   */
  getCenter(out: Vec, useCache = false): Vec {
    const chest = this.anchorBone
    if (!chest) return out
    if (useCache && this.postStepCached && chest.snapped) {
      const t = chest.curPos
      return out.set(t.x, t.y, t.z)
    }
    const t = chest.body.translation()
    return out.set(t.x, t.y, t.z)
  }

  private sampleBone(
    id: BoneId,
    alpha: number,
    posOut: Vec,
    quatOut: T.Quaternion,
    useCache = false,
  ): boolean {
    const bone = this.bones.get(id)
    if (!bone) return false
    const useCached = useCache && this.postStepCached && bone.snapped
    const t = useCached ? bone.curPos : bone.body.translation()
    const r = useCached ? bone.curQuat : bone.body.rotation()
    posOut.set(t.x, t.y, t.z)
    quatOut.set(r.x, r.y, r.z, r.w)
    if (alpha < 1) {
      posOut.lerp(bone.prevPos, 1 - alpha)
      quatOut.slerp(bone.prevQuat, 1 - alpha)
    }
    return true
  }

  private applyRelativeToParent(
    childObj: T.Object3D,
    childId: BoneId,
    parentPos: Vec,
    parentInvQuat: T.Quaternion,
    alpha: number,
    posOut: Vec = _cPos,
    quatOut: T.Quaternion = _cQuat,
    useCache = false,
  ): boolean {
    if (!this.sampleBone(childId, alpha, posOut, quatOut, useCache)) return false
    childObj.position.copy(posOut).sub(parentPos).applyQuaternion(parentInvQuat)
    childObj.quaternion.copy(parentInvQuat).multiply(quatOut)
    return true
  }

  /**
   * Synchronize all articulated Three.js rig groups to the live interpolated Rapier ragdoll bodies.
   * Samples each bone at most once (11 sampleBone calls instead of 18) with bit-for-bit identical transforms.
   */
  syncToRig(rig: SoldierRig, alpha = 1, updateMatrices = false, useCache = false) {
    if (this.destroyed) return
    if (!rig.root.matrixAutoUpdate) setSoldierMatrixAutoUpdate(rig, true)
    // Keep root at world origin identity so direct children (pelvis, body, legs) take world transforms directly!
    rig.root.position.set(0, 0, 0)
    rig.root.quaternion.identity()

    if (this.sampleBone('pelvis', alpha, _cPos, _cQuat, useCache)) {
      rig.pelvis.position.copy(_cPos)
      rig.pelvis.quaternion.copy(_cQuat)
    }
    if (this.sampleBone('chest', alpha, _chestPos, _chestQuat, useCache)) {
      rig.body.position.copy(_chestPos)
      rig.body.quaternion.copy(_chestQuat)
      _chestInvQuat.copy(_chestQuat).invert()

      this.applyRelativeToParent(rig.head, 'head', _chestPos, _chestInvQuat, alpha, _cPos, _cQuat, useCache)

      if (
        this.applyRelativeToParent(
          rig.arms[0],
          'armR',
          _chestPos,
          _chestInvQuat,
          alpha,
          _pPos,
          _pQuat,
          useCache,
        )
      ) {
        _pInvQuat.copy(_pQuat).invert()
        this.applyRelativeToParent(
          rig.forearms[0],
          'forearmR',
          _pPos,
          _pInvQuat,
          alpha,
          _cPos,
          _cQuat,
          useCache,
        )
      }
      if (
        this.applyRelativeToParent(
          rig.arms[1],
          'armL',
          _chestPos,
          _chestInvQuat,
          alpha,
          _pPos,
          _pQuat,
          useCache,
        )
      ) {
        _pInvQuat.copy(_pQuat).invert()
        this.applyRelativeToParent(
          rig.forearms[1],
          'forearmL',
          _pPos,
          _pInvQuat,
          alpha,
          _cPos,
          _cQuat,
          useCache,
        )
      }
    } else if (this.bones.has('head') || this.bones.has('armR') || this.bones.has('armL')) {
      // Pure neck/head or shoulder-only severed half (no chest body): keep rig.body at world identity so child bones sit at world transforms!
      rig.body.position.set(0, 0, 0)
      rig.body.quaternion.identity()
      if (this.sampleBone('head', alpha, _cPos, _cQuat, useCache)) {
        rig.head.position.copy(_cPos)
        rig.head.quaternion.copy(_cQuat)
      }
      if (this.sampleBone('armR', alpha, _pPos, _pQuat, useCache)) {
        rig.arms[0].position.copy(_pPos)
        rig.arms[0].quaternion.copy(_pQuat)
        _pInvQuat.copy(_pQuat).invert()
        this.applyRelativeToParent(rig.forearms[0], 'forearmR', _pPos, _pInvQuat, alpha, _cPos, _cQuat, useCache)
      }
      if (this.sampleBone('armL', alpha, _pPos, _pQuat, useCache)) {
        rig.arms[1].position.copy(_pPos)
        rig.arms[1].quaternion.copy(_pQuat)
        _pInvQuat.copy(_pQuat).invert()
        this.applyRelativeToParent(rig.forearms[1], 'forearmL', _pPos, _pInvQuat, alpha, _cPos, _cQuat, useCache)
      }
    }

    if (this.sampleBone('legR', alpha, _pPos, _pQuat, useCache)) {
      rig.legs[0].position.copy(_pPos)
      rig.legs[0].quaternion.copy(_pQuat)
      _pInvQuat.copy(_pQuat).invert()
      this.applyRelativeToParent(rig.shins[0], 'shinR', _pPos, _pInvQuat, alpha, _cPos, _cQuat, useCache)
    }

    if (this.sampleBone('legL', alpha, _pPos, _pQuat, useCache)) {
      rig.legs[1].position.copy(_pPos)
      rig.legs[1].quaternion.copy(_pQuat)
      _pInvQuat.copy(_pQuat).invert()
      this.applyRelativeToParent(rig.shins[1], 'shinL', _pPos, _pInvQuat, alpha, _cPos, _cQuat, useCache)
    }

    if (updateMatrices) rig.root.updateMatrixWorld(true)
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.sleepSynced = false
    this.postStepCached = false
    for (const j of this.joints.values()) {
      if (j.isValid()) this.world.removeImpulseJoint(j, false)
    }
    this.joints.clear()
    for (let i = 0; i < this.boneList.length; i++) {
      const bone = this.boneList[i]
      if (bone.body.isValid()) this.world.removeRigidBody(bone.body)
    }
    this.bones.clear()
    this.boneList.length = 0
    this.anchorBone = undefined
    this.limits.length = 0
    this.hinges.length = 0
  }
}
