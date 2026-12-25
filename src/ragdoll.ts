import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Vec } from './art'
import type { AnatomyState, HitZone, LimbZone } from './anatomy'
import type { SoldierRig } from './soldier'

// Collision group layout (upper 16 bits = membership, lower 16 bits = filter):
// - Environment & dynamic props keep Rapier default (0xFFFF_FFFF): collide with everything (including ragdolls!).
// - Player & living bots: membership = bit 1 (0x0002), filter = ~bit 2 (0xFFFB) -> never snag on ragdoll limbs.
// - Ragdoll bones: membership = bit 2 (0x0004), filter = bit 0 (0x0001) -> collide with world & props only,
//   never self-collide or snag living characters.
export const PLAYER_BOT_GROUPS = ((0x0002 << 16) | 0xfffb) >>> 0
export const RAGDOLL_GROUPS = ((0x0004 << 16) | 0x0001) >>> 0
export const QUERY_NO_RAGDOLL = ((0xffff << 16) | 0xfffb) >>> 0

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

type BoneState = {
  id: BoneId
  body: R.RigidBody
  parent?: BoneId
  prevPos: Vec
  prevQuat: T.Quaternion
  mass: number
}

type AngularLimit = {
  parent: BoneId
  child: BoneId
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
  damping: number
  stiffness: number
}

export type RagdollDeathImpulse = {
  zone: HitZone
  hitPoint: Vec
  dir: Vec
  impulse: number
  baseVelocity: Vec
  decapitate?: boolean
}

const _pos = new V()
const _quat = new T.Quaternion()
const _scale = new V()
const _pPos = new V()
const _pQuat = new T.Quaternion()
const _pInvQuat = new T.Quaternion()
const _cPos = new V()
const _cQuat = new T.Quaternion()
const _relQuat = new T.Quaternion()
const _euler = new T.Euler(0, 0, 0, 'XYZ')
const _errWorld = new V()
const _angVelP = new V()
const _angVelC = new V()
const _relAngVel = new V()
const _imp = new V()
const _upAxis = new V(0, 1, 0)
const _forearmDir = new V()
const _forearmQuat = new T.Quaternion()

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
    .setCcdEnabled(ccd)
  return {
    body: world.createRigidBody(desc),
    pos: _pos.clone(),
    quat: _quat.clone(),
  }
}

export class Ragdoll {
  readonly bones = new Map<BoneId, BoneState>()
  private joints = new Map<string, R.ImpulseJoint>()
  private limits: AngularLimit[] = []
  private destroyed = false
  private lastChestVy = 0
  private thudCooldown = 0
  age = 0
  settled = false
  poolSpawned = false

  constructor(
    private world: R.World,
    rig: SoldierRig,
    anatomy: AnatomyState,
    death: RagdollDeathImpulse,
  ) {
    rig.root.updateMatrixWorld(true)

    const v0 = death.baseVelocity.clone().clampLength(0, 8)
    const addBone = (
      id: BoneId,
      obj: T.Object3D,
      collider: R.ColliderDesc,
      mass: number,
      parent?: BoneId,
      linearDamp = 0.28,
      angularDamp = 1.2,
      ccd = false,
    ) => {
      const { body, pos, quat } = setBodyState(world, obj, v0, linearDamp, angularDamp, ccd)
      world.createCollider(
        collider.setMass(mass).setCollisionGroups(RAGDOLL_GROUPS).setSolverGroups(RAGDOLL_GROUPS),
        body,
      )
      this.bones.set(id, {
        id,
        body,
        parent,
        prevPos: pos,
        prevQuat: quat,
        mass,
      })
      return body
    }

    const addSpherical = (
      key: string,
      pId: BoneId,
      cId: BoneId,
      a1: { x: number; y: number; z: number },
      a2: { x: number; y: number; z: number },
      limit: Omit<AngularLimit, 'parent' | 'child'>,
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
      damping: number,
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
      j.configureMotorVelocity(0, damping)
      this.joints.set(key, j)
    }

    // 1. Pelvis & Chest (always present)
    addBone(
      'pelvis',
      rig.pelvis,
      R.ColliderDesc.cuboid(0.2, 0.095, 0.135).setFriction(0.8).setRestitution(0.05),
      16,
      undefined,
      0.32,
      1.5,
      true,
    )
    addBone(
      'chest',
      rig.body,
      R.ColliderDesc.cuboid(0.22, 0.2, 0.14)
        .setTranslation(0, 0.25, 0)
        .setFriction(0.78)
        .setRestitution(0.05),
      26,
      'pelvis',
      0.32,
      1.5,
      true,
    )
    addSpherical(
      'spine',
      'pelvis',
      'chest',
      { x: 0, y: 0.125, z: 0 },
      { x: 0, y: 0, z: 0 },
      {
        minX: -0.58,
        maxX: 0.72,
        minY: -0.52,
        maxY: 0.52,
        minZ: -0.44,
        maxZ: 0.44,
        stiffness: 18,
        damping: 7,
      },
    )

    // 2. Head (only if intact)
    if (anatomy.headIntact) {
      addBone(
        'head',
        rig.head,
        R.ColliderDesc.ball(0.13).setTranslation(0, 0.16, 0.02).setFriction(0.74).setRestitution(0.08),
        4.8,
        'chest',
        0.24,
        1.1,
      )
      addSpherical(
        'neck',
        'chest',
        'head',
        { x: 0, y: 0.5, z: 0 },
        { x: 0, y: 0, z: 0 },
        {
          minX: -0.68,
          maxX: 0.68,
          minY: -0.78,
          maxY: 0.78,
          minZ: -0.52,
          maxZ: 0.52,
          stiffness: 14,
          damping: 6,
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
        R.ColliderDesc.capsule(0.085, 0.068)
          .setTranslation(0, -0.145, 0)
          .setFriction(0.74)
          .setRestitution(0.05),
        3.2,
        'chest',
        0.24,
        1.1,
      )
      addSpherical(
        zone,
        'chest',
        uId,
        { x: s * rig.armX, y: 0.38, z: 0 },
        { x: 0, y: 0, z: 0 },
        {
          minX: -1.65,
          maxX: 1.15,
          minY: -0.95,
          maxY: 0.95,
          minZ: s < 0 ? -1.45 : -0.45,
          maxZ: s < 0 ? 0.45 : 1.45,
          stiffness: 10,
          damping: 4.5,
        },
      )

      _forearmDir.set(-s * 0.12, -0.125, 0.285).normalize()
      _forearmQuat.setFromUnitVectors(_upAxis, _forearmDir)
      addBone(
        fId,
        rig.forearms[idx],
        R.ColliderDesc.capsule(0.1, 0.058)
          .setTranslation(-s * 0.06, -0.065, 0.145)
          .setRotation({ x: _forearmQuat.x, y: _forearmQuat.y, z: _forearmQuat.z, w: _forearmQuat.w })
          .setFriction(0.78)
          .setRestitution(0.05),
        2.4,
        uId,
        0.24,
        1.0,
      )
      addRevolute(
        `elbow_${zone}`,
        uId,
        fId,
        { x: 0, y: -0.285, z: 0 },
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        -1.25,
        0.72,
        1.8,
      )
    }

    // 4. Legs + Knee-hinged Shins
    const legDefs: readonly [LimbZone, BoneId, BoneId, 0 | 1, -1 | 1][] = [
      ['legR', 'legR', 'shinR', 0, -1],
      ['legL', 'legL', 'shinL', 1, 1],
    ]
    for (const [zone, uId, sId, idx, s] of legDefs) {
      if (anatomy.severed[zone]) continue
      addBone(
        uId,
        rig.legs[idx],
        R.ColliderDesc.capsule(0.13, 0.088)
          .setTranslation(0, -0.225, 0)
          .setFriction(0.78)
          .setRestitution(0.04),
        8.5,
        'pelvis',
        0.28,
        1.25,
      )
      addSpherical(
        zone,
        'pelvis',
        uId,
        { x: s * 0.154, y: -0.043, z: 0 },
        { x: 0, y: 0, z: 0 },
        {
          minX: -1.45,
          maxX: 0.65,
          minY: -0.55,
          maxY: 0.55,
          minZ: s < 0 ? -0.78 : -0.28,
          maxZ: s < 0 ? 0.28 : 0.78,
          stiffness: 12,
          damping: 5.5,
        },
      )

      addBone(
        sId,
        rig.shins[idx],
        R.ColliderDesc.capsule(0.15, 0.078)
          .setTranslation(0, -0.23, 0.025)
          .setFriction(0.86)
          .setRestitution(0.04),
        5.5,
        uId,
        0.28,
        1.2,
      )
      // Realistic human knee hinge: bends ONLY backward (0 -> +2.25 rad), never hyperextends forward!
      addRevolute(
        `knee_${zone}`,
        uId,
        sId,
        { x: 0, y: -0.45, z: 0 },
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        -0.04,
        2.25,
        2.2,
      )
    }

    this.applyDeathMomentum(death)
  }

  private applyDeathMomentum(death: RagdollDeathImpulse) {
    const dir = death.dir.clone()
    if (dir.lengthSq() < 1e-8) dir.set(0, 0, -1)
    else dir.normalize()

    // Scale kinetic punch cleanly by weapon impulse (light 5.56 crumples heavy; .50 / 12ga / slam blasts back!)
    const power = T.MathUtils.clamp(death.impulse, 1.8, 16)
    const heavyLift = power > 5.2 ? Math.min(0.42, (power - 4.5) * 0.055) : 0.04
    const chest = this.bones.get('chest')
    const pelvis = this.bones.get('pelvis')
    const head = this.bones.get('head')

    if (death.zone === 'head') {
      // Crisp cranial snap + upper torso kick; legs buckle underneath!
      if (head) {
        _imp.copy(dir).multiplyScalar(14 + power * 4.2)
        _imp.y += 4 + power * 1.1
        head.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (chest) {
        _imp.copy(dir).multiplyScalar(28 + power * 14.5)
        _imp.y += heavyLift * (22 + power * 5)
        chest.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (pelvis) {
        _imp.copy(dir).multiplyScalar(10 + power * 5.2)
        pelvis.body.applyImpulse(_imp, true)
      }
    } else {
      // Heart / chest core kinetic punch — sends upper torso whipping back while hips lag & knees fold!
      if (chest) {
        _imp.copy(dir).multiplyScalar(36 + power * 18)
        _imp.y += heavyLift * (32 + power * 7)
        chest.body.applyImpulseAtPoint(_imp, death.hitPoint, true)
      }
      if (pelvis) {
        _imp.copy(dir).multiplyScalar(16 + power * 7.8)
        _imp.y += heavyLift * (14 + power * 3)
        pelvis.body.applyImpulse(_imp, true)
      }
    }

    // Subtle organic hip/knee buckle & slight shoulder spin so every kill collapses naturally without spinning like a top
    const twist = (Math.random() - 0.5) * (0.85 + power * 0.12)
    if (chest) chest.body.applyTorqueImpulse({ x: 0, y: twist, z: (Math.random() - 0.5) * 0.65 }, true)
    for (const legId of ['legR', 'legL'] as const) {
      const leg = this.bones.get(legId)
      if (!leg) continue
      // Kick thighs slightly forward-outward relative to impact so knees fold cleanly under weight
      _imp.copy(dir).multiplyScalar(-3.2 - Math.random() * 2.2)
      _imp.x += (legId === 'legR' ? -1 : 1) * (1.2 + Math.random() * 1.5)
      leg.body.applyImpulse(_imp, true)
    }
  }

  /**
   * Apply a localized physical impulse to a ragdoll bone when shot post-mortem!
   */
  applyHitImpulse(zone: HitZone, worldPoint: Vec, dir: Vec, impulse: number) {
    if (this.destroyed) return
    const boneId: BoneId = zone === 'head' ? 'head' : zone === 'vitals' || zone === 'torso' ? 'chest' : zone
    const bone = this.bones.get(boneId) ?? this.bones.get('chest') ?? this.bones.get('pelvis')
    if (!bone) return
    const mag = T.MathUtils.clamp(impulse, 1.5, 16)
    const isCore = bone.id === 'chest' || bone.id === 'pelvis'
    const scale = isCore ? 14 : 5.8
    _imp
      .copy(dir)
      .normalize()
      .multiplyScalar(mag * scale)
    // Lift struck grounded ragdoll bones slightly off the floor so bullets visibly jolt & pop bodies!
    _imp.y = Math.max(mag * (isCore ? 5.0 : 3.0), _imp.y + mag * 3.0)
    bone.body.applyImpulseAtPoint(_imp, worldPoint, true)
    const chest = this.bones.get('chest')
    if (chest && chest !== bone) {
      _imp
        .copy(dir)
        .normalize()
        .multiplyScalar(mag * 3.0)
      _imp.y = Math.max(mag * 3.4, _imp.y + mag * 1.8)
      chest.body.applyImpulse(_imp, true)
    }
    this.settled = false
  }

  /**
   * Launch an entire ragdoll from an AOE blast (Seismic Slam, Arc Nova, melee cleave).
   */
  applyBlastImpulse(origin: Vec, radius: number, power: number) {
    if (this.destroyed) return
    const chest = this.bones.get('chest') ?? this.bones.get('pelvis')
    if (!chest) return
    const cPos = chest.body.translation()
    const dx = cPos.x - origin.x
    const dy = cPos.y - origin.y
    const dz = cPos.z - origin.z
    const dist = Math.hypot(dx, dy, dz)
    if (dist > radius) return
    const falloff = 1 - (dist / radius) * 0.55
    const inv = dist > 1e-4 ? 1 / dist : 0
    for (const bone of this.bones.values()) {
      const m = bone.mass
      _imp.set(dx * inv, Math.max(0.38, dy * inv + 0.45), dz * inv).normalize()
      _imp.multiplyScalar(power * falloff * m * 0.95)
      bone.body.applyImpulse(_imp, true)
    }
    this.settled = false
  }

  /**
   * Dynamically sever a limb (or pop the head) directly off a live physics ragdoll!
   */
  detachPart(zone: LimbZone | 'head') {
    if (this.destroyed) return
    const removeBone = (id: BoneId) => {
      const b = this.bones.get(id)
      if (!b) return
      this.world.removeRigidBody(b.body)
      this.bones.delete(id)
    }
    const removeJoint = (key: string) => {
      const j = this.joints.get(key)
      if (!j) return
      if (j.isValid()) this.world.removeImpulseJoint(j, true)
      this.joints.delete(key)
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
   * Save pre-step bone transforms for smooth high-Hz interpolation. Call right before `world.step()`.
   */
  capturePrevious() {
    if (this.destroyed) return
    for (const bone of this.bones.values()) {
      const t = bone.body.translation()
      const r = bone.body.rotation()
      bone.prevPos.set(t.x, t.y, t.z)
      bone.prevQuat.set(r.x, r.y, r.z, r.w)
    }
  }

  /**
   * Step soft anatomical joint limits, damping, boundary recovery, and impact-thud detection in `worldDt`.
   * Returns impact speed (> 0) on a hard torso ground slam so Sandbox can play a body-thud SFX!
   */
  update(worldDt: number): number {
    if (this.destroyed || worldDt <= 0) return 0
    this.age += worldDt
    this.thudCooldown = Math.max(0, this.thudCooldown - worldDt)

    // Soft anatomical angular limits & joint friction for spherical joints
    for (const lim of this.limits) {
      const p = this.bones.get(lim.parent)
      const c = this.bones.get(lim.child)
      if (!p || !c) continue
      if (p.body.isSleeping() && c.body.isSleeping()) continue

      const pr = p.body.rotation()
      const cr = c.body.rotation()
      _pQuat.set(pr.x, pr.y, pr.z, pr.w)
      _cQuat.set(cr.x, cr.y, cr.z, cr.w)
      _pInvQuat.copy(_pQuat).invert()
      _relQuat.copy(_pInvQuat).multiply(_cQuat)
      if (_relQuat.w < 0) _relQuat.set(-_relQuat.x, -_relQuat.y, -_relQuat.z, -_relQuat.w)

      _euler.setFromQuaternion(_relQuat, 'XYZ')
      const cx = T.MathUtils.clamp(_euler.x, lim.minX, lim.maxX)
      const cy = T.MathUtils.clamp(_euler.y, lim.minY, lim.maxY)
      const cz = T.MathUtils.clamp(_euler.z, lim.minZ, lim.maxZ)
      const ex = _euler.x - cx
      const ey = _euler.y - cy
      const ez = _euler.z - cz

      const pw = p.body.angvel()
      const cw = c.body.angvel()
      _angVelP.set(pw.x, pw.y, pw.z)
      _angVelC.set(cw.x, cw.y, cw.z)
      _relAngVel.copy(_angVelC).sub(_angVelP)

      // Relative angular damping (ligament resistance) + soft angular limit restoration
      const dampGain = Math.min(0.35, lim.damping * worldDt)
      let corrX = -_relAngVel.x * dampGain
      let corrY = -_relAngVel.y * dampGain
      let corrZ = -_relAngVel.z * dampGain

      if (Math.abs(ex) > 1e-3 || Math.abs(ey) > 1e-3 || Math.abs(ez) > 1e-3) {
        _errWorld.set(ex, ey, ez).applyQuaternion(_pQuat)
        const limGain = Math.min(0.45, lim.stiffness * worldDt)
        corrX -= _errWorld.x * limGain * 6
        corrY -= _errWorld.y * limGain * 6
        corrZ -= _errWorld.z * limGain * 6
      }

      const maxCorr = 6.5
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
        c.body.setAngvel(
          { x: cw.x + corrX * shareC, y: cw.y + corrY * shareC, z: cw.z + corrZ * shareC },
          false,
        )
        p.body.setAngvel(
          { x: pw.x - corrX * shareP, y: pw.y - corrY * shareP, z: pw.z - corrZ * shareP },
          false,
        )
      }
    }

    // Clamp out-of-bounds bones safely and detect ground thud + settling
    let thudSpeed = 0
    const chest = this.bones.get('chest')
    if (chest) {
      const ct = chest.body.translation()
      const cv = chest.body.linvel()
      if (
        this.lastChestVy < -2.4 &&
        cv.y > this.lastChestVy * 0.45 &&
        ct.y < 0.72 &&
        this.thudCooldown <= 0
      ) {
        thudSpeed = Math.min(10, Math.abs(this.lastChestVy))
        this.thudCooldown = 0.28
      }
      this.lastChestVy = cv.y

      // Mark settled once torso drops low and slows down
      const speedSq = cv.x * cv.x + cv.y * cv.y + cv.z * cv.z
      if (!this.settled && this.age > 0.32 && ct.y < 0.58 && speedSq < 0.55) {
        this.settled = true
      }
    }

    // Safety recovery if any bone gets blasted out of range bounds or NaN
    for (const bone of this.bones.values()) {
      const t = bone.body.translation()
      if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z)) {
        bone.body.setTranslation({ x: 0, y: 0.4, z: 0 }, true)
        bone.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
        bone.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
        continue
      }
      if (t.y < -3.5 || Math.abs(t.x) > 22.5 || Math.abs(t.z) > 22.5) {
        bone.body.setTranslation(
          {
            x: T.MathUtils.clamp(t.x, -21, 21),
            y: Math.max(0.25, t.y),
            z: T.MathUtils.clamp(t.z, -21, 21),
          },
          true,
        )
        bone.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      }
    }

    return thudSpeed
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

  private applyRelative(childObj: T.Object3D, childId: BoneId, parentId: BoneId, alpha: number) {
    if (!this.sampleBone(childId, alpha, _cPos, _cQuat)) return
    if (!this.sampleBone(parentId, alpha, _pPos, _pQuat)) return
    _pInvQuat.copy(_pQuat).invert()
    childObj.position.copy(_cPos).sub(_pPos).applyQuaternion(_pInvQuat)
    childObj.quaternion.copy(_pInvQuat).multiply(_cQuat)
  }

  /**
   * Synchronize all articulated Three.js rig groups to the live interpolated Rapier ragdoll bodies.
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
    if (this.sampleBone('chest', alpha, _cPos, _cQuat)) {
      rig.body.position.copy(_cPos)
      rig.body.quaternion.copy(_cQuat)
    }
    this.applyRelative(rig.head, 'head', 'chest', alpha)
    this.applyRelative(rig.arms[0], 'armR', 'chest', alpha)
    this.applyRelative(rig.forearms[0], 'forearmR', 'armR', alpha)
    this.applyRelative(rig.arms[1], 'armL', 'chest', alpha)
    this.applyRelative(rig.forearms[1], 'forearmL', 'armL', alpha)

    if (this.sampleBone('legR', alpha, _cPos, _cQuat)) {
      rig.legs[0].position.copy(_cPos)
      rig.legs[0].quaternion.copy(_cQuat)
    }
    this.applyRelative(rig.shins[0], 'shinR', 'legR', alpha)

    if (this.sampleBone('legL', alpha, _cPos, _cQuat)) {
      rig.legs[1].position.copy(_cPos)
      rig.legs[1].quaternion.copy(_cQuat)
    }
    this.applyRelative(rig.shins[1], 'shinL', 'legL', alpha)

    if (updateMatrices) rig.root.updateMatrixWorld(true)
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    for (const j of this.joints.values()) {
      if (j.isValid()) this.world.removeImpulseJoint(j, false)
    }
    this.joints.clear()
    for (const bone of this.bones.values()) {
      this.world.removeRigidBody(bone.body)
    }
    this.bones.clear()
    this.limits.length = 0
  }
}
