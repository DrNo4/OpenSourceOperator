import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Vec } from './art'
import type { AnatomyState, HitZone, LimbZone } from './anatomy'
import type { SoldierRig, SoldierRole } from './soldier'

// Collision group layout (upper 16 bits = membership, lower 16 bits = filter):
// - Environment & dynamic props keep Rapier default (0xFFFF_FFFF): collide with everything (including ragdolls!).
// - Player & living bots: membership = bit 1 (0x0002), filter = ~(bit 2 | bit 3) (0xFFF3) -> never snag on ragdolls.
// - Ragdoll core & legs: membership = bit 2 (0x0004), filter = bit 0 | bit 2 (0x0005) -> collide with world, props,
//   other ragdolls (corpse piling/draping!), and non-adjacent own bones (adjacent joints disable contacts).
// - Ragdoll arms: membership = bit 3 (0x0008), filter starts at bit 0 | bit 3 (0x0009) so rifle-holding/reloading
//   forearms never spawn-pop against the chest plate, then promotes to 0x000D once clear so fallen arms rest ON TOP
//   of chests, legs, and other corpses!
export const PLAYER_BOT_GROUPS = ((0x0002 << 16) | 0xfff3) >>> 0
export const RAGDOLL_CORE_GROUPS = ((0x0004 << 16) | 0x0005) >>> 0
export const RAGDOLL_ARM_INIT_GROUPS = ((0x0008 << 16) | 0x0009) >>> 0
export const RAGDOLL_ARM_ACTIVE_GROUPS = ((0x0008 << 16) | 0x000d) >>> 0
export const RAGDOLL_GROUPS = RAGDOLL_CORE_GROUPS
export const QUERY_NO_RAGDOLL = ((0xffff << 16) | 0xfff3) >>> 0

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
  isArm: boolean
  armPromoted: boolean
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
}

// Ragdoll gravity scale: Sandbox uses 21 m/s^2 for snappy Super Soldier jumps, while realistic
// heavy Earth-weight human collapses sit around ~12.2 m/s^2 (21 * 0.58). Still scales proportionally
// with the user's Gravity tuning slider!
const RAGDOLL_GRAVITY_SCALE = 0.58
const RAGDOLL_SOLVER_ITERS = 10

const ROLE_MASS_SCALE: Record<SoldierRole, number> = {
  recon: 0.86,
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

function setBodyState(
  world: R.World,
  obj: T.Object3D,
  baseVel: Vec,
  linearDamp: number,
  angularDamp: number,
  ccd: boolean,
) {
  obj.matrixWorld.decompose(_pos, _quat, _scale)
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
  restitution = 0.01,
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
  readonly role: SoldierRole
  readonly massScale: number
  private joints = new Map<string, R.ImpulseJoint>()
  private limits: SwingTwistLimit[] = []
  private hinges: HingeMotor[] = []
  private destroyed = false
  private coreThudCd = 0
  private headThudCd = 0
  private limbThudCd = 0
  private settleAccum = 0
  private sleepBlend = 0
  private groundAbsorb = 0
  private muscleTone = 0
  private toneDecay = 0.28
  private spasmTimer = 0
  private spasmPhase = Math.random() * Math.PI * 2
  private externalImpulseGuard = 0
  private lastLinExtra = NaN
  private lastAngExtra = NaN
  private armsPendingPromote = 0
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
    rig.root.updateMatrixWorld(true)

    this.role = death.role ?? rig.role
    this.massScale = ROLE_MASS_SCALE[this.role] ?? 1.0
    const hs = this.role === 'heavy' ? 1.07 : this.role === 'recon' ? 0.96 : 1.0
    const heavyArmorBonus = this.role === 'heavy' ? 1.15 : 1.0

    const v0 = death.baseVelocity.clone().clampLength(0, 10)
    const addBone = (
      id: BoneId,
      obj: T.Object3D,
      colliderDescs: { desc: R.ColliderDesc; mass: number; friction: number; restitution?: number }[],
      parent?: BoneId,
      linearDamp = 0.08,
      angularDamp = 0.42,
      ccd = false,
      isArm = false,
    ) => {
      const { body, pos, quat } = setBodyState(world, obj, v0, linearDamp, angularDamp, ccd)
      const groups = isArm ? RAGDOLL_ARM_INIT_GROUPS : RAGDOLL_CORE_GROUPS
      const colliders: R.Collider[] = []
      let totalMass = 0
      for (const c of colliderDescs) {
        const m = c.mass * this.massScale
        totalMass += m
        colliders.push(
          world.createCollider(
            configureColliderSurface(c.desc, m, c.friction, groups, c.restitution ?? 0.01),
            body,
          ),
        )
      }
      this.bones.set(id, {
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
        isArm,
        armPromoted: !isArm,
      })
      if (isArm) this.armsPendingPromote++
      return body
    }

    const addSpherical = (
      key: string,
      pId: BoneId,
      cId: BoneId,
      a1: { x: number; y: number; z: number },
      a2: { x: number; y: number; z: number },
      limit: Omit<SwingTwistLimit, 'parent' | 'child'>,
    ) => {
      const p = this.bones.get(pId)
      const c = this.bones.get(cId)
      if (!p || !c) return
      const j = world.createImpulseJoint(R.JointData.spherical(a1, a2), p.body, c.body, true)
      j.setContactsEnabled(false)
      this.joints.set(key, j)
      this.limits.push({ parent: pId, child: cId, ...limit })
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

    // 1. Pelvis & Chest (always present — rounded colliders + rear tactical pack for authentic body roll!)
    addBone(
      'pelvis',
      rig.pelvis,
      [
        {
          desc: R.ColliderDesc.roundCuboid(0.172 * hs, 0.072, 0.106 * hs, 0.028),
          mass: 16.0 * heavyArmorBonus,
          friction: 0.88,
        },
      ],
      undefined,
      0.09,
      0.52,
      true,
    )
    const chestColliders: { desc: R.ColliderDesc; mass: number; friction: number }[] = [
      {
        desc: R.ColliderDesc.roundCuboid(0.19 * hs, 0.174, 0.114 * hs, 0.036).setTranslation(0, 0.25, 0),
        mass: 26.8 * heavyArmorBonus,
        friction: 0.86,
      },
      // Tactical rear pack / plate carrier depth so supine bodies tilt naturally instead of lying flat like cardboard
      {
        desc: R.ColliderDesc.roundCuboid(0.132 * hs, 0.145, 0.056, 0.024).setTranslation(
          0,
          0.26,
          -0.178 * hs,
        ),
        mass: 2.2,
        friction: 0.84,
      },
    ]
    addBone('chest', rig.body, chestColliders, 'pelvis', 0.09, 0.52, true)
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
        stiffness: 15,
        damping: 8.5,
        toneTarget: makeTargetQuat(0.24, 0, 0), // Dying torso hunches subtly forward
        toneStrength: 7.5,
      },
    )

    // 2. Head (only if intact — short vertical capsule approximates skull+jaw so heads rest on cheek/temple!)
    if (anatomy.headIntact) {
      const helmetMass = death.headgearOn && this.role === 'heavy' ? 1.15 : 1.0
      addBone(
        'head',
        rig.head,
        [
          {
            desc: R.ColliderDesc.capsule(0.036, 0.104).setTranslation(0, 0.164, 0.024),
            mass: 5.0 * helmetMass,
            friction: 0.78,
            restitution: 0.02,
          },
        ],
        'chest',
        0.07,
        0.48,
        true,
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
          stiffness: 13,
          damping: 7.2,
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
      if (anatomy.severed[zone]) continue
      addBone(
        uId,
        rig.arms[idx],
        [
          {
            desc: R.ColliderDesc.capsule(0.085, 0.064 * hs).setTranslation(0, -0.145, 0),
            mass: 2.55,
            friction: 0.78,
          },
        ],
        'chest',
        0.07,
        0.4,
        false,
        true,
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
          stiffness: 11,
          damping: 5.5,
          // Subtle protective curl inward toward chest during dying chest-shot muscle tone
          toneTarget: makeTargetQuat(-0.52, -s * 0.22, s * 0.16),
          toneStrength: 4.2,
        },
      )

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
            friction: 0.82,
          },
        ],
        uId,
        0.07,
        0.38,
        false,
        true,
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
        1.6,
        -0.42,
      )
    }

    // 4. Legs + Knee-hinged Shins with compound tactical boot colliders!
    const legDefs: readonly [LimbZone, BoneId, BoneId, 0 | 1, -1 | 1][] = [
      ['legR', 'legR', 'shinR', 0, -1],
      ['legL', 'legL', 'shinL', 1, 1],
    ]
    for (const [zone, uId, sId, idx, s] of legDefs) {
      if (anatomy.severed[zone]) continue
      addBone(
        uId,
        rig.legs[idx],
        [
          {
            desc: R.ColliderDesc.capsule(0.13, 0.084 * hs).setTranslation(0, -0.225, 0),
            mass: 8.2,
            friction: 0.84,
          },
        ],
        'pelvis',
        0.08,
        0.46,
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
          stiffness: 13,
          damping: 6.4,
          toneTarget: makeTargetQuat(-0.22, 0, s * 0.1),
          toneStrength: 3.0,
        },
      )

      addBone(
        sId,
        rig.shins[idx],
        [
          {
            desc: R.ColliderDesc.capsule(0.135, 0.072 * hs).setTranslation(0, -0.21, 0.015),
            mass: 4.5,
            friction: 0.88,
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
        0.44,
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
        1.4,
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
    const comFrac = 1 - leverFraction
    if (comFrac > 0.001) {
      bone.body.applyImpulse({ x: impulse.x * comFrac, y: impulse.y * comFrac, z: impulse.z * comFrac }, true)
    }
    if (leverFraction > 0.001) {
      bone.body.applyImpulseAtPoint(
        { x: impulse.x * leverFraction, y: impulse.y * leverFraction, z: impulse.z * leverFraction },
        hitPoint,
        true,
      )
    }
  }

  private applyDeathMomentum(death: RagdollDeathImpulse) {
    const style = death.impactStyle ?? 'ballistic'
    _dir.copy(death.dir)
    if (_dir.lengthSq() < 1e-8) _dir.set(0, 0, -1)
    else _dir.normalize()

    const power = T.MathUtils.clamp(death.impulse, 1.2, 18)
    const chest = this.bones.get('chest')
    const pelvis = this.bones.get('pelvis')
    const head = this.bones.get('head')
    const mScale = this.massScale
    const moveSpeed = death.moveSpeed ?? 0

    // Carry mid-stride angular momentum into legs so running soldiers trip & tumble seamlessly!
    if (moveSpeed > 0.7 && death.stridePhase !== undefined) {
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
      // True radial blast wave across all bones with vertical ground-reflection lift & CoM tumbling torque
      const origin = death.blastOrigin ?? death.hitPoint
      const ct = chest?.body.translation()
      const dist = ct ? Math.hypot(ct.x - origin.x, ct.y - origin.y, ct.z - origin.z) : 0
      const blastRadius = Math.max(8, dist + 2.5)
      const blastPower = Math.max(4.5, power * 1.05)
      this.applyBlastImpulse(origin, blastRadius, blastPower)
      return
    }

    if (style === 'railgun') {
      // Hypersonic EM sabot: massive concentrated core punch; limbs lag & whip behind in flight!
      const coreScale = (16 + power * 17.5) * Math.pow(mScale, 0.65)
      if (head && death.zone === 'head') {
        _imp.copy(_dir).multiplyScalar(18 + power * 2.2)
        _imp.y += 2.2
        this.applyLeveredImpulse(head, _imp, death.hitPoint, 0.5)
      }
      if (chest) {
        _imp.copy(_dir).multiplyScalar(coreScale * 1.48)
        _imp.y += Math.max(8, coreScale * 0.09)
        this.applyLeveredImpulse(chest, _imp, death.hitPoint, 0.24)
      }
      if (pelvis) {
        _imp.copy(_dir).multiplyScalar(coreScale * 0.74)
        _imp.y += Math.max(4, coreScale * 0.05)
        pelvis.body.applyImpulse(_imp, true)
      }
      this.externalImpulseGuard = 2
      return
    }

    if (style === 'blade') {
      // Clean directional slash shear: decapitation drops nearly straight down; heart cleave twists cleanly with the arc!
      const tangent = death.slashTangent?.clone()
      if (tangent && tangent.lengthSq() > 1e-6) tangent.normalize()
      const isHeavyRush = power > 9.5
      if (death.zone === 'head') {
        if (head) {
          _imp.copy(tangent ?? _dir).multiplyScalar(8 + power * 1.4)
          head.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
        }
        if (chest) {
          _imp.copy(_dir).multiplyScalar(isHeavyRush ? 36 : 8)
          if (tangent) _imp.addScaledVector(tangent, isHeavyRush ? 22 : 12)
          chest.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
        }
      } else {
        if (chest) {
          _imp.copy(_dir).multiplyScalar(isHeavyRush ? 68 : 22)
          if (tangent) _imp.addScaledVector(tangent, isHeavyRush ? 34 : 18)
          if (isHeavyRush) _imp.y += 12
          chest.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
        }
        if (pelvis && isHeavyRush) {
          _imp.copy(_dir).multiplyScalar(28)
          pelvis.body.applyImpulse(_imp, true)
        }
      }
      this.applyKneeUnlockBuckle(chest, _dir, 1.0)
      this.externalImpulseGuard = 2
      return
    }

    if (style === 'thermal') {
      // Directed plasma beam: minimal kinetic knockback — authentic seared slump where they stand!
      if (head && death.zone === 'head') {
        _imp.copy(_dir).multiplyScalar(5.5)
        head.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (chest) {
        _imp.copy(_dir).multiplyScalar(death.zone === 'head' ? 6.5 : 14)
        chest.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (pelvis) {
        _imp.copy(_dir).multiplyScalar(3.5)
        pelvis.body.applyImpulse(_imp, true)
      }
      this.applyKneeUnlockBuckle(chest, _dir, 1.15)
      this.externalImpulseGuard = 2
      return
    }

    if (style === 'electric') {
      // Bio-electric kill: crisp shock jolt -> stiffened convulsive topple!
      const jolt = Math.min(9, power)
      if (head && death.zone === 'head') {
        _imp.copy(_dir).multiplyScalar(8 + jolt * 1.8)
        head.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (chest) {
        _imp.copy(_dir).multiplyScalar(14 + jolt * 5.2)
        chest.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (pelvis) {
        _imp.copy(_dir).multiplyScalar(6 + jolt * 2.1)
        pelvis.body.applyImpulse(_imp, true)
      }
      this.applyKneeUnlockBuckle(chest, _dir, 0.65)
      this.externalImpulseGuard = 2
      return
    }

    if (style === 'blunt') {
      // Titan Shock Fist / thrown crate or barrel: broad heavy body heave across chest + pelvis!
      const bluntForce = (26 + power * 14.5) * Math.pow(mScale, 0.4)
      if (chest) {
        _imp.copy(_dir).multiplyScalar(bluntForce)
        _imp.y += Math.max(12, bluntForce * 0.2)
        this.applyLeveredImpulse(chest, _imp, death.hitPoint, 0.26)
      }
      if (pelvis) {
        _imp.copy(_dir).multiplyScalar(bluntForce * 0.58)
        _imp.y += Math.max(6, bluntForce * 0.12)
        pelvis.body.applyImpulse(_imp, true)
      }
      this.applyKneeUnlockBuckle(chest, _dir, 0.7)
      this.externalImpulseGuard = 2
      return
    }

    // --- BALLISTIC FIREARMS (Caliber-faithful: 5.56mm dead-weight crumple -> 12ga/.50 BMG violent grounded knockdown!) ---
    // Real firearms transfer momentum along the bullet trajectory (ZERO wire-fu vertical levitation!):
    // - Below ~3.0 (5.56mm VX-07, deflected rifle, distant stray pellets): crisp localized hit-point whip + dead-weight collapse!
    // - Above 3.0 (CQB 12ga SG-12, .50 BMG K-50): violent horizontal chest snap while boots grip/drag & trip them backward!
    const heavyExcess = Math.max(0, power - 3.0)

    if (death.zone === 'head') {
      // Crisp cranial whip right at bullet entry point — skull snaps along trajectory, legs immediately give out!
      if (head) {
        _imp.copy(_dir).multiplyScalar(7.2 + power * 2.8)
        if (_dir.y > 0) _imp.y += _dir.y * (1.0 + heavyExcess * 0.4)
        this.applyLeveredImpulse(head, _imp, death.hitPoint, 0.55)
      }
      if (chest) {
        const chestMag = 3.5 + power * 3.0 + heavyExcess * 11.5
        _imp.copy(_dir).multiplyScalar(chestMag)
        this.applyLeveredImpulse(chest, _imp, death.hitPoint, 0.28)
      }
      if (pelvis) {
        const pelMag = 1.2 + power * 1.0 + heavyExcess * 4.2
        _imp.copy(_dir).multiplyScalar(pelMag)
        pelvis.body.applyImpulse(_imp, true)
      }
      this.applyKneeUnlockBuckle(chest, _dir, heavyExcess < 1.2 ? 1.45 : 0.85)
    } else {
      // Heart / sternum vital hit: localized off-center lever punch whips upper torso while pelvis lags & boots drag/fold!
      if (chest) {
        const chestMag = 12 + power * 8.6 + heavyExcess * 24.0
        _imp.copy(_dir).multiplyScalar(chestMag)
        this.applyLeveredImpulse(chest, _imp, death.hitPoint, 0.28)
      }
      if (pelvis) {
        // Keep pelvis impulse modest relative to chest so heavy rifles whip the upper torso back over grounded boots
        // instead of ripping the hips out from under the feet in a cartoon banana-peel flip!
        const pelMag = 3.0 + power * 2.0 + heavyExcess * 4.8
        _imp.copy(_dir).multiplyScalar(pelMag)
        pelvis.body.applyImpulse(_imp, true)
      }
      // Subtle organic upper-spine recoil asymmetry (without artificial spinning-top torque!)
      if (chest && heavyExcess < 1.5) {
        chest.body.applyTorqueImpulse(
          { x: 0, y: (Math.random() - 0.5) * 0.4, z: (Math.random() - 0.5) * 0.3 },
          true,
        )
      }
      this.applyKneeUnlockBuckle(chest, _dir, heavyExcess < 1.2 ? 1.2 : 0.28)
    }

    this.externalImpulseGuard = 2
  }

  /**
   * Immediately unlocks standing knees when CNS/postural support drops out so light-caliber kills
   * collapse straight down into natural buckling folds instead of balancing stiffly on flat boots!
   */
  private applyKneeUnlockBuckle(chest: BoneState | undefined, shotDir: Vec, strength: number) {
    // Compute soldier's local forward axis from pelvis/chest orientation so knees bend along anatomical front (+Z)
    const ref = this.bones.get('pelvis') ?? chest
    if (!ref) return
    const pr = ref.body.rotation()
    _pQuat.set(pr.x, pr.y, pr.z, pr.w)
    _armVec.set(0, 0, 1).applyQuaternion(_pQuat)
    _armVec.y = 0
    if (_armVec.lengthSq() > 1e-6) _armVec.normalize()
    else _armVec.copy(shotDir).setY(0).negate().normalize()

    const asym = Math.random() < 0.5 ? -1 : 1
    // Instant postural sag in the pelvis breaks vertical dead-center column equilibrium immediately!
    const pelvis = this.bones.get('pelvis')
    if (pelvis) {
      _imp
        .set(asym * 1.4 * strength, -14.5 * strength, 0)
        .addScaledVector(_armVec, -2.6 * strength)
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
      // Apply forward-downward buckle right at the knee end of the thigh so knees flex immediately under body weight
      const lt = leg.body.translation()
      _pos.set(lt.x, lt.y - 0.36, lt.z)
      _imp.copy(_armVec).multiplyScalar(8.5 * strength * legBias * this.massScale)
      _imp.x += sideSign * (1.2 + Math.random() * 0.8) * strength * this.massScale
      _imp.y -= 3.2 * strength * this.massScale
      leg.body.applyImpulseAtPoint(_imp, _pos, true)
      if (shin) {
        // Counter-tuck upper shin slightly back while boots grip the sand
        _imp.copy(_armVec).multiplyScalar(-4.6 * strength * legBias * this.massScale)
        shin.body.applyImpulse(_imp, true)
      }
    }
  }

  private resolveStruckBone(zone: HitZone, worldPoint: Vec): BoneState | undefined {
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
    this.sleepBlend = 0
    this.groundAbsorb = 0
    this.sleepSynced = false
    this.externalImpulseGuard = 2
    this.lastLinExtra = 0
    this.lastAngExtra = 0
    for (const h of this.hinges) {
      h.motorMode = 'none'
      h.motorArg0 = NaN
      h.motorArg1 = NaN
      h.motorArg2 = NaN
    }
    for (const bone of this.bones.values()) {
      bone.body.setLinearDamping(bone.baseLinearDamp)
      bone.body.setAngularDamping(bone.baseAngularDamp)
      bone.body.wakeUp()
    }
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
  ) {
    if (this.destroyed) return
    const bone =
      this.resolveStruckBone(zone, worldPoint) ?? this.bones.get('chest') ?? this.bones.get('pelvis')
    if (!bone) return

    this.wakeForImpact()
    _dir.copy(dir)
    if (_dir.lengthSq() < 1e-8) _dir.set(0, 0, -1)
    else _dir.normalize()

    const mag = T.MathUtils.clamp(impulse, 1.2, 18)
    const styleMul =
      impactStyle === 'thermal'
        ? 0.36
        : impactStyle === 'railgun'
          ? 1.55
          : impactStyle === 'blade'
            ? 0.72
            : 1.0
    const isCore = bone.id === 'chest' || bone.id === 'pelvis'
    const isExtremity =
      bone.id === 'forearmR' || bone.id === 'forearmL' || bone.id === 'shinR' || bone.id === 'shinL'
    const baseScale = isCore ? 12.0 : isExtremity ? 5.6 : 6.4
    const hitMag = mag * baseScale * styleMul

    // Apply along true shot trajectory — NO artificial trampoline upward pop when shooting downward!
    // Add only a subtle horizontal-friction release nudge if the struck bone is resting near the floor.
    _imp.copy(_dir).multiplyScalar(hitMag)
    const bt = bone.body.translation()
    if (bt.y < 0.55) {
      const horiz = Math.hypot(_dir.x, _dir.z)
      const frictionBreak = Math.min(hitMag * 0.24, hitMag * (0.1 + horiz * 0.16))
      _imp.y += frictionBreak
    }
    this.applyLeveredImpulse(bone, _imp, worldPoint, isCore ? 0.32 : 0.45)

    // Transfer authentic kinetic shockwave into torso when a round strikes an attached limb/head:
    // - Light calibers (5.56mm) keep shock highly localized to the struck extremity
    // - Heavy calibers (.50 BMG / 12ga / Railgun) send a palpable recoil jolt through the shoulder/hip into the chest!
    const chest = this.bones.get('chest')
    if (chest && chest !== bone) {
      const heavyTransfer = mag >= 4.5 ? 1.7 : 0.85
      const transferScale = (isExtremity ? 2.1 : 3.2) * heavyTransfer
      const transferMag = mag * transferScale * styleMul
      _imp.copy(_dir).multiplyScalar(transferMag)
      if (chest.body.translation().y < 0.6) {
        const horiz = Math.hypot(_dir.x, _dir.z)
        _imp.y += transferMag * (mag >= 4.5 ? 0.24 : 0.12) * (0.5 + horiz * 0.5)
      }
      this.applyLeveredImpulse(chest, _imp, worldPoint, 0.25)
    }
  }

  /**
   * Launch an entire ragdoll from an AOE blast (Frag Grenade, Seismic Slam, Arc Nova) with
   * radial per-bone pressure wave falloff, ground reflection lift, and physical tumbling torque!
   */
  applyBlastImpulse(origin: Vec, radius: number, power: number) {
    if (this.destroyed) return
    const chest = this.bones.get('chest') ?? this.bones.get('pelvis')
    if (!chest) return
    const cPos = chest.body.translation()
    const cdx = cPos.x - origin.x
    const cdy = cPos.y - origin.y
    const cdz = cPos.z - origin.z
    const centerDist = Math.hypot(cdx, cdy, cdz)
    if (centerDist > radius) return

    this.wakeForImpact()
    const normMass = Math.pow(this.massScale, 0.72)

    for (const bone of this.bones.values()) {
      const bt = bone.body.translation()
      const dx = bt.x - origin.x
      const dy = bt.y - origin.y
      const dz = bt.z - origin.z
      const dist = Math.hypot(dx, dy, dz)
      const falloff = Math.max(0.18, 1 - (Math.min(dist, radius) / radius) * 0.68)
      const inv = dist > 1e-4 ? 1 / dist : 0
      // Ground-reflected overpressure lifts bodies cleanly in an arc without vertical rocket spikes
      const lift = T.MathUtils.clamp(
        0.32 + Math.max(0, dy * inv) * 0.25 + (1 - Math.min(1, bt.y)) * 0.16,
        0.26,
        0.68,
      )
      _imp.set(dx * inv, lift, dz * inv).normalize()
      // Core bones catch slightly more overpressure surface area; limbs trail naturally
      const areaMul = bone.id === 'chest' || bone.id === 'pelvis' ? 0.92 : 0.78
      _imp.multiplyScalar(power * falloff * (bone.mass / this.massScale) * normMass * areaMul)
      bone.body.applyImpulse(_imp, true)
    }

    // Physical tumbling torque derived from blast elevation vs torso height (ground blasts flip legs out!)
    const horizDist = Math.hypot(cdx, cdz)
    if (horizDist > 0.05) {
      const invH = 1 / horizDist
      // Cross product of horizontal blast dir with +Y gives pitch-back tumble axis
      const ax = -cdz * invH
      const az = cdx * invH
      const heightBias = T.MathUtils.clamp((cPos.y - origin.y) * 1.4, -0.6, 1.2)
      const tumble = power * (1 - (centerDist / radius) * 0.6) * (0.35 + heightBias * 0.45)
      chest.body.applyTorqueImpulse(
        { x: ax * tumble, y: (Math.random() - 0.5) * tumble * 0.4, z: az * tumble },
        true,
      )
    }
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
      if (!b.armPromoted) this.armsPendingPromote = Math.max(0, this.armsPendingPromote - 1)
      this.world.removeRigidBody(b.body)
      this.bones.delete(id)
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
    for (const bone of this.bones.values()) {
      if (!bone.body.isSleeping()) return false
    }
    return true
  }

  /**
   * Save pre-step bone transforms & velocities for smooth high-Hz interpolation and exact post-step
   * 3D collision impact detection. Call right before `world.step()`.
   */
  capturePrevious() {
    if (this.destroyed) return
    if (this.sleepSynced) {
      if (this.isAsleep()) return
      this.sleepSynced = false
    }
    for (const bone of this.bones.values()) {
      const t = bone.body.translation()
      const r = bone.body.rotation()
      const v = bone.body.linvel()
      bone.prevPos.set(t.x, t.y, t.z)
      bone.prevQuat.set(r.x, r.y, r.z, r.w)
      bone.preStepVel.set(v.x, v.y, v.z)
    }
  }

  /**
   * Detect real 3D physical collisions (floor drops, wall/container slams, barrier drapes, prop hits,
   * secondary head/limb knocks) right AFTER `world.step()` using pure velocity-change deltas!
   * Appends structured impact events to `out` and returns the strongest core impact speed (> 0).
   */
  detectImpacts(worldDt: number, gravityY: number, out?: RagdollImpactEvent[]): number {
    if (this.destroyed || worldDt <= 1e-5) return 0
    if (this.externalImpulseGuard > 0) {
      this.externalImpulseGuard--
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
      if (!bone || bone.body.isSleeping()) continue

      const v = bone.body.linvel()
      // Subtract expected freefall velocity delta so pure gravity acceleration never triggers false impacts
      _dv.set(v.x - bone.preStepVel.x, v.y - (bone.preStepVel.y + effGy * worldDt), v.z - bone.preStepVel.z)
      const dvMag = _dv.length()
      if (dvMag < threshold) continue

      // Must actually be a decelerating collision (velocity change opposes pre-step motion along contact normal)
      _normal.copy(_dv).divideScalar(dvMag)
      const approach = -(
        bone.preStepVel.x * _normal.x +
        bone.preStepVel.y * _normal.y +
        bone.preStepVel.z * _normal.z
      )
      if (approach < threshold * 0.55) continue

      const impactSpeed = Math.min(14, Math.max(approach, dvMag * 0.85))
      const horizontal = Math.abs(_normal.y) < 0.55
      const t = bone.body.translation()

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

    return maxCoreSpeed
  }

  /**
   * Step gimbal-lock-free swing-twist joint constraints, dying neuromuscular tone decay,
   * arm self-collision promotion, anti-twitch sleep damping, and OOB safety in `worldDt`.
   * Returns heavy impact speed (> 0) for callers not using `detectImpacts()`.
   */
  update(worldDt: number): number {
    if (this.destroyed || worldDt <= 0) return 0
    this.age += worldDt
    this.coreThudCd = Math.max(0, this.coreThudCd - worldDt)
    this.headThudCd = Math.max(0, this.headThudCd - worldDt)
    this.limbThudCd = Math.max(0, this.limbThudCd - worldDt)

    if (this.isAsleep()) return 0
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
    const checkSleepVel = this.settled && this.sleepBlend < 1 && this.age > 0.55

    for (const bone of this.bones.values()) {
      bone.angDirty = false
      const sleeping = bone.body.isSleeping()
      bone.sleeping = sleeping
      if (sleeping) {
        bone.snapped = false
        continue
      }
      this.snapBone(bone)
      if (checkSleepVel && chest) {
        const lv = bone.curLinvel
        const av = bone.curAngvel
        const lsq = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z
        const asq = av.x * av.x + av.y * av.y + av.z * av.z
        if (lsq > maxLinSq) maxLinSq = lsq
        if (asq > maxAngSq) maxAngSq = asq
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

    // Promote arm colliders to collide with chest/legs/other ragdolls ONLY once genuinely clear of the chest
    // envelope (never force-promote while overlapping under a fallen torso, eliminating delayed self-collision pops!)
    if (this.armsPendingPromote > 0 && this.age >= 0.14 && chest) {
      if (!chest.snapped) this.snapBone(chest)
      const ct = chest.curPos
      for (const bone of this.bones.values()) {
        if (bone.armPromoted) continue
        if (!bone.snapped) this.snapBone(bone)
        const bt = bone.curPos
        const dx = bt.x - ct.x
        const dy = bt.y - (ct.y + 0.25)
        const dz = bt.z - ct.z
        if (dx * dx + dy * dy + dz * dz > 0.34 * 0.34) {
          bone.armPromoted = true
          this.armsPendingPromote--
          for (const col of bone.colliders) {
            col.setCollisionGroups(RAGDOLL_ARM_ACTIVE_GROUPS)
            col.setSolverGroups(RAGDOLL_ARM_ACTIVE_GROUPS)
          }
        }
      }
    }

    // Gimbal-lock-free Swing-Twist Elliptical Cone & Twist Limits + Ligament Cushion + Dying Muscle Tone!
    const tone = this.muscleTone
    const settleExtraDamp = this.sleepBlend * 6.0
    for (const lim of this.limits) {
      const p = this.bones.get(lim.parent)
      const c = this.bones.get(lim.child)
      if (!p || !c) continue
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
          // Kill ONLY outward relative angular velocity (perfect inelastic stop, zero bounce/jitter!)
          const outVel = _relAngVel.dot(_errWorld)
          const cancelOut = outVel > 0 ? outVel * 0.92 : 0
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
      if (lenSq > maxCorr * maxCorr) {
        const s = maxCorr / Math.sqrt(lenSq)
        corrX *= s
        corrY *= s
        corrZ *= s
      }
      if (lenSq > 1e-8) {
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
    for (const bone of this.bones.values()) {
      if (bone.angDirty) {
        bone.body.setAngvel(bone.curAngvel, false)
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
          this.sleepBlend = 0
          this.groundAbsorb = 0
          if (this.lastLinExtra !== 0 || this.lastAngExtra !== 0) {
            this.lastLinExtra = 0
            this.lastAngExtra = 0
            for (const b of this.bones.values()) {
              b.body.setLinearDamping(b.baseLinearDamp)
              b.body.setAngularDamping(b.baseAngularDamp)
            }
          }
        }
      }

      // Smooth anti-twitch sleep-assist damping once settled so corpses rest dead-still without floor micro-jitter
      if (checkSleepVel && this.settled && maxLinSq < 0.45 && maxAngSq < 2.4) {
        this.sleepBlend = Math.min(1, this.sleepBlend + worldDt * 2.8)
      }

      if (this.groundAbsorb > 0.01 || this.sleepBlend > 0.01) {
        const linExtra = this.groundAbsorb * 0.42 + this.sleepBlend * 2.5
        const angExtra = this.groundAbsorb * 1.15 + this.sleepBlend * 4.2
        if (
          !(Math.abs(linExtra - this.lastLinExtra) <= 1e-4) ||
          !(Math.abs(angExtra - this.lastAngExtra) <= 1e-4)
        ) {
          this.lastLinExtra = linExtra
          this.lastAngExtra = angExtra
          for (const bone of this.bones.values()) {
            bone.body.setLinearDamping(bone.baseLinearDamp + linExtra)
            bone.body.setAngularDamping(bone.baseAngularDamp + angExtra)
          }
        }
      }
    }

    // Safety recovery if any bone gets blasted out of range bounds or NaN / degenerate quaternion
    for (const bone of this.bones.values()) {
      if (bone.sleeping) continue
      const t = bone.curPos
      const r = bone.curQuat
      const lv = bone.curLinvel
      const av = bone.curAngvel
      const rLenSq = r.x * r.x + r.y * r.y + r.z * r.z + r.w * r.w
      if (
        !Number.isFinite(t.x) ||
        !Number.isFinite(t.y) ||
        !Number.isFinite(t.z) ||
        !Number.isFinite(r.x) ||
        !Number.isFinite(r.y) ||
        !Number.isFinite(r.z) ||
        !Number.isFinite(r.w) ||
        !(rLenSq > 1e-6) ||
        !Number.isFinite(lv.x) ||
        !Number.isFinite(lv.y) ||
        !Number.isFinite(lv.z) ||
        !Number.isFinite(av.x) ||
        !Number.isFinite(av.y) ||
        !Number.isFinite(av.z)
      ) {
        bone.body.setTranslation({ x: 0, y: 0.4, z: 0 }, true)
        bone.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true)
        bone.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
        bone.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
        bone.prevPos.set(0, 0.4, 0)
        bone.prevQuat.identity()
        bone.preStepVel.set(0, 0, 0)
        continue
      }
      if (t.y < -3.5 || Math.abs(t.x) > 22.5 || Math.abs(t.z) > 22.5) {
        const cx = T.MathUtils.clamp(t.x, -21, 21)
        const cy = Math.max(0.25, t.y)
        const cz = T.MathUtils.clamp(t.z, -21, 21)
        bone.body.setTranslation({ x: cx, y: cy, z: cz }, true)
        bone.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
        bone.prevPos.set(cx, cy, cz)
      }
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
  getCenter(out: Vec): Vec {
    const chest = this.bones.get('chest') ?? this.bones.get('pelvis')
    if (!chest) return out
    const t = chest.body.translation()
    return out.set(t.x, t.y, t.z)
  }

  private sampleBone(id: BoneId, alpha: number, posOut: Vec, quatOut: T.Quaternion): boolean {
    const bone = this.bones.get(id)
    if (!bone) return false
    const t = bone.body.translation()
    const r = bone.body.rotation()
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
  ): boolean {
    if (!this.sampleBone(childId, alpha, posOut, quatOut)) return false
    childObj.position.copy(posOut).sub(parentPos).applyQuaternion(parentInvQuat)
    childObj.quaternion.copy(parentInvQuat).multiply(quatOut)
    return true
  }

  /**
   * Synchronize all articulated Three.js rig groups to the live interpolated Rapier ragdoll bodies.
   * Samples each bone at most once (11 sampleBone calls instead of 18) with bit-for-bit identical transforms.
   */
  syncToRig(rig: SoldierRig, alpha = 1, updateMatrices = false) {
    if (this.destroyed) return
    // Keep root at world origin identity so direct children (pelvis, body, legs) take world transforms directly!
    rig.root.position.set(0, 0, 0)
    rig.root.quaternion.identity()

    if (this.sampleBone('pelvis', alpha, _cPos, _cQuat)) {
      rig.pelvis.position.copy(_cPos)
      rig.pelvis.quaternion.copy(_cQuat)
    }
    if (this.sampleBone('chest', alpha, _chestPos, _chestQuat)) {
      rig.body.position.copy(_chestPos)
      rig.body.quaternion.copy(_chestQuat)
      _chestInvQuat.copy(_chestQuat).invert()

      this.applyRelativeToParent(rig.head, 'head', _chestPos, _chestInvQuat, alpha)

      if (this.applyRelativeToParent(rig.arms[0], 'armR', _chestPos, _chestInvQuat, alpha, _pPos, _pQuat)) {
        _pInvQuat.copy(_pQuat).invert()
        this.applyRelativeToParent(rig.forearms[0], 'forearmR', _pPos, _pInvQuat, alpha)
      }
      if (this.applyRelativeToParent(rig.arms[1], 'armL', _chestPos, _chestInvQuat, alpha, _pPos, _pQuat)) {
        _pInvQuat.copy(_pQuat).invert()
        this.applyRelativeToParent(rig.forearms[1], 'forearmL', _pPos, _pInvQuat, alpha)
      }
    }

    if (this.sampleBone('legR', alpha, _pPos, _pQuat)) {
      rig.legs[0].position.copy(_pPos)
      rig.legs[0].quaternion.copy(_pQuat)
      _pInvQuat.copy(_pQuat).invert()
      this.applyRelativeToParent(rig.shins[0], 'shinR', _pPos, _pInvQuat, alpha)
    }

    if (this.sampleBone('legL', alpha, _pPos, _pQuat)) {
      rig.legs[1].position.copy(_pPos)
      rig.legs[1].quaternion.copy(_pQuat)
      _pInvQuat.copy(_pQuat).invert()
      this.applyRelativeToParent(rig.shins[1], 'shinL', _pPos, _pInvQuat, alpha)
    }

    if (updateMatrices) rig.root.updateMatrixWorld(true)
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.sleepSynced = false
    this.armsPendingPromote = 0
    for (const j of this.joints.values()) {
      if (j.isValid()) this.world.removeImpulseJoint(j, false)
    }
    this.joints.clear()
    for (const bone of this.bones.values()) {
      this.world.removeRigidBody(bone.body)
    }
    this.bones.clear()
    this.limits.length = 0
    this.hinges.length = 0
  }
}
