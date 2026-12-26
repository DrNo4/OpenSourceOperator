import type { Vec } from './art'
import type { ArchetypeId, SignatureKit } from './archetypes'
import type { RadioEvent } from './ai'
import type { FirearmId } from './weapons'
import {
  buildDesertAmbienceBuffer,
  buildDesertRangeIR,
  synthAdsRustle,
  synthArc,
  synthBladeDeflect,
  synthBladeSlash,
  synthBodyImpact,
  synthBodyThud,
  synthBreacher,
  synthBulletTimeShift,
  synthBulletWhiz,
  synthCasing,
  synthDash,
  synthDryFire,
  synthEnemyShot,
  synthEquipmentDrop,
  synthExplosion,
  synthFootstep,
  synthGrenadeBounce,
  synthGrenadePin,
  synthImpactArmor,
  synthImpactConcrete,
  synthImpactFlesh,
  synthImpactMetal,
  synthImpactSand,
  synthImpactThermal,
  synthK50,
  synthM90,
  synthPlayerHurt,
  synthPropFoley,
  synthRadioChirp,
  synthReloadFoley,
  synthSaberClash,
  synthSaberIgnite,
  synthSaberSwing,
  synthSG12Pump,
  synthSG12Shot,
  synthVX07,
  synthWeaponDraw,
  synthX4,
  toMonoBuffer,
} from './audioDsp'

export type SurfaceType = 'concrete' | 'sand' | 'metal'
export type ImpactSoundKind = SurfaceType | 'flesh' | 'armor' | 'armorBreak' | 'thermal'
export type ReloadStage = 'magOut' | 'magIn' | 'boltRack'
export type EnemyRoleAudio = 'rifleman' | 'recon' | 'heavy' | 'medic' | 'marksman' | 'grenadier'

const MAX_VOICES = 52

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

function makeWarmCurve(): Float32Array<ArrayBuffer> {
  const n = 512
  const curve = new Float32Array(new ArrayBuffer(n * 4))
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1
    // Gentle asymmetric analog tape/console warmth for weapon bus punch
    curve[i] = Math.tanh(x * 1.45 + 0.06 * x * x) / Math.tanh(1.51)
  }
  return curve
}

type SoundBank = {
  get: (key: string, synth: () => Float32Array) => AudioBuffer
  getVars: (key: string, count: number, synth: (v: number) => Float32Array) => AudioBuffer[]
}

function buildBank(ctx: BaseAudioContext): SoundBank {
  const single = new Map<string, AudioBuffer>()
  const multi = new Map<string, AudioBuffer[]>()
  return {
    get(key, synth) {
      let buf = single.get(key)
      if (!buf) {
        buf = toMonoBuffer(ctx, synth())
        single.set(key, buf)
      }
      return buf
    },
    getVars(key, count, synth) {
      let list = multi.get(key)
      if (!list) {
        list = Array.from({ length: count }, (_, i) => toMonoBuffer(ctx, synth(i)))
        multi.set(key, list)
      }
      return list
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

  // Continuous ambient desert breeze & Solaris plasma lightsaber hum nodes
  private windGain?: GainNode
  private windFilter?: BiquadFilterNode
  private saberGain?: GainNode
  private saberOsc1?: OscillatorNode
  private saberOsc2?: OscillatorNode
  private saberSub?: OscillatorNode
  private saberFilter?: BiquadFilterNode
  private saberSizzleGain?: GainNode
  private saberLfo?: OscillatorNode
  private heartbeatTimer = 0

  // Listener frame for 3D stereo panning, pinna shadowing & air-absorption distance rolloff
  private lx = 0
  private ly = 1.6
  private lz = 14.3
  private rx = 1
  private rz = 0

  // Polyphony & anti-spam state
  private activeVoices = 0
  private lastVariant = new Map<string, number>()
  private lastPlayed = new Map<string, number>()

  /**
   * Initialize the audio graph and pre-synthesized physical DSP sample bank.
   * Accepts an optional injected BaseAudioContext (e.g., OfflineAudioContext for rendering/testing).
   */
  start(injectedCtx?: BaseAudioContext) {
    if (this.unavailable && !injectedCtx) return
    if (!this.ctx || injectedCtx) {
      let c: BaseAudioContext
      if (injectedCtx) {
        c = injectedCtx
        this.offline = typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext
      } else {
        if (typeof AudioContext === 'undefined') {
          this.unavailable = true
          return
        }
        try {
          c = new AudioContext()
          this.offline = false
        } catch {
          this.unavailable = true
          return
        }
      }
      try {
        const sr = c.sampleRate
        const len = Math.floor(sr * 2)

        // Crisp white noise & warm Paul Kellet pink noise buffers (for utility cues + continuous plasma sizzle)
        const wb = c.createBuffer(1, len, sr)
        const wd = wb.getChannelData(0)
        for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1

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

        // --- MASTERING CHAIN: masterMix -> earDuck -> masterComp -> brickwallSoftLimiter -> masterGain -> dest ---
        const master = c.createGain()
        master.gain.value = this.volume

        const limiter = c.createWaveShaper()
        limiter.curve = makeSoftClipCurve(1.45, 0.985)
        limiter.oversample = '2x'

        const masterComp = c.createDynamicsCompressor()
        masterComp.threshold.value = -8.5
        masterComp.knee.value = 12
        masterComp.ratio.value = 5.5
        masterComp.attack.value = 0.0025
        masterComp.release.value = 0.14

        const earDuck = c.createGain()
        earDuck.gain.value = 1

        earDuck.connect(masterComp).connect(limiter).connect(master).connect(c.destination)

        // Bullet Time dynamic lowpass filter sits on the world mix (UI/comms bypass it cleanly!)
        const btFilter = c.createBiquadFilter()
        btFilter.type = 'lowpass'
        btFilter.frequency.value = 20000
        btFilter.Q.value = 0.72
        btFilter.connect(earDuck)

        const uiBus = c.createGain()
        uiBus.gain.value = 1
        uiBus.connect(earDuck)

        // Weapon Transient Bus: analog warmth + 11ms-attack punch compressor (preserves supersonic crack!)
        const weaponBus = c.createGain()
        weaponBus.gain.value = 1
        const weaponSat = c.createWaveShaper()
        weaponSat.curve = makeWarmCurve()
        const weaponComp = c.createDynamicsCompressor()
        weaponComp.threshold.value = -13
        weaponComp.knee.value = 10
        weaponComp.ratio.value = 3.2
        weaponComp.attack.value = 0.011
        weaponComp.release.value = 0.11
        weaponBus.connect(weaponSat).connect(weaponComp).connect(btFilter)

        // World / Impact / Foley Bus
        const worldBus = c.createGain()
        worldBus.gain.value = 1
        worldBus.connect(btFilter)

        // True Stereo Outdoor Desert Canyon Slapback Reverb Bus (HPF removes low-end mud!)
        const reverbSend = c.createGain()
        reverbSend.gain.value = 0.42
        const reverbHp = c.createBiquadFilter()
        reverbHp.type = 'highpass'
        reverbHp.frequency.value = 125
        const convolver = c.createConvolver()
        convolver.buffer = buildDesertRangeIR(c)
        reverbSend.connect(reverbHp).connect(convolver).connect(btFilter)

        // Ambience Bus (ducks briefly under loud gunshots & blasts!)
        const ambientDuck = c.createGain()
        ambientDuck.gain.value = 1
        ambientDuck.connect(btFilter)

        this.ctx = c
        this.noise = wb
        this.pinkNoise = pb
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
        this.lastVariant.clear()
        this.lastPlayed.clear()
        this.bank = buildBank(c)

        if (!this.offline) {
          this.initContinuousBeds(c, wb, ambientDuck, btFilter)
        }
      } catch {
        this.unavailable = true
        return
      }
    }
    if (!this.offline && 'resume' in this.ctx) {
      ;(this.ctx as AudioContext).resume().catch(() => {})
    }
  }

  private ready(): boolean {
    const c = this.ctx
    if (!c || !this.bank || this.volume <= 0) return false
    return this.offline || c.state === 'running'
  }

  private now(): number {
    return (this.ctx?.currentTime ?? 0) + this.timeOffset
  }

  private canPlay(tag: string, minIntervalSec: number): boolean {
    const t = this.now()
    const prev = this.lastPlayed.get(tag)
    if (prev !== undefined && Math.abs(t - prev) < minIntervalSec) return false
    this.lastPlayed.set(tag, t)
    return true
  }

  private pickVariant(key: string, variants: readonly AudioBuffer[]): AudioBuffer {
    if (variants.length <= 1) return variants[0]
    const prev = this.lastVariant.get(key) ?? -1
    let idx = Math.floor(Math.random() * variants.length)
    if (idx === prev) idx = (idx + 1 + Math.floor(Math.random() * (variants.length - 1))) % variants.length
    this.lastVariant.set(key, idx)
    return variants[idx]
  }

  /** Brief click-free acoustic ear-ducking & ambience dip on colossal close blasts (.50 BMG, railgun, grenades) */
  private triggerBlastDuck(intensity: number, delay = 0) {
    const c = this.ctx
    if (!c || !this.ambientDuck || !this.earDuck) return
    const t = this.now() + delay
    const amt = Math.max(0, Math.min(1, intensity))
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

  private initContinuousBeds(
    c: BaseAudioContext,
    whiteNoise: AudioBuffer,
    ambDest: AudioNode,
    btDest: AudioNode,
  ) {
    // 1. Stereo organic arid desert breeze bed
    const windSrc = c.createBufferSource()
    windSrc.buffer = buildDesertAmbienceBuffer(c)
    windSrc.loop = true
    const windFilter = c.createBiquadFilter()
    windFilter.type = 'lowpass'
    windFilter.frequency.value = 680
    windFilter.Q.value = 0.75
    const windGain = c.createGain()
    windGain.gain.value = 0
    windSrc.connect(windFilter).connect(windGain).connect(ambDest)
    windSrc.start()
    this.windGain = windGain
    this.windFilter = windFilter

    // 2. Authentic Solaris plasma lightsaber continuous hum:
    // Detuned harmonic projector drone + sub warmth + 35 Hz emitter flutter LFO + sizzling plasma shimmer
    const o1 = c.createOscillator()
    o1.type = 'sawtooth'
    o1.frequency.value = 88
    const o2 = c.createOscillator()
    o2.type = 'triangle'
    o2.frequency.value = 176.8
    const oSub = c.createOscillator()
    oSub.type = 'sine'
    oSub.frequency.value = 44

    const sf = c.createBiquadFilter()
    sf.type = 'lowpass'
    sf.frequency.value = 340
    sf.Q.value = 2.6

    // Authentic 35 Hz subtle plasma emitter flutter AM
    const flutterGain = c.createGain()
    flutterGain.gain.value = 0.88
    const lfo = c.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = 35
    const lfoDepth = c.createGain()
    lfoDepth.gain.value = 0.12
    lfo.connect(lfoDepth).connect(flutterGain.gain)

    // Quiet sizzling plasma hiss bed
    const sizzleSrc = c.createBufferSource()
    sizzleSrc.buffer = whiteNoise
    sizzleSrc.loop = true
    const sizzleFilter = c.createBiquadFilter()
    sizzleFilter.type = 'bandpass'
    sizzleFilter.frequency.value = 3600
    sizzleFilter.Q.value = 1.6
    const sizzleGain = c.createGain()
    sizzleGain.gain.value = 0
    sizzleSrc.connect(sizzleFilter).connect(sizzleGain)

    const sg = c.createGain()
    sg.gain.value = 0
    const subMix = c.createGain()
    subMix.gain.value = 0.42
    o1.connect(sf)
    o2.connect(sf)
    oSub.connect(subMix).connect(sf)
    sf.connect(flutterGain).connect(sg)
    sizzleGain.connect(sg)
    sg.connect(btDest)

    o1.start()
    o2.start()
    oSub.start()
    lfo.start()
    sizzleSrc.start()

    this.saberOsc1 = o1
    this.saberOsc2 = o2
    this.saberSub = oSub
    this.saberFilter = sf
    this.saberSizzleGain = sizzleGain
    this.saberLfo = lfo
    this.saberGain = sg
  }

  setListener(pos: Vec, right: Vec) {
    this.lx = pos.x
    this.ly = pos.y
    this.lz = pos.z
    this.rx = right.x
    this.rz = right.z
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
    },
  ) {
    const c = this.ctx
    if (!c || (!this.offline && c.state !== 'running') || !this.master || !this.btFilter) return
    const now = this.now()
    const vol = opts.active ? this.volume : 0
    this.master.gain.setTargetAtTime(vol, now, 0.04)

    // Smooth cinematic Bullet Time hyper-focus lowpass filter sweep
    const bt = opts.bulletTimeBlend
    const targetCutoff = 20000 * Math.pow(760 / 20000, bt)
    this.btFilter.frequency.setTargetAtTime(targetCutoff, now, 0.05)

    // Arid desert breeze modulated organically with wind gusts (ducks gently during Bullet Time)
    if (this.windGain && this.windFilter) {
      const gust = 0.5 + 0.5 * Math.sin(opts.time * 0.34) * Math.cos(opts.time * 0.17 + 0.9)
      const windLevel = opts.active ? (0.022 + gust * 0.024) * (1 - bt * 0.6) : 0
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.2)
      this.windFilter.frequency.setTargetAtTime(420 + gust * 520, now, 0.24)
    }

    // Continuous Solaris Lightsaber plasma hum with dynamic motion/guard Doppler bend & plasma sizzle
    if (this.saberGain && this.saberOsc1 && this.saberOsc2 && this.saberSub && this.saberFilter) {
      const wantSaber = opts.active && opts.saberActive
      const energy = Math.min(1, opts.saberMotion * 0.78 + (opts.saberGuard ? 0.58 : 0))
      const humGain = wantSaber ? 0.046 + energy * 0.038 : 0
      const baseHz = (86 + energy * 20) * (0.72 + 0.28 * this.pitchScale)
      this.saberGain.gain.setTargetAtTime(humGain, now, wantSaber ? 0.055 : 0.04)
      this.saberOsc1.frequency.setTargetAtTime(baseHz, now, 0.045)
      this.saberOsc2.frequency.setTargetAtTime(baseHz * 2.012, now, 0.045)
      this.saberSub.frequency.setTargetAtTime(baseHz * 0.5, now, 0.05)
      this.saberFilter.frequency.setTargetAtTime(320 + energy * 560, now, 0.045)
      if (this.saberSizzleGain) {
        this.saberSizzleGain.gain.setTargetAtTime(wantSaber ? 0.16 + energy * 0.22 : 0, now, 0.05)
      }
      if (this.saberLfo) {
        this.saberLfo.frequency.setTargetAtTime(34 + energy * 16, now, 0.06)
      }
    }

    // Subtle deep Bullet Time focus heartbeat pulse (realistic double lub-dub)
    if (opts.active && bt > 0.45) {
      this.heartbeatTimer -= dt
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
    const c = this.ctx
    if (!c || (!this.offline && c.state !== 'running') || !this.uiBus) return
    const t = this.now() + delay
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(gain, t + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    const osc = c.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(f0, t)
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur)
    osc.connect(g).connect(this.uiBus)
    osc.onended = () => {
      osc.disconnect()
      g.disconnect()
    }
    osc.start(t)
    osc.stop(t + dur + 0.01)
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
    if (!pos) {
      return { pan: 0, atten: 1, airHz: 20000, hpHz: 20, delay: 0, reverb: 0.34, dist: 0 }
    }
    const dx = pos.x - this.lx
    const dy = pos.y - this.ly
    const dz = pos.z - this.lz
    const dist = Math.hypot(dx, dy, dz)
    if (dist < 0.45) {
      return { pan: 0, atten: 1, airHz: 20000, hpHz: 20, delay: 0, reverb: 0.3, dist }
    }
    const inv = 1 / dist
    const pan = Math.max(-0.92, Math.min(0.92, (dx * this.rx + dz * this.rz) * inv))
    // Derive listener forward vector (upright camera: forward = (rz, 0, -rx))
    const fwdDot = (dx * this.rz - dz * this.rx) * inv
    // Subtle pinna shadowing when a sound originates behind the player
    const rearShadow = fwdDot < 0 ? 1 + fwdDot * 0.28 : 1
    const atten = 1 / (1 + dist * 0.072 + dist * dist * 0.0014)
    const airHz = Math.max(1350, (19500 / (1 + dist * 0.14)) * rearShadow)
    const hpHz = Math.min(185, 22 + dist * 3.8)
    const delay = Math.min(0.085, dist / 343)
    const reverb = Math.min(0.95, 0.28 + dist * 0.026)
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
      airHz?: number
      hpHz?: number
      reverb?: number
      bus?: 'weapon' | 'world' | 'ui'
      bulletTimePitch?: boolean
    },
  ) {
    const c = this.ctx
    if (!c || !this.ready()) return
    if (!this.offline && this.activeVoices >= MAX_VOICES) return

    const bus = opts.bus ?? 'world'
    const dest = bus === 'weapon' ? this.weaponBus! : bus === 'ui' ? this.uiBus! : this.worldBus!
    const useBt = opts.bulletTimePitch ?? bus !== 'ui'
    const btRate = useBt ? this.pitchScale : 1
    const rate = Math.max(0.28, Math.min(2.2, (opts.rate ?? 1) * btRate))
    const t = this.now() + (opts.delay ?? 0)

    const src = c.createBufferSource()
    src.buffer = buffer
    src.playbackRate.setValueAtTime(rate, t)

    let chain: AudioNode = src
    const nodes: AudioNode[] = [src]

    // Distance air-absorption lowpass (skipped when wide open)
    const airHz = opts.airHz ?? 20000
    if (airHz < 17500) {
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(Math.max(400, airHz), t)
      lp.Q.value = 0.65
      chain.connect(lp)
      chain = lp
      nodes.push(lp)
    }

    // Distance proximity highpass (keeps distant explosions/shots tight and realistic)
    const hpHz = opts.hpHz ?? 20
    if (hpHz > 35) {
      const hp = c.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.setValueAtTime(hpHz, t)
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

    const pan = opts.pan ?? 0
    if (Math.abs(pan) > 0.015 && typeof c.createStereoPanner === 'function') {
      const pNode = c.createStereoPanner()
      pNode.pan.setValueAtTime(pan, t)
      chain.connect(pNode)
      chain = pNode
      nodes.push(pNode)
    }

    chain.connect(dest)

    const rev = opts.reverb ?? 0
    if (rev > 0.01 && this.reverbSend && bus !== 'ui') {
      const rSend = c.createGain()
      rSend.gain.setValueAtTime(rev, t)
      chain.connect(rSend)
      rSend.connect(this.reverbSend)
      nodes.push(rSend)
    }

    this.activeVoices++
    src.onended = () => {
      src.onended = null
      this.activeVoices = Math.max(0, this.activeVoices - 1)
      for (const n of nodes) {
        try {
          n.disconnect()
        } catch {}
      }
    }
    src.start(t)
  }

  private route(node: AudioNode, pan: number, reverbAmt: number, raw: boolean) {
    const c = this.ctx!
    const dest = raw ? this.uiBus! : this.worldBus!
    let out: AudioNode = node
    if (Math.abs(pan) > 0.02 && typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner()
      p.pan.value = pan
      node.connect(p)
      out = p
    }
    out.connect(dest)
    if (reverbAmt > 0.01 && this.reverbSend && !raw) {
      const send = c.createGain()
      send.gain.value = reverbAmt
      out.connect(send).connect(this.reverbSend)
      return () => {
        out.disconnect()
        send.disconnect()
      }
    }
    return () => {
      out.disconnect()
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
    if (!c || !this.ready()) return
    const buf = opts.pink ? this.pinkNoise : this.noise
    if (!buf) return
    const p = opts.raw ? 1 : this.pitchScale
    const dur = opts.raw ? opts.dur : opts.dur / Math.max(0.46, Math.sqrt(p))
    const t = this.now() + (opts.delay ?? 0)
    const src = c.createBufferSource()
    src.buffer = buf
    const offset = Math.random() * Math.max(0.1, buf.duration - dur - 0.05)

    const filter = c.createBiquadFilter()
    filter.type = opts.filterType
    filter.Q.value = opts.q ?? 0.9
    filter.frequency.setValueAtTime(Math.max(24, opts.f0 * p), t)
    filter.frequency.exponentialRampToValueAtTime(Math.max(24, opts.f1 * p), t + dur)

    const env = c.createGain()
    const atk = opts.attack ?? 0.002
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
    src.onended = () => {
      src.onended = null
      src.disconnect()
      filter.disconnect()
      shaper?.disconnect()
      env.disconnect()
      cleanupRoute()
    }
    src.start(t, offset, dur + 0.02)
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
    if (!c || !this.ready()) return
    const p = opts.raw ? 1 : this.pitchScale
    const dur = opts.raw ? opts.dur : opts.dur / Math.max(0.46, Math.sqrt(p))
    const t = this.now() + (opts.delay ?? 0)
    const osc = c.createOscillator()
    osc.type = opts.type ?? 'sine'
    osc.frequency.setValueAtTime(Math.max(18, opts.f0 * p), t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, opts.f1 * p), t + dur)

    const env = c.createGain()
    const atk = opts.attack ?? 0.002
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
    osc.onended = () => {
      osc.onended = null
      osc.disconnect()
      shaper?.disconnect()
      env.disconnect()
      cleanupRoute()
    }
    osc.start(t)
    osc.stop(t + dur + 0.015)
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
  gunshot(id: FirearmId, opts?: { ammoLeft?: number; magSize?: number }) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const jit = 0.975 + Math.random() * 0.05
    const variants =
      id === 'vx07'
        ? this.bank.getVars('gun:vx07', 4, (v) => synthVX07(sr, v))
        : id === 'k50'
          ? this.bank.getVars('gun:k50', 3, (v) => synthK50(sr, v))
          : id === 'sg12'
            ? this.bank.getVars('gun:sg12', 3, (v) => synthSG12Shot(sr, v))
            : id === 'm90'
              ? this.bank.getVars('gun:m90', 3, (v) => synthM90(sr, v))
              : this.bank.getVars('gun:x4', 4, (v) => synthX4(sr, v))
    const buf = this.pickVariant(`gun:${id}`, variants)

    if (id === 'vx07') {
      this.playBuffer(buf, { gain: 0.78, rate: jit, reverb: 0.56, bus: 'weapon' })
      this.triggerBlastDuck(0.32)
    } else if (id === 'k50') {
      this.playBuffer(buf, { gain: 0.96, rate: jit, reverb: 0.92, bus: 'weapon' })
      this.triggerBlastDuck(0.76)
    } else if (id === 'sg12') {
      this.playBuffer(buf, { gain: 0.9, rate: jit, reverb: 0.76, bus: 'weapon' })
      this.triggerBlastDuck(0.54)
      // Synced dry gunmetal two-stroke pump-action cycle matching view.ts pumpTimer
      const pumpDelay = 0.175 / Math.max(0.55, Math.sqrt(this.pitchScale))
      const pumpVars = this.bank.getVars('sg12:pump', 2, (v) => synthSG12Pump(sr, v))
      this.playBuffer(this.pickVariant('sg12:pump', pumpVars), {
        gain: 0.44,
        rate: 0.97 + Math.random() * 0.06,
        delay: pumpDelay,
        reverb: 0.14,
        bus: 'world',
      })
    } else if (id === 'm90') {
      this.playBuffer(buf, { gain: 0.95, rate: jit, reverb: 0.88, bus: 'weapon' })
      this.triggerBlastDuck(0.82)
    } else {
      this.playBuffer(buf, { gain: 0.58, rate: 0.96 + Math.random() * 0.08, reverb: 0.28, bus: 'weapon' })
      this.triggerBlastDuck(0.18)
    }

    // Subtle tactile low-ammo mechanical metallic cue on the final rounds of a magazine
    if (opts && opts.ammoLeft !== undefined && opts.magSize !== undefined) {
      const thresh = id === 'vx07' ? 5 : id === 'x4' ? 6 : 2
      if (opts.ammoLeft <= thresh && id !== 'm90') {
        const urgency = 1 - opts.ammoLeft / Math.max(1, thresh)
        const dryBuf = this.bank.get(id === 'x4' ? 'dry:e' : 'dry:b', () => synthDryFire(sr, id === 'x4'))
        this.playBuffer(dryBuf, {
          gain: 0.065 + urgency * 0.085,
          rate: 1.04 + urgency * 0.16,
          delay: 0.022,
          airHz: 5500,
          bus: 'world',
        })
      }
    }
  }

  /** Crisp dry-fire trigger click when pulling trigger on an empty mag */
  dryFire(id: FirearmId) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('dryFire', 0.16)) return
    const sr = this.ctx.sampleRate
    const energy = id === 'm90' || id === 'x4'
    const buf = this.bank.get(energy ? 'dry:e' : 'dry:b', () => synthDryFire(sr, energy))
    this.playBuffer(buf, {
      gain: 0.36,
      rate: 0.97 + Math.random() * 0.06,
      bus: 'world',
    })
  }

  /** Weapon-specific tactical reload choreography (supports both player and spatialized enemy soldiers) */
  reloadStage(stage: ReloadStage, pos?: Vec, weaponId: FirearmId = 'vx07') {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const buf = this.bank.get(`rel:${weaponId}:${stage}`, () => synthReloadFoley(sr, weaponId, stage))
    const baseGain = stage === 'boltRack' ? 0.5 : stage === 'magIn' ? 0.44 : 0.38
    this.playBuffer(buf, {
      gain: baseGain * sp.atten,
      rate: 0.97 + Math.random() * 0.06,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: pos ? sp.reverb * 0.35 : 0.12,
      bus: 'world',
    })
  }

  /** Weapon-specific draw/equip handling foley */
  weaponDraw(kit: number, signature: SignatureKit = 'blade') {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (kit === 6) {
      this.saberIgnite()
      return
    }
    const sr = this.ctx.sampleRate
    const key =
      kit === 0
        ? 'rifle'
        : kit === 1
          ? 'heavy'
          : kit === 2
            ? 'shotgun'
            : kit === 4
              ? 'railgun'
              : kit === 5
                ? 'phaser'
                : signature
    const gain = key === 'katana' || key === 'blade' ? 0.42 : key === 'heavy' ? 0.4 : 0.34
    const buf = this.bank.get(`draw:${key}`, () => synthWeaponDraw(sr, key))
    this.playBuffer(buf, {
      gain,
      rate: 0.97 + Math.random() * 0.06,
      reverb: 0.1,
      bus: 'world',
    })
  }

  /** Subtle tactile weapon raise/lower ADS cloth & sling handling rustle */
  adsToggle(aiming: boolean) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('ads', 0.12)) return
    const sr = this.ctx.sampleRate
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
  soldierShot(role: string, pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const key: EnemyRoleAudio =
      role === 'recon' || role === 'heavy' || role === 'medic' || role === 'marksman' || role === 'grenadier'
        ? role
        : 'rifleman'
    const sp = this.spatial(pos)
    const variants = this.bank.getVars(`enemy:${key}`, 3, (v) => synthEnemyShot(sr, key, v))
    const buf = this.pickVariant(`enemy:${key}`, variants)
    const baseGain =
      key === 'recon'
        ? 0.44
        : key === 'marksman'
          ? 0.88
          : key === 'heavy'
            ? 0.74
            : key === 'medic'
              ? 0.58
              : 0.66
    const revScale = key === 'recon' ? 0.26 : key === 'marksman' ? 1.05 : key === 'heavy' ? 0.85 : 0.74
    this.playBuffer(buf, {
      gain: baseGain * sp.atten,
      rate: 0.95 + Math.random() * 0.1,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: Math.min(1.0, sp.reverb * revScale),
      bus: 'world',
    })
  }

  /** Supersonic near-miss bullet N-wave CRACK + Doppler air-vortex zip past the player's ears */
  bulletWhiz(pos: Vec, closeness = 0.7) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('whiz', 0.05)) return
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const buf = this.pickVariant(
      'whiz',
      this.bank.getVars('whiz', 3, (v) => synthBulletWhiz(sr, v)),
    )
    const intensity = 0.42 + Math.max(0, Math.min(1, closeness)) * 0.46
    this.playBuffer(buf, {
      gain: intensity,
      rate: 0.94 + Math.random() * 0.12,
      pan: sp.pan,
      reverb: 0.34,
      bus: 'world',
    })
  }

  // ==========================================================================
  // BALLISTIC & MATERIAL IMPACTS, ARMOR, FLESH & GORE
  // ==========================================================================

  /** Surface-aware spatialized bullet & melee impacts */
  impact(kind: ImpactSoundKind, pos?: Vec, power = 1) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const scale = Math.min(1.35, 0.58 + power * 0.42)
    const variants =
      kind === 'metal'
        ? this.bank.getVars('imp:metal', 3, (v) => synthImpactMetal(sr, v))
        : kind === 'concrete'
          ? this.bank.getVars('imp:concrete', 3, (v) => synthImpactConcrete(sr, v))
          : kind === 'sand'
            ? this.bank.getVars('imp:sand', 3, (v) => synthImpactSand(sr, v))
            : kind === 'armor'
              ? this.bank.getVars('imp:armor', 2, (v) => synthImpactArmor(sr, false, v))
              : kind === 'armorBreak'
                ? this.bank.getVars('imp:armorBreak', 2, (v) => synthImpactArmor(sr, true, v))
                : kind === 'thermal'
                  ? this.bank.getVars('imp:thermal', 3, (v) => synthImpactThermal(sr, v))
                  : this.bank.getVars('imp:flesh', 3, (v) => synthImpactFlesh(sr, 'hit', v))
    const buf = this.pickVariant(`imp:${kind}`, variants)
    const baseGain =
      kind === 'armorBreak'
        ? 0.66
        : kind === 'metal'
          ? 0.54
          : kind === 'concrete'
            ? 0.52
            : kind === 'thermal'
              ? 0.52
              : kind === 'armor'
                ? 0.5
                : kind === 'flesh'
                  ? 0.52
                  : 0.48
    const revMul = kind === 'metal' || kind === 'armorBreak' ? 0.55 : kind === 'concrete' ? 0.48 : 0.3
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

  /** Realistic lethal headshot impact (cranium fracture + ballistic flesh thud; explosive rupture when popped) */
  headshot(pos?: Vec, destroyed = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const key = destroyed ? 'imp:headPop' : 'imp:headshot'
    const vars = this.bank.getVars(key, 2, (v) => synthImpactFlesh(sr, destroyed ? 'headPop' : 'headshot', v))
    this.playBuffer(this.pickVariant(key, vars), {
      gain: (destroyed ? 0.78 : 0.66) * Math.max(0.36, sp.atten),
      rate: 0.94 + Math.random() * 0.12,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.35,
      bus: 'world',
    })
  }

  /** Realistic lethal heart/sternum vital kill impact (deep thoracic thump + sternum snap) */
  vitalKill(pos?: Vec, ruptured = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const key = ruptured ? 'imp:sever' : 'imp:vital'
    const vars = this.bank.getVars(key, 2, (v) => synthImpactFlesh(sr, ruptured ? 'sever' : 'vital', v))
    this.playBuffer(this.pickVariant(key, vars), {
      gain: (ruptured ? 0.76 : 0.62) * Math.max(0.36, sp.atten),
      rate: 0.94 + Math.random() * 0.12,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.35,
      bus: 'world',
    })
  }

  /** Visceral ballistic limb dismemberment (bone fracture + wet tissue tear) */
  dismember(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const vars = this.bank.getVars('imp:sever', 2, (v) => synthImpactFlesh(sr, 'sever', v))
    this.playBuffer(this.pickVariant('imp:sever', vars), {
      gain: 0.74 * Math.max(0.34, sp.atten),
      rate: 0.92 + Math.random() * 0.16,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.35,
      bus: 'world',
    })
  }

  // ==========================================================================
  // FOOTSTEPS, JUMP, LANDING, DASH & PLAYER DAMAGE
  // ==========================================================================

  /** Surface-aware realistic boot footsteps (concrete, sand, metal) + subtle tactical gear rustle */
  footstep(surface: SurfaceType, sprint: boolean, heavy: boolean, pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const tag = pos ? 'step:bot' : 'step:player'
    if (!this.canPlay(tag, pos ? 0.055 : 0.11)) return
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const key = `step:${surface}:${heavy ? 'h' : 'n'}`
    const list = this.bank.getVars(key, heavy || surface === 'metal' ? 2 : 3, (v) =>
      synthFootstep(sr, surface, heavy, v),
    )
    const buf = this.pickVariant(key, list)
    const gain = (pos ? 0.34 : 0.28) * (sprint ? 1.32 : 0.88) * (heavy ? 1.25 : 1) * sp.atten
    this.playBuffer(buf, {
      gain,
      rate: (sprint ? 1.04 : 0.96) + (Math.random() - 0.5) * 0.1,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: pos ? sp.reverb * 0.28 : 0.12,
      bus: 'world',
    })
    if (!pos && (sprint || heavy)) {
      const rustle = this.bank.get('ads:0', () => synthAdsRustle(sr, false))
      this.playBuffer(rustle, {
        gain: 0.075 * (heavy ? 1.45 : 1),
        rate: heavy ? 0.78 : 1.05,
        delay: 0.025,
        bus: 'world',
      })
    }
  }

  /** Tactical boot jump push-off */
  jump(surface: SurfaceType, heavy: boolean) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const list = this.bank.getVars(`step:${surface}:n`, surface === 'metal' ? 2 : 3, (v) =>
      synthFootstep(sr, surface, false, v),
    )
    this.playBuffer(this.pickVariant(`jmp:${surface}`, list), {
      gain: heavy ? 0.32 : 0.24,
      rate: heavy ? 0.85 : 1.12,
      reverb: 0.1,
      bus: 'world',
    })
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
    const sr = this.ctx.sampleRate
    const s = Math.max(0.25, Math.min(1, strength))
    const list = this.bank.getVars(`step:${surface}:h`, 2, (v) => synthFootstep(sr, surface, true, v))
    this.playBuffer(this.pickVariant(`land:${surface}`, list), {
      gain: (0.34 + s * 0.32) * (heavy ? 1.25 : 1),
      rate: (heavy ? 0.78 : 0.94) - s * 0.1,
      reverb: 0.24,
      bus: 'world',
    })
    if (s > 0.35 || heavy) {
      const surf = surface === 'sand' ? 'sand' : 'concrete'
      const thudList = this.bank.getVars(`thud:${surf}`, 2, (v) => synthBodyThud(sr, surf, v))
      this.playBuffer(thudList[0], {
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
    const sr = this.ctx.sampleRate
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
    const sr = this.ctx.sampleRate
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
  casingClink(kind: 'rifle' | 'heavy' | 'shotgun', pos?: Vec, surface: SurfaceType = 'concrete') {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay(`casing:${kind}`, 0.032)) return
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    if (sp.dist > 14) return
    const surf = surface === 'sand' ? 'sand' : 'concrete'
    const key = `cas:${kind}:${surf}`
    const vars = this.bank.getVars(key, kind === 'rifle' && surf === 'concrete' ? 3 : 2, (v) =>
      synthCasing(sr, kind, surf, v),
    )
    const buf = this.pickVariant(key, vars)
    const baseGain = kind === 'heavy' ? 0.22 : kind === 'shotgun' ? 0.22 : 0.15
    this.playBuffer(buf, {
      gain: baseGain * sp.atten * (surf === 'sand' ? 0.72 : 1),
      rate: 0.93 + Math.random() * 0.14,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: surf === 'concrete' ? 0.16 : 0.06,
      bus: 'world',
    })
  }

  /** Realistic M67 HE Frag Grenade detonation (supersonic crack + sub concussion + shrapnel + raining debris) */
  explosion(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const g = Math.max(0.36, sp.atten)
    const vars = this.bank.getVars('exp', 2, (v) => synthExplosion(sr, v))
    this.playBuffer(this.pickVariant('exp', vars), {
      gain: 1.05 * g,
      rate: 0.96 + Math.random() * 0.08,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: Math.min(85, sp.hpHz * 0.45),
      reverb: Math.min(1.0, 0.78 + sp.dist * 0.015),
      bus: 'weapon',
    })
    if (sp.dist < 16) {
      this.triggerBlastDuck(Math.max(0.4, 1 - sp.dist / 16), sp.delay)
    }
  }

  /** Metallic grenade safety-pin pull & spoon fly-off tick */
  grenadePin(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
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
  }

  /** Weighted arm-throw air whoosh on grenade release */
  grenadeRelease(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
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
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const surf = surface === 'sand' ? 'sand' : 'concrete'
    const key = `gb:${surf}`
    const vars = this.bank.getVars(key, 2, (v) => synthGrenadeBounce(sr, surf, v))
    const velGain = Math.min(0.55, Math.max(0.14, speed * 0.075))
    this.playBuffer(this.pickVariant(key, vars), {
      gain: velGain * sp.atten,
      rate: 0.92 + Math.random() * 0.16,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: sp.reverb * 0.32,
      bus: 'world',
    })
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
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const key = `bimp:${surface}:${kind}`
    const vars = this.bank.getVars(key, 2, (v) => synthBodyImpact(sr, surface, kind, v))
    const scale = Math.min(1.4, Math.max(0.18, intensity)) * (heavy ? 1.18 : 1)
    const baseGain = kind === 'heavy' ? 0.56 : kind === 'head' ? 0.42 : 0.34
    const revMul = kind === 'heavy' && surface === 'metal' ? 0.65 : kind === 'heavy' ? 0.34 : 0.24
    this.playBuffer(this.pickVariant(key, vars), {
      gain: baseGain * scale * sp.atten,
      rate: (heavy ? 0.88 : 0.96) + (Math.random() - 0.5) * 0.14,
      delay: sp.delay,
      pan: sp.pan,
      airHz: sp.airHz,
      hpHz: sp.hpHz,
      reverb: sp.reverb * revMul,
      bus: 'world',
    })
  }

  /** Heavy ragdoll body & plate-carrier ground collapse thud */
  bodyThud(speed: number, pos?: Vec, surface: SurfaceType = 'sand') {
    const intensity = Math.min(1.25, Math.max(0.22, (speed - 1.5) / 6.2))
    this.bodyImpact(surface, 'heavy', intensity, false, pos)
  }

  /** Steel barrel / crate grab, drop, throw, and slam foley */
  propFoley(kind: 'grab' | 'drop' | 'throw' | 'impact', pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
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
    const sr = this.ctx.sampleRate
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

  saberIgnite() {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const buf = this.bank.get('saber:ign', () => synthSaberIgnite(sr))
    this.playBuffer(buf, { gain: 0.62, reverb: 0.32, bus: 'weapon', bulletTimePitch: false })
  }

  saberSwing(combo: number) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const alt = combo % 2 !== 0
    const buf = this.bank.get(alt ? 'saber:swB' : 'saber:swA', () => synthSaberSwing(sr, alt))
    this.playBuffer(buf, { gain: 0.56, rate: 0.97 + Math.random() * 0.06, reverb: 0.25, bus: 'world' })
  }

  saberClash(pos?: Vec) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const sp = this.spatial(pos)
    const vars = this.bank.getVars('saber:clash', 2, (v) => synthSaberClash(sr, v))
    this.playBuffer(this.pickVariant('saber:clash', vars), {
      gain: 0.72 * Math.max(0.45, sp.atten),
      rate: 0.95 + Math.random() * 0.1,
      pan: sp.pan,
      airHz: sp.airHz,
      reverb: 0.44,
      bus: 'weapon',
    })
  }

  bladeSlash(isKatana: boolean, rush = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    const key = isKatana ? 'kat:sw' : 'bld:sw'
    const list = this.bank.getVars(key, 2, (v) => synthBladeSlash(sr, isKatana, v))
    this.playBuffer(this.pickVariant(key, list), {
      gain: rush ? 0.58 : 0.46,
      rate: (rush ? 1.08 : 0.98) + (Math.random() - 0.5) * 0.08,
      reverb: 0.22,
      bus: 'world',
    })
  }

  bladeDeflect(pos?: Vec, isKatana = false) {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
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
    const sr = this.ctx.sampleRate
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
    const sr = this.ctx.sampleRate
    const buf = this.bank.get('br:slam', () => synthBreacher(sr, true))
    this.playBuffer(buf, { gain: 0.94, reverb: 0.82, bus: 'weapon' })
    this.triggerBlastDuck(0.75)
  }

  arcCast() {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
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
    const sr = this.ctx.sampleRate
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
    const sr = this.ctx.sampleRate
    const buf = this.bank.get('arc:nova', () => synthArc(sr, 'nova'))
    this.playBuffer(buf, { gain: 0.92, reverb: 0.86, bus: 'weapon' })
    this.triggerBlastDuck(0.72)
  }

  // ==========================================================================
  // TACTICAL COMMS, LASER OPTICS, BULLET TIME & UI CUES
  // ==========================================================================

  /** Authentic military VHF radio squelch + encrypted comms chirp */
  radioChirp(kind: RadioEvent) {
    if (!this.ready() || !this.bank || !this.ctx) return
    if (!this.canPlay('radio', 0.35)) return
    const sr = this.ctx.sampleRate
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
    const sr = this.ctx.sampleRate
    const buf = this.bank.get(entering ? 'bt:in' : 'bt:out', () => synthBulletTimeShift(sr, entering))
    this.playBuffer(buf, {
      gain: entering ? 0.66 : 0.48,
      bus: 'ui',
      bulletTimePitch: false,
    })
  }

  /** Grounded tactical HUD/comms toggle cues (combat live/passive & class selection) */
  uiCue(kind: 'combatLive' | 'combatOff' | 'archetype') {
    if (!this.ready() || !this.bank || !this.ctx) return
    const sr = this.ctx.sampleRate
    if (kind === 'combatLive') {
      const buf = this.bank.get('rad:contact', () => synthRadioChirp(sr, 'contact'))
      this.playBuffer(buf, { gain: 0.24, rate: 1.12, bus: 'ui', bulletTimePitch: false })
    } else if (kind === 'combatOff') {
      const buf = this.bank.get('rad:reload', () => synthRadioChirp(sr, 'reload'))
      this.playBuffer(buf, { gain: 0.2, rate: 0.86, bus: 'ui', bulletTimePitch: false })
    } else {
      const buf = this.bank.get('ads:1', () => synthAdsRustle(sr, true))
      this.playBuffer(buf, { gain: 0.2, rate: 1.08, bus: 'ui', bulletTimePitch: false })
      this.toneLayer({ type: 'triangle', f0: 660, f1: 880, dur: 0.085, gain: 0.075, raw: true })
    }
  }
}
