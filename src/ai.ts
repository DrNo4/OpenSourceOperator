import { V, type Vec } from './art'
import type { SoldierRole } from './soldier'

export type AIState =
  'engage' | 'seekCover' | 'inCover' | 'peek' | 'flank' | 'advance' | 'telegraph' | 'berserk'

export type CoverObstacle = {
  id: number
  x: number
  z: number
  halfW: number
  halfD: number
  yaw: number
  low: boolean // true = 1.12m barrier (can crouch behind & pop up over it)
}

// Solid barriers, bunker edges, and crate clusters matching src/range.ts
export const RANGE_COVER: readonly CoverObstacle[] = [
  { id: 0, x: 5.72, z: 6.43, halfW: 1.78, halfD: 0.36, yaw: -0.18, low: true },
  { id: 1, x: -2.84, z: -5.22, halfW: 1.78, halfD: 0.36, yaw: 0.1, low: true },
  { id: 2, x: -9.0, z: 7.2, halfW: 1.78, halfD: 0.36, yaw: 0, low: true },
  { id: 3, x: 8.0, z: -8.82, halfW: 1.78, halfD: 0.36, yaw: 0.7, low: true },
  { id: 4, x: -5.5, z: 16.0, halfW: 1.78, halfD: 0.36, yaw: 0, low: true },
  { id: 5, x: -15.0, z: -9.0, halfW: 1.78, halfD: 0.36, yaw: 0, low: true },
  // Crate stacks & shipping container flanks (tall cover -> step laterally to peek)
  { id: 6, x: -5.1, z: 7.35, halfW: 1.25, halfD: 0.65, yaw: 0, low: false },
  { id: 7, x: 7.25, z: 4.52, halfW: 1.25, halfD: 0.65, yaw: 0, low: false },
  { id: 8, x: 4.25, z: -6.0, halfW: 1.25, halfD: 0.65, yaw: 0, low: false },
  { id: 9, x: -4.0, z: -1.14, halfW: 0.7, halfD: 0.7, yaw: 0, low: true },
]

export type BotAI = {
  state: AIState
  stateTimer: number
  coverId: number // -1 if none
  coverPos: Vec
  peekPos: Vec
  coverLow: boolean
  coverCrouch: number // 0..0.42m smooth crouch height behind low cover
  flankDir: number // -1 or +1
  grenadeCooldown: number
  laserTime: number // >0 while marksman is painting target with red sniper laser
  laserDuration: number
  laserTarget: Vec
  volleysFired: number
  lastHurtTime: number
  needsCover: boolean
}

export function createBotAI(role: SoldierRole, phase: number): BotAI {
  return {
    state: 'engage',
    stateTimer: 1.4 + (phase % 3) * 0.35,
    coverId: -1,
    coverPos: new V(),
    peekPos: new V(),
    coverLow: false,
    coverCrouch: 0,
    flankDir: phase % 8 < 4 ? 1 : -1,
    grenadeCooldown: role === 'grenadier' ? 2.6 + (phase % 3) * 0.8 : 99,
    laserTime: 0,
    laserDuration: 0.82,
    laserTarget: new V(),
    volleysFired: 0,
    lastHurtTime: -99,
    needsCover: false,
  }
}

export function resetBotAI(ai: BotAI, role: SoldierRole, phase: number) {
  ai.state = 'engage'
  ai.stateTimer = 1.4 + (phase % 3) * 0.35
  ai.coverId = -1
  ai.coverPos.setScalar(0)
  ai.peekPos.setScalar(0)
  ai.coverLow = false
  ai.coverCrouch = 0
  ai.flankDir = phase % 8 < 4 ? 1 : -1
  ai.grenadeCooldown = role === 'grenadier' ? 2.6 + (phase % 3) * 0.8 : 99
  ai.laserTime = 0
  ai.laserDuration = 0.82
  ai.laserTarget.setScalar(0)
  ai.volleysFired = 0
  ai.lastHurtTime = -99
  ai.needsCover = false
}

export type CoverChoice = {
  id: number
  hidePos: Vec
  peekPos: Vec
  low: boolean
}

/**
 * Find the best tactical cover spot for a soldier relative to the player, avoiding claimed spots
 * and ensuring the hide position actually breaks line of sight to the player.
 */
export function findBestCover(
  botPos: Vec,
  playerPos: Vec,
  claimedIds: Set<number>,
  hasLos: (from: Vec, to: Vec) => boolean,
  preferFar = false,
): CoverChoice | null {
  let bestScore = Infinity
  let best: CoverChoice | null = null
  const testHide = new V()
  const testPeek = new V()

  for (const cov of RANGE_COVER) {
    if (claimedIds.has(cov.id)) continue
    const dxB = cov.x - botPos.x
    const dzB = cov.z - botPos.z
    const distBot = Math.hypot(dxB, dzB)
    if (distBot > 13.5) continue

    const dxP = cov.x - playerPos.x
    const dzP = cov.z - playerPos.z
    const distPlayer = Math.hypot(dxP, dzP)
    if (distPlayer < 3.8 || distPlayer > 26) continue

    // Obstacle local axes (tangent along width, normal across depth)
    const cos = Math.cos(cov.yaw)
    const sin = Math.sin(cov.yaw)
    const tx = cos
    const tz = -sin
    const nx = sin
    const nz = cos

    // Pick the side of the obstacle facing AWAY from the player
    const sideDot = dxP * nx + dzP * nz
    const sign = sideDot >= 0 ? 1 : -1
    const offset = cov.halfD + 0.72
    const hx = cov.x + nx * sign * offset
    const hz = cov.z + nz * sign * offset
    if (Math.abs(hx) > 20.4 || Math.abs(hz) > 20.4) continue

    // Verify crouch eye height behind cover is actually shielded from player
    testHide.set(hx, cov.low ? 0.85 : 1.35, hz)
    if (hasLos(testHide, playerPos)) continue

    // Compute peek position: low barriers pop up in place (slight lateral lean); tall cover steps past edge
    let px = hx
    let pz = hz
    if (cov.low) {
      const lean = (botPos.x - cov.x) * tx + (botPos.z - cov.z) * tz >= 0 ? 0.5 : -0.5
      px = hx + tx * lean
      pz = hz + tz * lean
      testPeek.set(px, 1.48, pz)
    } else {
      const sideSign = (botPos.x - cov.x) * tx + (botPos.z - cov.z) * tz >= 0 ? 1 : -1
      const step = cov.halfW + 0.72
      px = cov.x + tx * sideSign * step + nx * sign * (cov.halfD * 0.45)
      pz = cov.z + tz * sideSign * step + nz * sign * (cov.halfD * 0.45)
      testPeek.set(px, 1.45, pz)
      if (!hasLos(testPeek, playerPos)) {
        px = cov.x - tx * sideSign * step + nx * sign * (cov.halfD * 0.45)
        pz = cov.z - tz * sideSign * step + nz * sign * (cov.halfD * 0.45)
        testPeek.set(px, 1.45, pz)
      }
    }

    if (Math.abs(px) > 20.4 || Math.abs(pz) > 20.4) continue
    if (!hasLos(testPeek, playerPos)) continue

    const idealPlayerDist = preferFar ? 14 : 9.5
    const score = distBot + Math.abs(distPlayer - idealPlayerDist) * 0.45 + (cov.low ? -0.8 : 0)
    if (score < bestScore) {
      bestScore = score
      best = {
        id: cov.id,
        hidePos: new V(hx, 0.99, hz),
        peekPos: new V(px, 0.99, pz),
        low: cov.low,
      }
    }
  }

  return best
}

/**
 * Compute initial ballistic velocity for a lobbed grenade arcing from `start` to `target` with gravity `g`.
 */
export function computeGrenadeArc(start: Vec, target: Vec, gravity: number): Vec {
  const dx = target.x - start.x
  const dz = target.z - start.z
  const horiz = Math.hypot(dx, dz)
  const flightTime = Math.min(1.55, Math.max(0.68, horiz / 11.2))
  const vx = dx / flightTime
  const vz = dz / flightTime
  const dy = target.y - start.y
  const vy = (dy + 0.5 * gravity * flightTime * flightTime) / flightTime
  return new V(vx, Math.min(14.5, Math.max(4.8, vy)), vz)
}
