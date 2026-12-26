import type { Vec } from './art'
import type { FirearmId } from './weapons'

export type SurfaceType = 'concrete' | 'sand' | 'metal'
export type ImpactSoundKind = SurfaceType | 'flesh' | 'armor' | 'armorBreak' | 'thermal'
export type ReloadStage = 'magOut' | 'magIn' | 'boltRack'

function makeDistortionCurve(amount: number) {
  const n = 512
  const curve = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x))
  }
  return curve
}

function buildDesertImpulse(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate
  const len = Math.floor(sr * 1.35)
  const buf = ctx.createBuffer(2, len, sr)
  const taps: readonly [number, number, number][] = [
    // [delaySec, gainL, gainR] — bunker walls, shipping containers, and distant mesa canyon slapback
    [0.019, 0.42, 0.24],
    [0.032, 0.22, 0.38],
    [0.054, 0.28, 0.19],
    [0.088, 0.17, 0.24],
    [0.165, 0.26, 0.14],
    [0.205, 0.12, 0.25],
    [0.295, 0.16, 0.11],
    [0.375, 0.09, 0.15],
  ]
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let lp = 0
    for (let i = 0; i < len; i++) {
      const t = i / sr
      const env = Math.exp(-t * 3.1) * (t < 0.012 ? t / 0.012 : 1)
      const white = Math.random() * 2 - 1
      // Smooth outdoor high-frequency air rolloff over time
      const alpha = Math.max(0.06, 0.45 * Math.exp(-t * 2.2))
      lp += alpha * (white - lp)
      d[i] = lp * env * 0.24
    }
    for (const [delaySec, gL, gR] of taps) {
      const idx = Math.floor(delaySec * sr)
      const g = ch === 0 ? gL : gR
      for (let k = 0; k < 28 && idx + k < len; k++) {
        d[idx + k] += (Math.random() * 2 - 1) * g * Math.exp(-k * 0.14)
      }
    }
  }
  return buf
}

export class AudioFX {
  volume = 0.65
  // Scales pitch and tail length during Bullet Time for deep cinematic gunshots & impacts.
  pitchScale = 1
  private ctx?: AudioContext
  private noise?: AudioBuffer
  private pinkNoise?: AudioBuffer
  private master?: GainNode
  private btFilter?: BiquadFilterNode
  private reverbSend?: GainNode
  private satCurve?: Float32Array<ArrayBuffer>
  private unavailable = false

  // Continuous ambient wind & Solaris lightsaber hum nodes
  private windGain?: GainNode
  private windFilter?: BiquadFilterNode
  private saberGain?: GainNode
  private saberOsc1?: OscillatorNode
  private saberOsc2?: OscillatorNode
  private saberFilter?: BiquadFilterNode
  private heartbeatTimer = 0

  // Listener frame for 3D stereo panning & air-absorption distance rolloff
  private lx = 0
  private ly = 1.6
  private lz = 14.3
  private rx = 1
  private rz = 0

  start() {
    if (this.unavailable) return
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') {
        this.unavailable = true
        return
      }
      try {
        const c = new AudioContext()
        const sr = c.sampleRate
        const len = sr * 2

        // Crisp white noise buffer
        const wb = c.createBuffer(1, len, sr)
        const wd = wb.getChannelData(0)
        for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1

        // Warm Paul Kellet pink noise buffer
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

        // Master bus: btFilter -> compressor -> masterGain -> destination
        const master = c.createGain()
        master.gain.value = this.volume

        const compressor = c.createDynamicsCompressor()
        compressor.threshold.value = -13
        compressor.knee.value = 18
        compressor.ratio.value = 5.5
        compressor.attack.value = 0.002
        compressor.release.value = 0.16

        const btFilter = c.createBiquadFilter()
        btFilter.type = 'lowpass'
        btFilter.frequency.value = 20000
        btFilter.Q.value = 0.7

        // Procedural desert canyon slapback reverb send
        const reverbSend = c.createGain()
        reverbSend.gain.value = 0.34
        const convolver = c.createConvolver()
        convolver.buffer = buildDesertImpulse(c)
        reverbSend.connect(convolver).connect(btFilter)

        btFilter.connect(compressor).connect(master).connect(c.destination)

        this.ctx = c
        this.noise = wb
        this.pinkNoise = pb
        this.master = master
        this.btFilter = btFilter
        this.reverbSend = reverbSend
        this.satCurve = makeDistortionCurve(28) as Float32Array<ArrayBuffer>

        this.initContinuousBeds(c, pb, btFilter)
      } catch {
        this.unavailable = true
        return
      }
    }
    this.ctx.resume().catch(() => {})
  }

  private initContinuousBeds(c: AudioContext, pink: AudioBuffer, dest: AudioNode) {
    // Gentle organic desert breeze bed
    const windSrc = c.createBufferSource()
    windSrc.buffer = pink
    windSrc.loop = true
    const windFilter = c.createBiquadFilter()
    windFilter.type = 'bandpass'
    windFilter.frequency.value = 340
    windFilter.Q.value = 0.85
    const windGain = c.createGain()
    windGain.gain.value = 0
    windSrc.connect(windFilter).connect(windGain).connect(dest)
    windSrc.start()
    this.windGain = windGain
    this.windFilter = windFilter

    // Iconic Solaris plasma lightsaber continuous hum (detuned dual saw/triangle pair through warm lowpass)
    const o1 = c.createOscillator()
    o1.type = 'sawtooth'
    o1.frequency.value = 88
    const o2 = c.createOscillator()
    o2.type = 'triangle'
    o2.frequency.value = 176.8
    const sf = c.createBiquadFilter()
    sf.type = 'lowpass'
    sf.frequency.value = 360
    sf.Q.value = 2.6
    const sg = c.createGain()
    sg.gain.value = 0
    o1.connect(sf)
    o2.connect(sf)
    sf.connect(sg).connect(dest)
    o1.start()
    o2.start()
    this.saberOsc1 = o1
    this.saberOsc2 = o2
    this.saberFilter = sf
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
    if (!c || c.state !== 'running' || !this.master || !this.btFilter) return
    const now = c.currentTime
    const vol = opts.active ? this.volume : 0
    this.master.gain.setTargetAtTime(vol, now, 0.04)

    // Smooth cinematic Bullet Time underwater/hyper-focus lowpass filter sweep
    const bt = opts.bulletTimeBlend
    const targetCutoff = 20000 * Math.pow(860 / 20000, bt)
    this.btFilter.frequency.setTargetAtTime(targetCutoff, now, 0.05)

    // Subtle desert breeze modulated slowly with wind gusts (ducks gently during Bullet Time)
    if (this.windGain && this.windFilter) {
      const gust = 0.5 + 0.5 * Math.sin(opts.time * 0.37) * Math.cos(opts.time * 0.19)
      const windLevel = opts.active ? (0.018 + gust * 0.022) * (1 - bt * 0.55) : 0
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.18)
      this.windFilter.frequency.setTargetAtTime(240 + gust * 220, now, 0.22)
    }

    // Continuous Solaris Lightsaber plasma hum with dynamic motion/guard pitch bend
    if (this.saberGain && this.saberOsc1 && this.saberOsc2 && this.saberFilter) {
      const wantSaber = opts.active && opts.saberActive
      const energy = Math.min(1, opts.saberMotion * 0.75 + (opts.saberGuard ? 0.55 : 0))
      const humGain = wantSaber ? 0.042 + energy * 0.036 : 0
      const baseHz = (88 + energy * 18) * (0.72 + 0.28 * this.pitchScale)
      this.saberGain.gain.setTargetAtTime(humGain, now, wantSaber ? 0.06 : 0.04)
      this.saberOsc1.frequency.setTargetAtTime(baseHz, now, 0.05)
      this.saberOsc2.frequency.setTargetAtTime(baseHz * 2.012, now, 0.05)
      this.saberFilter.frequency.setTargetAtTime(340 + energy * 520, now, 0.05)
    }

    // Subtle deep Bullet Time focus heartbeat pulse
    if (opts.active && bt > 0.45) {
      this.heartbeatTimer -= dt
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = 1.05
        this.playRawPulse(68, 36, 0.11, 0.08 * bt, 0)
        this.playRawPulse(58, 32, 0.14, 0.065 * bt, 0.19)
      }
    } else {
      this.heartbeatTimer = 0.1
    }
  }

  private playRawPulse(f0: number, f1: number, dur: number, gain: number, delay: number) {
    const c = this.ctx
    if (!c || c.state !== 'running' || !this.master) return
    const t = c.currentTime + delay
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(gain, t + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    const osc = c.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(f0, t)
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur)
    osc.connect(g).connect(this.master)
    osc.onended = () => {
      osc.disconnect()
      g.disconnect()
    }
    osc.start(t)
    osc.stop(t + dur + 0.01)
  }

  private spatial(pos?: Vec) {
    if (!pos) return { pan: 0, atten: 1, airHz: 18000, delay: 0, reverb: 0.35 }
    const dx = pos.x - this.lx
    const dy = pos.y - this.ly
    const dz = pos.z - this.lz
    const dist = Math.hypot(dx, dy, dz)
    if (dist < 0.4) return { pan: 0, atten: 1, airHz: 18000, delay: 0, reverb: 0.3 }
    const inv = 1 / dist
    const pan = Math.max(-0.92, Math.min(0.92, (dx * this.rx + dz * this.rz) * inv))
    const atten = 1 / (1 + dist * 0.085)
    const airHz = Math.max(1500, 18000 / (1 + dist * 0.16))
    const delay = Math.min(0.075, dist / 343)
    const reverb = Math.min(0.85, 0.28 + dist * 0.025)
    return { pan, atten, airHz, delay, reverb }
  }

  private route(node: AudioNode, pan: number, reverbAmt: number, raw: boolean) {
    const c = this.ctx!
    const dest = raw ? this.master! : this.btFilter!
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
    if (!c || !this.volume || c.state !== 'running') return
    const buf = opts.pink ? this.pinkNoise : this.noise
    if (!buf) return
    const p = opts.raw ? 1 : this.pitchScale
    const dur = opts.raw ? opts.dur : opts.dur / Math.max(0.46, Math.sqrt(p))
    const t = c.currentTime + (opts.delay ?? 0)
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
    if (!c || !this.volume || c.state !== 'running') return
    const p = opts.raw ? 1 : this.pitchScale
    const dur = opts.raw ? opts.dur : opts.dur / Math.max(0.46, Math.sqrt(p))
    const t = c.currentTime + (opts.delay ?? 0)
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

  // Backward-compatible low-level synth cue used by utility/UI/exotic triggers & tests
  play(start: number, end: number, seconds: number, gain: number, noise = false, delay = 0, raw = false) {
    const c = this.ctx
    if (!c || !this.volume || c.state !== 'running') return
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

  /** Multi-layered AAA gunshot synthesizer per player weapon */
  gunshot(id: FirearmId) {
    const c = this.ctx
    if (!c || !this.volume || c.state !== 'running') return
    const jit = 0.96 + Math.random() * 0.08
    if (id === 'vx07') {
      // 5.56mm NATO Carbine: supersonic snap + mid-body propellant bark + chest thump + bolt clack + desert echo
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 3100 * jit,
        f1: 720,
        q: 0.75,
        dur: 0.055,
        gain: 0.44,
        saturate: true,
        reverb: 0.42,
      })
      this.noiseLayer({
        pink: true,
        filterType: 'lowpass',
        f0: 2900 * jit,
        f1: 210,
        dur: 0.21,
        gain: 0.36,
        saturate: true,
        reverb: 0.56,
      })
      this.toneLayer({ type: 'triangle', f0: 178 * jit, f1: 42, dur: 0.11, gain: 0.36, saturate: true })
      // Mechanical steel bolt carrier snap
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 4400 * jit,
        f1: 2800,
        q: 2.6,
        dur: 0.028,
        gain: 0.15,
        delay: 0.018,
      })
    } else if (id === 'k50') {
      // .50 BMG Anti-Materiel: seismic sub-boom + fierce muzzle-brake blast + heavy bolt rattle + rolling canyon tail
      this.toneLayer({
        type: 'triangle',
        f0: 96 * jit,
        f1: 21,
        dur: 0.38,
        gain: 0.62,
        saturate: true,
        reverb: 0.38,
      })
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 2400 * jit,
        f1: 420,
        q: 0.6,
        dur: 0.09,
        gain: 0.58,
        saturate: true,
        reverb: 0.62,
      })
      this.noiseLayer({
        pink: true,
        filterType: 'lowpass',
        f0: 4200 * jit,
        f1: 88,
        dur: 0.46,
        gain: 0.52,
        saturate: true,
        reverb: 0.92,
      })
      this.toneLayer({ type: 'square', f0: 1450 * jit, f1: 680, dur: 0.04, gain: 0.11, delay: 0.04 })
    } else if (id === 'sg12') {
      // 12-Gauge Combat Shotgun: wide bore boom + crackling blast + authentic chk-CHACK pump-action cycle!
      this.toneLayer({
        type: 'triangle',
        f0: 132 * jit,
        f1: 26,
        dur: 0.28,
        gain: 0.54,
        saturate: true,
        reverb: 0.36,
      })
      this.noiseLayer({
        pink: true,
        filterType: 'lowpass',
        f0: 3800 * jit,
        f1: 110,
        dur: 0.34,
        gain: 0.5,
        saturate: true,
        reverb: 0.78,
      })
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 2100 * jit,
        f1: 520,
        q: 0.7,
        dur: 0.075,
        gain: 0.42,
        saturate: true,
      })
      // Timed pump-action slide cycle (backstroke + forward chamber lock)
      const pt = 0.22 / Math.max(0.55, Math.sqrt(this.pitchScale))
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 3200,
        f1: 1400,
        q: 2.2,
        dur: 0.055,
        gain: 0.14,
        delay: pt,
      })
      this.toneLayer({ type: 'triangle', f0: 620, f1: 290, dur: 0.045, gain: 0.09, delay: pt })
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 3900,
        f1: 1850,
        q: 2.4,
        dur: 0.055,
        gain: 0.17,
        delay: pt + 0.11,
      })
      this.toneLayer({ type: 'triangle', f0: 840, f1: 380, dur: 0.04, gain: 0.11, delay: pt + 0.11 })
    } else if (id === 'm90') {
      // M-90 Railgun: HV capacitor discharge + hypersonic Doppler whip crack + singing EM rail + sonic boom
      this.noiseLayer({
        filterType: 'highpass',
        f0: 2600,
        f1: 600,
        dur: 0.09,
        gain: 0.48,
        saturate: true,
        reverb: 0.65,
      })
      this.toneLayer({
        type: 'sawtooth',
        f0: 1120 * jit,
        f1: 68,
        dur: 0.46,
        gain: 0.32,
        saturate: true,
        reverb: 0.55,
      })
      this.toneLayer({
        type: 'sine',
        f0: 108,
        f1: 22,
        dur: 0.48,
        gain: 0.56,
        delay: 0.025,
        saturate: true,
        reverb: 0.85,
      })
      this.noiseLayer({
        pink: true,
        filterType: 'lowpass',
        f0: 5400,
        f1: 120,
        dur: 0.52,
        gain: 0.42,
        delay: 0.02,
        reverb: 0.9,
      })
    } else {
      // X-4 Phaser: crisp directed plasma pulse + harmonic thermal sizzle
      this.toneLayer({ type: 'sawtooth', f0: 560 * jit, f1: 880 * jit, dur: 0.09, gain: 0.16, reverb: 0.2 })
      this.toneLayer({ type: 'triangle', f0: 1180 * jit, f1: 420, dur: 0.11, gain: 0.13 })
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 4200 * jit,
        f1: 1500,
        q: 1.4,
        dur: 0.095,
        gain: 0.19,
        reverb: 0.25,
      })
    }
  }

  /** Spatialized enemy gunfire with role-distinct acoustics & desert canyon echo */
  soldierShot(role: string, pos?: Vec) {
    const sp = this.spatial(pos)
    const jit = 0.94 + Math.random() * 0.12
    const g = sp.atten
    if (role === 'recon') {
      // Suppressed tactical carbine: tight subsonic puff + mechanical bolt snap
      this.noiseLayer({
        filterType: 'bandpass',
        f0: Math.min(sp.airHz, 2100 * jit),
        f1: 460,
        q: 1.1,
        dur: 0.075,
        gain: 0.14 * g,
        delay: sp.delay,
        pan: sp.pan,
        reverb: sp.reverb * 0.35,
      })
      this.toneLayer({
        type: 'triangle',
        f0: 310 * jit,
        f1: 92,
        dur: 0.065,
        gain: 0.11 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
    } else if (role === 'marksman') {
      // Heavy high-velocity DMR crack + huge canyon slapback
      this.toneLayer({
        type: 'triangle',
        f0: 130 * jit,
        f1: 28,
        dur: 0.25,
        gain: 0.34 * g,
        delay: sp.delay,
        pan: sp.pan,
        saturate: true,
        reverb: sp.reverb * 0.95,
      })
      this.noiseLayer({
        pink: true,
        filterType: 'lowpass',
        f0: Math.min(sp.airHz, 4400 * jit),
        f1: 110,
        dur: 0.28,
        gain: 0.32 * g,
        delay: sp.delay,
        pan: sp.pan,
        saturate: true,
        reverb: sp.reverb * 1.1,
      })
    } else if (role === 'heavy') {
      // Deep punchy heavy automatic rifle bark
      this.toneLayer({
        type: 'triangle',
        f0: 145 * jit,
        f1: 34,
        dur: 0.2,
        gain: 0.3 * g,
        delay: sp.delay,
        pan: sp.pan,
        saturate: true,
      })
      this.noiseLayer({
        pink: true,
        filterType: 'lowpass',
        f0: Math.min(sp.airHz, 3400 * jit),
        f1: 120,
        dur: 0.22,
        gain: 0.28 * g,
        delay: sp.delay,
        pan: sp.pan,
        saturate: true,
        reverb: sp.reverb * 0.85,
      })
    } else {
      // Standard infantry rifle crack
      this.toneLayer({
        type: 'triangle',
        f0: 185 * jit,
        f1: 44,
        dur: 0.15,
        gain: 0.23 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
      this.noiseLayer({
        pink: true,
        filterType: 'lowpass',
        f0: Math.min(sp.airHz, 4200 * jit),
        f1: 150,
        dur: 0.18,
        gain: 0.24 * g,
        delay: sp.delay,
        pan: sp.pan,
        saturate: true,
        reverb: sp.reverb * 0.72,
      })
    }
  }

  /** Supersonic near-miss bullet crack & Doppler zip past the player's ears */
  bulletWhiz(pos: Vec, closeness = 0.7) {
    const sp = this.spatial(pos)
    const intensity = 0.16 + closeness * 0.22
    // Sharp supersonic N-wave snap
    this.noiseLayer({
      filterType: 'bandpass',
      f0: 5400,
      f1: 1600,
      q: 1.4,
      dur: 0.045,
      gain: intensity,
      pan: sp.pan,
      saturate: true,
      reverb: 0.25,
    })
    // Doppler air zip
    this.noiseLayer({
      filterType: 'bandpass',
      f0: 2600,
      f1: 420,
      q: 3.2,
      dur: 0.14,
      gain: intensity * 0.65,
      delay: 0.012,
      pan: sp.pan,
    })
  }

  /** Surface-aware spatialized bullet & melee impacts */
  impact(kind: ImpactSoundKind, pos?: Vec, power = 1) {
    const sp = this.spatial(pos)
    const g = sp.atten * Math.min(1.4, 0.55 + power * 0.45)
    const jit = 0.92 + Math.random() * 0.16
    if (kind === 'metal') {
      // Metallic shipping-container / barrel clang with inharmonic steel ring
      this.toneLayer({
        type: 'triangle',
        f0: 1180 * jit,
        f1: 920 * jit,
        dur: 0.19,
        gain: 0.14 * g,
        delay: sp.delay,
        pan: sp.pan,
        reverb: sp.reverb * 0.5,
      })
      this.toneLayer({
        type: 'sine',
        f0: 2140 * jit,
        f1: 1980 * jit,
        dur: 0.14,
        gain: 0.09 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 4200 * jit,
        f1: 1200,
        q: 1.5,
        dur: 0.07,
        gain: 0.16 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
    } else if (kind === 'concrete') {
      // Crisp masonry chip + crumbling concrete grit + occasional desert ricochet ping
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 3400 * jit,
        f1: 680,
        q: 1.1,
        dur: 0.095,
        gain: 0.18 * g,
        delay: sp.delay,
        pan: sp.pan,
        reverb: sp.reverb * 0.4,
      })
      this.toneLayer({
        type: 'sine',
        f0: 190 * jit,
        f1: 58,
        dur: 0.07,
        gain: 0.12 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
      if (Math.random() < 0.24) {
        this.toneLayer({
          type: 'sine',
          f0: 2900 * jit,
          f1: 1250 * jit,
          dur: 0.19,
          gain: 0.065 * g,
          delay: sp.delay + 0.015,
          pan: sp.pan,
          reverb: 0.45,
        })
      }
    } else if (kind === 'sand') {
      this.noiseLayer({
        pink: true,
        filterType: 'bandpass',
        f0: 1200 * jit,
        f1: 280,
        q: 0.8,
        dur: 0.12,
        gain: 0.16 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
      this.toneLayer({
        type: 'sine',
        f0: 135 * jit,
        f1: 42,
        dur: 0.08,
        gain: 0.12 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
    } else if (kind === 'armor' || kind === 'armorBreak') {
      const brk = kind === 'armorBreak'
      this.toneLayer({
        type: 'triangle',
        f0: (brk ? 1050 : 1480) * jit,
        f1: (brk ? 210 : 520) * jit,
        dur: brk ? 0.22 : 0.12,
        gain: (brk ? 0.26 : 0.16) * g,
        delay: sp.delay,
        pan: sp.pan,
        reverb: sp.reverb * 0.45,
      })
      this.noiseLayer({
        filterType: 'bandpass',
        f0: (brk ? 3200 : 2400) * jit,
        f1: 360,
        q: 1.2,
        dur: brk ? 0.24 : 0.1,
        gain: (brk ? 0.28 : 0.15) * g,
        delay: sp.delay,
        pan: sp.pan,
        saturate: brk,
      })
    } else if (kind === 'thermal') {
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 4400 * jit,
        f1: 1100,
        q: 1.2,
        dur: 0.18,
        gain: 0.22 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
      this.toneLayer({
        type: 'sawtooth',
        f0: 760 * jit,
        f1: 280,
        dur: 0.14,
        gain: 0.14 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
    } else {
      // Ballistic flesh impact: deep damp slap + crisp organic snap
      this.toneLayer({
        type: 'sine',
        f0: 155 * jit,
        f1: 44,
        dur: 0.11,
        gain: 0.22 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
      this.noiseLayer({
        pink: true,
        filterType: 'bandpass',
        f0: 1450 * jit,
        f1: 320,
        q: 1.0,
        dur: 0.09,
        gain: 0.18 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
    }
  }

  /** Multi-layered surface-aware 3D body & gear collapse/wall-slam impact foley */
  bodyImpact(
    surface: SurfaceType,
    kind: 'heavy' | 'head' | 'limb',
    intensity: number,
    heavy: boolean,
    pos?: Vec,
  ) {
    const sp = this.spatial(pos)
    const g = sp.atten * Math.min(1.4, Math.max(0.18, intensity)) * (heavy ? 1.18 : 1)
    const jit = 0.9 + Math.random() * 0.2

    if (kind === 'heavy') {
      // Deep soft-tissue chest/hip impact thump
      this.toneLayer({
        type: 'sine',
        f0: (heavy ? 88 : 108) * jit,
        f1: heavy ? 24 : 30,
        dur: 0.22,
        gain: 0.26 * g,
        delay: sp.delay,
        pan: sp.pan,
        reverb: sp.reverb * 0.28,
      })
      // Surface-specific contact signature (sand crunch, concrete slap, or resonant steel container slam)
      if (surface === 'metal') {
        this.toneLayer({
          type: 'triangle',
          f0: 340 * jit,
          f1: 118 * jit,
          dur: 0.24,
          gain: 0.22 * g,
          delay: sp.delay,
          pan: sp.pan,
          reverb: sp.reverb * 0.65,
        })
        this.noiseLayer({
          filterType: 'bandpass',
          f0: 1950 * jit,
          f1: 420,
          q: 1.6,
          dur: 0.14,
          gain: 0.18 * g,
          delay: sp.delay,
          pan: sp.pan,
        })
      } else if (surface === 'concrete') {
        this.noiseLayer({
          pink: true,
          filterType: 'bandpass',
          f0: 960 * jit,
          f1: 190,
          q: 0.9,
          dur: 0.13,
          gain: 0.22 * g,
          delay: sp.delay,
          pan: sp.pan,
          reverb: sp.reverb * 0.35,
        })
      } else {
        // Desert sand / gravel compression + scatter
        this.noiseLayer({
          pink: true,
          filterType: 'bandpass',
          f0: 1180 * jit,
          f1: 240,
          q: 0.75,
          dur: 0.17,
          gain: 0.21 * g,
          delay: sp.delay,
          pan: sp.pan,
        })
      }
      // Tactical vest / ceramic plate / webbing gear clack immediately following body hit
      this.noiseLayer({
        filterType: 'bandpass',
        f0: (heavy ? 2450 : 3100) * jit,
        f1: 950,
        q: 2.1,
        dur: 0.085,
        gain: (heavy ? 0.13 : 0.08) * g,
        delay: sp.delay + 0.018,
        pan: sp.pan,
      })
    } else if (kind === 'head') {
      // Crisp skull / helmet knock against surface
      this.toneLayer({
        type: 'triangle',
        f0: (surface === 'metal' ? 480 : surface === 'concrete' ? 235 : 165) * jit,
        f1: 58,
        dur: 0.11,
        gain: 0.15 * g,
        delay: sp.delay,
        pan: sp.pan,
        reverb: sp.reverb * 0.25,
      })
      this.noiseLayer({
        pink: true,
        filterType: 'bandpass',
        f0: 1650 * jit,
        f1: 380,
        q: 1.2,
        dur: 0.075,
        gain: 0.12 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
    } else {
      // Lighter secondary knee / boot / forearm slap
      this.toneLayer({
        type: 'sine',
        f0: 132 * jit,
        f1: 42,
        dur: 0.085,
        gain: 0.11 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
      this.noiseLayer({
        pink: true,
        filterType: 'bandpass',
        f0: (surface === 'concrete' ? 1400 : 1080) * jit,
        f1: 300,
        q: 0.9,
        dur: 0.075,
        gain: 0.095 * g,
        delay: sp.delay,
        pan: sp.pan,
      })
    }
  }

  /** Surface-aware footsteps & boot landings with subtle tactical gear rustle */
  footstep(surface: SurfaceType, sprint: boolean, heavy: boolean, pos?: Vec) {
    const sp = this.spatial(pos)
    const g = sp.atten * (sprint ? 1.35 : 0.85) * (heavy ? 1.35 : 1)
    const jit = 0.92 + Math.random() * 0.16
    if (surface === 'concrete') {
      // Crisp tactical boot strike on concrete slab
      this.toneLayer({
        type: 'sine',
        f0: (heavy ? 125 : 165) * jit,
        f1: 42,
        dur: 0.065,
        gain: 0.11 * g,
        pan: sp.pan,
      })
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 1800 * jit,
        f1: 520,
        q: 1.4,
        dur: 0.048,
        gain: 0.095 * g,
        pan: sp.pan,
      })
    } else {
      // Crunchy desert sand gravel step
      this.noiseLayer({
        pink: true,
        filterType: 'bandpass',
        f0: 1450 * jit,
        f1: 360,
        q: 0.9,
        dur: sprint ? 0.11 : 0.085,
        gain: 0.12 * g,
        pan: sp.pan,
      })
      this.toneLayer({
        type: 'sine',
        f0: (heavy ? 95 : 120) * jit,
        f1: 36,
        dur: 0.075,
        gain: 0.085 * g,
        pan: sp.pan,
      })
    }
    // Subtle plate-carrier / tactical gear rustle for player footsteps
    if (!pos && (sprint || heavy)) {
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 3600,
        f1: 1900,
        q: 2.0,
        dur: 0.055,
        gain: 0.032 * (heavy ? 1.4 : 1),
        delay: 0.025,
      })
    }
  }

  /** Realistic multi-stage firearm reload mechanical foley */
  reloadStage(stage: ReloadStage, pos?: Vec) {
    const sp = this.spatial(pos)
    const g = sp.atten
    if (stage === 'magOut') {
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 3400,
        f1: 1100,
        q: 2.2,
        dur: 0.055,
        gain: 0.14 * g,
        pan: sp.pan,
      })
      this.toneLayer({ type: 'triangle', f0: 920, f1: 410, dur: 0.04, gain: 0.09 * g, pan: sp.pan })
    } else if (stage === 'magIn') {
      this.toneLayer({ type: 'triangle', f0: 260, f1: 95, dur: 0.065, gain: 0.16 * g, pan: sp.pan })
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 2400,
        f1: 760,
        q: 1.8,
        dur: 0.06,
        gain: 0.15 * g,
        delay: 0.02,
        pan: sp.pan,
      })
    } else {
      // Crisp bolt-catch slap / slide rack
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 4600,
        f1: 1900,
        q: 2.4,
        dur: 0.05,
        gain: 0.18 * g,
        pan: sp.pan,
      })
      this.toneLayer({ type: 'triangle', f0: 1420, f1: 580, dur: 0.045, gain: 0.12 * g, pan: sp.pan })
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 3900,
        f1: 1400,
        q: 2.0,
        dur: 0.045,
        gain: 0.14 * g,
        delay: 0.075,
        pan: sp.pan,
      })
    }
  }

  /** Realistic metallic brass shell & hollow shotgun hull floor bounces */
  casingClink(kind: 'rifle' | 'heavy' | 'shotgun', pos?: Vec) {
    const sp = this.spatial(pos)
    const g = sp.atten
    const jit = 0.94 + Math.random() * 0.12
    if (kind === 'shotgun') {
      // Hollow polymer hull + brass rim clatter
      this.toneLayer({
        type: 'triangle',
        f0: 1650 * jit,
        f1: 1120 * jit,
        dur: 0.036,
        gain: 0.042 * g,
        pan: sp.pan,
      })
      this.noiseLayer({
        filterType: 'bandpass',
        f0: 2400,
        f1: 950,
        q: 2.4,
        dur: 0.028,
        gain: 0.036 * g,
        pan: sp.pan,
      })
    } else {
      const fA = (kind === 'heavy' ? 2550 : 4150) * jit
      const fB = (kind === 'heavy' ? 4300 : 6650) * jit
      const dur = kind === 'heavy' ? 0.065 : 0.042
      const gain = (kind === 'heavy' ? 0.045 : 0.026) * g
      this.toneLayer({ type: 'sine', f0: fA, f1: fA * 0.94, dur, gain, pan: sp.pan, reverb: 0.15 })
      this.toneLayer({
        type: 'sine',
        f0: fB,
        f1: fB * 0.92,
        dur: dur * 0.72,
        gain: gain * 0.6,
        delay: 0.008,
        pan: sp.pan,
      })
    }
  }

  /** Multi-stage cinematic frag grenade detonation with canyon thunder roll */
  explosion(pos?: Vec) {
    const sp = this.spatial(pos)
    const g = Math.max(0.32, sp.atten)
    // Concussive pressure snap
    this.noiseLayer({
      filterType: 'bandpass',
      f0: 2800,
      f1: 220,
      q: 0.6,
      dur: 0.12,
      gain: 0.62 * g,
      delay: sp.delay,
      pan: sp.pan,
      saturate: true,
      reverb: 0.75,
    })
    // Seismic sub-bass drop
    this.toneLayer({
      type: 'sine',
      f0: 94,
      f1: 18,
      dur: 0.68,
      gain: 0.66 * g,
      delay: sp.delay,
      pan: sp.pan,
      saturate: true,
      reverb: 0.55,
    })
    // Rolling blast roar & desert canyon echo
    this.noiseLayer({
      pink: true,
      filterType: 'lowpass',
      f0: 2100,
      f1: 52,
      dur: 0.88,
      gain: 0.56 * g,
      delay: sp.delay + 0.02,
      pan: sp.pan,
      saturate: true,
      reverb: 1.0,
    })
    // Dirt & shrapnel debris peppering down
    this.noiseLayer({
      filterType: 'bandpass',
      f0: 3600,
      f1: 750,
      q: 0.9,
      dur: 0.42,
      gain: 0.18 * g,
      delay: sp.delay + 0.18,
      pan: sp.pan,
    })
  }
}
