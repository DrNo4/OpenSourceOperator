import * as T from 'three'
import type { AnatomyState } from './anatomy'
import { severedLegCount, stanceDrop } from './anatomy'
import type { SoldierRig, SoldierRole } from './soldier'
import type { Vec } from './art'

const THIGH_LEN = 0.45
const SHIN_LEN = 0.464
const PELVIS_BASE_Y = 0.965
const BODY_PELVIS_OFFSET = 0.125 // Exact Rapier spine anchor separation in src/ragdoll.ts
const HIP_PELVIS_OFFSET = -0.043 // Exact Rapier hip anchor separation in src/ragdoll.ts

export type WeaponStance = 'lowReady' | 'sprint' | 'aim' | 'reload' | 'grenade'

export type SoldierLocomotion = {
  // Smoothed horizontal velocity in world space (m/s)
  velX: number
  velZ: number
  speed: number
  // Decoupled lower-body vs upper-body orientation (radians)
  legYaw: number
  aimYaw: number
  aimPitch: number
  headYawOffset: number
  // Acceleration lean (local forward / lateral)
  leanFwd: number
  leanSide: number
  // Distance-driven bipedal gait phase (radians)
  stridePhase: number
  lastStepHalf: number
  // Smooth posture blends (0..1)
  crouch: number // 0 = standing, 1 = deep crouch/tactical kneel (0.42m pelvis drop)
  sprintBlend: number
  aimBlend: number
  reloadBlend: number
  reloadProgress: number // 0..1 across active reload cycle
  grenadePhase: number // -1 idle, 0..1 windup + follow-through
  peekLean: number // -1 (lean left) .. +1 (lean right) around tall cover
  suppressDuck: number // 0..1 quick head/shoulder duck when rounds crack nearby
  // Idle micro-life state
  idleTime: number
  scanAngle: number
  scanTarget: number
  scanTimer: number
  // Foot-pivot animation when turning sharply in place
  pivotStep: number
  // Emitted on ground contact crossing for synced footsteps & dust puffs
  footstep: 'left' | 'right' | null
  lastPosX: number
  lastPosZ: number
  initialized: boolean
}

export type LocomotionInput = {
  dt: number
  worldTime: number
  pos: Vec
  desiredVelX: number
  desiredVelZ: number
  lookTarget: Vec
  hostile: boolean
  sprinting: boolean
  wantCrouch: number // 0..1
  wantPeekLean: number // -1..+1
  reloading: boolean
  reloadProgress: number // 0..1
  grenadeWindup: number // 0..1 while winding up (<0 if none)
  grenadeFollow: number // 0..1 right after release (<0 if none)
  suppressed: number // 0..1 suppression level
  flinchDuck: number // 0..1 transient near-miss duck
  shootKick: number // 0..1 recoil impulse
  role: SoldierRole
  phase: number
  anatomy: AnatomyState
}

export function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2)
  if (r < 0) r += Math.PI * 2
  return r - Math.PI
}

export function dampAngle(current: number, target: number, rate: number, dt: number): number {
  const diff = wrapAngle(target - current)
  return wrapAngle(current + diff * Math.min(1, rate * dt))
}

function damp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * Math.min(1, rate * dt)
}

export function createLocomotion(phase: number): SoldierLocomotion {
  return {
    velX: 0,
    velZ: 0,
    speed: 0,
    legYaw: 0,
    aimYaw: 0,
    aimPitch: 0,
    headYawOffset: 0,
    leanFwd: 0,
    leanSide: 0,
    stridePhase: phase * 0.7,
    lastStepHalf: Math.floor((phase * 0.7) / Math.PI),
    crouch: 0,
    sprintBlend: 0,
    aimBlend: 0,
    reloadBlend: 0,
    reloadProgress: 0,
    grenadePhase: -1,
    peekLean: 0,
    suppressDuck: 0,
    idleTime: phase * 1.3,
    scanAngle: 0,
    scanTarget: 0,
    scanTimer: 1.6 + (phase % 3) * 0.8,
    pivotStep: 0,
    footstep: null,
    lastPosX: 0,
    lastPosZ: 0,
    initialized: false,
  }
}

export function resetLocomotion(loc: SoldierLocomotion, phase: number, initialYaw = 0, x = 0, z = 0) {
  loc.velX = 0
  loc.velZ = 0
  loc.speed = 0
  loc.legYaw = initialYaw
  loc.aimYaw = initialYaw
  loc.aimPitch = 0
  loc.headYawOffset = 0
  loc.leanFwd = 0
  loc.leanSide = 0
  loc.stridePhase = phase * 0.7
  loc.lastStepHalf = Math.floor(loc.stridePhase / Math.PI)
  loc.crouch = 0
  loc.sprintBlend = 0
  loc.aimBlend = 0
  loc.reloadBlend = 0
  loc.reloadProgress = 0
  loc.grenadePhase = -1
  loc.peekLean = 0
  loc.suppressDuck = 0
  loc.idleTime = phase * 1.3
  loc.scanAngle = 0
  loc.scanTarget = 0
  loc.scanTimer = 1.6 + (phase % 3) * 0.8
  loc.pivotStep = 0
  loc.footstep = null
  loc.lastPosX = x
  loc.lastPosZ = z
  loc.initialized = true
}

/**
 * Analytical 2-bone leg IK in sagittal (Z, Y) plane for SoldierRig.
 * Keeps boot soles planted at `footY` (>= 0) with strictly anatomical backward knee flexion (`shinRx >= 0`).
 */
function solveLegIK(hipY: number, footZ: number, footY: number): { thighRx: number; shinRx: number } {
  const dy = Math.max(0.08, hipY - footY)
  const dz = footZ
  const maxReach = THIGH_LEN + SHIN_LEN - 0.004
  const minReach = 0.16
  const d = T.MathUtils.clamp(Math.hypot(dz, dy), minReach, maxReach)

  const cosKnee = T.MathUtils.clamp(
    (THIGH_LEN * THIGH_LEN + SHIN_LEN * SHIN_LEN - d * d) / (2 * THIGH_LEN * SHIN_LEN),
    -1,
    1,
  )
  const kneeBend = T.MathUtils.clamp(Math.PI - Math.acos(cosKnee), 0.02, 2.22)

  const cosHip = T.MathUtils.clamp(
    (THIGH_LEN * THIGH_LEN + d * d - SHIN_LEN * SHIN_LEN) / (2 * THIGH_LEN * d),
    -1,
    1,
  )
  const hipOffset = Math.acos(cosHip)
  const targetAngle = Math.atan2(dz, dy)
  // Negative X rotation swings thigh forward (+Z) in SoldierRig
  const thighRx = T.MathUtils.clamp(-(targetAngle + hipOffset), -1.78, 0.95)
  return { thighRx, shinRx: kneeBend }
}

/**
 * Update kinematic locomotion state (velocity inertia, decoupled lower/upper facing,
 * distance-driven stride phase, and smooth posture blends).
 */
export function updateLocomotion(loc: SoldierLocomotion, inp: LocomotionInput) {
  const dt = Math.max(0, inp.dt)
  loc.footstep = null
  if (dt <= 0) return

  const dxLook = inp.lookTarget.x - inp.pos.x
  const dzLook = inp.lookTarget.z - inp.pos.z
  const horizLook = Math.hypot(dxLook, dzLook)
  const targetAimYaw = horizLook > 1e-4 ? Math.atan2(dxLook, dzLook) : loc.aimYaw
  const eyeY = inp.pos.y + 0.56 - stanceDrop(inp.anatomy) - loc.crouch * 0.42
  const targetAimPitch =
    horizLook > 0.35 ? T.MathUtils.clamp(Math.atan2(inp.lookTarget.y - eyeY, horizLook), -0.62, 0.68) : 0

  // Detect instant setup teleport (e.g. test positioning or respawn) and snap orientation cleanly
  const teleportSq =
    (inp.pos.x - loc.lastPosX) * (inp.pos.x - loc.lastPosX) +
    (inp.pos.z - loc.lastPosZ) * (inp.pos.z - loc.lastPosZ)
  if (!loc.initialized || teleportSq > 1.0) {
    loc.initialized = true
    loc.legYaw = targetAimYaw
    loc.aimYaw = targetAimYaw
    loc.aimPitch = inp.hostile ? targetAimPitch : 0
    loc.velX = 0
    loc.velZ = 0
    loc.speed = 0
    loc.leanFwd = 0
    loc.leanSide = 0
  }
  loc.lastPosX = inp.pos.x
  loc.lastPosZ = inp.pos.z

  // Smooth horizontal acceleration & deceleration (role-weighted inertia: Heavy feels weighty, Recon agile!)
  const desiredSpeed = Math.hypot(inp.desiredVelX, inp.desiredVelZ)
  const roleAccelMul = inp.role === 'heavy' ? 0.78 : inp.role === 'recon' ? 1.18 : 1
  const accelRate = (desiredSpeed > loc.speed ? 11.5 : 14.0) * roleAccelMul
  const prevVx = loc.velX
  const prevVz = loc.velZ
  loc.velX = damp(loc.velX, inp.desiredVelX, accelRate, dt)
  loc.velZ = damp(loc.velZ, inp.desiredVelZ, accelRate, dt)
  loc.speed = Math.hypot(loc.velX, loc.velZ)

  // Compute acceleration lean in local lower-body coordinates
  const ax = (loc.velX - prevVx) / Math.max(1e-3, dt)
  const az = (loc.velZ - prevVz) / Math.max(1e-3, dt)
  const cosL = Math.cos(loc.legYaw)
  const sinL = Math.sin(loc.legYaw)
  const localAx = ax * cosL - az * sinL
  const localAz = ax * sinL + az * cosL
  loc.leanFwd = damp(loc.leanFwd, T.MathUtils.clamp(localAz * 0.014, -0.14, 0.16), 9, dt)
  loc.leanSide = damp(loc.leanSide, T.MathUtils.clamp(localAx * 0.016, -0.14, 0.14), 9, dt)

  // Smooth upper-body aim tracking (head leads slightly; snappier when actively engaging)
  const aimTurnRate = inp.hostile ? 11.5 : 14.0
  const prevAimYaw = loc.aimYaw
  loc.aimYaw = dampAngle(loc.aimYaw, targetAimYaw, aimTurnRate, dt)
  const yawErr = wrapAngle(targetAimYaw - loc.aimYaw)
  loc.headYawOffset = damp(loc.headYawOffset, T.MathUtils.clamp(yawErr * 0.55, -0.35, 0.35), 14, dt)
  loc.aimPitch = damp(loc.aimPitch, inp.hostile ? targetAimPitch : 0, 9.5, dt)

  // Decoupled lower-body facing:
  // - Sprinting / moving fast -> legs orient cleanly into travel direction!
  // - Combat walk / strafing -> pelvis quarters naturally toward travel without moonwalking!
  // - Stationary combat -> slight bladed rifleman stance (~14° right-foot-back when armed)
  const sprintingNow = inp.sprinting && loc.speed > 1.85 && severedLegCount(inp.anatomy) === 0
  let desiredLegYaw = loc.aimYaw
  if (loc.speed > 0.35) {
    const moveYaw = Math.atan2(loc.velX, loc.velZ)
    const moveRel = wrapAngle(moveYaw - loc.aimYaw)
    if (sprintingNow) {
      desiredLegYaw = moveYaw
    } else if (Math.abs(moveRel) <= Math.PI * 0.58) {
      // Moving forward or diagonally forward: quarter hips partway toward travel
      desiredLegYaw = wrapAngle(loc.aimYaw + moveRel * 0.52)
    } else {
      // Backpedaling or retreating diagonally: keep hips angled ~38 deg so legs step backward naturally
      const backRel = wrapAngle(moveRel - Math.sign(moveRel || 1) * Math.PI)
      desiredLegYaw = wrapAngle(loc.aimYaw + T.MathUtils.clamp(backRel * 0.45, -0.58, 0.58))
    }
  } else if (inp.hostile && inp.anatomy.weaponHeld) {
    // Bladed shooting stance (left shoulder slightly forward, right hip slightly back)
    desiredLegYaw = wrapAngle(loc.aimYaw - (inp.role === 'marksman' ? 0.26 : 0.22))
  }

  // Foot-pivot reflex when standing still and twisting torso past ~35 deg
  const twistNow = Math.abs(wrapAngle(loc.aimYaw - loc.legYaw))
  const turnSpeed = sprintingNow ? 10.5 : loc.speed > 0.35 ? 8.5 : twistNow > 0.58 ? 9.5 : 5.2
  const legBefore = loc.legYaw
  loc.legYaw = dampAngle(loc.legYaw, desiredLegYaw, turnSpeed, dt)
  if (loc.speed <= 0.35 && Math.abs(wrapAngle(loc.legYaw - legBefore)) / dt > 0.9) {
    loc.pivotStep = Math.min(1, loc.pivotStep + dt * 6)
  } else {
    loc.pivotStep = Math.max(0, loc.pivotStep - dt * 5)
  }

  // Prevent passive idle drift from twisting excessively away from targetAimYaw
  if (!inp.hostile && Math.abs(wrapAngle(loc.aimYaw - prevAimYaw)) < 0.01) {
    loc.legYaw = dampAngle(loc.legYaw, loc.aimYaw, 10, dt)
  }

  // Distance-driven stride phase (never skates, naturally slows in Bullet Time!)
  const legsLost = severedLegCount(inp.anatomy)
  if (loc.speed > 0.12 && legsLost < 2) {
    const roleStrideMul = inp.role === 'heavy' ? 0.92 : inp.role === 'recon' ? 1.08 : 1
    const strideLen =
      (sprintingNow ? 1.05 : loc.crouch > 0.35 ? 0.54 : legsLost === 1 ? 0.5 : 0.78) * roleStrideMul
    const freqScale = Math.PI / strideLen
    loc.stridePhase += loc.speed * dt * freqScale
    const half = Math.floor(loc.stridePhase / Math.PI)
    if (half !== loc.lastStepHalf) {
      loc.lastStepHalf = half
      loc.footstep = half % 2 === 0 ? 'right' : 'left'
    }
  } else if (loc.pivotStep > 0.15 && legsLost === 0) {
    loc.stridePhase += dt * 7.5
  }

  // Smooth posture & action blends
  const targetCrouch = legsLost === 0 ? T.MathUtils.clamp(inp.wantCrouch, 0, 1) : 0
  loc.crouch = damp(loc.crouch, targetCrouch, 8.5, dt)
  loc.sprintBlend = damp(loc.sprintBlend, sprintingNow ? 1 : 0, 9.5, dt)
  const wantAim =
    inp.hostile && !sprintingNow && !inp.reloading && inp.grenadeWindup < 0 && inp.anatomy.weaponHeld ? 1 : 0
  loc.aimBlend = damp(loc.aimBlend, wantAim, 10.5, dt)
  loc.reloadBlend = damp(loc.reloadBlend, inp.reloading ? 1 : 0, 11, dt)
  loc.reloadProgress = inp.reloadProgress
  if (inp.grenadeWindup >= 0) {
    loc.grenadePhase = inp.grenadeWindup * 0.55
  } else if (inp.grenadeFollow >= 0) {
    loc.grenadePhase = 0.55 + inp.grenadeFollow * 0.45
  } else {
    loc.grenadePhase = -1
  }
  loc.peekLean = damp(loc.peekLean, T.MathUtils.clamp(inp.wantPeekLean, -1, 1), 9.5, dt)
  loc.suppressDuck = damp(
    loc.suppressDuck,
    T.MathUtils.clamp(inp.flinchDuck + inp.suppressed * 0.38, 0, 1),
    12,
    dt,
  )

  // Subtle living idle breathing & head scan (kept tight & anatomically centered in passive mode)
  loc.idleTime += dt
  if (!inp.hostile && loc.speed < 0.15) {
    loc.scanTimer -= dt
    if (loc.scanTimer <= 0) {
      loc.scanTimer = 2.4 + (Math.sin(loc.idleTime * 1.7 + inp.phase) + 1) * 0.5 * 2.2
      // Subtle ±5 deg alert glance so passive soldiers feel alive without drifting head hitboxes
      loc.scanTarget = Math.sin(loc.idleTime * 2.3 + inp.phase) * 0.085
    }
    loc.scanAngle = damp(loc.scanAngle, loc.scanTarget, 3.2, dt)
  } else {
    loc.scanAngle = damp(loc.scanAngle, 0, 8, dt)
  }
}

/**
 * Apply the full biomechanical procedural pose across all 11 SoldierRig joints.
 * Maintains exact Rapier ragdoll anchor offsets (`body = pelvis + 0.125`, `legs = pelvis - 0.043`)
 * so dying in ANY pose (sprinting, kneeling, corner-leaning, reloading, throwing) transitions seamlessly!
 */
export function applySoldierPose(
  rig: SoldierRig,
  loc: SoldierLocomotion,
  anatomy: AnatomyState,
  pos: Vec,
  opts: {
    hostile: boolean
    shootKick: number
    time: number
    phase: number
    updateMatrices?: boolean
  },
) {
  const legsLost = severedLegCount(anatomy)
  const severDrop = stanceDrop(anatomy)
  const crouchDrop = legsLost === 0 ? loc.crouch * 0.42 : 0
  const moveFactor = T.MathUtils.clamp(loc.speed / 2.2, 0, 1)
  const sprint = loc.sprintBlend
  const aim = loc.aimBlend
  const reload = loc.reloadBlend
  const stag = Math.min(1, anatomy.stagger * 3.0)
  const jitter = anatomy.electrified > 0 ? Math.sin(opts.time * 75 + opts.phase) * 0.12 : 0

  // Local velocity components in lower-body frame
  const cosL = Math.cos(loc.legYaw)
  const sinL = Math.sin(loc.legYaw)
  const localFwd = loc.velX * sinL + loc.velZ * cosL
  const localSide = loc.velX * cosL - loc.velZ * sinL
  const backpedal = localFwd < -0.25 ? 1 : 0
  const strafeAmt = loc.speed > 0.2 ? T.MathUtils.clamp(Math.abs(localSide) / (loc.speed + 0.01), 0, 1) : 0

  // Root sits on floor with ONLY leg-sever stance drop (never pushes intact boots below floor!)
  rig.root.position.set(pos.x, pos.y - 0.99 - severDrop, pos.z)
  const legTilt =
    anatomy.severed.legR && !anatomy.severed.legL
      ? -0.18
      : anatomy.severed.legL && !anatomy.severed.legR
        ? 0.18
        : 0
  rig.root.rotation.set(0, loc.legYaw, legTilt)

  // Pelvis vertical bounce (twice per stride cycle) + lateral weight shift + crouch lowering
  const phase = loc.stridePhase
  const bobAmp =
    legsLost === 0 ? (sprint > 0.3 ? 0.044 : 0.022) * moveFactor * (1 - loc.crouch * 0.55) : 0.03 * moveFactor
  const strideBob = Math.abs(Math.sin(phase)) * bobAmp - bobAmp * 0.35
  const hipSwayX =
    legsLost === 0
      ? Math.cos(phase) * 0.024 * moveFactor + (1 - moveFactor) * Math.sin(loc.idleTime * 1.15) * 0.008
      : 0
  const pelvisYaw = legsLost === 0 ? Math.sin(phase) * (0.09 + sprint * 0.06) * moveFactor : 0
  const pelvisRoll = legsLost === 0 ? Math.cos(phase) * 0.045 * moveFactor : 0
  const pelvisY = PELVIS_BASE_Y - crouchDrop + strideBob - loc.suppressDuck * 0.075
  const peekShiftX = -loc.peekLean * 0.14

  rig.pelvis.position.set(hipSwayX + peekShiftX, pelvisY, 0)
  rig.pelvis.rotation.set(loc.crouch * 0.12 + sprint * 0.08, pelvisYaw, pelvisRoll + loc.peekLean * 0.08)

  // Exact Rapier-consistent body mount right above pelvis (+0.125m, zero horizontal shear!) + subtle breathing
  const breath = Math.sin(loc.idleTime * 2.1 + opts.phase) * 0.005 * (1 - moveFactor * 0.6)
  rig.body.position.set(rig.pelvis.position.x, pelvisY + BODY_PELVIS_OFFSET + breath, 0)

  // Upper torso twist toward aimYaw (anatomically clamped) + counter-rotation + sprint/crouch/peek pitch & roll
  const rawTorsoYaw = wrapAngle(loc.aimYaw - loc.legYaw)
  const torsoYaw = T.MathUtils.clamp(rawTorsoYaw, -0.92, 0.92)
  const counterYaw = -pelvisYaw * 0.85
  const pitchBase =
    (severDrop > 0.6 ? 0.22 : 0) +
    sprint * 0.25 +
    loc.crouch * 0.24 +
    loc.suppressDuck * 0.18 +
    loc.leanFwd +
    (aim > 0.1 ? -loc.aimPitch * 0.42 * aim : 0)
  const recoilTorso = -opts.shootKick * 0.045

  // Grenade throw torso coil (windup twists right/back, release whips left/forward)
  let grenadeTorsoY = 0
  let grenadeTorsoX = 0
  if (loc.grenadePhase >= 0) {
    if (loc.grenadePhase < 0.55) {
      const t = loc.grenadePhase / 0.55
      grenadeTorsoY = t * 0.52
      grenadeTorsoX = -t * 0.16
    } else {
      const t = (loc.grenadePhase - 0.55) / 0.45
      const whip = Math.sin(t * Math.PI)
      grenadeTorsoY = (1 - t) * 0.52 - whip * 0.58
      grenadeTorsoX = whip * 0.24
    }
  }

  rig.body.rotation.set(
    pitchBase - stag * 0.42 + recoilTorso + grenadeTorsoX + jitter,
    torsoYaw * 0.82 + counterYaw + anatomy.torsoTwist * 0.55 + grenadeTorsoY,
    loc.peekLean * 0.28 + loc.leanSide + stag * anatomy.staggerDir.x * 0.35 + jitter * 0.8,
  )

  // Head: finishes remaining aim yaw, tracks vertical aim pitch, cheek-weld tilt when aiming, subtle idle scan
  const headRemainYaw = T.MathUtils.clamp(rawTorsoYaw - torsoYaw * 0.82, -0.45, 0.45)
  const cheekTilt = aim * (1 - reload) * -0.095
  rig.head.position.set(0, 0.5, 0)
  rig.head.rotation.set(
    -loc.aimPitch * 0.58 * (0.35 + aim * 0.65) + loc.suppressDuck * 0.16 - sprint * 0.14 + anatomy.headSnap.x,
    headRemainYaw + loc.headYawOffset + loc.scanAngle - grenadeTorsoY * 0.45 + anatomy.headSnap.y,
    cheekTilt - loc.peekLean * 0.12 + anatomy.headSnap.z,
  )

  // --- LEGS: GROUNDED 2-BONE ANALYTICAL IK ---
  const hipY = pelvisY + HIP_PELVIS_OFFSET
  const kneelMode = loc.crouch > 0.22 && moveFactor < 0.28 && legsLost === 0
  const strideDir = backpedal ? -1 : 1
  const baseStrideLen = sprint > 0.35 ? 0.88 : loc.crouch > 0.35 ? 0.38 : strafeAmt > 0.6 ? 0.34 : 0.62
  const strideLen = baseStrideLen * moveFactor
  const stepLift = (sprint > 0.35 ? 0.2 : loc.crouch > 0.35 ? 0.08 : 0.11) * moveFactor

  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? -1 : 1 // 0 = right (-X), 1 = left (+X)
    const leg = rig.legs[i]
    const shin = rig.shins[i]
    leg.position.set(rig.pelvis.position.x + s * 0.154, hipY, 0)
    shin.position.set(0, -THIGH_LEN, 0)

    if (legsLost === 0) {
      // Right leg leads at phase, left leg offset by PI
      const p = i === 0 ? phase : phase + Math.PI
      const swingSin = Math.sin(p)
      const strideCos = Math.cos(p)

      let footZ = strideCos * strideLen * 0.5 * strideDir
      let footY = swingSin > 0 ? swingSin * stepLift + 0.01 : 0.01

      // Tactical asymmetric kneel when stationary in cover or bracing Marksman shot!
      if (kneelMode) {
        const k = loc.crouch
        // Left foot planted forward supporting weight, right knee dropped back toward the sand
        footZ = i === 1 ? 0.19 * k : -0.27 * k
        footY = i === 1 ? 0.01 : 0.025
      } else if (moveFactor < 0.1 && opts.hostile) {
        // Subtle athletic combat stance width (left foot slightly forward, right slightly back)
        footZ = i === 1 ? 0.07 : -0.07
      } else if (loc.pivotStep > 0.1 && moveFactor < 0.15) {
        // Small foot lift during in-place pivot turn
        footY = Math.max(0.01, Math.sin(p) * 0.07 * loc.pivotStep)
      }

      const ik = solveLegIK(hipY, footZ, footY)
      const strafeSplay =
        strafeAmt > 0.25 && moveFactor > 0.15 ? Math.sin(p) * 0.18 * strafeAmt * Math.sign(localSide || 1) : 0
      const stanceWiden = loc.crouch * 0.065 + (opts.hostile ? 0.025 : 0)
      leg.rotation.set(ik.thighRx - anatomy.legBuckle[i] * 0.45, 0, s * (0.085 + stanceWiden) + strafeSplay)
      shin.rotation.set(ik.shinRx + anatomy.legBuckle[i] * 0.55, 0, 0)
    } else if (legsLost === 1) {
      // One-legged resilient kneel/limp cadence using grounded 2-bone IK so the intact boot stays on the floor
      // instead of embedding below ground when stanceDrop lowers the root by 0.42m!
      const footZ = 0.08 + Math.cos(phase * 1.15) * 0.16 * moveFactor
      const footY = 0.02 + Math.max(0, Math.sin(phase * 1.15)) * 0.08 * moveFactor
      const ik = solveLegIK(Math.max(0.24, hipY - severDrop), footZ, footY)
      leg.rotation.set(ik.thighRx - anatomy.legBuckle[i] * 0.35, 0, s * 0.12)
      shin.rotation.set(Math.min(2.28, ik.shinRx + anatomy.legBuckle[i] * 0.4), 0, 0)
    } else {
      leg.rotation.set(0, 0, s * 0.085)
      shin.rotation.set(0, 0, 0)
    }
  }

  // --- UPPER BODY: WEAPON MOUNT, ARMS & ELBOW-HINGED FOREARMS ---
  const kick = opts.shootKick
  const oneHanded = anatomy.severed.armR
  const weaponBobY = Math.sin(phase * 2) * 0.012 * moveFactor * (1 - aim * 0.55)
  const weaponBobX = Math.cos(phase) * 0.016 * moveFactor * (1 - aim * 0.6)

  // Compute weaponMount pose blended smoothly across lowReady -> aim -> sprint -> reload -> grenade
  // Base low-ready pose
  let wx = -0.06 + weaponBobX
  let wy = 0.13 + weaponBobY
  let wz = 0.29
  let wrx = 0.2
  let wry = 0.48
  let wrz = -0.14

  // Blend toward shouldered combat aim
  if (aim > 0.001) {
    const aimPitchGun = -loc.aimPitch * 0.62
    wx = T.MathUtils.lerp(wx, -0.175 + weaponBobX * 0.4, aim)
    wy = T.MathUtils.lerp(wy, 0.275 + weaponBobY * 0.35 - loc.aimPitch * 0.06, aim)
    wz = T.MathUtils.lerp(wz, 0.37 - kick * 0.055, aim)
    wrx = T.MathUtils.lerp(wrx, aimPitchGun - kick * 0.19, aim)
    wry = T.MathUtils.lerp(wry, -0.06, aim)
    wrz = T.MathUtils.lerp(wrz, loc.peekLean * 0.14, aim)
  }

  // Blend toward diagonal tactical sprint-carry across chest (muzzle safe down-left)
  if (sprint > 0.001) {
    const pump = Math.sin(phase) * 0.05
    wx = T.MathUtils.lerp(wx, -0.02 + pump * 0.4, sprint)
    wy = T.MathUtils.lerp(wy, 0.11 + Math.abs(pump) * 0.35, sprint)
    wz = T.MathUtils.lerp(wz, 0.27, sprint)
    wrx = T.MathUtils.lerp(wrx, 0.42 + pump * 0.4, sprint)
    wry = T.MathUtils.lerp(wry, 0.86, sprint)
    wrz = T.MathUtils.lerp(wrz, -0.32, sprint)
  }

  // Blend toward tactical magazine reload (cant rifle left so magwell is accessible)
  if (reload > 0.001) {
    const seatSnap =
      loc.reloadProgress > 0.58 && loc.reloadProgress < 0.72
        ? Math.sin(((loc.reloadProgress - 0.58) / 0.14) * Math.PI) * 0.06
        : 0
    wx = T.MathUtils.lerp(wx, -0.08, reload)
    wy = T.MathUtils.lerp(wy, 0.18 + seatSnap, reload)
    wz = T.MathUtils.lerp(wz, 0.31, reload)
    wrx = T.MathUtils.lerp(wrx, -0.24 - seatSnap * 1.4, reload)
    wry = T.MathUtils.lerp(wry, 0.56, reload)
    wrz = T.MathUtils.lerp(wrz, -0.62, reload)
  }

  // Lower rifle slightly while left arm throws a grenade
  if (loc.grenadePhase >= 0) {
    wx = T.MathUtils.lerp(wx, -0.14, 0.7)
    wy = T.MathUtils.lerp(wy, 0.11, 0.7)
    wrx = T.MathUtils.lerp(wrx, 0.48, 0.7)
    wry = T.MathUtils.lerp(wry, 0.32, 0.7)
  }

  rig.weaponMount.position.set(wx, wy, wz)
  rig.weaponMount.rotation.set(wrx, wry, wrz)

  // Right arm (arms[0], rifle pistol grip / trigger hand) & right forearm (pre-angled forward in SoldierRig!)
  let rArmX = -0.24
  let rArmY = 0
  let rArmZ = 0
  let rForeX = -0.02

  if (aim > 0.001) {
    rArmX = T.MathUtils.lerp(rArmX, -0.48 - loc.aimPitch * 0.52 - kick * 0.14, aim)
    rArmY = T.MathUtils.lerp(rArmY, 0.2, aim)
    rArmZ = T.MathUtils.lerp(rArmZ, -0.08, aim)
    rForeX = T.MathUtils.lerp(rForeX, -0.18 - kick * 0.1, aim)
  }
  if (sprint > 0.001) {
    const armPump = Math.sin(phase) * 0.28
    rArmX = T.MathUtils.lerp(rArmX, -0.34 + armPump * 0.45, sprint)
    rArmY = T.MathUtils.lerp(rArmY, 0.22, sprint)
    rForeX = T.MathUtils.lerp(rForeX, -0.12, sprint)
  }
  if (reload > 0.001) {
    rArmX = T.MathUtils.lerp(rArmX, -0.44, reload)
    rArmY = T.MathUtils.lerp(rArmY, 0.26, reload)
    rForeX = T.MathUtils.lerp(rForeX, -0.14, reload)
  }
  if (loc.grenadePhase >= 0) {
    rArmX = -0.22
    rForeX = 0.04
  }

  rig.arms[0].position.set(-rig.armX, 0.38, 0)
  rig.arms[0].rotation.set(rArmX + anatomy.armKick[0] * 0.65, rArmY, rArmZ)
  rig.forearms[0].position.set(0, -0.285, 0)
  rig.forearms[0].rotation.set(rForeX, 0, 0)

  // Left arm (arms[1], rifle handguard / backup sidearm / reload hand / grenade throwing arm!)
  let lArmX = -0.22
  let lArmY = 0
  let lArmZ = 0
  let lForeX = -0.02

  if (oneHanded && opts.hostile) {
    // Missing right arm -> raise arm and counter-level forearm so backup pistol aims dead-level at target!
    lArmX = -0.76 - loc.aimPitch * 0.55 - kick * 0.16
    lArmY = -0.22
    lForeX = 0.64 - loc.aimPitch * 0.2
  } else {
    if (aim > 0.001) {
      lArmX = T.MathUtils.lerp(lArmX, -0.56 - loc.aimPitch * 0.48 - kick * 0.1, aim)
      lArmY = T.MathUtils.lerp(lArmY, -0.46, aim)
      lArmZ = T.MathUtils.lerp(lArmZ, 0.08, aim)
      lForeX = T.MathUtils.lerp(lForeX, -0.14 - kick * 0.08, aim)
    }
    if (sprint > 0.001) {
      const armPump = -Math.sin(phase) * 0.28
      lArmX = T.MathUtils.lerp(lArmX, -0.42 + armPump * 0.35, sprint)
      lArmY = T.MathUtils.lerp(lArmY, -0.44, sprint)
      lForeX = T.MathUtils.lerp(lForeX, -0.18, sprint)
    }
    if (reload > 0.001) {
      // 3-stage reload choreography: reach chest/belt pouch (0..0.38) -> lift & seat mag (0.38..0.72) -> return (0.72..1.0)
      const rp = loc.reloadProgress
      let tgtX = -0.36
      let tgtY = -0.42
      let tgtFore = -0.1
      if (rp < 0.38) {
        const t = rp / 0.38
        tgtX = T.MathUtils.lerp(-0.52, -0.08, t)
        tgtY = T.MathUtils.lerp(-0.42, -0.58, t)
        tgtFore = T.MathUtils.lerp(-0.14, 0.18, t)
      } else if (rp < 0.72) {
        const t = (rp - 0.38) / 0.34
        tgtX = T.MathUtils.lerp(-0.08, -0.48, t)
        tgtY = T.MathUtils.lerp(-0.58, -0.4, t)
        tgtFore = T.MathUtils.lerp(0.18, -0.22, t)
      } else {
        const t = (rp - 0.72) / 0.28
        tgtX = T.MathUtils.lerp(-0.48, -0.56, t)
        tgtY = T.MathUtils.lerp(-0.4, -0.46, t)
        tgtFore = T.MathUtils.lerp(-0.22, -0.14, t)
      }
      lArmX = T.MathUtils.lerp(lArmX, tgtX, reload)
      lArmY = T.MathUtils.lerp(lArmY, tgtY, reload)
      lForeX = T.MathUtils.lerp(lForeX, tgtFore, reload)
    }
    if (loc.grenadePhase >= 0) {
      // Overhand frag throw: cock arm high & back (0..0.55), then whip forward past shoulder (0.55..1.0)!
      if (loc.grenadePhase < 0.55) {
        const t = loc.grenadePhase / 0.55
        lArmX = T.MathUtils.lerp(-0.45, -2.45, t)
        lArmY = T.MathUtils.lerp(-0.12, 0.32, t)
        lArmZ = T.MathUtils.lerp(0, 0.34, t)
        lForeX = T.MathUtils.lerp(-0.1, -0.45, t)
      } else {
        const t = (loc.grenadePhase - 0.55) / 0.45
        const whip = Math.min(1, t * 1.4)
        lArmX = T.MathUtils.lerp(-2.45, -0.3, whip)
        lArmY = T.MathUtils.lerp(0.32, -0.42, whip)
        lArmZ = T.MathUtils.lerp(0.34, -0.08, whip)
        lForeX = T.MathUtils.lerp(-0.45, 0.12, whip)
      }
    }
  }

  rig.arms[1].position.set(rig.armX, 0.38, 0)
  rig.arms[1].rotation.set(lArmX + anatomy.armKick[1] * 0.65, lArmY, lArmZ)
  rig.forearms[1].position.set(0, -0.285, 0)
  rig.forearms[1].rotation.set(lForeX, 0, 0)

  if (opts.updateMatrices) rig.root.updateMatrixWorld(true)
}
