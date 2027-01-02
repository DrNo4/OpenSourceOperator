import { V, type Vec } from './art'
import { ROLES, type SoldierRole, type SoldierTeam } from './soldier'
import type { NavHazard, NavPoint, TacticalNav } from './nav'
import type { VipBunkerSpot } from './sector'
import type { VipPhase } from './mission'

export type AILevel = 'standard' | 'advanced' | 'apex'
export type ThreatTier = 'garrison' | 'hardened' | 'supersoldier' | 'citadel'

export type ThreatProfile = {
  id: ThreatTier
  label: string
  shortLabel: string
  summary: string
  damageMult: number
  shotSpeedMult: number
  fireRateMult: number
  accuracyMult: number
  rockets: boolean
  heavyRockets: boolean
  combos: boolean
  rocketCooldownMult: number
  burstBonus: number
  clotDelayMult: number
  combatLosRange: number
  dashEnabled: boolean
}

export const THREAT_ORDER: readonly ThreatTier[] = ['garrison', 'hardened', 'supersoldier', 'citadel']

export const THREAT_PROFILES: Record<ThreatTier, ThreatProfile> = {
  garrison: {
    id: 'garrison',
    label: 'Tier 1 · Garrison (Easy)',
    shortLabel: 'T1 GARRISON',
    summary:
      'Early-game outpost baseline: real high-velocity bullets with looser accuracy, lighter bursts, gentler damage, and no rockets or hybrid weapon combos.',
    damageMult: 0.6,
    shotSpeedMult: 1.0,
    fireRateMult: 0.65,
    accuracyMult: 1.5,
    rockets: false,
    heavyRockets: false,
    combos: false,
    rocketCooldownMult: 1.5,
    burstBonus: -1,
    clotDelayMult: 0.72,
    combatLosRange: 72,
    dashEnabled: false,
  },
  hardened: {
    id: 'hardened',
    label: 'Tier 2 · Hardened Outpost (Medium)',
    shortLabel: 'T2 HARDENED',
    summary:
      'Mid-game fortified outpost: disciplined rifle fire, Super Soldier weapon combos (CQB shotgun, thermal medic, sidearms), smoke pushes, combat dashes, and Grenadier rockets.',
    damageMult: 0.85,
    shotSpeedMult: 1.0,
    fireRateMult: 0.85,
    accuracyMult: 1.15,
    rockets: true,
    heavyRockets: false,
    combos: true,
    rocketCooldownMult: 1.3,
    burstBonus: 0,
    clotDelayMult: 0.88,
    combatLosRange: 88,
    dashEnabled: true,
  },
  supersoldier: {
    id: 'supersoldier',
    label: 'Tier 3 · Super Soldier Force (Hard)',
    shortLabel: 'T3 SUPER SOLDIER',
    summary:
      'Full Super Soldier opposition: lethal precision ballistics, full dual-weapon combos, Heavy shoulder rocket pods + Grenadier rockets, counter-sniper duels, and Overlook assaults.',
    damageMult: 1.0,
    shotSpeedMult: 1.0,
    fireRateMult: 1.0,
    accuracyMult: 1.0,
    rockets: true,
    heavyRockets: true,
    combos: true,
    rocketCooldownMult: 1.0,
    burstBonus: 0,
    clotDelayMult: 1.0,
    combatLosRange: 98,
    dashEnabled: true,
  },
  citadel: {
    id: 'citadel',
    label: 'Tier 4 · Apex Citadel (Extreme)',
    shortLabel: 'T4 CITADEL',
    summary:
      'Endgame stronghold stress-test for late-game tech (Lightsaber, Railgun, Air Strike): razor-sharp marksmanship, heavy damage, rapid rocket & grenade salvos, and relentless pressure.',
    damageMult: 1.35,
    shotSpeedMult: 1.0,
    fireRateMult: 1.25,
    accuracyMult: 0.76,
    rockets: true,
    heavyRockets: true,
    combos: true,
    rocketCooldownMult: 0.72,
    burstBonus: 1,
    clotDelayMult: 1.18,
    combatLosRange: 108,
    dashEnabled: true,
  },
}

export type AIProfile = {
  level: AILevel
  label: string
  summary: string
  smart: boolean
  leadFactor: number // 0..1 ballistic velocity lead multiplier
  velSmoothRate: number // Hz exponential smoothing on observed player velocity
  stealthWeight: number // A* sightline-exposure routing cost
  acqMult: number // multiplier on initial target-acquisition delay
  fireCadenceMult: number // multiplier on cooldown between bursts
  peekFeintChance: number // probability of reacting when player hard-scopes peek corner
  barrelOpportunism: boolean // intentionally shoot red barrels near player
  crossfireWeight: number // angular spread weight in cover & flank scoring
  peelBackDist: number // CQB kite/peel-back trigger distance (m)
  reloadPunish: boolean // push when player is spotted reloading
  guardAdapt: boolean // counter-tactics after player deflects rounds
  shootAndScootShots: number // marksman shots before relocating vantage
  medicRallyRate: number // suppression/s cleared by nearby Field Medic
}

export const AI_PROFILES: Record<AILevel, AIProfile> = {
  standard: {
    level: 'standard',
    label: 'Standard (Classic)',
    summary: 'Classic tactical fireteam AI with cover, flanking, suppression, and grenade telegraphs.',
    smart: false,
    leadFactor: 0,
    velSmoothRate: 0,
    stealthWeight: 0,
    acqMult: 1,
    fireCadenceMult: 1,
    peekFeintChance: 0,
    barrelOpportunism: false,
    crossfireWeight: 0,
    peelBackDist: 0,
    reloadPunish: false,
    guardAdapt: false,
    shootAndScootShots: 99,
    medicRallyRate: 0.25,
  },
  advanced: {
    level: 'advanced',
    label: 'Advanced (Smart Squad)',
    summary:
      'Stealth view-cone flanking, crossfire pincers, ballistic lead, destructible cover & barrel traps, peek feints, and counter-tactics.',
    smart: true,
    leadFactor: 0.68,
    velSmoothRate: 5.5,
    stealthWeight: 2.35,
    acqMult: 0.85,
    fireCadenceMult: 0.94,
    peekFeintChance: 0.88,
    barrelOpportunism: true,
    crossfireWeight: 1.25,
    peelBackDist: 5.0,
    reloadPunish: true,
    guardAdapt: true,
    shootAndScootShots: 2,
    medicRallyRate: 0.5,
  },
  apex: {
    level: 'apex',
    label: 'Apex (Spec-Ops)',
    summary:
      'Elite Spec-Ops tempo: tight ballistic lead, aggressive pincer crossfires, instant cover displacement, corner-swap feints, and relentless counter-play.',
    smart: true,
    leadFactor: 0.88,
    velSmoothRate: 8.5,
    stealthWeight: 3.4,
    acqMult: 0.65,
    fireCadenceMult: 0.84,
    peekFeintChance: 1.0,
    barrelOpportunism: true,
    crossfireWeight: 1.85,
    peelBackDist: 5.8,
    reloadPunish: true,
    guardAdapt: true,
    shootAndScootShots: 1,
    medicRallyRate: 0.68,
  },
}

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
  | 'vipBunker'
  | 'vipBreakout'
  | 'vipHoldout'
  | 'escort'
  | 'highOverwatch'

export type SquadOrder =
  | 'none'
  | 'overwatch'
  | 'flank'
  | 'push'
  | 'support'
  | 'coverAlly'
  | 'bound'
  | 'vipProtect'
  | 'escort'
  | 'highOverwatch'
export type GuardAlertState = 'patrol' | 'suspicious' | 'alert'

export type CoverObstacle = {
  id: number
  x: number
  z: number
  halfW: number
  halfD: number
  yaw: number
  low: boolean // true = 1.12m waist-high barrier (kneel behind & pop up over)
  y?: number // floor elevation (0 default, 2.0 on range platform, 3.6 on compound terrace)
  platformOverwatch?: boolean // true = Dustfall Range open stair platform special offset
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
  { id: 17, x: 16.8, z: -2.8, halfW: 1.35, halfD: 1.5, yaw: 0, low: true, y: 2.0, platformOverwatch: true },
]

export const GRENADE_WINDUP_SEC = 0.26
export const GRENADE_FOLLOW_SEC = 0.28
export const ROCKET_WINDUP_SEC = 0.66

export type BotAI = {
  state: AIState
  stateTimer: number
  coverId: number // -1 if none
  coverPos: Vec
  peekPos: Vec
  altCoverPos: Vec
  altPeekPos: Vec
  altPeekLean: number
  hasAltCorner: boolean
  cornerSwaps: number
  peekFeints: number
  excludeCoverId: number
  coverLow: boolean
  coverCrouch: number // 0..0.42m smooth crouch height behind low cover
  peekLean: number // -1 (lean left), 0 (none), +1 (lean right) around tall cover
  flankDir: number // -1 or +1
  desiredAngle: number // crossfire azimuth around player (rad)
  hasDesiredAngle: boolean
  grenadeCooldown: number
  grenadeWindup: number // >0 counting down to release
  grenadeFollow: number // >0 counting down after release
  grenadeTarget: Vec
  rocketCooldown: number
  rocketWindup: number // >0 counting down to rocket launch telegraph
  rocketWindupDuration: number
  rocketTarget: Vec
  dashTimer: number
  dashCooldown: number
  dashDirX: number
  dashDirZ: number
  smokeCooldown: number
  sniperContactTimer: number
  laserTime: number // >0 while marksman is painting target with red sniper laser
  laserDuration: number
  laserTarget: Vec
  volleysFired: number
  shotsFromCover: number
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
  // Squad coordination, medic triage & reactive counter-tactics
  squadOrder: SquadOrder
  casualtyGlanceTimer: number
  casualtyGlancePos: Vec
  ralliedByMedic: number // 0..1 poise/stagger stabilization from nearby Field Medic
  displacing: boolean
  shiftingCorner: boolean
  barrelShotTimer: number
  peelBackTimer: number
  pressTimer: number
  callTag: string
  // Mission stealth patrol & awareness state (unused in Sandbox mode where alertState stays 'alert')
  alertState: GuardAlertState
  spotTimer: number
  patrolPoints: readonly [number, number][]
  patrolIdx: number
  patrolPause: number
  postYaw: number
  isHvt: boolean
  zone:
    | 'exterior'
    | 'courtyard'
    | 'lab'
    | 'command'
    | 'checkpoint'
    | 'west_ridge'
    | 'east_depot'
    | 'citadel'
    | 'outpost'
    | 'relay'
    | 'depot'
  // Multi-base open-world territory ownership, garrison home anchor, counter-raid target & A-Life virtualization
  baseId?: string
  isGarrison?: boolean
  garrisonHome?: Vec
  raidTargetBaseId?: string
  assaultTargetBaseId?: string
  virtualSquadId?: string
  poiId?: string
  // VIP protection, escort & dynamic evacuation state
  escortSlot: number // -1 = none, 0 = lead rear-guard, 1 = point-man/west guard, 2 = frag/flank denial, 3 = close medic shield
  vipGoal: Vec
  vipGoalLow: boolean
  vipRouteId: number
  vipLowerRouteId: number
  vipWaypointIdx: number
  vipRelocateTimer: number
  vipDashTimer: number
  vipDashCooldown: number
  extracted: boolean
  // Faction AI targeting, enemy QRF radio telegraph & gunship fast-rope insertion
  team: SoldierTeam
  targetBotIndex: number // -1 = player, >= 0 = opposing bot index
  targetSwitchTimer: number
  qrfCallTimer: number
  qrfCallDuration: number
  fastRopeTimer: number
  fastRopeDuration: number
  fastRopeStartY: number
  fastRopeEndY: number
}

export function createBotAI(role: SoldierRole, phase: number, team: SoldierTeam = 'enemy'): BotAI {
  const spec = ROLES[role]
  return {
    state: 'engage',
    stateTimer: 1.4 + (phase % 3) * 0.35,
    coverId: -1,
    coverPos: new V(),
    peekPos: new V(),
    altCoverPos: new V(),
    altPeekPos: new V(),
    altPeekLean: 0,
    hasAltCorner: false,
    cornerSwaps: 0,
    peekFeints: 0,
    excludeCoverId: -1,
    coverLow: false,
    coverCrouch: 0,
    peekLean: 0,
    flankDir: phase % 8 < 4 ? 1 : -1,
    desiredAngle: 0,
    hasDesiredAngle: false,
    grenadeCooldown:
      role === 'grenadier' ? 2.4 + (phase % 3) * 0.75 : role === 'rifleman' ? 6.8 + (phase % 4) * 1.1 : 99,
    grenadeWindup: 0,
    grenadeFollow: 0,
    grenadeTarget: new V(),
    rocketCooldown:
      role === 'grenadier' ? 3.2 + (phase % 3) * 0.9 : role === 'heavy' ? 4.4 + (phase % 3) * 1.0 : 99,
    rocketWindup: 0,
    rocketWindupDuration: ROCKET_WINDUP_SEC,
    rocketTarget: new V(),
    dashTimer: 0,
    dashCooldown: 1.2 + (phase % 3) * 0.6,
    dashDirX: 0,
    dashDirZ: 0,
    smokeCooldown: role === 'medic' || role === 'recon' ? 2.5 + (phase % 3) * 0.8 : 99,
    sniperContactTimer: 0,
    laserTime: 0,
    laserDuration: 0.82,
    laserTarget: new V(),
    volleysFired: 0,
    shotsFromCover: 0,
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
    ralliedByMedic: 0,
    displacing: false,
    shiftingCorner: false,
    barrelShotTimer: 0,
    peelBackTimer: 0,
    pressTimer: 0,
    callTag: '',
    alertState: 'alert',
    spotTimer: 0,
    patrolPoints: [],
    patrolIdx: 0,
    patrolPause: 0,
    postYaw: 0,
    isHvt: false,
    zone: 'courtyard',
    baseId: undefined,
    isGarrison: false,
    garrisonHome: undefined,
    raidTargetBaseId: undefined,
    assaultTargetBaseId: undefined,
    virtualSquadId: undefined,
    poiId: undefined,
    escortSlot: -1,
    vipGoal: new V(),
    vipGoalLow: true,
    vipRouteId: -1,
    vipLowerRouteId: -1,
    vipWaypointIdx: 0,
    vipRelocateTimer: 0,
    vipDashTimer: 0,
    vipDashCooldown: 0,
    extracted: false,
    team,
    targetBotIndex: -1,
    targetSwitchTimer: 0,
    qrfCallTimer: 0,
    qrfCallDuration: 3.2,
    fastRopeTimer: 0,
    fastRopeDuration: 0.72,
    fastRopeStartY: 0,
    fastRopeEndY: 0,
  }
}

export function resetBotAI(ai: BotAI, role: SoldierRole, phase: number) {
  const spec = ROLES[role]
  ai.state = 'engage'
  ai.stateTimer = 1.4 + (phase % 3) * 0.35
  ai.coverId = -1
  ai.coverPos.setScalar(0)
  ai.peekPos.setScalar(0)
  ai.altCoverPos.setScalar(0)
  ai.altPeekPos.setScalar(0)
  ai.altPeekLean = 0
  ai.hasAltCorner = false
  ai.cornerSwaps = 0
  ai.peekFeints = 0
  ai.excludeCoverId = -1
  ai.coverLow = false
  ai.coverCrouch = 0
  ai.peekLean = 0
  ai.flankDir = phase % 8 < 4 ? 1 : -1
  ai.desiredAngle = 0
  ai.hasDesiredAngle = false
  ai.grenadeCooldown =
    role === 'grenadier' ? 2.4 + (phase % 3) * 0.75 : role === 'rifleman' ? 6.8 + (phase % 4) * 1.1 : 99
  ai.grenadeWindup = 0
  ai.grenadeFollow = 0
  ai.grenadeTarget.setScalar(0)
  ai.rocketCooldown =
    role === 'grenadier' ? 3.2 + (phase % 3) * 0.9 : role === 'heavy' ? 4.4 + (phase % 3) * 1.0 : 99
  ai.rocketWindup = 0
  ai.rocketWindupDuration = ROCKET_WINDUP_SEC
  ai.rocketTarget.setScalar(0)
  ai.dashTimer = 0
  ai.dashCooldown = 1.2 + (phase % 3) * 0.6
  ai.dashDirX = 0
  ai.dashDirZ = 0
  ai.smokeCooldown = role === 'medic' || role === 'recon' ? 2.5 + (phase % 3) * 0.8 : 99
  ai.sniperContactTimer = 0
  ai.laserTime = 0
  ai.laserDuration = 0.82
  ai.laserTarget.setScalar(0)
  ai.volleysFired = 0
  ai.shotsFromCover = 0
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
  ai.ralliedByMedic = 0
  ai.displacing = false
  ai.shiftingCorner = false
  ai.barrelShotTimer = 0
  ai.peelBackTimer = 0
  ai.pressTimer = 0
  ai.callTag = ''
  ai.alertState = 'alert'
  ai.spotTimer = 0
  ai.patrolIdx = 0
  ai.patrolPause = 0
  ai.escortSlot = -1
  ai.vipGoal.setScalar(0)
  ai.vipGoalLow = true
  ai.vipRouteId = -1
  ai.vipLowerRouteId = -1
  ai.vipWaypointIdx = 0
  ai.vipRelocateTimer = 0
  ai.vipDashTimer = 0
  ai.vipDashCooldown = 0
  ai.extracted = false
  ai.assaultTargetBaseId = undefined
  ai.targetBotIndex = -1
  ai.targetSwitchTimer = 0
  ai.qrfCallTimer = 0
  ai.fastRopeTimer = 0
}

export type CoverChoice = {
  id: number
  hidePos: Vec
  peekPos: Vec
  low: boolean
  peekLean: number // -1 (lean left), 0 (pop up), +1 (lean right)
  altHidePos?: Vec
  altPeekPos?: Vec
  altPeekLean?: number
}

export type CoverSearchOptions = {
  preferFar?: boolean
  preferFlank?: boolean
  flankSign?: number
  preferHighGround?: boolean
  preferTall?: boolean
  maxBotDist?: number
  nav?: TacticalNav
  excludeCoverId?: number
  isCoverIntact?: (coverId: number) => boolean
  desiredAngle?: number
  allyAngles?: readonly number[]
  crossfireWeight?: number
  hazards?: readonly NavHazard[]
  hazardCount?: number
  playerFwdX?: number
  playerFwdZ?: number
  wantAltCorner?: boolean
  coverList?: readonly CoverObstacle[]
  boundsLimit?: number
}

const _testHide = new V()
const _testPeek = new V()

function computeCornerLean(
  hx: number,
  hz: number,
  px: number,
  pz: number,
  playerX: number,
  playerZ: number,
): number {
  const toPlX = playerX - px
  const toPlZ = playerZ - pz
  const plLen = Math.hypot(toPlX, toPlZ) || 1
  const rightX = -toPlZ / plLen
  const rightZ = toPlX / plLen
  return (px - hx) * rightX + (pz - hz) * rightZ >= 0 ? 1 : -1
}

function angleDiffAbs(a: number, b: number): number {
  let d = (a - b + Math.PI) % (Math.PI * 2)
  if (d < 0) d += Math.PI * 2
  return Math.abs(d - Math.PI)
}

function scoreTacticalSpot(px: number, pz: number, playerPos: Vec, opts: CoverSearchOptions): number {
  let bonus = 0
  const cw = opts.crossfireWeight ?? 0
  if (cw > 0) {
    const spotAng = Math.atan2(px - playerPos.x, pz - playerPos.z)
    if (opts.desiredAngle !== undefined) {
      const err = angleDiffAbs(spotAng, opts.desiredAngle)
      bonus += err * cw
    }
    if (opts.allyAngles && opts.allyAngles.length > 0) {
      let minSep = Math.PI
      for (let i = 0; i < opts.allyAngles.length; i++) {
        const sep = angleDiffAbs(spotAng, opts.allyAngles[i])
        if (sep < minSep) minSep = sep
      }
      // Strongly discourage clustering on the exact same firing line as a teammate
      if (minSep < 0.65) bonus += (0.65 - minSep) * cw * 2.2
    }
  }
  // Prefer cover angles outside the player's direct forward crosshair cone
  if (opts.playerFwdX !== undefined && opts.playerFwdZ !== undefined) {
    const dx = px - playerPos.x
    const dz = pz - playerPos.z
    const d = Math.hypot(dx, dz) || 1
    const dot = (dx / d) * opts.playerFwdX + (dz / d) * opts.playerFwdZ
    if (dot > 0.6) bonus += (dot - 0.6) * 2.6
  }
  // Penalize cover spots right beside active blast hazards (or mildly near intact red barrels)
  const hCount = opts.hazardCount ?? opts.hazards?.length ?? 0
  if (opts.hazards && hCount > 0) {
    for (let i = 0; i < hCount; i++) {
      const hz = opts.hazards[i]
      const hd = Math.hypot(px - hz.x, pz - hz.z)
      if (hd < hz.radius) {
        const weight = hz.radius >= 4.5 ? 6.5 : 1.1
        bonus += (1 - hd / hz.radius) * weight
      }
    }
  }
  return bonus
}

/**
 * Find the best tactical cover spot for a soldier relative to the player, avoiding claimed/destroyed
 * spots and blast hazards, ensuring the hide position breaks LOS, optimizing crossfire sector spread,
 * and computing primary + alternate corner-peek spots with lean directions on tall cover.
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
  const preferTall = !!opts.preferTall
  const maxBotDist = opts.maxBotDist ?? (preferFlank ? 22.0 : 16.5)
  const nav = opts.nav
  const excludeId = opts.excludeCoverId ?? -1
  const isCoverIntact = opts.isCoverIntact
  const wantAlt = !!opts.wantAltCorner
  const coverList = opts.coverList ?? RANGE_COVER
  const lowBound = opts.boundsLimit ?? 20.3
  const tallBound = lowBound - 0.1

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
  let hasBestAlt = false
  let bestAltHx = 0
  let bestAltHy = 0
  let bestAltHz = 0
  let bestAltPx = 0
  let bestAltPy = 0
  let bestAltPz = 0
  let bestAltLean = 0

  // Unit vector from player toward bot (for scoring lateral flanking angle)
  const pbX = botPos.x - playerPos.x
  const pbZ = botPos.z - playerPos.z
  const pbLen = Math.hypot(pbX, pbZ) || 1
  const pFwdX = pbX / pbLen
  const pFwdZ = pbZ / pbLen
  const pSideX = pFwdZ
  const pSideZ = -pFwdX

  for (const cov of coverList) {
    if (claimedIds.has(cov.id) || cov.id === excludeId) continue
    if (isCoverIntact && !isCoverIntact(cov.id)) continue
    const baseY = cov.y ?? 0
    const dxB = cov.x - botPos.x
    const dzB = cov.z - botPos.z
    const distBot = Math.hypot(dxB, dzB)
    if (distBot > maxBotDist) continue

    const dxP = cov.x - playerPos.x
    const dzP = cov.z - playerPos.z
    const distPlayer = Math.hypot(dxP, dzP)
    if (distPlayer < 3.8 || distPlayer > 98) continue

    // Elevated platform overwatch: special open high-ground vantage (ideal for Marksmen & Riflemen on Dustfall Range!)
    if (cov.platformOverwatch) {
      if (!preferHigh && !preferFar) continue
      const hx = cov.x + 0.5
      const hz = cov.z
      const px = cov.x - 1.35
      const pz = cov.z
      if (nav && (!nav.isWalkable(hx, hz) || !nav.isWalkable(px, pz))) continue
      const score =
        distBot * 0.72 +
        Math.abs(distPlayer - 15) * 0.3 -
        (preferHigh ? 4.2 : 1.0) +
        scoreTacticalSpot(px, pz, playerPos, opts)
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
      hasBestAlt = false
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
      if (Math.abs(hx) > lowBound || Math.abs(hz) > lowBound) continue
      if (nav && !nav.isWalkable(hx, hz)) continue

      const leanSide = (botPos.x - cov.x) * tx + (botPos.z - cov.z) * tz >= 0 ? 0.45 : -0.45
      const px = hx + tx * leanSide
      const pz = hz + tz * leanSide
      if (Math.abs(px) > lowBound || Math.abs(pz) > lowBound) continue

      const idealPlayerDist = preferFar ? 14 : 9.5
      let score =
        distBot +
        Math.min(18, Math.abs(distPlayer - idealPlayerDist)) * 0.45 -
        0.8 -
        (preferHigh && baseY > 1 ? 3.2 : 0) +
        (preferTall ? 2.6 : 0) +
        scoreTacticalSpot(hx, hz, playerPos, opts)
      if (preferFlank) {
        const lateral = (hx - playerPos.x) * pSideX + (hz - playerPos.z) * pSideZ
        score -= lateral * flankSign * 0.35
      }
      if (!(score < bestScore)) continue

      // Verify crouch eye height behind low barrier is shielded from player
      _testHide.set(hx, baseY + 0.85, hz)
      if (hasLos(_testHide, playerPos)) continue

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
      hasBestAlt = false
    } else {
      // Tall cover (crate stacks, shipping containers, bunker, pillars): tuck tightly near the closest clear corner
      // and compute a realistic corner-lean peek (plus optional alternate corner for corner-swap feints!)
      const prefSide = (botPos.x - cov.x) * tx + (botPos.z - cov.z) * tz >= 0 ? 1 : -1
      const altSide = -prefSide
      const halfHide = Math.max(0, cov.halfW - 0.48)
      const peekStep = cov.halfW + (cov.halfD >= 1.2 ? 0.72 : 0.62)
      const hideOffX = nx * sign * offset
      const hideOffZ = nz * sign * offset
      // Deep obstacles (containers/bunker, halfD >= 1.2): step up toward the front corner along the flank so LOS clears!
      const peekDepth = cov.halfD >= 1.2 ? -cov.halfD * 0.5 : cov.halfD + 0.35
      const peekOffX = nx * sign * peekDepth
      const peekOffZ = nz * sign * peekDepth
      const idealPlayerDist = preferFar ? 14.5 : 9.8
      const distPenalty =
        Math.min(18, Math.abs(distPlayer - idealPlayerDist)) * 0.45 -
        (preferTall ? 1.4 : 0) -
        (preferHigh && baseY > 1 ? 3.2 : 0)

      const hideAlong1 = prefSide * halfHide
      const hx1 = cov.x + tx * hideAlong1 + hideOffX
      const hz1 = cov.z + tz * hideAlong1 + hideOffZ
      const px1 = cov.x + tx * prefSide * peekStep + peekOffX
      const pz1 = cov.z + tz * prefSide * peekStep + peekOffZ
      const ok1 =
        Math.abs(hx1) <= tallBound &&
        Math.abs(hz1) <= tallBound &&
        Math.abs(px1) <= tallBound &&
        Math.abs(pz1) <= tallBound &&
        (!nav || (nav.isWalkable(hx1, hz1) && nav.isWalkable(px1, pz1)))
      let s1 = Infinity
      if (ok1) {
        s1 =
          Math.hypot(hx1 - botPos.x, hz1 - botPos.z) +
          distPenalty +
          scoreTacticalSpot(px1, pz1, playerPos, opts)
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
        Math.abs(hx2) <= tallBound &&
        Math.abs(hz2) <= tallBound &&
        Math.abs(px2) <= tallBound &&
        Math.abs(pz2) <= tallBound &&
        (!nav || (nav.isWalkable(hx2, hz2) && nav.isWalkable(px2, pz2)))
      let s2 = Infinity
      if (ok2) {
        s2 =
          Math.hypot(hx2 - botPos.x, hz2 - botPos.z) +
          distPenalty +
          scoreTacticalSpot(px2, pz2, playerPos, opts)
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
        _testHide.set(hx1, baseY + 1.38, hz1)
        if (!hasLos(_testHide, playerPos)) {
          _testPeek.set(px1, baseY + 1.45, pz1)
          if (hasLos(_testPeek, playerPos)) {
            if (s1 < bestScore) {
              bestScore = s1
              bestId = cov.id
              bestHx = hx1
              bestHy = baseY + 0.99
              bestHz = hz1
              bestPx = px1
              bestPy = baseY + 0.99
              bestPz = pz1
              bestLow = false
              bestLean = computeCornerLean(hx1, hz1, px1, pz1, playerPos.x, playerPos.z)
              hasBestAlt = false
              if (wantAlt && ok2 && Math.hypot(px2 - px1, pz2 - pz1) > 1.2) {
                _testHide.set(hx2, baseY + 1.38, hz2)
                if (!hasLos(_testHide, playerPos)) {
                  _testPeek.set(px2, baseY + 1.45, pz2)
                  if (hasLos(_testPeek, playerPos)) {
                    hasBestAlt = true
                    bestAltHx = hx2
                    bestAltHy = baseY + 0.99
                    bestAltHz = hz2
                    bestAltPx = px2
                    bestAltPy = baseY + 0.99
                    bestAltPz = pz2
                    bestAltLean = computeCornerLean(hx2, hz2, px2, pz2, playerPos.x, playerPos.z)
                  }
                }
              }
            }
            continue
          }
        }
      }

      if (ok2 && s2 < bestScore) {
        _testHide.set(hx2, baseY + 1.38, hz2)
        if (!hasLos(_testHide, playerPos)) {
          _testPeek.set(px2, baseY + 1.45, pz2)
          if (hasLos(_testPeek, playerPos)) {
            bestScore = s2
            bestId = cov.id
            bestHx = hx2
            bestHy = baseY + 0.99
            bestHz = hz2
            bestPx = px2
            bestPy = baseY + 0.99
            bestPz = pz2
            bestLow = false
            bestLean = computeCornerLean(hx2, hz2, px2, pz2, playerPos.x, playerPos.z)
            hasBestAlt = false
          }
        }
      }
    }
  }

  if (bestId < 0) return null
  const result: CoverChoice = {
    id: bestId,
    hidePos: new V(bestHx, bestHy, bestHz),
    peekPos: new V(bestPx, bestPy, bestPz),
    low: bestLow,
    peekLean: bestLean,
  }
  if (hasBestAlt) {
    result.altHidePos = new V(bestAltHx, bestAltHy, bestAltHz)
    result.altPeekPos = new V(bestAltPx, bestAltPy, bestAltPz)
    result.altPeekLean = bestAltLean
  }
  return result
}

export type VipSafeSpotChoice = {
  pos: Vec
  low: boolean
  coverId: number
  hidden: boolean
}

/**
 * Survival-first cover selector for an HVT (Dr. Kestrel).
 * Unlike infantry cover search, this prioritizes BREAKING player LOS, maximizing separation
 * from the player's breach side, and dodging active blast hazards rather than seeking peek angles.
 */
export function findSafeVipCover(
  vipPos: Vec,
  playerPos: Vec,
  spots: readonly VipBunkerSpot[],
  hasLos: (from: Vec, to: Vec) => boolean,
  nav?: TacticalNav,
  hazards?: readonly NavHazard[],
  hazardCount = hazards?.length ?? 0,
): VipSafeSpotChoice | null {
  let bestScore = Infinity
  let bestSpot: VipBunkerSpot | null = null
  let bestHidden = false

  for (let i = 0; i < spots.length; i++) {
    const sp = spots[i]
    if (nav && !nav.isWalkable(sp.x, sp.z)) continue
    const distPlayer = Math.hypot(sp.x - playerPos.x, sp.z - playerPos.z)
    const distVip = Math.hypot(sp.x - vipPos.x, sp.z - vipPos.z)

    // Strongly prefer breaking LOS, staying away from the player's breach side, and avoiding hazards
    let baseScore = -Math.min(26, distPlayer) * 0.65 + distVip * 0.24
    // Prefer staying on the opposite horizontal wing from where the player is pushing
    if (playerPos.x > 5 && sp.side === 'east') baseScore += 3.6
    if (playerPos.x < -7 && sp.side === 'west') baseScore += 3.6
    // Slight preference for staying inside suite over exposed west balcony unless East is actively breached
    if (sp.x < -12 && playerPos.x < 4) baseScore += 2.2
    if (nav) {
      baseScore += nav.exposureAt(sp.x, sp.z) * 4.5
    }
    if (hazards && hazardCount > 0) {
      for (let h = 0; h < hazardCount; h++) {
        const hz = hazards[h]
        const hd = Math.hypot(sp.x - hz.x, sp.z - hz.z)
        if (hd < hz.radius + 1.4) {
          baseScore += (1 - hd / (hz.radius + 1.4)) * 22
        }
      }
    }
    if (!(baseScore < bestScore)) continue

    const eyeY = sp.y + (sp.low ? 0.88 : 1.38)
    _testHide.set(sp.x, eyeY, sp.z)
    const exposed = hasLos(_testHide, playerPos)
    const score = baseScore + (exposed ? 16.0 : 0)
    if (score < bestScore) {
      bestScore = score
      bestSpot = sp
      bestHidden = !exposed
    }
  }

  if (!bestSpot) return null
  return {
    pos: new V(bestSpot.x, bestSpot.y + 0.99, bestSpot.z),
    low: bestSpot.low,
    coverId: bestSpot.coverId ?? -1,
    hidden: bestHidden,
  }
}

/**
 * Compute initial ballistic velocity for a lobbed grenade arcing from `start` to `target` with gravity `g`.
 * Supports both ground-level flushes, flatter indoor/doorway throws (`flightScale < 1`), and high-arc
 * throws onto elevated platforms/containers/rooftops (`flightScale > 1`).
 */
export function computeGrenadeArc(start: Vec, target: Vec, gravity: number, flightScale = 1): Vec {
  const dx = target.x - start.x
  const dz = target.z - start.z
  const horiz = Math.hypot(dx, dz)
  const dy = target.y - start.y
  const baseTime = Math.min(1.65, Math.max(0.68, horiz / 11.2 + Math.max(0, dy) * 0.085))
  const flightTime = Math.min(1.85, Math.max(0.48, baseTime * flightScale))
  const vx = dx / flightTime
  const vz = dz / flightTime
  const vy = (dy + 0.5 * gravity * flightTime * flightTime) / flightTime
  const minVy = flightScale < 0.95 ? 3.4 : 4.8
  const maxVy = flightScale > 1.05 ? 20.5 : 18.5
  return new V(vx, Math.min(maxVy, Math.max(minVy, vy)), vz)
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

export type SquadHvtContext = {
  index: number
  pos: Vec
  phase: VipPhase
  evacPos?: Vec
  routeGoal?: Vec
  exposed?: boolean
  underFire?: boolean
}

export type SquadUpdateContext = {
  aiLevel?: AILevel
  playerReloading?: boolean
  playerGrounded?: boolean
  playerFwd?: Vec
  hvt?: SquadHvtContext
}

export type RadioEvent = 'contact' | 'flank' | 'frag' | 'reload' | 'manDown' | 'suppress'

const CANDIDATE_FLANK_OFFSETS = [1.52, -1.52, 2.25, -2.25, 1.05, -1.05] as const

/**
 * Centralized fireteam blackboard coordinating shared Last Known Position (LKP),
 * observed player velocity tracking, crossfire pincer geometry, bounding overwatch,
 * cover-my-reload discipline, flush-and-ambush coordination, blade-guard adaptation,
 * casualty reactions, and radio throttling.
 */
export class SquadCoordinator {
  sharedLkp = new V(0, 1.4, 14.3)
  estPlayerVel = new V()
  private prevPlayerPos = new V(0, 1.68, 14.3)
  private hasPrevPlayerPos = false
  lastSeenTime = -99
  playerOutOfSightTime = 0
  lastCasualtyPos = new V()
  lastCasualtyTime = -99
  lastGrenadeTime = -99
  lastRocketTime = -99
  lastBarrelShotTime = -99
  lastRadioTime = -99
  guardThreat = 0 // 0..1 raised when squad observes player deflecting rounds
  playerReloadingSeen = false
  playerElevated = false
  playerAirborne = false
  longRangeThreat = false
  reloaderNeedsCover = false
  reloaderPos = new V()
  flushRequested = false
  hvtExposed = false
  hvtUnderFire = false
  aliveCount = 0
  allyAngles: number[] = []
  private assignedAngles: number[] = []
  private boundCycleTimer = 0
  private boundSlot = 0
  private contactAnnounced = false

  reset() {
    this.sharedLkp.set(0, 1.4, 14.3)
    this.estPlayerVel.setScalar(0)
    this.prevPlayerPos.set(0, 1.68, 14.3)
    this.hasPrevPlayerPos = false
    this.lastSeenTime = -99
    this.playerOutOfSightTime = 0
    this.lastCasualtyPos.setScalar(0)
    this.lastCasualtyTime = -99
    this.lastGrenadeTime = -99
    this.lastRocketTime = -99
    this.lastBarrelShotTime = -99
    this.lastRadioTime = -99
    this.guardThreat = 0
    this.playerReloadingSeen = false
    this.playerElevated = false
    this.playerAirborne = false
    this.longRangeThreat = false
    this.reloaderNeedsCover = false
    this.reloaderPos.setScalar(0)
    this.flushRequested = false
    this.hvtExposed = false
    this.hvtUnderFire = false
    this.aliveCount = 0
    this.allyAngles.length = 0
    this.assignedAngles.length = 0
    this.boundCycleTimer = 0
    this.boundSlot = 0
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

  /** Called when the player visibly deflects a soldier's round with a Saber or Katana. */
  recordPlayerDeflect(worldTime: number): RadioEvent | null {
    this.guardThreat = 1
    if (this.canRadio(worldTime, 1.4)) return 'flank'
    return null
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
   * Assign fireteam roles (Fix & Flank / Crossfire Pincer / Bounding Overwatch / Cover-My-Reload / Medic Triage)
   * across living soldiers. Returns an optional throttled RadioEvent when major tactical shifts occur.
   */
  update(
    worldTime: number,
    dt: number,
    playerPos: Vec,
    members: readonly SquadMemberView[],
    ctx?: SquadUpdateContext,
  ): RadioEvent | null {
    const level: AILevel = ctx?.aiLevel ?? 'standard'
    const profile = AI_PROFILES[level]

    let anyLos = false
    let aliveCount = 0
    let injuredCount = 0
    let reloaderIdx = -1
    let minPlayerDist = Infinity

    this.allyAngles.length = 0
    this.assignedAngles.length = 0

    for (const m of members) {
      if (!m.alive) continue
      aliveCount++
      if (m.injured) injuredCount++
      const dP = m.pos.distanceTo(playerPos)
      if (dP < minPlayerDist) minPlayerDist = dP
      this.allyAngles.push(Math.atan2(m.pos.x - playerPos.x, m.pos.z - playerPos.z))
      if (m.ai.reloadTimer > 0.18 && reloaderIdx < 0) {
        reloaderIdx = m.index
        this.reloaderPos.copy(m.pos)
      }
      if (m.hasLos) {
        anyLos = true
        this.sharedLkp.copy(playerPos)
        this.sharedLkp.y = Math.max(1.0, playerPos.y - 0.2)
        this.lastSeenTime = worldTime
      }
    }
    this.aliveCount = aliveCount

    if (anyLos) {
      this.playerOutOfSightTime = 0
    } else if (aliveCount > 0) {
      this.playerOutOfSightTime += dt
    }

    // Track observed player velocity smoothly (only when seen, decaying when hidden — zero wall-hacking!)
    if (profile.smart && dt > 1e-4) {
      if (anyLos && this.hasPrevPlayerPos) {
        const dx = playerPos.x - this.prevPlayerPos.x
        const dy = playerPos.y - this.prevPlayerPos.y
        const dz = playerPos.z - this.prevPlayerPos.z
        const stepDist = Math.hypot(dx, dy, dz)
        if (stepDist < 4.5) {
          const blend = Math.min(1, dt * profile.velSmoothRate)
          const invDt = 1 / dt
          const vx = Math.max(-24, Math.min(24, dx * invDt))
          const vy = Math.max(-26, Math.min(26, dy * invDt))
          const vz = Math.max(-24, Math.min(24, dz * invDt))
          this.estPlayerVel.x += (vx - this.estPlayerVel.x) * blend
          this.estPlayerVel.y += (vy - this.estPlayerVel.y) * blend
          this.estPlayerVel.z += (vz - this.estPlayerVel.z) * blend
        } else {
          this.estPlayerVel.setScalar(0)
        }
      } else if (!anyLos) {
        this.estPlayerVel.multiplyScalar(Math.max(0, 1 - dt * 2.5))
      }
      this.prevPlayerPos.copy(playerPos)
      this.hasPrevPlayerPos = true
    } else if (!profile.smart) {
      this.estPlayerVel.setScalar(0)
      this.hasPrevPlayerPos = false
    }

    // Decay reactive threat counters & update tactical posture flags
    this.guardThreat = Math.max(0, this.guardThreat - dt * (level === 'apex' ? 0.1 : 0.125))
    this.playerReloadingSeen = profile.reloadPunish && anyLos && !!ctx?.playerReloading
    this.playerElevated = profile.smart && playerPos.y > 2.75
    this.playerAirborne = profile.smart && anyLos && ctx?.playerGrounded === false && playerPos.y > 1.9
    this.longRangeThreat = aliveCount > 0 && minPlayerDist > 26
    this.reloaderNeedsCover = profile.smart && reloaderIdx >= 0 && aliveCount >= 2
    this.flushRequested =
      profile.smart &&
      ((this.playerOutOfSightTime > 0.55 && this.playerOutOfSightTime < 4.5) ||
        (profile.guardAdapt && this.guardThreat > 0.35) ||
        this.playerElevated)

    // Reset orders & decay medic rally before fresh assignment
    for (const m of members) {
      m.ai.squadOrder = 'none'
      m.ai.escortSlot = -1
      m.ai.hasDesiredAngle = false
      m.ai.ralliedByMedic = Math.max(0, m.ai.ralliedByMedic - dt * 1.4)
    }
    if (aliveCount === 0) return null

    let radio: RadioEvent | null = null
    if (anyLos && !this.contactAnnounced) {
      this.contactAnnounced = true
      if (this.canRadio(worldTime, 1.2)) radio = 'contact'
    }

    // 0. VIP Protection & Close-Protection Detail assignment (Sector 02 / 03 HVT Doctrine)
    const hvtCtx = ctx?.hvt
    const hvtProtected =
      !!hvtCtx && (hvtCtx.phase === 'bunker' || hvtCtx.phase === 'breakout' || hvtCtx.phase === 'evac_hold')
    this.hvtExposed = hvtProtected && !!hvtCtx?.exposed
    this.hvtUnderFire = hvtProtected && !!hvtCtx?.underFire
    const hvtMember = hvtProtected ? members.find((m) => m.alive && m.index === hvtCtx.index) : undefined
    if (hvtMember && hvtCtx) {
      hvtMember.ai.squadOrder = 'vipProtect'

      // Anchor elevated Command Deck Marksman on high-ground overwatch while HVT is bunkered
      if (hvtCtx.phase === 'bunker') {
        for (const m of members) {
          if (m.alive && m !== hvtMember && m.role === 'marksman' && m.ai.zone === 'command') {
            m.ai.squadOrder = 'highOverwatch'
            this.assignedAngles.push(Math.atan2(m.pos.x - playerPos.x, m.pos.z - playerPos.z))
          }
        }
      }

      // Dynamically pick 4-man Close-Protection Detail (expanding to 5 only if a 5th guard is close enough to reinforce!)
      const activeConvoy = hvtCtx.phase === 'breakout' || hvtCtx.phase === 'evac_hold'
      const maxPullDist = hvtCtx.phase === 'bunker' ? 20 : hvtCtx.phase === 'evac_hold' ? 46 : 26
      const escortCandidates: { member: SquadMemberView; score: number; dist: number }[] = []
      for (const m of members) {
        if (!m.alive || m === hvtMember || m.ai.squadOrder !== 'none') continue
        // Marksmen stay on ranged overwatch unless detail is critically depleted during evac holdout
        if (m.role === 'marksman' && hvtCtx.phase !== 'evac_hold') continue
        const dHvt = m.pos.distanceTo(hvtCtx.pos)
        const inCmd = m.ai.zone === 'command'
        if (!inCmd && dHvt > maxPullDist) continue
        // During bunker phase, don't yank a ground guard who is actively in CQB face-to-face with the player
        if (hvtCtx.phase === 'bunker' && !inCmd && m.pos.distanceTo(playerPos) < 9.0) continue
        // Role suitability: Command Deck detail first, then Heavy > Grenadier > Medic > Rifleman > Recon
        const roleBonus =
          m.role === 'heavy'
            ? -11
            : m.role === 'grenadier'
              ? -8.5
              : m.role === 'medic'
                ? -7.5
                : m.role === 'rifleman'
                  ? -5.0
                  : -2.0
        const sameFloorBonus = Math.abs(m.pos.y - hvtCtx.pos.y) < 2.0 ? -3.5 : 0
        const zoneBonus = inCmd ? -18 : m.ai.zone === 'lab' ? -2.5 : 0
        escortCandidates.push({ member: m, score: dHvt + roleBonus + zoneBonus + sameFloorBonus, dist: dHvt })
      }
      escortCandidates.sort((a, b) => a.score - b.score)
      const wantFifth =
        activeConvoy &&
        (this.hvtExposed || this.hvtUnderFire) &&
        escortCandidates.length >= 5 &&
        escortCandidates[4].dist < 17
      const desiredEscorts = wantFifth ? 5 : 4
      const selected = escortCandidates
        .slice(0, Math.min(desiredEscorts, escortCandidates.length))
        .map((c) => c.member)

      // Assign specialist escort slots dynamically:
      // - bunker: slot 0 = East Guard, slot 1 = West Guard, slot 2 = Stair Denial Grenadier, slot 3 = Suite Medic
      // - breakout / evac_hold:
      //     slot 1 = Point-Man / Vanguard (escort furthest AHEAD along VIP escape route so he ALWAYS leads!)
      //     slot 0 = Threat Shield / Rear-Guard (toughest bodyguard closest to player->VIP axis!)
      //     slot 2 = Flank / Pursuit Denial (Grenadier)
      //     slot 3 = Close Medic Shield (Medic)
      //     slot 4 = Forward Interdictor (optional 5th close escort reinforcing exposed convoy)
      const slotTaken = new Set<number>()
      const memberAssigned = new Set<SquadMemberView>()
      const bindEscort = (m: SquadMemberView, slot: number) => {
        m.ai.squadOrder = 'escort'
        m.ai.escortSlot = slot
        slotTaken.add(slot)
        memberAssigned.add(m)
        this.assignedAngles.push(Math.atan2(m.pos.x - playerPos.x, m.pos.z - playerPos.z))
      }
      const assignRoleSlot = (role: SoldierRole, slot: number) => {
        if (slotTaken.has(slot)) return
        const pick = selected.find((m) => !memberAssigned.has(m) && m.role === role)
        if (pick) bindEscort(pick, slot)
      }

      assignRoleSlot('grenadier', 2)
      assignRoleSlot('medic', 3)

      if (activeConvoy) {
        const routeTarget = hvtCtx.routeGoal ?? hvtCtx.evacPos
        const eDx = routeTarget ? routeTarget.x - hvtCtx.pos.x : 0
        const eDz = routeTarget ? routeTarget.z - hvtCtx.pos.z : 1
        const eLen = Math.hypot(eDx, eDz) || 1
        const ex = eDx / eLen
        const ez = eDz / eLen

        const tDx = playerPos.x - hvtCtx.pos.x
        const tDz = playerPos.z - hvtCtx.pos.z
        const tLen = Math.hypot(tDx, tDz) || 1
        const tx = tDx / tLen
        const tz = tDz / tLen

        // Pick Point-Man (slot 1): favor whoever is ALREADY on the VIP's escape lane AHEAD of him + sturdy role!
        let bestPoint: SquadMemberView | undefined
        let bestPointScore = -Infinity
        for (const m of selected) {
          if (memberAssigned.has(m)) continue
          const rx = m.pos.x - hvtCtx.pos.x
          const rz = m.pos.z - hvtCtx.pos.z
          const alongRoute = rx * ex + rz * ez
          const latRoute = Math.abs(rx * -ez + rz * ex)
          const dHvt = m.pos.distanceTo(hvtCtx.pos)
          const roleFit =
            m.role === 'heavy' ? 3.8 : m.role === 'rifleman' ? 2.8 : m.role === 'recon' ? 1.8 : 0.6
          const sc = alongRoute * 1.4 - latRoute * 0.9 - dHvt * 0.5 + roleFit
          if (sc > bestPointScore) {
            bestPointScore = sc
            bestPoint = m
          }
        }
        if (bestPoint) bindEscort(bestPoint, 1)

        // Pick Threat Shield / Rear-Guard (slot 0): favor Heavy/toughest protector closest to the player threat axis!
        let bestShield: SquadMemberView | undefined
        let bestShieldScore = -Infinity
        for (const m of selected) {
          if (memberAssigned.has(m)) continue
          const alongThreat = (m.pos.x - hvtCtx.pos.x) * tx + (m.pos.z - hvtCtx.pos.z) * tz
          const dPlayer = m.pos.distanceTo(playerPos)
          const dHvt = m.pos.distanceTo(hvtCtx.pos)
          const roleFit =
            m.role === 'heavy' ? 4.8 : m.role === 'grenadier' ? 2.4 : m.role === 'rifleman' ? 1.6 : 0.5
          const sc = alongThreat * 1.35 - dPlayer * 0.25 - dHvt * 0.3 + roleFit
          if (sc > bestShieldScore) {
            bestShieldScore = sc
            bestShield = m
          }
        }
        if (bestShield) bindEscort(bestShield, 0)
      } else {
        // Bunker phase: prefer east-most Heavy for slot 0 (East Door) and west-most Heavy for slot 1 (West Door)
        const heavies = selected.filter((m) => !memberAssigned.has(m) && m.role === 'heavy')
        if (heavies.length >= 2) {
          heavies.sort((a, b) => b.pos.x - a.pos.x)
          bindEscort(heavies[0], 0)
          bindEscort(heavies[1], 1)
        } else if (heavies.length === 1) {
          bindEscort(heavies[0], heavies[0].pos.x >= hvtCtx.pos.x ? 0 : 1)
        }
      }

      // Fill remaining unassigned escorts into open slots 0..4
      for (const em of selected) {
        if (memberAssigned.has(em)) continue
        let openSlot = 0
        while (slotTaken.has(openSlot)) openSlot++
        bindEscort(em, openSlot)
      }
    }

    // 1. Pick base-of-fire / overwatch suppressor (Heavy > Marksman > Rifleman with LOS or clearest lane)
    let overwatchIdx = -1
    let bestOverScore = -Infinity
    let anchorAngle = 0
    for (const m of members) {
      if (!m.alive || m.ai.squadOrder !== 'none') continue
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
      if (ov) {
        ov.ai.squadOrder = ov.role === 'heavy' ? 'push' : 'overwatch'
        anchorAngle = Math.atan2(ov.pos.x - playerPos.x, ov.pos.z - playerPos.z)
        this.assignedAngles.push(anchorAngle)
      }
    }

    // 2. Smart Cover-My-Reload: nominate closest combat-ready non-reloader with LOS to cover their buddy!
    let coverAllyIdx = -1
    if (this.reloaderNeedsCover) {
      let bestCovD = Infinity
      let fallbackIdx = -1
      for (const m of members) {
        if (!m.alive || m.index === reloaderIdx || m.ai.reloadTimer > 0) continue
        if (m.ai.squadOrder === 'vipProtect' || m.ai.squadOrder === 'escort') continue
        if (!m.hasLos || m.suppressed > 0.65) continue
        const d = m.pos.distanceTo(this.reloaderPos)
        if (d >= 14) continue
        if (m.index === overwatchIdx) {
          fallbackIdx = m.index
          continue
        }
        if (d < bestCovD) {
          bestCovD = d
          coverAllyIdx = m.index
        }
      }
      if (coverAllyIdx < 0 && fallbackIdx >= 0) coverAllyIdx = fallbackIdx
      if (coverAllyIdx >= 0) {
        const covM = members.find((m) => m.index === coverAllyIdx)
        if (covM) {
          covM.ai.squadOrder = 'coverAlly'
          this.assignedAngles.push(Math.atan2(covM.pos.x - playerPos.x, covM.pos.z - playerPos.z))
        }
      }
    }

    // 3. Bounding Overwatch phase timer for advancing elements in Advanced/Apex
    if (profile.smart && aliveCount >= 2) {
      this.boundCycleTimer += dt
      if (this.boundCycleTimer > (level === 'apex' ? 1.9 : 2.5)) {
        this.boundCycleTimer = 0
        this.boundSlot = (this.boundSlot + 1) % aliveCount
      }
    }

    const backOfPlayerAng =
      ctx?.playerFwd && (ctx.playerFwd.x !== 0 || ctx.playerFwd.z !== 0)
        ? Math.atan2(-ctx.playerFwd.x, -ctx.playerFwd.z)
        : null

    // Helper: pick the crossfire azimuth with the widest angular spread from already-assigned squadmates
    const pickCrossfireAngle = (memberPos: Vec): { angle: number; sign: number } => {
      const curAng = Math.atan2(memberPos.x - playerPos.x, memberPos.z - playerPos.z)
      let bestAng = anchorAngle + 1.52
      let bestScore = -Infinity
      for (let c = 0; c < CANDIDATE_FLANK_OFFSETS.length; c++) {
        const cand = anchorAngle + CANDIDATE_FLANK_OFFSETS[c]
        let minSep = Math.PI
        for (let a = 0; a < this.assignedAngles.length; a++) {
          const sep = angleDiffAbs(cand, this.assignedAngles[a])
          if (sep < minSep) minSep = sep
        }
        // Favor wide angular spread from squadmates + reachable travel from current azimuth
        let sc = minSep * 2.4 - angleDiffAbs(cand, curAng) * 0.55
        // When player has deflected rounds (guardThreat), strongly favor swinging BEHIND their guard arc!
        if (this.guardThreat > 0.35 && backOfPlayerAng !== null) {
          sc -= angleDiffAbs(cand, backOfPlayerAng) * 1.35
        }
        if (sc > bestScore) {
          bestScore = sc
          bestAng = cand
        }
      }
      this.assignedAngles.push(bestAng)
      // Determine flank rotation sign (+1 or -1) toward bestAng
      let diff = (bestAng - curAng + Math.PI) % (Math.PI * 2)
      if (diff < 0) diff += Math.PI * 2
      diff -= Math.PI
      return { angle: bestAng, sign: diff >= 0 ? 1 : -1 }
    }

    // 4. Assign flankers, pushers, bounding overwatch, and medic support
    const activeVipConvoy =
      hvtProtected && !!hvtCtx && (hvtCtx.phase === 'breakout' || hvtCtx.phase === 'evac_hold')
    let flankCount = 0
    let flankSide = 1
    const maxFlankers = profile.smart && (this.guardThreat > 0.35 || activeVipConvoy) ? 3 : 2
    for (const m of members) {
      if (!m.alive || m.index === overwatchIdx || m.index === coverAllyIdx || m.ai.squadOrder !== 'none') {
        continue
      }
      const distToPlayer = m.pos.distanceTo(playerPos)
      if (m.role === 'recon') {
        m.ai.squadOrder = 'flank'
        if (profile.smart) {
          const pick = pickCrossfireAngle(m.pos)
          m.ai.desiredAngle = pick.angle
          m.ai.hasDesiredAngle = true
          m.ai.flankDir = pick.sign
        } else {
          m.ai.flankDir = flankSide
          flankSide = -flankSide
        }
        flankCount++
      } else if (m.role === 'heavy') {
        m.ai.squadOrder = 'push'
        this.assignedAngles.push(Math.atan2(m.pos.x - playerPos.x, m.pos.z - playerPos.z))
      } else if (
        activeVipConvoy &&
        distToPlayer < 26 &&
        m.role !== 'marksman' &&
        m.role !== 'medic' &&
        flankCount >= maxFlankers
      ) {
        // Non-escort garrison troops aggressively intercept & fix the player to buy the VIP convoy time!
        m.ai.squadOrder = 'push'
        this.assignedAngles.push(Math.atan2(m.pos.x - playerPos.x, m.pos.z - playerPos.z))
      } else if (
        m.role === 'medic' &&
        (injuredCount > 0 ||
          (profile.smart && members.some((a) => a.alive && a !== m && a.suppressed > 0.45)))
      ) {
        m.ai.squadOrder = 'support'
      } else if (
        aliveCount >= 2 &&
        flankCount < maxFlankers &&
        (m.role === 'rifleman' ||
          activeVipConvoy ||
          this.playerOutOfSightTime > (profile.smart ? 0.85 : 1.2) ||
          (profile.smart && this.guardThreat > 0.35 && m.role !== 'marksman'))
      ) {
        m.ai.squadOrder = 'flank'
        if (profile.smart) {
          const pick = pickCrossfireAngle(m.pos)
          m.ai.desiredAngle = pick.angle
          m.ai.hasDesiredAngle = true
          m.ai.flankDir = pick.sign
        } else {
          m.ai.flankDir = flankSide
          flankSide = -flankSide
        }
        flankCount++
      } else if (
        profile.smart &&
        aliveCount >= 2 &&
        distToPlayer > 11.5 &&
        m.role !== 'marksman' &&
        m.index % aliveCount === this.boundSlot
      ) {
        m.ai.squadOrder = 'bound'
      } else {
        m.ai.squadOrder = 'overwatch'
        this.assignedAngles.push(Math.atan2(m.pos.x - playerPos.x, m.pos.z - playerPos.z))
      }
    }

    // 5. Field Medic proximity triage & rally: accelerates suppression, stagger recovery & fire cadence for nearby squadmates!
    const rallyRadius = profile.smart ? 6.6 : 5.6
    for (const med of members) {
      if (!med.alive || med.role !== 'medic') continue
      const isEscortMed = med.ai.squadOrder === 'escort'
      const effRadius = isEscortMed ? rallyRadius + 1.0 : rallyRadius
      for (const ally of members) {
        if (!ally.alive || ally === med) continue
        if (med.pos.distanceTo(ally.pos) < effRadius) {
          const boost = isEscortMed && (ally.ai.isHvt || ally.ai.squadOrder === 'escort') ? 1.35 : 1.0
          ally.ai.suppression = Math.max(0, ally.ai.suppression - dt * profile.medicRallyRate * boost)
          ally.ai.ralliedByMedic = 1
        }
      }
    }

    return radio
  }
}
