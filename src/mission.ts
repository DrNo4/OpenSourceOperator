import { V, type Vec } from './art'
import type { CaptureVisualState, MainframeVisualState, MissionKind, SectorInstance } from './sector'
import type { BotAI, ThreatTier } from './ai'
import type { SoldierRole, SoldierTeam } from './soldier'
import type { SubsystemKind } from './stronghold'
import { QRF_CALL_DURATION_SEC } from './reinforcements'

export type MissionAlertLevel = 'stealth' | 'suspicious' | 'alarm'
export type MissionRating = 'GHOST' | 'SURGICAL' | 'ASSAULT' | 'SCORCHED EARTH' | 'COMMANDER' | 'ASSET LOST'
export type StrongholdState = 'hostile' | 'capturing' | 'captured' | 'core_destroyed' | 'scorched_earth'
export type StrongholdOutcome = 'none' | 'captured' | 'cleared_no_prize' | 'scorched_earth'
export type BaseLostReason =
  | 'none'
  | 'garrison_wiped'
  | 'core_collapse'
  | 'capture_overrun'
  | 'attrition_collapse'
  | 'reserves_exhausted'
export type VipPhase = 'patrol' | 'bunker' | 'breakout' | 'evac_hold' | 'escaped' | 'eliminated'
export type VipBreakoutReason =
  'none' | 'breach' | 'glass' | 'bodyguard' | 'wounded' | 'grenade' | 'mainframe' | 'casualties'
export type MissionFailReason = 'none' | 'hvt_escaped'

export const UPLOAD_DURATION_SEC = 12.0
export const UPLOAD_TETHER_RADIUS = 10.5
export const CAPTURE_DURATION_SEC = 18.0
export const CAPTURE_TETHER_RADIUS = 14.5
export const VIP_EVAC_DURATION_SEC = 15.0
export const VIP_EVAC_RADIUS = 4.6
export const VIP_MAINFRAME_BREAKOUT_PROGRESS = 0.35
export const VIP_CASUALTY_BREAKOUT_THRESHOLD = 4
export const REFLEX_SPOT_SEC = 1.6
export const EXFIL_RADIUS = 3.8
export const VISION_RANGE = 21.0
export const VISION_HALF_COS = Math.cos((54 * Math.PI) / 180)
export const CORPSE_SPOT_RANGE = 12.0
export const LOCAL_ALERT_RADIUS = 16.5

export type MissionBotView = {
  index: number
  team: SoldierTeam
  pos: Vec
  eye: Vec
  aimYaw: number
  alive: boolean
  role: SoldierRole
  ai: BotAI
  corpsePos: Vec
}

export type MissionTickResult = {
  spottedNew: boolean
  alarmTriggered: boolean
  uplinkTick: boolean
  uploadCompleted: boolean
  spawnQrf: boolean
  spawnDynamicQrf: boolean
  qrfCallStartedBotIdx: number
  qrfCallIntercepted: boolean
  qrfCallAborted?: boolean
  qrfFlareOrigin?: Vec
  exfilUnlocked: boolean
  missionCompleted: boolean
  vipBunkered: boolean
  vipBreakout: boolean
  vipEvacStarted: boolean
  vipEvacTick: boolean
  vipEscaped: boolean
  spawnReserves?: boolean
  spawnCounterAttackQrf?: boolean
  baseCaptured?: boolean
  strongholdCleared?: boolean
  baseLostNow?: boolean
  qrfCount?: number
  qrfDualWave?: boolean
  banner?: string
}

export class MissionController {
  active = false
  kind: MissionKind = 'sabotage'
  infiltrated = false
  uploadState: MainframeVisualState = 'idle'
  uploadProgress = 0
  blueprintStolen = false
  blueprintDestroyed = false
  bonusEarned = false
  airstrikeUsed = false
  hvtKilledByAirstrike = false
  hvtEliminated = false
  // Open-World Stronghold Assault state (Sector 04 & future Multi-POI)
  strongholdState: StrongholdState = 'hostile'
  strongholdOutcome: StrongholdOutcome = 'none'
  captureState: CaptureVisualState = 'idle'
  captureProgress = 0
  coreDestroyed = false
  prototypeSecured = false
  reservesActivated = false
  counterAttackTriggered = false
  baseLost = false
  baseLostReason: BaseLostReason = 'none'
  assaultContactPos = new V(0, 1.4, -36)
  hasAssaultContact = false
  strongholdAlarmTime = 0
  subsystemsDestroyed = { aa: false, comms: false, power: false }
  turretsDestroyed = 0
  vipPhase: VipPhase = 'patrol'
  vipBreakoutReason: VipBreakoutReason = 'none'
  vipEvacProgress = 0
  vipEvacZoneIdx = 0
  vipEvacLabel = 'SW HELIPAD'
  exfilUnlocked = false
  completed = false
  failed = false
  failReason: MissionFailReason = 'none'
  dismissedDebrief = false
  alertLevel: MissionAlertLevel = 'stealth'
  detectedByPatrol = false
  lockdownActive = false
  qrfSpawned = false
  dynamicQrfWavesSent = 0
  dynamicQrfCooldown = 0
  qrfCallerBotIdx = -1
  qrfCallRemaining = 0
  qrfIntercepts = 0
  elapsedSec = 0
  guardsEliminated = 0
  vitalKills = 0
  rating: MissionRating = 'GHOST'
  private tickCueAccum = 0
  private evacCueAccum = 0
  private _toPlayer = new V()

  reset(active: boolean, kind: MissionKind = 'sabotage') {
    this.active = active
    this.kind = kind
    this.infiltrated = false
    this.uploadState = 'idle'
    this.uploadProgress = 0
    this.blueprintStolen = false
    this.blueprintDestroyed = false
    this.bonusEarned = false
    this.airstrikeUsed = false
    this.hvtKilledByAirstrike = false
    this.hvtEliminated = false
    this.strongholdState = 'hostile'
    this.strongholdOutcome = 'none'
    this.captureState = 'idle'
    this.captureProgress = 0
    this.coreDestroyed = false
    this.prototypeSecured = false
    this.reservesActivated = false
    this.counterAttackTriggered = false
    this.baseLost = false
    this.baseLostReason = 'none'
    this.assaultContactPos.set(0, 1.4, -36)
    this.hasAssaultContact = false
    this.strongholdAlarmTime = 0
    this.subsystemsDestroyed = { aa: false, comms: false, power: false }
    this.turretsDestroyed = 0
    this.vipPhase = 'patrol'
    this.vipBreakoutReason = 'none'
    this.vipEvacProgress = 0
    this.vipEvacZoneIdx = 0
    this.vipEvacLabel = 'SW HELIPAD'
    this.exfilUnlocked = false
    this.completed = false
    this.failed = false
    this.failReason = 'none'
    this.dismissedDebrief = false
    this.alertLevel = 'stealth'
    this.detectedByPatrol = false
    this.lockdownActive = false
    this.qrfSpawned = false
    this.dynamicQrfWavesSent = 0
    this.dynamicQrfCooldown = 0
    this.qrfCallerBotIdx = -1
    this.qrfCallRemaining = 0
    this.qrfIntercepts = 0
    this.elapsedSec = 0
    this.guardsEliminated = 0
    this.vitalKills = 0
    this.rating = 'GHOST'
    this.tickCueAccum = 0
    this.evacCueAccum = 0
  }

  get uploadTimeRemaining(): number {
    return Math.max(0, (1 - this.uploadProgress) * UPLOAD_DURATION_SEC)
  }

  get captureTimeRemaining(): number {
    return Math.max(0, (1 - this.captureProgress) * CAPTURE_DURATION_SEC)
  }

  get vipEvacTimeRemaining(): number {
    return Math.max(0, (1 - this.vipEvacProgress) * VIP_EVAC_DURATION_SEC)
  }

  getActiveVipEvacPos(sector: SectorInstance): Vec | undefined {
    const zones = sector.vipLayout?.evacZones
    if (zones && zones.length > 0) {
      return zones[Math.max(0, Math.min(zones.length - 1, this.vipEvacZoneIdx))].pos
    }
    return sector.exfilPos
  }

  setVipEvacZone(idx: number, sector: SectorInstance) {
    const zones = sector.vipLayout?.evacZones
    if (!zones || zones.length === 0) return
    const clamped = Math.max(0, Math.min(zones.length - 1, idx))
    this.vipEvacZoneIdx = clamped
    this.vipEvacLabel = zones[clamped].label
    if (this.vipPhase === 'breakout' || this.vipPhase === 'evac_hold') {
      sector.setVipEvacVisual?.(true, clamped)
    }
  }

  private pickInitialVipEvacZone(sector: SectorInstance, threatPos?: Vec): number {
    const zones = sector.vipLayout?.evacZones
    if (!zones || zones.length <= 1 || !threatPos) return 0
    // Pick the extraction pad farthest from the player's current threat axis!
    let bestIdx = 0
    let bestDist = -Infinity
    for (let i = 0; i < zones.length; i++) {
      const zPos = zones[i].pos
      const d = Math.hypot(zPos.x - threatPos.x, zPos.z - threatPos.z)
      if (d > bestDist) {
        bestDist = d
        bestIdx = i
      }
    }
    return bestIdx
  }

  private enterVipBunker(): boolean {
    if (this.hvtEliminated || this.failed || this.vipPhase !== 'patrol') return false
    this.vipPhase = 'bunker'
    return true
  }

  triggerVipBreakout(
    reason: VipBreakoutReason,
    bots: readonly MissionBotView[],
    sector: SectorInstance,
    threatPos?: Vec,
  ): boolean {
    if (!this.active || this.hvtEliminated || this.failed) return false
    if (
      this.vipPhase === 'breakout' ||
      this.vipPhase === 'evac_hold' ||
      this.vipPhase === 'escaped' ||
      this.vipPhase === 'eliminated'
    ) {
      return false
    }
    this.vipPhase = 'breakout'
    this.vipBreakoutReason = reason
    this.vipEvacProgress = 0
    this.evacCueAccum = 0
    this.alertLevel = 'alarm'
    this.detectedByPatrol = true
    const chosenPad = this.pickInitialVipEvacZone(sector, threatPos)
    const zones = sector.vipLayout?.evacZones
    this.vipEvacZoneIdx = chosenPad
    this.vipEvacLabel = zones?.[chosenPad]?.label ?? 'SW HELIPAD'
    sector.setAlarmVisual?.(true)
    sector.setVipEvacVisual?.(true, chosenPad)
    for (const b of bots) {
      if (!b.alive || b.team !== 'enemy') continue
      b.ai.alertState = 'alert'
      b.ai.spotTimer = REFLEX_SPOT_SEC
      if (threatPos) {
        b.ai.lkp.copy(threatPos)
        b.ai.lkpAge = 0
      }
      if (b.ai.isHvt) {
        b.ai.vipRouteId = -1
        b.ai.vipLowerRouteId = -1
        b.ai.vipWaypointIdx = 0
        // Do NOT solo-dash ahead of the protection detail at breakout start; keep evasive dash ready for threats!
        b.ai.vipDashTimer = 0
        b.ai.vipDashCooldown = 2.6
        b.ai.coverId = -1
        b.ai.pathTimer = 0
      } else if (b.ai.zone === 'command' || b.ai.squadOrder === 'escort') {
        // Immediately replan escort paths on tick 0 so Point-Man & Shield surge out BEFORE the VIP!
        b.ai.pathTimer = 0
      }
    }
    return true
  }

  startUpload(
    bots: readonly MissionBotView[],
    sector: SectorInstance,
  ): { started: boolean; alreadyDone: boolean } {
    if (!this.active || this.failed || this.blueprintDestroyed) return { started: false, alreadyDone: false }
    if (this.uploadState === 'complete') return { started: false, alreadyDone: true }
    if (this.uploadState === 'uploading') return { started: false, alreadyDone: false }
    this.infiltrated = true
    this.uploadState = 'uploading'
    this.lockdownActive = true
    this.alertLevel = 'alarm'
    this.tickCueAccum = 0
    // Lab lockdown puts lab/courtyard guards onto Mainframe response and locks Command Deck into VIP Bunker!
    const mf = sector.terminals.find((t) => t.id === 'mainframe')?.pos
    for (const b of bots) {
      if (!b.alive || b.team !== 'enemy') continue
      if (b.ai.zone === 'command') {
        b.ai.alertState = 'alert'
        b.ai.spotTimer = REFLEX_SPOT_SEC
        if (mf) {
          b.ai.lkp.set(mf.x, 1.4, mf.z)
          b.ai.lkpAge = 0
        }
      } else if (b.ai.zone === 'lab' || (mf && b.pos.distanceTo(mf) < 22)) {
        b.ai.alertState = 'alert'
        b.ai.spotTimer = REFLEX_SPOT_SEC
        if (mf) {
          b.ai.lkp.set(mf.x, 1.4, mf.z)
          b.ai.lkpAge = 0
        }
      }
    }
    this.enterVipBunker()
    sector.setAlarmVisual?.(true)
    sector.setMainframeState?.('uploading', this.uploadProgress)
    return { started: true, alreadyDone: false }
  }

  startCapture(
    bots: readonly MissionBotView[],
    sector: SectorInstance,
  ): { started: boolean; alreadyDone: boolean; blockedByDamage: boolean; activateReserves: boolean } {
    if (!this.active || this.failed || this.kind !== 'stronghold') {
      return { started: false, alreadyDone: false, blockedByDamage: false, activateReserves: false }
    }
    if (this.coreDestroyed || this.captureState === 'destroyed') {
      return { started: false, alreadyDone: false, blockedByDamage: true, activateReserves: false }
    }
    if (this.captureState === 'captured') {
      return { started: false, alreadyDone: true, blockedByDamage: false, activateReserves: false }
    }
    if (this.captureState === 'capturing') {
      return { started: false, alreadyDone: false, blockedByDamage: false, activateReserves: false }
    }
    this.infiltrated = true
    this.captureState = 'capturing'
    this.strongholdState = 'capturing'
    this.lockdownActive = true
    this.alertLevel = 'alarm'
    this.tickCueAccum = 0
    const activateReserves = !this.reservesActivated && (sector.reserveSpawns?.length ?? 0) > 0
    if (activateReserves) this.reservesActivated = true
    const corePos = sector.terminals.find((t) => t.id === 'core')?.pos
    if (corePos) {
      this.mobilizeStrongholdGarrison(new V(corePos.x, 1.4, corePos.z), bots, sector)
    } else {
      sector.setAlarmVisual?.(true)
    }
    sector.setCaptureVisual?.('capturing', this.captureProgress)
    return { started: true, alreadyDone: false, blockedByDamage: false, activateReserves }
  }

  reportStrongholdContact(pos: Vec) {
    if (this.kind !== 'stronghold') return
    this.assaultContactPos.set(pos.x, Math.max(1.1, pos.y), pos.z)
    this.hasAssaultContact = true
  }

  /**
   * Stronghold Base-Wide Mobilization: when Redrock Basin comes under assault, the base alarm
   * alerts ALL surviving defenders across every zone so they converge and fight together!
   */
  mobilizeStrongholdGarrison(
    contactPos: Vec,
    allBots: readonly MissionBotView[],
    sector: SectorInstance,
  ): boolean {
    if (this.kind !== 'stronghold' || !this.active || this.failed) return false
    const newlyAlarmed = this.alertLevel !== 'alarm'
    this.reportStrongholdContact(contactPos)
    this.alertLevel = 'alarm'
    this.detectedByPatrol = true
    sector.setAlarmVisual?.(true)
    for (const b of allBots) {
      if (!b.alive || b.team !== 'enemy') continue
      const wasAlert = b.ai.alertState === 'alert'
      b.ai.alertState = 'alert'
      b.ai.spotTimer = REFLEX_SPOT_SEC
      if (!wasAlert || b.ai.lkpAge > 3.5) {
        b.ai.lkp.copy(this.assaultContactPos)
        b.ai.lkpAge = 0
      }
    }
    return newlyAlarmed
  }

  onSubsystemDamaged(
    worldPos: Vec,
    allBots: readonly MissionBotView[],
    sector: SectorInstance,
  ): boolean {
    if (!this.active || this.failed || this.kind !== 'stronghold') return false
    return this.mobilizeStrongholdGarrison(worldPos, allBots, sector)
  }

  onSubsystemDestroyed(
    kind: SubsystemKind,
    sector: SectorInstance,
    bots?: readonly MissionBotView[],
  ): { coreLostNow: boolean; commsCutNow: boolean; operationResolved: boolean } {
    let coreLostNow = false
    let commsCutNow = false
    let operationResolved = false
    if (!this.active || this.kind !== 'stronghold') {
      return { coreLostNow, commsCutNow, operationResolved }
    }
    if (kind === 'aa_radar') this.subsystemsDestroyed.aa = true
    if (kind === 'power') this.subsystemsDestroyed.power = true
    if (kind === 'comms') {
      commsCutNow = !this.subsystemsDestroyed.comms
      this.subsystemsDestroyed.comms = true
      if (this.qrfCallerBotIdx >= 0 && bots) {
        const caller = bots.find((b) => b.index === this.qrfCallerBotIdx)
        if (caller) caller.ai.qrfCallTimer = 0
        this.qrfCallerBotIdx = -1
        this.qrfCallRemaining = 0
      }
    }
    if (kind === 'core' && !this.prototypeSecured && !this.coreDestroyed) {
      this.coreDestroyed = true
      coreLostNow = true
      this.captureState = 'destroyed'
      this.captureProgress = 0
      this.lockdownActive = false
      if (this.strongholdState !== 'scorched_earth') {
        this.strongholdState = 'core_destroyed'
      }
      sector.setCaptureVisual?.('destroyed', 0)
      if (bots && this.reservesActivated) {
        const aliveEnemies = bots.filter((b) => b.alive && b.team === 'enemy').length
        if (aliveEnemies === 0 && !this.completed) {
          this.completed = true
          this.strongholdOutcome =
            this.strongholdState === 'scorched_earth' ? 'scorched_earth' : 'cleared_no_prize'
          this.rating = this.computeRating()
          operationResolved = true
        }
      }
    }
    return { coreLostNow, commsCutNow, operationResolved }
  }

  onBotDamaged(
    target: MissionBotView,
    sourcePos: Vec,
    allBots: readonly MissionBotView[],
    sector: SectorInstance,
  ): { alarmed: boolean; vipBreakout: boolean } {
    if (!this.active || !target.alive || this.failed) return { alarmed: false, vipBreakout: false }
    const wasAlarm = this.alertLevel === 'alarm'
    target.ai.alertState = 'alert'
    target.ai.spotTimer = REFLEX_SPOT_SEC
    target.ai.lkp.copy(sourcePos)
    target.ai.lkpAge = 0
    if (this.kind === 'stronghold') {
      const newlyAlarmed = this.mobilizeStrongholdGarrison(sourcePos, allBots, sector)
      return { alarmed: newlyAlarmed, vipBreakout: false }
    }
    this.spreadAlert(target.pos, sourcePos, LOCAL_ALERT_RADIUS, allBots)
    let vipBreakout = false
    if (target.ai.isHvt) {
      vipBreakout = this.triggerVipBreakout('wounded', allBots, sector, sourcePos)
    } else if (!wasAlarm) {
      this.detectedByPatrol = true
      this.alertLevel = 'alarm'
      this.enterVipBunker()
      sector.setAlarmVisual?.(true)
    } else {
      this.enterVipBunker()
    }
    return { alarmed: !wasAlarm && this.alertLevel === 'alarm', vipBreakout }
  }

  onBotKilled(
    killed: { isHvt: boolean; zone: BotAI['zone']; role: SoldierRole },
    isVital: boolean,
    allBots: readonly MissionBotView[],
    sector: SectorInstance,
    sourcePos?: Vec,
    fromAirstrike = false,
    opts?: { victimPos?: Vec; loudKill?: boolean; fromFriendly?: boolean },
  ): { hvtDone: boolean; exfilUnlocked: boolean; vipBreakout: boolean; sniperAlarm: boolean } {
    if (!this.active) return { hvtDone: false, exfilUnlocked: false, vipBreakout: false, sniperAlarm: false }
    this.guardsEliminated++
    if (isVital) this.vitalKills++
    let hvtDone = false
    let vipBreakout = false
    let sniperAlarm = false
    if (killed.isHvt && !this.hvtEliminated && !this.failed) {
      this.hvtEliminated = true
      if (fromAirstrike) this.hvtKilledByAirstrike = true
      this.vipPhase = 'eliminated'
      this.vipEvacProgress = 0
      sector.setVipEvacVisual?.(false)
      hvtDone = true
    } else if (!this.hvtEliminated && !this.failed && killed.zone === 'command') {
      // Losing his Command Heavy Bodyguard (or all upper-deck protectors while alert) triggers immediate breakout!
      const commandBodyguardsLeft = allBots.filter(
        (b) => b.alive && b.team === 'enemy' && !b.ai.isHvt && b.ai.zone === 'command',
      ).length
      const leadBodyguardDown = killed.role === 'heavy'
      const hvtAware =
        this.alertLevel === 'alarm' ||
        this.vipPhase === 'bunker' ||
        allBots.some((b) => b.alive && b.team === 'enemy' && b.ai.isHvt && b.ai.alertState !== 'patrol')
      if (hvtAware && (leadBodyguardDown || commandBodyguardsLeft === 0)) {
        vipBreakout = this.triggerVipBreakout('bodyguard', allBots, sector, sourcePos)
      }
    }
    // Long-range / loud sniper takedown alerts nearby comrades & triggers coordinated counter-sniper response!
    if ((opts?.loudKill || (this.kind === 'stronghold' && opts?.fromFriendly)) && sourcePos && opts?.victimPos && !fromAirstrike && !this.failed) {
      const killDist = opts.victimPos.distanceTo(sourcePos)
      if (this.kind === 'stronghold') {
        const newlyAlarmed = this.mobilizeStrongholdGarrison(sourcePos, allBots, sector)
        if (killDist > 26) {
          for (const b of allBots) {
            if (b.alive && b.team === 'enemy') b.ai.sniperContactTimer = 6.0
          }
          if (newlyAlarmed) sniperAlarm = true
        }
      } else {
        const spreadR = killDist > 26 ? 34 : LOCAL_ALERT_RADIUS
        let alerted = false
        for (const b of allBots) {
          if (!b.alive || b.team !== 'enemy') continue
          if (b.pos.distanceTo(opts.victimPos) <= spreadR || b.ai.zone === 'command') {
            if (b.ai.alertState !== 'alert') {
              b.ai.alertState = 'alert'
              b.ai.spotTimer = REFLEX_SPOT_SEC
              alerted = true
            }
            b.ai.lkp.copy(sourcePos)
            b.ai.lkp.y = Math.max(1.1, sourcePos.y - 0.15)
            b.ai.lkpAge = 0
            if (killDist > 26) b.ai.sniperContactTimer = 6.0
          }
        }
        if ((alerted || killDist > 26) && this.alertLevel !== 'alarm') {
          this.detectedByPatrol = true
          this.alertLevel = 'alarm'
          this.enterVipBunker()
          sector.setAlarmVisual?.(true)
          sniperAlarm = killDist > 26
        }
      }
    }
    const exfilNow = this.checkExfilUnlock(sector)
    return { hvtDone, exfilUnlocked: exfilNow, vipBreakout, sniperAlarm }
  }

  emitNoise(
    origin: Vec,
    radius: number,
    allBots: readonly MissionBotView[],
    sector: SectorInstance,
    escalateAlarm = true,
  ): boolean {
    if (!this.active || radius <= 0 || this.failed) return false
    let anyAlerted = false
    for (const b of allBots) {
      if (!b.alive || b.team !== 'enemy') continue
      const d = b.pos.distanceTo(origin)
      if (d <= radius) {
        if (b.ai.alertState !== 'alert') {
          b.ai.alertState = 'alert'
          b.ai.spotTimer = REFLEX_SPOT_SEC
          anyAlerted = true
        }
        b.ai.lkp.copy(origin)
        b.ai.lkp.y = Math.max(1.1, origin.y - 0.15)
        b.ai.lkpAge = 0
      } else if (d <= radius * 1.45 && b.ai.alertState === 'patrol') {
        b.ai.alertState = 'suspicious'
        b.ai.spotTimer = Math.max(b.ai.spotTimer, REFLEX_SPOT_SEC * 0.35)
        b.ai.lkp.copy(origin)
        b.ai.lkpAge = 0
      }
    }
    if (anyAlerted && escalateAlarm && this.alertLevel !== 'alarm') {
      if (this.kind === 'stronghold') {
        return this.mobilizeStrongholdGarrison(origin, allBots, sector)
      }
      this.detectedByPatrol = true
      this.alertLevel = 'alarm'
      this.enterVipBunker()
      sector.setAlarmVisual?.(true)
      // Ensure Command Deck detail enters bunker readiness on compound alarm
      for (const b of allBots) {
        if (b.alive && b.team === 'enemy' && b.ai.zone === 'command') {
          b.ai.alertState = 'alert'
          b.ai.spotTimer = REFLEX_SPOT_SEC
        }
      }
      return true
    }
    if (anyAlerted && escalateAlarm && this.kind === 'stronghold' && this.alertLevel === 'alarm') {
      this.mobilizeStrongholdGarrison(origin, allBots, sector)
    }
    if (anyAlerted && this.alertLevel === 'stealth') {
      this.alertLevel = 'suspicious'
    }
    return false
  }

  triggerFullAlarm(sourcePos: Vec, allBots: readonly MissionBotView[], sector: SectorInstance): boolean {
    const newlyAlarmed = this.alertLevel !== 'alarm'
    if (this.kind === 'stronghold') this.reportStrongholdContact(sourcePos)
    this.alertLevel = 'alarm'
    this.detectedByPatrol = true
    this.enterVipBunker()
    sector.setAlarmVisual?.(true)
    for (const b of allBots) {
      if (!b.alive || b.team !== 'enemy') continue
      b.ai.alertState = 'alert'
      b.ai.spotTimer = REFLEX_SPOT_SEC
      b.ai.lkp.copy(sourcePos)
      b.ai.lkpAge = 0
    }
    return newlyAlarmed
  }

  private spreadAlert(origin: Vec, threatPos: Vec, radius: number, allBots: readonly MissionBotView[]) {
    for (const b of allBots) {
      if (!b.alive || b.team !== 'enemy' || b.ai.alertState === 'alert') continue
      if (b.pos.distanceTo(origin) <= radius) {
        b.ai.alertState = 'alert'
        b.ai.spotTimer = REFLEX_SPOT_SEC
        b.ai.lkp.copy(threatPos)
        b.ai.lkpAge = 0
      }
    }
  }

  private clearActiveQrfCaller(bots?: readonly MissionBotView[]): boolean {
    if (this.qrfCallerBotIdx < 0) return false
    if (bots) {
      const caller = bots.find((b) => b.index === this.qrfCallerBotIdx)
      if (caller) caller.ai.qrfCallTimer = 0
    }
    this.qrfCallerBotIdx = -1
    this.qrfCallRemaining = 0
    return true
  }

  onBaseCratered(
    sector: SectorInstance,
    hvtKilledByStrike: boolean,
    bots?: readonly MissionBotView[],
  ): {
    exfilUnlocked: boolean
    blueprintDestroyedNow: boolean
    strongholdLeveled?: boolean
    qrfCallCancelled?: boolean
  } {
    if (!this.active || this.failed) return { exfilUnlocked: false, blueprintDestroyedNow: false }
    this.airstrikeUsed = true
    this.infiltrated = true
    this.alertLevel = 'alarm'
    this.detectedByPatrol = true
    this.lockdownActive = false
    let blueprintDestroyedNow = false
    let strongholdLeveled = false
    if (this.kind === 'stronghold') {
      let qrfCallCancelled = false
      if (!this.prototypeSecured) {
        this.coreDestroyed = true
        this.baseLost = true
        this.baseLostReason = 'core_collapse'
        this.captureState = 'destroyed'
        this.captureProgress = 0
        this.strongholdState = 'scorched_earth'
        this.strongholdOutcome = 'scorched_earth'
        this.completed = true
        this.rating = 'SCORCHED EARTH'
        qrfCallCancelled = this.clearActiveQrfCaller(bots)
        sector.setBaseOwnership?.('destroyed')
        sector.setCaptureVisual?.('destroyed', 0)
        strongholdLeveled = true
      }
      return { exfilUnlocked: false, blueprintDestroyedNow: false, strongholdLeveled, qrfCallCancelled }
    }
    if (this.kind === 'blueprint' && this.uploadState !== 'complete' && !this.blueprintStolen) {
      this.blueprintDestroyed = true
      this.bonusEarned = false
      this.uploadState = 'idle'
      this.uploadProgress = 0
      blueprintDestroyedNow = true
    }
    if (hvtKilledByStrike && !this.hvtEliminated) {
      this.hvtEliminated = true
      this.hvtKilledByAirstrike = true
      this.vipPhase = 'eliminated'
      this.vipEvacProgress = 0
      sector.setVipEvacVisual?.(false)
    }
    const exfilUnlocked = this.checkExfilUnlock(sector)
    return { exfilUnlocked, blueprintDestroyedNow }
  }

  private checkExfilUnlock(sector: SectorInstance): boolean {
    if (this.kind === 'stronghold') return false
    const primaryDataResolved = this.uploadState === 'complete' || this.blueprintDestroyed
    if (!this.failed && !this.exfilUnlocked && primaryDataResolved && this.hvtEliminated) {
      this.exfilUnlocked = true
      sector.setVipEvacVisual?.(false)
      sector.setExfilActive?.(true)
      return true
    }
    return false
  }

  private computeRating(): MissionRating {
    if (this.kind === 'stronghold') {
      if (this.strongholdOutcome === 'captured') return 'COMMANDER'
      if (this.strongholdOutcome === 'scorched_earth') return 'SCORCHED EARTH'
      if (this.coreDestroyed) return 'ASSET LOST'
      return 'ASSAULT'
    }
    if (this.airstrikeUsed && this.kind === 'blueprint' && !this.blueprintStolen) {
      return 'SCORCHED EARTH'
    }
    if (!this.detectedByPatrol && this.guardsEliminated <= 5) return 'GHOST'
    if (!this.detectedByPatrol || (this.guardsEliminated > 0 && this.vitalKills >= this.guardsEliminated)) {
      return 'SURGICAL'
    }
    return 'ASSAULT'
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
    qrfOpts?: {
      enabled?: boolean
      threatTier?: ThreatTier
      gunshipActive?: boolean
      activeGunshipCount?: number
      inboundGunshipCount?: number
      qrfBlocked?: boolean
      stealthDetectMult?: number
    },
  ): MissionTickResult {
    const res: MissionTickResult = {
      spottedNew: false,
      alarmTriggered: false,
      uplinkTick: false,
      uploadCompleted: false,
      spawnQrf: false,
      spawnDynamicQrf: false,
      qrfCallStartedBotIdx: -1,
      qrfCallIntercepted: false,
      exfilUnlocked: false,
      missionCompleted: false,
      vipBunkered: false,
      vipBreakout: false,
      vipEvacStarted: false,
      vipEvacTick: false,
      vipEscaped: false,
    }
    if (!this.active) return res
    if (this.failed) {
      if (this.clearActiveQrfCaller(bots)) res.qrfCallAborted = true
      return res
    }

    if (!this.completed) {
      this.elapsedSec += realDt
    }

    // 1. Check compound / stronghold perimeter infiltration
    const hvtName = (sector.hvtName ?? 'Dr. Kestrel').toUpperCase()
    const isBlueprint = this.kind === 'blueprint'
    const isStronghold = this.kind === 'stronghold'
    if (!this.infiltrated && sector.infiltrateBounds) {
      const b = sector.infiltrateBounds
      const inBounds = (p: Vec) => p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ
      let breacherPos: Vec | null = inBounds(playerPos) ? playerPos : null
      if (!breacherPos && isStronghold) {
        for (let i = 0; i < bots.length; i++) {
          const fb = bots[i]
          if (fb.alive && fb.team === 'friendly' && inBounds(fb.pos)) {
            breacherPos = fb.pos
            break
          }
        }
      }
      if (breacherPos) {
        this.infiltrated = true
        if (isStronghold) {
          if (!this.reservesActivated && (sector.reserveSpawns?.length ?? 0) > 0) {
            this.reservesActivated = true
            res.spawnReserves = true
          }
          if (this.alertLevel === 'alarm') {
            this.mobilizeStrongholdGarrison(breacherPos, bots, sector)
          }
        }
        res.banner = isStronghold
          ? 'STRONGHOLD PERIMETER BREACHED  /  CAPTURE COMMAND CORE INTACT OR LEVEL BASE'
          : isBlueprint
            ? `PERIMETER BREACHED  /  STEAL BLUEPRINT (+BONUS) & ELIMINATE ${hvtName}`
            : 'PERIMETER BREACHED  /  LOCATE MAINFRAME & DIRECTOR'
      }
    }

    // 1b. Stronghold Base Assault: track alarm duration, ensure all garrison stays mobilized & deploy Citadel Reserves under heavy assault!
    if (isStronghold && this.alertLevel === 'alarm' && hostileEnabled && !this.completed && worldDt > 0) {
      this.strongholdAlarmTime += worldDt
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i]
        if (b.alive && b.team === 'enemy' && b.ai.alertState !== 'alert') {
          b.ai.alertState = 'alert'
          b.ai.spotTimer = REFLEX_SPOT_SEC
          b.ai.lkp.copy(this.assaultContactPos)
          b.ai.lkpAge = 0
        }
      }
      if (
        !this.reservesActivated &&
        (sector.reserveSpawns?.length ?? 0) > 0 &&
        (this.guardsEliminated >= 3 ||
          this.subsystemsDestroyed.aa ||
          this.subsystemsDestroyed.comms ||
          this.subsystemsDestroyed.power ||
          this.strongholdAlarmTime >= 6.0)
      ) {
        this.reservesActivated = true
        res.spawnReserves = true
      }
    }

    // 2b. Stronghold Command Core Capture Hold Progression (Sector 04 & Multi-POI)
    if (
      isStronghold &&
      (this.captureState === 'capturing' || this.captureState === 'paused') &&
      !this.coreDestroyed &&
      !this.completed
    ) {
      const corePos = sector.terminals.find((t) => t.id === 'core')?.pos
      const dist = corePos ? Math.hypot(playerPos.x - corePos.x, playerPos.z - corePos.z) : Infinity
      const dy = corePos ? Math.abs(playerPos.y - corePos.y) : Infinity
      const inRange = dist <= CAPTURE_TETHER_RADIUS && dy < 4.5
      if (inRange) {
        if (this.captureState === 'paused') {
          this.captureState = 'capturing'
          res.banner = 'CAPTURE RESUMED  /  HOLD COMMAND CITADEL'
        }
        this.captureProgress = Math.min(1, this.captureProgress + realDt / CAPTURE_DURATION_SEC)
        this.tickCueAccum += realDt
        if (this.tickCueAccum >= 1.35) {
          this.tickCueAccum = 0
          res.uplinkTick = true
        }
        if (!this.counterAttackTriggered && this.captureProgress >= 0.22) {
          this.counterAttackTriggered = true
          if (this.baseLost) {
            res.banner = 'SYNDICATE BASE ABANDONED  /  HOLD CITADEL TO FINISH CAPTURE'
          } else if (qrfOpts?.qrfBlocked || this.subsystemsDestroyed.comms) {
            res.banner = 'COMMS OFFLINE  /  ENEMY QRF COUNTER-ATTACK BLOCKED!'
          } else {
            res.spawnCounterAttackQrf = true
            res.banner = 'ENEMY QRF COUNTER-ATTACK INBOUND  /  HOLD COMMAND CITADEL!'
          }
        }
        if (this.captureProgress >= 1) {
          this.captureState = 'captured'
          this.strongholdState = 'captured'
          this.strongholdOutcome = 'captured'
          this.prototypeSecured = true
          this.bonusEarned = true
          this.completed = true
          this.rating = this.computeRating()
          if (this.clearActiveQrfCaller(bots)) res.qrfCallAborted = true
          sector.setBaseOwnership?.('friendly')
          sector.setCaptureVisual?.('captured', 1)
          res.baseCaptured = true
          res.missionCompleted = true
          res.banner = 'STRONGHOLD CAPTURED  /  BASE FLIPPED TO AEGIS CONTROL (+PROTOTYPE SECURED)'
        } else {
          sector.setCaptureVisual?.('capturing', this.captureProgress)
        }
      } else if (this.captureState === 'capturing') {
        this.captureState = 'paused'
        sector.setCaptureVisual?.('paused', this.captureProgress)
        res.banner = 'CAPTURE PAUSED  /  RETURN TO COMMAND CITADEL'
      }
    }

    // 2c. Stronghold Alternative Resolution: if fragile Core was destroyed, clearing the garrison completes the assault with Consequence!
    if (isStronghold && this.coreDestroyed && !this.completed && !this.failed) {
      const aliveEnemies = bots.filter((b) => b.alive && b.team === 'enemy').length
      if (aliveEnemies === 0 && (this.reservesActivated || this.guardsEliminated >= 10)) {
        this.completed = true
        this.strongholdOutcome =
          this.strongholdState === 'scorched_earth' ? 'scorched_earth' : 'cleared_no_prize'
        this.rating = this.computeRating()
        if (this.clearActiveQrfCaller(bots)) res.qrfCallAborted = true
        res.strongholdCleared = true
        res.missionCompleted = true
        res.banner =
          this.strongholdOutcome === 'scorched_earth'
            ? 'REDROCK STRONGHOLD ANNIHILATED  /  SCORCHED EARTH'
            : 'STRONGHOLD GARRISON CLEARED  /  CONSEQUENCE: PROTOTYPE CORE DESTROYED'
      }
    }

    // 2. Mainframe Virus Upload / Secret Blueprint Download tether progression
    if ((this.uploadState === 'uploading' || this.uploadState === 'paused') && !this.blueprintDestroyed) {
      const mfPos = sector.terminals.find((t) => t.id === 'mainframe')?.pos
      const dist = mfPos ? Math.hypot(playerPos.x - mfPos.x, playerPos.z - mfPos.z) : Infinity
      const dy = mfPos ? Math.abs(playerPos.y - mfPos.y) : Infinity
      const inRange = dist <= UPLOAD_TETHER_RADIUS && dy < 3.2

      if (inRange) {
        if (this.uploadState === 'paused') {
          this.uploadState = 'uploading'
          res.banner = isBlueprint
            ? 'DOWNLOAD RESUMED  /  HOLD BLUEPRINT VAULT'
            : 'UPLINK RESUMED  /  HOLD CONTAINMENT LAB'
        }
        this.uploadProgress = Math.min(1, this.uploadProgress + realDt / UPLOAD_DURATION_SEC)
        this.tickCueAccum += realDt
        if (this.tickCueAccum >= 1.25) {
          this.tickCueAccum = 0
          res.uplinkTick = true
        }
        if (!this.qrfSpawned && this.uploadProgress >= 0.18) {
          this.qrfSpawned = true
          res.spawnQrf = true
        }
        if (this.uploadProgress >= 1) {
          this.uploadState = 'complete'
          if (isBlueprint) {
            this.blueprintStolen = true
            this.bonusEarned = true
          }
          res.uploadCompleted = true
          res.exfilUnlocked = this.checkExfilUnlock(sector)
          res.banner = res.exfilUnlocked
            ? isBlueprint
              ? 'BLUEPRINT SECURED (+BONUS)  /  PROCEED TO EXTRACTION PAD'
              : 'DATA WIPED  /  PROCEED TO EXTRACTION PAD'
            : this.vipPhase === 'breakout' || this.vipPhase === 'evac_hold'
              ? isBlueprint
                ? `BLUEPRINT STOLEN (+BONUS)  /  INTERCEPT ${hvtName}`
                : `VIRUS UPLOADED  /  INTERCEPT ${hvtName}`
              : isBlueprint
                ? `BLUEPRINT STOLEN (+BONUS)  /  ELIMINATE ${hvtName}`
                : `VIRUS UPLOADED  /  ELIMINATE ${hvtName}`
        }
        sector.setMainframeState?.(this.uploadState, this.uploadProgress)
      } else if (this.uploadState === 'uploading') {
        this.uploadState = 'paused'
        sector.setMainframeState?.('paused', this.uploadProgress)
        res.banner = isBlueprint
          ? 'DOWNLOAD PAUSED  /  RETURN TO BLUEPRINT VAULT'
          : 'UPLINK SIGNAL PAUSED  /  RETURN TO LAB'
      }
    }

    // 3. Guard Stealth Vision Cones (spots Player OR Friendly Aegis troopers!), Corpse Discovery & 1.6s Reflex Spot Window
    if (hostileEnabled && worldDt > 0) {
      let anySuspicious = false
      let anyAlert = false
      const visionRange = isStronghold ? 32.0 : VISION_RANGE

      for (let i = 0; i < bots.length; i++) {
        const b = bots[i]
        if (!b.alive || b.team !== 'enemy') continue
        if (b.ai.alertState === 'alert') {
          anyAlert = true
          continue
        }

        // Check player & friendly drop-pod soldiers inside guard vision cone (or immediate 3.2m bump awareness)
        const fwdX = Math.sin(b.aimYaw)
        const fwdZ = Math.cos(b.aimYaw)
        let seesInvader = false
        let spottedEye: Vec = playerEye
        let spottedDist = Infinity

        const checkSpot = (targetEye: Vec) => {
          this._toPlayer.copy(targetEye).sub(b.eye)
          const d = this._toPlayer.length()
          if (d >= visionRange || d <= 1e-4 || d >= spottedDist) return
          const horizLen = Math.hypot(this._toPlayer.x, this._toPlayer.z)
          const dot = horizLen > 1e-4 ? (this._toPlayer.x * fwdX + this._toPlayer.z * fwdZ) / horizLen : 1
          if (dot >= VISION_HALF_COS || d < 3.2) {
            if (hasLos(b.eye, targetEye)) {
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

        let becameAlert = false
        if (seesInvader) {
          const wasPatrol = b.ai.alertState === 'patrol'
          b.ai.alertState = 'suspicious'
          b.ai.lkp.copy(spottedEye)
          b.ai.lkp.y -= 0.2
          b.ai.lkpAge = 0
          anySuspicious = true
          if (wasPatrol) {
            res.spottedNew = true
          }
          // Reflex fill speed scales with range (slowed naturally by Bullet Time via worldDt!)
          const rangeSpeed = spottedDist < 7 ? 1.75 : spottedDist < 15 ? 1.15 : 0.82
          const detectMult = Math.max(0, qrfOpts?.stealthDetectMult ?? 1)
          b.ai.spotTimer += worldDt * rangeSpeed * detectMult
          if (b.ai.spotTimer >= REFLEX_SPOT_SEC) {
            const newlyAlarmed = this.triggerFullAlarm(spottedEye, bots, sector)
            if (newlyAlarmed) {
              res.alarmTriggered = true
              res.banner = isStronghold
                ? 'BASE UNDER ASSAULT  /  GARRISON MOBILIZING TO REPEL INVADERS'
                : 'COMPOUND ALARM  /  VIP LOCKDOWN ON COMMAND DECK'
            }
            anyAlert = true
            becameAlert = true
          }
        } else if (b.ai.alertState === 'suspicious') {
          b.ai.spotTimer = Math.max(0, b.ai.spotTimer - worldDt * 0.52)
          if (b.ai.spotTimer <= 0) {
            b.ai.alertState = 'patrol'
          } else {
            anySuspicious = true
          }
        }

        // Check dead comrade sighting
        if (!becameAlert) {
          for (let j = 0; j < bots.length; j++) {
            if (i === j || bots[j].alive || bots[j].team !== 'enemy') continue
            const cdx = bots[j].corpsePos.x - b.pos.x
            const cdz = bots[j].corpsePos.z - b.pos.z
            const cDist = Math.hypot(cdx, cdz)
            if (cDist > CORPSE_SPOT_RANGE || cDist < 0.2) continue
            const cDot = (cdx * fwdX + cdz * fwdZ) / cDist
            if (cDot > 0.25 && hasLos(b.eye, bots[j].corpsePos)) {
              b.ai.alertState = 'alert'
              b.ai.spotTimer = REFLEX_SPOT_SEC
              b.ai.lkp.copy(bots[j].corpsePos)
              b.ai.lkpAge = 0
              if (isStronghold) {
                const newlyAlarmed = this.mobilizeStrongholdGarrison(bots[j].corpsePos, bots, sector)
                if (newlyAlarmed) {
                  res.alarmTriggered = true
                  res.banner = 'BASE UNDER ASSAULT  /  GARRISON MOBILIZING TO REPEL INVADERS'
                }
              } else {
                this.spreadAlert(b.pos, bots[j].corpsePos, LOCAL_ALERT_RADIUS, bots)
                if (this.alertLevel !== 'alarm') {
                  this.detectedByPatrol = true
                  this.alertLevel = 'alarm'
                  this.enterVipBunker()
                  sector.setAlarmVisual?.(true)
                  res.alarmTriggered = true
                  res.banner = 'BODY DISCOVERED  /  VIP DETAIL ON HIGH ALERT'
                }
              }
              anyAlert = true
              break
            }
          }
        }
      }

      if (!anyAlert && !this.lockdownActive && this.alertLevel !== 'alarm') {
        this.alertLevel = anySuspicious ? 'suspicious' : 'stealth'
      }
    }

    // 4. Adaptive 2-Stage VIP Survival & Escorted Evacuation State Machine
    if (hostileEnabled && !this.hvtEliminated && !this.completed) {
      const hvt = bots.find((b) => b.alive && b.team === 'enemy' && b.ai.isHvt)
      const layout = sector.vipLayout
      if (hvt) {
        if (this.vipPhase === 'patrol' && (this.alertLevel === 'alarm' || hvt.ai.alertState === 'alert')) {
          if (this.enterVipBunker()) {
            res.vipBunkered = true
          }
        }

        // Check Stage 2 Proactive Breakout triggers:
        // suite glass shattered, stairwell/deck breached, mainframe compromise >=35%, heavy garrison casualties, or detail broken!
        if (this.vipPhase === 'bunker' || (this.vipPhase === 'patrol' && this.alertLevel === 'alarm')) {
          let breakoutReason: VipBreakoutReason = 'none'
          if (layout) {
            // A) Command Suite panoramic glass cracked or shattered!
            for (const pane of sector.destructibles.glassPanes) {
              if (
                pane.stage >= 1 &&
                pane.worldCenter.y >= layout.suiteGlassMinY &&
                pane.worldCenter.z <= layout.suiteGlassMaxZ
              ) {
                breakoutReason = 'glass'
                break
              }
            }
            // B) Player started ascending ANY stairwell or breached onto Command Deck / close to HVT!
            if (
              breakoutReason === 'none' &&
              ((playerPos.y >= layout.stairAlertMinY && playerPos.z <= layout.stairAlertMaxZ) ||
                (playerPos.y >= layout.deckMinY && playerPos.z <= layout.deckMaxZ) ||
                playerPos.distanceTo(hvt.pos) < 12.5)
            ) {
              breakoutReason = 'breach'
            }
          }
          // C) Mainframe upload breached deep into countdown -> extract Director before Bio-Lab falls!
          if (
            breakoutReason === 'none' &&
            (this.uploadState === 'uploading' || this.uploadState === 'complete') &&
            this.uploadProgress >= VIP_MAINFRAME_BREAKOUT_PROGRESS
          ) {
            breakoutReason = 'mainframe'
          }
          // D) Heavy garrison casualties under alarm -> perimeter collapsing, pull VIP out proactively!
          if (
            breakoutReason === 'none' &&
            this.alertLevel === 'alarm' &&
            this.guardsEliminated >= VIP_CASUALTY_BREAKOUT_THRESHOLD
          ) {
            breakoutReason = 'casualties'
          }
          // E) Command protection detail broken
          if (breakoutReason === 'none') {
            const cmdBodyguardsLeft = bots.filter(
              (b) =>
                b.alive &&
                b.team === 'enemy' &&
                !b.ai.isHvt &&
                b.ai.zone === 'command' &&
                b.role !== 'marksman',
            ).length
            if (cmdBodyguardsLeft <= 1) {
              breakoutReason = 'bodyguard'
            }
          }

          if (breakoutReason !== 'none' && this.triggerVipBreakout(breakoutReason, bots, sector, playerEye)) {
            res.vipBreakout = true
            res.banner =
              breakoutReason === 'glass'
                ? `SUITE COMPROMISED  /  ${hvtName} BREAKING FOR ${this.vipEvacLabel}`
                : breakoutReason === 'bodyguard'
                  ? `VIP DETAIL BROKEN  /  EXTRACTING TO ${this.vipEvacLabel}`
                  : breakoutReason === 'mainframe'
                    ? isBlueprint
                      ? `VAULT BREACHED  /  ${hvtName} BREAKING FOR ${this.vipEvacLabel}`
                      : `MAINFRAME BREACHED  /  ${hvtName} BREAKING FOR ${this.vipEvacLabel}`
                    : breakoutReason === 'casualties'
                      ? `PERIMETER COLLAPSING  /  ${hvtName} EVACUATING TO ${this.vipEvacLabel}`
                      : `STAIRWELL BREACHED  /  ${hvtName} BREAKING FOR ${this.vipEvacLabel}`
          }
        } else if (this.vipPhase === 'patrol' && layout) {
          // Even from stealth, shattering the Director's panoramic window immediately triggers alarm + breakout!
          const glassBroken = sector.destructibles.glassPanes.some(
            (pane) =>
              pane.stage >= 1 &&
              pane.worldCenter.y >= layout.suiteGlassMinY &&
              pane.worldCenter.z <= layout.suiteGlassMaxZ,
          )
          if (glassBroken && this.triggerVipBreakout('glass', bots, sector, playerEye)) {
            res.alarmTriggered = true
            res.vipBreakout = true
            res.banner = `SUITE GLASS SHATTERED  /  ${hvtName} BREAKING FOR ${this.vipEvacLabel}`
          }
        }

        // Check arrival at ANY Evacuation Pad -> Interruptible Evac Countdown!
        if (this.vipPhase === 'breakout') {
          const zones = layout?.evacZones
          let arrivedIdx = -1
          if (zones && zones.length > 0) {
            for (let z = 0; z < zones.length; z++) {
              const zp = zones[z].pos
              if (Math.hypot(hvt.pos.x - zp.x, hvt.pos.z - zp.z) <= VIP_EVAC_RADIUS && hvt.pos.y < 1.8) {
                arrivedIdx = z
                break
              }
            }
          } else if (
            sector.exfilPos &&
            Math.hypot(hvt.pos.x - sector.exfilPos.x, hvt.pos.z - sector.exfilPos.z) <= VIP_EVAC_RADIUS &&
            hvt.pos.y < 1.8
          ) {
            arrivedIdx = 0
          }
          if (arrivedIdx >= 0) {
            this.setVipEvacZone(arrivedIdx, sector)
            this.vipPhase = 'evac_hold'
            this.vipEvacProgress = 0
            this.evacCueAccum = 0
            res.vipEvacStarted = true
            res.banner = `HVT AT ${this.vipEvacLabel}  /  ${VIP_EVAC_DURATION_SEC}s TO LIFTOFF — INTERCEPT NOW`
          }
        } else if (this.vipPhase === 'evac_hold' && worldDt > 0) {
          const activePad = this.getActiveVipEvacPos(sector)
          if (activePad) {
            const hvtPadDist = Math.hypot(hvt.pos.x - activePad.x, hvt.pos.z - activePad.z)
            if (hvtPadDist <= VIP_EVAC_RADIUS + 2.2 && hvt.pos.y < 1.8) {
              this.vipEvacProgress = Math.min(1, this.vipEvacProgress + worldDt / VIP_EVAC_DURATION_SEC)
              const cueInterval = this.vipEvacTimeRemaining <= 5 ? 0.75 : 1.5
              this.evacCueAccum += worldDt
              if (this.evacCueAccum >= cueInterval) {
                this.evacCueAccum = 0
                res.vipEvacTick = true
              }
              if (this.vipEvacProgress >= 1) {
                this.vipPhase = 'escaped'
                this.failed = true
                this.failReason = 'hvt_escaped'
                if (this.clearActiveQrfCaller(bots)) res.qrfCallAborted = true
                sector.setVipEvacVisual?.(false)
                res.vipEscaped = true
                res.banner = `CONTRACT FAILED  /  ${hvtName} ESCAPED VIA ${this.vipEvacLabel}`
              }
            }
          }
        }
      }
    }

    // 4b. Dynamic Base-Defense Enemy QRF Waves (alarm-gated, with 3.2s interceptable signal-flare telegraph!)
    // In Stronghold Base Assault, Syndicate Command continuously reinforces the threatened base — scaling to
    // match incoming Aegis squads — until Comms are destroyed OR Command decides the base is lost!
    if (!hostileEnabled || this.completed || this.failed) {
      if (this.clearActiveQrfCaller(bots)) res.qrfCallAborted = true
    } else if (worldDt > 0) {
      const tier = qrfOpts?.threatTier ?? 'supersoldier'
      const activeGunships = qrfOpts?.activeGunshipCount ?? (qrfOpts?.gunshipActive ? 1 : 0)
      const inboundGunships = qrfOpts?.inboundGunshipCount ?? activeGunships

      if (isStronghold) {
        const aliveEnemies = bots.filter((b) => b.alive && b.team === 'enemy')
        const aliveFriendlies = bots.filter((b) => b.alive && b.team === 'friendly').length
        const maxStrongholdWaves =
          tier === 'citadel' ? 12 : tier === 'supersoldier' ? 10 : tier === 'hardened' ? 8 : 6

        // Evaluate whether Syndicate Command declares Redrock Stronghold LOST and aborts all further QRF
        if (
          !this.baseLost &&
          this.alertLevel === 'alarm' &&
          (this.reservesActivated || this.guardsEliminated >= 6 || this.dynamicQrfWavesSent >= 1)
        ) {
          const lossScore =
            (this.subsystemsDestroyed.aa ? 1 : 0) +
            (this.subsystemsDestroyed.power ? 1 : 0) +
            (this.turretsDestroyed >= 3 ? 1 : 0) +
            (this.coreDestroyed ? 2 : 0) +
            (this.infiltrated ? 1 : 0) +
            (this.dynamicQrfWavesSent >= 4 ? 1 : 0) +
            (this.dynamicQrfWavesSent >= 7 ? 1 : 0) +
            (this.guardsEliminated >= 24 ? 1 : 0) +
            (this.guardsEliminated >= 36 ? 1 : 0)

          let lostReason: BaseLostReason = 'none'
          if (this.reservesActivated && aliveEnemies.length === 0 && inboundGunships === 0) {
            lostReason = 'garrison_wiped'
          } else if (
            this.coreDestroyed &&
            this.reservesActivated &&
            aliveEnemies.length <= 3 &&
            inboundGunships === 0
          ) {
            lostReason = 'core_collapse'
          } else if (
            this.captureState === 'capturing' &&
            this.captureProgress >= 0.72 &&
            aliveEnemies.length <= 3
          ) {
            lostReason = 'capture_overrun'
          } else if (lossScore >= 5 && aliveEnemies.length <= 4 && inboundGunships === 0) {
            lostReason = 'attrition_collapse'
          } else if (
            this.dynamicQrfWavesSent >= maxStrongholdWaves &&
            aliveEnemies.length <= 4 &&
            inboundGunships === 0
          ) {
            lostReason = 'reserves_exhausted'
          }

          if (lostReason !== 'none') {
            this.baseLost = true
            this.baseLostReason = lostReason
            if (this.clearActiveQrfCaller(bots)) res.qrfCallAborted = true
            res.baseLostNow = true
            res.banner = 'SYNDICATE COMMAND DECLARES BASE LOST  /  ENEMY QRF ABORTED — MOP UP SURVIVORS'
          }
        }

        // Relentless Stronghold QRF until base is declared lost OR Comms Tower is destroyed
        if (this.baseLost || qrfOpts?.enabled === false || qrfOpts?.qrfBlocked) {
          if (this.clearActiveQrfCaller(bots)) res.qrfCallAborted = true
        } else {
          if (this.dynamicQrfCooldown > 0) {
            this.dynamicQrfCooldown = Math.max(0, this.dynamicQrfCooldown - worldDt)
          }
          const baseTarget =
            tier === 'citadel' ? 16 : tier === 'supersoldier' ? 14 : tier === 'hardened' ? 12 : 10
          const desiredDefenders = Math.min(
            24,
            baseTarget + Math.floor(aliveFriendlies * 0.65) + (this.captureState === 'capturing' ? 2 : 0),
          )
          const maxConcurrentGunships =
            this.captureState === 'capturing' ||
            aliveFriendlies >= aliveEnemies.length + 3 ||
            aliveEnemies.length <= 6
              ? 2
              : 1
          const assaultUrgent =
            this.infiltrated ||
            this.guardsEliminated >= 2 ||
            aliveFriendlies >= 2 ||
            this.captureState === 'capturing' ||
            this.subsystemsDestroyed.aa ||
            this.subsystemsDestroyed.power ||
            this.coreDestroyed ||
            this.strongholdAlarmTime >= 4.0

          if (this.qrfCallerBotIdx >= 0) {
            const caller = bots.find((b) => b.index === this.qrfCallerBotIdx)
            if (!caller || !caller.alive || caller.team !== 'enemy') {
              this.qrfCallerBotIdx = -1
              this.qrfCallRemaining = 0
              this.qrfIntercepts++
              this.dynamicQrfCooldown = 9.0
              res.qrfCallIntercepted = true
              res.banner = 'QRF CALL INTERCEPTED  /  HOSTILE GUNSHIP ABORTED'
            } else {
              this.qrfCallRemaining = Math.max(0, this.qrfCallRemaining - worldDt)
              caller.ai.qrfCallTimer = this.qrfCallRemaining
              if (this.qrfCallRemaining <= 0) {
                const flareOrigin = caller.pos.clone()
                this.clearActiveQrfCaller(bots)
                const inboundProjected = inboundGunships + (res.spawnCounterAttackQrf ? 1 : 0)
                if (inboundProjected >= 2) {
                  this.dynamicQrfCooldown = 4.0
                  res.qrfCallAborted = true
                } else {
                  const dualWave =
                    activeGunships === 0 &&
                    inboundProjected === 0 &&
                    (aliveFriendlies >= aliveEnemies.length + 5 ||
                      (this.captureState === 'capturing' && aliveEnemies.length <= 6)) &&
                    this.dynamicQrfWavesSent + 2 <= maxStrongholdWaves
                  const baseWaveSize = tier === 'citadel' ? 6 : tier === 'supersoldier' ? 5 : 4
                  const qrfCount = dualWave
                    ? 4
                    : Math.min(6, baseWaveSize + (aliveFriendlies >= aliveEnemies.length + 4 ? 1 : 0))
                  this.dynamicQrfWavesSent += dualWave ? 2 : 1
                  this.dynamicQrfCooldown =
                    this.captureState === 'capturing' || aliveFriendlies >= aliveEnemies.length + 4
                      ? 8.5
                      : tier === 'citadel'
                        ? 10.5
                        : tier === 'supersoldier'
                          ? 12.0
                          : 14.0
                  res.spawnDynamicQrf = true
                  res.qrfFlareOrigin = flareOrigin
                  res.qrfCount = qrfCount
                  res.qrfDualWave = dualWave
                  res.banner = dualWave
                    ? 'QRF FLARE UP  /  TWIN GUNSHIPS INBOUND TO REPEL ASSAULT'
                    : 'QRF FLARE UP  /  HOSTILE GUNSHIP INBOUND TO STRONGHOLD'
                }
              }
            }
          } else if (
            this.alertLevel === 'alarm' &&
            activeGunships < maxConcurrentGunships &&
            this.dynamicQrfCooldown <= 0 &&
            this.dynamicQrfWavesSent < maxStrongholdWaves &&
            assaultUrgent &&
            aliveEnemies.length > 0 &&
            aliveEnemies.length < desiredDefenders
          ) {
            let bestCaller = aliveEnemies[0]
            let bestScore = -Infinity
            for (const cand of aliveEnemies) {
              let s = 0
              if (cand.role === 'rifleman' || cand.role === 'recon' || cand.role === 'medic') s += 3.0
              else s += 0.8
              if (cand.ai.zone === 'courtyard') s += 2.8
              else if (cand.ai.zone === 'citadel') s += 2.2
              else if (cand.ai.zone === 'west_ridge' || cand.ai.zone === 'east_depot') s += 1.2
              else if (cand.ai.zone === 'checkpoint') s += 0.4

              let nearestThreat = cand.pos.distanceTo(playerPos)
              for (let f = 0; f < bots.length; f++) {
                const fb = bots[f]
                if (!fb.alive || fb.team !== 'friendly') continue
                const df = cand.pos.distanceTo(fb.pos)
                if (df < nearestThreat) nearestThreat = df
              }
              if (nearestThreat < 14) s -= 6.0
              else if (nearestThreat < 22) s -= 2.5
              else if (nearestThreat <= 85) s += 3.0 - Math.abs(nearestThreat - 48) * 0.03
              else s += 1.0

              if (cand.ai.suppression < 0.35) s += 1.2
              if (cand.ai.state === 'inCover') s += 0.8

              if (s > bestScore) {
                bestScore = s
                bestCaller = cand
              }
            }
            this.qrfCallerBotIdx = bestCaller.index
            this.qrfCallRemaining = QRF_CALL_DURATION_SEC
            bestCaller.ai.qrfCallTimer = QRF_CALL_DURATION_SEC
            bestCaller.ai.qrfCallDuration = QRF_CALL_DURATION_SEC
            res.qrfCallStartedBotIdx = bestCaller.index
            res.banner = 'STRONGHOLD CALLING QRF  /  ELIMINATE CALLER BEFORE FLARE LAUNCH'
          }
        }
      } else if (qrfOpts?.enabled === false || qrfOpts?.qrfBlocked) {
        if (this.clearActiveQrfCaller(bots)) res.qrfCallAborted = true
      } else {
        if (this.dynamicQrfCooldown > 0) {
          this.dynamicQrfCooldown = Math.max(0, this.dynamicQrfCooldown - worldDt)
        }
        const maxWaves = tier === 'citadel' ? 3 : tier === 'supersoldier' ? 2 : 1
        if (this.qrfCallerBotIdx >= 0) {
          const caller = bots.find((b) => b.index === this.qrfCallerBotIdx)
          if (!caller || !caller.alive || caller.team !== 'enemy') {
            // Operator killed the radio caller during the flare window -> QRF intercepted!
            this.qrfCallerBotIdx = -1
            this.qrfCallRemaining = 0
            this.qrfIntercepts++
            this.dynamicQrfCooldown = 18.0
            res.qrfCallIntercepted = true
            res.banner = 'QRF CALL INTERCEPTED  /  HOSTILE GUNSHIP ABORTED'
          } else {
            this.qrfCallRemaining = Math.max(0, this.qrfCallRemaining - worldDt)
            caller.ai.qrfCallTimer = this.qrfCallRemaining
            if (this.qrfCallRemaining <= 0) {
              const flareOrigin = caller.pos.clone()
              this.clearActiveQrfCaller(bots)
              if (inboundGunships >= 2) {
                this.dynamicQrfCooldown = 4.0
                res.qrfCallAborted = true
              } else {
                this.dynamicQrfWavesSent++
                this.dynamicQrfCooldown = 28.0
                res.spawnDynamicQrf = true
                res.qrfFlareOrigin = flareOrigin
                res.banner = 'QRF FLARE UP  /  HOSTILE GUNSHIP INBOUND'
              }
            }
          }
        } else if (
          this.alertLevel === 'alarm' &&
          !qrfOpts?.gunshipActive &&
          this.dynamicQrfCooldown <= 0 &&
          this.dynamicQrfWavesSent < maxWaves &&
          this.guardsEliminated >= 4
        ) {
          const aliveEnemies = bots.filter((b) => b.alive && b.team === 'enemy')
          const aliveNonHvt = aliveEnemies.filter((b) => !b.ai.isHvt)
          const baseGarrison = sector.botSpawns?.length ?? 12
          const threshold = Math.max(2, Math.ceil(baseGarrison * 0.55))
          if (aliveNonHvt.length > 0 && aliveEnemies.length <= threshold) {
            // Pick best surviving non-HVT defender (prefer rifleman/recon/medic in exterior or courtyard)
            let bestCaller = aliveNonHvt[0]
            let bestScore = -Infinity
            for (const cand of aliveNonHvt) {
              let s = 0
              if (cand.role === 'rifleman' || cand.role === 'recon' || cand.role === 'medic') s += 3
              if (cand.ai.zone === 'exterior' || cand.ai.zone === 'courtyard') s += 2.5
              const dP = cand.pos.distanceTo(playerPos)
              if (dP >= 8 && dP <= 38) s += 2
              if (s > bestScore) {
                bestScore = s
                bestCaller = cand
              }
            }
            this.qrfCallerBotIdx = bestCaller.index
            this.qrfCallRemaining = QRF_CALL_DURATION_SEC
            bestCaller.ai.qrfCallTimer = QRF_CALL_DURATION_SEC
            bestCaller.ai.qrfCallDuration = QRF_CALL_DURATION_SEC
            res.qrfCallStartedBotIdx = bestCaller.index
            res.banner = 'ENEMY CALLING QRF  /  ELIMINATE CALLER BEFORE FLARE LAUNCH'
          }
        }
      }
    }

    // 5. Exfil extraction check once both primary objectives are complete
    if (this.exfilUnlocked && !this.completed && !this.failed && sector.exfilPos) {
      const exDist = Math.hypot(playerPos.x - sector.exfilPos.x, playerPos.z - sector.exfilPos.z)
      if (exDist <= EXFIL_RADIUS) {
        this.completed = true
        this.rating = this.computeRating()
        if (this.clearActiveQrfCaller(bots)) res.qrfCallAborted = true
        res.missionCompleted = true
        res.banner = `CONTRACT COMPLETE  /  RATING: ${this.rating}`
      }
    }

    return res
  }
}
