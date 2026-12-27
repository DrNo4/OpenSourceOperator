import { V, type Vec } from './art'
import { ROLES, type SoldierRole } from './soldier'
import type { NavPoint, TacticalNav } from './nav'

export type AIState =
  | 'engage'
  | 'seekCover'
  | 'inCover'
  | 'peek'
  | 'flank'
  | 'advance'
  | 'telegraph'
  | 'berserk'
  | 'reload'
  | 'suppress'
  | 'evade'
  | 'bound'
  | 'support'

export type SquadOrder = 'none' | 'overwatch' | 'flank' | 'push' | 'support'

export type CoverObstacle = {
  id: number
  x: number
  z: number
  halfW: number
  halfD: number
  yaw: number
  low: boolean // true = 1.12m waist-high barrier (kneel behind & pop up over)
  y?: number // floor elevation (0 default, 2.0 on elevated stair platform)
}

// Solid barriers, crate clusters, shipping container flanks, bunker corners, and high-ground platform matching src/range.ts
export const RANGE_COVER: readonly CoverObstacle[] = [
  // 0..5: Low concrete barriers
  { id: 0, x: 5.72, z: 6.43, halfW: 1.78, halfD: 0.36, yaw: -0.18, low: true },
  { id: 1, x: -2.84, z: -5.22, halfW: 1.78, halfD: 0.36, yaw: 0.1, low: true },
  { id: 2, x: -9.0, z: 7.2, halfW: 1.78, halfD: 0.36, yaw: 0, low: true },
  { id: 3, x: 8.0, z: -8.82, halfW: 1.78, halfD: 0.36, yaw: 0.7, low: true },
  { id: 4, x: -5.5, z: 16.0, halfW: 1.78, halfD: 0.36, yaw: 0, low: true },
  { id: 5, x: -15.0, z: -9.0, halfW: 1.78, halfD: 0.36, yaw: 0, low: true },
  // 6..9: Crate stacks
  { id: 6, x: -5.1, z: 7.35, halfW: 1.25, halfD: 0.65, yaw: 0, low: false },
  { id: 7, x: 7.25, z: 4.52, halfW: 1.25, halfD: 0.65, yaw: 0, low: false },
  { id: 8, x: 4.25, z: -6.0, halfW: 1.25, halfD: 0.65, yaw: 0, low: false },
  { id: 9, x: -4.0, z: -1.14, halfW: 0.7, halfD: 0.7, yaw: 0, low: true },
  // 10..15: Ground-level shipping containers (tall corner-peek cover)
  { id: 10, x: 11.4, z: 0.95, halfW: 3.5, halfD: 1.5, yaw: 0, low: false },
  { id: 11, x: 13.0, z: -9.0, halfW: 1.5, halfD: 3.5, yaw: 0, low: false },
  { id: 12, x: -12.0, z: -13.0, halfW: 3.5, halfD: 1.5, yaw: 0, low: false },
  { id: 13, x: 15.0, z: 12.0, halfW: 1.5, halfD: 3.5, yaw: 0, low: false },
  { id: 14, x: -15.0, z: 14.0, halfW: 1.5, halfD: 3.5, yaw: 0, low: false },
  { id: 15, x: 5.0, z: 18.0, halfW: 3.5, halfD: 1.5, yaw: 0, low: false },
  // 16: Range control bunker 01 east/south corner
  { id: 16, x: -10.5, z: -2.7, halfW: 5.3, halfD: 3.6, yaw: 0, low: false },
  // 17: Elevated stair platform overwatch
  { id: 17, x: 16.8, z: -2.8, halfW: 1.35, halfD: 1.5, yaw: 0, low: true, y: 2.0 },
]

export const GRENADE_WINDUP_SEC = 0.26
export const GRENADE_FOLLOW_SEC = 0.28

export type BotAI = {
  state: AIState
  stateTimer: number
  coverId: number // -1 if none
  coverPos: Vec
  peekPos: Vec
  coverLow: boolean
  coverCrouch: number // 0..0.42m smooth crouch height behind low cover
  peekLean: number // -1 (lean left), 0 (none), +1 (lean right) around tall cover
  flankDir: number // -1 or +1
  grenadeCooldown: number
  grenadeWindup: number // >0 counting down to release
  grenadeFollow: number // >0 counting down after release
  grenadeTarget: Vec
  laserTime: number // >0 while marksman is painting target with red sniper laser
  laserDuration: number
  laserTarget: Vec
  volleysFired: number
  lastHurtTime: number
  needsCover: boolean
  // Magazine & tactical reload state
  ammo: number
  reloadTimer: number
  reloadDuration: number
  reloadClickPlayed: boolean
  burstIndex: number
  // Perception (Last Known Position) & target acquisition
  lkp: Vec
  lkpAge: number
  hadLos: boolean
  acqTimer: number
  // Suppression & near-miss flinch
  suppression: number // 0..1
  flinchDuck: number // 0..1 transient duck reflex
  // Navigation & tactical movement
  path: NavPoint[]
  pathIndex: number
  pathTimer: number
  pathGoalX: number
  pathGoalZ: number
  boundTarget: Vec
  evadePos: Vec
  // Squad coordination & casualty awareness
  squadOrder: SquadOrder
  casualtyGlanceTimer: number
  casualtyGlancePos: Vec
  callTag: string
}

export function createBotAI(role: SoldierRole, phase: number): BotAI {
  const spec = ROLES[role]
  return {
    state: 'engage',
    stateTimer: 1.4 + (phase % 3) * 0.35,
    coverId: -1,
    coverPos: new V(),
    peekPos: new V(),
    coverLow: false,
    coverCrouch: 0,
    peekLean: 0,
    flankDir: phase % 8 < 4 ? 1 : -1,
    grenadeCooldown: role === 'grenadier' ? 2.6 + (phase % 3) * 0.8 : 99,
    grenadeWindup: 0,
    grenadeFollow: 0,
    grenadeTarget: new V(),
    laserTime: 0,
    laserDuration: 0.82,
    laserTarget: new V(),
    volleysFired: 0,
    lastHurtTime: -99,
    needsCover: false,
    ammo: spec.magSize,
    reloadTimer: 0,
    reloadDuration: spec.reloadTime,
    reloadClickPlayed: false,
    burstIndex: 0,
    lkp: new V(0, 1.4, 14.3),
    lkpAge: 0,
    hadLos: false,
    acqTimer: 0,
    suppression: 0,
    flinchDuck: 0,
    path: [],
    pathIndex: 0,
    pathTimer: 0,
    pathGoalX: NaN,
    pathGoalZ: NaN,
    boundTarget: new V(),
    evadePos: new V(),
    squadOrder: 'none',
    casualtyGlanceTimer: 0,
    casualtyGlancePos: new V(),
    callTag: '',
  }
}

export function resetBotAI(ai: BotAI, role: SoldierRole, phase: number) {
  const spec = ROLES[role]
  ai.state = 'engage'
  ai.stateTimer = 1.4 + (phase % 3) * 0.35
  ai.coverId = -1
  ai.coverPos.setScalar(0)
  ai.peekPos.setScalar(0)
  ai.coverLow = false
  ai.coverCrouch = 0
  ai.peekLean = 0
  ai.flankDir = phase % 8 < 4 ? 1 : -1
  ai.grenadeCooldown = role === 'grenadier' ? 2.6 + (phase % 3) * 0.8 : 99
  ai.grenadeWindup = 0
  ai.grenadeFollow = 0
  ai.grenadeTarget.setScalar(0)
  ai.laserTime = 0
  ai.laserDuration = 0.82
  ai.laserTarget.setScalar(0)
  ai.volleysFired = 0
  ai.lastHurtTime = -99
  ai.needsCover = false
  ai.ammo = spec.magSize
  ai.reloadTimer = 0
  ai.reloadDuration = spec.reloadTime
  ai.reloadClickPlayed = false
  ai.burstIndex = 0
  ai.lkp.set(0, 1.4, 14.3)
  ai.lkpAge = 0
  ai.hadLos = false
  ai.acqTimer = 0
  ai.suppression = 0
  ai.flinchDuck = 0
  ai.path.length = 0
  ai.pathIndex = 0
  ai.pathTimer = 0
  ai.pathGoalX = NaN
  ai.pathGoalZ = NaN
  ai.boundTarget.setScalar(0)
  ai.evadePos.setScalar(0)
  ai.squadOrder = 'none'
  ai.casualtyGlanceTimer = 0
  ai.casualtyGlancePos.setScalar(0)
  ai.callTag = ''
}

export type CoverChoice = {
  id: number
  hidePos: Vec
  peekPos: Vec
  low: boolean
  peekLean: number // -1 (lean left), 0 (pop up), +1 (lean right)
}

export type CoverSearchOptions = {
  preferFar?: boolean
  preferFlank?: boolean
  flankSign?: number
  preferHighGround?: boolean
  maxBotDist?: number
  nav?: TacticalNav
}

const _testHide = new V()
const _testPeek = new V()

/**
 * Find the best tactical cover spot for a soldier relative to the player, avoiding claimed spots,
 * ensuring the hide position breaks LOS, and choosing tight corner-peek spots with lean directions on tall cover.
 */
export function findBestCover(
  botPos: Vec,
  playerPos: Vec,
  claimedIds: Set<number>,
  hasLos: (from: Vec, to: Vec) => boolean,
  preferFarOrOpts: boolean | CoverSearchOptions = false,
): CoverChoice | null {
  const opts: CoverSearchOptions =
    typeof preferFarOrOpts === 'boolean' ? { preferFar: preferFarOrOpts } : preferFarOrOpts
  const preferFar = !!opts.preferFar
  const preferFlank = !!opts.preferFlank
  const flankSign = opts.flankSign ?? 1
  const preferHigh = !!opts.preferHighGround
  const maxBotDist = opts.maxBotDist ?? (preferFlank ? 18.5 : 14.5)
  const nav = opts.nav

  let bestScore = Infinity
  let bestId = -1
  let bestHx = 0
  let bestHy = 0
  let bestHz = 0
  let bestPx = 0
  let bestPy = 0
  let bestPz = 0
  let bestLow = false
  let bestLean = 0

  // Unit vector from player toward bot (for scoring lateral flanking angle)
  const pbX = botPos.x - playerPos.x
  const pbZ = botPos.z - playerPos.z
  const pbLen = Math.hypot(pbX, pbZ) || 1
  const pFwdX = pbX / pbLen
  const pFwdZ = pbZ / pbLen
  const pSideX = pFwdZ
  const pSideZ = -pFwdX

  for (const cov of RANGE_COVER) {
    if (claimedIds.has(cov.id)) continue
    const baseY = cov.y ?? 0
    const dxB = cov.x - botPos.x
    const dzB = cov.z - botPos.z
    const distBot = Math.hypot(dxB, dzB)
    if (distBot > maxBotDist) continue

    const dxP = cov.x - playerPos.x
    const dzP = cov.z - playerPos.z
    const distPlayer = Math.hypot(dxP, dzP)
    if (distPlayer < 3.8 || distPlayer > 28) continue

    // Elevated platform overwatch: special open high-ground vantage (ideal for Marksmen & Riflemen!)
    if (baseY > 0.5) {
      if (!preferHigh && !preferFar) continue
      const hx = cov.x + 0.5
      const hz = cov.z
      const px = cov.x - 1.35
      const pz = cov.z
      if (nav && (!nav.isWalkable(hx, hz) || !nav.isWalkable(px, pz))) continue
      const score = distBot * 0.72 + Math.abs(distPlayer - 15) * 0.3 - (preferHigh ? 4.2 : 1.0)
      if (!(score < bestScore)) continue
      _testPeek.set(px, baseY + 1.48, pz)
      if (!hasLos(_testPeek, playerPos)) continue
      bestScore = score
      bestId = cov.id
      bestHx = hx
      bestHy = baseY + 0.99
      bestHz = hz
      bestPx = px
      bestPy = baseY + 0.99
      bestPz = pz
      bestLow = true
      bestLean = 0
      continue
    }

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
    const offset = cov.halfD + (cov.halfD >= 1.2 ? 0.92 : 0.74)

    if (cov.low) {
      const hx = cov.x + nx * sign * offset
      const hz = cov.z + nz * sign * offset
      if (Math.abs(hx) > 20.3 || Math.abs(hz) > 20.3) continue
      if (nav && !nav.isWalkable(hx, hz)) continue

      const leanSide = (botPos.x - cov.x) * tx + (botPos.z - cov.z) * tz >= 0 ? 0.45 : -0.45
      const px = hx + tx * leanSide
      const pz = hz + tz * leanSide
      if (Math.abs(px) > 20.3 || Math.abs(pz) > 20.3) continue

      const idealPlayerDist = preferFar ? 14 : 9.5
      let score = distBot + Math.abs(distPlayer - idealPlayerDist) * 0.45 - 0.8
      if (preferFlank) {
        const lateral = (hx - playerPos.x) * pSideX + (hz - playerPos.z) * pSideZ
        score -= lateral * flankSign * 0.35
      }
      if (!(score < bestScore)) continue

      // Verify crouch eye height behind low barrier is shielded from player
      _testHide.set(hx, 0.85, hz)
      if (hasLos(_testHide, playerPos)) continue

      _testPeek.set(px, 1.48, pz)
      if (!hasLos(_testPeek, playerPos)) continue

      bestScore = score
      bestId = cov.id
      bestHx = hx
      bestHy = 0.99
      bestHz = hz
      bestPx = px
      bestPy = 0.99
      bestPz = pz
      bestLow = true
      bestLean = 0
    } else {
      // Tall cover (crate stacks, shipping containers, bunker): tuck tightly near the closest clear corner
      // and compute a realistic corner-lean peek instead of walking 4m into the open!
      const prefSide = (botPos.x - cov.x) * tx + (botPos.z - cov.z) * tz >= 0 ? 1 : -1
      const altSide = -prefSide
      const halfHide = Math.max(0, cov.halfW - 0.48)
      const peekStep = cov.halfW + 0.62
      const hideOffX = nx * sign * offset
      const hideOffZ = nz * sign * offset
      const peekOffX = nx * sign * (cov.halfD + 0.35)
      const peekOffZ = nz * sign * (cov.halfD + 0.35)
      const idealPlayerDist = preferFar ? 14.5 : 9.8
      const distPenalty = Math.abs(distPlayer - idealPlayerDist) * 0.45

      const hideAlong1 = prefSide * halfHide
      const hx1 = cov.x + tx * hideAlong1 + hideOffX
      const hz1 = cov.z + tz * hideAlong1 + hideOffZ
      const px1 = cov.x + tx * prefSide * peekStep + peekOffX
      const pz1 = cov.z + tz * prefSide * peekStep + peekOffZ
      const ok1 =
        Math.abs(hx1) <= 20.2 &&
        Math.abs(hz1) <= 20.2 &&
        Math.abs(px1) <= 20.2 &&
        Math.abs(pz1) <= 20.2 &&
        (!nav || (nav.isWalkable(hx1, hz1) && nav.isWalkable(px1, pz1)))
      let s1 = Infinity
      if (ok1) {
        s1 = Math.hypot(hx1 - botPos.x, hz1 - botPos.z) + distPenalty
        if (preferFlank) {
          const lateral = (px1 - playerPos.x) * pSideX + (pz1 - playerPos.z) * pSideZ
          s1 -= lateral * flankSign * 0.42
        }
      }

      const hideAlong2 = altSide * halfHide
      const hx2 = cov.x + tx * hideAlong2 + hideOffX
      const hz2 = cov.z + tz * hideAlong2 + hideOffZ
      const px2 = cov.x + tx * altSide * peekStep + peekOffX
      const pz2 = cov.z + tz * altSide * peekStep + peekOffZ
      const ok2 =
        Math.abs(hx2) <= 20.2 &&
        Math.abs(hz2) <= 20.2 &&
        Math.abs(px2) <= 20.2 &&
        Math.abs(pz2) <= 20.2 &&
        (!nav || (nav.isWalkable(hx2, hz2) && nav.isWalkable(px2, pz2)))
      let s2 = Infinity
      if (ok2) {
        s2 = Math.hypot(hx2 - botPos.x, hz2 - botPos.z) + distPenalty
        if (preferFlank) {
          const lateral = (px2 - playerPos.x) * pSideX + (pz2 - playerPos.z) * pSideZ
          s2 -= lateral * flankSign * 0.42
        }
      }

      // Skip all raycasts when neither side can improve on the current best score
      if ((!ok1 || !(s1 < bestScore)) && (!ok2 || !(s2 < bestScore))) continue

      // Check prefSide first whenever ok1 to preserve original `break` semantics even when
      // preferFlank yields s1 >= bestScore && s2 < bestScore.
      if (ok1) {
        _testHide.set(hx1, 1.38, hz1)
        if (!hasLos(_testHide, playerPos)) {
          _testPeek.set(px1, 1.45, pz1)
          if (hasLos(_testPeek, playerPos)) {
            if (s1 < bestScore) {
              // Determine soldier-local lean direction (+1 right, -1 left) when facing player from peekPos
              const toPlX = playerPos.x - px1
              const toPlZ = playerPos.z - pz1
              const plLen = Math.hypot(toPlX, toPlZ) || 1
              // Soldier's local right vector (-X in rig) points at (-toPlZ, toPlX) / plLen
              const rightX = -toPlZ / plLen
              const rightZ = toPlX / plLen
              const stepDirX = px1 - hx1
              const stepDirZ = pz1 - hz1
              bestScore = s1
              bestId = cov.id
              bestHx = hx1
              bestHy = 0.99
              bestHz = hz1
              bestPx = px1
              bestPy = 0.99
              bestPz = pz1
              bestLow = false
              bestLean = stepDirX * rightX + stepDirZ * rightZ >= 0 ? 1 : -1
            }
            continue
          }
        }
      }

      if (ok2 && s2 < bestScore) {
        _testHide.set(hx2, 1.38, hz2)
        if (!hasLos(_testHide, playerPos)) {
          _testPeek.set(px2, 1.45, pz2)
          if (hasLos(_testPeek, playerPos)) {
            // Determine soldier-local lean direction (+1 right, -1 left) when facing player from peekPos
            const toPlX = playerPos.x - px2
            const toPlZ = playerPos.z - pz2
            const plLen = Math.hypot(toPlX, toPlZ) || 1
            // Soldier's local right vector (-X in rig) points at (-toPlZ, toPlX) / plLen
            const rightX = -toPlZ / plLen
            const rightZ = toPlX / plLen
            const stepDirX = px2 - hx2
            const stepDirZ = pz2 - hz2
            bestScore = s2
            bestId = cov.id
            bestHx = hx2
            bestHy = 0.99
            bestHz = hz2
            bestPx = px2
            bestPy = 0.99
            bestPz = pz2
            bestLow = false
            bestLean = stepDirX * rightX + stepDirZ * rightZ >= 0 ? 1 : -1
          }
        }
      }
    }
  }

  if (bestId < 0) return null
  return {
    id: bestId,
    hidePos: new V(bestHx, bestHy, bestHz),
    peekPos: new V(bestPx, bestPy, bestPz),
    low: bestLow,
    peekLean: bestLean,
  }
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

export type SquadMemberView = {
  index: number
  role: SoldierRole
  alive: boolean
  pos: Vec
  hasLos: boolean
  injured: boolean
  suppressed: number
  ai: BotAI
}

export type RadioEvent = 'contact' | 'flank' | 'frag' | 'reload' | 'manDown' | 'suppress'

/**
 * Centralized fireteam blackboard coordinating shared Last Known Position (LKP),
 * fix-and-maneuver overwatch/flank roles, casualty reactions, and radio throttling.
 */
export class SquadCoordinator {
  sharedLkp = new V(0, 1.4, 14.3)
  lastSeenTime = -99
  playerOutOfSightTime = 0
  lastCasualtyPos = new V()
  lastCasualtyTime = -99
  lastGrenadeTime = -99
  lastRadioTime = -99
  private contactAnnounced = false

  reset() {
    this.sharedLkp.set(0, 1.4, 14.3)
    this.lastSeenTime = -99
    this.playerOutOfSightTime = 0
    this.lastCasualtyPos.setScalar(0)
    this.lastCasualtyTime = -99
    this.lastGrenadeTime = -99
    this.lastRadioTime = -99
    this.contactAnnounced = false
  }

  canRadio(worldTime: number, minGap = 2.0): boolean {
    if (worldTime - this.lastRadioTime < minGap) return false
    this.lastRadioTime = worldTime
    return true
  }

  notifyPlayerGunshot(playerPos: Vec, worldTime: number) {
    // Gunfire alerts soldiers to the approximate firing location (hearing perception)
    this.sharedLkp.copy(playerPos)
    this.sharedLkp.y = Math.max(1.1, playerPos.y - 0.15)
    this.lastSeenTime = Math.max(this.lastSeenTime, worldTime - 0.2)
  }

  recordCasualty(pos: Vec, worldTime: number, members: readonly SquadMemberView[]): boolean {
    this.lastCasualtyPos.copy(pos)
    this.lastCasualtyTime = worldTime
    let alertedAny = false
    for (const m of members) {
      if (!m.alive) continue
      const d = m.pos.distanceTo(pos)
      if (d < 11.5) {
        m.ai.casualtyGlancePos.copy(pos)
        m.ai.casualtyGlanceTimer = 0.65
        m.ai.needsCover = true
        m.ai.suppression = Math.min(1, m.ai.suppression + 0.25 * ROLES[m.role].suppressResist)
        alertedAny = true
      }
    }
    return alertedAny
  }

  /**
   * Assign fireteam roles (Fix & Flank / Bounding Overwatch / Medic Support) across living soldiers.
   * Returns an optional throttled RadioEvent when major tactical state changes happen.
   */
  update(
    worldTime: number,
    dt: number,
    playerPos: Vec,
    members: readonly SquadMemberView[],
  ): RadioEvent | null {
    let anyLos = false
    let aliveCount = 0
    let injuredCount = 0

    for (const m of members) {
      if (!m.alive) continue
      aliveCount++
      if (m.injured) injuredCount++
      if (m.hasLos) {
        anyLos = true
        this.sharedLkp.copy(playerPos)
        this.sharedLkp.y = Math.max(1.0, playerPos.y - 0.2)
        this.lastSeenTime = worldTime
      }
    }

    if (anyLos) {
      this.playerOutOfSightTime = 0
    } else if (aliveCount > 0) {
      this.playerOutOfSightTime += dt
    }

    // Reset orders before fresh assignment
    for (const m of members) m.ai.squadOrder = 'none'
    if (aliveCount === 0) return null

    let radio: RadioEvent | null = null
    if (anyLos && !this.contactAnnounced) {
      this.contactAnnounced = true
      if (this.canRadio(worldTime, 1.2)) radio = 'contact'
    }

    // 1. Pick base-of-fire / overwatch suppressor (Heavy > Marksman > Rifleman with LOS or clearest lane)
    let overwatchIdx = -1
    let bestOverScore = -Infinity
    for (const m of members) {
      if (!m.alive) continue
      let s = m.hasLos ? 4 : 0
      if (m.role === 'heavy') s += 4.5
      else if (m.role === 'marksman') s += 3.5
      else if (m.role === 'rifleman') s += 2.5
      else if (m.role === 'grenadier') s += 2.0
      else if (m.role === 'medic') s += 1.0
      s -= m.suppressed * 2.5
      if (m.ai.reloadTimer > 0) s -= 4
      if (s > bestOverScore) {
        bestOverScore = s
        overwatchIdx = m.index
      }
    }
    if (overwatchIdx >= 0) {
      const ov = members.find((m) => m.index === overwatchIdx)
      if (ov) ov.ai.squadOrder = ov.role === 'heavy' ? 'push' : 'overwatch'
    }

    // 2. Assign flankers (Recon Scouts always flank; if >= 2 soldiers alive, nominate a mobile Rifleman too)
    let flankCount = 0
    let flankSide = 1
    for (const m of members) {
      if (!m.alive || m.index === overwatchIdx) continue
      if (m.role === 'recon') {
        m.ai.squadOrder = 'flank'
        m.ai.flankDir = flankSide
        flankSide = -flankSide
        flankCount++
      } else if (m.role === 'heavy') {
        m.ai.squadOrder = 'push'
      } else if (m.role === 'medic' && injuredCount > 0) {
        m.ai.squadOrder = 'support'
      } else if (
        aliveCount >= 2 &&
        flankCount < 2 &&
        (m.role === 'rifleman' || this.playerOutOfSightTime > 1.2)
      ) {
        m.ai.squadOrder = 'flank'
        m.ai.flankDir = flankSide
        flankSide = -flankSide
        flankCount++
      } else {
        m.ai.squadOrder = 'overwatch'
      }
    }

    // 3. Field Medic proximity rally: boosts suppression recovery of nearby squadmates!
    for (const med of members) {
      if (!med.alive || med.role !== 'medic') continue
      for (const ally of members) {
        if (!ally.alive || ally === med) continue
        if (med.pos.distanceTo(ally.pos) < 5.2) {
          ally.ai.suppression = Math.max(0, ally.ai.suppression - dt * 0.25)
        }
      }
    }

    return radio
  }
}
