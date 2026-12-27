import { V, type Vec } from './art'
import type { MainframeVisualState, SectorInstance } from './sector'
import type { BotAI } from './ai'

export type MissionAlertLevel = 'stealth' | 'suspicious' | 'alarm'
export type MissionRating = 'GHOST' | 'SURGICAL' | 'ASSAULT'

export const UPLOAD_DURATION_SEC = 12.0
export const UPLOAD_TETHER_RADIUS = 10.5
export const REFLEX_SPOT_SEC = 1.6
export const EXFIL_RADIUS = 3.8
export const VISION_RANGE = 21.0
export const VISION_HALF_COS = Math.cos((54 * Math.PI) / 180)
export const CORPSE_SPOT_RANGE = 12.0
export const LOCAL_ALERT_RADIUS = 16.5

export type MissionBotView = {
  pos: Vec
  eye: Vec
  aimYaw: number
  alive: boolean
  ai: BotAI
  corpsePos: Vec
}

export type MissionTickResult = {
  spottedNew: boolean
  alarmTriggered: boolean
  uplinkTick: boolean
  uploadCompleted: boolean
  spawnQrf: boolean
  exfilUnlocked: boolean
  missionCompleted: boolean
  banner?: string
}

export class MissionController {
  active = false
  infiltrated = false
  uploadState: MainframeVisualState = 'idle'
  uploadProgress = 0
  hvtEliminated = false
  exfilUnlocked = false
  completed = false
  dismissedDebrief = false
  alertLevel: MissionAlertLevel = 'stealth'
  detectedByPatrol = false
  lockdownActive = false
  qrfSpawned = false
  elapsedSec = 0
  guardsEliminated = 0
  vitalKills = 0
  rating: MissionRating = 'GHOST'
  private tickCueAccum = 0
  private _toPlayer = new V()

  reset(active: boolean) {
    this.active = active
    this.infiltrated = false
    this.uploadState = 'idle'
    this.uploadProgress = 0
    this.hvtEliminated = false
    this.exfilUnlocked = false
    this.completed = false
    this.dismissedDebrief = false
    this.alertLevel = 'stealth'
    this.detectedByPatrol = false
    this.lockdownActive = false
    this.qrfSpawned = false
    this.elapsedSec = 0
    this.guardsEliminated = 0
    this.vitalKills = 0
    this.rating = 'GHOST'
    this.tickCueAccum = 0
  }

  get uploadTimeRemaining(): number {
    return Math.max(0, (1 - this.uploadProgress) * UPLOAD_DURATION_SEC)
  }

  startUpload(
    bots: readonly MissionBotView[],
    sector: SectorInstance,
  ): { started: boolean; alreadyDone: boolean } {
    if (!this.active) return { started: false, alreadyDone: false }
    if (this.uploadState === 'complete') return { started: false, alreadyDone: true }
    if (this.uploadState === 'uploading') return { started: false, alreadyDone: false }
    this.infiltrated = true
    this.uploadState = 'uploading'
    this.lockdownActive = true
    this.alertLevel = 'alarm'
    this.tickCueAccum = 0
    // Lab lockdown immediately puts nearby lab/courtyard guards on combat alert
    const mf = sector.terminals.find((t) => t.id === 'mainframe')?.pos
    for (const b of bots) {
      if (!b.alive) continue
      if (b.ai.zone === 'lab' || b.ai.zone === 'command' || (mf && b.pos.distanceTo(mf) < 22)) {
        b.ai.alertState = 'alert'
        b.ai.spotTimer = REFLEX_SPOT_SEC
        if (mf) {
          b.ai.lkp.set(mf.x, 1.4, mf.z)
          b.ai.lkpAge = 0
        }
      }
    }
    sector.setAlarmVisual?.(true)
    sector.setMainframeState?.('uploading', this.uploadProgress)
    return { started: true, alreadyDone: false }
  }

  onBotDamaged(
    target: MissionBotView,
    sourcePos: Vec,
    allBots: readonly MissionBotView[],
    sector: SectorInstance,
  ): boolean {
    if (!this.active || !target.alive) return false
    const wasAlarm = this.alertLevel === 'alarm'
    target.ai.alertState = 'alert'
    target.ai.spotTimer = REFLEX_SPOT_SEC
    target.ai.lkp.copy(sourcePos)
    target.ai.lkpAge = 0
    this.spreadAlert(target.pos, sourcePos, LOCAL_ALERT_RADIUS, allBots)
    if (!wasAlarm) {
      this.detectedByPatrol = true
      this.alertLevel = 'alarm'
      sector.setAlarmVisual?.(true)
      return true
    }
    return false
  }

  onBotKilled(
    isHvt: boolean,
    isVital: boolean,
    sector: SectorInstance,
  ): { hvtDone: boolean; exfilUnlocked: boolean } {
    if (!this.active) return { hvtDone: false, exfilUnlocked: false }
    this.guardsEliminated++
    if (isVital) this.vitalKills++
    let hvtDone = false
    if (isHvt && !this.hvtEliminated) {
      this.hvtEliminated = true
      hvtDone = true
    }
    const exfilNow = this.checkExfilUnlock(sector)
    return { hvtDone, exfilUnlocked: exfilNow }
  }

  emitNoise(
    origin: Vec,
    radius: number,
    allBots: readonly MissionBotView[],
    sector: SectorInstance,
    escalateAlarm = true,
  ): boolean {
    if (!this.active || radius <= 0) return false
    let anyAlerted = false
    for (const b of allBots) {
      if (!b.alive) continue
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
      this.detectedByPatrol = true
      this.alertLevel = 'alarm'
      sector.setAlarmVisual?.(true)
      return true
    }
    if (anyAlerted && this.alertLevel === 'stealth') {
      this.alertLevel = 'suspicious'
    }
    return false
  }

  triggerFullAlarm(sourcePos: Vec, allBots: readonly MissionBotView[], sector: SectorInstance): boolean {
    const newlyAlarmed = this.alertLevel !== 'alarm'
    this.alertLevel = 'alarm'
    this.detectedByPatrol = true
    sector.setAlarmVisual?.(true)
    for (const b of allBots) {
      if (!b.alive) continue
      b.ai.alertState = 'alert'
      b.ai.spotTimer = REFLEX_SPOT_SEC
      b.ai.lkp.copy(sourcePos)
      b.ai.lkpAge = 0
    }
    return newlyAlarmed
  }

  private spreadAlert(origin: Vec, threatPos: Vec, radius: number, allBots: readonly MissionBotView[]) {
    for (const b of allBots) {
      if (!b.alive || b.ai.alertState === 'alert') continue
      if (b.pos.distanceTo(origin) <= radius) {
        b.ai.alertState = 'alert'
        b.ai.spotTimer = REFLEX_SPOT_SEC
        b.ai.lkp.copy(threatPos)
        b.ai.lkpAge = 0
      }
    }
  }

  private checkExfilUnlock(sector: SectorInstance): boolean {
    if (!this.exfilUnlocked && this.uploadState === 'complete' && this.hvtEliminated) {
      this.exfilUnlocked = true
      sector.setExfilActive?.(true)
      return true
    }
    return false
  }

  private computeRating(): MissionRating {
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
  ): MissionTickResult {
    const res: MissionTickResult = {
      spottedNew: false,
      alarmTriggered: false,
      uplinkTick: false,
      uploadCompleted: false,
      spawnQrf: false,
      exfilUnlocked: false,
      missionCompleted: false,
    }
    if (!this.active) return res

    if (!this.completed) {
      this.elapsedSec += realDt
    }

    // 1. Check compound perimeter infiltration
    if (!this.infiltrated && sector.infiltrateBounds) {
      const b = sector.infiltrateBounds
      if (playerPos.x >= b.minX && playerPos.x <= b.maxX && playerPos.z >= b.minZ && playerPos.z <= b.maxZ) {
        this.infiltrated = true
        res.banner = 'PERIMETER BREACHED  /  LOCATE MAINFRAME & DIRECTOR'
      }
    }

    // 2. Mainframe Virus Upload tether progression
    if (this.uploadState === 'uploading' || this.uploadState === 'paused') {
      const mfPos = sector.terminals.find((t) => t.id === 'mainframe')?.pos
      const dist = mfPos ? Math.hypot(playerPos.x - mfPos.x, playerPos.z - mfPos.z) : Infinity
      const dy = mfPos ? Math.abs(playerPos.y - mfPos.y) : Infinity
      const inRange = dist <= UPLOAD_TETHER_RADIUS && dy < 3.2

      if (inRange) {
        if (this.uploadState === 'paused') {
          this.uploadState = 'uploading'
          res.banner = 'UPLINK RESUMED  /  HOLD CONTAINMENT LAB'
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
          res.uploadCompleted = true
          res.exfilUnlocked = this.checkExfilUnlock(sector)
          res.banner = res.exfilUnlocked
            ? 'DATA WIPED  /  PROCEED TO EXTRACTION PAD'
            : 'VIRUS UPLOADED  /  ELIMINATE DR. KESTREL'
        }
        sector.setMainframeState?.(this.uploadState, this.uploadProgress)
      } else if (this.uploadState === 'uploading') {
        this.uploadState = 'paused'
        sector.setMainframeState?.('paused', this.uploadProgress)
        res.banner = 'UPLINK SIGNAL PAUSED  /  RETURN TO LAB'
      }
    }

    // 3. Guard Stealth Vision Cones, Corpse Discovery & 1.6s Reflex Spot Window
    if (hostileEnabled && worldDt > 0) {
      let anySuspicious = false
      let anyAlert = false

      for (let i = 0; i < bots.length; i++) {
        const b = bots[i]
        if (!b.alive) continue
        if (b.ai.alertState === 'alert') {
          anyAlert = true
          continue
        }

        // Check player visibility inside guard vision cone (or immediate 3.2m bump awareness)
        this._toPlayer.copy(playerEye).sub(b.eye)
        const dist = this._toPlayer.length()
        let seesPlayer = false
        if (dist < VISION_RANGE && dist > 1e-4) {
          const horizLen = Math.hypot(this._toPlayer.x, this._toPlayer.z)
          const fwdX = Math.sin(b.aimYaw)
          const fwdZ = Math.cos(b.aimYaw)
          const dot = horizLen > 1e-4 ? (this._toPlayer.x * fwdX + this._toPlayer.z * fwdZ) / horizLen : 1
          if (dot >= VISION_HALF_COS || dist < 3.2) {
            seesPlayer = hasLos(b.eye, playerEye)
          }
        }

        let becameAlert = false
        if (seesPlayer) {
          const wasPatrol = b.ai.alertState === 'patrol'
          b.ai.alertState = 'suspicious'
          b.ai.lkp.copy(playerEye)
          b.ai.lkp.y -= 0.2
          b.ai.lkpAge = 0
          anySuspicious = true
          if (wasPatrol) {
            res.spottedNew = true
          }
          // Reflex fill speed scales with range (slowed naturally by Bullet Time via worldDt!)
          const rangeSpeed = dist < 7 ? 1.75 : dist < 15 ? 1.15 : 0.78
          b.ai.spotTimer += worldDt * rangeSpeed
          if (b.ai.spotTimer >= REFLEX_SPOT_SEC) {
            const newlyAlarmed = this.triggerFullAlarm(playerEye, bots, sector)
            if (newlyAlarmed) {
              res.alarmTriggered = true
              res.banner = 'COMPOUND ALARM TRIGGERED  /  GUARDS ENGAGING'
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
          const fwdX = Math.sin(b.aimYaw)
          const fwdZ = Math.cos(b.aimYaw)
          for (let j = 0; j < bots.length; j++) {
            if (i === j || bots[j].alive) continue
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
              this.spreadAlert(b.pos, bots[j].corpsePos, LOCAL_ALERT_RADIUS, bots)
              if (this.alertLevel !== 'alarm') {
                this.detectedByPatrol = true
                this.alertLevel = 'alarm'
                sector.setAlarmVisual?.(true)
                res.alarmTriggered = true
                res.banner = 'BODY DISCOVERED  /  SECURITY ON HIGH ALERT'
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

    // 4. Exfil extraction check once both primary objectives are complete
    if (this.exfilUnlocked && !this.completed && sector.exfilPos) {
      const exDist = Math.hypot(playerPos.x - sector.exfilPos.x, playerPos.z - sector.exfilPos.z)
      if (exDist <= EXFIL_RADIUS) {
        this.completed = true
        this.rating = this.computeRating()
        res.missionCompleted = true
        res.banner = `CONTRACT COMPLETE  /  RATING: ${this.rating}`
      }
    }

    return res
  }
}
