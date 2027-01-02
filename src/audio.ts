import type { Vec } from './art'
import type { ArchetypeId } from './archetypes'
import type { RadioEvent } from './ai'
import type { AmmoModeId, FirearmId, WeaponId } from './weapons'
import type { GrenadeKind } from './grenades'
import { isSoftwareRenderMode } from './shaders'
import {
  type AudioSampleData,
  buildDesertAmbienceBuffer,
  buildDesertRangeIR,
  buildSaberHumBuffers,
  buildSaberHumLayer,
  type SaberCleaveKind,
  type SaberHumBank,
  type SaberHumLayer,
  type SaberSwingKind,
  synthAdsRustle,
  synthAirstrikeBlast,
  synthAirstrikeRadio,
  synthAmmoSwitch,
  synthArc,
  synthBladeDeflect,
  synthBladeSlash,
  synthBodyImpact,
  synthBodyThud,
  synthBolterExplode,
  synthBolterShot,
  synthBombWhistle,
  synthBreacher,
  synthBreacherSlug,
  synthBulletTimeShift,
  synthBulletWhiz,
  synthCasing,
  synthCryoFreeze,
  synthCryoShatter,
  synthCryoShot,
  synthDash,
  synthDesignatorLock,
  synthDisintegrateDissolve,
  synthDisintegrator,
  synthDragonsBreath,
  synthDryFire,
  synthEnemyShot,
  synthEquipmentDrop,
  synthExplosion,
  synthFootstep,
  synthFuelHiss,
  synthGlassBreak,
  synthGrenadeBounce,
  synthGrenadePin,
  synthHeGrenadeBlast,
  synthImpactArmor,
  synthImpactConcrete,
  synthImpactFlesh,
  synthImpactGlass,
  synthImpactMetal,
  synthImpactRicochet,
  synthImpactSand,
  synthImpactThermal,
  synthJetFlyover,
  synthK50,
  synthLampPop,
  synthM77Sawblade,
  synthM90,
  synthMetalTear,
  synthNovaDetonation,
  synthNovaDroneLaunch,
  synthConcreteCrumble,
  synthDropPodBoostBack,
  synthDropPodEntry,
  synthDropPodHatch,
  synthDropPodReclaim,
  synthDropPodShieldDeploy,
  synthDropPodShieldHit,
  synthDropPodSlam,
  synthFabComplete,
  synthFabSpireDeploy,
  synthNaniteWeavePulse,
  synthP42,
  synthPlayerHurt,
  synthPropFoley,
  synthQrfFlare,
  synthQrfGunshipPass,
  synthRadioChirp,
  synthReloadFoley,
  synthSaberClash,
  synthSaberCleave,
  synthSaberDeflect,
  synthSaberEnvBurn,
  synthSaberGuard,
  synthSaberIgnite,
  synthSaberRetract,
  synthSaberSwing,
  synthSawBisect,
  synthSawRicochet,
  synthSG12Pump,
  synthSG12Shot,
  synthSmartKill,
  synthSR01,
  synthSingularityCollapse,
  synthSingularityPulse,
  synthSingularityShot,
  synthVX07,
  synthVX07AP,
  synthWeaponDraw,
  synthX4,
  toAudioBuffer,
} from './audioDsp'

export type { SaberCleaveKind, SaberSwingKind } from './audioDsp'

export type SurfaceType = 'concrete' | 'sand' | 'metal'
export type ImpactSoundKind = SurfaceType | 'glass' | 'flesh' | 'armor' | 'armorBreak' | 'thermal'
export type ReloadStage = 'magOut' | 'magIn' | 'boltRack'
export type EnemyRoleAudio = 'rifleman' | 'recon' | 'heavy' | 'medic' | 'marksman' | 'grenadier'

const MAX_UI_VOICES = 60
const MAX_WEAPON_VOICES = 52
const MAX_WORLD_VOICES = 40
const SABER_HUM_LAYERS: readonly SaberHumLayer[] = ['idle', 'swingLow', 'swingHigh', 'sizzle']
const maxHz = (c: BaseAudioContext) => Math.max(1000, c.sampleRate * 0.45)
const synthSr = (c: BaseAudioContext) => Math.min(c.sampleRate, 48000)

function disconnectNodes(nodes: readonly (AudioNode | undefined)[]) {
  for (const n of nodes) {
    if (!n) continue
    try {
      n.disconnect()
    } catch {}
  }
}

function makeSoftClipCurve(drive: number, ceiling = 0.985): Float32Array<ArrayBuffer> {
  const n = 1024
  const curve = new Float32Array(new ArrayBuffer(n * 4))
  const norm = Math.tanh(drive)
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1
    curve[i] = (Math.tanh(x * drive) / norm) * ceiling
  }
  return curve
}

function makeTransparentLimiterCurve(knee = 0.78, ceiling = 0.985): Float32Array<ArrayBuffer> {
  const n = 2048
  const curve = new Float32Array(new ArrayBuffer(n * 4))
  const headroom = Math.max(0.02, ceiling - knee)
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1
    const ax = Math.abs(x)
    // 100% transparent linear pass-through below knee; smooth C1 soft-knee brickwall limiter above knee!
    curve[i] = ax <= knee ? x : Math.sign(x) * (knee + headroom * Math.tanh((ax - knee) / headroom))
  }
  return curve
}

function makeWarmCurve(): Float32Array<ArrayBuffer> {
  const n = 1024
  const curve = new Float32Array(new ArrayBuffer(n * 4))
  const knee = 0.42
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1
    const ax = Math.abs(x)
    // Transparent below 0.42 so clean foley/cracks never fuzz; subtle asymmetric analog punch on hot transients!
    if (ax <= knee) {
      curve[i] = x
    } else {
      const over = ax - knee
      const shaped = knee + (1 - knee) * Math.tanh((over * 1.48) / (1 - knee))
      curve[i] = Math.sign(x) * shaped + 0.022 * over * over
    }
  }
  return curve
}

type SoundBank = {
  get: (key: string, synth: () => AudioSampleData) => AudioBuffer
  getSlot: (key: string, count: number, index: number, synth: (v: number) => AudioSampleData) => AudioBuffer
  getVars: (key: string, count: number, synth: (v: number) => AudioSampleData) => AudioBuffer[]
  has: (key: string) => boolean
  hasSlot: (key: string, index: number) => boolean
}

function buildBank(ctx: BaseAudioContext, sampleRate = ctx.sampleRate): SoundBank {
  const single = new Map<string, AudioBuffer>()
  const multi = new Map<string, (AudioBuffer | undefined)[]>()
  return {
    get(key, synth) {
      let buf = single.get(key)
      if (!buf) {
        buf = toAudioBuffer(ctx, synth(), sampleRate)
        single.set(key, buf)
      }
      return buf
    },
    getSlot(key, count, index, synth) {
      let list = multi.get(key)
      if (!list) {
        list = new Array<AudioBuffer | undefined>(count)
        multi.set(key, list)
      } else if (list.length < count) {
        list.length = count
      }
      let buf = list[index]
      if (!buf) {
        buf = toAudioBuffer(ctx, synth(index), sampleRate)
        list[index] = buf
      }
      return buf
    },
    getVars(key, count, synth) {
      let list = multi.get(key)
      if (!list) {
        list = new Array<AudioBuffer | undefined>(count)
        multi.set(key, list)
      } else if (list.length < count) {
        list.length = count
      }
      const out = new Array<AudioBuffer>(count)
      for (let i = 0; i < count; i++) {
        let buf = list[i]
        if (!buf) {
          buf = toAudioBuffer(ctx, synth(i), sampleRate)
          list[i] = buf
        }
        out[i] = buf
      }
      return out
    },
    has(key) {
      return single.has(key)
    },
    hasSlot(key, index) {
      return multi.get(key)?.[index] !== undefined || (index === 0 && single.has(key))
    },
  }
}

export class AudioFX {
  volume = 0.65
  // Scales pitch and tail length during Bullet Time for deep cinematic gunshots & impacts.
  pitchScale = 1
  // Optional schedule offset used when rendering audition sequences via OfflineAudioContext.
  timeOffset = 0

  private ctx?: BaseAudioContext
  private offline = false
  private bank?: SoundBank
  private noise?: AudioBuffer
  private pinkNoise?: AudioBuffer
  private unavailable = false

  // Multi-bus AAA mixing topology
  private master?: GainNode
  private earDuck?: GainNode
  private btFilter?: BiquadFilterNode
  private weaponBus?: GainNode
  private worldBus?: GainNode
  private uiBus?: GainNode
  private reverbSend?: GainNode
  private ambientDuck?: GainNode
  private satCurve?: Float32Array<ArrayBuffer>

  // Continuous ambient desert breeze & SmoothSwing Solaris plasma lightsaber hum nodes
  private windInitTimer = 0
  private windBuffer?: AudioBuffer
  private windSrc?: AudioBufferSourceNode
  private windGain?: GainNode
  private windFilter?: BiquadFilterNode
  private suspendTimer = 0
  private wantSuspended = false
  private suspendInFlight = false
  private resumeToken = 0
  private activeResumeToken = 0
  private ctxHasRun = false
  private autoResumeAttempts = 0
  private lastResumeAttemptMs = -Infinity
  private stateChangeCleanup?: () => void
  private saberHumBank: Partial<SaberHumBank> = {}
  private saberReady = false
  private saberOffElapsed = 0
  private windOffElapsed = 0
  private saberIdleSrc?: AudioBufferSourceNode
  private saberSwLowSrc?: AudioBufferSourceNode
  private saberSwHighSrc?: AudioBufferSourceNode
  private saberSizzleSrc?: AudioBufferSourceNode
  private saberIdleGain?: GainNode
  private saberSwLowGain?: GainNode
  private saberSwHighGain?: GainNode
  private saberSizzleGain?: GainNode
  private saberFilter?: BiquadFilterNode
  private saberMasterGain?: GainNode
  private saberSwingDuck?: GainNode
  private saberPanner?: StereoPannerNode
  private saberRevGain?: GainNode
  private saberSmoothPhase = 0
  private saberSmoothEnergy = 0
  private saberDeflectLastTime = -10
  private saberDeflectStreak = 0
  private heartbeatTimer = 0
  private speederOscA?: OscillatorNode
  private speederOscB?: OscillatorNode
  private speederFilter?: BiquadFilterNode
  private speederGain?: GainNode
  private speederOffElapsed = 0
  private lastSpeederGain = NaN
  private lastSpeederFreqA = NaN
  private lastSpeederFreqB = NaN
  private lastSpeederFilterHz = NaN

  // Dirty-check caches for continuous AudioParam targets (reset to NaN on init/rebuild)
  private lastMasterGain = NaN
  private lastBtFilterHz = NaN
  private lastWindGain = NaN
  private lastWindFilterHz = NaN
  private lastSaberMasterGain = NaN
  private lastSaberIdleGain = NaN
  private lastSaberSwLowGain = NaN
  private lastSaberSwHighGain = NaN
  private lastSaberSizzleGain = NaN
  private lastSaberIdleRate = NaN
  private lastSaberSwLowRate = NaN
  private lastSaberSwHighRate = NaN
  private lastSaberFilterHz = NaN
  private lastSaberFilterQ = NaN
  private lastSaberPan = NaN

  // Listener frame for 3D stereo panning, pinna shadowing & air-absorption distance rolloff
  private lx = 0
  private ly = 1.6
  private lz = 14.3
  private rx = 1
  private rz = 0

  // Managed, cancellable anticipation-window DSP prewarm queue (1 buffer per tick)
  private prewarmQueue: Array<{ id: string; fn: () => void }> = []
  private prewarmQueued = new Set<string>()
  private prewarmTimer = 0
  // Low-priority background DSP prewarm queue (yields to high-priority anticipation prewarms)
  private idlePrewarmQueue: Array<{ id: string; fn: () => void }> = []
  private idlePrewarmQueued = new Set<string>()
  private idlePrewarmTimer = 0
  private idlePrewarmRic = 0
  private isInjectedCtx = false
  private baselinePrewarmSeeded = false
  private lastStrikeOrdnance?: 'airstrike' | 'novastrike'

  // Polyphony & anti-spam state
  private activeVoices = 0
  private lastVariant = new Map<string, number>()
  private prevVariant = new Map<string, number>()
  private lastPlayed = new Map<string, number>()

  private clearPrewarmQueue() {
    if (this.prewarmTimer) {
      if (typeof window !== 'undefined') window.clearTimeout(this.prewarmTimer)
      this.prewarmTimer = 0
    }
    if (this.prewarmQueue.length > 0) this.prewarmQueue.length = 0
    if (this.prewarmQueued.size > 0) this.prewarmQueued.clear()
    if (this.idlePrewarmTimer) {
      if (typeof window !== 'undefined') window.clearTimeout(this.idlePrewarmTimer)
      this.idlePrewarmTimer = 0
    }
    if (this.idlePrewarmRic) {
      const cancelRic =
        typeof window !== 'undefined'
          ? (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback
          : undefined
      if (typeof cancelRic === 'function') cancelRic(this.idlePrewarmRic)
      this.idlePrewarmRic = 0
    }
    if (this.idlePrewarmQueue.length > 0) {
      this.baselinePrewarmSeeded = false
      this.idlePrewarmQueue.length = 0
    }
    if (this.idlePrewarmQueued.size > 0) this.idlePrewarmQueued.clear()
  }

  private schedulePrewarmTick(expectedBank: SoundBank, expectedCtx: BaseAudioContext) {
    if (typeof window === 'undefined' || this.prewarmTimer || this.prewarmQueue.length === 0) return
    this.prewarmTimer = window.setTimeout(() => {
      this.prewarmTimer = 0
      if (
        this.offline ||
        !Number.isFinite(this.volume) ||
        this.volume <= 0 ||
        this.wantSuspended ||
        this.bank !== expectedBank ||
        this.ctx !== expectedCtx ||
        this.ctx.state !== 'running'
      ) {
        this.clearPrewarmQueue()
        return
      }
      const task = this.prewarmQueue.shift()
      if (!task) return
      this.prewarmQueued.delete(task.id)
      try {
        task.fn()
      } catch {}
      if (this.prewarmQueue.length > 0) {
        if (
          !this.offline &&
          Number.isFinite(this.volume) &&
          this.volume > 0 &&
          !this.wantSuspended &&
          this.bank === expectedBank &&
          this.ctx === expectedCtx &&
          this.ctx.state === 'running'
        ) {
          this.schedulePrewarmTick(expectedBank, expectedCtx)
        } else {
          this.clearPrewarmQueue()
        }
      }
    }, 45)
  }

  private enqueuePrewarm(id: string, fn: () => void) {
    if (
      this.offline ||
      !Number.isFinite(this.volume) ||
      this.volume <= 0 ||
      this.wantSuspended ||
      !this.ctx ||
      !this.bank ||
      this.ctx.state !== 'running' ||
      typeof window === 'undefined'
    ) {
      return
    }
    if (this.prewarmQueued.has(id)) return
    this.prewarmQueued.add(id)
    this.prewarmQueue.push({ id, fn })
    if (!this.prewarmTimer) {
      this.schedulePrewarmTick(this.bank, this.ctx)
    }
  }

  private enqueueSlot(bankKey: string, count: number, index: number, synth: (v: number) => AudioSampleData) {
    const bank = this.bank
    if (!bank || bank.hasSlot(bankKey, index)) return
    this.enqueuePrewarm(`slot:${bankKey}:${index}`, () => {
      if (this.bank === bank && !bank.hasSlot(bankKey, index)) {
        bank.getSlot(bankKey, count, index, synth)
      }
    })
  }

  private enqueueSlot0(bankKey: string, count: number, synth: (v: number) => AudioSampleData) {
    this.enqueueSlot(bankKey, count, 0, synth)
  }

  private enqueueSingle(bankKey: string, synth: () => AudioSampleData) {
    const bank = this.bank
    if (!bank || bank.has(bankKey)) return
    this.enqueuePrewarm(`single:${bankKey}`, () => {
      if (this.bank === bank && !bank.has(bankKey)) {
        bank.get(bankKey, synth)
      }
    })
  }

  private scheduleIdlePrewarmTick(expectedBank: SoundBank, expectedCtx: BaseAudioContext) {
    if (
      typeof window === 'undefined' ||
      this.idlePrewarmTimer ||
      this.idlePrewarmRic ||
      this.idlePrewarmQueue.length === 0
    ) {
      return
    }
    const runTask = () => {
      this.idlePrewarmTimer = 0
      this.idlePrewarmRic = 0
      if (
        this.offline ||
        !Number.isFinite(this.volume) ||
        this.volume <= 0 ||
        this.wantSuspended ||
        this.bank !== expectedBank ||
        this.ctx !== expectedCtx ||
        this.ctx.state !== 'running'
      ) {
        if (this.idlePrewarmQueue.length > 0) {
          this.baselinePrewarmSeeded = false
          this.idlePrewarmQueue.length = 0
        }
        if (this.idlePrewarmQueued.size > 0) this.idlePrewarmQueued.clear()
        return
      }
      // Yield to urgent anticipation-window prewarms AND active combat audio so background DSP never stalls a shot!
      if (this.prewarmQueue.length > 0 || this.prewarmTimer || this.activeVoices > 0) {
        this.scheduleIdlePrewarmTick(expectedBank, expectedCtx)
        return
      }
      const task = this.idlePrewarmQueue.shift()
      if (!task) return
      this.idlePrewarmQueued.delete(task.id)
      try {
        task.fn()
      } catch {}
      if (this.idlePrewarmQueue.length > 0) {
        this.scheduleIdlePrewarmTick(expectedBank, expectedCtx)
      }
    }
    const ric = (
      window as unknown as {
        requestIdleCallback?: (
          cb: (d: { timeRemaining: () => number; didTimeout: boolean }) => void,
          opts?: { timeout: number },
        ) => number
      }
    ).requestIdleCallback
    this.idlePrewarmTimer = window.setTimeout(() => {
      this.idlePrewarmTimer = 0
      if (typeof ric === 'function') {
        this.idlePrewarmRic = ric(
          (deadline) => {
            this.idlePrewarmRic = 0
            if (deadline.timeRemaining() >= 8 || deadline.didTimeout) {
              runTask()
            } else {
              this.scheduleIdlePrewarmTick(expectedBank, expectedCtx)
            }
          },
          { timeout: 650 },
        )
      } else {
        runTask()
      }
    }, 120)
  }

  private enqueueIdlePrewarm(id: string, fn: () => void) {
    if (
      this.offline ||
      !Number.isFinite(this.volume) ||
      this.volume <= 0 ||
      this.wantSuspended ||
      !this.ctx ||
      !this.bank ||
      this.ctx.state !== 'running' ||
      typeof window === 'undefined'
    ) {
      return
    }
    if (this.idlePrewarmQueued.has(id) || this.prewarmQueued.has(id)) return
    this.idlePrewarmQueued.add(id)
    this.idlePrewarmQueue.push({ id, fn })
    if (!this.idlePrewarmTimer && !this.idlePrewarmRic) {
      this.scheduleIdlePrewarmTick(this.bank, this.ctx)
    }
  }

  private enqueueIdleSlot(
    bankKey: string,
    count: number,
    index: number,
    synth: (v: number) => AudioSampleData,
  ) {
    const bank = this.bank
    if (!bank || bank.hasSlot(bankKey, index)) return
    this.enqueueIdlePrewarm(`slot:${bankKey}:${index}`, () => {
      if (this.bank === bank && !bank.hasSlot(bankKey, index)) {
        bank.getSlot(bankKey, count, index, synth)
      }
    })
  }

  private enqueueIdleSingle(bankKey: string, synth: () => AudioSampleData) {
    const bank = this.bank
    if (!bank || bank.has(bankKey)) return
    this.enqueueIdlePrewarm(`single:${bankKey}`, () => {
      if (this.bank === bank && !bank.has(bankKey)) {
        bank.get(bankKey, synth)
      }
    })
  }

  /**
   * Warm core starter weapon, impact, explosion & ordnance variant-0 DSP buffers in the background once
   * a live browser AudioContext starts running (never runs for OfflineAudioContext or injected test contexts).
   */
  private seedBaselinePrewarm() {
    if (this.baselinePrewarmSeeded || this.offline || this.isInjectedCtx || isSoftwareRenderMode()) return
    const c = this.ctx
    if (!c || !this.bank || c.state !== 'running') return
    if (!Number.isFinite(this.volume) || this.volume <= 0 || this.wantSuspended) return
    this.baselinePrewarmSeeded = true
    const sr = synthSr(c)
    // Immediate starter weapon & shared combat impacts (all <= 13ms; eliminates first-shot & first-kill audio stalls!)
    this.enqueueIdleSlot('gun:vx07', 6, 0, (v) => synthVX07(sr, v))
    this.enqueueIdleSlot('imp:flesh', 3, 0, (v) => synthImpactFlesh(sr, 'hit', v))
    this.enqueueIdleSlot('imp:headshot', 2, 0, (v) => synthImpactFlesh(sr, 'headshot', v))
    this.enqueueIdleSlot('imp:concrete', 3, 0, (v) => synthImpactConcrete(sr, v))
    this.enqueueIdleSlot('imp:metal', 3, 0, (v) => synthImpactMetal(sr, v))
    this.enqueueIdleSlot('imp:sand', 3, 0, (v) => synthImpactSand(sr, v))
    this.enqueueIdleSingle('thud:concrete', () => synthBodyThud(sr, 'concrete', 0))
    this.enqueueIdleSingle('thud:sand', () => synthBodyThud(sr, 'sand', 0))
    // High-frequency firearms & enemy gunfire (heavy airstrike/saber/nova buffers prewarm on weaponDraw / lock!)
    this.enqueueIdleSlot('gun:p42', 6, 0, (v) => synthP42(sr, v))
    this.enqueueIdleSlot('gun:sr01', 6, 0, (v) => synthSR01(sr, v))
    this.enqueueIdleSlot('gun:x4', 5, 0, (v) => synthX4(sr, v))
    this.enqueueIdleSlot('gun:sg12', 4, 0, (v) => synthSG12Shot(sr, v))
    this.enqueueIdleSlot('gun:k50', 4, 0, (v) => synthK50(sr, v))
    this.enqueueIdleSlot('gun:m90', 4, 0, (v) => synthM90(sr, v))
    this.enqueueIdleSlot('enemy:rifleman', 4, 0, (v) => synthEnemyShot(sr, 'rifleman', v))
    this.enqueueIdleSlot('enemy:marksman', 4, 0, (v) => synthEnemyShot(sr, 'marksman', v))
    this.enqueueIdleSingle('as:lock', () => synthDesignatorLock(sr))
  }

  private prewarmGrenadeBlast(kind: GrenadeKind) {
    if (!this.ctx) return
    const sr = synthSr(this.ctx)
    if (kind === 'nova') {
      this.enqueueSlot0('novaDrone:player:0', 2, (v) => synthNovaDroneLaunch(sr, 'player', false, v))
      this.enqueueSlot0('novaDrone:orbit:0', 2, (v) => synthNovaDroneLaunch(sr, 'orbit', false, v))
      this.enqueueSlot0('novaExp', 2, (v) => synthNovaDetonation(sr, false, v))
    } else if (kind === 'he_rocket') {
      this.enqueueSlot0('novaDrone:player:0', 2, (v) => synthNovaDroneLaunch(sr, 'player', false, v))
      this.enqueueSlot0('heExp', 2, (v) => synthHeGrenadeBlast(sr, v))
    } else if (kind === 'he_strike') {
      this.enqueueSlot0('novaDrone:orbit:0', 2, (v) => synthNovaDroneLaunch(sr, 'orbit', false, v))
      this.enqueueSlot0('heExp', 2, (v) => synthHeGrenadeBlast(sr, v))
    } else if (kind === 'he') {
      this.enqueueSlot0('heExp', 2, (v) => synthHeGrenadeBlast(sr, v))
    } else {
      this.enqueueSlot0('exp', 2, (v) => synthExplosion(sr, v))
    }
  }

  private clearWindInitTimer() {
    if (this.windInitTimer) {
      if (typeof window !== 'undefined') window.clearTimeout(this.windInitTimer)
      this.windInitTimer = 0
    }
  }

  private detachStateListener() {
    if (this.stateChangeCleanup) {
      this.stateChangeCleanup()
      this.stateChangeCleanup = undefined
    }
  }

  private muteMasterImmediate(c: BaseAudioContext) {
    if (!this.master || this.ctx !== c) return
    this.lastMasterGain = 0
    try {
      const t = c.currentTime
      this.master.gain.cancelScheduledValues(t)
      this.master.gain.setValueAtTime(0, t)
    } catch {}
  }

  private suspendLiveContext(c: BaseAudioContext) {
    if (this.offline || this.ctx !== c || this.suspendInFlight) return
    if (c.state !== 'running' || typeof (c as AudioContext).suspend !== 'function') return
    this.suspendInFlight = true
    ;(c as AudioContext)
      .suspend()
      .catch(() => {})
      .finally(() => {
        if (this.ctx !== c) return
        this.suspendInFlight = false
        if (!this.wantSuspended && c.state !== 'running' && c.state !== 'closed') {
          this.resumeLiveContext(c, true)
        } else if (this.wantSuspended && c.state !== 'running') {
          if (this.saberReady || this.saberMasterGain) this.stopSaberContinuous()
          if (this.speederOscA || this.speederGain) this.stopSpeederContinuous()
          if (this.windSrc || this.windGain) this.stopContinuousWind()
        }
      })
  }

  private resumeLiveContext(c: BaseAudioContext, explicit = false) {
    if (this.offline || this.ctx !== c || typeof (c as AudioContext).resume !== 'function') return
    if (c.state === 'closed') return
    if (c.state === 'running') {
      this.ctxHasRun = true
      this.autoResumeAttempts = 0
      this.activeResumeToken = 0
      if (!this.wantSuspended && !this.baselinePrewarmSeeded) {
        this.seedBaselinePrewarm()
      }
      return
    }
    if (explicit) {
      this.autoResumeAttempts = 0
    }
    if (this.suspendInFlight) return
    if (!explicit && this.activeResumeToken !== 0) return
    if (!explicit) {
      if (!this.ctxHasRun || this.wantSuspended) return
      if (c.state !== 'suspended') return
      if (typeof document !== 'undefined' && document.hidden) return
      if (this.autoResumeAttempts >= 4) return
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
      if (nowMs - this.lastResumeAttemptMs < 1500) return
      this.lastResumeAttemptMs = nowMs
      this.autoResumeAttempts++
    }
    const token = ++this.resumeToken
    this.activeResumeToken = token
    ;(c as AudioContext)
      .resume()
      .catch(() => {})
      .finally(() => {
        if (this.ctx !== c) return
        if (this.activeResumeToken === token) this.activeResumeToken = 0
        if (c.state === 'running') {
          this.ctxHasRun = true
          this.autoResumeAttempts = 0
          this.activeResumeToken = 0
          if (this.wantSuspended) {
            this.muteMasterImmediate(c)
            if (this.activeVoices > 0) this.scheduleSuspend()
            else this.suspendLiveContext(c)
          } else {
            this.seedBaselinePrewarm()
          }
        }
      })
  }

  private cancelSuspend() {
    this.wantSuspended = false
    if (this.suspendTimer) {
      if (typeof window !== 'undefined') window.clearTimeout(this.suspendTimer)
      this.suspendTimer = 0
    }
  }

  /**
   * Schedule suspending a live AudioContext after pause/hide once master fade-out and active tails drain.
   * Safe no-op on OfflineAudioContext or when already closed.
   */
  public scheduleSuspend() {
    this.clearPrewarmQueue()
    this.clearWindInitTimer()
    if (this.offline) return
    const c = this.ctx
    if (!c || c.state === 'closed' || typeof (c as AudioContext).suspend !== 'function') return
    this.wantSuspended = true
    if (c.state !== 'running' || this.suspendTimer || this.suspendInFlight || typeof window === 'undefined') {
      return
    }
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const attempt = (delayMs: number) => {
      this.suspendTimer = window.setTimeout(() => {
        this.suspendTimer = 0
        if (!this.wantSuspended || this.ctx !== c || c.state !== 'running') return
        const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt
        if (this.activeVoices > 0 && elapsedMs < 1600) {
          attempt(150)
          return
        }
        this.suspendLiveContext(c)
      }, delayMs)
    }
    attempt(220)
  }

  private resetSaberParamCache() {
    this.lastSaberMasterGain = NaN
    this.lastSaberIdleGain = NaN
    this.lastSaberSwLowGain = NaN
    this.lastSaberSwHighGain = NaN
    this.lastSaberSizzleGain = NaN
    this.lastSaberIdleRate = NaN
    this.lastSaberSwLowRate = NaN
    this.lastSaberSwHighRate = NaN
    this.lastSaberFilterHz = NaN
    this.lastSaberFilterQ = NaN
    this.lastSaberPan = NaN
  }

  private resetAllParamCaches() {
    this.lastMasterGain = NaN
    this.lastBtFilterHz = NaN
    this.lastWindGain = NaN
    this.lastWindFilterHz = NaN
    this.lastSpeederGain = NaN
    this.lastSpeederFreqA = NaN
    this.lastSpeederFreqB = NaN
    this.lastSpeederFilterHz = NaN
    this.resetSaberParamCache()
  }

  private stopContinuousWind() {
    if (this.windSrc) {
      try {
        this.windSrc.stop()
      } catch {}
    }
    disconnectNodes([this.windSrc, this.windFilter, this.windGain])
    this.windSrc = undefined
    this.windFilter = undefined
    this.windGain = undefined
    this.lastWindGain = NaN
    this.lastWindFilterHz = NaN
    this.windOffElapsed = 0
  }

  private stopSaberContinuous() {
    const sources = [this.saberIdleSrc, this.saberSwLowSrc, this.saberSwHighSrc, this.saberSizzleSrc]
    for (const src of sources) {
      if (!src) continue
      try {
        src.stop()
      } catch {}
    }
    disconnectNodes([
      this.saberIdleSrc,
      this.saberSwLowSrc,
      this.saberSwHighSrc,
      this.saberSizzleSrc,
      this.saberIdleGain,
      this.saberSwLowGain,
      this.saberSwHighGain,
      this.saberSizzleGain,
      this.saberFilter,
      this.saberMasterGain,
      this.saberSwingDuck,
      this.saberPanner,
      this.saberRevGain,
    ])
    this.saberIdleSrc = this.saberSwLowSrc = this.saberSwHighSrc = this.saberSizzleSrc = undefined
    this.saberIdleGain =
      this.saberSwLowGain =
      this.saberSwHighGain =
      this.saberSizzleGain =
      this.saberMasterGain =
      this.saberSwingDuck =
      this.saberRevGain =
        undefined
    this.saberFilter = undefined
    this.saberPanner = undefined
    this.saberReady = false
    this.saberOffElapsed = 0
    this.saberSmoothEnergy = 0
    this.resetSaberParamCache()
  }

  private ensureSpeederContinuous() {
    const c = this.ctx
    if (!c || !this.btFilter || this.speederOscA) return
    const created: AudioNode[] = []
    const started: OscillatorNode[] = []
    try {
      const oscA = c.createOscillator()
      oscA.type = 'sawtooth'
      oscA.frequency.value = 64
      const oscB = c.createOscillator()
      oscB.type = 'triangle'
      oscB.frequency.value = 128.6
      const filter = c.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 340
      filter.Q.value = 2.6
      const gain = c.createGain()
      gain.gain.value = 0
      oscA.connect(filter)
      oscB.connect(filter)
      filter.connect(gain).connect(this.btFilter)
      created.push(oscA, oscB, filter, gain)
      const t = this.now()
      oscA.start(t)
      started.push(oscA)
      oscB.start(t)
      started.push(oscB)
      this.speederOscA = oscA
      this.speederOscB = oscB
      this.speederFilter = filter
      this.speederGain = gain
      this.lastSpeederGain = NaN
      this.lastSpeederFreqA = NaN
      this.lastSpeederFreqB = NaN
      this.lastSpeederFilterHz = NaN
    } catch {
      for (const osc of started) {
        try {
          osc.stop()
        } catch {}
      }
      disconnectNodes(created)
    }
  }

  private stopSpeederContinuous() {
    for (const osc of [this.speederOscA, this.speederOscB]) {
      if (!osc) continue
      try {
        osc.stop()
      } catch {}
    }
    disconnectNodes([this.speederOscA, this.speederOscB, this.speederFilter, this.speederGain])
    this.speederOscA = this.speederOscB = undefined
    this.speederFilter = undefined
    this.speederGain = undefined
    this.speederOffElapsed = 0
    this.lastSpeederGain = NaN
    this.lastSpeederFreqA = NaN
    this.lastSpeederFreqB = NaN
    this.lastSpeederFilterHz = NaN
  }

  /**
   * Initialize the audio graph and lazy physical DSP sample bank.
   * Accepts an optional injected BaseAudioContext (e.g., OfflineAudioContext for rendering/testing).
   */
  start(injectedCtx?: BaseAudioContext) {
    if (this.unavailable && !injectedCtx) return
    this.cancelSuspend()
    const needsInit = !this.ctx || !!injectedCtx || (!this.offline && this.ctx.state === 'closed')
    if (needsInit) {
      this.detachStateListener()
      this.clearWindInitTimer()
      this.clearPrewarmQueue()
      this.stopContinuousWind()
      this.stopSaberContinuous()
      this.stopSpeederContinuous()
      this.lastStrikeOrdnance = undefined
      this.isInjectedCtx = !!injectedCtx
      this.baselinePrewarmSeeded = false
      this.windBuffer = undefined
      this.saberHumBank = {}
      this.noise = undefined
      this.pinkNoise = undefined
      this.suspendInFlight = false
      this.activeResumeToken = 0
      this.ctxHasRun = false
      this.autoResumeAttempts = 0
      this.lastResumeAttemptMs = -Infinity
      this.resetAllParamCaches()

      let c: BaseAudioContext
      let isOffline = false
      if (injectedCtx) {
        c = injectedCtx
        isOffline = typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext
      } else {
        const AudioCtx =
          typeof AudioContext !== 'undefined'
            ? AudioContext
            : (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!AudioCtx) {
          this.unavailable = true
          return
        }
        try {
          c = new AudioCtx()
          isOffline = false
        } catch {
          this.unavailable = true
          return
        }
      }
      try {
        // --- MASTERING CHAIN: masterMix -> earDuck -> masterComp -> brickwallSoftLimiter -> masterGain -> dest ---
        const master = c.createGain()
        const safeVol = Number.isFinite(this.volume) ? Math.max(0, this.volume) : 0.65
        master.gain.value = safeVol

        const limiter = c.createWaveShaper()
        limiter.curve = makeTransparentLimiterCurve(0.78, 0.985)
        // Keep final brickwall limiter at 1x: 2x/4x post-clamp downsampling FIR causes Gibbs overshoot (> 1.0).
        limiter.oversample = 'none'

        const masterComp = c.createDynamicsCompressor()
        masterComp.threshold.value = -5.5
        masterComp.knee.value = 8
        masterComp.ratio.value = 4.0
        masterComp.attack.value = 0.006
        masterComp.release.value = 0.12

        const earDuck = c.createGain()
        earDuck.gain.value = 1

        earDuck.connect(masterComp).connect(limiter).connect(master).connect(c.destination)

        // Bullet Time dynamic lowpass filter sits on the world mix (UI/comms bypass it cleanly!)
        const btFilter = c.createBiquadFilter()
        btFilter.type = 'lowpass'
        btFilter.frequency.value = Math.min(20000, maxHz(c))
        btFilter.Q.value = 0.8
        btFilter.connect(earDuck)

        const uiBus = c.createGain()
        uiBus.gain.value = 1
        uiBus.connect(earDuck)

        // Weapon Transient Bus: sub-24Hz DC guard -> thresholded warmth -> 16ms-attack punch compressor (preserves razor shock cracks!)
        const weaponBus = c.createGain()
        weaponBus.gain.value = 1
        const weaponHp = c.createBiquadFilter()
        weaponHp.type = 'highpass'
        weaponHp.frequency.value = 24
        weaponHp.Q.value = 0.7
        const weaponSat = c.createWaveShaper()
        weaponSat.curve = makeWarmCurve()
        const weaponComp = c.createDynamicsCompressor()
        weaponComp.threshold.value = -9.5
        weaponComp.knee.value = 8
        weaponComp.ratio.value = 2.5
        weaponComp.attack.value = 0.016
        weaponComp.release.value = 0.095
        weaponBus.connect(weaponHp).connect(weaponSat).connect(weaponComp).connect(btFilter)

        // World / Impact / Foley Bus
        const worldBus = c.createGain()
        worldBus.gain.value = 1
        worldBus.connect(btFilter)

        // True Stereo Outdoor Desert Canyon Slapback Reverb Bus (clean 145 Hz HPF keeps desert reflections crisp!)
        const reverbSend = c.createGain()
        reverbSend.gain.value = 0.44
        const reverbHp = c.createBiquadFilter()
        reverbHp.type = 'highpass'
        reverbHp.frequency.value = 145
        const convolver = c.createConvolver()
        convolver.buffer = buildDesertRangeIR(c)
        reverbSend.connect(reverbHp).connect(convolver).connect(btFilter)

        // Ambience Bus (ducks briefly under loud gunshots & blasts!)
        const ambientDuck = c.createGain()
        ambientDuck.gain.value = 1
        ambientDuck.connect(btFilter)

        this.ctx = c
        this.offline = isOffline
        this.master = master
        this.earDuck = earDuck
        this.btFilter = btFilter
        this.weaponBus = weaponBus
        this.worldBus = worldBus
        this.uiBus = uiBus
        this.reverbSend = reverbSend
        this.ambientDuck = ambientDuck
        this.satCurve = makeSoftClipCurve(3.2, 0.98)
        this.activeVoices = 0
        this.saberSmoothPhase = 0
        this.saberSmoothEnergy = 0
        this.saberDeflectLastTime = -10
        this.saberDeflectStreak = 0
        this.lastVariant.clear()
        this.prevVariant.clear()
        this.lastPlayed.clear()
        this.bank = buildBank(c, synthSr(c))
        this.ctxHasRun = !isOffline && c.state === 'running'
        if (!isOffline && typeof c.addEventListener === 'function') {
          const onStateChange = () => {
            if (this.ctx !== c) return
            if (c.state === 'running') {
              this.ctxHasRun = true
              this.autoResumeAttempts = 0
              this.activeResumeToken = 0
              if (this.wantSuspended) {
                this.muteMasterImmediate(c)
                if (this.activeVoices > 0) this.scheduleSuspend()
                else this.suspendLiveContext(c)
              } else {
                this.seedBaselinePrewarm()
              }
            } else if (c.state === 'suspended' && this.ctxHasRun && !this.wantSuspended) {
              this.resumeLiveContext(c, false)
            }
          }
          c.addEventListener('statechange', onStateChange)
          this.stateChangeCleanup = () => c.removeEventListener('statechange', onStateChange)
        }
        if (this.ctxHasRun && !this.wantSuspended) {
          this.seedBaselinePrewarm()
        }

        if (!this.offline && typeof window !== 'undefined' && safeVol > 0) {
          const ambDest = ambientDuck
          this.windInitTimer = window.setTimeout(() => {
            this.windInitTimer = 0
            if (this.ctx !== c || this.ambientDuck !== ambDest || this.windGain) return
            if (this.wantSuspended || c.state !== 'running') return
            if (!Number.isFinite(this.volume) || this.volume <= 0) return
            try {
              this.initContinuousBeds(c, ambDest)
            } catch {}
          }, 0)
        }
      } catch {
        this.detachStateListener()
        if (!injectedCtx && !isOffline && 'close' in c) {
          ;(c as AudioContext).close().catch(() => {})
        }
        this.ctx = undefined
        this.offline = false
        this.bank = undefined
        this.master =
          this.earDuck =
          this.weaponBus =
          this.worldBus =
          this.uiBus =
          this.reverbSend =
          this.ambientDuck =
            undefined
        this.btFilter = undefined
        this.activeVoices = 0
        this.ctxHasRun = false
        this.suspendInFlight = false
        this.activeResumeToken = 0
        this.autoResumeAttempts = 0
        this.lastResumeAttemptMs = -Infinity
        return
      }
    }
    if (this.ctx && !this.offline && 'resume' in this.ctx) {
      this.resumeLiveContext(this.ctx, true)
    }
  }

  private ready(): boolean {
    const c = this.ctx
    if (!c || !this.bank || !this.weaponBus || !this.worldBus || !this.uiBus) return false
    if (!Number.isFinite(this.volume) || this.volume <= 0) return false
    if (this.offline || c.state === 'running') return true
    if (c.state === 'suspended' && this.ctxHasRun && !this.wantSuspended) {
      this.resumeLiveContext(c, false)
    }
    return false
  }

  private hasVoiceHeadroom(bus: 'weapon' | 'world' | 'ui'): boolean {
    if (this.offline) return true
    const cap = bus === 'world' ? MAX_WORLD_VOICES : bus === 'weapon' ? MAX_WEAPON_VOICES : MAX_UI_VOICES
    return this.activeVoices < cap
  }

  private safePitchScale(): number {
    return Number.isFinite(this.pitchScale) && this.pitchScale > 0 ? this.pitchScale : 1
  }

  private now(): number {
    const base = this.ctx?.currentTime ?? 0
    const off = Number.isFinite(this.timeOffset) ? this.timeOffset : 0
    const t = base + off
    return Number.isFinite(t) && t >= 0 ? t : 0
  }

  private canPlay(tag: string, minIntervalSec: number): boolean {
    const t = this.now()
    const prev = this.lastPlayed.get(tag)
    if (prev !== undefined && Math.abs(t - prev) < minIntervalSec) return false
    this.lastPlayed.set(tag, t)
    return true
  }

  private pickVariantIndex(historyKey: string, count: number): number {
    if (count <= 1) return 0
    const last = this.lastVariant.get(historyKey) ?? -1
    const prev = count >= 4 ? (this.prevVariant.get(historyKey) ?? -1) : -1
    let idx = Math.floor(Math.random() * count)
    for (let tries = 0; tries < 6 && (idx === last || idx === prev); tries++) {
      idx = (idx + 1 + Math.floor(Math.random() * (count - 1))) % count
    }
    if (idx === last) idx = (last + 1) % count
    this.prevVariant.set(historyKey, last)
    this.lastVariant.set(historyKey, idx)
    return idx
  }

  private pickVar(
    bankKey: string,
    count: number,
    synth: (v: number) => AudioSampleData,
    historyKey = bankKey,
  ): AudioBuffer {
    const bank = this.bank!
    if (!this.offline && (this.lastVariant.get(historyKey) ?? -1) === -1 && bank.hasSlot(bankKey, 0)) {
      this.prevVariant.set(historyKey, -1)
      this.lastVariant.set(historyKey, 0)
      if (count > 1 && !bank.hasSlot(bankKey, 1)) {
        this.enqueueIdleSlot(bankKey, count, 1, synth)
      }
      return bank.getSlot(bankKey, count, 0, synth)
    }
    const idx = this.pickVariantIndex(historyKey, count)
    if (!this.offline && count > 1 && !bank.hasSlot(bankKey, idx)) {
      // Avoid mid-combat DSP synthesis stalls on shot #2/#3 by playing an already-warmed variant
      // and synthesizing the missing variant asynchronously on a background idle tick!
      const last = this.prevVariant.get(historyKey) ?? -1
      let fallbackIdx = -1
      for (let i = 0; i < count; i++) {
        if (bank.hasSlot(bankKey, i)) {
          fallbackIdx = i
          if (i !== last) break
        }
      }
      if (fallbackIdx !== -1) {
        this.enqueueIdleSlot(bankKey, count, idx, synth)
        this.lastVariant.set(historyKey, fallbackIdx)
        return bank.getSlot(bankKey, count, fallbackIdx, synth)
      }
    }
    return bank.getSlot(bankKey, count, idx, synth)
  }

  private getNoiseBuffer(c: BaseAudioContext, pink: boolean): AudioBuffer {
    if (pink) {
      if (this.pinkNoise) return this.pinkNoise
      const sr = synthSr(c)
      const len = Math.floor(sr * 2)
      const pb = c.createBuffer(1, len, sr)
      const pd = pb.getChannelData(0)
      let b0 = 0,
        b1 = 0,
        b2 = 0,
        b3 = 0,
        b4 = 0,
        b5 = 0,
        b6 = 0
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1
        b0 = 0.99886 * b0 + w * 0.0555179
        b1 = 0.99332 * b1 + w * 0.0750759
        b2 = 0.969 * b2 + w * 0.153852
        b3 = 0.8665 * b3 + w * 0.3104856
        b4 = 0.55 * b4 + w * 0.5329522
        b5 = -0.7616 * b5 - w * 0.016898
        pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
        b6 = w * 0.115926
      }
      this.pinkNoise = pb
      return pb
    }
    if (this.noise) return this.noise
    const sr = synthSr(c)
    const len = Math.floor(sr * 2)
    const wb = c.createBuffer(1, len, sr)
    const wd = wb.getChannelData(0)
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1
    this.noise = wb
    return wb
  }

  /** Brief click-free acoustic ear-ducking & ambience dip on colossal close blasts (.50 BMG, railgun, grenades) */
  private triggerBlastDuck(intensity: number, delay = 0) {
    const c = this.ctx
    if (!c || !this.ambientDuck || !this.earDuck) return
    if (!Number.isFinite(intensity) || !Number.isFinite(delay)) return
    const amt = Math.max(0, Math.min(1, intensity))
    if (amt <= 0) return
    const t = Math.max(0, this.now() + Math.max(0, delay))
    const amb = this.ambientDuck.gain
    if (typeof amb.cancelAndHoldAtTime === 'function') amb.cancelAndHoldAtTime(t)
    else {
      amb.cancelScheduledValues(t)
      amb.setValueAtTime(amb.value, t)
    }
    amb.linearRampToValueAtTime(Math.max(0.18, 1 - amt * 0.72), t + 0.02)
    amb.setTargetAtTime(1, t + 0.14, 0.28 + amt * 0.45)

    // Subtle ear compression dip only on huge nearby detonations
    if (amt > 0.55) {
      const ear = this.earDuck.gain
      if (typeof ear.cancelAndHoldAtTime === 'function') ear.cancelAndHoldAtTime(t)
      else {
        ear.cancelScheduledValues(t)
        ear.setValueAtTime(ear.value, t)
      }
      ear.linearRampToValueAtTime(1 - (amt - 0.55) * 0.3, t + 0.085)
      ear.setTargetAtTime(1, t + 0.18, 0.35)
    }
  }

  private initContinuousBeds(c: BaseAudioContext, ambDest: AudioNode) {
    // 1. Stereo organic arid desert breeze bed
    const windSrc = c.createBufferSource()
    windSrc.buffer = this.windBuffer ??= buildDesertAmbienceBuffer(c, synthSr(c))
    windSrc.loop = true
    const windFilter = c.createBiquadFilter()
    windFilter.type = 'lowpass'
    windFilter.frequency.value = Math.max(20, Math.min(maxHz(c), 680))
    windFilter.Q.value = 0.75
    const windGain = c.createGain()
    windGain.gain.value = 0
    windSrc.connect(windFilter).connect(windGain).connect(ambDest)
    try {
      windSrc.start()
    } catch {
      disconnectNodes([windSrc, windFilter, windGain])
      return
    }
    this.windSrc = windSrc
    this.windGain = windGain
    this.windFilter = windFilter
    this.lastWindGain = NaN
    this.lastWindFilterHz = NaN
  }

  private ensureSaberBus(c: BaseAudioContext): boolean {
    if (this.saberMasterGain && this.saberFilter && this.saberSwingDuck) return true
    if (!this.btFilter) return false
    const created: AudioNode[] = []
    try {
      // Dynamic emitter-cavity lowpass filter opening during swings, turns, guard, and flares
      const sf = c.createBiquadFilter()
      sf.type = 'lowpass'
      sf.frequency.value = Math.max(20, Math.min(maxHz(c), 640))
      sf.Q.value = 1.65
      created.push(sf)

      const masterGain = c.createGain()
      masterGain.gain.value = 0
      created.push(masterGain)

      // ProffieOS-style hum-ducking node: gently ducks the continuous hum during active attack swings
      // so ONE single plasma blade morphs smoothly from hum -> Doppler swing -> hum!
      const swingDuck = c.createGain()
      swingDuck.gain.value = 1
      created.push(swingDuck)

      sf.connect(masterGain)
      masterGain.connect(swingDuck)

      let outNode: AudioNode = swingDuck
      let panner: StereoPannerNode | undefined
      if (typeof c.createStereoPanner === 'function') {
        panner = c.createStereoPanner()
        panner.pan.value = 0
        swingDuck.connect(panner)
        outNode = panner
        created.push(panner)
      }
      outNode.connect(this.btFilter)

      // Subtle canyon ambience send so the plasma hum breathes inside Dustfall Range
      let rev: GainNode | undefined
      if (this.reverbSend) {
        rev = c.createGain()
        rev.gain.value = 0.14
        outNode.connect(rev).connect(this.reverbSend)
        created.push(rev)
      }

      this.saberFilter = sf
      this.saberMasterGain = masterGain
      this.saberSwingDuck = swingDuck
      this.saberPanner = panner
      this.saberRevGain = rev
      this.resetSaberParamCache()
      return true
    } catch {
      disconnectNodes(created)
      return false
    }
  }

  private startSaberLayer(
    c: BaseAudioContext,
    layer: SaberHumLayer,
    buffer: AudioBuffer,
    startAt: number,
  ): boolean {
    if (!this.saberFilter || !this.saberMasterGain) return false
    const src = c.createBufferSource()
    src.buffer = buffer
    src.loop = true
    const gain = c.createGain()
    gain.gain.value = 0
    try {
      const dest = layer === 'sizzle' ? this.saberMasterGain : this.saberFilter
      src.connect(gain).connect(dest)
      src.start(startAt)
    } catch {
      disconnectNodes([src, gain])
      return false
    }
    if (layer === 'idle') {
      this.saberIdleSrc = src
      this.saberIdleGain = gain
      this.lastSaberIdleGain = NaN
      this.lastSaberIdleRate = NaN
    } else if (layer === 'swingLow') {
      this.saberSwLowSrc = src
      this.saberSwLowGain = gain
      this.lastSaberSwLowGain = NaN
      this.lastSaberSwLowRate = NaN
    } else if (layer === 'swingHigh') {
      this.saberSwHighSrc = src
      this.saberSwHighGain = gain
      this.lastSaberSwHighGain = NaN
      this.lastSaberSwHighRate = NaN
    } else {
      this.saberSizzleSrc = src
      this.saberSizzleGain = gain
      this.lastSaberSizzleGain = NaN
    }
    return true
  }

  /**
   * Lazily initializes the true-stereo 4-layer SmoothSwing Solaris Lightsaber hum engine.
   * OfflineAudioContext builds all 4 layers synchronously; live AudioContext stages 1 missing layer
   * per frame (`idle` -> `swingLow` -> `swingHigh` -> `sizzle`) and caches buffers for instant re-equip.
   */
  private ensureSaberContinuous() {
    const c = this.ctx
    if (!c || !this.btFilter) return

    if (this.offline) {
      if (this.saberReady) return
      if (!this.ensureSaberBus(c)) return
      try {
        const humBank = buildSaberHumBuffers(c, synthSr(c))
        this.saberHumBank = humBank
        const startAt = this.now()
        for (const layer of SABER_HUM_LAYERS) {
          if (!this.startSaberLayer(c, layer, humBank[layer], startAt)) {
            this.stopSaberContinuous()
            return
          }
        }
        this.saberReady = true
      } catch {
        this.stopSaberContinuous()
      }
      return
    }

    const nextLayer: SaberHumLayer | null = !this.saberIdleSrc
      ? 'idle'
      : !this.saberSwLowSrc
        ? 'swingLow'
        : !this.saberSwHighSrc
          ? 'swingHigh'
          : !this.saberSizzleSrc
            ? 'sizzle'
            : null
    if (!nextLayer) return

    if (!this.ensureSaberBus(c)) return
    try {
      const buf = (this.saberHumBank[nextLayer] ??= buildSaberHumLayer(c, nextLayer, synthSr(c)))
      if (!this.startSaberLayer(c, nextLayer, buf, 0)) {
        if (!this.saberReady) this.stopSaberContinuous()
        return
      }
      this.saberReady = true
    } catch {
      if (!this.saberReady) this.stopSaberContinuous()
    }
  }

  setListener(pos: Vec, right: Vec) {
    if (Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)) {
      this.lx = pos.x
      this.ly = pos.y
      this.lz = pos.z
    }
    if (Number.isFinite(right.x) && Number.isFinite(right.z)) {
      const len = Math.hypot(right.x, right.z)
      if (len > 1e-6) {
        this.rx = right.x / len
        this.rz = right.z / len
      }
    }
  }

  updateContinuous(
    dt: number,
    opts: {
      active: boolean
      time: number
      bulletTimeBlend: number
      saberActive: boolean
      saberMotion: number
      saberGuard: boolean
      saberAngularVel?: number
      saberPanBias?: number
      saberDeploy?: number
      saberFlare?: number
      speederActive?: boolean
      speederSpeed?: number
      speederBoost?: number
    },
  ) {
    if (opts.active) this.cancelSuspend()
    else if (!this.offline) this.scheduleSuspend()
    const c = this.ctx
    if (!c || !this.master || !this.btFilter) return
    if (!this.offline && c.state !== 'running') {
      const muted = !Number.isFinite(this.volume) || this.volume <= 0
      if (!opts.active || muted) this.muteMasterImmediate(c)
      if (muted) this.clearWindInitTimer()
      if ((!opts.active || !opts.saberActive || muted) && (this.saberReady || this.saberMasterGain)) {
        this.stopSaberContinuous()
      }
      if ((!opts.active || !opts.speederActive || muted) && (this.speederOscA || this.speederGain)) {
        this.stopSpeederContinuous()
      }
      if ((!opts.active || muted) && (this.windSrc || this.windGain)) {
        this.stopContinuousWind()
      }
      if (opts.active && c.state === 'suspended' && this.ctxHasRun) {
        this.resumeLiveContext(c, false)
      }
      return
    }
    const now = this.now()
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0
    const safeTime = Number.isFinite(opts.time) ? opts.time : 0
    const safeVol = Number.isFinite(this.volume) ? Math.max(0, this.volume) : 0
    if (opts.active && safeVol > 0 && !this.baselinePrewarmSeeded && !this.wantSuspended) {
      this.seedBaselinePrewarm()
    }
    const vol = opts.active ? safeVol : 0
    if (!(Math.abs(vol - this.lastMasterGain) <= 1e-4)) {
      this.lastMasterGain = vol
      this.master.gain.setTargetAtTime(vol, now, 0.04)
    }

    // Smooth cinematic Bullet Time hyper-focus lowpass filter sweep (deep & clear, never underwater!)
    const hiHz = maxHz(c)
    const bt = Number.isFinite(opts.bulletTimeBlend) ? Math.max(0, Math.min(1, opts.bulletTimeBlend)) : 0
    const btMax = Math.min(20000, hiHz)
    const btMin = Math.min(1550, btMax)
    const targetCutoff = Math.max(20, Math.min(hiHz, btMax * Math.pow(btMin / btMax, bt)))
    if (!(Math.abs(targetCutoff - this.lastBtFilterHz) <= 0.5)) {
      this.lastBtFilterHz = targetCutoff
      this.btFilter.frequency.setTargetAtTime(targetCutoff, now, 0.05)
    }

    // Lazily initialize continuous desert breeze when starting muted and unmuting later,
    // and stop/disconnect the live wind bed cleanly after fade-out when muted or inactive.
    const wantWind = opts.active && safeVol > 0
    if (wantWind) {
      this.windOffElapsed = 0
      if (!this.windGain && !this.windInitTimer && !this.offline && this.ambientDuck) {
        try {
          this.initContinuousBeds(c, this.ambientDuck)
        } catch {}
      }
    } else if (!this.offline && safeVol <= 0) {
      this.clearWindInitTimer()
    }

    // Arid desert breeze modulated organically with wind gusts (ducks gently during Bullet Time)
    if (this.windGain && this.windFilter && (safeVol > 0 || this.lastWindGain !== 0)) {
      const gust = 0.5 + 0.5 * Math.sin(safeTime * 0.34) * Math.cos(safeTime * 0.17 + 0.9)
      const windLevel = wantWind ? (0.022 + gust * 0.024) * (1 - bt * 0.6) : 0
      const windHz = Math.max(20, Math.min(hiHz, 420 + gust * 520))
      if (!(Math.abs(windLevel - this.lastWindGain) <= 1e-4)) {
        this.lastWindGain = windLevel
        this.windGain.gain.setTargetAtTime(windLevel, now, 0.2)
      }
      if (safeVol > 0 && !(Math.abs(windHz - this.lastWindFilterHz) <= 0.5)) {
        this.lastWindFilterHz = windHz
        this.windFilter.frequency.setTargetAtTime(windHz, now, 0.24)
      }
    }
    if (!wantWind && !this.offline && (this.windSrc || this.windGain)) {
      this.windOffElapsed += safeDt
      if (this.windOffElapsed >= 0.35) {
        this.stopContinuousWind()
      }
    }

    // True-stereo SmoothSwing Solaris Lightsaber plasma hum + organic irrational living drift + deadzoned angular Doppler
    const wantSaber = opts.active && opts.saberActive && safeVol > 0
    if (wantSaber) {
      this.saberOffElapsed = 0
      if (
        !this.saberReady ||
        (!this.offline &&
          (!this.saberIdleSrc || !this.saberSwLowSrc || !this.saberSwHighSrc || !this.saberSizzleSrc))
      ) {
        this.ensureSaberContinuous()
      }
    } else if (!this.offline && (this.saberReady || this.saberMasterGain)) {
      this.saberOffElapsed += safeDt
      if (this.saberOffElapsed >= 0.28) {
        this.stopSaberContinuous()
      }
    }

    if (this.saberMasterGain && this.saberFilter) {
      const deploy =
        opts.saberDeploy !== undefined && Number.isFinite(opts.saberDeploy)
          ? Math.max(0, Math.min(1, opts.saberDeploy))
          : 1
      const angVel =
        opts.saberAngularVel !== undefined && Number.isFinite(opts.saberAngularVel) ? opts.saberAngularVel : 0
      // Subtle deadzone so resting camera never jitters SmoothSwing, then smooth asymmetric rise/release!
      const angEffective = Math.max(0, Math.abs(angVel) - 0.32)
      const angNorm = Math.min(1, angEffective / 3.4)
      const flare =
        opts.saberFlare !== undefined && Number.isFinite(opts.saberFlare)
          ? Math.max(0, Math.min(1, opts.saberFlare))
          : 0
      const saberMotion = Number.isFinite(opts.saberMotion) ? Math.max(0, opts.saberMotion) : 0
      const guard = opts.saberGuard ? 1 : 0
      const rawEnergy = Math.min(1, saberMotion * 0.64 + angNorm * 0.94 + flare * 0.32)

      // Fast SmoothSwing swell on blade acceleration, silky decay as the blade settles!
      const rateSmooth = rawEnergy > this.saberSmoothEnergy ? 18 : 6.8
      this.saberSmoothEnergy += (rawEnergy - this.saberSmoothEnergy) * Math.min(1, safeDt * rateSmooth)
      const swingEnergy = wantSaber ? this.saberSmoothEnergy : 0

      // Irrational-period organic micro-drift so holding the blade still feels alive & NEVER repeats!
      const pitchDrift = 1 + 0.0045 * Math.sin(safeTime * 0.71) * Math.cos(safeTime * 1.13 + 0.6)
      const filterDrift = 42 * Math.sin(safeTime * 0.53 + 1.2) + 26 * Math.cos(safeTime * 1.37)

      this.saberSmoothPhase += safeDt * (1.8 + swingEnergy * 4.8) + angVel * safeDt * 1.35
      if (Math.abs(this.saberSmoothPhase) > 1e6) this.saberSmoothPhase %= Math.PI * 2
      const wHigh = 0.5 + 0.5 * Math.sin(this.saberSmoothPhase)

      const masterLvl = wantSaber ? deploy : 0
      const idleLvl = wantSaber ? (0.2 + guard * 0.036 + flare * 0.04) * (1 - swingEnergy * 0.3) : 0
      const swTotal = wantSaber ? Math.pow(swingEnergy, 1.18) * 0.27 : 0
      const swLowLvl = swTotal * Math.sqrt(1 - wHigh * 0.72)
      const swHighLvl = swTotal * Math.sqrt(0.28 + wHigh * 0.72)
      // Whisper-quiet ionized air at idle (zero static fatigue!), swelling dynamically on motion/guard/flare!
      const sizzleLvl = wantSaber ? 0.022 + swingEnergy * 0.068 + guard * 0.045 + flare * 0.11 : 0

      const btPitch = 0.64 + 0.36 * this.safePitchScale()
      const idleRate = Math.max(
        0.4,
        (1.0 + guard * 0.038 + flare * 0.03 + swingEnergy * 0.042) * pitchDrift * btPitch,
      )
      const swRate = (0.94 + swingEnergy * 0.24 + guard * 0.035 + flare * 0.035) * pitchDrift * btPitch
      const swLowRate = Math.max(0.4, swRate * 0.985)
      const swHighRate = Math.max(0.4, swRate * 1.032)
      const filterHz = Math.max(
        240,
        Math.min(hiHz, 620 + filterDrift + swingEnergy * 1620 + guard * 360 + flare * 1350),
      )
      const filterQ = 0.98 + swingEnergy * 0.42 + guard * 0.28

      const smooth = wantSaber ? 0.045 : 0.035
      if (!(Math.abs(masterLvl - this.lastSaberMasterGain) <= 1e-4)) {
        this.lastSaberMasterGain = masterLvl
        this.saberMasterGain.gain.setTargetAtTime(masterLvl, now, wantSaber ? 0.048 : 0.032)
      }
      if (!(Math.abs(filterHz - this.lastSaberFilterHz) <= 0.5)) {
        this.lastSaberFilterHz = filterHz
        this.saberFilter.frequency.setTargetAtTime(filterHz, now, 0.04)
      }
      if (!(Math.abs(filterQ - this.lastSaberFilterQ) <= 1e-4)) {
        this.lastSaberFilterQ = filterQ
        this.saberFilter.Q.setTargetAtTime(filterQ, now, 0.05)
      }
      if (this.saberIdleGain && this.saberIdleSrc) {
        if (!(Math.abs(idleLvl - this.lastSaberIdleGain) <= 1e-4)) {
          this.lastSaberIdleGain = idleLvl
          this.saberIdleGain.gain.setTargetAtTime(idleLvl, now, smooth)
        }
        if (!(Math.abs(idleRate - this.lastSaberIdleRate) <= 1e-4)) {
          this.lastSaberIdleRate = idleRate
          this.saberIdleSrc.playbackRate.setTargetAtTime(idleRate, now, 0.045)
        }
      }
      if (this.saberSwLowGain && this.saberSwLowSrc) {
        if (!(Math.abs(swLowLvl - this.lastSaberSwLowGain) <= 1e-4)) {
          this.lastSaberSwLowGain = swLowLvl
          this.saberSwLowGain.gain.setTargetAtTime(swLowLvl, now, 0.034)
        }
        if (!(Math.abs(swLowRate - this.lastSaberSwLowRate) <= 1e-4)) {
          this.lastSaberSwLowRate = swLowRate
          this.saberSwLowSrc.playbackRate.setTargetAtTime(swLowRate, now, 0.034)
        }
      }
      if (this.saberSwHighGain && this.saberSwHighSrc) {
        if (!(Math.abs(swHighLvl - this.lastSaberSwHighGain) <= 1e-4)) {
          this.lastSaberSwHighGain = swHighLvl
          this.saberSwHighGain.gain.setTargetAtTime(swHighLvl, now, 0.034)
        }
        if (!(Math.abs(swHighRate - this.lastSaberSwHighRate) <= 1e-4)) {
          this.lastSaberSwHighRate = swHighRate
          this.saberSwHighSrc.playbackRate.setTargetAtTime(swHighRate, now, 0.034)
        }
      }
      if (this.saberSizzleGain) {
        if (!(Math.abs(sizzleLvl - this.lastSaberSizzleGain) <= 1e-4)) {
          this.lastSaberSizzleGain = sizzleLvl
          this.saberSizzleGain.gain.setTargetAtTime(sizzleLvl, now, 0.042)
        }
      }
      if (this.saberPanner) {
        const panBias =
          opts.saberPanBias !== undefined && Number.isFinite(opts.saberPanBias) ? opts.saberPanBias : 0
        const pan = wantSaber ? Math.max(-0.42, Math.min(0.42, panBias * 0.36)) : 0
        if (!(Math.abs(pan - this.lastSaberPan) <= 1e-4)) {
          this.lastSaberPan = pan
          this.saberPanner.pan.setTargetAtTime(pan, now, 0.048)
        }
      }
    }

    // Continuous Aegis VX-Skiff anti-grav turbine hum & boost harmonic
    const wantSpeeder = !!(opts.active && opts.speederActive && safeVol > 0)
    if (wantSpeeder) {
      this.speederOffElapsed = 0
      if (!this.speederOscA) this.ensureSpeederContinuous()
    } else if (!this.offline && (this.speederOscA || this.speederGain)) {
      this.speederOffElapsed += safeDt
      if (this.speederOffElapsed >= 0.25) {
        this.stopSpeederContinuous()
      }
    }
    if (this.speederOscA && this.speederOscB && this.speederFilter && this.speederGain) {
      const rawSpeed =
        opts.speederSpeed !== undefined && Number.isFinite(opts.speederSpeed) ? opts.speederSpeed : 0
      const rawBoost =
        opts.speederBoost !== undefined && Number.isFinite(opts.speederBoost) ? opts.speederBoost : 0
      const spNorm = Math.max(0, Math.min(1.4, rawSpeed / 36))
      const boostNorm = Math.max(0, Math.min(1, rawBoost))
      const btPitch = 0.65 + 0.35 * this.safePitchScale()
      const fA = Math.max(30, Math.min(hiHz, (58 + spNorm * 72 + boostNorm * 44) * btPitch))
      const fB = Math.max(40, Math.min(hiHz, (118 + spNorm * 148 + boostNorm * 105) * btPitch))
      const filtHz = Math.max(120, Math.min(hiHz, 280 + spNorm * 760 + boostNorm * 980))
      const gLvl = wantSpeeder ? (0.048 + spNorm * 0.055 + boostNorm * 0.042) * (1 - bt * 0.25) : 0
      if (!(Math.abs(gLvl - this.lastSpeederGain) <= 1e-4)) {
        this.lastSpeederGain = gLvl
        this.speederGain.gain.setTargetAtTime(gLvl, now, wantSpeeder ? 0.05 : 0.035)
      }
      if (!(Math.abs(fA - this.lastSpeederFreqA) <= 0.4)) {
        this.lastSpeederFreqA = fA
        this.speederOscA.frequency.setTargetAtTime(fA, now, 0.05)
      }
      if (!(Math.abs(fB - this.lastSpeederFreqB) <= 0.4)) {
        this.lastSpeederFreqB = fB
        this.speederOscB.frequency.setTargetAtTime(fB, now, 0.05)
      }
      if (!(Math.abs(filtHz - this.lastSpeederFilterHz) <= 1.0)) {
        this.lastSpeederFilterHz = filtHz
        this.speederFilter.frequency.setTargetAtTime(filtHz, now, 0.05)
      }
    }

    // Subtle deep Bullet Time focus heartbeat pulse (realistic double lub-dub)
    if (opts.active && safeVol > 0 && bt > 0.45) {
      this.heartbeatTimer -= safeDt
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = 1.08
        this.playRawPulse(64, 34, 0.11, 0.075 * bt, 0)
        this.playRawPulse(54, 30, 0.14, 0.06 * bt, 0.19)
      }
    } else {
      this.heartbeatTimer = 0.1
    }
  }

  private playRawPulse(f0: number, f1: number, dur: number, gain: number, delay: number) {
    if (!Number.isFinite(this.volume) || this.volume <= 0) return
    const c = this.ctx
    if (!c || (!this.offline && c.state !== 'running') || !this.uiBus) return
    if (!this.hasVoiceHeadroom('ui')) return
    if (
      !Number.isFinite(f0) ||
      !Number.isFinite(f1) ||
      !Number.isFinite(dur) ||
      !Number.isFinite(gain) ||
      !Number.isFinite(delay) ||
      dur <= 0 ||
      gain <= 0
    ) {
      return
    }
    const t = Math.max(0, this.now() + Math.max(0, delay))
    const safeDur = Math.max(0.005, dur)
    const hiHz = maxHz(c)
    const safeF0 = Math.max(20, Math.min(hiHz, f0))
    const safeF1 = Math.max(20, Math.min(hiHz, f1))
    const safeGain = Math.max(0.0002, gain)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(safeGain, t + Math.min(0.015, safeDur * 0.5))
    g.gain.exponentialRampToValueAtTime(0.0001, t + safeDur)
    const osc = c.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(safeF0, t)
    osc.frequency.exponentialRampToValueAtTime(safeF1, t + safeDur)
    osc.connect(g).connect(this.uiBus)
    osc.onended = () => {
      osc.onended = null
      this.activeVoices = Math.max(0, this.activeVoices - 1)
      disconnectNodes([osc, g])
    }
    try {
      osc.start(t)
      osc.stop(t + safeDur + 0.01)
    } catch {
      osc.onended = null
      try {
        osc.stop()
      } catch {}
      disconnectNodes([osc, g])
      return
    }
    this.activeVoices++
  }

  /**
   * 3D acoustic spatial model:
   * - Stereo pan from listener right vector
   * - Smooth inverse-distance rolloff
   * - Atmospheric air-absorption LP + rear pinna head-shadowing
   * - Distance proximity HP (removes artificial far sub-bass mud)
   * - Speed-of-sound propagation delay (343 m/s)
   * - Distance-scaled desert canyon reverb wet ratio
   */
  private spatial(pos?: Vec) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
      return { pan: 0, atten: 1, airHz: 20000, hpHz: 20, delay: 0, reverb: 0.34, dist: 0 }
    }
    const dx = pos.x - this.lx
    const dy = pos.y - this.ly
    const dz = pos.z - this.lz
    const dist = Math.hypot(dx, dy, dz)
    if (!Number.isFinite(dist) || dist < 0.45) {
      return {
        pan: 0,
        atten: 1,
        airHz: 20000,
        hpHz: 20,
        delay: 0,
        reverb: 0.3,
        dist: Number.isFinite(dist) ? dist : 0,
      }
    }
    const inv = 1 / dist
    const pan = Math.max(-0.92, Math.min(0.92, (dx * this.rx + dz * this.rz) * inv))
    // Derive listener forward vector (upright camera: forward = (rz, 0, -rx))
    const fwdDot = (dx * this.rz - dz * this.rx) * inv
    // Subtle pinna shadowing when a sound originates behind the player
    const rearShadow = fwdDot < 0 ? 1 + fwdDot * 0.25 : 1
    const atten = 1 / (1 + dist * 0.068 + dist * dist * 0.0013)
    // Natural dry-desert atmospheric absorption (preserves crisp distant gunfire cracks instead of muffling!)
    const airHz = Math.max(1950, (19500 / (1 + dist * 0.095)) * rearShadow)
    const hpHz = Math.min(165, 22 + dist * 3.1)
    const delay = Math.min(0.085, dist / 343)
    const reverb = Math.min(0.98, 0.3 + dist * 0.028)
    return { pan, atten, airHz, hpHz, delay, reverb, dist }
  }

  /** Play a pre-synthesized physical DSP AudioBuffer through the 3D spatial & multi-bus chain */
  private playBuffer(
    buffer: AudioBuffer,
    opts: {
      gain: number
      rate?: number
      delay?: number
      pan?: number
      panEnd?: number
      panDur?: number
      airHz?: number
      hpHz?: number
      formantHz?: number
      formantGainDb?: number
      formantQ?: number
      reverb?: number
      bus?: 'weapon' | 'world' | 'ui'
      bulletTimePitch?: boolean
    },
  ) {
    const c = this.ctx
    if (!c || !this.ready() || !buffer) return
    const bus = opts.bus ?? 'world'
    if (!this.hasVoiceHeadroom(bus)) return

    if (!Number.isFinite(opts.gain) || opts.gain <= 0) return
    const rawDelay = opts.delay ?? 0
    if (!Number.isFinite(rawDelay)) return
    const t = Math.max(0, this.now() + Math.max(0, rawDelay))
    if (!Number.isFinite(t)) return

    const dest = bus === 'weapon' ? this.weaponBus! : bus === 'ui' ? this.uiBus! : this.worldBus!
    const useBt = opts.bulletTimePitch ?? bus !== 'ui'
    const btRate = useBt ? this.safePitchScale() : 1
    const rawRate = opts.rate ?? 1
    if (!Number.isFinite(rawRate) || rawRate <= 0) return
    const rate = Math.max(0.28, Math.min(2.2, rawRate * btRate))
    if (!Number.isFinite(rate) || rate <= 0) return

    const pan = opts.pan !== undefined && Number.isFinite(opts.pan) ? Math.max(-1, Math.min(1, opts.pan)) : 0
    const panEnd =
      opts.panEnd !== undefined && Number.isFinite(opts.panEnd)
        ? Math.max(-0.92, Math.min(0.92, opts.panEnd))
        : undefined
    const airHz = opts.airHz !== undefined && Number.isFinite(opts.airHz) ? opts.airHz : 20000
    const hpHz = opts.hpHz !== undefined && Number.isFinite(opts.hpHz) ? opts.hpHz : 20
    const rev = opts.reverb !== undefined && Number.isFinite(opts.reverb) ? Math.max(0, opts.reverb) : 0

    const src = c.createBufferSource()
    src.buffer = buffer
    src.playbackRate.setValueAtTime(rate, t)

    let chain: AudioNode = src
    const nodes: AudioNode[] = [src]

    const hiHz = maxHz(c)

    // Optional live acoustic body-formant peaking filter for organic per-hit timbral variation
    if (
      opts.formantHz !== undefined &&
      Number.isFinite(opts.formantHz) &&
      opts.formantGainDb !== undefined &&
      Number.isFinite(opts.formantGainDb) &&
      Math.abs(opts.formantGainDb) > 0.25
    ) {
      const pk = c.createBiquadFilter()
      pk.type = 'peaking'
      pk.frequency.setValueAtTime(Math.max(120, Math.min(Math.min(8000, hiHz), opts.formantHz)), t)
      pk.Q.value =
        opts.formantQ !== undefined && Number.isFinite(opts.formantQ) ? Math.max(0.1, opts.formantQ) : 1.35
      pk.gain.setValueAtTime(opts.formantGainDb, t)
      chain.connect(pk)
      chain = pk
      nodes.push(pk)
    }

    // Distance air-absorption lowpass (skipped when wide open)
    if (airHz < 17500) {
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(Math.max(400, Math.min(hiHz, airHz)), t)
      lp.Q.value = 0.65
      chain.connect(lp)
      chain = lp
      nodes.push(lp)
    }

    // Distance proximity highpass (keeps distant explosions/shots tight and realistic)
    if (hpHz > 35) {
      const hp = c.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.setValueAtTime(Math.max(20, Math.min(hiHz, hpHz)), t)
      hp.Q.value = 0.65
      chain.connect(hp)
      chain = hp
      nodes.push(hp)
    }

    const gNode = c.createGain()
    gNode.gain.setValueAtTime(Math.max(0.0001, opts.gain), t)
    chain.connect(gNode)
    chain = gNode
    nodes.push(gNode)

    const hasPanSweep = panEnd !== undefined && Math.abs(panEnd - pan) > 0.02
    if ((Math.abs(pan) > 0.015 || hasPanSweep) && typeof c.createStereoPanner === 'function') {
      const pNode = c.createStereoPanner()
      pNode.pan.setValueAtTime(pan, t)
      if (hasPanSweep && panEnd !== undefined) {
        const rawPanDur =
          opts.panDur !== undefined && Number.isFinite(opts.panDur) && opts.panDur > 0
            ? opts.panDur
            : buffer.duration
        const sweepDur = Math.max(0.06, rawPanDur / rate)
        pNode.pan.linearRampToValueAtTime(panEnd, t + sweepDur)
      }
      chain.connect(pNode)
      chain = pNode
      nodes.push(pNode)
    }

    chain.connect(dest)

    if (rev > 0.01 && this.reverbSend && bus !== 'ui') {
      const rSend = c.createGain()
      rSend.gain.setValueAtTime(rev, t)
      chain.connect(rSend)
      rSend.connect(this.reverbSend)
      nodes.push(rSend)
    }

    src.onended = () => {
      src.onended = null
      this.activeVoices = Math.max(0, this.activeVoices - 1)
      disconnectNodes(nodes)
    }
    try {
      src.start(t)
    } catch {
      src.onended = null
      disconnectNodes(nodes)
      return
    }
    this.activeVoices++
  }

  private route(node: AudioNode, pan: number, reverbAmt: number, raw: boolean) {
    const c = this.ctx!
    const dest = raw ? this.uiBus! : this.worldBus!
    const safePan = Number.isFinite(pan) ? Math.max(-1, Math.min(1, pan)) : 0
    const safeRev = Number.isFinite(reverbAmt) ? Math.max(0, reverbAmt) : 0
    let out: AudioNode = node
    if (Math.abs(safePan) > 0.02 && typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner()
      p.pan.value = safePan
      node.connect(p)
      out = p
    }
    out.connect(dest)
    if (safeRev > 0.01 && this.reverbSend && !raw) {
      const send = c.createGain()
      send.gain.value = safeRev
      out.connect(send).connect(this.reverbSend)
      return () => {
        disconnectNodes([out, send])
      }
    }
    return () => {
      disconnectNodes([out])
    }
  }

  private noiseLayer(opts: {
    pink?: boolean
    filterType: BiquadFilterType
    f0: number
    f1: number
    q?: number
    dur: number
    gain: number
    delay?: number
    attack?: number
    pan?: number
    reverb?: number
    saturate?: boolean
    raw?: boolean
  }) {
    const c = this.ctx
    const bus = opts.raw ? 'ui' : 'world'
    if (!c || !this.ready() || !this.hasVoiceHeadroom(bus)) return
    if (
      !Number.isFinite(opts.f0) ||
      !Number.isFinite(opts.f1) ||
      !Number.isFinite(opts.dur) ||
      !Number.isFinite(opts.gain) ||
      opts.dur <= 0 ||
      opts.gain <= 0
    ) {
      return
    }
    const rawDelay = opts.delay ?? 0
    if (!Number.isFinite(rawDelay)) return
    const buf = this.getNoiseBuffer(c, !!opts.pink)
    const p = opts.raw ? 1 : this.safePitchScale()
    const dur = Math.max(0.005, opts.raw ? opts.dur : opts.dur / Math.max(0.46, Math.sqrt(p)))
    const t = Math.max(0, this.now() + Math.max(0, rawDelay))
    const src = c.createBufferSource()
    src.buffer = buf
    const offset = Math.max(
      0,
      Math.min(Math.max(0, buf.duration - 0.05), Math.random() * Math.max(0.1, buf.duration - dur - 0.05)),
    )

    const hiHz = maxHz(c)
    const filter = c.createBiquadFilter()
    filter.type = opts.filterType
    filter.Q.value = opts.q !== undefined && Number.isFinite(opts.q) ? Math.max(0.1, opts.q) : 0.9
    filter.frequency.setValueAtTime(Math.max(24, Math.min(hiHz, opts.f0 * p)), t)
    filter.frequency.exponentialRampToValueAtTime(Math.max(24, Math.min(hiHz, opts.f1 * p)), t + dur)

    const env = c.createGain()
    const atk =
      opts.attack !== undefined && Number.isFinite(opts.attack) && opts.attack > 0 ? opts.attack : 0.002
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), t + Math.min(atk, dur * 0.25))
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)

    let shaper: WaveShaperNode | undefined
    if (opts.saturate && this.satCurve) {
      shaper = c.createWaveShaper()
      shaper.curve = this.satCurve
      src.connect(filter).connect(shaper).connect(env)
    } else {
      src.connect(filter).connect(env)
    }
    const cleanupRoute = this.route(env, opts.pan ?? 0, opts.reverb ?? 0, !!opts.raw)
    const cleanup = () => {
      disconnectNodes([src, filter, shaper, env])
      cleanupRoute()
    }
    src.onended = () => {
      src.onended = null
      this.activeVoices = Math.max(0, this.activeVoices - 1)
      cleanup()
    }
    try {
      src.start(t, offset, dur + 0.02)
    } catch {
      src.onended = null
      cleanup()
      return
    }
    this.activeVoices++
  }

  private toneLayer(opts: {
    type?: OscillatorType
    f0: number
    f1: number
    dur: number
    gain: number
    delay?: number
    attack?: number
    pan?: number
    reverb?: number
    saturate?: boolean
    raw?: boolean
  }) {
    const c = this.ctx
    const bus = opts.raw ? 'ui' : 'world'
    if (!c || !this.ready() || !this.hasVoiceHeadroom(bus)) return
    if (
      !Number.isFinite(opts.f0) ||
      !Number.isFinite(opts.f1) ||
      !Number.isFinite(opts.dur) ||
      !Number.isFinite(opts.gain) ||
      opts.dur <= 0 ||
      opts.gain <= 0
    ) {
      return
    }
    const rawDelay = opts.delay ?? 0
    if (!Number.isFinite(rawDelay)) return
    const p = opts.raw ? 1 : this.safePitchScale()
    const dur = Math.max(0.005, opts.raw ? opts.dur : opts.dur / Math.max(0.46, Math.sqrt(p)))
    const t = Math.max(0, this.now() + Math.max(0, rawDelay))
    const hiHz = maxHz(c)
    const osc = c.createOscillator()
    osc.type = opts.type ?? 'sine'
    osc.frequency.setValueAtTime(Math.max(20, Math.min(hiHz, opts.f0 * p)), t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, Math.min(hiHz, opts.f1 * p)), t + dur)

    const env = c.createGain()
    const atk =
      opts.attack !== undefined && Number.isFinite(opts.attack) && opts.attack > 0 ? opts.attack : 0.002
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gain), t + Math.min(atk, dur * 0.25))
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)

    let shaper: WaveShaperNode | undefined
    if (opts.saturate && this.satCurve) {
      shaper = c.createWaveShaper()
      shaper.curve = this.satCurve
      osc.connect(shaper).connect(env)
    } else {
      osc.connect(env)
    }
    const cleanupRoute = this.route(env, opts.pan ?? 0, opts.reverb ?? 0, !!opts.raw)
    const cleanup = () => {
      disconnectNodes([osc, shaper, env])
      cleanupRoute()
    }
    osc.onended = () => {
      osc.onended = null
      this.activeVoices = Math.max(0, this.activeVoices - 1)
      cleanup()
    }
    try {
      osc.start(t)
      osc.stop(t + dur + 0.015)
    } catch {
      osc.onended = null
      try {
        osc.stop()
      } catch {}
      cleanup()
      return
    }
    this.activeVoices++
  }

  /** Backward-compatible low-level synth cue kept for external/test compatibility */
  play(start: number, end: number, seconds: number, gain: number, noise = false, delay = 0, raw = false) {
    if (!this.ready()) return
    if (noise) {
      this.noiseLayer({
        filterType: 'lowpass',
        f0: start,
        f1: end,
        dur: seconds,
        gain,
        delay,
        reverb: raw ? 0 : 0.16,
        raw,
      })
    } else {
      this.toneLayer({
        type: 'sine',
        f0: start,
        f1: end,
        dur: seconds,
        gain,
        delay,
        reverb: raw ? 0 : 0.1,
        raw,
      })
    }
  }

  // ==========================================================================
  // PLAYER FIREARMS & MECHANICAL HANDLING
  // ==========================================================================

  /** Physically modeled multi-variant player gunshot with canyon reflections, pump timing & low-ammo mechanical cue */
  gunshot(id: FirearmId, opts?: { ammoLeft?: number; magSize?: number; mode?: AmmoModeId }) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const jit = 0.975 + Math.random() * 0.05
    const formantHz = 850 + Math.random() * 1750
    const formantGainDb = (Math.random() - 0.5) * 3.2
    const mode = opts?.mode ?? 'standard'

    if (mode === 'bolter') {
      const buf = this.pickVar('gun:bolter', 3, (v) => synthBolterShot(sr, v))
      this.playBuffer(buf, { gain: 1.04, rate: jit, reverb: 0.78, bus: 'weapon' })
      this.triggerBlastDuck(0.54)
      return
    }
    if (mode === 'ap') {
      const buf = this.pickVar('gun:vx07_ap', 4, (v) => synthVX07AP(sr, v))
      this.playBuffer(buf, { gain: 0.98, rate: jit, formantHz, formantGainDb, reverb: 0.64, bus: 'weapon' })
      this.triggerBlastDuck(0.36)
      if (opts && opts.ammoLeft !== undefined && opts.magSize !== undefined && opts.ammoLeft <= 5) {
        const urgency = 1 - opts.ammoLeft / 5
        const dryBuf = this.bank.get('dry:b', () => synthDryFire(sr, false))
        this.playBuffer(dryBuf, {
          gain: 0.08 + urgency * 0.1,
          rate: 1.08 + urgency * 0.16,
          delay: 0.022,
          pan: 0.14,
          airHz: 6600,
          bus: 'world',
        })
      }
      return
    }
    if (mode === 'cryo') {
      const buf = this.pickVar('gun:cryo', 4, (v) => synthCryoShot(sr, v))
      this.playBuffer(buf, { gain: 1.02, rate: jit, reverb: 0.9, bus: 'weapon' })
      this.triggerBlastDuck(0.56)
      if (opts && opts.ammoLeft !== undefined && opts.magSize !== undefined && opts.ammoLeft <= 1) {
        const urgency = 1 - opts.ammoLeft
        const dryBuf = this.bank.get('dry:b', () => synthDryFire(sr, false))
        this.playBuffer(dryBuf, {
          gain: 0.09 + urgency * 0.08,
          rate: 1.08 + urgency * 0.14,
          delay: 0.024,
          pan: 0.15,
          airHz: 6800,
          bus: 'world',
        })
      }
      return
    }
    if (mode === 'singularity') {
      const buf = this.pickVar('gun:singularity', 2, (v) => synthSingularityShot(sr, v))
      this.playBuffer(buf, { gain: 1.06, rate: jit, reverb: 0.92, bus: 'weapon' })
      this.triggerBlastDuck(0.76)
      return
    }
    if (mode === 'dragons_breath') {
      const buf = this.pickVar('gun:dragons_breath', 3, (v) => synthDragonsBreath(sr, v))
      this.playBuffer(buf, { gain: 1.04, rate: jit, reverb: 0.8, bus: 'weapon' })
      this.triggerBlastDuck(0.6)
      const pumpDelay = 0.175 / Math.max(0.55, Math.sqrt(this.safePitchScale()))
      this.playBuffer(
        this.pickVar('sg12:pump', 3, (v) => synthSG12Pump(sr, v)),
        { gain: 0.6, rate: 0.97 + Math.random() * 0.06, delay: pumpDelay, pan: 0.1, reverb: 0.16, bus: 'world' },
      )
      return
    }
    if (mode === 'breacher') {
      const buf = this.pickVar('gun:breacher_slug', 3, (v) => synthBreacherSlug(sr, v))
      this.playBuffer(buf, { gain: 1.06, rate: jit, reverb: 0.88, bus: 'weapon' })
      this.triggerBlastDuck(0.72)
      const pumpDelay = 0.175 / Math.max(0.55, Math.sqrt(this.safePitchScale()))
      this.playBuffer(
        this.pickVar('sg12:pump', 3, (v) => synthSG12Pump(sr, v)),
        { gain: 0.62, rate: 0.94 + Math.random() * 0.06, delay: pumpDelay, pan: 0.1, reverb: 0.18, bus: 'world' },
      )
      return
    }
    if (mode === 'disintegrator') {
      const buf = this.pickVar('gun:disintegrator', 3, (v) => synthDisintegrator(sr, v))
      this.playBuffer(buf, { gain: 1.02, rate: jit, reverb: 0.64, bus: 'weapon' })
      this.triggerBlastDuck(0.56)
      return
    }
    if (id === 'm77') {
      const buf = this.pickVar('gun:m77', 3, (v) => synthM77Sawblade(sr, v))
      this.playBuffer(buf, { gain: 1.0, rate: jit, reverb: 0.54, bus: 'weapon' })
      this.triggerBlastDuck(0.38)
      return
    }
    const buf =
      id === 'vx07'
        ? this.pickVar('gun:vx07', 6, (v) => synthVX07(sr, v))
        : id === 'k50'
          ? this.pickVar('gun:k50', 4, (v) => synthK50(sr, v))
          : id === 'sr01'
            ? this.pickVar('gun:sr01', 6, (v) => synthSR01(sr, v))
            : id === 'sg12'
              ? this.pickVar('gun:sg12', 4, (v) => synthSG12Shot(sr, v))
              : id === 'm90'
                ? this.pickVar('gun:m90', 4, (v) => synthM90(sr, v))
                : id === 'p42'
                  ? this.pickVar('gun:p42', 6, (v) => synthP42(sr, v))
                  : this.pickVar('gun:x4', 5, (v) => synthX4(sr, v), `gun:${id}`)

    if (id === 'vx07') {
      this.playBuffer(buf, { gain: 0.96, rate: jit, formantHz, formantGainDb, reverb: 0.6, bus: 'weapon' })
      this.triggerBlastDuck(0.32)
    } else if (id === 'k50') {
      this.playBuffer(buf, { gain: 1.02, rate: jit, reverb: 0.94, bus: 'weapon' })
      this.triggerBlastDuck(0.76)
    } else if (id === 'sr01') {
      this.playBuffer(buf, { gain: 0.94, rate: jit, formantHz, formantGainDb, reverb: 0.56, bus: 'weapon' })
      this.triggerBlastDuck(0.26)
    } else if (id === 'sg12') {
      this.playBuffer(buf, { gain: 1.02, rate: jit, reverb: 0.78, bus: 'weapon' })
      this.triggerBlastDuck(0.56)
      // Synced Remington-style heavy steel two-stroke pump-action cycle matching view.ts pumpTimer!
      const pumpDelay = 0.175 / Math.max(0.55, Math.sqrt(this.safePitchScale()))
      this.playBuffer(
        this.pickVar('sg12:pump', 3, (v) => synthSG12Pump(sr, v)),
        {
          gain: 0.6,
          rate: 0.97 + Math.random() * 0.06,
          delay: pumpDelay,
          pan: 0.1,
          reverb: 0.16,
          bus: 'world',
        },
      )
    } else if (id === 'm90') {
      this.playBuffer(buf, { gain: 1.02, rate: jit, reverb: 0.92, bus: 'weapon' })
      this.triggerBlastDuck(0.82)
    } else if (id === 'p42') {
      this.playBuffer(buf, { gain: 0.96, rate: jit, formantHz, formantGainDb, reverb: 0.54, bus: 'weapon' })
      this.triggerBlastDuck(0.24)
    } else {
      this.playBuffer(buf, {
        gain: 0.88,
        rate: 0.96 + Math.random() * 0.08,
        formantHz,
        formantGainDb,
        reverb: 0.34,
        bus: 'weapon',
      })
      this.triggerBlastDuck(0.2)
    }

    // Subtle tactile low-ammo mechanical metallic cue on the final rounds of a magazine
    if (opts && opts.ammoLeft !== undefined && opts.magSize !== undefined) {
      const thresh = id === 'p42' ? 8 : id === 'vx07' ? 5 : id === 'sr01' ? 5 : id === 'x4' ? 6 : 2
      if (opts.ammoLeft <= thresh && id !== 'm90') {
        const urgency = 1 - opts.ammoLeft / Math.max(1, thresh)
        const dryBuf = this.bank.get(id === 'x4' || id === 'sr01' ? 'dry:e' : 'dry:b', () =>
          synthDryFire(sr, id === 'x4' || id === 'sr01'),
        )
        this.playBuffer(dryBuf, {
          gain: 0.08 + urgency * 0.1,
          rate: 1.04 + urgency * 0.16,
          delay: 0.022,
          pan: 0.14,
          airHz: 6200,
          bus: 'world',
        })
      }
    }
  }

  /** Crisp dry-fire trigger click when pulling trigger on an empty mag */
  dryFire(id: FirearmId) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('dryFire', 0.16)) return
    const sr = synthSr(this.ctx)
    const energy = id === 'm90' || id === 'x4' || id === 'sr01' || id === 'm77'
    const buf = this.bank.get(energy ? 'dry:e' : 'dry:b', () => synthDryFire(sr, energy))
    this.playBuffer(buf, {
      gain: 0.44,
      rate: 0.97 + Math.random() * 0.06,
      pan: 0.08,
      bus: 'world',
    })
  }

  /** Weapon-specific tactical reload choreography (supports both player and spatialized enemy soldiers) */
  reloadStage(stage: ReloadStage, pos?: Vec, weaponId: FirearmId = 'vx07', mode: AmmoModeId = 'standard') {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const effectiveMode: AmmoModeId = weaponId === 'k50' && mode === 'cryo' ? 'cryo' : 'standard'
    const key = effectiveMode === 'cryo' ? `rel:${weaponId}:cryo:${stage}` : `rel:${weaponId}:${stage}`
    const buf = this.bank.get(key, () => synthReloadFoley(sr, weaponId, stage, effectiveMode))
    const baseGain = stage === 'boltRack' ? 0.6 : stage === 'magIn' ? 0.52 : 0.46
    this.playBuffer(buf, {
      gain: baseGain * sp.atten,
      rate: 0.97 + Math.random() * 0.06,
      delay: sp.delay,
      pan: pos ? sp.pan : stage === 'boltRack' ? 0.12 : -0.06,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: pos ? sp.reverb * 0.35 : 0.14,
      bus: 'world',
    })
  }

  /** Weapon-specific draw/equip handling foley */
  weaponDraw(weapon: WeaponId) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (weapon === 'saber') {
      this.saberIgnite()
      const sr = synthSr(this.ctx)
      this.enqueueSlot0('saber:sw:forehand', 6, (v) => synthSaberSwing(sr, 'forehand', v))
      return
    }
    const sr = synthSr(this.ctx)
    const key =
      weapon === 'vx07'
        ? 'rifle'
        : weapon === 'k50'
          ? 'heavy'
          : weapon === 'sr01'
            ? 'smart'
            : weapon === 'sg12'
              ? 'shotgun'
              : weapon === 'm90'
                ? 'railgun'
                : weapon === 'x4'
                  ? 'phaser'
                  : weapon === 'm77'
                    ? 'railgun'
                    : weapon === 'p42'
                      ? 'pistol'
                      : weapon === 'novastrike'
                        ? 'airstrike'
                        : weapon
    const gain = key === 'katana' ? 0.42 : key === 'heavy' ? 0.4 : 0.34
    const buf = this.bank.get(`draw:${key}`, () => synthWeaponDraw(sr, key))
    this.playBuffer(buf, {
      gain,
      rate: 0.97 + Math.random() * 0.06,
      reverb: 0.1,
      bus: 'world',
    })
    if (weapon === 'vx07') this.enqueueSlot0('gun:vx07', 6, (v) => synthVX07(sr, v))
    else if (weapon === 'k50') this.enqueueSlot0('gun:k50', 4, (v) => synthK50(sr, v))
    else if (weapon === 'sr01') this.enqueueSlot0('gun:sr01', 6, (v) => synthSR01(sr, v))
    else if (weapon === 'sg12') {
      this.enqueueSlot0('gun:sg12', 4, (v) => synthSG12Shot(sr, v))
      this.enqueueSlot0('sg12:pump', 3, (v) => synthSG12Pump(sr, v))
    } else if (weapon === 'm90') this.enqueueSlot0('gun:m90', 4, (v) => synthM90(sr, v))
    else if (weapon === 'p42') this.enqueueSlot0('gun:p42', 6, (v) => synthP42(sr, v))
    else if (weapon === 'x4') this.enqueueSlot0('gun:x4', 5, (v) => synthX4(sr, v))
    else if (weapon === 'm77') {
      this.enqueueSlot0('gun:m77', 3, (v) => synthM77Sawblade(sr, v))
      this.enqueueSlot0('saw:ric', 3, (v) => synthSawRicochet(sr, v))
      this.enqueueSlot0('saw:bisect', 2, (v) => synthSawBisect(sr, v))
    }
    else if (weapon === 'katana') {
      this.enqueueSlot0('kat:sw', 2, (v) => synthBladeSlash(sr, true, v))
    } else if (weapon === 'breacher') {
      this.enqueueSingle('br:punch', () => synthBreacher(sr, false))
      this.enqueueSingle('br:slam', () => synthBreacher(sr, true))
    } else if (weapon === 'arc') {
      this.enqueueSingle('arc:cast', () => synthArc(sr, 'cast'))
      this.enqueueSingle('arc:imp', () => synthArc(sr, 'impact'))
    } else if (weapon === 'airstrike') {
      this.lastStrikeOrdnance = weapon
      this.enqueueSingle('as:lock', () => synthDesignatorLock(sr))
      this.enqueueSingle('as:jet', () => synthJetFlyover(sr))
    } else if (weapon === 'novastrike') {
      this.lastStrikeOrdnance = weapon
      this.enqueueSingle('as:lock', () => synthDesignatorLock(sr))
      this.enqueueSlot0('novaDrone:orbit:1', 2, (v) => synthNovaDroneLaunch(sr, 'orbit', true, v))
      this.enqueueSlot0('novaDrone:player:1', 2, (v) => synthNovaDroneLaunch(sr, 'player', true, v))
      this.enqueueSlot0('novaMega', 2, (v) => synthNovaDetonation(sr, true, v))
    }
  }

  /** Subtle tactile weapon raise/lower ADS cloth & sling handling rustle */
  adsToggle(aiming: boolean) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('ads', 0.12)) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get(aiming ? 'ads:1' : 'ads:0', () => synthAdsRustle(sr, aiming))
    this.playBuffer(buf, {
      gain: aiming ? 0.22 : 0.16,
      rate: 0.95 + Math.random() * 0.1,
      bus: 'world',
    })
  }

  // ==========================================================================
  // ENEMY SOLDIER GUNFIRE & SUPERSONIC BALLISTICS
  // ==========================================================================

  /** Spatialized enemy gunfire with 6 class-distinct acoustic signatures & realistic distance acoustics */
  soldierShot(role: string, pos?: Vec, variant?: 'standard' | 'shotgun' | 'thermal' | 'sidearm') {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    if (variant === 'shotgun') {
      const buf = this.pickVar('enemy:sg', 3, (v) => synthEnemyShot(sr, 'heavy', v))
      this.playBuffer(buf, {
        gain: 0.92 * sp.atten,
        rate: 0.78 + Math.random() * 0.08,
        delay: sp.delay,
        pan: sp.pan,
        airHz: sp.airHz,
        hpHz: Math.min(90, sp.hpHz),
        reverb: Math.min(1.0, sp.reverb * 0.92),
        bus: 'world',
      })
      return
    }
    if (variant === 'thermal') {
      const g = 0.22 * Math.max(0.22, sp.atten)
      this.toneLayer({
        type: 'sawtooth',
        f0: 760 + Math.random() * 90,
        f1: 290,
        dur: 0.085,
        gain: g,
        delay: sp.delay,
        pan: sp.pan,
        reverb: sp.reverb * 0.35,
      })
      this.toneLayer({
        type: 'sine',
        f0: 1620,
        f1: 680,
        dur: 0.055,
        gain: g * 0.45,
        delay: sp.delay,
        pan: sp.pan,
      })
      return
    }
    const key: EnemyRoleAudio =
      variant === 'sidearm'
        ? 'recon'
        : role === 'recon' ||
            role === 'heavy' ||
            role === 'medic' ||
            role === 'marksman' ||
            role === 'grenadier'
          ? role
          : role === 'director'
            ? 'recon'
            : 'rifleman'
    const buf = this.pickVar(`enemy:${key}`, 4, (v) => synthEnemyShot(sr, key, v))
    const baseGain =
      key === 'recon'
        ? 0.54
        : key === 'marksman'
          ? 0.98
          : key === 'heavy'
            ? 0.88
            : key === 'medic'
              ? 0.7
              : 0.8
    const revScale = key === 'recon' ? 0.28 : key === 'marksman' ? 1.1 : key === 'heavy' ? 0.9 : 0.78
    this.playBuffer(buf, {
      gain: baseGain * sp.atten,
      rate: (variant === 'sidearm' ? 1.14 : 0.95) + Math.random() * 0.1,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: Math.min(1.0, sp.reverb * revScale),
      bus: 'world',
    })
  }

  /** Urgent shoulder-pod / launcher arming tone before an enemy rocket launches */
  rocketLock(progress: number, pos?: Vec) {
    if (!this.ready()) return
    const sp = this.spatial(pos)
    const p = Math.max(0, Math.min(1, progress))
    const f = 540 + p * 680
    const g = (0.095 + p * 0.085) * Math.max(0.45, sp.atten)
    this.toneLayer({
      type: 'sawtooth',
      f0: f,
      f1: f * 1.18,
      dur: 0.072,
      gain: g,
      pan: sp.pan * 0.75,
      raw: true,
    })
    this.toneLayer({
      type: 'triangle',
      f0: f * 1.5,
      f1: f * 1.62,
      dur: 0.048,
      gain: g * 0.45,
      delay: 0.014,
      pan: sp.pan * 0.75,
      raw: true,
    })
  }

  /** Shoulder-mounted rocket pod / AT launcher ignition WHOOSH + backblast thump */
  rocketLaunch(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const g = Math.max(0.42, sp.atten)
    const expBuf = this.pickVar('exp', 2, (v) => synthExplosion(sr, v))
    this.playBuffer(expBuf, {
      gain: 0.46 * g,
      rate: 1.48 + Math.random() * 0.12,
      delay: sp.delay,
      pan: sp.pan,
      airHz: Math.max(4600, sp.airHz),
      hpHz: 110,
      reverb: Math.min(0.85, 0.42 + sp.reverb * 0.45),
      bus: 'world',
    })
    this.toneLayer({
      type: 'sawtooth',
      f0: 210,
      f1: 68,
      dur: 0.34,
      gain: 0.24 * g,
      delay: sp.delay,
      pan: sp.pan,
      reverb: sp.reverb * 0.4,
    })
  }

  /** Heavy HE warhead detonation (deeper, wider shockwave than a frag grenade) */
  rocketExplode(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('rkExp', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const g = Math.max(0.46, sp.atten)
    this.playBuffer(
      this.pickVar('exp', 2, (v) => synthExplosion(sr, v)),
      {
        gain: 1.24 * g,
        rate: 0.78 + Math.random() * 0.08,
        delay: Math.min(0.2, sp.delay),
        pan: sp.pan,
        airHz: Math.max(5400, sp.airHz),
        hpHz: 35,
        reverb: Math.min(1.0, 0.88 + sp.dist * 0.014),
        bus: 'weapon',
      },
    )
    if (sp.dist < 22) {
      this.triggerBlastDuck(Math.max(0.5, 1 - sp.dist / 22), Math.min(0.18, sp.delay))
    }
  }

  /** Tight exo-boost burst when an enemy Super Soldier performs a combat dash */
  enemyDash(pos?: Vec) {
    if (!this.ready()) return
    if (!this.canPlay('eDash', 0.14)) return
    const sp = this.spatial(pos)
    const g = 0.16 * sp.atten
    if (g < 0.015) return
    this.toneLayer({
      type: 'triangle',
      f0: 360,
      f1: 115,
      dur: 0.14,
      gain: g,
      delay: sp.delay,
      pan: sp.pan,
      reverb: sp.reverb * 0.25,
    })
  }

  /** Supersonic near-miss bullet N-wave CRACK + broadband Doppler air-vortex rip past the player's ears */
  bulletWhiz(pos: Vec, closeness = 0.7) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('whiz', 0.05)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('whiz', 4, (v) => synthBulletWhiz(sr, v))
    const intensity = 0.5 + Math.max(0, Math.min(1, closeness)) * 0.48
    this.playBuffer(buf, {
      gain: intensity,
      rate: 0.94 + Math.random() * 0.12,
      pan: sp.pan,
      reverb: 0.36,
      bus: 'world',
    })
  }

  // ==========================================================================
  // BALLISTIC & MATERIAL IMPACTS, ARMOR, FLESH & GORE
  // ==========================================================================

  /** Surface-aware spatialized bullet & melee impacts */
  impact(kind: ImpactSoundKind, pos?: Vec, power = 1) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(`imp:${kind}`, 0.014)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const scale = Math.min(1.35, 0.62 + power * 0.4)
    const buf =
      kind === 'metal'
        ? this.pickVar('imp:metal', 3, (v) => synthImpactMetal(sr, v))
        : kind === 'concrete'
          ? this.pickVar('imp:concrete', 3, (v) => synthImpactConcrete(sr, v))
          : kind === 'sand'
            ? this.pickVar('imp:sand', 3, (v) => synthImpactSand(sr, v))
            : kind === 'glass'
              ? this.pickVar('imp:glass', 3, (v) => synthImpactGlass(sr, v))
              : kind === 'armor'
                ? this.pickVar('imp:armor', 2, (v) => synthImpactArmor(sr, false, v))
                : kind === 'armorBreak'
                  ? this.pickVar('imp:armorBreak', 2, (v) => synthImpactArmor(sr, true, v))
                  : kind === 'thermal'
                    ? this.pickVar('imp:thermal', 3, (v) => synthImpactThermal(sr, v))
                    : this.pickVar('imp:flesh', 3, (v) => synthImpactFlesh(sr, 'hit', v), `imp:${kind}`)
    const baseGain =
      kind === 'armorBreak'
        ? 0.74
        : kind === 'glass'
          ? 0.64
          : kind === 'metal'
            ? 0.62
            : kind === 'concrete'
              ? 0.58
              : kind === 'thermal'
                ? 0.56
                : kind === 'armor'
                  ? 0.58
                  : kind === 'flesh'
                    ? 0.58
                    : 0.54
    const revMul =
      kind === 'metal' || kind === 'armorBreak' || kind === 'glass' ? 0.58 : kind === 'concrete' ? 0.5 : 0.32
    this.playBuffer(buf, {
      gain: baseGain * scale * sp.atten,
      rate: 0.93 + Math.random() * 0.14,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: sp.reverb * revMul,
      bus: 'world',
    })
  }

  /** Shallow oblique grazing ricochet zing + scrape on metal/concrete */
  ricochet(isMetal: boolean, pos?: Vec, power = 1) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('imp:ric', 0.045)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = isMetal ? 'imp:ric:m' : 'imp:ric:c'
    const buf = this.pickVar(key, 3, (v) => synthImpactRicochet(sr, isMetal, v))
    this.playBuffer(buf, {
      gain: (isMetal ? 0.6 : 0.5) * Math.min(1.3, 0.72 + power * 0.34) * sp.atten,
      rate: 0.92 + Math.random() * 0.16,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: sp.reverb * 0.62,
      bus: 'world',
    })
  }

  /** Realistic lethal headshot impact (cranium fracture + ballistic flesh thud; explosive rupture when popped) */
  headshot(pos?: Vec, destroyed = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(destroyed ? 'imp:head:1' : 'imp:head:0', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = destroyed ? 'imp:headPop' : 'imp:headshot'
    this.playBuffer(
      this.pickVar(key, 2, (v) => synthImpactFlesh(sr, destroyed ? 'headPop' : 'headshot', v)),
      {
        gain: (destroyed ? 0.78 : 0.66) * Math.max(0.36, sp.atten),
        rate: 0.94 + Math.random() * 0.12,
        delay: sp.delay,
        pan: sp.pan,
        airHz: sp.airHz,
        reverb: sp.reverb * 0.35,
        bus: 'world',
      },
    )
  }

  /** SR-01 Oracle surgical bio-disruptor kill resonance (clean futuristic neural collapse chime + sub drop) */
  smartKill(pos?: Vec, throughWall = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(throughWall ? 'imp:smart:1' : 'imp:smart:0', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = throughWall ? 'imp:smartWall' : 'imp:smart'
    this.playBuffer(
      this.pickVar(key, 2, (v) => synthSmartKill(sr, throughWall, v)),
      {
        gain: (throughWall ? 0.68 : 0.58) * Math.max(0.45, sp.atten),
        rate: 0.96 + Math.random() * 0.08,
        delay: sp.delay,
        pan: sp.pan,
        airHz: Math.max(4200, sp.airHz),
        reverb: sp.reverb * 0.32,
        bus: 'world',
      },
    )
  }

  /** Realistic lethal heart/sternum vital kill impact (deep thoracic thump + sternum snap) */
  vitalKill(pos?: Vec, ruptured = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(ruptured ? 'imp:vital:1' : 'imp:vital:0', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = ruptured ? 'imp:sever' : 'imp:vital'
    this.playBuffer(
      this.pickVar(key, 2, (v) => synthImpactFlesh(sr, ruptured ? 'sever' : 'vital', v)),
      {
        gain: (ruptured ? 0.76 : 0.62) * Math.max(0.36, sp.atten),
        rate: 0.94 + Math.random() * 0.12,
        delay: sp.delay,
        pan: sp.pan,
        airHz: sp.airHz,
        reverb: sp.reverb * 0.35,
        bus: 'world',
      },
    )
  }

  /** Visceral ballistic limb dismemberment (bone fracture + wet tissue tear) */
  dismember(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('imp:sever', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    this.playBuffer(
      this.pickVar('imp:sever', 2, (v) => synthImpactFlesh(sr, 'sever', v)),
      {
        gain: 0.74 * Math.max(0.34, sp.atten),
        rate: 0.92 + Math.random() * 0.16,
        delay: sp.delay,
        pan: sp.pan,
        airHz: sp.airHz,
        reverb: sp.reverb * 0.35,
        bus: 'world',
      },
    )
  }

  // ==========================================================================
  // FOOTSTEPS, JUMP, LANDING, DASH & PLAYER DAMAGE
  // ==========================================================================

  /** Surface-aware realistic boot footsteps (concrete, sand, metal) + subtle tactical gear rustle */
  footstep(surface: SurfaceType, sprint: boolean, heavy: boolean, pos?: Vec, crouch = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const tag = pos ? 'step:bot' : 'step:player'
    if (!this.canPlay(tag, pos ? 0.055 : 0.11)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = `step:${surface}:${heavy ? 'h' : 'n'}`
    const buf = this.pickVar(key, heavy || surface === 'metal' ? 2 : 3, (v) =>
      synthFootstep(sr, surface, heavy, v),
    )
    const surfGain = surface === 'concrete' ? 1.15 : surface === 'metal' ? 1.12 : 0.96
    const stanceMul = sprint ? 1.32 : crouch ? 0.48 : 0.9
    const gain = (pos ? 0.44 : 0.38) * surfGain * stanceMul * (heavy ? 1.24 : 1) * sp.atten
    this.playBuffer(buf, {
      gain,
      rate: (sprint ? 1.04 : crouch ? 0.88 : 0.96) + (Math.random() - 0.5) * 0.1,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: pos ? sp.reverb * 0.28 : crouch ? 0.07 : 0.14,
      bus: 'world',
    })
    if (!pos && (sprint || heavy) && !crouch) {
      const rustle = this.bank.get('ads:0', () => synthAdsRustle(sr, false))
      this.playBuffer(rustle, {
        gain: 0.08 * (heavy ? 1.45 : 1),
        rate: heavy ? 0.78 : 1.05,
        delay: 0.025,
        bus: 'world',
      })
    }
  }

  /** Tactical boot jump push-off */
  jump(surface: SurfaceType, heavy: boolean) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    this.playBuffer(
      this.pickVar(
        `step:${surface}:n`,
        surface === 'metal' ? 2 : 3,
        (v) => synthFootstep(sr, surface, false, v),
        `jmp:${surface}`,
      ),
      {
        gain: heavy ? 0.32 : 0.24,
        rate: heavy ? 0.85 : 1.12,
        reverb: 0.1,
        bus: 'world',
      },
    )
    const rustle = this.bank.get('ads:1', () => synthAdsRustle(sr, true))
    this.playBuffer(rustle, {
      gain: 0.14,
      rate: heavy ? 0.76 : 0.96,
      delay: 0.018,
      bus: 'world',
    })
  }

  /** Heavy surface-aware dual-boot landing impact scaled by fall velocity */
  land(surface: SurfaceType, strength: number, heavy: boolean) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const s = Math.max(0.25, Math.min(1, strength))
    this.playBuffer(
      this.pickVar(`step:${surface}:h`, 2, (v) => synthFootstep(sr, surface, true, v), `land:${surface}`),
      {
        gain: (0.34 + s * 0.32) * (heavy ? 1.25 : 1),
        rate: (heavy ? 0.78 : 0.94) - s * 0.1,
        reverb: 0.24,
        bus: 'world',
      },
    )
    if (s > 0.35 || heavy) {
      const surf = surface === 'sand' ? 'sand' : 'concrete'
      const thud = this.bank.get(`thud:${surf}`, () => synthBodyThud(sr, surf, 0))
      this.playBuffer(thud, {
        gain: (0.24 + s * 0.34) * (heavy ? 1.3 : 1),
        rate: heavy ? 0.76 : 0.96,
        delay: 0.024,
        reverb: 0.25,
        bus: 'world',
      })
    }
  }

  /** Class-tailored Super Soldier kinetic dash whoosh */
  dash(archetypeId: ArchetypeId) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get(`dash:${archetypeId}`, () => synthDash(sr, archetypeId))
    this.playBuffer(buf, {
      gain: 0.46,
      rate: 0.96 + Math.random() * 0.08,
      reverb: 0.22,
      bus: 'world',
    })
  }

  /** Player hit impact (ceramic armor plate THOCK vs flesh hit + heavy blast shock) */
  playerHurt(armorAbsorbed: boolean, heavy: boolean, pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = `hurt:${armorAbsorbed ? 'a' : 'f'}:${heavy ? 'h' : 'l'}`
    const buf = this.bank.get(key, () => synthPlayerHurt(sr, armorAbsorbed, heavy))
    this.playBuffer(buf, {
      gain: heavy ? 0.74 : 0.56,
      rate: 0.95 + Math.random() * 0.1,
      pan: sp.pan * 0.45,
      bus: 'ui',
      bulletTimePitch: true,
    })
    if (heavy) this.triggerBlastDuck(0.62)
  }

  // ==========================================================================
  // SHELL CASINGS, EXPLOSIONS, GRENADES, PROPS & RAGDOLLS
  // ==========================================================================

  /** Surface-aware realistic brass casing & shotgun hull floor clinks */
  casingClink(kind: 'rifle' | 'heavy' | 'shotgun' | 'pistol', pos?: Vec, surface: SurfaceType = 'concrete') {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(`casing:${kind}`, 0.032)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    if (sp.dist > 14) return
    const surf = surface === 'sand' ? 'sand' : 'concrete'
    const key = `cas:${kind}:${surf}`
    const buf = this.pickVar(
      key,
      (kind === 'rifle' || kind === 'pistol') && surf === 'concrete' ? 3 : 2,
      (v) => synthCasing(sr, kind, surf, v),
    )
    const baseGain = kind === 'heavy' ? 0.42 : kind === 'shotgun' ? 0.38 : kind === 'pistol' ? 0.28 : 0.34
    this.playBuffer(buf, {
      gain: baseGain * sp.atten * (surf === 'sand' ? 0.72 : 1),
      rate: 0.93 + Math.random() * 0.14,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: surf === 'concrete' ? 0.2 : 0.06,
      bus: 'world',
    })
  }

  /** Realistic M67 HE Frag Grenade detonation (supersonic crack + sub concussion + shrapnel + raining debris) */
  explosion(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('exp', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const g = Math.max(0.36, sp.atten)
    this.playBuffer(
      this.pickVar('exp', 2, (v) => synthExplosion(sr, v)),
      {
        gain: 1.05 * g,
        rate: 0.96 + Math.random() * 0.08,
        delay: sp.delay,
        pan: sp.pan,
        airHz: sp.airHz,
        hpHz: Math.min(85, sp.hpHz * 0.45),
        reverb: Math.min(1.0, 0.78 + sp.dist * 0.015),
        bus: 'weapon',
      },
    )
    if (sp.dist < 16) {
      this.triggerBlastDuck(Math.max(0.4, 1 - sp.dist / 16), sp.delay)
    }
  }

  /** Heavy M-99 High Explosive concussive demolition wave detonation */
  heGrenadeExplode(pos?: Vec, radius = 5.5) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('heExp', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const radScale = Math.max(0.85, Math.min(1.35, radius / 5.5))
    const g = Math.max(0.48, sp.atten) * Math.min(1.22, radScale)
    this.playBuffer(
      this.pickVar('heExp', 2, (v) => synthHeGrenadeBlast(sr, v)),
      {
        gain: 1.18 * g,
        rate: Math.max(0.82, Math.min(1.08, 1.02 - (radScale - 1) * 0.16 + (Math.random() - 0.5) * 0.06)),
        delay: sp.delay,
        pan: sp.pan,
        airHz: sp.airHz,
        hpHz: Math.min(60, sp.hpHz * 0.35),
        reverb: Math.min(1.0, 0.85 + sp.dist * 0.014),
        bus: 'weapon',
      },
    )
    if (sp.dist < radius * 3.4) {
      this.triggerBlastDuck(Math.max(0.55, 1 - sp.dist / (radius * 3.4)), sp.delay)
    }
  }

  /** Forever War Nova Bomb cataclysmic close-range lightning thunderclap + atmospheric collapse */
  novaExplode(pos?: Vec, radius = 4.5, mega = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(mega ? 'novaMega' : 'novaExp', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const g = mega ? Math.max(0.82, sp.atten * 1.24) : Math.max(0.56, sp.atten * 1.14)
    const key = mega ? 'novaMega' : 'novaExp'
    this.playBuffer(
      this.pickVar(key, 2, (v) => synthNovaDetonation(sr, mega, v)),
      {
        gain: (mega ? 1.32 : 1.18) * g,
        rate: 0.96 + Math.random() * 0.08,
        delay: Math.min(mega ? 0.18 : 0.11, sp.delay),
        pan: sp.pan,
        airHz: Math.max(6800, sp.airHz),
        hpHz: Math.min(36, sp.hpHz * 0.25),
        reverb: Math.min(1.0, 0.88 + sp.dist * 0.012),
        bus: 'weapon',
      },
    )
    const duckDist = mega ? 115 : Math.max(24, radius * 4.2)
    if (sp.dist < duckDist) {
      this.triggerBlastDuck(Math.max(mega ? 0.95 : 0.72, 1 - sp.dist / duckDist), Math.min(0.14, sp.delay))
    }
  }

  /** Fast Nova Strike Drone rocket launch ('player') or supersonic orbital dive roar ('orbit') */
  novaDroneLaunch(pos: Vec | undefined, delivery: 'player' | 'orbit', mega = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = `novaDrone:${delivery}:${mega ? 1 : 0}`
    const buf = this.pickVar(key, 2, (v) => synthNovaDroneLaunch(sr, delivery, mega, v))
    const g = delivery === 'player' ? (mega ? 0.96 : 0.78) : (mega ? 0.94 : 0.74) * Math.max(0.55, sp.atten)
    this.playBuffer(buf, {
      gain: g,
      rate: 0.96 + Math.random() * 0.08,
      delay: delivery === 'player' ? 0 : Math.min(0.12, sp.delay),
      pan: delivery === 'player' ? sp.pan * 0.45 : sp.pan * 0.75,
      airHz: Math.max(5400, sp.airHz),
      reverb: delivery === 'orbit' ? 0.62 : 0.36,
      bus: 'weapon',
    })
  }

  /** Grounded tactical relay click when toggling Nova drone delivery mode (Player <-> Orbit) */
  novaDeliveryToggle(delivery: 'player' | 'orbit') {
    if (!this.ready()) return
    const f0 = delivery === 'orbit' ? 480 : 340
    const f1 = delivery === 'orbit' ? 620 : 270
    this.toneLayer({ type: 'triangle', f0, f1, dur: 0.036, gain: 0.075, raw: true })
    this.toneLayer({
      type: 'triangle',
      f0: f1 * 1.4,
      f1: f1 * 1.25,
      dur: 0.024,
      gain: 0.04,
      delay: 0.02,
      raw: true,
    })
  }

  /** Crisp ordnance type switch tactile cue (Frag mechanical click / HE heavy thump / HE & Nova drone relay click) */
  grenadeSelect(kind: GrenadeKind) {
    if (!this.ready()) return
    if (kind === 'nova') {
      // Grounded tactical hardware relay click + crisp low-key targeter arm detent (zero cartoon chime!)
      this.toneLayer({ type: 'triangle', f0: 420, f1: 280, dur: 0.032, gain: 0.08, raw: true })
      this.toneLayer({ type: 'triangle', f0: 940, f1: 780, dur: 0.028, gain: 0.045, delay: 0.024, raw: true })
    } else if (kind === 'he_rocket' || kind === 'he_strike') {
      // Heavy HE mechanical detent + crisp drone-uplink relay click
      const high = kind === 'he_strike' ? 760 : 620
      this.toneLayer({ type: 'triangle', f0: 290, f1: 185, dur: 0.052, gain: 0.09, raw: true })
      this.toneLayer({
        type: 'triangle',
        f0: high,
        f1: high * 0.84,
        dur: 0.03,
        gain: 0.05,
        delay: 0.022,
        raw: true,
      })
    } else if (kind === 'he') {
      this.toneLayer({ type: 'triangle', f0: 260, f1: 155, dur: 0.075, gain: 0.1, raw: true })
      this.toneLayer({ type: 'sawtooth', f0: 520, f1: 420, dur: 0.045, gain: 0.055, delay: 0.02, raw: true })
    } else {
      this.toneLayer({ type: 'triangle', f0: 780, f1: 620, dur: 0.05, gain: 0.08, raw: true })
      this.toneLayer({ type: 'sine', f0: 1180, f1: 960, dur: 0.035, gain: 0.045, delay: 0.025, raw: true })
    }
    this.prewarmGrenadeBlast(kind)
  }

  /** Spatialized tempered glass crack or cascading pane shatter */
  glassBreak(shatter: boolean, pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(shatter ? 'dest:glass:1' : 'dest:glass:0', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar(shatter ? 'dest:glassShatter' : 'dest:glassCrack', 2, (v) =>
      synthGlassBreak(sr, shatter, v),
    )
    this.playBuffer(buf, {
      gain: (shatter ? 0.68 : 0.46) * Math.max(0.28, sp.atten),
      rate: 0.94 + Math.random() * 0.12,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.42,
      bus: 'world',
    })
  }

  /** Spatialized concrete barrier spalling & heavy masonry collapse */
  concreteCrumble(heavy: boolean, pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(heavy ? 'dest:conc:1' : 'dest:conc:0', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar(heavy ? 'dest:concHeavy' : 'dest:concChip', 2, (v) =>
      synthConcreteCrumble(sr, heavy, v),
    )
    this.playBuffer(buf, {
      gain: (heavy ? 0.78 : 0.54) * Math.max(0.28, sp.atten),
      rate: 0.93 + Math.random() * 0.14,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.52,
      bus: 'world',
    })
  }

  /** Spatialized sheet-metal crate / drum buckle, tear & clatter */
  metalTear(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('dest:metal', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('dest:metalTear', 2, (v) => synthMetalTear(sr, v))
    this.playBuffer(buf, {
      gain: 0.64 * Math.max(0.28, sp.atten),
      rate: 0.93 + Math.random() * 0.14,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.48,
      bus: 'world',
    })
  }

  /** Spatialized pressurized fuel drum leak hiss or pre-detonation torch ignition flare */
  fuelHiss(igniting: boolean, pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(igniting ? 'dest:fuel:1' : 'dest:fuel:0', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get(igniting ? 'dest:fuelIgnite' : 'dest:fuelHiss', () =>
      synthFuelHiss(sr, igniting),
    )
    this.playBuffer(buf, {
      gain: (igniting ? 0.66 : 0.44) * Math.max(0.28, sp.atten),
      rate: 0.95 + Math.random() * 0.1,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.25,
      bus: 'world',
    })
  }

  /** Spatialized shootable floodlight / aviation beacon glass bulb pop + electrical zap */
  lampPop(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('dest:lamp', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('dest:lampPop', () => synthLampPop(sr))
    this.playBuffer(buf, {
      gain: 0.58 * Math.max(0.32, sp.atten),
      rate: 0.94 + Math.random() * 0.12,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.4,
      bus: 'world',
    })
  }

  /** Crisp tactical grip/unclip click when readying a grenade to aim (safety spoon still held) */
  grenadeReady(pos?: Vec, kind?: GrenadeKind) {
    if (!this.ready()) return
    const sp = this.spatial(pos)
    this.toneLayer({
      type: 'triangle',
      f0: 540,
      f1: 310,
      dur: 0.042,
      gain: 0.085 * Math.max(0.4, sp.atten),
      pan: sp.pan,
      raw: true,
    })
    this.toneLayer({
      type: 'sine',
      f0: 1120,
      f1: 860,
      dur: 0.028,
      gain: 0.04 * Math.max(0.4, sp.atten),
      delay: 0.018,
      pan: sp.pan,
      raw: true,
    })
    if (kind) this.prewarmGrenadeBlast(kind)
  }

  /** Soft muted tactical clip-back sound when cancelling/stowing an uncooked grenade */
  grenadeStow(pos?: Vec) {
    if (!this.ready()) return
    const sp = this.spatial(pos)
    this.toneLayer({
      type: 'triangle',
      f0: 360,
      f1: 195,
      dur: 0.048,
      gain: 0.08 * Math.max(0.4, sp.atten),
      pan: sp.pan,
      raw: true,
    })
  }

  /** Metallic grenade safety-pin pull & spoon fly-off tick */
  grenadePin(pos?: Vec, kind?: GrenadeKind) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('gPin', () => synthGrenadePin(sr))
    this.playBuffer(buf, {
      gain: 0.42 * sp.atten,
      rate: 0.96 + Math.random() * 0.08,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.3,
      bus: 'world',
    })
    if (kind) this.prewarmGrenadeBlast(kind)
  }

  /** Weighted arm-throw air whoosh on grenade release */
  grenadeRelease(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('prop:throw', () => synthPropFoley(sr, 'throw'))
    this.playBuffer(buf, {
      gain: 0.34 * sp.atten,
      rate: 1.24 + Math.random() * 0.12,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.25,
      bus: 'world',
    })
  }

  /** Cast-iron frag grenade bounce (distinct dull heavy metal knock, NOT a bullet clang!) */
  grenadeBounce(speed: number, pos?: Vec, surface: SurfaceType = 'concrete') {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('gBounce', 0.06)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const surf = surface === 'sand' ? 'sand' : 'concrete'
    const key = `gb:${surf}`
    const velGain = Math.min(0.55, Math.max(0.14, speed * 0.075))
    this.playBuffer(
      this.pickVar(key, 2, (v) => synthGrenadeBounce(sr, surf, v)),
      {
        gain: velGain * sp.atten,
        rate: 0.92 + Math.random() * 0.16,
        delay: sp.delay,
        pan: sp.pan,
        airHz: sp.airHz,
        reverb: sp.reverb * 0.32,
        bus: 'world',
      },
    )
  }

  /** Spatialized proximity-fuse grenade warning pip */
  grenadeBeep(urgent: boolean, pos?: Vec) {
    if (!this.ready()) return
    const sp = this.spatial(pos)
    const f = urgent ? 2040 : 1420
    const g = (urgent ? 0.18 : 0.11) * Math.max(0.35, sp.atten)
    this.toneLayer({
      type: 'triangle',
      f0: f,
      f1: f * 0.985,
      dur: urgent ? 0.048 : 0.06,
      gain: g,
      delay: sp.delay,
      pan: sp.pan,
      reverb: sp.reverb * 0.3,
    })
    this.toneLayer({
      type: 'sine',
      f0: f * 2,
      f1: f * 1.97,
      dur: 0.032,
      gain: g * 0.35,
      delay: sp.delay,
      pan: sp.pan,
    })
  }

  /** Multi-layered surface-aware 3D ragdoll body & gear collapse/wall-slam impact foley */
  bodyImpact(
    surface: SurfaceType,
    kind: 'heavy' | 'head' | 'limb',
    intensity: number,
    heavy: boolean,
    pos?: Vec,
  ) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(`bImp:${kind}`, kind === 'heavy' ? 0.065 : 0.05)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = `bimp:${surface}:${kind}`
    const scale = Math.min(1.4, Math.max(0.18, intensity)) * (heavy ? 1.18 : 1)
    const baseGain = kind === 'heavy' ? 0.56 : kind === 'head' ? 0.42 : 0.34
    const revMul = kind === 'heavy' && surface === 'metal' ? 0.65 : kind === 'heavy' ? 0.34 : 0.24
    this.playBuffer(
      this.pickVar(key, 2, (v) => synthBodyImpact(sr, surface, kind, v)),
      {
        gain: baseGain * scale * sp.atten,
        rate: (heavy ? 0.88 : 0.96) + (Math.random() - 0.5) * 0.14,
        delay: sp.delay,
        pan: sp.pan,
        airHz: sp.airHz,
        hpHz: sp.hpHz,
        reverb: sp.reverb * revMul,
        bus: 'world',
      },
    )
  }

  /** Heavy ragdoll body & plate-carrier ground collapse thud */
  bodyThud(speed: number, pos?: Vec, surface: SurfaceType = 'sand') {
    const intensity = Math.min(1.25, Math.max(0.22, (speed - 1.5) / 6.2))
    this.bodyImpact(surface, 'heavy', intensity, false, pos)
  }

  /** Grounded tactical crawl / drag scrape foley (surface grit + cloth/rig scuffle) */
  crawlDrag(surface: SurfaceType, heavy: boolean, pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('crawl:bot', 0.14)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const scrape = this.pickVar(`bimp:${surface}:limb`, 2, (v) => synthBodyImpact(sr, surface, 'limb', v))
    this.playBuffer(scrape, {
      gain: (heavy ? 0.17 : 0.12) * sp.atten,
      rate: (heavy ? 0.72 : 0.84) + (Math.random() - 0.5) * 0.14,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: sp.reverb * 0.2,
      bus: 'world',
    })
    const rustle = this.bank.get('ads:0', () => synthAdsRustle(sr, false))
    this.playBuffer(rustle, {
      gain: (heavy ? 0.1 : 0.075) * sp.atten,
      rate: 0.78 + Math.random() * 0.18,
      delay: sp.delay + 0.02,
      pan: sp.pan,
      airHz: sp.airHz,
      bus: 'world',
    })
  }

  /** Steel barrel / crate grab, drop, throw, and slam foley */
  propFoley(kind: 'grab' | 'drop' | 'throw' | 'impact', pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const g = kind === 'impact' ? 0.64 : kind === 'throw' ? 0.48 : kind === 'drop' ? 0.42 : 0.34
    const buf = this.bank.get(`prop:${kind}`, () => synthPropFoley(sr, kind))
    this.playBuffer(buf, {
      gain: g * sp.atten,
      rate: 0.94 + Math.random() * 0.12,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.35,
      bus: 'world',
    })
  }

  /** Subtle dropped soldier helmet or dropped rifle ground clatter */
  equipmentDrop(kind: 'helmet' | 'weapon', pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(`eq:${kind}`, 0.12)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get(`eq:${kind}`, () => synthEquipmentDrop(sr, kind))
    this.playBuffer(buf, {
      gain: (kind === 'helmet' ? 0.34 : 0.3) * sp.atten,
      rate: 0.92 + Math.random() * 0.16,
      delay: sp.delay + 0.14,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.3,
      bus: 'world',
    })
  }

  // ==========================================================================
  // SOLARIS LIGHTSABER, BLADES, BREACHER FIST & ARC CONDUIT
  // ==========================================================================

  /** Iconic multi-variant Solaris Lightsaber SNAP-HISS plasma ignition */
  saberIgnite() {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    this.playBuffer(
      this.pickVar('saber:ign', 4, (v) => synthSaberIgnite(sr, v)),
      {
        gain: 0.72,
        rate: 0.965 + Math.random() * 0.07,
        formantHz: 520 + Math.random() * 680,
        formantGainDb: (Math.random() - 0.5) * 4.5,
        reverb: 0.4,
        bus: 'weapon',
        bulletTimePitch: false,
      },
    )
  }

  /** Iconic Solaris Lightsaber magnetic-collapse retraction / extinguish */
  saberRetract() {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    this.playBuffer(
      this.pickVar('saber:ret', 3, (v) => synthSaberRetract(sr, v)),
      {
        gain: 0.58,
        rate: 0.96 + Math.random() * 0.08,
        formantHz: 380 + Math.random() * 440,
        formantGainDb: (Math.random() - 0.5) * 4,
        reverb: 0.26,
        bus: 'weapon',
        bulletTimePitch: false,
      },
    )
  }

  /**
   * Multi-tier moving-mic Doppler & comb-filter Solaris Lightsaber swing with 6 sculpted stroke archetypes,
   * live acoustic formant coloration & dynamic stereo pan sweep!
   */
  saberSwing(comboOrKind: number | SaberSwingKind, opts?: { rush?: boolean; panDir?: number }) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    let kind: SaberSwingKind
    let defaultPanDir = 1
    if (typeof comboOrKind === 'string') {
      kind = comboOrKind
      defaultPanDir = kind === 'backhand' ? -1 : 1
    } else if (opts?.rush) {
      kind = 'rush'
      defaultPanDir = comboOrKind % 2 === 0 ? 1 : -1
    } else {
      const beat = ((comboOrKind % 3) + 3) % 3
      kind = beat === 1 ? 'backhand' : beat === 2 ? 'heavy' : 'forehand'
      defaultPanDir = beat === 1 ? -1 : 1
    }

    const varCount = kind === 'flourish' || kind === 'rush' ? 3 : 6
    const dir = opts?.panDir ?? defaultPanDir
    const basePan = kind === 'heavy' ? 0.4 : kind === 'rush' ? 0.25 : kind === 'flourish' ? 0.34 : 0.32
    const panWidth = basePan * (0.85 + Math.random() * 0.3)
    const gain =
      (kind === 'rush' ? 0.72 : kind === 'heavy' ? 0.68 : kind === 'flourish' ? 0.54 : 0.6) *
      (0.92 + Math.random() * 0.14)
    const buf = this.pickVar(`saber:sw:${kind}`, varCount, (v) => synthSaberSwing(sr, kind, v))
    // Smoothly duck the continuous hum underneath the swing so ONE living blade morphs seamlessly!
    if (this.saberSwingDuck) {
      const t = this.now()
      const duck = this.saberSwingDuck.gain
      if (typeof duck.cancelAndHoldAtTime === 'function') duck.cancelAndHoldAtTime(t)
      else {
        duck.cancelScheduledValues(t)
        duck.setValueAtTime(duck.value, t)
      }
      const swingSec = buf.duration / Math.max(0.4, this.safePitchScale())
      duck.linearRampToValueAtTime(0.38, t + 0.045)
      duck.setTargetAtTime(1, t + swingSec * 0.5, 0.14)
    }
    this.playBuffer(buf, {
      gain,
      rate: 0.93 + Math.random() * 0.14,
      formantHz: 360 + Math.random() * 620,
      formantGainDb: (Math.random() - 0.5) * 6.4,
      formantQ: 1.2 + Math.random() * 0.7,
      pan: dir * panWidth,
      panEnd: -dir * panWidth,
      panDur: buf.duration * (0.76 + Math.random() * 0.14),
      reverb: kind === 'rush' || kind === 'heavy' ? 0.42 : 0.32,
      bus: 'weapon',
    })
  }

  /** Silky twin-Doppler Solaris Lightsaber figure-8 flourish spin */
  saberFlourish() {
    this.saberSwing('flourish', { panDir: Math.random() < 0.5 ? 1 : -1 })
  }

  /** Subtle organic Solaris Lightsaber Guard stance shift (breathy & understated even on rapid RMB taps!) */
  saberGuard(enter: boolean) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('saberGuard', 0.22)) return
    const sr = synthSr(this.ctx)
    const key = enter ? 'saber:grd1' : 'saber:grd0'
    this.playBuffer(
      this.pickVar(key, 3, (v) => synthSaberGuard(sr, enter, v)),
      {
        gain: enter ? 0.24 : 0.15,
        rate: 0.94 + Math.random() * 0.12,
        reverb: 0.2,
        bus: 'world',
      },
    )
  }

  /**
   * Iconic Solaris Lightsaber blaster / Marksman sniper bolt deflection!
   * 8 distinct physical archetypes + live formant variation + rapid-volley dynamic shaping!
   */
  saberDeflect(pos?: Vec, heavy = false, perfect = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const now = this.now()
    const sincePrev = now - this.saberDeflectLastTime
    this.saberDeflectStreak =
      sincePrev >= 0 && sincePrev < 0.36 ? Math.min(5, this.saberDeflectStreak + 1) : 0
    this.saberDeflectLastTime = now

    // Gentle rapid-volley attenuation & pitch contour so multi-shot bursts feel organic & non-fatiguing!
    const volleyScale = 1 - this.saberDeflectStreak * 0.032
    const key = `saber:def:${heavy ? 'h' : 'n'}:${perfect ? 'p' : 's'}`
    this.playBuffer(
      this.pickVar(key, 8, (v) => synthSaberDeflect(sr, heavy, perfect, v)),
      {
        gain:
          (perfect ? 0.88 : heavy ? 0.82 : 0.72) *
          volleyScale *
          (0.93 + Math.random() * 0.14) *
          Math.max(0.55, sp.atten),
        rate: 0.86 + Math.random() * 0.28,
        formantHz: 900 + Math.random() * 1900,
        formantGainDb: (Math.random() - 0.5) * 7.2,
        formantQ: 1.3 + Math.random() * 0.8,
        pan: sp.pan * 0.75 + (Math.random() - 0.5) * 0.12,
        airHz: sp.airHz,
        reverb: perfect || heavy ? 0.58 : 0.46,
        bus: 'weapon',
      },
    )
    if (heavy || perfect) this.triggerBlastDuck(perfect ? 0.38 : 0.24)
  }

  /** Material-aware Solaris Lightsaber plasma cleave & cauterization (5 varied variants + live formant variation) */
  saberCleave(pos?: Vec, kind: SaberCleaveKind = 'flesh') {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = `saber:clv:${kind}`
    const baseGain = kind === 'decap' ? 0.84 : kind === 'armor' ? 0.78 : kind === 'sever' ? 0.78 : 0.68
    this.playBuffer(
      this.pickVar(key, 5, (v) => synthSaberCleave(sr, kind, v)),
      {
        gain: baseGain * (0.93 + Math.random() * 0.14) * Math.max(0.5, sp.atten),
        rate: 0.9 + Math.random() * 0.2,
        formantHz: 650 + Math.random() * 1650,
        formantGainDb: (Math.random() - 0.5) * 6.5,
        pan: sp.pan,
        airHz: sp.airHz,
        reverb: kind === 'decap' || kind === 'armor' ? 0.5 : 0.38,
        bus: 'weapon',
      },
    )
    if (kind === 'decap') this.triggerBlastDuck(0.32)
  }

  /** Surface-aware Solaris Lightsaber carving burn on metal containers, concrete, or desert sand (4 variants) */
  saberEnvBurn(pos: Vec, surface: SurfaceType) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('saberEnv', 0.085)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = `saber:env:${surface}`
    this.playBuffer(
      this.pickVar(key, 4, (v) => synthSaberEnvBurn(sr, surface, v)),
      {
        gain:
          (surface === 'metal' ? 0.62 : surface === 'concrete' ? 0.52 : 0.44) *
          (0.92 + Math.random() * 0.16) *
          Math.max(0.45, sp.atten),
        rate: 0.9 + Math.random() * 0.2,
        formantHz: 850 + Math.random() * 1500,
        formantGainDb: (Math.random() - 0.5) * 6.0,
        pan: sp.pan,
        airHz: sp.airHz,
        reverb: surface === 'metal' ? 0.44 : 0.3,
        bus: 'world',
      },
    )
  }

  /** Violent Solaris Lightsaber plasma clash / grenade intercept discharge */
  saberClash(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    this.playBuffer(
      this.pickVar('saber:clash', 4, (v) => synthSaberClash(sr, v)),
      {
        gain: 0.76 * Math.max(0.48, sp.atten),
        rate: 0.91 + Math.random() * 0.18,
        formantHz: 750 + Math.random() * 1400,
        formantGainDb: (Math.random() - 0.5) * 5.5,
        pan: sp.pan,
        airHz: sp.airHz,
        reverb: 0.46,
        bus: 'weapon',
      },
    )
  }

  bladeSlash(isKatana: boolean, rush = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const key = isKatana ? 'kat:sw' : 'bld:sw'
    this.playBuffer(
      this.pickVar(key, 2, (v) => synthBladeSlash(sr, isKatana, v)),
      {
        gain: rush ? 0.58 : 0.46,
        rate: (rush ? 1.08 : 0.98) + (Math.random() - 0.5) * 0.08,
        reverb: 0.22,
        bus: 'world',
      },
    )
  }

  bladeDeflect(pos?: Vec, isKatana = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get(isKatana ? 'kat:def' : 'bld:def', () => synthBladeDeflect(sr, isKatana))
    this.playBuffer(buf, {
      gain: 0.62 * Math.max(0.5, sp.atten),
      rate: 0.96 + Math.random() * 0.08,
      pan: sp.pan,
      reverb: 0.36,
      bus: 'weapon',
    })
  }

  breacherPunch(rush = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get('br:punch', () => synthBreacher(sr, false))
    this.playBuffer(buf, {
      gain: rush ? 0.82 : 0.68,
      rate: rush ? 0.94 : 1.0,
      reverb: 0.42,
      bus: 'weapon',
    })
  }

  seismicSlam() {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get('br:slam', () => synthBreacher(sr, true))
    this.playBuffer(buf, { gain: 0.94, reverb: 0.82, bus: 'weapon' })
    this.triggerBlastDuck(0.75)
  }

  arcCast() {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get('arc:cast', () => synthArc(sr, 'cast'))
    this.playBuffer(buf, {
      gain: 0.58,
      rate: 0.95 + Math.random() * 0.1,
      reverb: 0.38,
      bus: 'weapon',
    })
  }

  arcImpact(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('arc:imp', () => synthArc(sr, 'impact'))
    this.playBuffer(buf, {
      gain: 0.72 * Math.max(0.35, sp.atten),
      rate: 0.94 + Math.random() * 0.12,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: Math.min(0.85, sp.reverb * 0.8),
      bus: 'weapon',
    })
  }

  arcNova() {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get('arc:nova', () => synthArc(sr, 'nova'))
    this.playBuffer(buf, { gain: 0.92, reverb: 0.86, bus: 'weapon' })
    this.triggerBlastDuck(0.72)
  }

  // ==========================================================================
  // TACTICAL COMMS, LASER OPTICS, BULLET TIME & UI CUES
  // ==========================================================================

  /** LD-9 Valkyrie SOFLAM target-designation lock confirm */
  airstrikeLock(nova?: boolean, mega = true) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get('as:lock', () => synthDesignatorLock(sr))
    this.playBuffer(buf, { gain: 0.42, bus: 'ui', bulletTimePitch: false })
    // Stagger slot-0 airstrike / Nova drone assets across the flight window (1 buffer per tick)
    const isNova =
      nova !== undefined
        ? nova
        : this.lastStrikeOrdnance
          ? this.lastStrikeOrdnance === 'novastrike'
          : undefined
    if (isNova === true) {
      if (mega) {
        this.enqueueSlot0('novaDrone:orbit:1', 2, (v) => synthNovaDroneLaunch(sr, 'orbit', true, v))
        this.enqueueSlot0('novaDrone:player:1', 2, (v) => synthNovaDroneLaunch(sr, 'player', true, v))
        this.enqueueSlot0('novaMega', 2, (v) => synthNovaDetonation(sr, true, v))
      } else {
        this.enqueueSlot0('novaDrone:orbit:0', 2, (v) => synthNovaDroneLaunch(sr, 'orbit', false, v))
        this.enqueueSlot0('novaExp', 2, (v) => synthNovaDetonation(sr, false, v))
      }
    } else if (isNova === false) {
      this.enqueueSingle('as:jet', () => synthJetFlyover(sr))
      this.enqueueSlot0('as:whistle', 3, (v) => synthBombWhistle(sr, v))
      this.enqueueSlot('as:carpet', 3, 0, (v) => synthAirstrikeBlast(sr, false, v))
      this.enqueueSlot('as:carpet', 3, 1, (v) => synthAirstrikeBlast(sr, false, v))
      this.enqueueSlot('as:carpet', 3, 2, (v) => synthAirstrikeBlast(sr, false, v))
      this.enqueueSlot0('as:mega', 2, (v) => synthAirstrikeBlast(sr, true, v))
    } else {
      this.enqueueSingle('as:jet', () => synthJetFlyover(sr))
      this.enqueueSlot0('as:whistle', 3, (v) => synthBombWhistle(sr, v))
      this.enqueueSlot('as:carpet', 3, 0, (v) => synthAirstrikeBlast(sr, false, v))
      this.enqueueSlot('as:carpet', 3, 1, (v) => synthAirstrikeBlast(sr, false, v))
      this.enqueueSlot('as:carpet', 3, 2, (v) => synthAirstrikeBlast(sr, false, v))
      this.enqueueSlot0('as:mega', 2, (v) => synthAirstrikeBlast(sr, true, v))
      this.enqueueSlot0('novaDrone:orbit:1', 2, (v) => synthNovaDroneLaunch(sr, 'orbit', true, v))
      this.enqueueSlot0('novaDrone:player:1', 2, (v) => synthNovaDroneLaunch(sr, 'player', true, v))
      this.enqueueSlot0('novaMega', 2, (v) => synthNovaDetonation(sr, true, v))
    }
  }

  /** Orbital tactical HE Strike Drone lock confirm + tactical prewarm (orbital dive + HE blast) */
  heDroneLock() {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get('as:lock', () => synthDesignatorLock(sr))
    this.playBuffer(buf, { gain: 0.42, bus: 'ui', bulletTimePitch: false })
    this.enqueueSlot0('novaDrone:orbit:0', 2, (v) => synthNovaDroneLaunch(sr, 'orbit', false, v))
    this.enqueueSlot0('heExp', 2, (v) => synthHeGrenadeBlast(sr, v))
  }

  /** Encrypted VHF CAS flight radio confirm ('inbound' / 'splash') */
  airstrikeRadio(stage: 'inbound' | 'splash') {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get(`as:rad:${stage}`, () => synthAirstrikeRadio(sr, stage))
    this.playBuffer(buf, { gain: 0.34, bus: 'ui', bulletTimePitch: false })
  }

  /** Aegis Orbital Drop Pod atmospheric re-entry & retro-thruster burn (spatialized, Bullet Time scaled!) */
  dropPodEntry(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('pod:entry', 0.08)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('pod:entry', 2, (v) => synthDropPodEntry(sr, v))
    this.playBuffer(buf, {
      gain: 0.72 * Math.max(0.42, sp.atten),
      rate: 0.95 + Math.random() * 0.1,
      pan: sp.pan * 0.78,
      airHz: Math.max(5200, sp.airHz),
      reverb: 0.62,
      bus: 'weapon',
    })
  }

  /** Armored Orbital Drop Pod touchdown slam into sand/concrete */
  dropPodSlam(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('pod:slam', 0.055)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('pod:slam', 2, (v) => synthDropPodSlam(sr, v))
    this.playBuffer(buf, {
      gain: 0.94 * Math.max(0.48, sp.atten),
      rate: 0.94 + Math.random() * 0.12,
      delay: Math.min(0.14, sp.delay),
      pan: sp.pan * 0.8,
      airHz: Math.max(5600, sp.airHz),
      reverb: Math.min(0.86, Math.max(0.48, sp.reverb * 0.9)),
      bus: 'weapon',
    })
    if (sp.atten > 0.35) this.triggerBlastDuck(0.42 * sp.atten)
  }

  /** Explosive bolt pop + pressurized pneumatic drop-pod split-door opening & cryo-steam vent */
  dropPodHatch(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('pod:hatch', 0.06)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('pod:hatch', () => synthDropPodHatch(sr))
    this.playBuffer(buf, {
      gain: 0.64 * Math.max(0.32, sp.atten),
      rate: 0.96 + Math.random() * 0.08,
      delay: Math.min(0.12, sp.delay),
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: 0.34,
      bus: 'world',
    })
  }

  /** Upper stealth capsule magnetic unlatch + thruster spool-up + sub-orbital boost-back roar */
  dropPodBoostBack(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('pod:boost', 0.09)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('pod:boost', 2, (v) => synthDropPodBoostBack(sr, v))
    this.playBuffer(buf, {
      gain: 0.78 * Math.max(0.38, sp.atten),
      rate: 0.95 + Math.random() * 0.1,
      delay: Math.min(0.12, sp.delay),
      pan: sp.pan * 0.8,
      airHz: Math.max(5200, sp.airHz),
      reverb: 0.64,
      bus: 'weapon',
    })
  }

  /** Lower tactical plinth emitter pylon rise + hard-light ballistic barrier activation hum */
  dropPodShieldDeploy(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('pod:shield', 0.08)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('pod:shield', () => synthDropPodShieldDeploy(sr))
    this.playBuffer(buf, {
      gain: 0.56 * Math.max(0.28, sp.atten),
      rate: 0.96 + Math.random() * 0.08,
      delay: Math.min(0.1, sp.delay),
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: 0.32,
      bus: 'world',
    })
  }

  /** Reactive Aegis Hard-Light Energy Shield ballistic deflection ping */
  dropPodShieldHit(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('pod:shieldHit', 0.045)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('pod:shieldHit', () => synthDropPodShieldHit(sr))
    this.playBuffer(buf, {
      gain: 0.52 * Math.max(0.22, sp.atten),
      rate: 0.92 + Math.random() * 0.16,
      delay: Math.min(0.08, sp.delay),
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: 0.24,
      bus: 'world',
    })
  }

  /** Aegis IP-Denial Nanite Reclamation dissolve shimmer */
  dropPodReclaim(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('pod:reclaim', 0.12)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('pod:reclaim', () => synthDropPodReclaim(sr))
    this.playBuffer(buf, {
      gain: 0.5 * Math.max(0.24, sp.atten),
      rate: 0.96 + Math.random() * 0.08,
      delay: Math.min(0.1, sp.delay),
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: 0.38,
      bus: 'world',
    })
  }

  /** Orbital Fab-Pod petal unfold, anti-grav spire ascension & holographic CAD blueprint lock-on */
  fabSpireDeploy(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('fab:deploy', 0.15)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('fab:deploy', () => synthFabSpireDeploy(sr))
    this.playBuffer(buf, {
      gain: 0.62 * Math.max(0.28, sp.atten),
      rate: 0.97 + Math.random() * 0.06,
      delay: Math.min(0.12, sp.delay),
      pan: sp.pan * 0.82,
      airHz: Math.max(4800, sp.airHz),
      reverb: 0.46,
      bus: 'world',
    })
  }

  /** Escalating crystalline Omnimatter 3D-printing weave pulse (pitch rises subtly with rebuild progress!) */
  naniteWeavePulse(pos: Vec, progress = 0.5) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('fab:weave', 0.45)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    if (sp.atten < 0.08) return
    const buf = this.pickVar('fab:weave', 2, (v) => synthNaniteWeavePulse(sr, v))
    const pClamped = Math.max(0, Math.min(1, progress))
    this.playBuffer(buf, {
      gain: 0.34 * sp.atten,
      rate: 0.88 + pClamped * 0.34 + (Math.random() - 0.5) * 0.04,
      delay: Math.min(0.12, sp.delay),
      pan: sp.pan * 0.85,
      airHz: Math.max(4200, sp.airHz),
      reverb: 0.42,
      bus: 'world',
    })
  }

  /** Omnimatter Base Reconstruction structural molecular lock-in boom & harmonic chord */
  fabComplete(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('fab:complete', 0.15)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('fab:complete', () => synthFabComplete(sr))
    this.playBuffer(buf, {
      gain: 0.78 * Math.max(0.36, sp.atten),
      rate: 0.98 + Math.random() * 0.04,
      delay: Math.min(0.12, sp.delay),
      pan: sp.pan * 0.76,
      airHz: Math.max(5400, sp.airHz),
      reverb: 0.56,
      bus: 'weapon',
    })
  }

  /** Omnimatter Hover-Speeder (VX-Skiff) materialize chime, repulsor hop & plasma boost ignition */
  speederCue(kind: 'summon' | 'hop' | 'boost') {
    if (!this.ready()) return
    if (kind === 'summon') {
      this.playRawPulse(220, 680, 0.24, 0.09, 0)
      this.playRawPulse(440, 1020, 0.28, 0.065, 0.08)
    } else if (kind === 'hop') {
      this.playRawPulse(135, 48, 0.22, 0.13, 0)
      this.playRawPulse(310, 640, 0.14, 0.05, 0.02)
    } else {
      this.playRawPulse(140, 420, 0.26, 0.09, 0)
      this.playRawPulse(280, 760, 0.22, 0.055, 0.05)
    }
  }

  /** Heavy Armored QRF Gunship twin-rotor pass / hover / egress audio */
  qrfGunshipAudio(stage: 'approach' | 'hover' | 'egress', pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get(`qrf:helo:${stage}`, () => synthQrfGunshipPass(sr, stage))
    this.playBuffer(buf, {
      gain: (stage === 'hover' ? 0.78 : 0.72) * Math.max(0.44, sp.atten),
      rate: 0.97 + Math.random() * 0.06,
      pan: sp.pan * 0.75,
      airHz: Math.max(4800, sp.airHz),
      reverb: 0.66,
      bus: 'world',
    })
  }

  /** Crimson QRF signal flare launch pop & burn hiss */
  qrfFlarePop(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('qrf:flare', () => synthQrfFlare(sr))
    this.playBuffer(buf, {
      gain: 0.68 * Math.max(0.42, sp.atten),
      rate: 0.96 + Math.random() * 0.08,
      pan: sp.pan,
      airHz: Math.max(5400, sp.airHz),
      reverb: 0.42,
      bus: 'world',
    })
  }

  /** True-stereo supersonic low-altitude twin-jet flyover (scales dramatically in Bullet Time!) */
  airstrikeJetPass() {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get('as:jet', () => synthJetFlyover(sr))
    this.playBuffer(buf, {
      gain: 0.92,
      rate: 0.97 + Math.random() * 0.06,
      reverb: 0.56,
      bus: 'weapon',
    })
  }

  /** Descending aerodynamic JDAM bomb whistle */
  airstrikeBombWhistle(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('as:whistle', 3, (v) => synthBombWhistle(sr, v))
    this.playBuffer(buf, {
      gain: 0.48 * Math.max(0.45, sp.atten),
      rate: 0.94 + Math.random() * 0.12,
      pan: sp.pan * 0.8,
      airHz: Math.max(4200, sp.airHz),
      reverb: 0.38,
      bus: 'world',
    })
  }

  /** Colossal bunker-buster / carpet air strike detonation with desert canyon thunder & ear-pressure duck */
  airstrikeBlast(pos: Vec, mega: boolean) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    // Authentic light-before-thunder acoustic arrival delay (capped at 0.24s so blasts stay punchy from the 62m overlook!)
    const acousticDelay = Math.min(0.24, sp.delay)
    const distAtten = Math.max(mega ? 0.78 : 0.56, sp.atten)
    const buf = this.pickVar(mega ? 'as:mega' : 'as:carpet', mega ? 2 : 3, (v) =>
      synthAirstrikeBlast(sr, mega, v),
    )
    this.playBuffer(buf, {
      gain: (mega ? 1.18 : 0.92) * distAtten,
      rate: (mega ? 0.94 : 0.96) + Math.random() * 0.08,
      delay: acousticDelay,
      pan: sp.pan * 0.72,
      airHz: Math.max(mega ? 8500 : 5800, sp.airHz),
      reverb: mega ? 0.92 : 0.78,
      bus: 'weapon',
    })
    this.triggerBlastDuck(mega ? 0.95 : 0.65, acousticDelay)
  }

  /** Authentic military VHF radio squelch + encrypted comms chirp */
  radioChirp(kind: RadioEvent) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('radio', 0.35)) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get(`rad:${kind}`, () => synthRadioChirp(sr, kind))
    this.playBuffer(buf, {
      gain: 0.24,
      rate: 0.98 + Math.random() * 0.04,
      bus: 'ui',
      bulletTimePitch: false,
    })
  }

  /** Crisp tactical laser-warning receiver pulse when a Marksman locks onto you */
  laserWarning(progress: number, pos?: Vec) {
    if (!this.ready()) return
    const sp = this.spatial(pos)
    const p = Math.max(0, Math.min(1, progress))
    const f = 880 + p * 840
    const g = 0.075 + p * 0.06
    this.toneLayer({
      type: 'triangle',
      f0: f,
      f1: f * 1.06,
      dur: 0.055,
      gain: g,
      pan: sp.pan * 0.65,
      raw: true,
    })
    this.toneLayer({
      type: 'sine',
      f0: f * 2,
      f1: f * 2.12,
      dur: 0.035,
      gain: g * 0.32,
      delay: 0.012,
      pan: sp.pan * 0.65,
      raw: true,
    })
  }

  /** Iconic cinematic Bullet Time enter/exit time-dilation shift */
  bulletTimeShift(entering: boolean) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get(entering ? 'bt:in' : 'bt:out', () => synthBulletTimeShift(sr, entering))
    this.playBuffer(buf, {
      gain: entering ? 0.66 : 0.48,
      bus: 'ui',
      bulletTimePitch: false,
    })
  }

  /** Grounded tactical HUD/comms/mission toggle cues */
  ammoSwitch(mode: AmmoModeId) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const buf = this.bank.get(`ammoSwitch:${mode}`, () => synthAmmoSwitch(sr, mode))
    this.playBuffer(buf, {
      gain: 0.56,
      rate: 0.98 + Math.random() * 0.04,
      pan: 0.08,
      bus: 'ui',
      bulletTimePitch: false,
    })
    // Stagger prewarm of variant 0 DSP buffers during the 0.32s mode-switch animation (1 buffer per tick)
    if (mode === 'ap') {
      this.enqueueSlot0('gun:vx07_ap', 4, (v) => synthVX07AP(sr, v))
    } else if (mode === 'bolter') {
      this.enqueueSlot0('gun:bolter', 3, (v) => synthBolterShot(sr, v))
      this.enqueueSlot0('bolter:exp', 3, (v) => synthBolterExplode(sr, v))
    } else if (mode === 'cryo') {
      this.enqueueSlot0('gun:cryo', 4, (v) => synthCryoShot(sr, v))
      this.enqueueSlot0('cryo:freeze', 2, (v) => synthCryoFreeze(sr, v))
      this.enqueueSlot0('cryo:shatter', 2, (v) => synthCryoShatter(sr, true, v))
      this.enqueueSlot0('cryo:chip', 2, (v) => synthCryoShatter(sr, false, v))
    } else if (mode === 'singularity') {
      this.enqueueSlot0('gun:singularity', 2, (v) => synthSingularityShot(sr, v))
      this.enqueueSingle('sing:pulse', () => synthSingularityPulse(sr))
      this.enqueueSlot0('sing:collapse', 2, (v) => synthSingularityCollapse(sr, v))
    } else if (mode === 'dragons_breath') {
      this.enqueueSlot0('gun:dragons_breath', 3, (v) => synthDragonsBreath(sr, v))
    } else if (mode === 'breacher') {
      this.enqueueSlot0('gun:breacher_slug', 3, (v) => synthBreacherSlug(sr, v))
    } else if (mode === 'disintegrator') {
      this.enqueueSlot0('gun:disintegrator', 3, (v) => synthDisintegrator(sr, v))
      this.enqueueSlot0('disint:dissolve', 2, (v) => synthDisintegrateDissolve(sr, v))
    } else if (mode === 'saw_diag' || mode === 'saw_vert') {
      this.enqueueSlot0('gun:m77', 3, (v) => synthM77Sawblade(sr, v))
    }
  }

  sawRicochet(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('sawRic', 0.03)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('saw:ric', 3, (v) => synthSawRicochet(sr, v))
    this.playBuffer(buf, {
      gain: Math.min(0.92, 0.84 * sp.atten),
      rate: 0.94 + Math.random() * 0.14,
      delay: sp.delay,
      pan: sp.pan,
      airHz: Math.max(6800, sp.airHz),
      reverb: Math.max(0.28, sp.reverb * 0.72),
      bus: 'world',
    })
  }

  sawBisect(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('sawBisect', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('saw:bisect', 2, (v) => synthSawBisect(sr, v))
    this.playBuffer(buf, {
      gain: Math.min(1.06, 0.98 * sp.atten),
      rate: 0.96 + Math.random() * 0.08,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: Math.max(0.32, sp.reverb * 0.75),
      bus: 'weapon',
    })
    if (sp.atten > 0.3) this.triggerBlastDuck(0.42 * sp.atten)
  }

  breacherCarve(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('brCarve', 0.05)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('concreteCrumble', 2, (v) => synthConcreteCrumble(sr, true, v))
    this.playBuffer(buf, {
      gain: Math.min(1.04, 0.94 * sp.atten),
      rate: 0.86 + Math.random() * 0.12,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: Math.max(0.38, sp.reverb * 0.84),
      bus: 'world',
    })
  }

  disintegrateDissolve(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('disintDis', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('disint:dissolve', 2, (v) => synthDisintegrateDissolve(sr, v))
    this.playBuffer(buf, {
      gain: Math.min(0.96, 0.88 * sp.atten),
      rate: 0.95 + Math.random() * 0.1,
      delay: sp.delay,
      pan: sp.pan,
      airHz: Math.max(6400, sp.airHz),
      reverb: Math.max(0.36, sp.reverb * 0.82),
      bus: 'world',
    })
  }

  bolterExplode(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('bolterExp', 0.014)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('bolter:exp', 3, (v) => synthBolterExplode(sr, v))
    this.playBuffer(buf, {
      gain: Math.min(1.06, 0.98 * sp.atten),
      rate: 0.96 + Math.random() * 0.08,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: Math.max(0.42, sp.reverb * 0.9),
      bus: 'weapon',
    })
    if (sp.atten > 0.35) this.triggerBlastDuck(0.52 * sp.atten)
  }

  cryoFreeze(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('cryo:freeze', 2, (v) => synthCryoFreeze(sr, v))
    // Distance floor keeps flash-freeze feedback visceral & unmistakable even from long K-50 sniper range
    const atten = Math.max(0.46, sp.atten)
    this.playBuffer(buf, {
      gain: Math.min(0.98, 0.92 * atten),
      rate: 0.97 + Math.random() * 0.06,
      delay: Math.max(0.022, sp.delay),
      pan: sp.pan,
      airHz: Math.max(6200, sp.airHz),
      reverb: Math.max(0.36, sp.reverb * 0.78),
      bus: 'world',
    })
  }

  cryoShatter(pos: Vec, fullShatter = true) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(fullShatter ? 'cryo:shat:1' : 'cryo:shat:0', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const key = fullShatter ? 'cryo:shatter' : 'cryo:chip'
    const buf = this.pickVar(key, 2, (v) => synthCryoShatter(sr, fullShatter, v))
    const atten = Math.max(fullShatter ? 0.44 : 0.28, sp.atten)
    this.playBuffer(buf, {
      gain: Math.min(1.02, (fullShatter ? 0.96 : 0.68) * atten),
      rate: 0.96 + Math.random() * 0.08,
      delay: sp.delay,
      pan: sp.pan,
      airHz: Math.max(6400, sp.airHz),
      reverb: Math.max(fullShatter ? 0.34 : 0.24, sp.reverb * 0.74),
      bus: 'world',
    })
    if (fullShatter && sp.dist < 14) {
      this.triggerBlastDuck(0.32 * Math.max(0.35, sp.atten), sp.delay)
    }
  }

  singularityPulse(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('singPulse', 0.36)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.bank.get('sing:pulse', () => synthSingularityPulse(sr))
    this.playBuffer(buf, {
      gain: Math.min(0.76, 0.64 * sp.atten),
      rate: 0.94 + Math.random() * 0.12,
      delay: sp.delay,
      pan: sp.pan,
      reverb: Math.max(0.35, sp.reverb * 0.8),
      bus: 'world',
    })
  }

  singularityCollapse(pos: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('singCollapse', 0.04)) return
    const sr = synthSr(this.ctx)
    const sp = this.spatial(pos)
    const buf = this.pickVar('sing:collapse', 2, (v) => synthSingularityCollapse(sr, v))
    this.playBuffer(buf, {
      gain: Math.min(1.12, 1.06 * sp.atten),
      rate: 0.96 + Math.random() * 0.08,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: Math.max(0.55, sp.reverb * 0.95),
      bus: 'weapon',
    })
    if (sp.atten > 0.25) this.triggerBlastDuck(0.74 * sp.atten)
  }

  uiCue(
    kind:
      | 'combatLive'
      | 'combatOff'
      | 'archetype'
      | 'sectorSwap'
      | 'uplinkStart'
      | 'uplinkTick'
      | 'spotted'
      | 'alarm'
      | 'objectiveDone'
      | 'missionComplete'
      | 'vipBreakout'
      | 'vipEvacTick'
      | 'missionFailed'
      | 'smokePop'
      | 'reinforceCall'
      | 'qrfInbound'
      | 'qrfIntercepted',
  ) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = synthSr(this.ctx)
    if (kind === 'reinforceCall') {
      // Crisp encrypted orbital uplink confirm + prewarm drop-pod buffers
      this.toneLayer({ type: 'triangle', f0: 540, f1: 810, dur: 0.09, gain: 0.085, raw: true })
      this.toneLayer({ type: 'sine', f0: 810, f1: 1215, dur: 0.14, gain: 0.085, delay: 0.08, raw: true })
      this.enqueueSlot0('pod:entry', 2, (v) => synthDropPodEntry(sr, v))
      this.enqueueSlot0('pod:slam', 2, (v) => synthDropPodSlam(sr, v))
      this.enqueueSingle('pod:hatch', () => synthDropPodHatch(sr))
      this.enqueueSlot0('pod:boost', 2, (v) => synthDropPodBoostBack(sr, v))
      this.enqueueSingle('pod:shield', () => synthDropPodShieldDeploy(sr))
      this.enqueueSingle('pod:shieldHit', () => synthDropPodShieldHit(sr))
      this.enqueueSingle('pod:reclaim', () => synthDropPodReclaim(sr))
    } else if (kind === 'qrfInbound') {
      this.toneLayer({ type: 'sawtooth', f0: 520, f1: 370, dur: 0.18, gain: 0.09, raw: true })
      this.toneLayer({ type: 'sawtooth', f0: 520, f1: 370, dur: 0.18, gain: 0.085, delay: 0.22, raw: true })
      this.enqueueSingle('qrf:helo:approach', () => synthQrfGunshipPass(sr, 'approach'))
      this.enqueueSingle('qrf:helo:hover', () => synthQrfGunshipPass(sr, 'hover'))
      this.enqueueSingle('qrf:helo:egress', () => synthQrfGunshipPass(sr, 'egress'))
    } else if (kind === 'qrfIntercepted') {
      this.toneLayer({ type: 'triangle', f0: 740, f1: 1110, dur: 0.11, gain: 0.085, raw: true })
      this.toneLayer({ type: 'sine', f0: 1110, f1: 1480, dur: 0.18, gain: 0.08, delay: 0.09, raw: true })
    } else if (kind === 'smokePop') {
      if (!this.canPlay('smokePop', 0.45)) return
      // Pressurized tactical smoke canister pop + hiss
      this.toneLayer({ type: 'triangle', f0: 210, f1: 72, dur: 0.085, gain: 0.11, raw: true })
      this.toneLayer({ type: 'sawtooth', f0: 1450, f1: 760, dur: 0.34, gain: 0.042, delay: 0.03, raw: true })
      this.toneLayer({ type: 'sine', f0: 2400, f1: 1120, dur: 0.42, gain: 0.03, delay: 0.05, raw: true })
    } else if (kind === 'combatLive') {
      const buf = this.bank.get('rad:contact', () => synthRadioChirp(sr, 'contact'))
      this.playBuffer(buf, { gain: 0.24, rate: 1.12, bus: 'ui', bulletTimePitch: false })
    } else if (kind === 'combatOff') {
      const buf = this.bank.get('rad:reload', () => synthRadioChirp(sr, 'reload'))
      this.playBuffer(buf, { gain: 0.2, rate: 0.86, bus: 'ui', bulletTimePitch: false })
    } else if (kind === 'sectorSwap') {
      this.toneLayer({ type: 'triangle', f0: 320, f1: 640, dur: 0.14, gain: 0.08, raw: true })
      this.toneLayer({ type: 'sine', f0: 640, f1: 960, dur: 0.12, gain: 0.065, delay: 0.08, raw: true })
    } else if (kind === 'uplinkStart') {
      this.toneLayer({ type: 'sawtooth', f0: 520, f1: 1180, dur: 0.11, gain: 0.06, raw: true })
      this.toneLayer({ type: 'triangle', f0: 880, f1: 1320, dur: 0.14, gain: 0.075, delay: 0.09, raw: true })
      this.toneLayer({ type: 'sine', f0: 1320, f1: 1320, dur: 0.12, gain: 0.06, delay: 0.19, raw: true })
    } else if (kind === 'uplinkTick') {
      this.toneLayer({ type: 'triangle', f0: 1120, f1: 1460, dur: 0.045, gain: 0.042, raw: true })
    } else if (kind === 'spotted') {
      if (!this.canPlay('spotted', 0.45)) return
      this.toneLayer({ type: 'sawtooth', f0: 620, f1: 420, dur: 0.16, gain: 0.085, raw: true })
      this.toneLayer({ type: 'triangle', f0: 1240, f1: 980, dur: 0.11, gain: 0.06, delay: 0.02, raw: true })
    } else if (kind === 'alarm') {
      if (!this.canPlay('alarm', 0.8)) return
      this.toneLayer({ type: 'sawtooth', f0: 440, f1: 290, dur: 0.24, gain: 0.09, raw: true })
      this.toneLayer({ type: 'sawtooth', f0: 440, f1: 290, dur: 0.24, gain: 0.08, delay: 0.28, raw: true })
      const buf = this.bank.get('rad:contact', () => synthRadioChirp(sr, 'contact'))
      this.playBuffer(buf, { gain: 0.22, rate: 1.04, bus: 'ui', bulletTimePitch: false })
    } else if (kind === 'vipBreakout') {
      if (!this.canPlay('vipBreakout', 0.6)) return
      this.toneLayer({ type: 'sawtooth', f0: 540, f1: 820, dur: 0.14, gain: 0.085, raw: true })
      this.toneLayer({ type: 'sawtooth', f0: 820, f1: 580, dur: 0.16, gain: 0.085, delay: 0.15, raw: true })
      this.toneLayer({ type: 'triangle', f0: 1080, f1: 860, dur: 0.14, gain: 0.07, delay: 0.32, raw: true })
    } else if (kind === 'vipEvacTick') {
      if (!this.canPlay('vipEvacTick', 0.35)) return
      this.toneLayer({ type: 'sawtooth', f0: 940, f1: 720, dur: 0.075, gain: 0.068, raw: true })
      this.toneLayer({
        type: 'triangle',
        f0: 1420,
        f1: 1180,
        dur: 0.055,
        gain: 0.048,
        delay: 0.03,
        raw: true,
      })
    } else if (kind === 'missionFailed') {
      this.toneLayer({ type: 'sawtooth', f0: 360, f1: 290, dur: 0.22, gain: 0.085, raw: true })
      this.toneLayer({ type: 'sawtooth', f0: 290, f1: 220, dur: 0.26, gain: 0.085, delay: 0.2, raw: true })
      this.toneLayer({ type: 'triangle', f0: 220, f1: 148, dur: 0.42, gain: 0.095, delay: 0.42, raw: true })
    } else if (kind === 'objectiveDone') {
      this.toneLayer({ type: 'triangle', f0: 587, f1: 587, dur: 0.11, gain: 0.08, raw: true })
      this.toneLayer({ type: 'triangle', f0: 880, f1: 880, dur: 0.16, gain: 0.085, delay: 0.09, raw: true })
      this.toneLayer({ type: 'sine', f0: 1174, f1: 1174, dur: 0.24, gain: 0.075, delay: 0.18, raw: true })
    } else if (kind === 'missionComplete') {
      this.toneLayer({ type: 'triangle', f0: 523, f1: 523, dur: 0.14, gain: 0.085, raw: true })
      this.toneLayer({ type: 'triangle', f0: 659, f1: 659, dur: 0.14, gain: 0.085, delay: 0.1, raw: true })
      this.toneLayer({ type: 'triangle', f0: 784, f1: 784, dur: 0.16, gain: 0.09, delay: 0.2, raw: true })
      this.toneLayer({ type: 'sine', f0: 1046, f1: 1046, dur: 0.38, gain: 0.095, delay: 0.3, raw: true })
    } else {
      const buf = this.bank.get('ads:1', () => synthAdsRustle(sr, true))
      this.playBuffer(buf, { gain: 0.2, rate: 1.08, bus: 'ui', bulletTimePitch: false })
      this.toneLayer({ type: 'triangle', f0: 660, f1: 880, dur: 0.085, gain: 0.075, raw: true })
    }
  }
}
