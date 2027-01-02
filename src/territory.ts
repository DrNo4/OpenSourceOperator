import { V, type Vec } from './art'
import type { ThreatTier } from './ai'
import type { MissionBotView } from './mission'
import { QRF_CALL_DURATION_SEC } from './reinforcements'
import type { BaseCraterStyle, BotSpawnSpec, CaptureVisualState, SectorInstance } from './sector'
import type { BaseOwnership, SubsystemKind } from './stronghold'

export type TerritoryPerkId = 'staging' | 'air_ew' | 'logistics' | 'domination'

export type TerritoryBaseStatus =
  | 'hostile'
  | 'capturing'
  | 'captured'
  | 'contested'
  | 'core_destroyed'
  | 'destroyed'

export type TerritoryRating =
  | 'SUPREME COMMANDER'
  | 'THEATER LIBERATOR'
  | 'FRONTIER COMMANDER'
  | 'SCORCHED FRONTIER'

export type TerritoryBaseSpec = {
  id: string
  name: string
  shortName: string
  tier: 1 | 2 | 3
  perkId: TerritoryPerkId
  perkLabel: string
  perkSummary: string
  center: Vec
  radius: number
  activationRadius: number
  infiltrateBounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  corePos: Vec
  coreId: string
  resupplyPos: Vec
  fastTravelPos: Vec
  fastTravelYaw: number
  captureDuration: number
  supplyValue: number
  weightPct: number
  subsystemIds: { aa?: string; comms?: string; power?: string; core: string }
  turretIds: readonly string[]
  qrfLzPoints: readonly Vec[]
  initialBots: readonly BotSpawnSpec[]
  reserveBots: readonly BotSpawnSpec[]
  friendlyGarrison: readonly BotSpawnSpec[]
}

export type TerritoryBaseState = {
  spec: TerritoryBaseSpec
  status: TerritoryBaseStatus
  ownership: BaseOwnership
  alerted: boolean
  infiltrated: boolean
  reservesActivated: boolean
  captureState: CaptureVisualState
  captureProgress: number
  coreDestroyed: boolean
  cratered: boolean
  craterStyle: BaseCraterStyle
  baseLost: boolean
  counterAttackTriggered: boolean
  qrfCooldown: number
  qrfWavesSent: number
  alarmTime: number
  guardsEliminated: number
  contactPos: Vec
  hasContact: boolean
  underRaid: boolean
  raidProgress: number
  raidGraceTimer: number
  raidWarningSent: boolean
}

export type TerritoryPerks = {
  staging: boolean
  airEw: boolean
  logistics: boolean
  domination: boolean
  airstrikeCooldownSec: number
  qrfCooldownMult: number
  friendlyCapBonus: number
  heavyDropSquad: boolean
}

export type TerritoryTickResult = {
  spottedNew: boolean
  alarmTriggered: boolean
  uplinkTick: boolean
  spawnReservesBaseIds: string[]
  spawnCounterAttackBaseId: string | null
  capturedBaseId: string | null
  destroyedBaseId: string | null
  raidDispatchBaseId: string | null
  raidRepelledBaseId: string | null
  raidLostBaseId: string | null
  qrfCallStartedBotIdx: number
  qrfCallIntercepted: boolean
  qrfCallAborted?: boolean
  spawnDynamicQrfBaseId: string | null
  qrfFlareOrigin?: Vec
  qrfCount: number
  qrfDualWave: boolean
  theaterCompletedNow: boolean
  banner?: string
}

export const FRONTIER_CAPTURE_TETHER_RADIUS = 15.5
export const FRONTIER_RAID_CONTEST_RADIUS = 22.0
export const FRONTIER_RAID_DURATION_SEC = 28.0
const FRONTIER_VISION_RANGE = 32.0
const FRONTIER_VISION_HALF_COS = Math.cos((54 * Math.PI) / 180)
const FRONTIER_REFLEX_SPOT_SEC = 1.55

/**
 * Multi-Base Open-World Territory Controller for Sector 05 (Iron Mesa Frontier) & future Open-World sectors.
 * Tracks independent per-base ownership, localized alerts, reserve activation, intact capture vs. destruction,
 * live theater-wide tactical perks, informational War Supplies / Control %, and Syndicate QRF Counter-Raids.
 */
export class TerritoryController {
  active = false
  bases: TerritoryBaseState[] = []
  private baseMap = new Map<string, TerritoryBaseState>()
  warSupplies = 0
  raidsRepelled = 0
  raidsLost = 0
  completed = false
  dismissedDebrief = false
  elapsedSec = 0
  guardsEliminated = 0
  rating: TerritoryRating = 'FRONTIER COMMANDER'

  // Active QRF flare caller across the theater (one active flare telegraph at a time)
  qrfCallerBotIdx = -1
  qrfCallerBaseId: string | null = null
  qrfCallRemaining = 0
  qrfIntercepts = 0

  // Periodic Syndicate Counter-Raid scheduler (runs while Citadel stands & player holds >= 1 base)
  raidCooldown = 36.0
  activeRaidBaseId: string | null = null

  private tickCueAccum = 0
  private _toTarget = new V()
  private _touchedBases = new Set<string>()
  private _noiseAlerted: string[] = []
  private _noiseReserves: string[] = []

  private clearActiveQrfCaller(bots?: readonly MissionBotView[]): boolean {
    if (this.qrfCallerBotIdx < 0) return false
    if (bots) {
      const caller = bots.find((m) => m.index === this.qrfCallerBotIdx)
      if (caller) caller.ai.qrfCallTimer = 0
    }
    this.qrfCallerBotIdx = -1
    this.qrfCallerBaseId = null
    this.qrfCallRemaining = 0
    return true
  }

  reset(specs?: readonly TerritoryBaseSpec[]) {
    this.bases.length = 0
    this.baseMap.clear()
    this.active = !!specs && specs.length > 0
    this.warSupplies = 0
    this.raidsRepelled = 0
    this.raidsLost = 0
    this.completed = false
    this.dismissedDebrief = false
    this.elapsedSec = 0
    this.guardsEliminated = 0
    this.rating = 'FRONTIER COMMANDER'
    this.qrfCallerBotIdx = -1
    this.qrfCallerBaseId = null
    this.qrfCallRemaining = 0
    this.qrfIntercepts = 0
    this.raidCooldown = 36.0
    this.activeRaidBaseId = null
    this.tickCueAccum = 0

    if (!specs) return
    for (const spec of specs) {
      const st: TerritoryBaseState = {
        spec,
        status: 'hostile',
        ownership: 'hostile',
        alerted: false,
        infiltrated: false,
        reservesActivated: false,
        captureState: 'idle',
        captureProgress: 0,
        coreDestroyed: false,
        cratered: false,
        craterStyle: 'none',
        baseLost: false,
        counterAttackTriggered: false,
        qrfCooldown: 8.0,
        qrfWavesSent: 0,
        alarmTime: 0,
        guardsEliminated: 0,
        contactPos: spec.center.clone().setY(1.4),
        hasContact: false,
        underRaid: false,
        raidProgress: 0,
        raidGraceTimer: 0,
        raidWarningSent: false,
      }
      this.bases.push(st)
      this.baseMap.set(spec.id, st)
    }
  }

  getBase(id: string): TerritoryBaseState | undefined {
    return this.baseMap.get(id)
  }

  findBaseAtPoint(pos: Vec, extraPad = 0): TerritoryBaseState | undefined {
    let best: TerritoryBaseState | undefined
    let bestDist = Infinity
    for (const b of this.bases) {
      const d = Math.hypot(pos.x - b.spec.center.x, pos.z - b.spec.center.z)
      if (d <= b.spec.radius + extraPad && d < bestDist) {
        bestDist = d
        best = b
      }
    }
    return best
  }

  private isPlayerOwned(status: TerritoryBaseStatus): boolean {
    return status === 'captured' || status === 'contested'
  }

  findNearestHostileBase(pos: Vec): TerritoryBaseState | undefined {
    let best: TerritoryBaseState | undefined
    let bestDist = Infinity
    for (const b of this.bases) {
      if (this.isPlayerOwned(b.status) || b.status === 'destroyed') continue
      const d = Math.hypot(pos.x - b.spec.center.x, pos.z - b.spec.center.z)
      if (d < bestDist) {
        bestDist = d
        best = b
      }
    }
    return best
  }

  get capturedCount(): number {
    let n = 0
    for (const b of this.bases) if (b.status === 'captured' || b.status === 'contested') n++
    return n
  }

  get destroyedCount(): number {
    let n = 0
    for (const b of this.bases) if (b.status === 'destroyed') n++
    return n
  }

  get hostileCount(): number {
    let n = 0
    for (const b of this.bases) {
      if (b.status === 'hostile' || b.status === 'capturing' || b.status === 'core_destroyed') n++
    }
    return n
  }

  get controlPct(): number {
    let pct = 0
    for (const b of this.bases) {
      if (b.status === 'captured' || b.status === 'destroyed') {
        pct += b.spec.weightPct
      } else if (b.status === 'contested') {
        pct += Math.round(b.spec.weightPct * 0.5)
      }
    }
    return Math.min(100, pct)
  }

  get escalationLevel(): number {
    return this.capturedCount + this.destroyedCount
  }

  getActivePerks(): TerritoryPerks {
    let staging = false
    let airEw = false
    let logistics = false
    let domination = false
    for (const b of this.bases) {
      if (b.status !== 'captured' && b.status !== 'contested') continue
      if (b.spec.perkId === 'staging') staging = true
      else if (b.spec.perkId === 'air_ew') airEw = true
      else if (b.spec.perkId === 'logistics') logistics = true
      else if (b.spec.perkId === 'domination') domination = true
    }
    return {
      staging,
      airEw,
      logistics,
      domination,
      airstrikeCooldownSec: airEw ? 5.0 : 10.5,
      qrfCooldownMult: airEw ? 1.55 : 1.0,
      friendlyCapBonus: logistics ? 8 : 0,
      heavyDropSquad: logistics,
    }
  }

  isCitadelStanding(): boolean {
    const cit = this.bases.find((b) => b.spec.perkId === 'domination')
    return !!cit && cit.status !== 'captured' && cit.status !== 'destroyed'
  }

  isBaseResupplyUnlocked(baseId?: string): boolean {
    if (!baseId) return true
    const b = this.baseMap.get(baseId)
    return !!b && (b.status === 'captured' || b.status === 'contested')
  }

  isBaseFastTravelUnlocked(baseId?: string): boolean {
    if (!baseId) return true
    const b = this.baseMap.get(baseId)
    return !!b && (b.status === 'captured' || b.status === 'contested')
  }

  /** Alert ONLY the defenders of `baseId` (preserving stealth at distant bases across the open world!). */
  alertBase(
    baseId: string,
    contactPos: Vec,
    bots: readonly MissionBotView[],
    sector: SectorInstance,
  ): { newlyAlerted: boolean; spawnReserves: boolean } {
    const b = this.baseMap.get(baseId)
    if (!b || this.isPlayerOwned(b.status) || b.status === 'destroyed') {
      return { newlyAlerted: false, spawnReserves: false }
    }
    const newlyAlerted = !b.alerted
    b.alerted = true
    b.contactPos.set(contactPos.x, Math.max(1.1, contactPos.y), contactPos.z)
    b.hasContact = true
    sector.setBaseAlarmAt?.(baseId, true)

    let spawnReserves = false
    if (!b.reservesActivated && b.spec.reserveBots.length > 0) {
      b.reservesActivated = true
      spawnReserves = true
    }

    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i]
      if (!bot.alive || bot.team !== 'enemy') continue
      if (bot.ai.baseId !== baseId) continue
      const wasAlert = bot.ai.alertState === 'alert'
      bot.ai.alertState = 'alert'
      bot.ai.spotTimer = FRONTIER_REFLEX_SPOT_SEC
      if (!wasAlert || bot.ai.lkpAge > 3.5) {
        bot.ai.lkp.copy(b.contactPos)
        bot.ai.lkpAge = 0
      }
    }
    return { newlyAlerted, spawnReserves }
  }

  emitNoise(
    origin: Vec,
    radius: number,
    bots: readonly MissionBotView[],
    sector: SectorInstance,
    escalate = true,
  ): { alertedBaseIds: string[]; spawnReservesBaseIds: string[] } {
    const alertedBaseIds = this._noiseAlerted
    const spawnReservesBaseIds = this._noiseReserves
    alertedBaseIds.length = 0
    spawnReservesBaseIds.length = 0
    if (!this.active || radius <= 0) return { alertedBaseIds, spawnReservesBaseIds }

    const touchedBases = this._touchedBases
    touchedBases.clear()
    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i]
      if (!bot.alive || bot.team !== 'enemy') continue
      const d = bot.pos.distanceTo(origin)
      if (d <= radius) {
        bot.ai.alertState = 'alert'
        bot.ai.spotTimer = FRONTIER_REFLEX_SPOT_SEC
        bot.ai.lkp.set(origin.x, Math.max(1.1, origin.y - 0.15), origin.z)
        bot.ai.lkpAge = 0
        if (bot.ai.baseId) touchedBases.add(bot.ai.baseId)
      } else if (d <= radius * 1.4 && bot.ai.alertState === 'patrol') {
        bot.ai.alertState = 'suspicious'
        bot.ai.spotTimer = Math.max(bot.ai.spotTimer, FRONTIER_REFLEX_SPOT_SEC * 0.35)
        bot.ai.lkp.set(origin.x, Math.max(1.1, origin.y - 0.15), origin.z)
        bot.ai.lkpAge = 0
      }
    }
    if (escalate) {
      for (const bid of touchedBases) {
        const res = this.alertBase(bid, origin, bots, sector)
        if (res.newlyAlerted) alertedBaseIds.push(bid)
        if (res.spawnReserves) spawnReservesBaseIds.push(bid)
      }
    }
    return { alertedBaseIds, spawnReservesBaseIds }
  }

  startCapture(
    baseId: string,
    bots: readonly MissionBotView[],
    sector: SectorInstance,
  ): {
    started: boolean
    alreadyDone: boolean
    blockedByDamage: boolean
    activateReserves: boolean
    base?: TerritoryBaseState
  } {
    const b = this.baseMap.get(baseId)
    if (!this.active || !b) {
      return { started: false, alreadyDone: false, blockedByDamage: false, activateReserves: false }
    }
    if (b.coreDestroyed || b.cratered || b.status === 'destroyed' || b.status === 'core_destroyed') {
      return { started: false, alreadyDone: false, blockedByDamage: true, activateReserves: false, base: b }
    }
    if (b.status === 'captured' || b.status === 'contested') {
      return { started: false, alreadyDone: true, blockedByDamage: false, activateReserves: false, base: b }
    }
    if (b.captureState === 'capturing') {
      return { started: false, alreadyDone: false, blockedByDamage: false, activateReserves: false, base: b }
    }
    b.infiltrated = true
    b.captureState = 'capturing'
    b.status = 'capturing'
    this.tickCueAccum = 0
    const alertRes = this.alertBase(baseId, b.spec.corePos, bots, sector)
    sector.setBaseCaptureVisualAt?.(baseId, 'capturing', b.captureProgress)
    return {
      started: true,
      alreadyDone: false,
      blockedByDamage: false,
      activateReserves: alertRes.spawnReserves,
      base: b,
    }
  }

  onSubsystemDamaged(
    baseId: string | undefined,
    worldPos: Vec,
    bots: readonly MissionBotView[],
    sector: SectorInstance,
  ): { alerted: boolean; spawnReserves: boolean } {
    if (!this.active || !baseId) return { alerted: false, spawnReserves: false }
    const res = this.alertBase(baseId, worldPos, bots, sector)
    return { alerted: res.newlyAlerted, spawnReserves: res.spawnReserves }
  }

  onSubsystemDestroyed(
    baseId: string | undefined,
    kind: SubsystemKind,
    sector: SectorInstance,
    bots?: readonly MissionBotView[],
    dehydratedEnemyCount = 0,
  ): {
    coreLostNow: boolean
    commsCutNow: boolean
    qrfCallCancelled: boolean
    baseDestroyedNow: boolean
    theaterCompletedNow: boolean
    base?: TerritoryBaseState
  } {
    const out = {
      coreLostNow: false,
      commsCutNow: false,
      qrfCallCancelled: false,
      baseDestroyedNow: false,
      theaterCompletedNow: false,
      base: baseId ? this.baseMap.get(baseId) : undefined,
    }
    if (!this.active || !baseId) return out
    const b = this.baseMap.get(baseId)
    if (!b) return out

    if (kind === 'comms') {
      out.commsCutNow = true
      if (this.qrfCallerBaseId === baseId && this.clearActiveQrfCaller(bots)) {
        out.qrfCallCancelled = true
      }
    }

    if (kind === 'core' && !b.coreDestroyed && !this.isPlayerOwned(b.status) && b.status !== 'destroyed') {
      b.coreDestroyed = true
      out.coreLostNow = true
      b.captureState = 'destroyed'
      b.captureProgress = 0
      b.status = 'core_destroyed'
      sector.setBaseCaptureVisualAt?.(baseId, 'destroyed', 0)
      // If all defenders at this base are already wiped (including dehydrated Sector 06 garrisons),
      // mark base destroyed right away!
      if (bots) {
        const aliveAtBase = bots.filter(
          (m) => m.alive && m.team === 'enemy' && m.ai.baseId === baseId,
        ).length
        if (aliveAtBase + Math.max(0, dehydratedEnemyCount) === 0) {
          this.finalizeBaseDestroyed(b, sector, false)
          out.baseDestroyedNow = true
          out.theaterCompletedNow = this.checkTheaterComplete()
        }
      }
    }
    return out
  }

  onBaseCratered(
    baseId: string,
    style: 'jdam' | 'nova',
    sector: SectorInstance,
    bots?: readonly MissionBotView[],
  ): { newlyDestroyed: boolean; theaterCompletedNow: boolean; qrfCallCancelled: boolean; base?: TerritoryBaseState } {
    const b = this.baseMap.get(baseId)
    if (!this.active || !b) return { newlyDestroyed: false, theaterCompletedNow: false, qrfCallCancelled: false }
    const wasResolved = b.status === 'destroyed'
    b.cratered = true
    b.craterStyle = style
    b.coreDestroyed = true
    const qrfCallCancelled = this.qrfCallerBaseId === baseId ? this.clearActiveQrfCaller(bots) : false
    if (b.underRaid && this.activeRaidBaseId === baseId) {
      b.underRaid = false
      b.raidProgress = 0
      this.activeRaidBaseId = null
      sector.setBaseRaidVisualAt?.(baseId, false)
    }
    if (!wasResolved) {
      this.finalizeBaseDestroyed(b, sector, true)
    } else {
      b.ownership = 'destroyed'
      sector.setBaseOwnershipAt?.(baseId, 'destroyed')
    }
    const theaterCompletedNow = this.checkTheaterComplete()
    return { newlyDestroyed: !wasResolved, theaterCompletedNow, qrfCallCancelled, base: b }
  }

  private finalizeBaseDestroyed(b: TerritoryBaseState, sector: SectorInstance, fromAirstrike: boolean) {
    const wasCaptured = b.status === 'captured' || b.status === 'contested'
    b.status = 'destroyed'
    b.ownership = 'destroyed'
    b.baseLost = true
    b.captureState = 'destroyed'
    b.captureProgress = 0
    b.underRaid = false
    b.raidProgress = 0
    if (this.activeRaidBaseId === b.spec.id) {
      this.activeRaidBaseId = null
      sector.setBaseRaidVisualAt?.(b.spec.id, false)
    }
    if (!wasCaptured) {
      // Partial salvage War Supplies on destruction (full supplies + perk require intact capture!)
      this.warSupplies += Math.round(b.spec.supplyValue * (fromAirstrike ? 0.35 : 0.4))
    }
    sector.setBaseOwnershipAt?.(b.spec.id, 'destroyed')
    sector.setBaseCaptureVisualAt?.(b.spec.id, 'destroyed', 0)
    sector.setBaseAlarmAt?.(b.spec.id, false)
  }

  onBotKilled(
    baseId: string | undefined,
    sourcePos: Vec | undefined,
    victimPos: Vec | undefined,
    loudKill: boolean,
    fromFriendly: boolean,
    bots: readonly MissionBotView[],
    sector: SectorInstance,
  ): { spawnReservesBaseId: string | null } {
    if (!this.active) return { spawnReservesBaseId: null }
    this.guardsEliminated++
    if (!baseId) return { spawnReservesBaseId: null }
    const b = this.baseMap.get(baseId)
    if (b) {
      b.guardsEliminated++
      if ((loudKill || fromFriendly) && sourcePos && victimPos && !this.isPlayerOwned(b.status) && b.status !== 'destroyed') {
        const res = this.alertBase(baseId, sourcePos, bots, sector)
        if (res.spawnReserves) return { spawnReservesBaseId: baseId }
      }
    }
    return { spawnReservesBaseId: null }
  }

  /** Complete an autonomous offscreen Aegis base capture (Sector 06 Aegis Commander). */
  completeAutonomousCapture(baseId: string, sector: SectorInstance): { ok: boolean; banner: string; theaterCompletedNow: boolean } {
    const b = this.baseMap.get(baseId)
    if (!b || b.status === 'captured' || b.status === 'destroyed' || b.coreDestroyed) {
      return { ok: false, banner: '', theaterCompletedNow: false }
    }
    const sp = b.spec
    b.captureState = 'captured'
    b.captureProgress = 1
    b.status = 'captured'
    b.ownership = 'friendly'
    b.alerted = false
    b.underRaid = false
    b.raidProgress = 0
    this.warSupplies += sp.supplyValue
    sector.setBaseOwnershipAt?.(sp.id, 'friendly')
    sector.setBaseCaptureVisualAt?.(sp.id, 'captured', 1)
    sector.setBaseAlarmAt?.(sp.id, false)
    const theaterCompletedNow = this.checkTheaterComplete()
    return {
      ok: true,
      banner: `AEGIS TASK FORCE CAPTURED ${sp.name}  /  +${sp.perkLabel} ONLINE (+${sp.supplyValue} OM)`,
      theaterCompletedNow,
    }
  }

  /** Manually or automatically initiate a Syndicate Counter-Raid on a captured base! */
  triggerCounterRaid(
    sector: SectorInstance,
    preferredBaseId?: string,
  ): TerritoryBaseState | null {
    const isOpenWorld = sector.missionKind === 'openworld'
    if (!this.active || this.activeRaidBaseId) return null
    if (isOpenWorld ? this.hostileCount <= 0 : !this.isCitadelStanding()) return null
    let target: TerritoryBaseState | undefined
    if (preferredBaseId) {
      const cand = this.baseMap.get(preferredBaseId)
      if (cand && cand.status === 'captured') target = cand
    }
    if (!target) {
      const captured = this.bases.filter(
        (b) => b.status === 'captured' && (isOpenWorld || b.spec.perkId !== 'domination'),
      )
      if (captured.length === 0) return null
      // Prefer highest-tier captured base (or most strategically valuable)
      captured.sort((a, b) => b.spec.tier - a.spec.tier)
      target = captured[0]
    }
    target.underRaid = true
    target.status = 'contested'
    target.raidProgress = 0
    target.raidGraceTimer = 10.0 // Grace while QRF gunship approaches & fast-ropes raiders
    target.raidWarningSent = true
    this.activeRaidBaseId = target.spec.id
    sector.setBaseRaidVisualAt?.(target.spec.id, true)
    return target
  }

  private checkTheaterComplete(): boolean {
    if (this.completed || this.bases.length === 0) return false
    const allResolved = this.bases.every((b) => b.status === 'captured' || b.status === 'destroyed')
    if (!allResolved) return false
    this.completed = true
    const cap = this.capturedCount
    const cit = this.bases.find((b) => b.spec.perkId === 'domination')
    if (cap === this.bases.length) {
      this.rating = 'SUPREME COMMANDER'
    } else if (cit?.status === 'captured' && cap >= 2) {
      this.rating = 'THEATER LIBERATOR'
    } else if (cap === 0) {
      this.rating = 'SCORCHED FRONTIER'
    } else {
      this.rating = 'FRONTIER COMMANDER'
    }
    return true
  }

  update(
    realDt: number,
    worldDt: number,
    playerPos: Vec,
    playerEye: Vec,
    hostileEnabled: boolean,
    bots: readonly MissionBotView[],
    sector: SectorInstance,
    hasLos: (from: Vec, to: Vec) => boolean,
    opts: {
      qrfEnabled: boolean
      counterRaidsEnabled: boolean
      threatTier: ThreatTier
      activeGunshipCount: number
      inboundGunshipCount: number
      /** Sector 06 only: surviving enemy count of a DEHYDRATED base garrison (0 for hydrated/neutral bases). */
      getDehydratedEnemyCount?: (baseId: string) => number
      /** Sector 06 only: allows hydrated Aegis friendly forces to auto-initiate & finish capturing cleared bases. */
      allowFriendlyAutoCapture?: boolean
      /** Sector 06 only: checks whether a base is starved of clone-fab supply (slows/shrinks QRF). */
      isBaseStarved?: (baseId: string) => boolean
      stealthDetectMult?: number
    },
  ): TerritoryTickResult {
    const res: TerritoryTickResult = {
      spottedNew: false,
      alarmTriggered: false,
      uplinkTick: false,
      spawnReservesBaseIds: [],
      spawnCounterAttackBaseId: null,
      capturedBaseId: null,
      destroyedBaseId: null,
      raidDispatchBaseId: null,
      raidRepelledBaseId: null,
      raidLostBaseId: null,
      qrfCallStartedBotIdx: -1,
      qrfCallIntercepted: false,
      qrfCallAborted: false,
      spawnDynamicQrfBaseId: null,
      qrfCount: 4,
      qrfDualWave: false,
      theaterCompletedNow: false,
    }
    if (!this.active) return res
    if (!this.completed) this.elapsedSec += realDt

    const perks = this.getActivePerks()
    const escalation = this.escalationLevel
    let activeProjected = opts.activeGunshipCount
    let inboundProjected = opts.inboundGunshipCount

    // 1. Per-Base Proximity Breach, Reserve Streaming, Capture Hold & Core-Destroyed Clearing
    for (let bi = 0; bi < this.bases.length; bi++) {
      const b = this.bases[bi]
      const sp = b.spec

      // 1a. Proximity breach / infiltration detection (player OR friendly strike force entering base bounds)
      if (b.status === 'hostile' || b.status === 'capturing' || b.status === 'core_destroyed') {
        const ib = sp.infiltrateBounds
        const inBounds = (p: Vec) => p.x >= ib.minX && p.x <= ib.maxX && p.z >= ib.minZ && p.z <= ib.maxZ
        let breacher: Vec | null = inBounds(playerPos) ? playerPos : null
        if (!breacher) {
          for (let i = 0; i < bots.length; i++) {
            const fb = bots[i]
            if (fb.alive && fb.team === 'friendly' && !fb.ai.isGarrison && inBounds(fb.pos)) {
              breacher = fb.pos
              break
            }
          }
        }
        if (breacher && !b.infiltrated) {
          b.infiltrated = true
          if (!b.reservesActivated && sp.reserveBots.length > 0) {
            b.reservesActivated = true
            res.spawnReservesBaseIds.push(sp.id)
          }
          if (b.alerted) {
            this.alertBase(sp.id, breacher, bots, sector)
          }
          if (!res.banner) {
            res.banner = `${sp.name} BREACHED  /  CAPTURE CORE INTACT (+${sp.perkLabel}) OR LEVEL BASE`
          }
        }

        // Keep alerted base defenders engaged & activate reserves after brief alarm
        if (b.alerted && hostileEnabled && worldDt > 0) {
          b.alarmTime += worldDt
          if (!b.reservesActivated && sp.reserveBots.length > 0 && (b.guardsEliminated >= 2 || b.alarmTime >= 5.0)) {
            b.reservesActivated = true
            res.spawnReservesBaseIds.push(sp.id)
          }
        }
      }

      // 1b. Active Capture Hold Progression for this base's Command Core (plus Sector 06 autonomous friendly capture!)
      let friendlyAtCore = 0
      let hostileAtCore = 0
      if (opts.allowFriendlyAutoCapture && !b.coreDestroyed && b.status !== 'captured' && b.status !== 'destroyed') {
        for (let i = 0; i < bots.length; i++) {
          const m = bots[i]
          if (!m.alive) continue
          const dc = Math.hypot(m.pos.x - sp.corePos.x, m.pos.z - sp.corePos.z)
          if (m.team === 'friendly' && dc <= FRONTIER_CAPTURE_TETHER_RADIUS) friendlyAtCore++
          else if (m.team === 'enemy' && dc <= 18.0) hostileAtCore++
        }
        if (
          b.captureState === 'idle' &&
          b.status === 'hostile' &&
          friendlyAtCore >= 2 &&
          hostileAtCore === 0
        ) {
          b.captureState = 'capturing'
          b.status = 'capturing'
          sector.setBaseCaptureVisualAt?.(sp.id, 'capturing', b.captureProgress)
          if (!res.banner) {
            res.banner = `AEGIS SQUAD HACKING ${sp.name} CORE  /  HOLD OR ASSIST!`
          }
        }
      }
      if (
        (b.captureState === 'capturing' || b.captureState === 'paused') &&
        !b.coreDestroyed &&
        b.status !== 'captured' &&
        b.status !== 'destroyed'
      ) {
        const dist = Math.hypot(playerPos.x - sp.corePos.x, playerPos.z - sp.corePos.z)
        const dy = Math.abs(playerPos.y - sp.corePos.y)
        const playerInRange = dist <= FRONTIER_CAPTURE_TETHER_RADIUS && dy < 4.8
        const friendlyHolding = !!opts.allowFriendlyAutoCapture && friendlyAtCore >= 1 && hostileAtCore === 0
        const inRange = playerInRange || friendlyHolding
        if (inRange) {
          if (b.captureState === 'paused') {
            b.captureState = 'capturing'
            res.banner = `CAPTURE RESUMED  /  HOLD ${sp.shortName} CORE`
          }
          // Player + friendly squads progress cleanly (pure friendly hold progresses at 0.85x pace so player jumping in accelerates!)
          const pace = playerInRange ? 1.0 : 0.85
          b.captureProgress = Math.min(1, b.captureProgress + (realDt * pace) / sp.captureDuration)
          this.tickCueAccum += realDt
          if (this.tickCueAccum >= 1.35) {
            this.tickCueAccum = 0
            res.uplinkTick = true
          }
          if (!b.counterAttackTriggered && b.captureProgress >= 0.24) {
            const commsBlocked = !!sector.stronghold?.isBaseQrfBlocked(sp.id)
            if (commsBlocked || b.baseLost || !opts.qrfEnabled) {
              b.counterAttackTriggered = true
              res.banner = `${sp.shortName} COMMS CUT  /  COUNTER-ATTACK BLOCKED`
            } else if (inboundProjected < 2) {
              b.counterAttackTriggered = true
              inboundProjected++
              activeProjected++
              res.spawnCounterAttackBaseId = sp.id
              res.banner = `QRF COUNTER-ATTACK INBOUND TO ${sp.shortName}  /  HOLD CORE!`
            }
          }
          if (b.captureProgress >= 1) {
            b.captureState = 'captured'
            b.status = 'captured'
            b.ownership = 'friendly'
            b.alerted = false
            b.underRaid = false
            b.raidProgress = 0
            this.warSupplies += sp.supplyValue
            sector.setBaseOwnershipAt?.(sp.id, 'friendly')
            sector.setBaseCaptureVisualAt?.(sp.id, 'captured', 1)
            sector.setBaseAlarmAt?.(sp.id, false)
            res.capturedBaseId = sp.id
            // Clear any active QRF flare caller from this newly captured base
            if (this.qrfCallerBaseId === sp.id && this.clearActiveQrfCaller(bots)) {
              res.qrfCallAborted = true
            }
            if (sp.perkId === 'domination' && this.activeRaidBaseId) {
              // Capturing Citadel immediately terminates any active raid
              const raided = this.baseMap.get(this.activeRaidBaseId)
              if (raided) {
                raided.underRaid = false
                raided.raidProgress = 0
                raided.status = 'captured'
                sector.setBaseRaidVisualAt?.(raided.spec.id, false)
              }
              this.activeRaidBaseId = null
            }
            if (this.checkTheaterComplete()) res.theaterCompletedNow = true
            res.banner =
              this.capturedCount === this.bases.length && this.bases.length >= 8
                ? `${sp.name} CAPTURED  /  SECTOR CONSOLIDATED (+${sp.supplyValue} OM · ORBITAL DIRECTORATE SYNC)`
                : `${sp.name} CAPTURED  /  +${sp.perkLabel} ONLINE (+${sp.supplyValue} OM)`
          } else {
            sector.setBaseCaptureVisualAt?.(sp.id, 'capturing', b.captureProgress)
          }
        } else if (b.captureState === 'capturing') {
          b.captureState = 'paused'
          sector.setBaseCaptureVisualAt?.(sp.id, 'paused', b.captureProgress)
          res.banner = `CAPTURE PAUSED  /  RETURN TO ${sp.shortName} CORE`
        }
      }

      // 1c. Core-Destroyed Alternative Resolution: clearing remaining defenders completes neutralization!
      if (b.status === 'core_destroyed') {
        const aliveAtBase = bots.filter(
          (m) => m.alive && m.team === 'enemy' && m.ai.baseId === sp.id,
        ).length
        // Dehydrated Sector 06 garrisons live in snapshots, not `bots` — never finalize a base whose
        // surviving defenders are merely streamed out!
        const totalAlive = aliveAtBase + (opts.getDehydratedEnemyCount?.(sp.id) ?? 0)
        if (totalAlive === 0 && (b.reservesActivated || b.guardsEliminated >= 2)) {
          this.finalizeBaseDestroyed(b, sector, false)
          if (this.qrfCallerBaseId === sp.id && this.clearActiveQrfCaller(bots)) {
            res.qrfCallAborted = true
          }
          res.destroyedBaseId = sp.id
          if (this.checkTheaterComplete()) res.theaterCompletedNow = true
          res.banner = `${sp.name} NEUTRALIZED  /  CORE DESTROYED (NO PERK · SALVAGE ONLY)`
        }
      }
    }

    // 2. Localized Guard Vision Cones (spots Player OR Friendly troopers, alerts ONLY that guard's base!)
    if (hostileEnabled && worldDt > 0) {
      for (let i = 0; i < bots.length; i++) {
        const bot = bots[i]
        if (!bot.alive || bot.team !== 'enemy' || bot.ai.alertState === 'alert') continue
        const fwdX = Math.sin(bot.aimYaw)
        const fwdZ = Math.cos(bot.aimYaw)
        let seesInvader = false
        let spottedEye: Vec = playerEye
        let spottedDist = Infinity

        const checkSpot = (targetEye: Vec) => {
          this._toTarget.copy(targetEye).sub(bot.eye)
          const d = this._toTarget.length()
          if (d >= FRONTIER_VISION_RANGE || d <= 1e-4 || d >= spottedDist) return
          const hLen = Math.hypot(this._toTarget.x, this._toTarget.z)
          const dot = hLen > 1e-4 ? (this._toTarget.x * fwdX + this._toTarget.z * fwdZ) / hLen : 1
          if (dot >= FRONTIER_VISION_HALF_COS || d < 3.4) {
            if (hasLos(bot.eye, targetEye)) {
              seesInvader = true
              spottedEye = targetEye
              spottedDist = d
            }
          }
        }

        checkSpot(playerEye)
        for (let f = 0; f < bots.length; f++) {
          const fb = bots[f]
          if (fb.alive && fb.team === 'friendly') checkSpot(fb.eye)
        }

        if (seesInvader) {
          const wasPatrol = bot.ai.alertState === 'patrol'
          bot.ai.alertState = 'suspicious'
          bot.ai.lkp.copy(spottedEye)
          bot.ai.lkp.y -= 0.2
          bot.ai.lkpAge = 0
          if (wasPatrol) res.spottedNew = true
          const rangeSpeed = spottedDist < 8 ? 1.75 : spottedDist < 18 ? 1.15 : 0.85
          const detectMult = Math.max(0, opts.stealthDetectMult ?? 1)
          bot.ai.spotTimer += worldDt * rangeSpeed * detectMult
          if (bot.ai.spotTimer >= FRONTIER_REFLEX_SPOT_SEC) {
            bot.ai.alertState = 'alert'
            bot.ai.spotTimer = FRONTIER_REFLEX_SPOT_SEC
            const bid = bot.ai.baseId
            if (bid) {
              const aRes = this.alertBase(bid, spottedEye, bots, sector)
              if (aRes.newlyAlerted) {
                res.alarmTriggered = true
                const baseObj = this.baseMap.get(bid)
                if (baseObj && !res.banner) {
                  res.banner = `${baseObj.spec.name} ALERTED  /  GARRISON MOBILIZING`
                }
              }
              if (aRes.spawnReserves) res.spawnReservesBaseIds.push(bid)
            }
          }
        } else if (bot.ai.alertState === 'suspicious') {
          bot.ai.spotTimer = Math.max(0, bot.ai.spotTimer - worldDt * 0.55)
          if (bot.ai.spotTimer <= 0) bot.ai.alertState = 'patrol'
        }
      }
    }

    // 3. Per-Base Dynamic Enemy QRF (interceptable 3.2s flare caller; slowed by captured Valkyrie Relay EW perk!)
    if (!hostileEnabled || !opts.qrfEnabled) {
      if (this.clearActiveQrfCaller(bots)) res.qrfCallAborted = true
    } else if (worldDt > 0) {
      if (this.qrfCallerBotIdx >= 0) {
        const caller = bots.find((m) => m.index === this.qrfCallerBotIdx)
        const baseObj = this.qrfCallerBaseId ? this.baseMap.get(this.qrfCallerBaseId) : undefined
        const commsCut = !!baseObj && !!sector.stronghold?.isBaseQrfBlocked(baseObj.spec.id)
        if (!caller || !caller.alive || caller.team !== 'enemy' || !baseObj || this.isPlayerOwned(baseObj.status) || baseObj.status === 'destroyed' || commsCut) {
          this.clearActiveQrfCaller(bots)
          if (!commsCut && baseObj && !this.isPlayerOwned(baseObj.status) && baseObj.status !== 'destroyed') {
            this.qrfIntercepts++
            baseObj.qrfCooldown = 14.0 * perks.qrfCooldownMult
            res.qrfCallIntercepted = true
            res.banner = 'QRF CALL INTERCEPTED  /  HOSTILE GUNSHIP ABORTED'
          } else {
            res.qrfCallAborted = true
          }
        } else {
          this.qrfCallRemaining = Math.max(0, this.qrfCallRemaining - worldDt)
          caller.ai.qrfCallTimer = this.qrfCallRemaining
          if (this.qrfCallRemaining <= 0) {
            const flareOrigin = caller.pos.clone()
            this.clearActiveQrfCaller(bots)
            if (inboundProjected >= 2) {
              baseObj.qrfCooldown = 4.0 * perks.qrfCooldownMult
              res.qrfCallAborted = true
            } else {
              const tier = opts.threatTier
              const isOw = sector.missionKind === 'openworld'
              const cloneFabCrippled =
                isOw &&
                (!(sector.stronghold?.isBaseCloneFabOnline(baseObj.spec.id) ?? true) ||
                  !!opts.isBaseStarved?.(baseObj.spec.id))
              const maxWaves = isOw
                ? baseObj.spec.tier === 3
                  ? 7
                  : baseObj.spec.tier === 2
                    ? 4
                    : 3
                : baseObj.spec.tier === 3
                  ? 6
                  : baseObj.spec.tier === 2
                    ? 3
                    : 2
              const slotsAvail = 2 - inboundProjected
              const dual =
                !cloneFabCrippled &&
                baseObj.spec.tier === 3 &&
                activeProjected === 0 &&
                slotsAvail >= 2 &&
                (escalation >= 2 || baseObj.captureState === 'capturing') &&
                baseObj.qrfWavesSent + 2 <= maxWaves
              baseObj.qrfWavesSent += dual ? 2 : 1
              inboundProjected += dual ? 2 : 1
              activeProjected += dual ? 2 : 1
              const baseCd =
                baseObj.spec.tier === 3
                  ? tier === 'citadel'
                    ? 13.0
                    : 16.0
                  : 20.0
              baseObj.qrfCooldown = baseCd * perks.qrfCooldownMult * (cloneFabCrippled ? 1.65 : 1.0)
              res.spawnDynamicQrfBaseId = baseObj.spec.id
              res.qrfFlareOrigin = flareOrigin
              res.qrfCount = cloneFabCrippled
                ? 3
                : isOw
                  ? dual
                    ? 5
                    : Math.min(7, (baseObj.spec.tier === 3 ? 6 : 5) + (escalation >= 3 ? 1 : 0))
                  : dual
                    ? 4
                    : Math.min(6, (baseObj.spec.tier === 3 ? 5 : 4) + (escalation >= 3 ? 1 : 0))
              res.qrfDualWave = dual
              res.banner = dual
                ? `QRF FLARE UP  /  TWIN GUNSHIPS INBOUND TO ${baseObj.spec.shortName}`
                : cloneFabCrippled
                  ? `WEAKENED QRF FLARE  /  SMALL GUNSHIP INBOUND TO ${baseObj.spec.shortName}`
                  : `QRF FLARE UP  /  HOSTILE GUNSHIP INBOUND TO ${baseObj.spec.shortName}`
            }
          }
        }
      } else if (activeProjected < 2) {
        // Pick the most threatened alerted hostile base that is eligible to call QRF
        let bestBase: TerritoryBaseState | undefined
        let bestCaller: MissionBotView | undefined
        const isOw = sector.missionKind === 'openworld'
        for (const b of this.bases) {
          if (!b.alerted || b.baseLost || this.isPlayerOwned(b.status) || b.status === 'destroyed') continue
          if (b.qrfCooldown > 0) {
            b.qrfCooldown = Math.max(0, b.qrfCooldown - worldDt)
            continue
          }
          if (sector.stronghold?.isBaseQrfBlocked(b.spec.id)) continue
          const maxWaves = isOw
            ? b.spec.tier === 3
              ? 7
              : b.spec.tier === 2
                ? 4
                : 3
            : b.spec.tier === 3
              ? 6
              : b.spec.tier === 2
                ? 3
                : 2
          if (b.qrfWavesSent >= maxWaves) continue
          const aliveBaseEnemies = bots.filter(
            (m) => m.alive && m.team === 'enemy' && m.ai.baseId === b.spec.id,
          )
          const minTarget = isOw
            ? b.spec.tier === 3
              ? 14
              : b.spec.tier === 2
                ? 9
                : 6
            : b.spec.tier === 3
              ? 10
              : b.spec.tier === 2
                ? 6
                : 4
          if (aliveBaseEnemies.length === 0) {
            // Dehydrated Sector 06 garrisons must never permanently lock out QRF via a false `baseLost`!
            const dehydratedEnemies = opts.getDehydratedEnemyCount?.(b.spec.id) ?? 0
            if (dehydratedEnemies === 0 && b.reservesActivated && b.guardsEliminated >= 4) b.baseLost = true
            continue
          }
          if (aliveBaseEnemies.length >= minTarget) continue
          // Only call if player or friendly forces are actively contesting near this base
          const playerNear = Math.hypot(playerPos.x - b.spec.center.x, playerPos.z - b.spec.center.z) <= b.spec.activationRadius + 24
          const friendlyNear = bots.some(
            (m) =>
              m.alive &&
              m.team === 'friendly' &&
              Math.hypot(m.pos.x - b.spec.center.x, m.pos.z - b.spec.center.z) <= b.spec.activationRadius + 16,
          )
          if (!playerNear && !friendlyNear) continue
          bestBase = b
          bestCaller = aliveBaseEnemies[0]
          break
        }
        if (bestBase && bestCaller) {
          this.qrfCallerBotIdx = bestCaller.index
          this.qrfCallerBaseId = bestBase.spec.id
          this.qrfCallRemaining = QRF_CALL_DURATION_SEC
          bestCaller.ai.qrfCallTimer = QRF_CALL_DURATION_SEC
          bestCaller.ai.qrfCallDuration = QRF_CALL_DURATION_SEC
          res.qrfCallStartedBotIdx = bestCaller.index
          res.banner = `${bestBase.spec.shortName} CALLING QRF  /  ELIMINATE CALLER BEFORE FLARE LAUNCH`
        }
      }
    }

    // 4. Syndicate Counter-Raids on Captured Bases (while Overlord Citadel still stands!)
    if (hostileEnabled && worldDt > 0) {
      if (this.activeRaidBaseId) {
        const rb = this.baseMap.get(this.activeRaidBaseId)
        if (!rb || !rb.underRaid || rb.status === 'destroyed' || rb.status === 'hostile') {
          this.activeRaidBaseId = null
        } else {
          if (rb.raidGraceTimer > 0) {
            rb.raidGraceTimer = Math.max(0, rb.raidGraceTimer - worldDt)
          }
          const raidersAlive = bots.filter(
            (m) => m.alive && m.team === 'enemy' && m.ai.raidTargetBaseId === rb.spec.id,
          )
          const raidersAtCore = raidersAlive.filter(
            (m) => Math.hypot(m.pos.x - rb.spec.corePos.x, m.pos.z - rb.spec.corePos.z) <= FRONTIER_RAID_CONTEST_RADIUS,
          ).length
          let defendersAtCore =
            Math.hypot(playerPos.x - rb.spec.corePos.x, playerPos.z - rb.spec.corePos.z) <= FRONTIER_RAID_CONTEST_RADIUS
              ? 2
              : 0
          for (let i = 0; i < bots.length; i++) {
            const fb = bots[i]
            if (
              fb.alive &&
              fb.team === 'friendly' &&
              Math.hypot(fb.pos.x - rb.spec.corePos.x, fb.pos.z - rb.spec.corePos.z) <= FRONTIER_RAID_CONTEST_RADIUS
            ) {
              defendersAtCore++
            }
          }

          if (raidersAlive.length === 0 && rb.raidGraceTimer <= 0 && opts.inboundGunshipCount === 0) {
            // Raiders wiped out by turrets, garrison, or player!
            rb.underRaid = false
            rb.raidProgress = 0
            rb.status = 'captured'
            this.activeRaidBaseId = null
            this.raidsRepelled++
            this.warSupplies += 75
            this.raidCooldown = Math.max(38, (58 - escalation * 6) * perks.qrfCooldownMult)
            sector.setBaseRaidVisualAt?.(rb.spec.id, false)
            res.raidRepelledBaseId = rb.spec.id
            if (this.checkTheaterComplete()) res.theaterCompletedNow = true
            res.banner = `COUNTER-RAID REPELLED AT ${rb.spec.shortName}  /  +75 OM`
          } else if (raidersAtCore > defendersAtCore) {
            rb.raidProgress = Math.min(1, rb.raidProgress + worldDt / FRONTIER_RAID_DURATION_SEC)
            if (rb.raidProgress >= 1) {
              // Syndicate retook the captured base!
              rb.underRaid = false
              rb.raidProgress = 0
              rb.status = 'hostile'
              rb.ownership = 'hostile'
              rb.captureState = 'idle'
              rb.captureProgress = 0
              rb.counterAttackTriggered = false
              rb.baseLost = false
              rb.alerted = true
              this.activeRaidBaseId = null
              this.raidsLost++
              this.raidCooldown = Math.max(44, 62 * perks.qrfCooldownMult)
              // Convert surviving raiders into that base's defenders
              for (const r of raidersAlive) {
                r.ai.baseId = rb.spec.id
                r.ai.raidTargetBaseId = undefined
              }
              sector.setBaseRaidVisualAt?.(rb.spec.id, false)
              sector.setBaseOwnershipAt?.(rb.spec.id, 'hostile')
              sector.setBaseCaptureVisualAt?.(rb.spec.id, 'idle', 0)
              sector.setBaseAlarmAt?.(rb.spec.id, true)
              res.raidLostBaseId = rb.spec.id
              res.banner = `${rb.spec.name} OVERRUN BY SYNDICATE RAID  /  RECAPTURE OR LEVEL IT!`
            }
          } else if (rb.raidProgress > 0 && raidersAtCore === 0) {
            rb.raidProgress = Math.max(0, rb.raidProgress - worldDt * 0.08)
          }
        }
      } else if (
        opts.counterRaidsEnabled &&
        opts.qrfEnabled &&
        this.isCitadelStanding() &&
        this.capturedCount > 0 &&
        activeProjected < 2 &&
        inboundProjected < 2
      ) {
        // Citadel Comms cut slows raids significantly!
        const citBase = this.bases.find((b) => b.spec.perkId === 'domination')
        const citCommsCut = !!citBase && !!sector.stronghold?.isBaseQrfBlocked(citBase.spec.id)
        const rate = citCommsCut ? 0.35 : 1.0
        this.raidCooldown = Math.max(0, this.raidCooldown - worldDt * rate)
        if (this.raidCooldown <= 0) {
          const raided = this.triggerCounterRaid(sector)
          if (raided) {
            inboundProjected++
            activeProjected++
            res.raidDispatchBaseId = raided.spec.id
            res.banner = `SYNDICATE COUNTER-RAID INBOUND  /  DEFEND ${raided.spec.name} (FAST-TRAVEL VIA [TAB])`
          } else {
            this.raidCooldown = 30.0
          }
        }
      }
    }

    return res
  }
}
