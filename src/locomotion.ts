import * as T from 'three'
import type { AnatomyState } from './anatomy'
import { crippleMode, fracturedLegCount, isDowned, severedArmCount, severedLegCount } from './anatomy'
import type { SoldierRig, SoldierRole } from './soldier'
import { V, type Vec } from './art'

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
  // Grounded crippled / floor-fighting kinematic state
  downedBlend: number // 0 = upright, 1 = fully collapsed onto floor
  downedVel: number // Gravity-driven collapse rate during knockdown
  downedBounce: number // Brief impact compression on floor slam (decays 1 -> 0)
  downedImpact: boolean // True on the single tick the downed soldier slams into the floor
  fallToProne: boolean // false = landed seated hip-brace (front 1-leg hit), true = prone belly-down
  proneBlend: number // 0 = seated hip-brace tripod, 1 = belly-down prone / crawl
  crawlPhase: number // Distance-driven arm-pull / frog-kick crawl cycle (radians)
  lastCrawlHalf: number
  crawlStep: 'left' | 'right' | 'heave' | null // Emitted per crawl stroke for drag audio, dust & smears
  crawlMoveBlend: number // 0 = propped prone aiming, 1 = actively hauling/crawling
  lungePhase: number // 0..1 transient headbutt/ram/floor-snap melee lunge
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
    downedBlend: 0,
    downedVel: 0,
    downedBounce: 0,
    downedImpact: false,
    fallToProne: false,
    proneBlend: 0,
    crawlPhase: phase * 0.5,
    lastCrawlHalf: Math.floor((phase * 0.5) / Math.PI),
    crawlStep: null,
    crawlMoveBlend: 0,
    lungePhase: 0,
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
  loc.downedBlend = 0
  loc.downedVel = 0
  loc.downedBounce = 0
  loc.downedImpact = false
  loc.fallToProne = false
  loc.proneBlend = 0
  loc.crawlPhase = phase * 0.5
  loc.lastCrawlHalf = Math.floor(loc.crawlPhase / Math.PI)
  loc.crawlStep = null
  loc.crawlMoveBlend = 0
  loc.lungePhase = 0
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

const _ikOut = { thighRx: 0, shinRx: 0 }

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
  _ikOut.thighRx = T.MathUtils.clamp(-(targetAngle + hipOffset), -1.78, 0.95)
  _ikOut.shinRx = kneeBend
  return _ikOut
}

/**
 * Compute live eye-height drop (meters below upright standing eye level) matching the current smooth pose.
 */
export function currentEyeDrop(loc: SoldierLocomotion, anatomy: AnatomyState): number {
  if (loc.downedBlend > 0.01) {
    const downedDrop = T.MathUtils.lerp(0.68, 1.0, loc.proneBlend)
    return T.MathUtils.lerp(loc.crouch * 0.42, downedDrop, loc.downedBlend)
  }
  const limpDrop = crippleMode(anatomy) === 'limp' ? 0.09 : 0
  return loc.crouch * 0.42 + limpDrop
}

/**
 * Update kinematic locomotion state (velocity inertia, decoupled lower/upper facing,
 * distance-driven stride & crawl phases, knockdown collapse physics, and smooth posture blends).
 */
export function updateLocomotion(loc: SoldierLocomotion, inp: LocomotionInput) {
  loc.footstep = null
  loc.crawlStep = null
  loc.downedImpact = false
  if (!Number.isFinite(inp.dt) || inp.dt <= 0) return
  const dt = inp.dt
  if (!Number.isFinite(inp.pos.x + inp.pos.y + inp.pos.z)) {
    if (!Number.isFinite(loc.velX)) loc.velX = 0
    if (!Number.isFinite(loc.velZ)) loc.velZ = 0
    if (!Number.isFinite(loc.speed)) loc.speed = 0
    return
  }

  const statePoisoned = !Number.isFinite(
    loc.velX +
      loc.velZ +
      loc.speed +
      loc.legYaw +
      loc.aimYaw +
      loc.aimPitch +
      loc.headYawOffset +
      loc.leanFwd +
      loc.leanSide +
      loc.lastPosX +
      loc.lastPosZ +
      loc.crouch +
      loc.downedBlend +
      loc.downedVel +
      loc.downedBounce +
      loc.proneBlend +
      loc.crawlMoveBlend +
      loc.sprintBlend +
      loc.aimBlend +
      loc.reloadBlend +
      loc.peekLean +
      loc.suppressDuck +
      loc.stridePhase +
      loc.crawlPhase +
      loc.idleTime +
      loc.scanAngle +
      loc.scanTarget +
      loc.scanTimer +
      loc.pivotStep +
      loc.lungePhase,
  )
  if (statePoisoned) {
    loc.headYawOffset = 0
    loc.crouch = 0
    loc.downedBlend = 0
    loc.downedVel = 0
    loc.downedBounce = 0
    loc.proneBlend = 0
    loc.crawlMoveBlend = 0
    loc.sprintBlend = 0
    loc.aimBlend = 0
    loc.reloadBlend = 0
    loc.peekLean = 0
    loc.suppressDuck = 0
    loc.stridePhase = 0
    loc.lastStepHalf = 0
    loc.crawlPhase = 0
    loc.lastCrawlHalf = 0
    loc.idleTime = 0
    loc.scanAngle = 0
    loc.scanTarget = 0
    loc.scanTimer = 0
    loc.pivotStep = 0
    loc.lungePhase = 0
  }

  const a = inp.anatomy
  const legsLost = severedLegCount(a)
  const fracLegs = fracturedLegCount(a)
  const armsLost = severedArmCount(a)
  const downed = isDowned(a)
  const limping = !downed && fracLegs === 1

  const fallbackYaw = Number.isFinite(loc.aimYaw) ? loc.aimYaw : 0
  const lookFinite = Number.isFinite(inp.lookTarget.x + inp.lookTarget.y + inp.lookTarget.z)
  const dxLook = lookFinite ? inp.lookTarget.x - inp.pos.x : 0
  const dzLook = lookFinite ? inp.lookTarget.z - inp.pos.z : 0
  const horizLook = Math.hypot(dxLook, dzLook)
  const targetAimYaw = horizLook > 1e-4 ? Math.atan2(dxLook, dzLook) : fallbackYaw
  const eyeY = inp.pos.y + 0.56 - currentEyeDrop(loc, a)
  const targetAimPitch =
    lookFinite && horizLook > 0.35
      ? T.MathUtils.clamp(Math.atan2(inp.lookTarget.y - eyeY, horizLook), -0.62, 1.12)
      : 0

  // Detect instant setup teleport (e.g. test positioning or respawn) and snap orientation cleanly
  const teleportSq =
    (inp.pos.x - loc.lastPosX) * (inp.pos.x - loc.lastPosX) +
    (inp.pos.z - loc.lastPosZ) * (inp.pos.z - loc.lastPosZ)
  if (!loc.initialized || !(teleportSq <= 1.0) || statePoisoned) {
    loc.initialized = true
    loc.legYaw = targetAimYaw
    loc.aimYaw = targetAimYaw
    loc.aimPitch = inp.hostile || downed ? targetAimPitch : 0
    loc.velX = 0
    loc.velZ = 0
    loc.speed = 0
    loc.leanFwd = 0
    loc.leanSide = 0
  }
  loc.lastPosX = inp.pos.x
  loc.lastPosZ = inp.pos.z

  // Gravity-driven ballistic collapse when knocked off feet (no instant teleport pop!)
  if (downed) {
    if (loc.downedBlend < 1) {
      if (loc.downedBlend === 0 && loc.downedVel === 0) {
        loc.downedVel = 1.65
        // Default prone vs seated preference if not explicitly configured by severLimb
        if (legsLost >= 2 || fracLegs >= 2 || armsLost >= 2) loc.fallToProne = true
        loc.proneBlend = loc.fallToProne ? 1 : 0
      }
      loc.downedVel += 14.5 * dt
      loc.downedBlend = Math.min(1, loc.downedBlend + loc.downedVel * dt)
      if (loc.downedBlend >= 1) {
        loc.downedVel = 0
        loc.downedBounce = 1
        loc.downedImpact = true
      }
    } else if (loc.downedBounce > 0) {
      loc.downedBounce = Math.max(0, loc.downedBounce - dt * 5.8)
    }
  } else {
    loc.downedBlend = 0
    loc.downedVel = 0
    loc.downedBounce = 0
    loc.proneBlend = 0
    loc.crawlMoveBlend = 0
  }

  // Decay transient melee lunge impulse
  if (loc.lungePhase > 0) {
    loc.lungePhase = Math.max(0, loc.lungePhase - dt * 3.4)
  }

  // Smooth horizontal acceleration & deceleration (heavier floor drag while crawling!)
  const desiredVelX = Number.isFinite(inp.desiredVelX) ? inp.desiredVelX : 0
  const desiredVelZ = Number.isFinite(inp.desiredVelZ) ? inp.desiredVelZ : 0
  const desiredSpeed = Math.hypot(desiredVelX, desiredVelZ)
  const roleAccelMul = inp.role === 'heavy' ? 0.78 : inp.role === 'recon' ? 1.18 : 1
  const baseAccel = downed ? (desiredSpeed > loc.speed ? 7.5 : 13.5) : desiredSpeed > loc.speed ? 11.5 : 14.0
  const accelRate = baseAccel * roleAccelMul
  const prevVx = loc.velX
  const prevVz = loc.velZ
  // While mid-collapse (downedBlend < 0.85), dampen crawling drive so they actually fall first!
  const fallMoveScale = downed && loc.downedBlend < 0.85 ? 0.12 : 1
  loc.velX = damp(loc.velX, desiredVelX * fallMoveScale, accelRate, dt)
  loc.velZ = damp(loc.velZ, desiredVelZ * fallMoveScale, accelRate, dt)
  loc.speed = Math.hypot(loc.velX, loc.velZ)

  // Compute acceleration lean in local lower-body coordinates
  const ax = (loc.velX - prevVx) / Math.max(1e-3, dt)
  const az = (loc.velZ - prevVz) / Math.max(1e-3, dt)
  const cosL = Math.cos(loc.legYaw)
  const sinL = Math.sin(loc.legYaw)
  const localAx = ax * cosL - az * sinL
  const localAz = ax * sinL + az * cosL
  loc.leanFwd = damp(loc.leanFwd, downed ? 0 : T.MathUtils.clamp(localAz * 0.014, -0.14, 0.16), 9, dt)
  loc.leanSide = damp(loc.leanSide, downed ? 0 : T.MathUtils.clamp(localAx * 0.016, -0.14, 0.14), 9, dt)

  // Smooth upper-body aim tracking (downed soldiers still track head/eyes aggressively up at threats!)
  const aimTurnRate = downed ? 8.8 : inp.hostile ? 11.5 : 14.0
  const prevAimYaw = loc.aimYaw
  loc.aimYaw = dampAngle(loc.aimYaw, targetAimYaw, aimTurnRate, dt)
  const yawErr = wrapAngle(targetAimYaw - loc.aimYaw)
  loc.headYawOffset = damp(loc.headYawOffset, T.MathUtils.clamp(yawErr * 0.55, -0.35, 0.35), 14, dt)
  loc.aimPitch = damp(loc.aimPitch, inp.hostile || downed ? targetAimPitch : 0, 9.5, dt)

  // Prone vs Seated Hip-Brace posture selection when downed on the floor
  const mustBeProne = legsLost >= 2 || fracLegs >= 2 || armsLost >= 2
  const wantsCrawlMove = downed && loc.downedBlend > 0.72 && (loc.speed > 0.1 || desiredSpeed > 0.14)
  if (downed) {
    if (mustBeProne || wantsCrawlMove) {
      loc.fallToProne = true
    } else if (inp.hostile && Math.abs(wrapAngle(loc.aimYaw - loc.legYaw)) > 1.95) {
      // Flanked behind a seated 1-legged soldier -> roll over to crawl-pivot cleanly!
      loc.fallToProne = true
    }
    const targetProne = mustBeProne || loc.fallToProne ? 1 : 0
    loc.proneBlend = damp(loc.proneBlend, targetProne, 4.8, dt)
    const targetCrawlMove =
      loc.proneBlend > 0.35 && (wantsCrawlMove || (armsLost === 2 && inp.hostile && loc.downedBlend >= 0.9))
        ? T.MathUtils.clamp(
            Math.max(loc.speed / 0.52, armsLost === 2 && desiredSpeed > 0.05 ? 0.85 : 0),
            0,
            1,
          )
        : 0
    loc.crawlMoveBlend = damp(loc.crawlMoveBlend, targetCrawlMove, 6.8, dt)
  }

  // Decoupled lower-body facing:
  const sprintingNow = inp.sprinting && loc.speed > 1.85 && !downed && !limping
  let desiredLegYaw = loc.aimYaw
  if (downed) {
    if (loc.crawlMoveBlend > 0.25 && loc.speed > 0.1) {
      // Belly-crawl head-first in direction of travel (never crab-slides sideways!)
      desiredLegYaw = Math.atan2(loc.velX, loc.velZ)
    } else {
      desiredLegYaw = loc.aimYaw
    }
  } else if (loc.speed > 0.35) {
    const moveYaw = Math.atan2(loc.velX, loc.velZ)
    const moveRel = wrapAngle(moveYaw - loc.aimYaw)
    if (sprintingNow) {
      desiredLegYaw = moveYaw
    } else if (Math.abs(moveRel) <= Math.PI * 0.58) {
      desiredLegYaw = wrapAngle(loc.aimYaw + moveRel * 0.52)
    } else {
      const backRel = wrapAngle(moveRel - Math.sign(moveRel || 1) * Math.PI)
      desiredLegYaw = wrapAngle(loc.aimYaw + T.MathUtils.clamp(backRel * 0.45, -0.58, 0.58))
    }
  } else if (inp.hostile && a.weaponHeld) {
    desiredLegYaw = wrapAngle(loc.aimYaw - (inp.role === 'marksman' ? 0.26 : 0.22))
  }

  const twistNow = Math.abs(wrapAngle(loc.aimYaw - loc.legYaw))
  let turnSpeed: number
  if (downed) {
    // Grounded floor friction: pivoting on dirt takes deliberate effort!
    const mobilePivot = loc.crawlMoveBlend > 0.25
    if (armsLost === 2) turnSpeed = legsLost >= 2 ? 1.85 : 2.65
    else if (legsLost >= 2 || fracLegs >= 2) turnSpeed = mobilePivot ? 3.1 : 2.5
    else turnSpeed = mobilePivot ? 3.8 : 3.2
  } else {
    turnSpeed = sprintingNow ? 10.5 : loc.speed > 0.35 ? 8.5 : twistNow > 0.58 ? 9.5 : 5.2
  }
  const legBefore = loc.legYaw
  loc.legYaw = dampAngle(loc.legYaw, desiredLegYaw, turnSpeed, dt)
  const yawRate = Math.abs(wrapAngle(loc.legYaw - legBefore)) / Math.max(1e-4, dt)
  if (!downed && loc.speed <= 0.35 && yawRate > 0.9) {
    loc.pivotStep = Math.min(1, loc.pivotStep + dt * 6)
  } else {
    loc.pivotStep = Math.max(0, loc.pivotStep - dt * 5)
  }

  if (!inp.hostile && !downed && Math.abs(wrapAngle(loc.aimYaw - prevAimYaw)) < 0.01) {
    loc.legYaw = dampAngle(loc.legYaw, loc.aimYaw, 10, dt)
  }

  // Distance-driven stride phase (upright/limping) OR crawl pull phase (downed on floor)!
  if (downed) {
    if (loc.downedBlend > 0.78) {
      const crawlingDist = loc.speed > 0.05
      const pivotingOnFloor = yawRate > 0.38
      if (crawlingDist) {
        // Each full 2*PI cycle = two arm pulls (~0.56m for 1-leg push, ~0.44m for arm-drag, ~0.24m for quad-wriggle)
        const crawlStride =
          armsLost === 2 ? (legsLost >= 2 ? 0.14 : 0.3) : legsLost >= 2 || fracLegs >= 2 ? 0.26 : 0.34
        loc.crawlPhase += (loc.speed * dt * Math.PI) / crawlStride
      } else if (pivotingOnFloor) {
        loc.crawlPhase += dt * 4.8
      } else if (armsLost === 2 && inp.hostile) {
        // Relentless quad-amputated / armless writhing effort even when blocked!
        loc.crawlPhase += dt * 3.6
      }
      const half = Math.floor(loc.crawlPhase / Math.PI)
      if (half !== loc.lastCrawlHalf) {
        loc.lastCrawlHalf = half
        if (crawlingDist || pivotingOnFloor) {
          loc.crawlStep = armsLost === 2 ? 'heave' : half % 2 === 0 ? 'right' : 'left'
        }
      }
    }
  } else if (loc.speed > 0.12) {
    const roleStrideMul = inp.role === 'heavy' ? 0.92 : inp.role === 'recon' ? 1.08 : 1
    const strideLen = (sprintingNow ? 1.05 : loc.crouch > 0.35 ? 0.54 : limping ? 0.56 : 0.78) * roleStrideMul
    const freqScale = Math.PI / strideLen
    loc.stridePhase += loc.speed * dt * freqScale
    const half = Math.floor(loc.stridePhase / Math.PI)
    if (half !== loc.lastStepHalf) {
      loc.lastStepHalf = half
      loc.footstep = half % 2 === 0 ? 'right' : 'left'
    }
  } else if (loc.pivotStep > 0.15) {
    loc.stridePhase += dt * 7.5
  }

  // Smooth posture & action blends
  const wantCrouch = Number.isFinite(inp.wantCrouch) ? inp.wantCrouch : 0
  const targetCrouch = !downed && !limping ? T.MathUtils.clamp(wantCrouch, 0, 1) : 0
  loc.crouch = damp(loc.crouch, targetCrouch, 8.5, dt)
  loc.sprintBlend = damp(loc.sprintBlend, sprintingNow ? 1 : 0, 9.5, dt)
  const wantAim =
    inp.hostile &&
    !sprintingNow &&
    !inp.reloading &&
    inp.grenadeWindup < 0 &&
    a.weaponHeld &&
    loc.crawlMoveBlend < 0.45 &&
    (!downed || loc.downedBlend > 0.65)
      ? 1
      : 0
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
  const wantPeekLean = Number.isFinite(inp.wantPeekLean) ? inp.wantPeekLean : 0
  const flinchDuck = Number.isFinite(inp.flinchDuck) ? inp.flinchDuck : 0
  const suppressed = Number.isFinite(inp.suppressed) ? inp.suppressed : 0
  loc.peekLean = damp(loc.peekLean, downed ? 0 : T.MathUtils.clamp(wantPeekLean, -1, 1), 9.5, dt)
  loc.suppressDuck = damp(
    loc.suppressDuck,
    T.MathUtils.clamp(flinchDuck + suppressed * 0.38, 0, 1),
    12,
    dt,
  )

  // Subtle living idle breathing & head scan
  loc.idleTime += dt
  if (!inp.hostile && loc.speed < 0.15 && !downed) {
    const phase = Number.isFinite(inp.phase) ? inp.phase : 0
    loc.scanTimer -= dt
    if (loc.scanTimer <= 0) {
      loc.scanTimer = 2.4 + (Math.sin(loc.idleTime * 1.7 + phase) + 1) * 0.5 * 2.2
      loc.scanTarget = Math.sin(loc.idleTime * 2.3 + phase) * 0.085
    }
    loc.scanAngle = damp(loc.scanAngle, loc.scanTarget, 3.2, dt)
  } else {
    loc.scanAngle = damp(loc.scanAngle, 0, 8, dt)
  }
}

// Reusable scratch math objects (zero per-frame heap allocations)
const _eulerYXZ = new T.Euler(0, 0, 0, 'YXZ')
const _eulerXYZ = new T.Euler(0, 0, 0, 'XYZ')
const _qPelvis = new T.Quaternion()
const _qBody = new T.Quaternion()
const _qBodyInv = new T.Quaternion()
const _qTarget = new T.Quaternion()
const _qLocal = new T.Quaternion()
const _qSeatPelvis = new T.Quaternion()
const _qPronePelvis = new T.Quaternion()
const _qSeatBody = new T.Quaternion()
const _qProneBody = new T.Quaternion()
const _qStandPelvis = new T.Quaternion()
const _qStandBody = new T.Quaternion()
const _qDownPelvis = new T.Quaternion()
const _qDownBody = new T.Quaternion()
const _qLeg0 = new T.Quaternion()
const _qLeg1 = new T.Quaternion()
const _qLegSeat = new T.Quaternion()
const _qLegProne = new T.Quaternion()
const _vOff = new V()
const _vStandPelvis = new V()
const _vDownPelvis = new V()
const _vSeatPelvis = new V()
const _vPronePelvis = new V()

function setQuatYXZ(out: T.Quaternion, pitchX: number, yawY: number, rollZ: number): T.Quaternion {
  _eulerYXZ.set(pitchX, yawY, rollZ, 'YXZ')
  return out.setFromEuler(_eulerYXZ)
}

function setQuatXYZ(out: T.Quaternion, rx: number, ry: number, rz: number): T.Quaternion {
  _eulerXYZ.set(rx, ry, rz, 'XYZ')
  return out.setFromEuler(_eulerXYZ)
}

function syncBodyAndHipsToPelvis(rig: SoldierRig, pelvisQuat: T.Quaternion) {
  _vOff.set(0, BODY_PELVIS_OFFSET, 0).applyQuaternion(pelvisQuat)
  rig.body.position.copy(rig.pelvis.position).add(_vOff)
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? -1 : 1
    _vOff.set(s * 0.154, HIP_PELVIS_OFFSET, 0).applyQuaternion(pelvisQuat)
    rig.legs[i].position.copy(rig.pelvis.position).add(_vOff)
  }
}

/**
 * Apply the full biomechanical procedural pose across all 11 SoldierRig joints.
 * Supports upright tactical combat, 1-leg fractured asymmetric limping, ballistic floor knockdown,
 * seated hip-brace tripod shooting, propped prone aiming, distance-driven combat crawling
 * (2-arm, 1-arm, 1-leg scoot, quad-amputated inchworm), and armless berserk lunges — while
 * preserving exact Rapier ragdoll spine & hip anchor offsets at every angle!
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
  const fracLegs = fracturedLegCount(anatomy)
  const armsLost = severedArmCount(anatomy)
  const downed = loc.downedBlend > 0.001
  const limping = !downed && fracLegs === 1
  const limpSide = limping ? (!anatomy.severed.legR && anatomy.limbs.legR <= 15 ? -1 : 1) : 0

  const crouchDrop = !downed && !limping ? loc.crouch * 0.42 : 0
  const moveFactor = T.MathUtils.clamp(loc.speed / 2.2, 0, 1)
  const sprint = loc.sprintBlend
  const aim = loc.aimBlend
  const reload = loc.reloadBlend
  const stag = Math.min(1, anatomy.stagger * 3.0)
  const burnFlail = anatomy.burning ? Math.sin(opts.time * 16 + opts.phase * 2.3) : 0
  const burnFlailB = anatomy.burning ? Math.cos(opts.time * 21 + opts.phase * 1.7) : 0
  const jitter =
    anatomy.electrified > 0
      ? Math.sin(opts.time * 75 + opts.phase) * 0.12
      : anatomy.burning
        ? burnFlail * 0.16
        : 0
  const lungeSin = loc.lungePhase > 0 ? Math.sin(loc.lungePhase * Math.PI) : 0

  // Local velocity components in lower-body frame
  const cosL = Math.cos(loc.legYaw)
  const sinL = Math.sin(loc.legYaw)
  const localFwd = loc.velX * sinL + loc.velZ * cosL
  const localSide = loc.velX * cosL - loc.velZ * sinL
  const backpedal = localFwd < -0.25 ? 1 : 0
  const strafeAmt = loc.speed > 0.2 ? T.MathUtils.clamp(Math.abs(localSide) / (loc.speed + 0.01), 0, 1) : 0

  // Root sits strictly on the floor plane (y = pos.y - 0.99 = 0 on level ground!) — ZERO underground root hacks!
  rig.root.position.set(pos.x, pos.y - 0.99, pos.z)
  rig.root.rotation.set(0, loc.legYaw, 0)

  const rawTorsoYaw = wrapAngle(loc.aimYaw - loc.legYaw)
  const phase = loc.stridePhase
  const kick = opts.shootKick
  const oneHandedLeft = anatomy.severed.armR && !anatomy.severed.armL
  const oneHandedRight = anatomy.severed.armL && !anatomy.severed.armR

  // =========================================================================
  // BRANCH 1: FULLY UPRIGHT / KNEELING / LIMPING (downedBlend === 0)
  // =========================================================================
  if (!downed) {
    const limpDip =
      limping && moveFactor > 0.05
        ? Math.max(0, Math.sin(limpSide < 0 ? phase : phase + Math.PI)) * 0.12 * moveFactor
        : limping
          ? 0.05
          : 0
    const bobAmp = (sprint > 0.3 ? 0.044 : 0.022) * moveFactor * (1 - loc.crouch * 0.55)
    const strideBob = Math.abs(Math.sin(phase)) * bobAmp - bobAmp * 0.35
    const hipSwayX =
      Math.cos(phase) * 0.024 * moveFactor +
      (1 - moveFactor) * Math.sin(loc.idleTime * 1.15) * 0.008 -
      limpSide * (0.04 + limpDip * 0.35)
    const pelvisYaw = Math.sin(phase) * (0.09 + sprint * 0.06) * moveFactor
    const pelvisRoll = Math.cos(phase) * 0.045 * moveFactor + limpSide * (0.08 + limpDip * 0.7)
    const pelvisY = PELVIS_BASE_Y - crouchDrop - limpDip + strideBob - loc.suppressDuck * 0.075
    const peekShiftX = -loc.peekLean * 0.14

    rig.pelvis.position.set(hipSwayX + peekShiftX, pelvisY, 0)
    rig.pelvis.rotation.set(
      loc.crouch * 0.12 + sprint * 0.08 + (limping ? 0.14 : 0),
      pelvisYaw,
      pelvisRoll + loc.peekLean * 0.08,
    )

    // Exact Rapier-consistent body mount right above pelvis
    const breath = Math.sin(loc.idleTime * 2.1 + opts.phase) * 0.005 * (1 - moveFactor * 0.6)
    _qPelvis.setFromEuler(rig.pelvis.rotation)
    syncBodyAndHipsToPelvis(rig, _qPelvis)
    rig.body.position.y += breath

    const torsoYaw = T.MathUtils.clamp(rawTorsoYaw, -0.92, 0.92)
    const counterYaw = -pelvisYaw * 0.85
    const berserkLean = armsLost === 2 && opts.hostile ? 0.28 + lungeSin * 0.42 : 0
    const pitchBase =
      sprint * 0.25 +
      loc.crouch * 0.24 +
      loc.suppressDuck * 0.18 +
      (limping ? 0.16 + limpDip * 0.6 : 0) +
      berserkLean +
      loc.leanFwd +
      (aim > 0.1 ? -loc.aimPitch * 0.42 * aim : 0)
    const recoilTorso = -kick * 0.045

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
      loc.peekLean * 0.28 +
        loc.leanSide -
        limpSide * (0.09 + limpDip * 0.5) +
        stag * anatomy.staggerDir.x * 0.35 +
        jitter * 0.8,
    )

    // Head
    const headRemainYaw = T.MathUtils.clamp(rawTorsoYaw - torsoYaw * 0.82, -0.45, 0.45)
    const cheekTilt = aim * (1 - reload) * -0.095
    rig.head.position.set(0, 0.5, 0)
    rig.head.rotation.set(
      -loc.aimPitch * 0.58 * (0.35 + aim * 0.65) +
        loc.suppressDuck * 0.16 -
        sprint * 0.14 -
        berserkLean * 0.45 +
        lungeSin * 0.52 +
        anatomy.headSnap.x,
      headRemainYaw + loc.headYawOffset + loc.scanAngle - grenadeTorsoY * 0.45 + anatomy.headSnap.y,
      cheekTilt - loc.peekLean * 0.12 + anatomy.headSnap.z,
    )

    // Legs: grounded 2-bone analytical IK
    const hipY = pelvisY + HIP_PELVIS_OFFSET
    const kneelMode = loc.crouch > 0.22 && moveFactor < 0.28 && !limping
    const strideDir = backpedal ? -1 : 1
    const baseStrideLen =
      sprint > 0.35 ? 0.88 : loc.crouch > 0.35 ? 0.38 : limping ? 0.42 : strafeAmt > 0.6 ? 0.34 : 0.62
    const strideLen = baseStrideLen * moveFactor
    const stepLift = (sprint > 0.35 ? 0.2 : loc.crouch > 0.35 ? 0.08 : limping ? 0.07 : 0.11) * moveFactor

    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1
      const leg = rig.legs[i]
      const shin = rig.shins[i]
      shin.position.set(0, -THIGH_LEN, 0)

      const isFracturedLeg = limping && s === limpSide
      const p = i === 0 ? phase : phase + Math.PI
      const swingSin = Math.sin(p)
      const strideCos = Math.cos(p)

      let footZ = strideCos * strideLen * (isFracturedLeg ? 0.3 : 0.5) * strideDir
      let footY = swingSin > 0 ? swingSin * stepLift * (isFracturedLeg ? 0.35 : 1) + 0.01 : 0.01

      if (kneelMode) {
        const k = loc.crouch
        footZ = i === 1 ? 0.19 * k : -0.27 * k
        footY = i === 1 ? 0.01 : 0.025
      } else if (moveFactor < 0.1 && opts.hostile) {
        footZ = i === 1 ? 0.07 : -0.07
      } else if (loc.pivotStep > 0.1 && moveFactor < 0.15) {
        footY = Math.max(0.01, Math.sin(p) * 0.07 * loc.pivotStep)
      }

      const ik = solveLegIK(hipY, footZ, footY)
      const strafeSplay =
        strafeAmt > 0.25 && moveFactor > 0.15 ? Math.sin(p) * 0.18 * strafeAmt * Math.sign(localSide || 1) : 0
      const stanceWiden = loc.crouch * 0.065 + (opts.hostile ? 0.025 : 0) + (isFracturedLeg ? 0.08 : 0)
      leg.rotation.set(ik.thighRx - anatomy.legBuckle[i] * 0.45, 0, s * (0.085 + stanceWiden) + strafeSplay)
      shin.rotation.set(ik.shinRx + anatomy.legBuckle[i] * 0.55 + (isFracturedLeg ? 0.12 : 0), 0, 0)
    }

    // Upper body: weapon mount, arms & elbow-hinged forearms
    const weaponBobY = Math.sin(phase * 2) * 0.012 * moveFactor * (1 - aim * 0.55)
    const weaponBobX = Math.cos(phase) * 0.016 * moveFactor * (1 - aim * 0.6)

    let wx = -0.06 + weaponBobX
    let wy = 0.13 + weaponBobY
    let wz = 0.29
    let wrx = 0.2
    let wry = 0.48
    let wrz = -0.14

    if (aim > 0.001) {
      const aimPitchGun = -loc.aimPitch * 0.62
      wx = T.MathUtils.lerp(wx, (oneHandedRight ? -0.22 : -0.175) + weaponBobX * 0.4, aim)
      wy = T.MathUtils.lerp(
        wy,
        (oneHandedRight ? 0.24 : 0.275) + weaponBobY * 0.35 - loc.aimPitch * 0.06,
        aim,
      )
      wz = T.MathUtils.lerp(wz, (oneHandedRight ? 0.34 : 0.37) - kick * (oneHandedRight ? 0.075 : 0.055), aim)
      wrx = T.MathUtils.lerp(wrx, aimPitchGun - kick * (oneHandedRight ? 0.28 : 0.19), aim)
      wry = T.MathUtils.lerp(wry, oneHandedRight ? -0.1 : -0.06, aim)
      wrz = T.MathUtils.lerp(wrz, loc.peekLean * 0.14 + (oneHandedRight ? 0.12 : 0), aim)
    }

    if (sprint > 0.001) {
      const pump = Math.sin(phase) * 0.05
      wx = T.MathUtils.lerp(wx, -0.02 + pump * 0.4, sprint)
      wy = T.MathUtils.lerp(wy, 0.11 + Math.abs(pump) * 0.35, sprint)
      wz = T.MathUtils.lerp(wz, 0.27, sprint)
      wrx = T.MathUtils.lerp(wrx, 0.42 + pump * 0.4, sprint)
      wry = T.MathUtils.lerp(wry, 0.86, sprint)
      wrz = T.MathUtils.lerp(wrz, -0.32, sprint)
    }

    if (reload > 0.001) {
      const seatSnap =
        loc.reloadProgress > 0.58 && loc.reloadProgress < 0.72
          ? Math.sin(((loc.reloadProgress - 0.58) / 0.14) * Math.PI) * 0.06
          : 0
      wx = T.MathUtils.lerp(wx, oneHandedRight ? -0.15 : -0.08, reload)
      wy = T.MathUtils.lerp(wy, 0.18 + seatSnap, reload)
      wz = T.MathUtils.lerp(wz, 0.31, reload)
      wrx = T.MathUtils.lerp(wrx, -0.24 - seatSnap * 1.4, reload)
      wry = T.MathUtils.lerp(wry, oneHandedRight ? 0.25 : 0.56, reload)
      wrz = T.MathUtils.lerp(wrz, oneHandedRight ? -0.35 : -0.62, reload)
    }

    if (loc.grenadePhase >= 0) {
      wx = T.MathUtils.lerp(wx, -0.14, 0.7)
      wy = T.MathUtils.lerp(wy, 0.11, 0.7)
      wrx = T.MathUtils.lerp(wrx, 0.48, 0.7)
      wry = T.MathUtils.lerp(wry, 0.32, 0.7)
    }

    rig.weaponMount.position.set(wx, wy, wz)
    rig.weaponMount.rotation.set(wrx, wry, wrz)

    // Right arm
    let rArmX = -0.24
    let rArmY = 0
    let rArmZ = 0
    let rForeX = -0.02

    if (aim > 0.001) {
      rArmX = T.MathUtils.lerp(
        rArmX,
        -0.48 - loc.aimPitch * 0.52 - kick * (oneHandedRight ? 0.22 : 0.14),
        aim,
      )
      rArmY = T.MathUtils.lerp(rArmY, oneHandedRight ? 0.12 : 0.2, aim)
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
    if (anatomy.burning) {
      rig.arms[0].rotation.set(-1.15 + burnFlail * 0.75, 0.45 + burnFlailB * 0.5, -0.45 + burnFlail * 0.45)
      rig.forearms[0].position.set(0, -0.285, 0)
      rig.forearms[0].rotation.set(-0.75 + burnFlailB * 0.5, 0, 0)
    } else {
      rig.arms[0].rotation.set(rArmX + anatomy.armKick[0] * 0.65, rArmY, rArmZ)
      rig.forearms[0].position.set(0, -0.285, 0)
      rig.forearms[0].rotation.set(rForeX, 0, 0)
    }

    // Left arm
    let lArmX = -0.22
    let lArmY = 0
    let lArmZ = 0
    let lForeX = -0.02

    if (oneHandedLeft && opts.hostile) {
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
    return
  }

  // =========================================================================
  // BRANCH 2: GROUNDED FLOOR COMBAT (downedBlend > 0)
  // Smooth ballistic knockdown -> Seated Hip-Brace Tripod <-> Propped Prone Aim <-> Combat Crawl!
  // =========================================================================
  const d = loc.downedBlend
  const pB = loc.proneBlend
  const cB = loc.crawlMoveBlend
  const cp = loc.crawlPhase
  const bounceDip = Math.sin(loc.downedBounce * Math.PI) * 0.032
  const fallArc = Math.sin(d * Math.PI) // Peaks mid-collapse for stumble & arm-brace reflex!
  const intactLegIdx = anatomy.severed.legR ? 1 : 0
  const intactLegS = intactLegIdx === 0 ? -1 : 1 // -1 right, +1 left
  const missingLegS =
    anatomy.severed.legR && !anatomy.severed.legL ? -1 : anatomy.severed.legL && !anatomy.severed.legR ? 1 : 0

  // --- 1. PELVIS & TORSO ORIENTATION (YXZ world-vertical-yaw first -> ZERO prone gimbal lock!) ---
  const clampedAimYaw = T.MathUtils.clamp(rawTorsoYaw, -0.82, 0.82)

  // Seated Hip-Brace Tripod target (1 leg severed, landed backward on hip/butt)
  _vSeatPelvis.set(-intactLegS * 0.03, 0.172 - bounceDip, -0.05)
  setQuatYXZ(_qSeatPelvis, -0.54, 0, intactLegS * 0.14)
  setQuatYXZ(
    _qSeatBody,
    0.02 - Math.max(0, loc.aimPitch) * 0.18 - stag * 0.24 - kick * 0.05 + jitter,
    clampedAimYaw * 0.82 + anatomy.torsoTwist * 0.42,
    intactLegS * 0.08 + stag * anatomy.staggerDir.x * 0.18 + jitter * 0.6,
  )

  // Prone target (blends smoothly between Propped Prone Aim [cB=0] and Active Combat Crawl [cB=1])
  const quadWrithing = armsLost === 2 && (legsLost >= 2 || fracLegs >= 2)
  const oneArmRoll = oneHandedLeft ? 0.24 : oneHandedRight ? -0.22 : 0
  const crawlSwayX = Math.sin(cp) * (quadWrithing ? 0.055 : 0.038) * cB
  const crawlPelvisYaw = Math.sin(cp) * (quadWrithing ? 0.22 : 0.17) * cB
  const crawlPelvisRoll =
    (Math.cos(cp) * (quadWrithing ? 0.28 : 0.14) +
      (armsLost === 1 ? (oneHandedLeft ? 0.18 : -0.18) * Math.max(0, Math.sin(cp)) : 0)) *
    cB
  const pronePelvisPitch = T.MathUtils.lerp(
    1.3 - Math.max(0, loc.aimPitch) * 0.06,
    quadWrithing ? 1.4 + Math.sin(cp * 2) * 0.06 : 1.42,
    cB,
  )
  _vPronePelvis.set(
    crawlSwayX,
    0.175 - bounceDip + (quadWrithing ? Math.max(0, Math.sin(cp)) * 0.025 * cB : 0),
    -0.22,
  )
  setQuatYXZ(_qPronePelvis, pronePelvisPitch, crawlPelvisYaw, crawlPelvisRoll + oneArmRoll * (1 - cB) * 0.7)

  const proneAimBodyPitch =
    armsLost === 2
      ? 1.12 - lungeSin * 0.34
      : T.MathUtils.clamp(0.86 - Math.max(0, loc.aimPitch) * 0.22 - kick * 0.05, 0.76, 0.94)
  const crawlBodyPitch = quadWrithing
    ? 1.2 - Math.sin(cp) * 0.18 - lungeSin * 0.3
    : 1.2 + Math.abs(Math.sin(cp)) * 0.06 - lungeSin * 0.26
  const proneBodyPitch = T.MathUtils.lerp(proneAimBodyPitch, crawlBodyPitch, cB) - stag * 0.18 + jitter
  const proneBodyYaw =
    T.MathUtils.lerp(
      clampedAimYaw * 0.56,
      clampedAimYaw * 0.24 - Math.sin(cp) * (quadWrithing ? 0.24 : 0.2),
      cB,
    ) +
    anatomy.torsoTwist * 0.32
  const proneBodyRoll =
    T.MathUtils.lerp(oneArmRoll, -Math.cos(cp) * (quadWrithing ? 0.32 : 0.16) + oneArmRoll * 0.65, cB) +
    jitter * 0.6
  setQuatYXZ(_qProneBody, proneBodyPitch, proneBodyYaw, proneBodyRoll)

  // Blend Seated <-> Prone for grounded target
  _vDownPelvis.copy(_vSeatPelvis).lerp(_vPronePelvis, pB)
  _qDownPelvis.copy(_qSeatPelvis).slerp(_qPronePelvis, pB)
  _qDownBody.copy(_qSeatBody).slerp(_qProneBody, pB)

  // Blend Standing -> Grounded across ballistic knockdown collapse (`d = 0..1`)
  if (d < 0.999) {
    _vStandPelvis.set(missingLegS * -0.06 * fallArc, PELVIS_BASE_Y, 0)
    setQuatYXZ(_qStandPelvis, pB > 0.5 ? 0.32 * fallArc : -0.22 * fallArc, 0, -missingLegS * 0.28 * fallArc)
    setQuatYXZ(
      _qStandBody,
      (pB > 0.5 ? 0.45 : -0.18) * fallArc - stag * 0.3,
      clampedAimYaw * 0.6,
      -missingLegS * 0.34 * fallArc,
    )
    rig.pelvis.position.copy(_vStandPelvis).lerp(_vDownPelvis, d)
    rig.pelvis.position.y += fallArc * 0.04 // Slight topple arc before gravity drop
    _qPelvis.copy(_qStandPelvis).slerp(_qDownPelvis, d)
    _qBody.copy(_qStandBody).slerp(_qDownBody, d)
  } else {
    rig.pelvis.position.copy(_vDownPelvis)
    _qPelvis.copy(_qDownPelvis)
    _qBody.copy(_qDownBody)
  }

  rig.pelvis.quaternion.copy(_qPelvis)
  syncBodyAndHipsToPelvis(rig, _qPelvis)
  const breathDown = Math.sin(loc.idleTime * 2.4 + opts.phase) * 0.004
  rig.body.position.y += breathDown
  rig.body.quaternion.copy(_qBody)

  // --- 2. HEAD: WORLD-TARGETED LOOK-UP (tracks player cleanly whether seated, propped prone, or crawling!) ---
  _qBodyInv.copy(_qBody).invert()
  const headTargetYaw = T.MathUtils.clamp(rawTorsoYaw + loc.headYawOffset, -1.05, 1.05)
  const headTargetPitch =
    T.MathUtils.lerp(
      -loc.aimPitch * 0.78,
      -Math.max(0.06, loc.aimPitch * 0.62) + 0.04,
      pB * (1 - cB * 0.45),
    ) +
    lungeSin * 0.48 +
    anatomy.headSnap.x
  const cheekRoll = aim * (1 - reload) * (1 - cB) * -0.08
  setQuatYXZ(
    _qTarget,
    T.MathUtils.clamp(headTargetPitch, -0.78, 0.52),
    headTargetYaw,
    cheekRoll + anatomy.headSnap.z,
  )
  _qLocal.copy(_qBodyInv).multiply(_qTarget)
  // Clamp local neck pitch gently so head stays seamlessly seated in collar when crawling face-down
  _eulerXYZ.setFromQuaternion(_qLocal, 'XYZ')
  _eulerXYZ.x = T.MathUtils.clamp(_eulerXYZ.x, -0.86, 0.56)
  _eulerXYZ.y = T.MathUtils.clamp(_eulerXYZ.y, -0.82, 0.82)
  _eulerXYZ.z = T.MathUtils.clamp(_eulerXYZ.z, -0.45, 0.45)
  rig.head.position.set(0, 0.5, 0)
  rig.head.rotation.copy(_eulerXYZ)

  // --- 3. INTACT LEG(S): SEATED TRIPOD BRACE <-> PRONE TRAIL / HORIZONTAL FROG-LEG PUSH-OFF ---
  const bothFractured = legsLost === 0 && fracLegs >= 2
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? -1 : 1
    const leg = rig.legs[i]
    const shin = rig.shins[i]
    shin.position.set(0, -THIGH_LEN, 0)

    if ((i === 0 && anatomy.severed.legR) || (i === 1 && anatomy.severed.legL)) {
      leg.rotation.set(0, 0, s * 0.085)
      shin.rotation.set(0, 0, 0)
      continue
    }

    // Seated tripod brace pose: knee bent UP, boot heel planted cleanly on sand at y ≈ 0.03m!
    const seatPivotKick = Math.sin(cp) * 0.06 * (loc.speed < 0.08 ? 0.5 : 1)
    setQuatXYZ(_qLegSeat, -2.08 + seatPivotKick - anatomy.legBuckle[i] * 0.2, -s * 0.18, s * 0.22)
    const seatShinRx = 1.32 + anatomy.legBuckle[i] * 0.25

    // Prone pose in YXZ (world-vertical yaw first!): thigh stays strictly parallel to floor (pitch ≈ +1.50)
    // and swings HORIZONTALLY outward in yaw during frog-kick push-off -> ZERO underground knee/boot clipping!
    let pronePitch = 1.5
    let proneYaw = -s * 0.16
    let proneRoll = s * 0.08
    let proneShinRx = 0.12

    if (bothFractured) {
      // Both legs broken -> drag almost limp behind hips with passive floor sway
      const lp = i === 0 ? cp : cp + Math.PI
      pronePitch = 1.52
      proneYaw = -s * (0.18 + Math.sin(lp) * 0.06 * cB)
      proneShinRx = 0.14 + Math.max(0, Math.sin(lp)) * 0.12 * cB
    } else if (cB > 0.01) {
      // Single healthy leg frog-kick push-off! Swings outward horizontally on sand, cocks knee low & wide, then kicks back!
      const lp = i === 0 ? cp + Math.PI : cp
      const cock = Math.max(0, Math.sin(lp)) * cB
      const kickAmp = armsLost === 2 ? 1.15 : 1.0
      pronePitch = 1.5 - cock * 0.05
      proneYaw = -s * (0.16 + cock * 0.85 * kickAmp)
      proneRoll = s * (0.12 + cock * 0.68)
      proneShinRx = 0.12 + cock * 0.84 * kickAmp
    }

    setQuatYXZ(_qLegProne, pronePitch - anatomy.legBuckle[i] * 0.1, proneYaw, proneRoll)

    // Blend Seated <-> Prone
    const qLegDown = i === 0 ? _qLeg0 : _qLeg1
    qLegDown.copy(_qLegSeat).slerp(_qLegProne, pB)
    let downShinRx = T.MathUtils.lerp(seatShinRx, proneShinRx, pB)

    // Blend from standing buckle during knockdown collapse (`d < 1`)
    if (d < 0.999) {
      setQuatXYZ(_qTarget, -0.35 * fallArc, 0, s * 0.12)
      _qTarget.slerp(qLegDown, d)
      qLegDown.copy(_qTarget)
      downShinRx = T.MathUtils.lerp(0.65 * fallArc, downShinRx, d)
    }

    leg.quaternion.copy(qLegDown)
    shin.rotation.set(T.MathUtils.clamp(downShinRx, 0.02, 2.28), 0, 0)
  }

  // --- 4. WEAPON MOUNT: WORLD-LEVEL AIM IN HANDS FROM SEATED OR PRONE, & ABOVE-FLOOR CRAWL CRADLE ---
  if (anatomy.weaponHeld) {
    // Target aimed weapon orientation in root space (points barrel straight up at player from seated OR prone!)
    const aimGunPitch = T.MathUtils.clamp(-loc.aimPitch - kick * (oneHandedRight ? 0.26 : 0.18), -0.82, 0.55)
    const aimGunYaw = T.MathUtils.clamp(rawTorsoYaw, -0.78, 0.78) + (oneHandedRight ? -0.06 : -0.04)

    // Remember: when `body` pitches forward (+0.86..+1.20 rad), `body +Y` goes forward-up while `body +Z` goes DOWN!
    // So in prone, shifting weapon forward along `+Y` (`wy = 0.45`) and minimal `+Z` (`wz = 0.10`) puts the rifle
    // cleanly BETWEEN the soldier's hands under their sights, ~36-46cm off the floor with ZERO ground clipping!
    const aimWx = T.MathUtils.lerp(oneHandedRight ? -0.2 : -0.155, oneHandedRight ? -0.15 : -0.09, pB)
    const aimWy = T.MathUtils.lerp(0.285, 0.36, pB) - kick * 0.04 * pB
    const aimWz = T.MathUtils.lerp(0.37 - kick * 0.055, 0.17, pB)

    // Crawling low-carry rifle cradle across forearms (strictly above floor!)
    const crawlWx = -0.04 + Math.sin(cp) * 0.045
    const crawlWy = 0.39
    const crawlWz = 0.08

    const weaponCrawlWeight = pB * cB
    let wx = T.MathUtils.lerp(aimWx, crawlWx, weaponCrawlWeight)
    let wy = T.MathUtils.lerp(aimWy, crawlWy, weaponCrawlWeight)
    let wz = T.MathUtils.lerp(aimWz, crawlWz, weaponCrawlWeight)

    if (reload > 0.001) {
      const seatSnap =
        loc.reloadProgress > 0.58 && loc.reloadProgress < 0.72
          ? Math.sin(((loc.reloadProgress - 0.58) / 0.14) * Math.PI) * 0.055
          : 0
      wx = T.MathUtils.lerp(wx, -0.1, reload)
      wy = T.MathUtils.lerp(wy, T.MathUtils.lerp(0.24, 0.42, pB) + seatSnap, reload)
      wz = T.MathUtils.lerp(wz, T.MathUtils.lerp(0.34, 0.12, pB), reload)
    }

    rig.weaponMount.position.set(wx, wy, wz)

    // Desired weapon world-in-root quaternion (aiming vs low-crawl carry vs reload cant)
    const lowReadyPitch = opts.hostile ? aimGunPitch : 0.04
    const lowReadyYaw = opts.hostile ? aimGunYaw : 0.34
    setQuatYXZ(
      _qTarget,
      T.MathUtils.lerp(lowReadyPitch, -0.06, weaponCrawlWeight),
      T.MathUtils.lerp(lowReadyYaw, 0.82 + Math.sin(cp) * 0.15, weaponCrawlWeight),
      T.MathUtils.lerp(oneHandedRight ? 0.1 : 0, -0.2, weaponCrawlWeight),
    )
    if (reload > 0.001) {
      setQuatYXZ(_qLocal, -0.22, aimGunYaw + 0.42, -0.58)
      _qTarget.slerp(_qLocal, reload)
    }
    if (loc.grenadePhase >= 0) {
      setQuatYXZ(_qLocal, 0.25, aimGunYaw + 0.28, -0.18)
      _qTarget.slerp(_qLocal, 0.75)
    }
    // Transform root-space weapon quaternion cleanly into `body` local space!
    rig.weaponMount.quaternion.copy(_qBodyInv).multiply(_qTarget)
  }

  // --- 5. ARMS & FOREARMS: FALL-BRACE, SEATED AIM, PRONE ELBOW-BRACE, & COMBAT CRAWL HAUL ---
  // Right Arm (arms[0], s = -1)
  {
    const s = -1
    const seatRx = -0.52 - loc.aimPitch * 0.48 - kick * (oneHandedRight ? 0.22 : 0.14)
    const seatRy = oneHandedRight ? 0.14 : 0.22
    const seatRz = -0.08
    const seatForeX = -0.22 - kick * 0.1

    // Prone elbow-braced aim: elbows rest on ground under shoulders, hands wrap right onto rifle grip!
    const proneAimRx = -1.1 - loc.aimPitch * 0.32 - kick * 0.12
    const proneAimRy = 0.28
    const proneAimRz = -0.22
    const proneAimForeX = -0.58 - loc.aimPitch * 0.2

    // Active combat crawl arm pull (reaches far forward, digs elbow/glove into sand, hauls back!)
    const pArm = cp
    const reach = Math.sin(pArm)
    const lift = Math.max(0, Math.cos(pArm))
    const haulAmp = oneHandedRight ? 1.15 : 1.0
    const crawlRx = -1.26 - reach * 0.54 * haulAmp - lift * 0.18
    const crawlRy = -s * (0.14 - reach * 0.12)
    const crawlRz = s * (0.44 + lift * 0.14)
    const crawlForeX = -0.64 + reach * 0.32

    let rx = T.MathUtils.lerp(seatRx, T.MathUtils.lerp(proneAimRx, crawlRx, cB), pB)
    let ry = T.MathUtils.lerp(seatRy, T.MathUtils.lerp(proneAimRy, crawlRy, cB), pB)
    let rz = T.MathUtils.lerp(seatRz, T.MathUtils.lerp(proneAimRz, crawlRz, cB), pB)
    let fx = T.MathUtils.lerp(seatForeX, T.MathUtils.lerp(proneAimForeX, crawlForeX, cB), pB)

    // Mid-collapse fall-catch brace reflex!
    if (d < 0.999) {
      rx = T.MathUtils.lerp(rx, -1.05, fallArc * 0.45)
      rz = T.MathUtils.lerp(rz, -0.42, fallArc * 0.45)
    }

    rig.arms[0].position.set(-rig.armX, 0.38, 0)
    rig.arms[0].rotation.set(rx + anatomy.armKick[0] * 0.55, ry, rz)
    rig.forearms[0].position.set(0, -0.285, 0)
    rig.forearms[0].rotation.set(fx, 0, 0)
  }

  // Left Arm (arms[1], s = +1)
  {
    const s = 1
    let rx: number
    let ry: number
    let rz: number
    let fx: number

    if (oneHandedLeft) {
      // Missing right arm -> backup sidearm (`leftBlaster`) raised cleanly at chest/eye aim height!
      const seatRx = -1.02 - loc.aimPitch * 0.58 - kick * 0.16
      const seatRy = -0.22
      const seatRz = 0.08
      const seatForeX = 0.68 - loc.aimPitch * 0.22

      // Compensate prone body forward tilt (~0.86 rad) so left backup pistol aims straight UP at target!
      const proneAimRx = -1.62 - loc.aimPitch * 0.52 - kick * 0.16
      const proneAimRy = -0.18
      const proneAimRz = 0.22
      const proneAimForeX = 0.64 - loc.aimPitch * 0.2

      const reach = Math.sin(cp)
      const lift = Math.max(0, Math.cos(cp))
      const crawlRx = -1.3 - reach * 0.58 - lift * 0.18
      const crawlRy = -0.14 + reach * 0.12
      const crawlRz = 0.44 + lift * 0.14
      const crawlForeX = -0.62 + reach * 0.32

      rx = T.MathUtils.lerp(seatRx, T.MathUtils.lerp(proneAimRx, crawlRx, cB), pB)
      ry = T.MathUtils.lerp(seatRy, T.MathUtils.lerp(proneAimRy, crawlRy, cB), pB)
      rz = T.MathUtils.lerp(seatRz, T.MathUtils.lerp(proneAimRz, crawlRz, cB), pB)
      fx = T.MathUtils.lerp(seatForeX, T.MathUtils.lerp(proneAimForeX, crawlForeX, cB), pB)
    } else {
      // Support arm for rifle / reload / grenade / opposite-phase crawl pull!
      const seatRx = -0.62 - loc.aimPitch * 0.46 - kick * 0.1
      const seatRy = -0.46
      const seatRz = 0.08
      const seatForeX = -0.18 - kick * 0.08

      const proneAimRx = -1.18 - loc.aimPitch * 0.32 - kick * 0.1
      const proneAimRy = -0.4
      const proneAimRz = 0.24
      const proneAimForeX = -0.54 - loc.aimPitch * 0.2

      const pArm = cp + Math.PI
      const reach = Math.sin(pArm)
      const lift = Math.max(0, Math.cos(pArm))
      const crawlRx = -1.26 - reach * 0.54 - lift * 0.18
      const crawlRy = -s * (0.14 - reach * 0.12)
      const crawlRz = s * (0.44 + lift * 0.14)
      const crawlForeX = -0.64 + reach * 0.32

      rx = T.MathUtils.lerp(seatRx, T.MathUtils.lerp(proneAimRx, crawlRx, cB), pB)
      ry = T.MathUtils.lerp(seatRy, T.MathUtils.lerp(proneAimRy, crawlRy, cB), pB)
      rz = T.MathUtils.lerp(seatRz, T.MathUtils.lerp(proneAimRz, crawlRz, cB), pB)
      fx = T.MathUtils.lerp(seatForeX, T.MathUtils.lerp(proneAimForeX, crawlForeX, cB), pB)

      if (reload > 0.001) {
        const rp = loc.reloadProgress
        const reachMag = rp < 0.38 ? rp / 0.38 : rp < 0.72 ? 1 - (rp - 0.38) / 0.34 : 0
        rx = T.MathUtils.lerp(rx, T.MathUtils.lerp(-0.95, -0.35, reachMag), reload)
        ry = T.MathUtils.lerp(ry, -0.52, reload)
        fx = T.MathUtils.lerp(fx, T.MathUtils.lerp(-0.4, 0.12, reachMag), reload)
      }

      if (loc.grenadePhase >= 0) {
        if (loc.grenadePhase < 0.55) {
          const t = loc.grenadePhase / 0.55
          rx = T.MathUtils.lerp(rx, -2.25, t)
          ry = T.MathUtils.lerp(ry, 0.28, t)
          rz = T.MathUtils.lerp(rz, 0.36, t)
          fx = T.MathUtils.lerp(fx, -0.42, t)
        } else {
          const t = (loc.grenadePhase - 0.55) / 0.45
          const whip = Math.min(1, t * 1.4)
          rx = T.MathUtils.lerp(-2.25, -0.45, whip)
          ry = T.MathUtils.lerp(0.28, -0.4, whip)
          rz = T.MathUtils.lerp(0.36, 0.12, whip)
          fx = T.MathUtils.lerp(-0.42, 0.1, whip)
        }
      }
    }

    if (d < 0.999) {
      rx = T.MathUtils.lerp(rx, -1.05, fallArc * 0.45)
      rz = T.MathUtils.lerp(rz, 0.42, fallArc * 0.45)
    }

    rig.arms[1].position.set(rig.armX, 0.38, 0)
    rig.arms[1].rotation.set(rx + anatomy.armKick[1] * 0.55, ry, rz)
    rig.forearms[1].position.set(0, -0.285, 0)
    rig.forearms[1].rotation.set(fx, 0, 0)
  }

  if (opts.updateMatrices) rig.root.updateMatrixWorld(true)
}
