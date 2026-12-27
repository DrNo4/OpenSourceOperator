/**
 * Sample-accurate physical-modeling DSP synthesis library for OpenSourceOperator.
 *
 * Generates realistic, multi-variant procedural AudioBuffers (firearms, dry gunmetal actions,
 * metallic/ceramic/masonry/flesh impacts, footsteps, explosions, exotic weapons, and a true
 * stereo Dustfall Range outdoor desert canyon impulse response) with zero external asset files.
 */

export type Rng = () => number

/** Fast deterministic PRNG (Mulberry32) for reproducible round-robin sound banks */
export function makeRng(seed: number): Rng {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Smooth bipolar white sample in [-1, 1] */
const white = (rng: Rng) => rng() * 2 - 1

/** Spiky super-Gaussian crackle sample (models supersonic gas turbulence, gravel, ceramic shatter) */
function crackle(rng: Rng, power = 3.2): number {
  const u = rng() * 2 - 1
  return Math.sign(u) * Math.pow(Math.abs(u), power)
}

/** Asymmetric soft-saturation / acoustic overpressure waveshaper */
function softClip(x: number, drive = 1, bias = 0): number {
  if (bias === 0) return Math.tanh(x * drive)
  return Math.tanh(x * drive + bias) - Math.tanh(bias)
}

/**
 * Physically based Friedlander blast shockwave:
 * Instantaneous rise to peak positive overpressure followed by exponential decay into
 * a negative rarefaction phase. Produces genuine firearm/explosion acoustic punch.
 */
function friedlander(t: number, tPos: number, b: number, riseSec = 0.00012): number {
  if (t < 0) return 0
  const rise = t < riseSec ? t / riseSec : 1
  const tau = t / tPos
  return rise * (1 - tau) * Math.exp(-b * tau)
}

/** Fast accurate rational tan(x) approximation for x in [0, 1.42] (4x faster than Math.tan in DSP loops) */
function fastTan(x: number): number {
  const x2 = x * x
  return (x * (1 - 0.095238095 * x2)) / (1 - 0.428571429 * x2 + 0.00952381 * x2 * x2)
}

/** Stateful 2-pole Chamberlin / SVF filter with cached coefficients for fast click-free synthesis */
export class SVF {
  private ic1eq = 0
  private ic2eq = 0
  private lastFc = -1
  private lastQ = -1
  private a1 = 0
  private a2 = 0
  private a3 = 0
  private k = 1

  reset() {
    this.ic1eq = 0
    this.ic2eq = 0
    this.lastFc = -1
  }

  process(x: number, cutoffHz: number, q: number, sr: number, mode: 'lp' | 'hp' | 'bp' | 'notch'): number {
    if (!Number.isFinite(x)) return 0
    const safeFc = Number.isFinite(cutoffHz) ? cutoffHz : 1000
    const fc = safeFc < 15 ? 15 : safeFc > sr * 0.43 ? sr * 0.43 : safeFc
    const qClamped = q < 0.25 ? 0.25 : q
    if (Math.abs(fc - this.lastFc) > fc * 0.004 || qClamped !== this.lastQ) {
      this.lastFc = fc
      this.lastQ = qClamped
      const g = fastTan((Math.PI * fc) / sr)
      const k = 1 / qClamped
      this.k = k
      this.a1 = 1 / (1 + g * (g + k))
      this.a2 = g * this.a1
      this.a3 = g * this.a2
    }
    const v3 = x - this.ic2eq
    const v1 = this.a1 * this.ic1eq + this.a2 * v3
    const v2 = this.ic2eq + this.a2 * this.ic1eq + this.a3 * v3
    this.ic1eq = 2 * v1 - this.ic1eq
    this.ic2eq = 2 * v2 - this.ic2eq
    if (mode === 'lp') return v2
    if (mode === 'bp') return v1
    if (mode === 'hp') return x - this.k * v1 - v2
    return x - this.k * v1
  }
}

/** 1-pole DC blocker (~18 Hz HPF) + boundary fade to guarantee click-free buffers */
function finalizeMono(data: Float32Array, sr: number, targetPeak = 0.92, fadeOutMs = 10): Float32Array {
  const n = data.length
  const r = Math.exp((-2 * Math.PI * 18) / sr)
  let x1 = 0
  let y1 = 0
  let peak = 0
  for (let i = 0; i < n; i++) {
    const raw = data[i]
    const x = Number.isFinite(raw) ? raw : 0
    const y = x - x1 + r * y1
    x1 = x
    y1 = y
    data[i] = y
    const a = Math.abs(y)
    if (a > peak) peak = a
  }
  const fadeSamples = Math.min(Math.floor((fadeOutMs / 1000) * sr), Math.floor(n * 0.25))
  for (let i = 0; i < fadeSamples; i++) {
    const idx = n - 1 - i
    data[idx] *= i / fadeSamples
  }
  if (peak > 1e-6) {
    const scale = targetPeak / peak
    for (let i = 0; i < n; i++) data[i] *= scale
  }
  return data
}

/** Add a bank of damped physical eigenmodes (used sparingly with short decays so metal never rings like a chime) */
function addModes(
  out: Float32Array,
  sr: number,
  startSec: number,
  modes: readonly [number, number, number][],
  rng: Rng,
  pitchJitter = 0.025,
  pitchDropRatio = 0,
) {
  const startIdx = Math.max(0, Math.floor(startSec * sr))
  const n = out.length
  for (const [baseFreq, decaySec, amp] of modes) {
    const freq = baseFreq * (1 + (rng() - 0.5) * 2 * pitchJitter)
    const phase0 = rng() * Math.PI * 2
    const endIdx = Math.min(n, startIdx + Math.ceil(decaySec * 5.8 * sr))
    const invDecay = 1 / Math.max(0.0008, decaySec)
    const attackSamples = Math.max(2, Math.floor(0.0003 * sr))
    let phase = phase0
    for (let i = startIdx; i < endIdx; i++) {
      const k = i - startIdx
      const t = k / sr
      const atk = k < attackSamples ? k / attackSamples : 1
      const env = atk * Math.exp(-t * invDecay)
      const instFreq = pitchDropRatio !== 0 ? freq * (1 - pitchDropRatio * (1 - Math.exp(-t * 32))) : freq
      phase += (2 * Math.PI * instFreq) / sr
      out[i] += Math.sin(phase) * env * amp
    }
  }
}

/**
 * Realistic dry gunmetal / polymer mechanical click-clack primitive:
 * Noise-excited multi-band damped impulse with zero musical chime/bell overhang!
 * Models real steel-on-steel latches, bolts, slides, triggers, and mag catches.
 */
function addMechClick(
  out: Float32Array,
  sr: number,
  opts: {
    startSec: number
    bodyHz?: number
    midHz: number
    hiHz: number
    durSec?: number
    amp: number
    thud?: number
    metalness?: number
  },
  rng: Rng,
) {
  const startIdx = Math.max(0, Math.floor(opts.startSec * sr))
  const dur = opts.durSec ?? 0.018
  const len = Math.max(8, Math.floor(dur * sr))
  const endIdx = Math.min(out.length, startIdx + len)
  const svfMid = new SVF()
  const svfHi = new SVF()
  const svfBody = new SVF()
  const bodyHz = opts.bodyHz ?? opts.midHz * 0.36
  const thud = opts.thud ?? 0.35
  const metalness = opts.metalness ?? 0.35

  for (let i = startIdx; i < endIdx; i++) {
    const k = i - startIdx
    const t = k / sr
    // Ultra-sharp 1-3ms mechanical impact exciter
    const imp = (k < 4 ? (k + 1) / 4 : 1) * Math.exp(-t * (1 / Math.max(0.0018, dur * 0.22)))
    const exc = (white(rng) * 0.55 + crackle(rng, 2.2) * 1.45) * imp
    const mid = svfMid.process(exc, opts.midHz, 1.8 + metalness * 1.6, sr, 'bp')
    const hi = svfHi.process(exc, opts.hiHz, 1.5 + metalness * 1.4, sr, 'bp')
    const body = svfBody.process(exc, bodyHz, 0.9, sr, 'lp')
    const hit = friedlander(t, dur * 0.16, 2.8, 0.0001) * thud
    out[i] += softClip((mid * 0.85 + hi * 0.72 + body * thud * 0.7 + hit) * opts.amp, 1.4, 0.06)
  }

  // Tiny ultra-short (3-6ms) steel edge ping only when metalness > 0.2
  if (metalness > 0.2) {
    addModes(
      out,
      sr,
      opts.startSec,
      [
        [opts.midHz * 1.07, 0.0045 + metalness * 0.003, opts.amp * 0.12 * metalness],
        [opts.hiHz * 0.94, 0.003 + metalness * 0.002, opts.amp * 0.1 * metalness],
      ],
      rng,
      0.04,
    )
  }
}

/** Add a filtered noise burst with per-sample exponential cutoff sweep and crackle blend */
function addNoiseBurst(
  out: Float32Array,
  sr: number,
  opts: {
    startSec: number
    durSec: number
    f0: number
    f1: number
    q?: number
    mode?: 'lp' | 'hp' | 'bp'
    amp: number
    attackSec?: number
    decayPow?: number
    crackleMix?: number
    cracklePow?: number
    drive?: number
    bias?: number
  },
  rng: Rng,
) {
  const startIdx = Math.max(0, Math.floor(opts.startSec * sr))
  const len = Math.max(1, Math.floor(opts.durSec * sr))
  const endIdx = Math.min(out.length, startIdx + len)
  const atkIdx = Math.max(1, Math.floor((opts.attackSec ?? 0.0008) * sr))
  const q = opts.q ?? 0.8
  const mode = opts.mode ?? 'bp'
  const decayPow = opts.decayPow ?? 1.8
  const crackleMix = opts.crackleMix ?? 0
  const cracklePow = opts.cracklePow ?? 3.0
  const drive = opts.drive ?? 0
  const bias = opts.bias ?? 0
  const svf = new SVF()
  const fRatio = Math.max(20, opts.f1) / Math.max(20, opts.f0)

  for (let i = startIdx; i < endIdx; i++) {
    const k = i - startIdx
    const u = k / len
    const atk = k < atkIdx ? k / atkIdx : 1
    const env = atk * Math.pow(1 - u, decayPow)
    const fc = opts.f0 * Math.pow(fRatio, Math.pow(u, 0.72))
    let s = white(rng)
    if (crackleMix > 0) {
      s = s * (1 - crackleMix) + crackle(rng, cracklePow) * crackleMix * 2.8
    }
    let y = svf.process(s, fc, q, sr, mode)
    if (drive > 0) y = softClip(y, drive, bias)
    out[i] += y * env * opts.amp
  }
}

/** Add mechanical metal-on-metal sliding rail scrape (pump forend, bolt carrier, magazine) */
function addRailScrape(
  out: Float32Array,
  sr: number,
  startSec: number,
  durSec: number,
  fLow: number,
  fHigh: number,
  amp: number,
  toothRateHz: number,
  rng: Rng,
) {
  const startIdx = Math.max(0, Math.floor(startSec * sr))
  const len = Math.max(1, Math.floor(durSec * sr))
  const endIdx = Math.min(out.length, startIdx + len)
  const svf1 = new SVF()
  const svf2 = new SVF()
  for (let i = startIdx; i < endIdx; i++) {
    const k = i - startIdx
    const u = k / len
    const t = k / sr
    const env = Math.sin(u * Math.PI)
    const mod = 0.58 + 0.42 * Math.sin(2 * Math.PI * toothRateHz * t + rng() * 0.55)
    const raw = white(rng) * 0.6 + crackle(rng, 2.7) * 0.95
    const y =
      svf1.process(raw, fLow + (fHigh - fLow) * u, 2.1, sr, 'bp') * 0.62 +
      svf2.process(raw, fHigh * 1.45, 2.6, sr, 'bp') * 0.38
    out[i] += y * env * mod * amp
  }
}

/** Wrap a Float32Array into a mono AudioBuffer */
export function toMonoBuffer(ctx: BaseAudioContext, data: Float32Array): AudioBuffer {
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate)
  buf.getChannelData(0).set(data)
  return buf
}

// ============================================================================
// 1. TRUE STEREO OUTDOOR DESERT RANGE & CANYON IMPULSE RESPONSE
// ============================================================================

export function buildDesertRangeIR(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate
  const dur = 1.55
  const len = Math.floor(sr * dur)
  const buf = ctx.createBuffer(2, len, sr)
  const rng = makeRng(0x51a9c0de)

  const earlyTaps: readonly [number, number, number, number, number][] = [
    [0.0038, 0.32, 0.31, 9500, 1.4],
    [0.0175, 0.38, 0.19, 6200, 2.5],
    [0.0295, 0.18, 0.36, 5400, 3.0],
    [0.044, 0.27, 0.22, 4800, 3.8],
    [0.068, 0.22, 0.25, 3900, 5.2],
    [0.094, 0.19, 0.27, 3400, 6.5],
    [0.128, 0.23, 0.15, 2900, 8.0],
  ]

  const canyonSlaps: readonly [number, number, number, number, number][] = [
    [0.182, 0.26, 0.15, 2150, 28],
    [0.245, 0.14, 0.25, 1820, 36],
    [0.345, 0.21, 0.16, 1380, 52],
    [0.485, 0.14, 0.19, 1020, 68],
    [0.67, 0.13, 0.11, 740, 92],
    [0.92, 0.085, 0.095, 520, 125],
  ]

  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    const lp = new SVF()
    const hp = new SVF()
    for (let i = 0; i < len; i++) {
      const t = i / sr
      const attack = t < 0.014 ? t / 0.014 : 1
      const env = attack * (0.68 * Math.exp(-t * 3.4) + 0.32 * Math.exp(-t * 1.85))
      const fc = Math.max(320, 4800 * Math.exp(-t * 2.15))
      const raw = white(rng) * 0.78 + crackle(rng, 2.9) * 0.42
      const filtered = lp.process(raw, fc, 0.65, sr, 'lp')
      d[i] = hp.process(filtered, 115, 0.7, sr, 'hp') * env * 0.2
    }

    for (const [delaySec, gL, gR, fc, widthMs] of earlyTaps) {
      const g = ch === 0 ? gL : gR
      const start = Math.floor((delaySec + (ch === 1 ? 0.00045 : 0)) * sr)
      const wLen = Math.max(8, Math.floor((widthMs / 1000) * sr))
      const tapFilter = new SVF()
      for (let k = 0; k < wLen && start + k < len; k++) {
        const u = k / wLen
        const e = (k < 4 ? k / 4 : 1) * Math.exp(-u * 4.2)
        const s = tapFilter.process(white(rng) * 0.8 + crackle(rng, 2.6) * 0.5, fc, 0.75, sr, 'lp')
        d[start + k] += s * e * g * 0.75
      }
    }

    for (const [delaySec, gL, gR, fc, widthMs] of canyonSlaps) {
      const g = ch === 0 ? gL : gR
      const start = Math.floor((delaySec + (ch === 1 ? 0.004 : 0)) * sr)
      const wLen = Math.max(24, Math.floor((widthMs / 1000) * sr))
      const tapFilter = new SVF()
      for (let k = 0; k < wLen && start + k < len; k++) {
        const u = k / wLen
        const e = Math.sin(u * Math.PI) * Math.exp(-u * 1.4)
        const s = tapFilter.process(white(rng) * 0.65 + crackle(rng, 2.8) * 0.75, fc, 0.7, sr, 'lp')
        d[start + k] += s * e * g * 0.42
      }
    }

    let rms = 0
    for (let i = 0; i < len; i++) rms += d[i] * d[i]
    rms = Math.sqrt(rms / len)
    const norm = rms > 1e-6 ? 0.065 / rms : 1
    for (let i = 0; i < len; i++) d[i] *= norm
  }
  return buf
}

// ============================================================================
// 2. REALISTIC FIREARM SYNTHESIS (MULTI-LAYER PHYSICAL MODELING)
// ============================================================================

/** VX-07 — 5.56x45mm NATO Carbine (M4A1 / MK18): fierce supersonic crack + woody chest bark + dry AR bolt cycle */
export function synthVX07(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x1055600 + variant * 7919)
  const len = Math.floor(sr * 0.48)
  const out = new Float32Array(len)
  const jit = 0.97 + rng() * 0.06

  const svfCrack = new SVF()
  const svfBark = new SVF()
  const svfBody = new SVF()
  const svfSub = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.14); i++) {
    const t = i / sr
    // Sharp asymmetric supersonic N-wave overpressure shock
    const shock = friedlander(t, 0.0032 * jit, 2.05, 0.00008)
    const punch = friedlander(t - 0.0007, 0.0115 * jit, 2.6, 0.00035)
    const subNoise = svfSub.process(white(rng), 175 * jit, 0.7, sr, 'lp') * Math.exp(-t * 34)

    // Supersonic muzzle crack (1.8 - 7.5 kHz ripping snap)
    const snapEnv = (t < 0.0002 ? t / 0.0002 : 1) * Math.exp(-t * 140)
    const snap = svfCrack.process(
      white(rng) * 0.4 + crackle(rng, 2.45) * 1.45,
      (4300 - 2400 * Math.min(1, t * 48)) * jit,
      0.72,
      sr,
      'bp',
    )

    // Ferocious 5.56mm upper-mid chamber/barrel bark (550 - 1500 Hz)
    const barkEnv = (t < 0.0009 ? t / 0.0009 : 1) * Math.exp(-t * 44)
    const bark = svfBark.process(
      white(rng) * 0.5 + crackle(rng, 2.8) * 1.25,
      (1250 * Math.exp(-t * 14) + 520) * jit,
      0.85,
      sr,
      'bp',
    )

    // Dense turbulent gas jet body
    const bodyEnv = (t < 0.0012 ? t / 0.0012 : 1) * Math.exp(-t * 26)
    const body = svfBody.process(
      white(rng) * 0.55 + crackle(rng, 3.0) * 1.15,
      (2350 * Math.exp(-t * 17) + 250) * jit,
      0.65,
      sr,
      'lp',
    )

    const dry =
      shock * 1.15 +
      punch * 0.78 +
      subNoise * 0.46 +
      snap * snapEnv * 1.65 +
      bark * barkEnv * 1.05 +
      body * bodyEnv * 0.9
    out[i] += softClip(dry, 1.72, 0.14)
  }

  // Downrange ballistic flight rip & immediate desert range wall slapback
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.014,
      durSec: 0.25,
      f0: 3300 * jit,
      f1: 380,
      q: 0.65,
      mode: 'bp',
      amp: 0.36,
      attackSec: 0.003,
      decayPow: 2.25,
      crackleMix: 0.6,
      cracklePow: 3.0,
      drive: 1.25,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.042,
      durSec: 0.32,
      f0: 1950 * jit,
      f1: 260,
      q: 0.6,
      mode: 'lp',
      amp: 0.23,
      attackSec: 0.008,
      decayPow: 2.45,
      crackleMix: 0.46,
      cracklePow: 3.0,
    },
    rng,
  )

  // Dry steel AR-15 bolt carrier cycle (rearward at 11ms, forward chamber lock at 46ms) + faint spring vibration
  addMechClick(
    out,
    sr,
    { startSec: 0.011, midHz: 2250, hiHz: 5100, durSec: 0.014, amp: 0.2, thud: 0.2, metalness: 0.45 },
    rng,
  )
  addMechClick(
    out,
    sr,
    { startSec: 0.046, midHz: 2580, hiHz: 5600, durSec: 0.015, amp: 0.18, thud: 0.22, metalness: 0.45 },
    rng,
  )
  addModes(
    out,
    sr,
    0.014,
    [
      [430, 0.042, 0.022],
      [880, 0.032, 0.016],
    ],
    rng,
    0.03,
  )

  return finalizeMono(out, sr, 0.94, 18)
}

/** K-50 Kodiak — .50 BMG Anti-Materiel Rifle (Barrett M82/M107): seismic shock cannon + violent muzzle brake + heavy bolt */
export function synthK50(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x50b0000 + variant * 6133)
  const len = Math.floor(sr * 1.18)
  const out = new Float32Array(len)
  const jit = 0.97 + rng() * 0.06

  const svfCrack = new SVF()
  const svfBrake = new SVF()
  const svfSub = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.36); i++) {
    const t = i / sr
    // Colossal low-mid + supersonic Friedlander blast shockwave
    const shockHi = friedlander(t, 0.0058 * jit, 1.85, 0.00009)
    const shockSub = friedlander(t - 0.001, 0.03 * jit, 2.05, 0.0007)
    // Earth-shaking sternum sub-bass pressure (32 - 115 Hz)
    const subBoom =
      svfSub.process(white(rng) * 0.8 + crackle(rng, 2.35) * 0.65, 108 * jit, 0.85, sr, 'lp') *
      (t < 0.002 ? t / 0.002 : 1) *
      Math.exp(-t * 9.5)
    // Violent dry supersonic muzzle-brake blast crack
    const snapEnv = (t < 0.00022 ? t / 0.00022 : 1) * Math.exp(-t * 58)
    const snap = svfCrack.process(
      white(rng) * 0.35 + crackle(rng, 2.3) * 1.65,
      (3600 * Math.exp(-t * 20) + 480) * jit,
      0.66,
      sr,
      'bp',
    )
    // Thunderous dual-baffle lateral muzzle-brake roar
    const brakeEnv = (t < 0.002 ? t / 0.002 : 1) * Math.exp(-t * 10.5)
    const brake = svfBrake.process(
      white(rng) * 0.48 + crackle(rng, 2.85) * 1.4,
      (2850 * Math.exp(-t * 8.2) + 135) * jit,
      0.62,
      sr,
      'lp',
    )

    const dry =
      shockHi * 1.28 + shockSub * 1.15 + subBoom * 1.08 + snap * snapEnv * 1.7 + brake * brakeEnv * 1.18
    out[i] += softClip(dry, 2.05, 0.16)
  }

  // Rolling desert canyon crackle & supersonic .50 slug flight thunder (32 ms - 1.15 s)
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.032,
      durSec: 0.58,
      f0: 2700 * jit,
      f1: 165,
      q: 0.58,
      mode: 'lp',
      amp: 0.55,
      attackSec: 0.006,
      decayPow: 1.9,
      crackleMix: 0.68,
      cracklePow: 3.0,
      drive: 1.4,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.16,
      durSec: 0.96,
      f0: 1180 * jit,
      f1: 88,
      q: 0.65,
      mode: 'lp',
      amp: 0.36,
      attackSec: 0.035,
      decayPow: 2.15,
      crackleMix: 0.55,
      cracklePow: 3.0,
    },
    rng,
  )

  // Heavy dry Barrett recoiling barrel & steel bolt mass (zero bell overhang!)
  addMechClick(
    out,
    sr,
    {
      startSec: 0.058,
      bodyHz: 320,
      midHz: 1180,
      hiHz: 2950,
      durSec: 0.024,
      amp: 0.24,
      thud: 0.45,
      metalness: 0.35,
    },
    rng,
  )
  addMechClick(
    out,
    sr,
    {
      startSec: 0.135,
      bodyHz: 380,
      midHz: 1420,
      hiHz: 3400,
      durSec: 0.022,
      amp: 0.2,
      thud: 0.4,
      metalness: 0.35,
    },
    rng,
  )

  return finalizeMono(out, sr, 0.96, 35)
}

/** SG-12 Shredder — 12-Gauge Combat Shotgun: wide 18.5mm bore deep chest cannon + gritty buckshot blast */
export function synthSG12Shot(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x129a000 + variant * 5381)
  const len = Math.floor(sr * 0.74)
  const out = new Float32Array(len)
  const jit = 0.96 + rng() * 0.08

  const svfLow = new SVF()
  const svfBore = new SVF()
  const svfMid = new SVF()
  const svfCrack = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.28); i++) {
    const t = i / sr
    // Massive wide-bore low-pressure booming chest cannon (deep 45-180 Hz + hollow 320-650 Hz barrel punch!)
    const boreWave = friedlander(t, 0.022 * jit, 1.9, 0.00025)
    const snapWave = friedlander(t, 0.0045 * jit, 2.2, 0.0001)
    const lowBoom =
      svfLow.process(white(rng) * 0.78 + crackle(rng, 2.4) * 0.68, 165 * jit, 0.85, sr, 'lp') *
      (t < 0.0018 ? t / 0.0018 : 1) *
      Math.exp(-t * 13)
    const hollowBore =
      svfBore.process(
        white(rng) * 0.6 + crackle(rng, 2.7) * 1.1,
        (540 * Math.exp(-t * 9) + 240) * jit,
        0.9,
        sr,
        'bp',
      ) *
      (t < 0.0014 ? t / 0.0014 : 1) *
      Math.exp(-t * 18)
    const midRoar =
      svfMid.process(
        white(rng) * 0.5 + crackle(rng, 2.8) * 1.3,
        (2050 * Math.exp(-t * 10.5) + 190) * jit,
        0.65,
        sr,
        'lp',
      ) *
      (t < 0.001 ? t / 0.001 : 1) *
      Math.exp(-t * 14.5)
    const hiSnap =
      svfCrack.process(white(rng) * 0.42 + crackle(rng, 2.45) * 1.45, 2850 * jit, 0.7, sr, 'bp') *
      Math.exp(-t * 78)

    const dry =
      boreWave * 1.35 + snapWave * 0.82 + lowBoom * 1.28 + hollowBore * 0.95 + midRoar * 1.05 + hiSnap * 1.2
    out[i] += softClip(dry, 1.9, 0.18)
  }

  // Thick booming outdoor range echo
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.028,
      durSec: 0.6,
      f0: 1650 * jit,
      f1: 105,
      q: 0.62,
      mode: 'lp',
      amp: 0.48,
      attackSec: 0.007,
      decayPow: 2.1,
      crackleMix: 0.54,
      cracklePow: 3.0,
      drive: 1.25,
    },
    rng,
  )

  // Dry shotgun action-bar release clack
  addMechClick(
    out,
    sr,
    {
      startSec: 0.015,
      bodyHz: 420,
      midHz: 1580,
      hiHz: 3650,
      durSec: 0.018,
      amp: 0.2,
      thud: 0.35,
      metalness: 0.35,
    },
    rng,
  )

  return finalizeMono(out, sr, 0.95, 25)
}

/** SG-12 Authentic Dry Gunmetal Pump-Action Slide Rack (`CHK-CHACK!`) — ZERO bell tones! */
export function synthSG12Pump(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x129a999 + variant * 3571)
  const len = Math.floor(sr * 0.34)
  const out = new Float32Array(len)

  // Backstroke (0.00 - 0.10 s): dry action-bar release + twin steel rails grinding back + hull pop + rear stop
  addMechClick(
    out,
    sr,
    {
      startSec: 0.002,
      bodyHz: 520,
      midHz: 1750,
      hiHz: 4100,
      durSec: 0.015,
      amp: 0.36,
      thud: 0.3,
      metalness: 0.32,
    },
    rng,
  )
  addRailScrape(out, sr, 0.008, 0.082, 1150, 3200, 0.46, 175, rng)
  // Hollow polymer hull eject pop (~66ms) + steel rear travel stop (~88ms)
  addMechClick(
    out,
    sr,
    {
      startSec: 0.066,
      bodyHz: 680,
      midHz: 1950,
      hiHz: 4400,
      durSec: 0.014,
      amp: 0.28,
      thud: 0.25,
      metalness: 0.2,
    },
    rng,
  )
  addMechClick(
    out,
    sr,
    {
      startSec: 0.088,
      bodyHz: 420,
      midHz: 1480,
      hiHz: 3500,
      durSec: 0.018,
      amp: 0.44,
      thud: 0.45,
      metalness: 0.35,
    },
    rng,
  )

  // Forward stroke (0.14 - 0.27 s): shell lifter click + steel rails slamming forward + authoritative breech lock!
  addMechClick(
    out,
    sr,
    {
      startSec: 0.142,
      bodyHz: 620,
      midHz: 2250,
      hiHz: 4900,
      durSec: 0.012,
      amp: 0.3,
      thud: 0.2,
      metalness: 0.35,
    },
    rng,
  )
  addRailScrape(out, sr, 0.148, 0.076, 1500, 3900, 0.52, 205, rng)
  // Heavy bolt locking lugs slamming shut into barrel extension (~224ms)
  addMechClick(
    out,
    sr,
    {
      startSec: 0.222,
      bodyHz: 360,
      midHz: 1620,
      hiHz: 4350,
      durSec: 0.024,
      amp: 0.68,
      thud: 0.58,
      metalness: 0.38,
    },
    rng,
  )
  addMechClick(
    out,
    sr,
    {
      startSec: 0.232,
      bodyHz: 540,
      midHz: 2450,
      hiHz: 5600,
      durSec: 0.014,
      amp: 0.36,
      thud: 0.22,
      metalness: 0.32,
    },
    rng,
  )

  return finalizeMono(out, sr, 0.88, 12)
}

/** M-90 Railgun — 14mm Hypersonic EM Lance: blinding HV arc snap + Mach-7 double sonic boom + tight rail recoil */
export function synthM90(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x90ea11 + variant * 4219)
  const len = Math.floor(sr * 1.24)
  const out = new Float32Array(len)
  const jit = 0.97 + rng() * 0.06

  const svfArc = new SVF()
  const svfBoom = new SVF()
  const svfSub = new SVF()
  let railPhase1 = 0
  let railPhase2 = 0
  for (let i = 0; i < Math.floor(sr * 0.68); i++) {
    const t = i / sr
    // Gigawatt electrical arc crack + apocalyptic Mach-7 double N-wave sonic boom!
    const arcShock = friedlander(t, 0.0022 * jit, 2.1, 0.00006)
    const sonicBoom1 = friedlander(t - 0.0035, 0.022 * jit, 2.0, 0.00018)
    const sonicBoom2 = friedlander(t - 0.017, 0.036 * jit, 2.15, 0.0005)
    const subBoom =
      svfSub.process(white(rng) * 0.8 + crackle(rng, 2.3) * 0.65, 96 * jit, 0.85, sr, 'lp') *
      (t < 0.002 ? t / 0.002 : 1) *
      Math.exp(-t * 6.8)

    // Violent superheated plasma arc discharge (2 - 11 kHz)
    const arcEnv = (t < 0.0002 ? t / 0.0002 : 1) * Math.exp(-t * 28)
    const arcNoise = svfArc.process(
      crackle(rng, 2.15) * 1.8 + white(rng) * 0.3,
      (7200 * Math.exp(-t * 13) + 1050) * jit,
      0.7,
      sr,
      'bp',
    )

    // Hypersonic atmospheric tear thunder
    const boomEnv = (t < 0.0025 ? t / 0.0025 : 1) * Math.exp(-t * 6.8)
    const boom = svfBoom.process(
      white(rng) * 0.55 + crackle(rng, 2.75) * 1.25,
      (1850 * Math.exp(-t * 7.2) + 75) * jit,
      0.65,
      sr,
      'lp',
    )

    // Grounded heavy capacitor magnetic discharge whine-down (gritty, short, zero bell ring)
    const f1 = (780 * Math.exp(-t * 8.5) + 76) * jit
    const f2 = (1460 * Math.exp(-t * 11) + 152) * jit
    railPhase1 += (2 * Math.PI * f1) / sr
    railPhase2 += (2 * Math.PI * f2) / sr
    const emEnv = (t < 0.0012 ? t / 0.0012 : 1) * Math.exp(-t * 9.5)
    const emSing = (Math.tanh(Math.sin(railPhase1) * 2.1) * 0.55 + Math.sin(railPhase2) * 0.25) * emEnv * 0.26

    const dry =
      arcShock * 1.2 +
      sonicBoom1 * 1.22 +
      sonicBoom2 * 0.84 +
      subBoom * 0.95 +
      arcNoise * arcEnv * 1.55 +
      boom * boomEnv * 1.1 +
      emSing
    out[i] += softClip(dry, 1.95, 0.12)
  }

  // Tight damped tungsten rail recoil clack (short 18-32ms decay — mechanical steel, NOT a bell!)
  addMechClick(
    out,
    sr,
    {
      startSec: 0.004,
      bodyHz: 480,
      midHz: 1850,
      hiHz: 4600,
      durSec: 0.026,
      amp: 0.36,
      thud: 0.4,
      metalness: 0.5,
    },
    rng,
  )
  addModes(
    out,
    sr,
    0.003,
    [
      [1540, 0.032, 0.07],
      [2780, 0.024, 0.06],
      [4420, 0.016, 0.04],
    ],
    rng,
    0.025,
    0.06,
  )

  // Ionized hypersonic wake crackle & rolling canyon sonic thunder
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.034,
      durSec: 1.0,
      f0: 3900 * jit,
      f1: 105,
      q: 0.62,
      mode: 'lp',
      amp: 0.48,
      attackSec: 0.008,
      decayPow: 1.85,
      crackleMix: 0.68,
      cracklePow: 2.85,
      drive: 1.35,
    },
    rng,
  )

  return finalizeMono(out, sr, 0.96, 40)
}

/** X-4 Phaser — Directed Thermal Plasma Pulse: real pulsed-laser air-breakdown SNAP + searing plasma hiss (zero toy pew!) */
export function synthX4(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x44f000 + variant * 2971)
  const len = Math.floor(sr * 0.22)
  const out = new Float32Array(len)
  const jit = 0.96 + rng() * 0.08

  const svfSnap = new SVF()
  const svfSear = new SVF()
  const svfPunch = new SVF()
  let ph1 = 0
  let phMod = 0
  for (let i = 0; i < len; i++) {
    const t = i / sr
    // Ferocious pulsed-laser air-ionization breakdown SNAP!
    const snapShock = friedlander(t, 0.0017 * jit, 2.3, 0.00005)
    const snapEnv = Math.exp(-t * 145)
    const snapNoise = svfSnap.process(
      crackle(rng, 2.1) * 1.85 + white(rng) * 0.25,
      5600 * jit,
      0.85,
      sr,
      'bp',
    )

    // Focused ionized plasma pulse body (noisy thermal roar + subtle 180Hz AC plasma grit, zero sci-fi pew glide!)
    const punchEnv = (t < 0.001 ? t / 0.001 : 1) * Math.exp(-t * 28)
    const punch = svfPunch.process(
      white(rng) * 0.55 + crackle(rng, 2.5) * 1.25,
      (980 * Math.exp(-t * 14) + 280) * jit,
      0.9,
      sr,
      'bp',
    )
    phMod += (2 * Math.PI * 190 * jit) / sr
    ph1 += (2 * Math.PI * (340 * jit + Math.sin(phMod) * 130)) / sr
    const plasmaGrit = Math.tanh(Math.sin(ph1) * 2.5) * Math.exp(-t * 34) * 0.22

    // White-hot directed thermal sear hiss
    const searEnv = (t < 0.0018 ? t / 0.0018 : 1) * Math.exp(-t * 16.5)
    const sear = svfSear.process(
      white(rng) * 0.5 + crackle(rng, 2.55) * 1.25,
      (4200 * Math.exp(-t * 9) + 1250) * jit,
      0.95,
      sr,
      'bp',
    )

    const dry =
      snapShock * 0.95 +
      snapNoise * snapEnv * 1.45 +
      punch * punchEnv * 0.92 +
      plasmaGrit +
      sear * searEnv * 0.86
    out[i] += softClip(dry, 1.55, 0.08)
  }

  addMechClick(
    out,
    sr,
    { startSec: 0.001, midHz: 3100, hiHz: 6200, durSec: 0.01, amp: 0.22, thud: 0.12, metalness: 0.35 },
    rng,
  )
  return finalizeMono(out, sr, 0.88, 12)
}

/** P-42 Lancet — 4.2mm Experimental HV-AP Pistol: razor-fast high-pitched supersonic whip-crack + crisp compact slide cycle */
export function synthP42(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x42a900 + variant * 6737)
  const len = Math.floor(sr * 0.36)
  const out = new Float32Array(len)
  const jit = 0.97 + rng() * 0.06

  const svfWhip = new SVF()
  const svfBark = new SVF()
  const svfPop = new SVF()
  const svfSub = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.095); i++) {
    const t = i / sr
    // Ultra-fast high-velocity micro-caliber Friedlander shockwave (much sharper & higher than 5.56mm!)
    const shock = friedlander(t, 0.0017 * jit, 2.25, 0.00006)
    const chamberPop = friedlander(t - 0.0004, 0.0068 * jit, 2.85, 0.00022)
    const tightPunch = svfSub.process(white(rng), 240 * jit, 0.78, sr, 'lp') * Math.exp(-t * 58)

    // Piercing supersonic whip-CRACK (3.0 - 9.2 kHz tungsten sabot snap!)
    const whipEnv = (t < 0.00014 ? t / 0.00014 : 1) * Math.exp(-t * 175)
    const whip = svfWhip.process(
      white(rng) * 0.32 + crackle(rng, 2.25) * 1.65,
      (6400 - 3400 * Math.min(1, t * 65)) * jit,
      0.85,
      sr,
      'bp',
    )

    // Tight high-pressure pistol compensator bark (950 - 2400 Hz)
    const barkEnv = (t < 0.0005 ? t / 0.0005 : 1) * Math.exp(-t * 62)
    const bark = svfBark.process(
      white(rng) * 0.48 + crackle(rng, 2.6) * 1.35,
      (2150 * Math.exp(-t * 22) + 880) * jit,
      0.95,
      sr,
      'bp',
    )

    // Compact muzzle gas jet
    const popEnv = (t < 0.0007 ? t / 0.0007 : 1) * Math.exp(-t * 42)
    const pop = svfPop.process(
      white(rng) * 0.55 + crackle(rng, 2.9) * 1.1,
      (3400 * Math.exp(-t * 26) + 460) * jit,
      0.7,
      sr,
      'lp',
    )

    const dry =
      shock * 1.25 +
      chamberPop * 0.65 +
      tightPunch * 0.28 +
      whip * whipEnv * 1.85 +
      bark * barkEnv * 0.96 +
      pop * popEnv * 0.62
    out[i] += softClip(dry, 1.65, 0.11)
  }

  // Crisp supersonic flight zip & tight desert slapback
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.009,
      durSec: 0.18,
      f0: 4800 * jit,
      f1: 680,
      q: 0.72,
      mode: 'bp',
      amp: 0.32,
      attackSec: 0.002,
      decayPow: 2.45,
      crackleMix: 0.62,
      cracklePow: 2.9,
      drive: 1.2,
    },
    rng,
  )

  // Fast crisp machined-steel pistol slide reciprocation (rear stop 8ms, battery return 34ms)
  addMechClick(
    out,
    sr,
    {
      startSec: 0.008,
      bodyHz: 680,
      midHz: 3150,
      hiHz: 6900,
      durSec: 0.011,
      amp: 0.26,
      thud: 0.14,
      metalness: 0.5,
    },
    rng,
  )
  addMechClick(
    out,
    sr,
    {
      startSec: 0.034,
      bodyHz: 740,
      midHz: 3450,
      hiHz: 7400,
      durSec: 0.012,
      amp: 0.24,
      thud: 0.16,
      metalness: 0.52,
    },
    rng,
  )

  return finalizeMono(out, sr, 0.93, 14)
}

/** Enemy soldier weapons — 6 distinct role-authentic ballistic signatures */
export function synthEnemyShot(
  sr: number,
  role: 'rifleman' | 'recon' | 'heavy' | 'medic' | 'marksman' | 'grenadier',
  variant: number,
): Float32Array {
  const seedBase =
    role === 'recon'
      ? 0x2001
      : role === 'marksman'
        ? 0x2002
        : role === 'heavy'
          ? 0x2003
          : role === 'medic'
            ? 0x2004
            : role === 'grenadier'
              ? 0x2005
              : 0x2006
  const rng = makeRng(seedBase * 1009 + variant * 4093)
  const jit = 0.96 + rng() * 0.08

  if (role === 'recon') {
    // Integrally suppressed tactical carbine / 300BLK subsonic: tight pneumatic baffle PHUT + dry bolt clack!
    const len = Math.floor(sr * 0.18)
    const out = new Float32Array(len)
    const svfPuff = new SVF()
    for (let i = 0; i < len; i++) {
      const t = i / sr
      const puffShock = friedlander(t, 0.0052 * jit, 2.5, 0.00028)
      const env = (t < 0.001 ? t / 0.001 : 1) * Math.exp(-t * 46)
      const puff = svfPuff.process(
        white(rng) * 0.65 + crackle(rng, 2.65) * 0.85,
        (1750 * Math.exp(-t * 24) + 340) * jit,
        0.88,
        sr,
        'bp',
      )
      out[i] += softClip(puffShock * 0.6 + puff * env * 0.98, 1.38, 0.08)
    }
    addMechClick(
      out,
      sr,
      { startSec: 0.008, midHz: 2450, hiHz: 5400, durSec: 0.014, amp: 0.44, thud: 0.25, metalness: 0.45 },
      rng,
    )
    addMechClick(
      out,
      sr,
      { startSec: 0.038, midHz: 2850, hiHz: 5900, durSec: 0.012, amp: 0.3, thud: 0.2, metalness: 0.4 },
      rng,
    )
    return finalizeMono(out, sr, 0.86, 10)
  }

  if (role === 'marksman') {
    // .308 / .338 Lapua High-Velocity DMR: spine-tingling whip-crack + booming body + rolling canyon slapback
    const len = Math.floor(sr * 0.78)
    const out = new Float32Array(len)
    const svfCrack = new SVF()
    const svfBody = new SVF()
    for (let i = 0; i < Math.floor(sr * 0.24); i++) {
      const t = i / sr
      const shock = friedlander(t, 0.0048 * jit, 1.95, 0.00008)
      const sub = friedlander(t - 0.0009, 0.019 * jit, 2.35, 0.00045)
      const snap =
        svfCrack.process(
          white(rng) * 0.35 + crackle(rng, 2.3) * 1.65,
          (4300 * Math.exp(-t * 24) + 640) * jit,
          0.7,
          sr,
          'bp',
        ) * Math.exp(-t * 78)
      const body =
        svfBody.process(
          white(rng) * 0.48 + crackle(rng, 2.85) * 1.3,
          (2650 * Math.exp(-t * 10.5) + 175) * jit,
          0.65,
          sr,
          'lp',
        ) * Math.exp(-t * 14.5)
      out[i] += softClip(shock * 1.25 + sub * 0.92 + snap * 1.72 + body * 1.08, 1.9, 0.15)
    }
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.024,
        durSec: 0.68,
        f0: 2650 * jit,
        f1: 155,
        q: 0.6,
        mode: 'lp',
        amp: 0.48,
        attackSec: 0.005,
        decayPow: 1.95,
        crackleMix: 0.64,
        cracklePow: 3.0,
        drive: 1.35,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.95, 24)
  }

  if (role === 'heavy') {
    // 7.62x51mm NATO SAW/LMG: deep throaty heavy automatic bark + dry feed-tray clatter
    const len = Math.floor(sr * 0.54)
    const out = new Float32Array(len)
    const svfCrack = new SVF()
    const svfBody = new SVF()
    for (let i = 0; i < Math.floor(sr * 0.17); i++) {
      const t = i / sr
      const shock = friedlander(t, 0.0064 * jit, 2.05, 0.00011)
      const thump = friedlander(t - 0.001, 0.017 * jit, 2.45, 0.00045)
      const snap =
        svfCrack.process(
          white(rng) * 0.4 + crackle(rng, 2.45) * 1.5,
          (2950 * Math.exp(-t * 26) + 460) * jit,
          0.7,
          sr,
          'bp',
        ) * Math.exp(-t * 88)
      const body =
        svfBody.process(
          white(rng) * 0.52 + crackle(rng, 2.9) * 1.25,
          (2050 * Math.exp(-t * 13.5) + 165) * jit,
          0.65,
          sr,
          'lp',
        ) * Math.exp(-t * 18)
      out[i] += softClip(shock * 1.18 + thump * 0.96 + snap * 1.48 + body * 1.08, 1.8, 0.16)
    }
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.018,
        durSec: 0.44,
        f0: 2050 * jit,
        f1: 185,
        q: 0.65,
        mode: 'lp',
        amp: 0.38,
        attackSec: 0.004,
        decayPow: 2.15,
        crackleMix: 0.55,
        cracklePow: 3.0,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.016,
        bodyHz: 480,
        midHz: 1850,
        hiHz: 4250,
        durSec: 0.016,
        amp: 0.22,
        thud: 0.25,
        metalness: 0.4,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.93, 18)
  }

  // Rifleman (5.56), Medic (snappy compact PDW), Grenadier (punchy short-barrel carbine)
  const isMedic = role === 'medic'
  const isGren = role === 'grenadier'
  const len = Math.floor(sr * (isMedic ? 0.36 : 0.46))
  const out = new Float32Array(len)
  const svfCrack = new SVF()
  const svfBody = new SVF()
  const fScale = isMedic ? 1.22 : isGren ? 0.86 : 1.0
  for (let i = 0; i < Math.floor(sr * 0.13); i++) {
    const t = i / sr
    const shock = friedlander(t, (0.0036 / fScale) * jit, 2.15, 0.00009)
    const punch = friedlander(t - 0.0008, (0.011 / fScale) * jit, 2.65, 0.0004)
    const snap =
      svfCrack.process(
        white(rng) * 0.4 + crackle(rng, 2.4) * 1.55,
        (3950 * fScale * Math.exp(-t * 34) + 560) * jit,
        0.72,
        sr,
        'bp',
      ) * Math.exp(-t * 120)
    const body =
      svfBody.process(
        white(rng) * 0.52 + crackle(rng, 2.95) * 1.15,
        (2350 * fScale * Math.exp(-t * 17) + 230) * jit,
        0.65,
        sr,
        'lp',
      ) * Math.exp(-t * 24)
    out[i] += softClip(shock * 1.1 + punch * 0.76 + snap * 1.58 + body * 0.95, 1.72, 0.14)
  }
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.015,
      durSec: isMedic ? 0.27 : 0.35,
      f0: 2650 * fScale * jit,
      f1: 250,
      q: 0.65,
      mode: 'lp',
      amp: 0.32,
      attackSec: 0.004,
      decayPow: 2.25,
      crackleMix: 0.54,
      cracklePow: 3.0,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.92, 15)
}

// ============================================================================
// 3. WEAPON-SPECIFIC DRY MECHANICAL RELOAD & HANDLING FOLEY (ZERO CHIME!)
// ============================================================================

export function synthReloadFoley(
  sr: number,
  weapon: 'vx07' | 'k50' | 'sg12' | 'm90' | 'x4' | 'p42',
  stage: 'magOut' | 'magIn' | 'boltRack',
): Float32Array {
  const rng = makeRng(
    (weapon.charCodeAt(0) * 997 + weapon.charCodeAt(1) * 313 + stage.charCodeAt(3) * 71) >>> 0,
  )

  if (weapon === 'sg12') {
    if (stage === 'boltRack') return synthSG12Pump(sr, 0)
    const len = Math.floor(sr * 0.34)
    const out = new Float32Array(len)
    const clicks = stage === 'magOut' ? [0.015, 0.155] : [0.018, 0.162]
    clicks.forEach((t0, idx) => {
      const pitch = stage === 'magIn' ? 1.06 + idx * 0.06 : 0.96 + idx * 0.05
      // Dry thumb-push of brass-rimmed 12ga shell past steel loading gate into tube spring
      addRailScrape(out, sr, t0, 0.044, 1250 * pitch, 2750 * pitch, 0.34, 155, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: t0 + 0.04,
          bodyHz: 460 * pitch,
          midHz: 1920 * pitch,
          hiHz: 4650 * pitch,
          durSec: 0.016,
          amp: 0.58,
          thud: 0.34,
          metalness: 0.32,
        },
        rng,
      )
    })
    return finalizeMono(out, sr, 0.84, 12)
  }

  if (weapon === 'm90') {
    // M-90 Railgun: magnetic clamp release + coolant purge hiss + heavy battery thunk + industrial HV coil charge!
    const len = Math.floor(sr * (stage === 'boltRack' ? 0.42 : 0.28))
    const out = new Float32Array(len)
    if (stage === 'magOut') {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.004,
          bodyHz: 380,
          midHz: 1620,
          hiHz: 3900,
          durSec: 0.018,
          amp: 0.56,
          thud: 0.4,
          metalness: 0.35,
        },
        rng,
      )
      addNoiseBurst(
        out,
        sr,
        { startSec: 0.014, durSec: 0.17, f0: 5600, f1: 1850, q: 1.25, mode: 'bp', amp: 0.42, decayPow: 1.75 },
        rng,
      )
      addRailScrape(out, sr, 0.042, 0.11, 780, 1750, 0.32, 115, rng)
    } else if (stage === 'magIn') {
      addRailScrape(out, sr, 0.008, 0.072, 880, 1950, 0.34, 125, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.076,
          bodyHz: 220,
          midHz: 1080,
          hiHz: 2950,
          durSec: 0.028,
          amp: 0.72,
          thud: 0.68,
          metalness: 0.32,
        },
        rng,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.095,
          bodyHz: 480,
          midHz: 2350,
          hiHz: 5100,
          durSec: 0.014,
          amp: 0.44,
          thud: 0.25,
          metalness: 0.38,
        },
        rng,
      )
    } else {
      // Industrial HV transformer/capacitor charge buzz (filtered pulse/sawtooth harmonics, ZERO slide-whistle!) + rail lock clack
      const svf = new SVF()
      let ph = 0
      for (let i = 0; i < Math.floor(sr * 0.3); i++) {
        const t = i / sr
        const u = t / 0.3
        const f = 110 + u * 210
        ph += (2 * Math.PI * f) / sr
        const pulse =
          Math.tanh(Math.sin(ph) * 3.5) * 0.55 + Math.sin(ph * 3) * 0.25 + crackle(rng, 2.8) * 0.35
        const y = svf.process(pulse, 450 + u * 2400, 1.8, sr, 'bp')
        out[i] += y * Math.sin(u * Math.PI) * 0.34
      }
      addMechClick(
        out,
        sr,
        {
          startSec: 0.255,
          bodyHz: 320,
          midHz: 1560,
          hiHz: 3950,
          durSec: 0.022,
          amp: 0.74,
          thud: 0.55,
          metalness: 0.4,
        },
        rng,
      )
    }
    return finalizeMono(out, sr, 0.85, 14)
  }

  if (weapon === 'x4') {
    // X-4 Phaser: pressurized thermal steam purge hiss + magnetic cell snap + dry optical relay lock!
    const len = Math.floor(sr * (stage === 'magOut' ? 0.32 : 0.24))
    const out = new Float32Array(len)
    if (stage === 'magOut') {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.004,
          bodyHz: 520,
          midHz: 2150,
          hiHz: 4800,
          durSec: 0.014,
          amp: 0.46,
          thud: 0.28,
          metalness: 0.3,
        },
        rng,
      )
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.01,
          durSec: 0.26,
          f0: 7200,
          f1: 1650,
          q: 0.95,
          mode: 'bp',
          amp: 0.62,
          attackSec: 0.005,
          decayPow: 1.65,
          crackleMix: 0.24,
        },
        rng,
      )
    } else if (stage === 'magIn') {
      addNoiseBurst(
        out,
        sr,
        { startSec: 0.005, durSec: 0.045, f0: 2500, f1: 950, q: 1.3, mode: 'bp', amp: 0.22 },
        rng,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.044,
          bodyHz: 310,
          midHz: 1520,
          hiHz: 3750,
          durSec: 0.02,
          amp: 0.64,
          thud: 0.52,
          metalness: 0.3,
        },
        rng,
      )
    } else {
      // Thermal plasma emitter ignition click + subtle hot hiss stabilization
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.01,
          durSec: 0.14,
          f0: 2200,
          f1: 4200,
          q: 1.5,
          mode: 'bp',
          amp: 0.26,
          attackSec: 0.025,
          crackleMix: 0.35,
        },
        rng,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.12,
          bodyHz: 480,
          midHz: 2450,
          hiHz: 5400,
          durSec: 0.015,
          amp: 0.62,
          thud: 0.3,
          metalness: 0.38,
        },
        rng,
      )
    }
    return finalizeMono(out, sr, 0.84, 12)
  }

  if (weapon === 'p42') {
    // P-42 Lancet: snappy tactical pistol mag drop -> brisk grip mag slap -> crisp high-pitched slide release SNAP!
    const len = Math.floor(sr * (stage === 'boltRack' ? 0.18 : 0.17))
    const out = new Float32Array(len)
    if (stage === 'magOut') {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.003,
          bodyHz: 640,
          midHz: 2750,
          hiHz: 6200,
          durSec: 0.011,
          amp: 0.5,
          thud: 0.2,
          metalness: 0.36,
        },
        rng,
      )
      addRailScrape(out, sr, 0.014, 0.068, 1250, 3450, 0.38, 185, rng)
    } else if (stage === 'magIn') {
      addRailScrape(out, sr, 0.005, 0.042, 1380, 3100, 0.3, 175, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.044,
          bodyHz: 390,
          midHz: 1980,
          hiHz: 4950,
          durSec: 0.017,
          amp: 0.68,
          thud: 0.44,
          metalness: 0.34,
        },
        rng,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.058,
          bodyHz: 720,
          midHz: 3300,
          hiHz: 6850,
          durSec: 0.01,
          amp: 0.44,
          thud: 0.16,
          metalness: 0.44,
        },
        rng,
      )
    } else {
      // Crisp pistol slide-release latch flick + snappy steel slide return SHLIK-CLACK!
      addMechClick(
        out,
        sr,
        {
          startSec: 0.003,
          bodyHz: 680,
          midHz: 2950,
          hiHz: 6500,
          durSec: 0.01,
          amp: 0.42,
          thud: 0.16,
          metalness: 0.42,
        },
        rng,
      )
      addRailScrape(out, sr, 0.014, 0.036, 2250, 5200, 0.42, 260, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.05,
          bodyHz: 560,
          midHz: 2650,
          hiHz: 6350,
          durSec: 0.017,
          amp: 0.78,
          thud: 0.36,
          metalness: 0.48,
        },
        rng,
      )
    }
    return finalizeMono(out, sr, 0.85, 10)
  }

  // Ballistic box-magazine rifles: VX-07 (crisp 5.56 AR-15) vs K-50 (massive heavy steel .50 BMG)
  const heavy = weapon === 'k50'
  const pitch = heavy ? 0.66 : 1.0
  const len = Math.floor(sr * (stage === 'boltRack' ? (heavy ? 0.35 : 0.24) : 0.22))
  const out = new Float32Array(len)

  if (stage === 'magOut') {
    // Crisp mag-release button click + hollow polymer/steel mag sliding out of magwell
    addMechClick(
      out,
      sr,
      {
        startSec: 0.004,
        bodyHz: 440 * pitch,
        midHz: 1950 * pitch,
        hiHz: 4800 * pitch,
        durSec: 0.014,
        amp: 0.52,
        thud: 0.28,
        metalness: 0.32,
      },
      rng,
    )
    addRailScrape(out, sr, 0.018, heavy ? 0.12 : 0.088, 780 * pitch, 2350 * pitch, 0.42, 135, rng)
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.024, durSec: 0.09, f0: 1350 * pitch, f1: 380, q: 1.0, mode: 'bp', amp: 0.24 },
      rng,
    )
  } else if (stage === 'magIn') {
    // Magazine insertion slide + solid palm-seat THOCK + crisp steel mag-catch SNAP!
    addRailScrape(out, sr, 0.006, heavy ? 0.072 : 0.05, 860 * pitch, 2100 * pitch, 0.32, 130, rng)
    addMechClick(
      out,
      sr,
      {
        startSec: heavy ? 0.074 : 0.052,
        bodyHz: 240 * pitch,
        midHz: 1380 * pitch,
        hiHz: 3850 * pitch,
        durSec: heavy ? 0.026 : 0.02,
        amp: 0.72,
        thud: heavy ? 0.72 : 0.56,
        metalness: 0.3,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: heavy ? 0.092 : 0.068,
        bodyHz: 520 * pitch,
        midHz: 2550 * pitch,
        hiHz: 5400 * pitch,
        durSec: 0.012,
        amp: 0.42,
        thud: 0.2,
        metalness: 0.38,
      },
      rng,
    )
  } else {
    if (heavy) {
      // K-50: Heavy charging handle steel grind back -> massive bolt carrier slam home!
      addRailScrape(out, sr, 0.008, 0.105, 680, 1950, 0.48, 155, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.112,
          bodyHz: 320,
          midHz: 1320,
          hiHz: 3250,
          durSec: 0.02,
          amp: 0.54,
          thud: 0.48,
          metalness: 0.36,
        },
        rng,
      )
      addRailScrape(out, sr, 0.155, 0.068, 880, 2350, 0.44, 175, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.22,
          bodyHz: 210,
          midHz: 1180,
          hiHz: 3450,
          durSec: 0.03,
          amp: 0.82,
          thud: 0.75,
          metalness: 0.38,
        },
        rng,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.236,
          bodyHz: 460,
          midHz: 2150,
          hiHz: 4900,
          durSec: 0.015,
          amp: 0.42,
          thud: 0.25,
          metalness: 0.34,
        },
        rng,
      )
    } else {
      // VX-07: Palm bolt-catch slap + rapid steel carrier slide + crisp dry AR-15 chamber KLACK!
      addMechClick(
        out,
        sr,
        {
          startSec: 0.004,
          bodyHz: 340,
          midHz: 1150,
          hiHz: 2800,
          durSec: 0.016,
          amp: 0.38,
          thud: 0.48,
          metalness: 0.12,
        },
        rng,
      )
      addRailScrape(out, sr, 0.022, 0.052, 1650, 3950, 0.42, 215, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.072,
          bodyHz: 360,
          midHz: 1780,
          hiHz: 4650,
          durSec: 0.022,
          amp: 0.78,
          thud: 0.52,
          metalness: 0.42,
        },
        rng,
      )
      // Very subtle authentic AR buffer spring vibration
      addModes(
        out,
        sr,
        0.078,
        [
          [430, 0.048, 0.042],
          [875, 0.036, 0.028],
        ],
        rng,
        0.02,
      )
    }
  }
  return finalizeMono(out, sr, 0.86, 12)
}

/** Crisp dry-fire hammer/striker drop click (ballistic) or dry electronic relay lock (energy) */
export function synthDryFire(sr: number, energy: boolean): Float32Array {
  const rng = makeRng(energy ? 0xd0e1 : 0xd0b1)
  const len = Math.floor(sr * 0.085)
  const out = new Float32Array(len)
  if (energy) {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.002,
        bodyHz: 620,
        midHz: 2450,
        hiHz: 5200,
        durSec: 0.012,
        amp: 0.52,
        thud: 0.2,
        metalness: 0.3,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.034,
        bodyHz: 480,
        midHz: 1920,
        hiHz: 4200,
        durSec: 0.012,
        amp: 0.44,
        thud: 0.2,
        metalness: 0.25,
      },
      rng,
    )
  } else {
    // Dry 4ms steel firing pin / hammer strike TIK!
    addMechClick(
      out,
      sr,
      {
        startSec: 0.001,
        bodyHz: 750,
        midHz: 2950,
        hiHz: 6400,
        durSec: 0.011,
        amp: 0.72,
        thud: 0.18,
        metalness: 0.42,
      },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.82, 8)
}

/** Realistic cloth/sling/polymer/metal handling foley for weapon draws */
export function synthWeaponDraw(
  sr: number,
  kind:
    'rifle' | 'heavy' | 'shotgun' | 'pistol' | 'railgun' | 'phaser' | 'blade' | 'katana' | 'breacher' | 'arc',
): Float32Array {
  const rng = makeRng(kind.charCodeAt(0) * 8191 + kind.length * 131)
  const len = Math.floor(sr * (kind === 'katana' || kind === 'heavy' ? 0.32 : 0.24))
  const out = new Float32Array(len)

  // Tactical nylon vest / glove cloth sweep
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.005,
      durSec: 0.14,
      f0: kind === 'heavy' ? 1100 : 1800,
      f1: 340,
      q: 0.85,
      mode: 'bp',
      amp: 0.32,
      attackSec: 0.02,
      decayPow: 1.6,
    },
    rng,
  )

  if (kind === 'blade' || kind === 'katana') {
    // Authentic high-carbon steel unsheathe sliding past scabbard mouth (whisper-sharp scrape + faint high shimmer)
    const hi = kind === 'katana' ? 1.24 : 0.94
    addRailScrape(out, sr, 0.012, 0.175, 2600 * hi, 6900 * hi, 0.44, 260, rng)
    addModes(
      out,
      sr,
      0.04,
      [
        [3950 * hi, 0.068, 0.075],
        [6420 * hi, 0.052, 0.068],
        [8950 * hi, 0.036, 0.045],
      ],
      rng,
      0.015,
    )
  } else if (kind === 'breacher') {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.012, durSec: 0.12, f0: 3400, f1: 980, q: 1.2, mode: 'bp', amp: 0.32, attackSec: 0.015 },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.088,
        bodyHz: 210,
        midHz: 940,
        hiHz: 2450,
        durSec: 0.028,
        amp: 0.72,
        thud: 0.72,
        metalness: 0.32,
      },
      rng,
    )
  } else if (kind === 'arc') {
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.012,
        durSec: 0.17,
        f0: 5400,
        f1: 1850,
        q: 1.35,
        mode: 'bp',
        amp: 0.44,
        crackleMix: 0.76,
        cracklePow: 2.5,
      },
      rng,
    )
  } else if (kind === 'railgun' || kind === 'phaser') {
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.014,
        durSec: 0.13,
        f0: 1400,
        f1: 3200,
        q: 1.4,
        mode: 'bp',
        amp: 0.24,
        attackSec: 0.025,
        crackleMix: 0.3,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.095,
        bodyHz: 360,
        midHz: 1750,
        hiHz: 4200,
        durSec: 0.018,
        amp: 0.56,
        thud: 0.36,
        metalness: 0.35,
      },
      rng,
    )
  } else if (kind === 'pistol') {
    // Fast kydex holster zip draw + crisp compact slide safety tick
    addRailScrape(out, sr, 0.012, 0.072, 1650, 4200, 0.34, 210, rng)
    addMechClick(
      out,
      sr,
      {
        startSec: 0.068,
        bodyHz: 620,
        midHz: 2850,
        hiHz: 6400,
        durSec: 0.012,
        amp: 0.52,
        thud: 0.2,
        metalness: 0.42,
      },
      rng,
    )
  } else {
    // Ballistic firearms: dry polymer/steel sling shoulder + safety selector click / forend rattle
    const p = kind === 'heavy' ? 0.68 : kind === 'shotgun' ? 0.86 : 1.0
    addMechClick(
      out,
      sr,
      {
        startSec: 0.068,
        bodyHz: 380 * p,
        midHz: 1850 * p,
        hiHz: 4550 * p,
        durSec: 0.016,
        amp: 0.48,
        thud: 0.35,
        metalness: 0.3,
      },
      rng,
    )
    if (kind === 'shotgun' || kind === 'heavy') {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.132,
          bodyHz: 310 * p,
          midHz: 1480 * p,
          hiHz: 3650 * p,
          durSec: 0.018,
          amp: 0.44,
          thud: 0.4,
          metalness: 0.3,
        },
        rng,
      )
    }
  }
  return finalizeMono(out, sr, 0.78, 12)
}

export function synthAdsRustle(sr: number, raise: boolean): Float32Array {
  const rng = makeRng(raise ? 0xad51 : 0xad50)
  const len = Math.floor(sr * 0.11)
  const out = new Float32Array(len)
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.004,
      durSec: 0.082,
      f0: raise ? 1850 : 1380,
      f1: raise ? 580 : 390,
      q: 0.95,
      mode: 'bp',
      amp: raise ? 0.42 : 0.32,
      attackSec: 0.016,
      decayPow: 1.6,
    },
    rng,
  )
  addMechClick(
    out,
    sr,
    {
      startSec: raise ? 0.042 : 0.024,
      bodyHz: 420,
      midHz: 1950,
      hiHz: 4400,
      durSec: 0.01,
      amp: 0.18,
      thud: 0.15,
      metalness: 0.22,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.65, 10)
}

// ============================================================================
// 4. REALISTIC BALLISTIC & MATERIAL IMPACTS (METAL, CONCRETE, SAND, ARMOR, FLESH)
// ============================================================================

export function synthImpactMetal(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x3e7a10 + variant * 2897)
  const len = Math.floor(sr * 0.28)
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  // 1. Violent supersonic bullet-on-steel SMACK + corrugated panel impact thump
  const svf = new SVF()
  const svfClang = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.07); i++) {
    const t = i / sr
    const shock = friedlander(t, 0.002 * jit, 2.4, 0.00007)
    const panelThump = friedlander(t - 0.0008, 0.0085 * jit, 2.7, 0.00035)
    const smack =
      svf.process(
        crackle(rng, 2.2) * 1.65 + white(rng) * 0.35,
        (4200 * Math.exp(-t * 24) + 900) * jit,
        0.85,
        sr,
        'bp',
      ) * Math.exp(-t * 78)
    const gritClang =
      svfClang.process(white(rng) * 0.55 + crackle(rng, 2.6) * 1.15, 1850 * jit, 2.6, sr, 'bp') *
      Math.exp(-t * 42)
    out[i] += softClip(shock * 1.0 + panelThump * 0.72 + smack * 1.25 + gritClang * 0.72, 1.6, 0.1)
  }

  // 2. Short damped sheet-steel resonance (18-44ms max — authentic steel container clang, ZERO church-bell dong!)
  addModes(
    out,
    sr,
    0.001,
    [
      [430 * jit, 0.028, 0.11],
      [740 * jit, 0.036, 0.13],
      [1185 * jit, 0.044, 0.14],
      [1720 * jit, 0.038, 0.12],
      [2540 * jit, 0.03, 0.11],
      [3680 * jit, 0.022, 0.08],
      [5120 * jit, 0.015, 0.05],
    ],
    rng,
    0.035,
  )

  // Occasional authentic gritty grazing ricochet zing on variant 2
  if (variant === 2) {
    const svfRic = new SVF()
    let ph = 0
    const ricStart = Math.floor(sr * 0.01)
    const ricEnd = Math.floor(sr * 0.2)
    const ricLen = Math.max(1, ricEnd - ricStart)
    for (let i = ricStart; i < ricEnd; i++) {
      const u = (i - ricStart) / ricLen
      const f = (3850 - 2450 * Math.pow(u, 0.62)) * jit
      ph += (2 * Math.PI * (f + white(rng) * 85)) / sr
      const env = Math.sin(Math.min(1, u * 6) * (Math.PI / 2)) * Math.pow(1 - u, 1.85)
      const ric = svfRic.process(Math.tanh(Math.sin(ph) * 2.1) * 0.7 + white(rng) * 0.35, f, 2.8, sr, 'bp')
      out[i] += ric * env * 0.22
    }
  }

  return finalizeMono(out, sr, 0.9, 14)
}

export function synthImpactConcrete(sr: number, variant: number): Float32Array {
  const rng = makeRng(0xc09c00 + variant * 3191)
  const len = Math.floor(sr * 0.34)
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  // 1. Sharp brittle stone chip CRACK + solid concrete slab thud
  const svfCrack = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.045); i++) {
    const t = i / sr
    const thud = friedlander(t, 0.0065 * jit, 2.7, 0.00025)
    const crack =
      svfCrack.process(
        crackle(rng, 2.2) * 1.65 + white(rng) * 0.35,
        (3600 * Math.exp(-t * 32) + 680) * jit,
        0.85,
        sr,
        'bp',
      ) * Math.exp(-t * 95)
    out[i] += softClip(thud * 0.72 + crack * 1.25, 1.5, 0.1)
  }

  // 2. Concrete dust puff
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.006,
      durSec: 0.11,
      f0: 2100 * jit,
      f1: 380,
      q: 0.8,
      mode: 'bp',
      amp: 0.34,
      crackleMix: 0.45,
    },
    rng,
  )

  // 3. Cascading falling concrete masonry chips & pebbles (dry noise-excited stone clicks!)
  const numChips = 14 + Math.floor(rng() * 8)
  for (let c = 0; c < numChips; c++) {
    const tChip = 0.022 + Math.pow(rng(), 1.35) * 0.24
    const fChip = (2100 + rng() * 4200) * jit
    const aChip = (0.08 + rng() * 0.14) * (1 - tChip * 2.5)
    if (aChip > 0.015) {
      addNoiseBurst(
        out,
        sr,
        {
          startSec: tChip,
          durSec: 0.006 + rng() * 0.007,
          f0: fChip,
          f1: fChip * 0.6,
          q: 1.8,
          mode: 'bp',
          amp: aChip,
          crackleMix: 0.7,
        },
        rng,
      )
    }
  }

  // Rare gritty desert concrete ricochet whine on variant 2
  if (variant === 2) {
    const svfRic = new SVF()
    let ph = 0
    const ricStart = Math.floor(sr * 0.016)
    const ricEnd = Math.floor(sr * 0.22)
    const ricLen = Math.max(1, ricEnd - ricStart)
    for (let i = ricStart; i < ricEnd; i++) {
      const u = (i - ricStart) / ricLen
      const f = (3050 - 1880 * Math.pow(u, 0.68)) * jit
      ph += (2 * Math.PI * (f + white(rng) * 70)) / sr
      const env = Math.sin(Math.min(1, u * 6) * (Math.PI / 2)) * Math.pow(1 - u, 1.9)
      out[i] +=
        svfRic.process(Math.tanh(Math.sin(ph) * 1.9) * 0.75 + white(rng) * 0.3, f, 3.0, sr, 'bp') * env * 0.18
    }
  }

  return finalizeMono(out, sr, 0.88, 14)
}

export function synthImpactSand(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x5a9d00 + variant * 2411)
  const len = Math.floor(sr * 0.26)
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  for (let i = 0; i < Math.floor(sr * 0.048); i++) {
    const t = i / sr
    out[i] += friedlander(t, 0.0105 * jit, 2.5, 0.00038) * 1.02
  }
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.003,
      durSec: 0.14,
      f0: 1350 * jit,
      f1: 230,
      q: 0.75,
      mode: 'lp',
      amp: 0.58,
      attackSec: 0.003,
      decayPow: 2.0,
      crackleMix: 0.35,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.016,
      durSec: 0.19,
      f0: 5400 * jit,
      f1: 1800,
      q: 0.85,
      mode: 'bp',
      amp: 0.24,
      attackSec: 0.018,
      decayPow: 1.9,
      crackleMix: 0.65,
      cracklePow: 3.1,
    },
    rng,
  )

  return finalizeMono(out, sr, 0.86, 14)
}

/** Dense composite Level IV ceramic plate strike & violent brittle ceramic fracture shatter (ZERO chimes!) */
export function synthImpactArmor(sr: number, broken: boolean, variant: number): Float32Array {
  const rng = makeRng((broken ? 0xa2b00 : 0xa2a00) + variant * 1993)
  const len = Math.floor(sr * (broken ? 0.32 : 0.16))
  const out = new Float32Array(len)
  const jit = 0.95 + rng() * 0.1

  // Dense composite Kevlar/ceramic strike THOCK-CRACK
  for (let i = 0; i < Math.floor(sr * 0.032); i++) {
    const t = i / sr
    out[i] += softClip(friedlander(t, 0.0048 * jit, 2.5, 0.0001) * 1.25, 1.55, 0.1)
  }
  addMechClick(
    out,
    sr,
    {
      startSec: 0.001,
      bodyHz: 340 * jit,
      midHz: 1380 * jit,
      hiHz: 3550 * jit,
      durSec: 0.022,
      amp: 0.72,
      thud: 0.58,
      metalness: 0.25,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.002,
      durSec: broken ? 0.14 : 0.065,
      f0: 3800 * jit,
      f1: 480,
      q: 1.0,
      mode: 'bp',
      amp: 0.46,
      crackleMix: 0.62,
      cracklePow: 2.5,
    },
    rng,
  )

  if (broken) {
    // Catastrophic ceramic SAPI plate fracture: explosive dry brittle porcelain/stone cracking snaps!
    for (let s = 0; s < 20; s++) {
      const tShard = 0.003 + Math.pow(rng(), 1.55) * 0.175
      const fShard = (2600 + rng() * 5800) * jit
      const amp = (0.14 + rng() * 0.22) * (1 - tShard * 3.4)
      if (amp > 0.02) {
        addNoiseBurst(
          out,
          sr,
          {
            startSec: tShard,
            durSec: 0.005 + rng() * 0.008,
            f0: fShard,
            f1: fShard * 0.52,
            q: 1.9,
            mode: 'bp',
            amp,
            attackSec: 0.0002,
            decayPow: 2.6,
            crackleMix: 0.82,
            cracklePow: 2.2,
          },
          rng,
        )
      }
    }
    // Heavy trauma backing-plate dull metallic knock
    addMechClick(
      out,
      sr,
      {
        startSec: 0.008,
        bodyHz: 420 * jit,
        midHz: 1180 * jit,
        hiHz: 2850 * jit,
        durSec: 0.028,
        amp: 0.5,
        thud: 0.5,
        metalness: 0.38,
      },
      rng,
    )
  }

  return finalizeMono(out, sr, 0.92, 16)
}

export function synthImpactFlesh(
  sr: number,
  kind: 'hit' | 'headshot' | 'headPop' | 'vital' | 'sever',
  variant: number,
): Float32Array {
  const rng = makeRng(kind.charCodeAt(0) * 5113 + kind.length * 919 + variant * 1777)
  const heavy = kind === 'headPop' || kind === 'sever'
  const len = Math.floor(sr * (heavy ? 0.28 : 0.19))
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  // 1. Visceral damp ballistic flesh thud (meatier low-mid body!)
  for (let i = 0; i < Math.floor(sr * 0.05); i++) {
    const t = i / sr
    out[i] += softClip(
      friedlander(t, (kind === 'hit' ? 0.0095 : 0.0078) * jit, 2.5, 0.00025) * (heavy ? 1.28 : 1.05),
      1.45,
      0.12,
    )
  }
  // 2. Tight tissue slap / wet meat impact
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.001,
      durSec: 0.075,
      f0: (kind === 'hit' ? 1450 : 1700) * jit,
      f1: 220,
      q: 0.9,
      mode: 'bp',
      amp: 0.58,
      attackSec: 0.0006,
      decayPow: 2.1,
      crackleMix: 0.36,
    },
    rng,
  )

  if (kind === 'headshot' || kind === 'headPop' || kind === 'vital' || kind === 'sever') {
    const cracks = kind === 'headPop' ? 12 : kind === 'sever' ? 10 : 6
    for (let k = 0; k < cracks; k++) {
      const tc = 0.002 + rng() * (heavy ? 0.048 : 0.022)
      addNoiseBurst(
        out,
        sr,
        {
          startSec: tc,
          durSec: 0.011 + rng() * 0.012,
          f0: (2800 + rng() * 2400) * jit,
          f1: 720,
          q: 1.5,
          mode: 'bp',
          amp: heavy ? 0.36 : 0.28,
          attackSec: 0.0002,
          decayPow: 2.8,
          crackleMix: 0.78,
          cracklePow: 2.4,
        },
        rng,
      )
    }
  }

  if (heavy) {
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.012,
        durSec: 0.2,
        f0: 2400 * jit,
        f1: 380,
        q: 1.15,
        mode: 'bp',
        amp: 0.42,
        attackSec: 0.008,
        decayPow: 1.9,
        crackleMix: 0.62,
        cracklePow: 2.7,
      },
      rng,
    )
  }

  return finalizeMono(out, sr, 0.9, 12)
}

export function synthImpactThermal(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x74e00 + variant * 1871)
  const len = Math.floor(sr * 0.28)
  const out = new Float32Array(len)
  const jit = 0.95 + rng() * 0.1

  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0,
      durSec: 0.035,
      f0: 5600 * jit,
      f1: 1400,
      q: 1.1,
      mode: 'bp',
      amp: 0.68,
      attackSec: 0.0004,
      crackleMix: 0.75,
      cracklePow: 2.3,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.008,
      durSec: 0.24,
      f0: 6400 * jit,
      f1: 1950,
      q: 0.8,
      mode: 'hp',
      amp: 0.44,
      attackSec: 0.006,
      decayPow: 1.75,
      crackleMix: 0.58,
      cracklePow: 2.9,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    { startSec: 0.005, durSec: 0.14, f0: 680 * jit, f1: 190, q: 1.2, mode: 'bp', amp: 0.25 },
    rng,
  )
  return finalizeMono(out, sr, 0.88, 16)
}

// ============================================================================
// 5. SUPERSONIC BULLET WHIZ, CASINGS, EXPLOSIONS, FOOTSTEPS & FOLEY
// ============================================================================

/** Terrifying authentic supersonic near-miss bullet N-wave CRACK + ultra-fast Doppler zip! */
export function synthBulletWhiz(sr: number, variant: number): Float32Array {
  const rng = makeRng(0xb011e7 + variant * 2713)
  const len = Math.floor(sr * 0.15)
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  const svfCrack = new SVF()
  const svfZip = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.025); i++) {
    const t = i / sr
    const nWave = friedlander(t, 0.0013 * jit, 2.3, 0.00005)
    const crack =
      svfCrack.process(crackle(rng, 2.15) * 1.75 + white(rng) * 0.25, 4800 * jit, 0.85, sr, 'bp') *
      Math.exp(-t * 175)
    out[i] += softClip(nWave * 1.18 + crack * 1.5, 1.85, 0.1)
  }

  const zipStart = Math.floor(sr * 0.006)
  const zipLen = Math.max(1, len - zipStart)
  for (let i = zipStart; i < len; i++) {
    const u = (i - zipStart) / zipLen
    const f = 3500 * Math.pow(0.13, Math.pow(u, 0.68)) * jit
    const env = Math.sin(Math.min(1, u * 6.5) * (Math.PI / 2)) * Math.pow(1 - u, 1.9)
    const z = svfZip.process(white(rng) * 0.72 + crackle(rng, 2.8) * 0.55, f, 3.2, sr, 'bp')
    out[i] += z * env * 0.58
  }

  return finalizeMono(out, sr, 0.94, 12)
}

/** Realistic crisp short-decay brass casing & shotgun hull bounces (ZERO windchime ring!) */
export function synthCasing(
  sr: number,
  kind: 'rifle' | 'heavy' | 'shotgun' | 'pistol',
  surface: 'concrete' | 'sand',
  variant: number,
): Float32Array {
  const rng = makeRng((kind.charCodeAt(0) * 6007 + surface.charCodeAt(0) * 977 + variant * 1361) >>> 0)
  const hard = surface === 'concrete'
  const len = Math.floor(sr * (hard ? 0.11 : 0.07))
  const out = new Float32Array(len)
  const jit = 0.95 + rng() * 0.1

  if (kind === 'shotgun') {
    // Hollow plastic polymer hull clack-tok + faint dry brass head tap
    addMechClick(
      out,
      sr,
      {
        startSec: 0.001,
        bodyHz: 480 * jit,
        midHz: 1450 * jit,
        hiHz: 3650 * jit,
        durSec: hard ? 0.016 : 0.012,
        amp: 0.62,
        thud: 0.34,
        metalness: hard ? 0.25 : 0.1,
      },
      rng,
    )
    if (hard) {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.036,
          bodyHz: 520 * jit,
          midHz: 1620 * jit,
          hiHz: 3950 * jit,
          durSec: 0.012,
          amp: 0.34,
          thud: 0.2,
          metalness: 0.2,
        },
        rng,
      )
    }
  } else {
    // Crisp high-frequency dry brass tink-tik (tight 8-14ms decay + rapid settling micro-bounce on concrete!)
    const heavy = kind === 'heavy'
    const pistol = kind === 'pistol'
    const base = (heavy ? 0.62 : pistol ? 1.38 : 1.0) * jit
    const dec = (heavy ? 1.35 : pistol ? 0.78 : 1.0) * (hard ? 1.0 : 0.35)
    addMechClick(
      out,
      sr,
      {
        startSec: 0.001,
        bodyHz: 1600 * base,
        midHz: 4600 * base,
        hiHz: 8800 * base,
        durSec: 0.01,
        amp: 0.55,
        thud: 0.08,
        metalness: 0.55,
      },
      rng,
    )
    addModes(
      out,
      sr,
      0.001,
      [
        [5250 * base, 0.011 * dec, hard ? 0.18 : 0.09],
        [7840 * base, 0.009 * dec, hard ? 0.16 : 0.07],
        [10850 * base, 0.006 * dec, hard ? 0.12 : 0.03],
      ],
      rng,
      0.03,
    )
    if (hard) {
      const t2 = 0.028 + rng() * 0.022
      addMechClick(
        out,
        sr,
        {
          startSec: t2,
          bodyHz: 1800 * base,
          midHz: 4950 * base,
          hiHz: 9400 * base,
          durSec: 0.008,
          amp: 0.34,
          thud: 0.05,
          metalness: 0.5,
        },
        rng,
      )
      addModes(
        out,
        sr,
        t2,
        [
          [5420 * base, 0.008 * dec, 0.1],
          [8150 * base, 0.006 * dec, 0.08],
        ],
        rng,
        0.03,
      )
    } else {
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.001,
          durSec: 0.032,
          f0: 2800,
          f1: 880,
          q: 1.0,
          mode: 'bp',
          amp: 0.28,
          crackleMix: 0.55,
        },
        rng,
      )
    }
  }
  return finalizeMono(out, sr, 0.78, 8)
}

/** Realistic M67 Composition-B Frag Grenade Detonation: blinding HE crack + sub concussion + shrapnel + raining debris */
export function synthExplosion(sr: number, variant: number): Float32Array {
  const rng = makeRng(0xe89105 + variant * 4999)
  const len = Math.floor(sr * 1.95)
  const out = new Float32Array(len)
  const jit = 0.96 + rng() * 0.08

  const svfCrack = new SVF()
  const svfBlast = new SVF()
  const svfSub = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.75); i++) {
    const t = i / sr
    const heCrack = friedlander(t, 0.0045 * jit, 1.9, 0.00008)
    const pressureWave = friedlander(t - 0.002, 0.042 * jit, 1.85, 0.0008)
    const sub =
      svfSub.process(white(rng) * 0.8 + crackle(rng, 2.3) * 0.65, 88 * jit, 0.85, sr, 'lp') *
      (t < 0.004 ? t / 0.004 : 1) *
      Math.exp(-t * 4.4)
    const crack =
      svfCrack.process(
        crackle(rng, 2.2) * 1.65 + white(rng) * 0.35,
        (3800 * Math.exp(-t * 18) + 460) * jit,
        0.65,
        sr,
        'bp',
      ) * Math.exp(-t * 38)
    const blast =
      svfBlast.process(
        white(rng) * 0.5 + crackle(rng, 2.8) * 1.35,
        (2200 * Math.exp(-t * 4.8) + 95) * jit,
        0.62,
        sr,
        'lp',
      ) *
      (t < 0.0025 ? t / 0.0025 : 1) *
      Math.exp(-t * 5.2)

    out[i] += softClip(
      heCrack * 1.25 + pressureWave * 1.15 + sub * 1.1 + crack * 1.45 + blast * 1.1,
      2.05,
      0.16,
    )
  }

  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.014,
      durSec: 0.24,
      f0: 5400 * jit,
      f1: 1150,
      q: 1.1,
      mode: 'bp',
      amp: 0.36,
      attackSec: 0.004,
      decayPow: 2.1,
      crackleMix: 0.72,
      cracklePow: 2.6,
    },
    rng,
  )

  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.12,
      durSec: 1.45,
      f0: 980 * jit,
      f1: 72,
      q: 0.65,
      mode: 'lp',
      amp: 0.42,
      attackSec: 0.04,
      decayPow: 2.0,
      crackleMix: 0.48,
      cracklePow: 3.0,
    },
    rng,
  )
  for (let d = 0; d < 36; d++) {
    const td = 0.22 + Math.pow(rng(), 1.15) * 1.35
    const amp = (0.03 + rng() * 0.085) * Math.max(0.15, 1 - td * 0.55)
    addNoiseBurst(
      out,
      sr,
      {
        startSec: td,
        durSec: 0.012 + rng() * 0.02,
        f0: 1800 + rng() * 4400,
        f1: 520,
        q: 1.4,
        mode: 'bp',
        amp,
        attackSec: 0.0005,
        crackleMix: 0.6,
      },
      rng,
    )
  }

  return finalizeMono(out, sr, 0.96, 60)
}

/** Realistic heel-to-toe surface-aware tactical boot footsteps (concrete, sand, steel deck) */
export function synthFootstep(
  sr: number,
  surface: 'concrete' | 'sand' | 'metal',
  heavy: boolean,
  variant: number,
): Float32Array {
  const rng = makeRng((surface.charCodeAt(0) * 4441 + (heavy ? 777 : 333) + variant * 1237) >>> 0)
  const len = Math.floor(sr * (surface === 'sand' ? 0.15 : 0.12))
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12
  const w = heavy ? 0.8 : 1.0

  if (surface === 'concrete') {
    for (let i = 0; i < Math.floor(sr * 0.032); i++) {
      const t = i / sr
      out[i] += friedlander(t, 0.0068 / w, 2.8, 0.0005) * (heavy ? 0.9 : 0.68)
    }
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.001,
        durSec: 0.034,
        f0: 2100 * jit,
        f1: 480,
        q: 1.2,
        mode: 'bp',
        amp: 0.44,
        crackleMix: 0.4,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.025,
        durSec: 0.038,
        f0: 1550 * jit,
        f1: 360,
        q: 1.1,
        mode: 'bp',
        amp: 0.3,
        crackleMix: 0.35,
      },
      rng,
    )
  } else if (surface === 'metal') {
    // Heavy hollow corrugated container deck boot stomp (short dry steel thud, zero boing!)
    for (let i = 0; i < Math.floor(sr * 0.038); i++) {
      const t = i / sr
      out[i] += friedlander(t, 0.009 / w, 2.5, 0.00045) * 0.95
    }
    addMechClick(
      out,
      sr,
      {
        startSec: 0.002,
        bodyHz: 195 * jit * w,
        midHz: 720 * jit,
        hiHz: 2150 * jit,
        durSec: 0.028,
        amp: 0.54,
        thud: 0.55,
        metalness: 0.32,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.022, durSec: 0.035, f0: 1650 * jit, f1: 420, q: 1.1, mode: 'bp', amp: 0.28 },
      rng,
    )
  } else {
    for (let i = 0; i < Math.floor(sr * 0.04); i++) {
      const t = i / sr
      out[i] += friedlander(t, 0.011 / w, 2.6, 0.0012) * (heavy ? 0.72 : 0.54)
    }
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.004,
        durSec: 0.095,
        f0: 2650 * jit,
        f1: 520,
        q: 0.85,
        mode: 'bp',
        amp: 0.48,
        attackSec: 0.008,
        decayPow: 1.7,
        crackleMix: 0.62,
        cracklePow: 2.8,
      },
      rng,
    )
    for (let g = 0; g < 10; g++) {
      const tg = 0.008 + rng() * 0.078
      addNoiseBurst(
        out,
        sr,
        {
          startSec: tg,
          durSec: 0.008 + rng() * 0.008,
          f0: 3200 + rng() * 3400,
          f1: 1100,
          q: 1.6,
          mode: 'bp',
          amp: 0.14 + rng() * 0.12,
          crackleMix: 0.7,
        },
        rng,
      )
    }
  }

  return finalizeMono(out, sr, 0.82, 10)
}

/** Heavy cast-iron M67 frag grenade floor bounce (dull dense iron clunk-tok, zero chime!) */
export function synthGrenadeBounce(sr: number, surface: 'concrete' | 'sand', variant: number): Float32Array {
  const rng = makeRng(0x67e9b + surface.charCodeAt(0) * 419 + variant * 1117)
  const hard = surface === 'concrete'
  const len = Math.floor(sr * 0.11)
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  for (let i = 0; i < Math.floor(sr * 0.025); i++) {
    const t = i / sr
    out[i] += friedlander(t, 0.0055 * jit, 2.7, 0.0002) * (hard ? 0.92 : 0.76)
  }
  addMechClick(
    out,
    sr,
    {
      startSec: 0.001,
      bodyHz: (hard ? 380 : 280) * jit,
      midHz: (hard ? 1150 : 780) * jit,
      hiHz: (hard ? 2650 : 1650) * jit,
      durSec: hard ? 0.018 : 0.014,
      amp: hard ? 0.68 : 0.44,
      thud: 0.56,
      metalness: hard ? 0.34 : 0.14,
    },
    rng,
  )
  if (!hard) {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.001, durSec: 0.05, f0: 1400, f1: 360, q: 0.9, mode: 'bp', amp: 0.38, crackleMix: 0.48 },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.84, 10)
}

/** Dry metallic grenade cotter-pin pull & safety spoon release tick */
export function synthGrenadePin(sr: number): Float32Array {
  const rng = makeRng(0x67e911)
  const len = Math.floor(sr * 0.2)
  const out = new Float32Array(len)
  addRailScrape(out, sr, 0.004, 0.038, 2800, 6000, 0.36, 240, rng)
  addMechClick(
    out,
    sr,
    {
      startSec: 0.04,
      bodyHz: 920,
      midHz: 3450,
      hiHz: 6800,
      durSec: 0.012,
      amp: 0.56,
      thud: 0.12,
      metalness: 0.48,
    },
    rng,
  )
  // Safety spoon spring flip-off tick (~100ms)
  addMechClick(
    out,
    sr,
    {
      startSec: 0.1,
      bodyHz: 740,
      midHz: 2550,
      hiHz: 5400,
      durSec: 0.016,
      amp: 0.5,
      thud: 0.15,
      metalness: 0.52,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.82, 12)
}

/** Ragdoll body collapse thud: heavy torso weight + plate-carrier/gear flop + ground scuff */
export function synthBodyThud(sr: number, surface: 'concrete' | 'sand', variant: number): Float32Array {
  const rng = makeRng(0xb0d700 + surface.charCodeAt(0) * 313 + variant * 1609)
  const len = Math.floor(sr * 0.28)
  const out = new Float32Array(len)
  const jit = 0.88 + (variant % 4) * 0.065 + (rng() - 0.5) * 0.05

  for (let i = 0; i < Math.floor(sr * 0.08); i++) {
    const t = i / sr
    out[i] += softClip(friedlander(t, 0.018 * jit, 2.3, 0.0012) * 1.15, 1.35, 0.1)
  }
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.004,
      durSec: 0.16,
      f0: surface === 'concrete' ? 1250 * jit : 1650 * jit,
      f1: 180,
      q: 0.75,
      mode: 'lp',
      amp: 0.54,
      attackSec: 0.006,
      decayPow: 1.8,
      crackleMix: surface === 'sand' ? 0.55 : 0.28,
    },
    rng,
  )
  addMechClick(
    out,
    sr,
    {
      startSec: 0.014,
      bodyHz: 320 * jit,
      midHz: 1180 * jit,
      hiHz: 2650 * jit,
      durSec: 0.016,
      amp: 0.24,
      thud: 0.3,
      metalness: 0.2,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.86, 16)
}

/**
 * Multi-layered surface-aware 3D ragdoll wall/floor slam, head/helmet knock, and secondary limb slap.
 * Handles concrete, desert sand, and corrugated steel shipping containers cleanly with zero chime overhang.
 */
export function synthBodyImpact(
  sr: number,
  surface: 'concrete' | 'sand' | 'metal',
  kind: 'heavy' | 'head' | 'limb',
  variant: number,
): Float32Array {
  const rng = makeRng(
    (0xb0d900 + surface.charCodeAt(0) * 521 + kind.charCodeAt(0) * 193 + variant * 1499) >>> 0,
  )
  const jit = 0.88 + (variant % 4) * 0.065 + (rng() - 0.5) * 0.05

  if (kind === 'heavy') {
    const len = Math.floor(sr * (surface === 'metal' ? 0.34 : 0.28))
    const out = new Float32Array(len)
    // Heavy chest/pelvis soft-tissue & armor weight impact
    for (let i = 0; i < Math.floor(sr * 0.085); i++) {
      const t = i / sr
      out[i] += softClip(friedlander(t, 0.019 * jit, 2.25, 0.001) * 1.2, 1.4, 0.1)
    }
    if (surface === 'metal') {
      // Corrugated steel shipping-container hollow wall-slam panel boom + tactical gear clack!
      addMechClick(
        out,
        sr,
        {
          startSec: 0.002,
          bodyHz: 165 * jit,
          midHz: 620 * jit,
          hiHz: 1950 * jit,
          durSec: 0.048,
          amp: 0.72,
          thud: 0.75,
          metalness: 0.42,
        },
        rng,
      )
      addModes(
        out,
        sr,
        0.002,
        [
          [148 * jit, 0.072, 0.22],
          [285 * jit, 0.055, 0.16],
          [560 * jit, 0.036, 0.09],
        ],
        rng,
        0.03,
      )
      addNoiseBurst(
        out,
        sr,
        { startSec: 0.004, durSec: 0.14, f0: 1850 * jit, f1: 320, q: 1.0, mode: 'bp', amp: 0.36 },
        rng,
      )
    } else if (surface === 'concrete') {
      // Dense concrete slap + ceramic plate-carrier gear clack
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.002,
          durSec: 0.14,
          f0: 1180 * jit,
          f1: 180,
          q: 0.85,
          mode: 'lp',
          amp: 0.56,
          crackleMix: 0.3,
        },
        rng,
      )
    } else {
      // Desert sand/gravel compression + flying sand scatter
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.004,
          durSec: 0.18,
          f0: 1680 * jit,
          f1: 210,
          q: 0.75,
          mode: 'lp',
          amp: 0.56,
          attackSec: 0.006,
          decayPow: 1.8,
          crackleMix: 0.56,
        },
        rng,
      )
    }
    // Tactical plate-carrier / webbing gear clatter right behind body contact
    addMechClick(
      out,
      sr,
      {
        startSec: 0.016,
        bodyHz: 320 * jit,
        midHz: 1240 * jit,
        hiHz: 2950 * jit,
        durSec: 0.018,
        amp: 0.28,
        thud: 0.32,
        metalness: 0.24,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.88, 18)
  }

  if (kind === 'head') {
    // Crisp dry skull / tactical helmet knock against concrete, steel, or sand
    const len = Math.floor(sr * 0.16)
    const out = new Float32Array(len)
    for (let i = 0; i < Math.floor(sr * 0.032); i++) {
      const t = i / sr
      out[i] += softClip(friedlander(t, 0.0072 * jit, 2.6, 0.0003) * 0.95, 1.35, 0.08)
    }
    const hard = surface !== 'sand'
    addMechClick(
      out,
      sr,
      {
        startSec: 0.001,
        bodyHz: (surface === 'metal' ? 320 : hard ? 240 : 180) * jit,
        midHz: (surface === 'metal' ? 1180 : hard ? 920 : 640) * jit,
        hiHz: (surface === 'metal' ? 2850 : hard ? 2150 : 1480) * jit,
        durSec: hard ? 0.02 : 0.016,
        amp: hard ? 0.62 : 0.44,
        thud: 0.48,
        metalness: surface === 'metal' ? 0.35 : 0.14,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.002,
        durSec: 0.085,
        f0: 1550 * jit,
        f1: 340,
        q: 1.0,
        mode: 'bp',
        amp: 0.32,
        crackleMix: surface === 'sand' ? 0.5 : 0.25,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.84, 12)
  }

  // Secondary knee / boot / forearm limb slap
  const len = Math.floor(sr * 0.14)
  const out = new Float32Array(len)
  for (let i = 0; i < Math.floor(sr * 0.036); i++) {
    const t = i / sr
    out[i] += friedlander(t, 0.009 * jit, 2.7, 0.0005) * 0.78
  }
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.002,
      durSec: 0.085,
      f0: (surface === 'concrete' ? 1420 : surface === 'metal' ? 1680 : 1120) * jit,
      f1: 280,
      q: 0.9,
      mode: 'bp',
      amp: 0.44,
      crackleMix: surface === 'sand' ? 0.48 : 0.24,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.8, 12)
}

// ============================================================================
// 6. SOLARIS LIGHTSABER, BLADES, TITAN SHOCK FIST, ARC CONDUIT & RADIO COMMS
// ============================================================================

export type SaberSwingKind = 'forehand' | 'backhand' | 'heavy' | 'rush' | 'flourish'
export type SaberCleaveKind = 'flesh' | 'sever' | 'decap' | 'armor'

/** Simple 1-pole warm noise state (gives pressurized dry-ice / superheated steam texture instead of harsh white static) */
function makeWarmNoise(rng: Rng) {
  let lp = 0
  return (warmth = 0.65) => {
    const w = white(rng)
    lp = lp * warmth + w * (1 - warmth)
    return lp * 1.45 + w * 0.28
  }
}

const TANH_0035 = Math.tanh(0.035)
const SABER_COS_A2 = Math.cos(0.3)
const SABER_SIN_A2 = Math.sin(0.3)
const SABER_COS_A3 = Math.cos(0.85)
const SABER_SIN_A3 = Math.sin(0.85)
const SABER_COS_A4 = Math.cos(1.45)
const SABER_SIN_A4 = Math.sin(1.45)
const SABER_COS_A5 = Math.cos(2.05)
const SABER_SIN_A5 = Math.sin(2.05)
const SABER_COS_B2 = Math.cos(1.15)
const SABER_SIN_B2 = Math.sin(1.15)
const SABER_COS_B3 = Math.cos(2.15)
const SABER_SIN_B3 = Math.sin(2.15)
const SABER_COS_B4 = Math.cos(0.5)
const SABER_SIN_B4 = Math.sin(0.5)

/**
 * Core Ben Burtt–inspired Solaris plasma projector-motor + CRT electromagnetic tube harmonic voice.
 * Interlocks two slightly detuned motor fundamentals with warm, velvety vintage-mic harmonic rolloff —
 * iconic cinema lightsaber hum, zero buzzy sawtooth harshness.
 */
function saberCoreVoice(
  phA: number,
  phB: number,
  phSub: number,
  drive: number,
  flutter: number,
  brightness = 1,
  subAmt = 0.14,
): number {
  const sa1 = Math.sin(phA)
  const ca1 = Math.cos(phA)
  const sa2 = 2 * sa1 * ca1
  const ca2 = ca1 * ca1 - sa1 * sa1
  const sa3 = sa2 * ca1 + ca2 * sa1
  const ca3 = ca2 * ca1 - sa2 * sa1
  const sa4 = 2 * sa2 * ca2
  const ca4 = ca2 * ca2 - sa2 * sa2
  const sa5 = sa4 * ca1 + ca4 * sa1
  const ca5 = ca4 * ca1 - sa4 * sa1

  const a1 = sa1
  const a2 = sa2 * SABER_COS_A2 + ca2 * SABER_SIN_A2
  const a3 = sa3 * SABER_COS_A3 + ca3 * SABER_SIN_A3
  const a4 = sa4 * SABER_COS_A4 + ca4 * SABER_SIN_A4
  const a5 = sa5 * SABER_COS_A5 + ca5 * SABER_SIN_A5

  // Secondary slightly detuned projector motor + CRT tube magnetic coil hum
  const sb1 = Math.sin(phB)
  const cb1 = Math.cos(phB)
  const sb2 = 2 * sb1 * cb1
  const cb2 = cb1 * cb1 - sb1 * sb1
  const sb3 = sb2 * cb1 + cb2 * sb1
  const cb3 = cb2 * cb1 - sb2 * sb1
  const sb4 = 2 * sb2 * cb2
  const cb4 = cb2 * cb2 - sb2 * sb2

  const b1 = sb1
  const b2 = sb2 * SABER_COS_B2 + cb2 * SABER_SIN_B2
  const b3 = sb3 * SABER_COS_B3 + cb3 * SABER_SIN_B3
  const b4 = sb4 * SABER_COS_B4 + cb4 * SABER_SIN_B4
  const sub = Math.sin(phSub)

  const body =
    sub * subAmt +
    (a1 * 0.64 + b1 * 0.54) +
    (a2 * 0.33 + b2 * 0.27) +
    (a3 * 0.17 + b3 * 0.14) * (0.76 + 0.24 * brightness) +
    (a4 * 0.085 + b4 * 0.065 + a5 * 0.048) * brightness

  return Math.tanh(body * flutter * drive + 0.035) - TANH_0035
}

/**
 * Iconic Solaris Lightsaber SNAP-HISS ignition (4 genuinely varied organic ignitions):
 * Machined thumb-switch click -> electrostatic spark-gap SNAP -> warm pressurized plasma extension HISS ->
 * silky projector motor bloom settling seamlessly into the live 108 Hz hum.
 */
export function synthSaberIgnite(sr: number, variant = 0): Float32Array {
  const v = ((variant % 4) + 4) % 4
  const rng = makeRng(0x5abe41 + v * 6143)
  const warm = makeWarmNoise(rng)
  const dur = 1.06 + (v === 2 ? 0.12 : v === 1 ? -0.06 : 0.03)
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const jit = [0.985, 1.025, 0.96, 1.008][v]
  const snapAmt = [1.0, 1.15, 0.9, 1.08][v]
  const hissTilt = [1.0, 1.14, 0.88, 1.04][v]

  addMechClick(
    out,
    sr,
    {
      startSec: 0.0,
      bodyHz: 660 * jit,
      midHz: 2500 * jit,
      hiHz: 5600 * jit,
      durSec: 0.01,
      amp: 0.3,
      thud: 0.2,
      metalness: 0.46,
    },
    rng,
  )

  addModes(
    out,
    sr,
    0.007,
    [
      [2420 * jit, 0.007, 0.055],
      [4050 * jit, 0.005, 0.04],
    ],
    rng,
    0.04,
  )

  const svfSnap = new SVF()
  const svfHissHi = new SVF()
  const svfHissMid = new SVF()
  const svfAir = new SVF()
  const svfBody = new SVF()
  const svfThroat = new SVF()
  const svfEdge = new SVF()
  let phA = rng() * Math.PI * 2
  let phB = rng() * Math.PI * 2
  let phSub = rng() * Math.PI * 2
  let phThump = 0

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const ts = t - 0.007
    if (ts < 0) continue

    const snapShock = friedlander(ts, 0.0018 * jit, 2.4, 0.00005) * 1.18 * snapAmt
    const subShock = friedlander(ts - 0.0006, 0.013 * jit, 2.35, 0.0004) * 0.52
    const thumpHz = 96 * Math.exp(-ts * 21) + 50
    phThump += (2 * Math.PI * thumpHz) / sr
    const subThump = Math.sin(phThump) * Math.exp(-ts * 24) * 0.26

    const snapCrack =
      svfSnap.process(
        crackle(rng, 2.05) * 1.65 + warm(0.5) * 0.38,
        (7200 * Math.exp(-ts * 20) + 1650) * jit * hissTilt,
        0.85,
        sr,
        'bp',
      ) *
      (ts < 0.0003 ? ts / 0.0003 : 1) *
      Math.exp(-ts * 64)

    const extendAtk = 1 - Math.exp(-ts / 0.01)
    const hissHiEnv = extendAtk * (0.64 * Math.exp(-ts * 6.0) + 0.36 * Math.exp(-ts * 2.5))
    const hissHiHz = (1850 + 4200 * Math.min(1, ts / 0.02) * Math.exp(-ts * 4.4) + 920) * jit * hissTilt
    const hissHi =
      svfHissHi.process(warm(0.62) * 0.72 + crackle(rng, 2.45) * 0.92, hissHiHz, 0.85, sr, 'bp') * hissHiEnv

    const hissMidEnv = extendAtk * Math.exp(-ts * 3.8)
    const hissMid =
      svfHissMid.process(
        warm(0.72) * 0.8 + crackle(rng, 2.7) * 0.75,
        (1750 * Math.exp(-ts * 3.2) + 480) * jit,
        0.82,
        sr,
        'bp',
      ) * hissMidEnv

    const extU = Math.min(1, ts / 0.22)
    const extEnv = ts < 0.22 ? Math.sin(extU * Math.PI) : 0
    const extAir =
      svfAir.process(
        warm(0.68) * 0.82 + crackle(rng, 2.75) * 0.45,
        (640 + 2150 * extU) * jit,
        1.05,
        sr,
        'bp',
      ) *
      extEnv *
      0.52

    const uBloom = Math.min(1, ts / 0.36)
    const overshoot = (26 + v * 3) * Math.exp(-ts * 7.2) * Math.sin(Math.min(1, ts / 0.24) * Math.PI)
    const fBase = (75 + 33 * (1 - Math.exp(-uBloom * 5.2)) + overshoot) * jit
    phA += (2 * Math.PI * fBase) / sr
    phB += (2 * Math.PI * (fBase * 1.0145)) / sr
    phSub += (2 * Math.PI * (fBase * 0.5)) / sr

    const humAtk = Math.min(1, ts / 0.05)
    const humRel = ts > 0.4 ? Math.exp(-(ts - 0.4) * 3.5) : 1
    const humEnv = humAtk * humRel
    const flutter = 0.93 + 0.07 * Math.sin(2 * Math.PI * (26 + 11 * Math.exp(-ts * 4.5)) * ts)
    const bright = 0.88 + 0.42 * Math.exp(-ts * 4.6)
    const core = saberCoreVoice(phA, phB, phSub, 1.2 + 0.26 * Math.exp(-ts * 5), flutter, bright, 0.13)

    const fBody = svfBody.process(core, 250 + 400 * Math.exp(-ts * 4.4), 1.05, sr, 'lp')
    const fThroat = svfThroat.process(core, 370 + 460 * Math.exp(-ts * 5.0), 1.38, sr, 'bp')
    const fEdge = svfEdge.process(core, 820 + 680 * Math.exp(-ts * 5.8), 1.25, sr, 'bp')
    const hum = (fBody * 0.7 + fThroat * 0.38 + fEdge * 0.2) * humEnv

    const mix =
      snapShock +
      subShock +
      subThump +
      snapCrack * 1.08 +
      hissHi * 1.06 +
      hissMid * 0.66 +
      extAir +
      hum * 0.92
    out[i] += softClip(mix, 1.32, 0.035)
  }

  return finalizeMono(out, sr, 0.9, 52)
}

/**
 * Iconic Solaris Lightsaber magnetic-collapse retraction / extinguish (3 subtle organic variants):
 * Smooth accelerating pitch-dive (108 Hz -> 36 Hz) + silky reverse-suction plasma collapse + switch shut.
 */
export function synthSaberRetract(sr: number, variant = 0): Float32Array {
  const v = ((variant % 3) + 3) % 3
  const rng = makeRng(0x5abe77 + v * 4129)
  const warm = makeWarmNoise(rng)
  const dur = [0.62, 0.56, 0.68][v]
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const jit = [0.99, 1.03, 0.96][v]

  const svfBody = new SVF()
  const svfThroat = new SVF()
  const svfHiss = new SVF()
  const svfAir = new SVF()
  let phA = rng() * Math.PI * 2
  let phB = rng() * Math.PI * 2
  let phSub = rng() * Math.PI * 2
  const diveDur = dur * 0.75

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = Math.min(1, t / diveDur)

    const fBase = 108 * Math.pow(1 - u * 0.67, 1.28) * jit
    phA += (2 * Math.PI * Math.max(32, fBase)) / sr
    phB += (2 * Math.PI * Math.max(32.5, fBase * 1.015)) / sr
    phSub += (2 * Math.PI * Math.max(16, fBase * 0.5)) / sr

    const humEnv = (t < 0.016 ? t / 0.016 : 1) * Math.pow(Math.max(0, 1 - u), 1.06)
    const flutter = 0.92 + 0.08 * Math.sin(2 * Math.PI * (27 - u * 15) * t)
    const core = saberCoreVoice(phA, phB, phSub, 1.26 - u * 0.14, flutter, 1.02 - u * 0.52, 0.15)
    const hum =
      (svfBody.process(core, 780 * Math.pow(1 - u * 0.82, 1.2) + 120, 1.12, sr, 'lp') * 0.82 +
        svfThroat.process(core, 480 * (1 - u * 0.68) + 125, 1.38, sr, 'bp') * 0.42) *
      humEnv

    const hissDur = diveDur * 0.96
    const hissU = Math.min(1, t / hissDur)
    const hissEnv = Math.sin(Math.pow(hissU, 0.88) * Math.PI) * (t < hissDur ? 1 : 0)
    const hissHz = (820 + 2300 * Math.sin(hissU * Math.PI * 0.78)) * jit
    const hiss =
      svfHiss.process(warm(0.65) * 0.78 + crackle(rng, 2.7) * 0.58, hissHz, 0.85, sr, 'bp') * hissEnv * 0.62

    const airEnv = t < diveDur ? Math.pow(1 - t / diveDur, 1.65) * (t > 0.03 ? 1 : t / 0.03) : 0
    const air =
      svfAir.process(crackle(rng, 2.8) * 0.85, 1850 * (1 - u * 0.6) + 400, 1.0, sr, 'bp') * airEnv * 0.22

    const shutThump = friedlander(t - (diveDur - 0.015), 0.009, 2.8, 0.0008) * 0.15
    out[i] += softClip(hum * 1.08 + hiss + air + shutThump, 1.25, 0.03)
  }

  addMechClick(
    out,
    sr,
    {
      startSec: diveDur - 0.005,
      bodyHz: 560 * jit,
      midHz: 2050 * jit,
      hiHz: 4600 * jit,
      durSec: 0.01,
      amp: 0.18,
      thud: 0.14,
      metalness: 0.4,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    {
      startSec: diveDur,
      durSec: 0.13,
      f0: 1950,
      f1: 480,
      q: 0.8,
      mode: 'bp',
      amp: 0.1,
      attackSec: 0.008,
      decayPow: 2.3,
      crackleMix: 0.18,
    },
    rng,
  )

  return finalizeMono(out, sr, 0.82, 32)
}

/**
 * Physically modeled Ben Burtt moving-microphone Doppler + comb-filter Solaris Lightsaber swing!
 * 6 genuinely distinct physical stroke contours (passing-drop, rising-whip, classic-arch, air-first snap,
 * deep-baritone cleave, wrist-flick inflection) so rapid combat swings sound like real movie swordplay!
 */
export function synthSaberSwing(
  sr: number,
  kindOrAlt: SaberSwingKind | boolean = 'forehand',
  variant = 0,
): Float32Array {
  const kind: SaberSwingKind =
    typeof kindOrAlt === 'boolean' ? (kindOrAlt ? 'backhand' : 'forehand') : kindOrAlt
  const v = ((variant % 6) + 6) % 6
  const seedBase =
    kind === 'forehand'
      ? 0x5abe51
      : kind === 'backhand'
        ? 0x5abe52
        : kind === 'heavy'
          ? 0x5abe53
          : kind === 'rush'
            ? 0x5abe54
            : 0x5abe55
  const rng = makeRng(seedBase + v * 3571)
  const warm = makeWarmNoise(rng)

  // 6 distinct stroke contours & timbres:
  // contour: 0=passing high->low drop, 1=rising backhand sweep, 2=deep wide arch,
  //          3=air-first crisp whip, 4=double-inflection wrist flick, 5=throaty low-growl pass
  const profiles = [
    {
      contour: 0,
      pitch: 1.02,
      durMul: 0.96,
      boost: 0.95,
      comb: 0.24,
      tone: 0.64,
      air: 0.86,
      spark: 0.22,
      skew: 0.72,
      drive: 0.98,
    },
    {
      contour: 1,
      pitch: 1.09,
      durMul: 0.88,
      boost: 1.04,
      comb: 0.18,
      tone: 0.58,
      air: 0.96,
      spark: 0.28,
      skew: 0.66,
      drive: 0.95,
    },
    {
      contour: 2,
      pitch: 0.9,
      durMul: 1.14,
      boost: 0.88,
      comb: 0.34,
      tone: 0.72,
      air: 0.66,
      spark: 0.18,
      skew: 0.84,
      drive: 1.06,
    },
    {
      contour: 3,
      pitch: 1.05,
      durMul: 0.9,
      boost: 0.82,
      comb: 0.2,
      tone: 0.48,
      air: 1.12,
      spark: 0.38,
      skew: 0.64,
      drive: 0.94,
    },
    {
      contour: 4,
      pitch: 0.97,
      durMul: 1.04,
      boost: 1.0,
      comb: 0.28,
      tone: 0.62,
      air: 0.84,
      spark: 0.26,
      skew: 0.78,
      drive: 1.02,
    },
    {
      contour: 5,
      pitch: 0.86,
      durMul: 1.08,
      boost: 0.92,
      comb: 0.32,
      tone: 0.7,
      air: 0.78,
      spark: 0.2,
      skew: 0.8,
      drive: 1.04,
    },
  ] as const
  const prof = profiles[v]

  const baseDur =
    kind === 'flourish'
      ? 0.86
      : kind === 'rush'
        ? 0.72
        : kind === 'heavy'
          ? 0.64
          : kind === 'backhand'
            ? 0.48
            : 0.52
  const dur = baseDur * (kind === 'flourish' ? 0.96 + (v % 3) * 0.05 : prof.durMul)
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const jit = (0.985 + rng() * 0.03) * prof.pitch

  const baseHz =
    (kind === 'heavy'
      ? 96
      : kind === 'rush'
        ? 102
        : kind === 'backhand'
          ? 113
          : kind === 'flourish'
            ? 108
            : 106) * jit
  const peakBoost =
    (kind === 'rush'
      ? 0.38
      : kind === 'heavy'
        ? 0.32
        : kind === 'backhand'
          ? 0.26
          : kind === 'flourish'
            ? 0.25
            : 0.28) * prof.boost

  const maxDelaySamples = Math.ceil(sr * 0.0085) + 4
  const delayLine = new Float32Array(maxDelaySamples)
  let writeIdx = 0

  const svfBody = new SVF()
  const svfFormant = new SVF()
  const svfAir = new SVF()
  const svfAirLow = new SVF()
  const svfCrackle = new SVF()
  let phA = rng() * Math.PI * 2
  let phB = rng() * Math.PI * 2
  let phSub = rng() * Math.PI * 2

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = i / len

    let vel: number
    if (kind === 'flourish') {
      const split = 0.52 + (v % 3) * 0.03
      const l1 = u < split ? Math.sin((u / split) * Math.PI) : 0
      const l2 = u > split - 0.18 ? Math.sin(((u - (split - 0.18)) / (1 - (split - 0.18))) * Math.PI) : 0
      vel = Math.max(l1 * 0.84, l2)
    } else {
      const skew = Math.pow(u, prof.skew)
      vel = Math.sin(skew * Math.PI)
    }

    // Distinct physical Doppler pitch trajectories per stroke archetype (breaks "vwoOOm-vwoOOm" monotony!)
    let doppler: number
    if (kind === 'backhand' || prof.contour === 1) {
      // Rising sweep: starts low and accelerates upward through the cut!
      doppler = 0.88 + peakBoost * Math.pow(u, 0.72) * 1.15 - 0.08 * u * u
    } else if (prof.contour === 0 || prof.contour === 5) {
      // Passing blade drop: starts bright approaching ear-plane and plunges cleanly past!
      doppler = 1 + peakBoost * 0.95 * Math.exp(-u * 2.3) - 0.22 * u
    } else if (prof.contour === 4) {
      // Subtle double-inflection wrist flick
      doppler = 0.98 + peakBoost * (0.72 * vel + 0.28 * Math.sin(u * Math.PI * 2)) - 0.12 * u
    } else {
      // Classic sweeping Ben Burtt arch
      doppler = 1 + peakBoost * vel - 0.16 * Math.pow(u, 1.15)
    }

    const f = baseHz * doppler
    phA += (2 * Math.PI * f) / sr
    phB += (2 * Math.PI * (f * (1.0145 + vel * 0.007))) / sr
    phSub += (2 * Math.PI * (f * 0.5)) / sr

    const flutterHz = 25 + vel * (kind === 'heavy' || kind === 'rush' ? 12 : 8)
    const flutter = 0.93 + 0.07 * Math.sin(2 * Math.PI * flutterHz * t)
    const drive = ((kind === 'heavy' || kind === 'rush' ? 1.2 : 1.12) + vel * 0.36) * prof.drive
    const subAmt = kind === 'heavy' || kind === 'rush' ? 0.19 : 0.12
    const core = saberCoreVoice(phA, phB, phSub, drive, flutter, 0.82 + vel * 0.48, subAmt)

    delayLine[writeIdx] = core
    const delayMs =
      kind === 'flourish'
        ? 2.2 - vel * 1.35
        : prof.contour === 1
          ? 1.1 + u * 1.9
          : 2.5 + (v % 3) * 0.3 - vel * 1.65 + u * 0.35
    const delaySamp = Math.max(1, Math.min(maxDelaySamples - 3, (delayMs / 1000) * sr))
    let readPos = writeIdx - delaySamp
    if (readPos < 0) readPos += maxDelaySamples
    const idx0 = Math.floor(readPos)
    const idx1 = (idx0 + 1) % maxDelaySamples
    const frac = readPos - idx0
    const delayed = delayLine[idx0] * (1 - frac) + delayLine[idx1] * frac
    writeIdx = (writeIdx + 1) % maxDelaySamples

    const combCore = core * (1 - prof.comb * 0.65) + delayed * prof.comb

    const bodyCutoff = (kind === 'heavy' ? 280 : 320) + vel * (kind === 'rush' ? 760 : 580) * prof.pitch
    const body = svfBody.process(combCore, bodyCutoff, 0.82 + vel * 0.12, sr, 'lp')
    const formantHz = ((kind === 'backhand' ? 520 : 410) + vel * 420) * prof.pitch
    const formant = svfFormant.process(combCore, formantHz, 0.92, sr, 'bp')

    // Rich two-band warm air-displacement whoosh (deep wind shear + crisp slicing edge!)
    const wn = warm(0.68)
    const airLow = svfAirLow.process(wn, (240 + vel * 460) * prof.pitch, 0.72, sr, 'bp')
    const airHz = ((kind === 'backhand' ? 1150 : 860) + vel * (kind === 'rush' ? 2050 : 1550)) * prof.pitch
    const air = svfAir.process(wn * 0.88 + crackle(rng, 2.8) * 0.35, airHz, 0.74, sr, 'bp')

    const crackleEnv = Math.max(0, vel - 0.36) * 1.56
    const spark =
      svfCrackle.process(crackle(rng, 2.35) * 1.25, (2600 + vel * 2400) * prof.pitch, 1.0, sr, 'bp') *
      crackleEnv *
      prof.spark *
      (kind === 'heavy' || kind === 'rush' ? 1.3 : 0.95)

    const rushSurge =
      kind === 'rush' ? friedlander(t - 0.008, 0.005, 2.5, 0.0012) * 0.22 + Math.sin(phSub) * vel * 0.13 : 0

    const env = Math.pow(vel, 0.92)
    const mix = (body * prof.tone + formant * 0.22 + airLow * 0.44 + air * prof.air + spark) * env + rushSurge
    out[i] += softClip(mix, 1.18, 0.02)
  }

  return finalizeMono(out, sr, kind === 'rush' || kind === 'heavy' ? 0.85 : 0.78, 40)
}

/**
 * Grounded modern cinema (Rogue One / Jedi Survivor) Solaris Lightsaber Deflection!
 * ZERO cartoon laser-chirp "pew": 8 physically distinct archetypes built from high-voltage plasma-arc
 * breakdown snaps, dry superheated vaporized-slug spall bursts, and magnetic containment recoil!
 */
export function synthSaberDeflect(sr: number, heavy: boolean, perfect: boolean, variant = 0): Float32Array {
  const v = ((variant % 8) + 8) % 8
  const arch = v % 4 // 0=Dry High-Voltage Arc Snap, 1=Heavy Magnetic Thump & Steam, 2=Violent Twin-Spark Shear, 3=Crisp Vaporized-Slug Deflect
  const rng = makeRng(0x5abedef + v * 5233 + (heavy ? 701 : 0) + (perfect ? 1907 : 0))
  const warm = makeWarmNoise(rng)

  const durMul = [0.9, 1.12, 1.02, 0.95][arch]
  const dur = (perfect ? 0.56 : heavy ? 0.48 : 0.38) * durMul
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const jit = [1.05, 0.87, 1.12, 0.94, 0.99, 0.83, 1.16, 0.91][v]

  const svfArc = new SVF()
  const svfSpark = new SVF()
  const svfSpall = new SVF()
  const svfSizzle = new SVF()
  const svfField = new SVF()
  let phField = rng() * Math.PI * 2
  let phFieldB = rng() * Math.PI * 2

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = i / len

    // 1. Sub-millisecond physical electrostatic plasma-arc SNAP + chest punch (zero laser chirp!)
    const snapGain = (arch === 0 ? 1.32 : arch === 2 ? 1.24 : 1.12) * (heavy ? 1.18 : 1.0)
    const snap = friedlander(t, (heavy ? 0.0034 : 0.002) * jit, 2.4, 0.00004) * snapGain
    const subGain = (arch === 1 ? 0.88 : arch === 3 ? 0.56 : 0.42) * (heavy ? 1.45 : 1.0)
    const subPunch = friedlander(t - 0.0005, heavy ? 0.019 : 0.011, 2.3, 0.0004) * subGain

    // 2. Broadband high-voltage plasma breakdown CRACK (PKSHH!)
    const arcDecay = arch === 2 ? 9.2 : arch === 0 ? 16.5 : 12.8
    const arcEnv = (t < 0.00025 ? t / 0.00025 : 1) * Math.exp(-t * (heavy ? arcDecay * 0.8 : arcDecay))
    const arcHz = ((arch === 0 ? 5400 : arch === 1 ? 3400 : 4800) * Math.exp(-t * 8.5) + 950) * jit
    const arc = svfArc.process(crackle(rng, 2.0) * 1.7 + warm(0.56) * 0.65, arcHz, 0.78, sr, 'bp') * arcEnv

    // 3. Ultra-brief (20-40ms) noise-textured superheated slug-vaporization spall (purely physical, zero pew!)
    const spallDecay = arch === 3 ? 34 : arch === 0 ? 48 : 40
    const spallEnv = (t < 0.001 ? t / 0.001 : 1) * Math.exp(-t * (heavy ? spallDecay * 0.75 : spallDecay))
    const spallHz = ((arch === 3 ? 3400 : 2650) * Math.exp(-t * 9) + 1250) * jit
    const spall =
      svfSpall.process(crackle(rng, 1.9) * 1.85 + warm(0.5) * 0.5, spallHz, 1.25, sr, 'bp') *
      spallEnv *
      (arch === 3 || arch === 0 ? 0.92 : 0.68)

    // 4. Secondary irregular sputtering plasma-arc spark cluster (especially on Archetype 2!)
    const spkDelay = arch === 2 ? 0.022 : 0.01
    const spkEnv = t > spkDelay ? Math.exp(-(t - spkDelay) * (arch === 2 ? 11.5 : 18)) : t / spkDelay
    const spk =
      svfSpark.process(
        crackle(rng, 2.15) * 1.6 + warm(0.52) * 0.4,
        (4100 * Math.exp(-t * 6.5) + 1350) * jit,
        1.05,
        sr,
        'bp',
      ) *
      spkEnv *
      (arch === 2 ? 0.94 : 0.52)

    // 5. Deep magnetic containment-field recoil shudder (warm & grounded, stronger on Archetype 1 & Heavy!)
    const fField = ((arch === 1 ? 124 : 142) * Math.exp(-t * 8.5) + (arch === 1 ? 86 : 102)) * jit
    phField += (2 * Math.PI * fField) / sr
    phFieldB += (2 * Math.PI * (fField * 1.032)) / sr
    const fieldEnv = (t < 0.004 ? t / 0.004 : 1) * Math.exp(-t * (heavy ? 5.8 : 7.8))
    const fieldRaw = saberCoreVoice(
      phField,
      phFieldB,
      phField * 0.5,
      1.68,
      0.89 + 0.11 * Math.sin(2 * Math.PI * (34 + arch * 4) * t),
      1.15,
      heavy || arch === 1 ? 0.24 : 0.15,
    )
    const fieldAmt = (arch === 1 ? 0.88 : arch === 3 ? 0.62 : 0.46) * (heavy ? 1.25 : 1.0)
    const field =
      svfField.process(fieldRaw, 440 + 660 * Math.exp(-t * 8), 1.22, sr, 'lp') * fieldEnv * fieldAmt

    // 6. Warm pressurized steam & vaporized-lead sizzle tail
    const sizzle =
      svfSizzle.process(
        warm(0.66) * 0.78 + crackle(rng, 2.55) * 0.82,
        (3200 * (1 - u * 0.52) + 880) * jit,
        0.82,
        sr,
        'bp',
      ) *
      Math.pow(1 - u, 1.55) *
      (arch === 1 ? 0.62 : 0.44)

    out[i] += softClip(snap + subPunch + arc * 1.28 + spall + spk + field + sizzle, 1.44, 0.045)
  }

  // Crisp dry hyper-heated metallic/plasma shear bite (ultra-short 10-14ms, zero tonal ring!)
  addMechClick(
    out,
    sr,
    {
      startSec: 0.001,
      bodyHz: 860 * jit,
      midHz: (arch === 3 ? 3150 : 2550) * jit,
      hiHz: 5600 * jit,
      durSec: 0.012,
      amp: (heavy ? 0.46 : 0.34) * (arch === 0 || arch === 3 ? 1.15 : 0.88),
      thud: 0.2,
      metalness: 0.45,
    },
    rng,
  )

  if (perfect) {
    // Epic restrained harmonic plasma-crystal resonance on timed / Bullet-Time Perfect Deflect!
    addModes(
      out,
      sr,
      0.004,
      [
        [396 * jit, 0.28, 0.22],
        [794 * jit, 0.2, 0.16],
        [1192 * jit, 0.14, 0.1],
      ],
      rng,
      0.015,
      0.035,
    )
  }

  return finalizeMono(out, sr, perfect ? 0.96 : heavy ? 0.93 : 0.87, 28)
}

/**
 * Visceral, warm material-aware Solaris Lightsaber plasma cleave & cauterization (5 varied variants each!):
 * Replaces harsh static hiss with sculpted pressurized steam cauterization + rich magnetic drag!
 */
export function synthSaberCleave(sr: number, kind: SaberCleaveKind, variant = 0): Float32Array {
  const v = ((variant % 5) + 5) % 5
  const seedOff = kind === 'flesh' ? 101 : kind === 'sever' ? 211 : kind === 'decap' ? 307 : 409
  const rng = makeRng(0x5abec1 + seedOff * 97 + v * 3313)
  const warm = makeWarmNoise(rng)

  const durJitter = [1.0, 0.92, 1.09, 0.96, 1.05][v]
  const dur = (kind === 'decap' ? 0.68 : kind === 'armor' ? 0.58 : kind === 'sever' ? 0.56 : 0.48) * durJitter
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const jit = [0.97, 1.07, 0.91, 1.04, 0.94][v]

  const svfArc = new SVF()
  const svfSteam = new SVF()
  const svfSteamHi = new SVF()
  const svfDrag = new SVF()
  const svfScreech = new SVF()
  let phA = rng() * Math.PI * 2
  let phB = rng() * Math.PI * 2
  let phSub = rng() * Math.PI * 2

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = i / len

    const snap = friedlander(t, (kind === 'decap' ? 0.0032 : 0.0022) * jit, 2.35, 0.00005) * 1.06
    const thump =
      friedlander(t - 0.001, kind === 'decap' ? 0.024 : kind === 'sever' ? 0.015 : 0.011, 2.25, 0.0005) *
      (kind === 'decap' ? 0.9 : kind === 'armor' ? 0.48 : 0.6)

    const dragHz =
      (kind === 'decap' ? 128 : kind === 'armor' ? 144 : 120) * Math.exp(-t * (7.5 + v * 0.7)) +
      (kind === 'decap' ? 56 : 72)
    phA += (2 * Math.PI * dragHz * jit) / sr
    phB += (2 * Math.PI * dragHz * 1.034 * jit) / sr
    phSub += (2 * Math.PI * dragHz * 0.5 * jit) / sr
    const dragEnv = (t < 0.004 ? t / 0.004 : 1) * Math.exp(-t * (kind === 'decap' ? 5.2 : 7.0))
    const dragCore = saberCoreVoice(
      phA,
      phB,
      phSub,
      1.8,
      0.85 + 0.15 * Math.sin(2 * Math.PI * (42 - u * 18) * t),
      1.25,
      kind === 'decap' ? 0.26 : 0.17,
    )
    const drag =
      svfDrag.process(dragCore, (kind === 'armor' ? 840 : 600) * Math.exp(-t * 4.5) + 200, 1.32, sr, 'lp') *
      dragEnv *
      0.84

    const arcEnv = (t < 0.0004 ? t / 0.0004 : 1) * Math.exp(-t * (kind === 'armor' ? 8.5 : 13))
    const arc =
      svfArc.process(
        crackle(rng, 2.05) * 1.6 + warm(0.55) * 0.5,
        ((kind === 'armor' ? 6400 : 4900) * Math.exp(-t * 6) + 1150) * jit,
        0.88,
        sr,
        'bp',
      ) * arcEnv

    const steamEnv = (t < 0.007 ? t / 0.007 : 1) * Math.pow(1 - u, kind === 'decap' ? 1.18 : 1.38)
    const steamHz = ((kind === 'armor' ? 3900 : 2750) * Math.pow(0.42, u) + 840) * jit
    const steam =
      svfSteam.process(warm(0.68) * 0.84 + crackle(rng, 2.45) * 0.88, steamHz, 0.78, sr, 'bp') *
      steamEnv *
      (kind === 'armor' ? 0.96 : 1.32)
    const steamHi =
      svfSteamHi.process(
        warm(0.55) * 0.76 + crackle(rng, 2.65) * 0.58,
        4600 * (1 - u * 0.42) + 1600,
        0.85,
        sr,
        'bp',
      ) *
      steamEnv *
      0.52

    let extra = 0
    if (kind === 'armor') {
      const scEnv = (t < 0.003 ? t / 0.003 : 1) * Math.exp(-t * 7.5)
      const scHz = (2550 + 1850 * Math.sin(t * (54 + v * 9)) + 1100 * Math.exp(-t * 12)) * jit
      extra =
        svfScreech.process(crackle(rng, 1.95) * 1.65 + warm(0.5) * 0.4, scHz, 1.65, sr, 'bp') * scEnv * 0.82
    } else if (kind === 'decap' || kind === 'sever') {
      extra =
        Math.sin(phSub) * Math.exp(-t * (kind === 'decap' ? 5.8 : 9.2)) * (kind === 'decap' ? 0.46 : 0.26)
    }

    out[i] += softClip(snap + thump + drag + arc * 1.05 + steam + steamHi + extra, 1.48, 0.05)
  }

  if (kind === 'sever' || kind === 'decap') {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.011 + (v % 3) * 0.003,
        bodyHz: 440 * jit,
        midHz: 1620 * jit,
        hiHz: 3800 * jit,
        durSec: 0.018,
        amp: kind === 'decap' ? 0.36 : 0.28,
        thud: 0.38,
        metalness: 0.12,
      },
      rng,
    )
  } else if (kind === 'armor') {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.003,
        bodyHz: 780 * jit,
        midHz: 2600 * jit,
        hiHz: 5800 * jit,
        durSec: 0.019,
        amp: 0.48,
        thud: 0.26,
        metalness: 0.48,
      },
      rng,
    )
  }

  return finalizeMono(out, sr, kind === 'decap' || kind === 'armor' ? 0.91 : 0.87, 30)
}

/**
 * Surface-aware Solaris Lightsaber carving / burn audio (4 varied stochastic plasma-cutter variants per surface):
 * Warm sizzling molten contact with organic micro-spatter — zero static fatigue or tonal beeps!
 */
export function synthSaberEnvBurn(
  sr: number,
  surface: 'metal' | 'concrete' | 'sand',
  variant = 0,
): Float32Array {
  const v = ((variant % 4) + 4) % 4
  const rng = makeRng(
    (surface === 'metal' ? 0x5ab3e1 : surface === 'concrete' ? 0x5ab3e2 : 0x5ab3e3) + v * 3187,
  )
  const warm = makeWarmNoise(rng)
  const durMul = [1.0, 0.9, 1.1, 0.96][v]
  const dur = (surface === 'metal' ? 0.5 : surface === 'concrete' ? 0.44 : 0.36) * durMul
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const jit = [0.95, 1.07, 0.9, 1.03][v]

  const svfWeld = new SVF()
  const svfHiss = new SVF()
  const svfTorch = new SVF()
  const svfSpatter = new SVF()

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = i / len
    const env = (t < 0.008 ? t / 0.008 : 1) * Math.pow(1 - u, surface === 'metal' ? 1.32 : 1.58)
    const arcGate = 0.56 + 0.44 * Math.sin(2 * Math.PI * (52 + v * 11 + Math.sin(t * 23) * 18) * t)

    // Heavy low-mid molten plasma-cutter torch roar (makes wall/container carving feel hot & physical!)
    const torch =
      svfTorch.process(
        warm(0.78) * 0.95 + crackle(rng, 2.35) * 0.78,
        ((surface === 'metal' ? 420 : 340) * (1 - u * 0.3) + 150) * jit,
        0.95,
        sr,
        'bp',
      ) *
      env *
      arcGate *
      (surface === 'metal' ? 1.08 : 0.82)

    const weldHz =
      ((surface === 'metal' ? 3800 : surface === 'concrete' ? 2550 : 3200) * Math.pow(0.45, u) + 860) * jit
    const weld =
      svfWeld.process(crackle(rng, surface === 'metal' ? 2.05 : 2.3) * 1.45, weldHz, 0.95, sr, 'bp') *
      env *
      (surface === 'metal' ? 0.86 : 0.72)

    const hiss =
      svfHiss.process(
        warm(0.72) * 0.88 + crackle(rng, 2.7) * 0.5,
        ((surface === 'sand' ? 2100 : 2550) * (1 - u * 0.45) + 640) * jit,
        0.75,
        sr,
        'bp',
      ) *
      env *
      0.78

    const spatter =
      svfSpatter.process(crackle(rng, 4.0) * 2.4, (surface === 'metal' ? 5400 : 3800) * jit, 1.25, sr, 'bp') *
      Math.pow(1 - u, 1.2) *
      (surface === 'metal' ? 0.68 : 0.34)

    out[i] += softClip(torch + weld + hiss + spatter, 1.38, 0.04)
  }

  if (surface === 'metal') {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.002,
        bodyHz: 340 * jit,
        midHz: 1520 * jit,
        hiHz: 3900 * jit,
        durSec: 0.017,
        amp: 0.32,
        thud: 0.24,
        metalness: 0.5,
      },
      rng,
    )
  } else if (surface === 'concrete') {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.005,
        bodyHz: 500 * jit,
        midHz: 1750 * jit,
        hiHz: 3900 * jit,
        durSec: 0.013,
        amp: 0.24,
        thud: 0.18,
        metalness: 0.1,
      },
      rng,
    )
  }

  return finalizeMono(out, sr, 0.82, 26)
}

/** Ultra-subtle, organic Solaris Lightsaber Guard stance shift (3 variants — breathy, never repetitive!) */
export function synthSaberGuard(sr: number, enter: boolean, variant = 0): Float32Array {
  const v = ((variant % 3) + 3) % 3
  const rng = makeRng((enter ? 0x5ab39a : 0x5ab39b) + v * 1949)
  const warm = makeWarmNoise(rng)
  const dur = enter ? 0.24 : 0.16
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const jit = [0.97, 1.03, 1.0][v]
  const svf = new SVF()
  const svfAir = new SVF()
  let phA = rng() * Math.PI * 2
  let phB = rng() * Math.PI * 2
  let phSub = rng() * Math.PI * 2

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = i / len
    const env = Math.sin(Math.pow(u, 0.78) * Math.PI)
    const f = (enter ? 106 + 14 * Math.sin(u * Math.PI * 0.85) : 112 - 10 * u) * jit
    phA += (2 * Math.PI * f) / sr
    phB += (2 * Math.PI * (f * 1.015)) / sr
    phSub += (2 * Math.PI * (f * 0.5)) / sr
    const core = saberCoreVoice(
      phA,
      phB,
      phSub,
      enter ? 1.2 : 1.12,
      0.94 + 0.06 * Math.sin(2 * Math.PI * 29 * t),
      enter ? 1.02 : 0.8,
      0.11,
    )
    const body = svf.process(core, enter ? 320 + 320 * env : 290 * (1 - u * 0.35), 1.1, sr, 'lp')
    const air = svfAir.process(
      warm(0.68) * 0.82 + crackle(rng, 2.75) * 0.42,
      (enter ? 980 + 1050 * env : 840) * jit,
      0.85,
      sr,
      'bp',
    )
    out[i] += softClip((body * 0.68 + air * (enter ? 0.52 : 0.28)) * env, 1.18, 0.02)
  }

  return finalizeMono(out, sr, enter ? 0.6 : 0.44, 20)
}

/** Violent Solaris Lightsaber plasma clash / grenade intercept discharge (4 varied variants, zero cartoon pew!) */
export function synthSaberClash(sr: number, variant = 0): Float32Array {
  const v = ((variant % 4) + 4) % 4
  const rng = makeRng(0x5abe90 + v * 2749)
  const warm = makeWarmNoise(rng)
  const len = Math.floor(sr * (0.44 + (v % 2) * 0.06))
  const out = new Float32Array(len)
  const jit = [0.95, 1.06, 0.91, 1.02][v]
  const svfArc = new SVF()
  const svfField = new SVF()
  const svfSizzle = new SVF()
  let phA = rng() * Math.PI * 2
  let phB = rng() * Math.PI * 2

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = i / len
    const snap = friedlander(t, 0.0028 * jit, 2.3, 0.00005) * 1.22
    const sub = friedlander(t - 0.0005, 0.015 * jit, 2.3, 0.0004) * 0.58
    const arcEnv = (t < 0.0003 ? t / 0.0003 : 1) * Math.exp(-t * 11.5)
    const arc =
      svfArc.process(
        crackle(rng, 2.0) * 1.7 + warm(0.55) * 0.48,
        (6500 * Math.exp(-t * 8.5) + 1100) * jit,
        0.85,
        sr,
        'bp',
      ) * arcEnv

    const fField = (146 * Math.exp(-t * 7.5) + 104) * jit
    phA += (2 * Math.PI * fField) / sr
    phB += (2 * Math.PI * (fField * 1.032)) / sr
    const fieldRaw = saberCoreVoice(
      phA,
      phB,
      phA * 0.5,
      1.75,
      0.88 + 0.12 * Math.sin(2 * Math.PI * 40 * t),
      1.22,
      0.2,
    )
    const field =
      svfField.process(fieldRaw, 490 + 620 * Math.exp(-t * 7.5), 1.3, sr, 'lp') * Math.exp(-t * 6.4) * 0.62

    const sizzle =
      svfSizzle.process(
        warm(0.62) * 0.72 + crackle(rng, 2.4) * 1.05,
        (3600 * (1 - u * 0.5) + 920) * jit,
        0.88,
        sr,
        'bp',
      ) *
      Math.pow(1 - u, 1.5) *
      0.54
    out[i] += softClip(snap + sub + arc * 1.28 + field + sizzle, 1.5, 0.05)
  }
  return finalizeMono(out, sr, 0.91, 26)
}

/** Razor Monoblade / Phantom Katana slash */
export function synthBladeSlash(sr: number, isKatana: boolean, variant: number): Float32Array {
  const rng = makeRng((isKatana ? 0x4a7a0 : 0xb1ad0) + variant * 1553)
  const len = Math.floor(sr * (isKatana ? 0.24 : 0.28))
  const out = new Float32Array(len)
  const jit = 0.95 + rng() * 0.1
  const svf1 = new SVF()
  const svf2 = new SVF()
  const hi = isKatana ? 1.32 : 0.96

  for (let i = 0; i < len; i++) {
    const u = i / len
    const env = Math.sin(Math.pow(u, 0.65) * Math.PI)
    const fAir = (3200 * Math.pow(0.16, u) + 360) * hi * jit
    const fEdge = (5600 * Math.pow(0.32, u) + 1200) * hi * jit
    const w = white(rng)
    const air = svf1.process(w, fAir, 1.6, sr, 'bp')
    const edge = svf2.process(w * 0.7 + crackle(rng, 2.9) * 0.6, fEdge, 3.8, sr, 'bp')
    out[i] += (air * 0.72 + edge * 0.46) * env
  }
  addModes(
    out,
    sr,
    0.018,
    [
      [3680 * hi * jit, 0.036, 0.055],
      [6140 * hi * jit, 0.028, 0.045],
    ],
    rng,
    0.02,
  )
  return finalizeMono(out, sr, 0.86, 14)
}

/** Bullet deflected off hardened Monoblade / Katana steel (sharp spark SHING + gritty lead ricochet!) */
export function synthBladeDeflect(sr: number, isKatana: boolean): Float32Array {
  const rng = makeRng(isKatana ? 0x4a7df : 0xb1adf)
  const len = Math.floor(sr * 0.3)
  const out = new Float32Array(len)
  const hi = isKatana ? 1.18 : 0.94

  for (let i = 0; i < Math.floor(sr * 0.015); i++) {
    out[i] += friedlander(i / sr, 0.0013, 2.5, 0.00005) * 0.95
  }
  addMechClick(
    out,
    sr,
    {
      startSec: 0.001,
      bodyHz: 1100 * hi,
      midHz: 3200 * hi,
      hiHz: 6800 * hi,
      durSec: 0.016,
      amp: 0.62,
      thud: 0.2,
      metalness: 0.55,
    },
    rng,
  )
  addModes(
    out,
    sr,
    0.001,
    [
      [2680 * hi, 0.075, 0.14],
      [4320 * hi, 0.062, 0.15],
      [6840 * hi, 0.045, 0.11],
    ],
    rng,
    0.02,
  )
  // Gritty spinning ricocheting bullet zing
  const svfRic = new SVF()
  let ph = 0
  const ricStart = Math.floor(sr * 0.006)
  const ricEnd = Math.floor(sr * 0.21)
  const ricLen = Math.max(1, ricEnd - ricStart)
  for (let i = ricStart; i < ricEnd; i++) {
    const u = (i - ricStart) / ricLen
    const f = 4250 * Math.pow(0.24, u)
    ph += (2 * Math.PI * (f + white(rng) * 90)) / sr
    out[i] +=
      svfRic.process(Math.tanh(Math.sin(ph) * 2.0) * 0.72 + white(rng) * 0.3, f, 2.6, sr, 'bp') *
      Math.pow(1 - u, 1.75) *
      0.24
  }
  return finalizeMono(out, sr, 0.9, 16)
}

/** Juggernaut Titan Shock Fist punch & Seismic Slam */
export function synthBreacher(sr: number, slam: boolean): Float32Array {
  const rng = makeRng(slam ? 0xb4eac5 : 0xb4eac1)
  const len = Math.floor(sr * (slam ? 0.92 : 0.34))
  const out = new Float32Array(len)
  const svfSub = new SVF()
  const svfAir = new SVF()

  if (!slam) {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0, durSec: 0.085, f0: 2800, f1: 680, q: 1.2, mode: 'bp', amp: 0.32, attackSec: 0.008 },
      rng,
    )
    const punchStart = Math.floor(sr * 0.028)
    for (let i = punchStart; i < Math.floor(sr * 0.28); i++) {
      const t = (i - punchStart) / sr
      const punch = friedlander(t, 0.022, 2.2, 0.0006)
      const air = svfAir.process(white(rng), 620 * Math.exp(-t * 14) + 95, 0.7, sr, 'lp') * Math.exp(-t * 14)
      out[i] += softClip(punch * 1.15 + air * 0.85, 1.65, 0.14)
    }
    addMechClick(
      out,
      sr,
      {
        startSec: 0.026,
        bodyHz: 240,
        midHz: 860,
        hiHz: 2150,
        durSec: 0.024,
        amp: 0.42,
        thud: 0.55,
        metalness: 0.25,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.92, 16)
  }

  for (let i = 0; i < Math.floor(sr * 0.65); i++) {
    const t = i / sr
    const shock = friedlander(t, 0.038, 1.9, 0.0005)
    const sub =
      svfSub.process(white(rng) * 0.85 + crackle(rng, 2.4) * 0.5, 92, 0.85, sr, 'lp') * Math.exp(-t * 5.2)
    const crack =
      svfAir.process(
        crackle(rng, 2.3) * 1.5 + white(rng) * 0.4,
        2400 * Math.exp(-t * 8) + 140,
        0.65,
        sr,
        'lp',
      ) * Math.exp(-t * 7.8)
    out[i] += softClip(shock * 1.25 + sub * 1.1 + crack * 0.95, 1.85, 0.14)
  }
  for (let g = 0; g < 22; g++) {
    const tg = 0.03 + Math.pow(rng(), 1.25) * 0.68
    addNoiseBurst(
      out,
      sr,
      {
        startSec: tg,
        durSec: 0.015 + rng() * 0.022,
        f0: 2100 + rng() * 3400,
        f1: 420,
        q: 1.3,
        mode: 'bp',
        amp: 0.16 * (1 - tg),
        crackleMix: 0.6,
      },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.95, 35)
}

/** Arc-Soldier High-Voltage Bio-Electric Cast, Impact & Nova (authentic crackling Tesla lightning, ZERO ray-gun buzz!) */
export function synthArc(sr: number, kind: 'cast' | 'impact' | 'nova'): Float32Array {
  const rng = makeRng(kind === 'nova' ? 0xa4c99 : kind === 'impact' ? 0xa4c22 : 0xa4c11)
  const dur = kind === 'nova' ? 0.85 : kind === 'impact' ? 0.48 : 0.3
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const svfZap = new SVF()
  const svfOzone = new SVF()
  const svfThunder = new SVF()

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = t / dur
    const snap = friedlander(t, kind === 'nova' ? 0.012 : kind === 'cast' ? 0.0026 : 0.0045, 2.15, 0.00006)
    // Authentic erratic high-voltage Jacob's-ladder AC arc bursts (120Hz + chaotic micro-arcs!)
    const acGate =
      0.25 + 0.75 * Math.pow(Math.abs(Math.sin(2 * Math.PI * 120 * t + Math.sin(t * 73) * 0.6)), 0.5)
    const zapEnv = (t < 0.0008 ? t / 0.0008 : 1) * Math.pow(1 - u, kind === 'nova' ? 1.6 : 1.95)
    const zap =
      svfZap.process(
        crackle(rng, 2.05) * 1.95 + white(rng) * 0.2,
        (kind === 'cast' ? 5800 : 4500) * Math.exp(-t * 4.5) + 1150,
        0.9,
        sr,
        'bp',
      ) *
      acGate *
      zapEnv

    // Crisp ozone discharge whip (especially on cast!)
    const ozone =
      svfOzone.process(
        crackle(rng, 2.3) * 1.5 + white(rng) * 0.3,
        2800 * Math.pow(0.28, u) + 420,
        1.35,
        sr,
        'bp',
      ) *
      zapEnv *
      (kind === 'cast' ? 0.62 : 0.38)

    // Thunderclap body on impact & nova (and crisp tight air-snap on cast)
    const thunder =
      svfThunder.process(
        white(rng) * 0.6 + crackle(rng, 2.65) * 1.15,
        (kind === 'cast' ? 950 : 1480) * Math.exp(-t * 7) + 85,
        0.65,
        sr,
        'lp',
      ) *
      Math.exp(-t * (kind === 'nova' ? 4.8 : kind === 'impact' ? 7.6 : 16)) *
      (kind === 'nova' ? 1.1 : kind === 'impact' ? 0.85 : 0.45)

    out[i] += softClip(snap * (kind === 'nova' ? 1.25 : 1.0) + zap * 1.32 + ozone + thunder, 1.8, 0.06)
  }
  return finalizeMono(out, sr, 0.94, 24)
}

/** Authentic military VHF tactical radio squelch + band-limited encrypted comms chirp */
export function synthRadioChirp(
  sr: number,
  kind: 'contact' | 'frag' | 'manDown' | 'flank' | 'suppress' | 'reload',
): Float32Array {
  const rng = makeRng(0x4ad10 + kind.charCodeAt(0) * 97 + kind.length * 31)
  const len = Math.floor(sr * 0.24)
  const out = new Float32Array(len)
  const svf = new SVF()

  // 1. PTT key-in white noise VHF squelch burst (0 - 38 ms)
  for (let i = 0; i < Math.floor(sr * 0.04); i++) {
    const t = i / sr
    const env = (t < 0.002 ? t / 0.002 : 1) * Math.exp(-t * 54)
    out[i] += softClip(svf.process(white(rng), 1920, 1.3, sr, 'bp') * 1.7, 1.85) * env * 0.68
  }

  // 2. Band-limited Motorola/PRC-152 tactical confirmation pip (subtler, grittier radio texture)
  const notes: readonly [number, number, number][] =
    kind === 'frag' || kind === 'manDown'
      ? [
          [0.03, 0.048, 1320],
          [0.086, 0.048, 1000],
        ]
      : kind === 'flank' || kind === 'suppress'
        ? [
            [0.03, 0.046, 1080],
            [0.082, 0.044, 1360],
          ]
        : [[0.032, 0.052, 1160]]

  for (const [startSec, durSec, freq] of notes) {
    const sIdx = Math.floor(startSec * sr)
    const nLen = Math.floor(durSec * sr)
    const bp = new SVF()
    let ph = 0
    for (let k = 0; k < nLen && sIdx + k < len; k++) {
      const env = Math.min(1, k / (0.0025 * sr)) * Math.min(1, (nLen - k) / (0.0035 * sr))
      ph += (2 * Math.PI * freq) / sr
      const tone = softClip(Math.sin(ph) * 0.58 + white(rng) * 0.24, 1.65)
      out[sIdx + k] += bp.process(tone, 1580, 0.95, sr, 'bp') * env * 0.26
    }
  }

  // 3. Crisp VHF squelch tail release click
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.148,
      durSec: 0.056,
      f0: 2350,
      f1: 960,
      q: 1.5,
      mode: 'bp',
      amp: 0.48,
      attackSec: 0.001,
      decayPow: 2.3,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.78, 10)
}

/** Cinematic Bullet Time transition (entering: deep time-dilation sub drop; exiting: crisp reverse-air phase snap) */
export function synthBulletTimeShift(sr: number, entering: boolean): Float32Array {
  const rng = makeRng(entering ? 0xb7101 : 0xb7100)
  const dur = entering ? 0.54 : 0.28
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const svfAir = new SVF()
  const svfSub = new SVF()
  let phSub = 0
  let phHarm = 0

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = t / dur
    if (entering) {
      const fSub = 152 * Math.pow(0.24, Math.pow(u, 0.65))
      phSub += (2 * Math.PI * fSub) / sr
      phHarm += (2 * Math.PI * fSub * 1.5) / sr
      const subEnv = (t < 0.012 ? t / 0.012 : 1) * Math.pow(1 - u, 1.35)
      const sub = (Math.sin(phSub) * 0.8 + Math.sin(phHarm) * 0.18) * subEnv
      const air =
        svfAir.process(white(rng), 2800 * Math.pow(0.08, Math.pow(u, 0.7)), 1.35, sr, 'lp') *
        Math.sin(u * Math.PI) *
        0.54
      out[i] += softClip(sub * 0.95 + air, 1.35)
    } else {
      // Crisp atmospheric reverse-rush & subtle sub phase-snap back to real time (zero cartoon bloop!)
      const airEnv = Math.pow(u, 1.15) * Math.pow(1 - u, 0.55) * 2.4
      const air =
        svfAir.process(white(rng) * 0.85 + crackle(rng, 3.0) * 0.3, 320 * Math.pow(16, u), 1.15, sr, 'bp') *
        airEnv
      const snap = friedlander(t - dur * 0.72, 0.014, 2.6, 0.001) * 0.65
      const sub = svfSub.process(white(rng), 110, 0.8, sr, 'lp') * Math.sin(u * Math.PI) * 0.35
      out[i] += softClip(air * 0.78 + snap + sub, 1.4)
    }
  }
  return finalizeMono(out, sr, 0.88, 16)
}

/** Realistic Player Hurt impact (brutal dry ceramic plate THOCK vs muffled flesh body hit — zero chime!) */
export function synthPlayerHurt(sr: number, armor: boolean, heavy: boolean): Float32Array {
  const rng = makeRng((armor ? 0x91a0 : 0x91f0) + (heavy ? 7 : 1))
  const len = Math.floor(sr * (heavy ? 0.42 : 0.24))
  const out = new Float32Array(len)

  for (let i = 0; i < Math.floor(sr * 0.09); i++) {
    const t = i / sr
    out[i] += softClip(friedlander(t, heavy ? 0.024 : 0.013, 2.2, 0.0004) * 1.25, 1.6, 0.12)
  }
  if (armor) {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.001,
        bodyHz: 290,
        midHz: 1180,
        hiHz: 2950,
        durSec: 0.024,
        amp: 0.74,
        thud: 0.62,
        metalness: 0.22,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.001, durSec: 0.09, f0: 2400, f1: 360, q: 1.0, mode: 'bp', amp: 0.48, crackleMix: 0.5 },
      rng,
    )
  } else {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.002, durSec: 0.14, f0: 980, f1: 160, q: 0.85, mode: 'lp', amp: 0.58, crackleMix: 0.25 },
      rng,
    )
  }
  if (heavy) {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.01, durSec: 0.34, f0: 420, f1: 68, q: 0.7, mode: 'lp', amp: 0.48, decayPow: 1.8 },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.92, 20)
}

/** Archetype-tailored kinetic dash whoosh */
export function synthDash(sr: number, kind: 'vanguard' | 'juggernaut' | 'arc' | 'reaper'): Float32Array {
  const rng = makeRng(0xda54 + kind.charCodeAt(0) * 137)
  const len = Math.floor(sr * 0.32)
  const out = new Float32Array(len)
  const svf = new SVF()

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = t / (len / sr)
    const env = Math.sin(Math.pow(u, 0.52) * Math.PI)
    const f0 = kind === 'reaper' ? 3600 : kind === 'juggernaut' ? 920 : kind === 'arc' ? 4200 : 1850
    const f1 = kind === 'reaper' ? 420 : kind === 'juggernaut' ? 95 : 260
    const fc = f0 * Math.pow(f1 / f0, u)
    const raw =
      kind === 'arc'
        ? white(rng) * 0.45 + crackle(rng, 2.3) * 1.25
        : white(rng) * 0.85 + crackle(rng, 3.0) * 0.4
    out[i] += svf.process(raw, fc, kind === 'reaper' ? 1.6 : 0.95, sr, 'bp') * env * 0.85
    if (kind === 'juggernaut' || kind === 'vanguard') {
      out[i] +=
        friedlander(t, kind === 'juggernaut' ? 0.022 : 0.011, 2.4, 0.001) *
        (kind === 'juggernaut' ? 0.8 : 0.45)
    }
  }
  return finalizeMono(out, sr, 0.86, 18)
}

/** Crate / steel barrel prop grab, drop, throw, and impact foley */
export function synthPropFoley(sr: number, kind: 'grab' | 'drop' | 'throw' | 'impact'): Float32Array {
  const rng = makeRng(0x9809 + kind.charCodeAt(0) * 211)
  const len = Math.floor(sr * (kind === 'impact' ? 0.28 : 0.22))
  const out = new Float32Array(len)

  if (kind === 'throw') {
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0,
        durSec: 0.19,
        f0: 980,
        f1: 140,
        q: 0.85,
        mode: 'bp',
        amp: 0.65,
        attackSec: 0.014,
        decayPow: 1.7,
      },
      rng,
    )
    for (let i = 0; i < Math.floor(sr * 0.05); i++) {
      out[i] += friedlander(i / sr, 0.014, 2.5, 0.002) * 0.55
    }
  } else {
    const heavy = kind === 'impact' ? 1.2 : kind === 'drop' ? 0.95 : 0.72
    for (let i = 0; i < Math.floor(sr * 0.05); i++) {
      out[i] += friedlander(i / sr, 0.011, 2.5, 0.0004) * heavy
    }
    addMechClick(
      out,
      sr,
      {
        startSec: 0.002,
        bodyHz: 220,
        midHz: 780,
        hiHz: 2150,
        durSec: 0.028,
        amp: 0.62 * heavy,
        thud: 0.6,
        metalness: 0.32,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.002, durSec: 0.075, f0: 1650, f1: 320, q: 1.0, mode: 'bp', amp: 0.34 * heavy },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.84, 14)
}

/** Dropped helmet or dropped soldier rifle ground clatter */
export function synthEquipmentDrop(sr: number, kind: 'helmet' | 'weapon'): Float32Array {
  const rng = makeRng(kind === 'helmet' ? 0x4e1e7 : 0x5ea90)
  const len = Math.floor(sr * 0.22)
  const out = new Float32Array(len)
  if (kind === 'helmet') {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.002,
        bodyHz: 340,
        midHz: 960,
        hiHz: 2200,
        durSec: 0.022,
        amp: 0.65,
        thud: 0.48,
        metalness: 0.18,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.088,
        bodyHz: 370,
        midHz: 1050,
        hiHz: 2400,
        durSec: 0.016,
        amp: 0.36,
        thud: 0.32,
        metalness: 0.16,
      },
      rng,
    )
  } else {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.002, durSec: 0.055, f0: 1750, f1: 340, q: 1.0, mode: 'bp', amp: 0.34 },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.004,
        bodyHz: 380,
        midHz: 1520,
        hiHz: 3750,
        durSec: 0.02,
        amp: 0.64,
        thud: 0.44,
        metalness: 0.34,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.072,
        bodyHz: 480,
        midHz: 1920,
        hiHz: 4350,
        durSec: 0.015,
        amp: 0.38,
        thud: 0.25,
        metalness: 0.32,
      },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.78, 12)
}

/** Generate continuous stereo arid desert breeze buffer (seamless 4-second loop) */
export function buildDesertAmbienceBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate
  const dur = 4.0
  const len = Math.floor(sr * dur)
  const buf = ctx.createBuffer(2, len, sr)
  const rng = makeRng(0xde5e47)
  const xfade = Math.floor(sr * 0.35)

  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(len + xfade)
    const lpLow = new SVF()
    const bpAir = new SVF()
    for (let i = 0; i < raw.length; i++) {
      const w = white(rng)
      const lowWind = lpLow.process(w, 260, 0.7, sr, 'lp') * 0.65
      const dryAir = bpAir.process(w, 720 + (ch === 0 ? -45 : 45), 0.75, sr, 'bp') * 0.35
      raw[i] = lowWind + dryAir
    }
    const out = buf.getChannelData(ch)
    for (let i = 0; i < len; i++) {
      if (i < xfade) {
        const a = i / xfade
        out[i] = raw[i] * Math.sqrt(a) + raw[len + i] * Math.sqrt(1 - a)
      } else {
        out[i] = raw[i]
      }
    }
    let peak = 0
    for (let i = 0; i < len; i++) if (Math.abs(out[i]) > peak) peak = Math.abs(out[i])
    if (peak > 1e-6) {
      const s = 0.7 / peak
      for (let i = 0; i < len; i++) out[i] *= s
    }
  }
  return buf
}

export type SaberHumLayer = 'idle' | 'swingLow' | 'swingHigh' | 'sizzle'

export type SaberHumBank = {
  idle: AudioBuffer
  swingLow: AudioBuffer
  swingHigh: AudioBuffer
  sizzle: AudioBuffer
}

function makeSaberHarmonicLoop(
  ctx: BaseAudioContext,
  sr: number,
  durSec: number,
  fAHz: number,
  fBHz: number,
  flutterHz: number,
  flutterDepth: number,
  drive: number,
  bright: number,
  subAmt: number,
  bodyHz: number,
  throatHz: number,
  edgeHz: number,
  seed: number,
  targetPeak: number,
): AudioBuffer {
  const len = Math.floor(sr * durSec)
  const actualDur = len / sr
  const preRoll = Math.floor(sr * 0.3)
  const xfade = Math.floor(sr * 0.24)
  const buf = ctx.createBuffer(2, len, sr)
  const rng = makeRng(seed)

  // Snap every oscillator frequency to an exact integer number of cycles over `actualDur` for 0-click looping!
  const snap = (hz: number) => Math.max(1, Math.round(hz * actualDur)) / actualDur
  const fA = snap(fAHz)
  const fB = snap(fBHz)
  const fSub = snap(fAHz * 0.5)
  const fFlut = snap(flutterHz)
  const fBreath = snap(0.625)

  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(len + xfade)
    const svfBody = new SVF()
    const svfThroat = new SVF()
    const svfEdge = new SVF()
    const svfAir = new SVF()
    const chPhase = ch === 0 ? 0 : 0.22
    const chThroatOff = ch === 0 ? -12 : 12

    // Pre-roll filters for 0.3s so steady-state SVF memory matches exact periodic boundary (zero click!)
    for (let i = -preRoll; i < len + xfade; i++) {
      const t = i / sr
      const phA = 2 * Math.PI * fA * t + chPhase * 0.32
      const phB = 2 * Math.PI * fB * t - chPhase * 0.48
      const phSub = 2 * Math.PI * fSub * t
      const breath = 0.95 + 0.05 * Math.sin(2 * Math.PI * fBreath * t + chPhase)
      const flutter =
        (1 - flutterDepth + flutterDepth * Math.sin(2 * Math.PI * fFlut * t + chPhase * 0.35)) * breath
      const core = saberCoreVoice(phA, phB, phSub, drive, flutter, bright, subAmt)

      const bOut = svfBody.process(core, bodyHz, 1.08, sr, 'lp')
      const tOut = svfThroat.process(core, throatHz + chThroatOff, 1.45, sr, 'bp')
      const eOut = svfEdge.process(core, edgeHz - chThroatOff * 1.4, 1.25, sr, 'bp')
      const ion = svfAir.process(white(rng) * 0.55 + crackle(rng, 2.7) * 0.72, edgeHz * 2.1, 0.95, sr, 'bp')
      const sample = bOut * 0.68 + tOut * 0.4 + eOut * 0.22 * bright + ion * 0.055 * bright
      if (i >= 0) raw[i] = sample
    }

    const out = buf.getChannelData(ch)
    for (let i = 0; i < len; i++) {
      if (i < xfade) {
        const a = i / xfade
        out[i] = raw[i] * Math.sqrt(a) + raw[len + i] * Math.sqrt(1 - a)
      } else {
        out[i] = raw[i]
      }
    }

    // Exact zero-transient DC mean removal + clean normalization (keeps wrap boundary 100% click-free!)
    let mean = 0
    for (let i = 0; i < len; i++) mean += out[i]
    mean /= len
    let peak = 0
    for (let i = 0; i < len; i++) {
      const y = out[i] - mean
      out[i] = y
      if (Math.abs(y) > peak) peak = Math.abs(y)
    }
    if (peak > 1e-6) {
      const s = targetPeak / peak
      for (let i = 0; i < len; i++) out[i] *= s
    }
    // 8-sample smooth wrap bridge guarantees zero click discontinuity at loop boundary
    const seam = 0.5 * (out[0] + out[len - 1])
    for (let k = 0; k < 4; k++) {
      const w = k / 4
      out[k] = seam * (1 - w) + out[k] * w
      out[len - 1 - k] = seam * (1 - w) + out[len - 1 - k] * w
    }
  }
  return buf
}

/**
 * Generate a single seamless, zero-click true-stereo SmoothSwing Solaris Lightsaber continuous loop layer.
 * Mutually-prime long cycle lengths (4.7s / 3.7s / 3.1s / 4.3s) ensure layered plasma hum never repeats.
 */
export function buildSaberHumLayer(ctx: BaseAudioContext, layer: SaberHumLayer): AudioBuffer {
  const sr = ctx.sampleRate

  if (layer === 'idle') {
    // 1. Ultra-silky, warm cinema projector-motor + magnetic hum (108.0 Hz & 109.5 Hz organic drift!)
    return makeSaberHarmonicLoop(
      ctx,
      sr,
      4.7,
      108.0,
      109.5,
      26.5,
      0.048,
      1.14,
      0.84,
      0.12,
      270,
      350,
      700,
      0x5ab101,
      0.8,
    )
  }

  if (layer === 'swingLow') {
    // 2. SmoothSwing Pair A (Velvety warm resonant Doppler body)
    return makeSaberHarmonicLoop(
      ctx,
      sr,
      3.7,
      102.0,
      103.7,
      30.0,
      0.068,
      1.28,
      1.02,
      0.15,
      380,
      340,
      650,
      0x5ab102,
      0.84,
    )
  }

  if (layer === 'swingHigh') {
    // 3. SmoothSwing Pair B (Luminous, airy high-harmonic Doppler edge)
    return makeSaberHarmonicLoop(
      ctx,
      sr,
      3.1,
      124.0,
      126.1,
      34.0,
      0.072,
      1.24,
      1.28,
      0.1,
      500,
      580,
      1020,
      0x5ab103,
      0.84,
    )
  }

  // 4. Long seamless stereo warm ionized plasma corona shimmer bed (zero shrill white static!)
  const sDur = 4.3
  const sLen = Math.floor(sr * sDur)
  const sPre = Math.floor(sr * 0.15)
  const sXfade = Math.floor(sr * 0.25)
  const sizzle = ctx.createBuffer(2, sLen, sr)
  const sRng = makeRng(0x5ab104)
  const warmSizzle = makeWarmNoise(sRng)
  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(sLen + sXfade)
    const bp1 = new SVF()
    const bp2 = new SVF()
    for (let i = -sPre; i < sLen + sXfade; i++) {
      const wn = warmSizzle(0.68)
      const c = crackle(sRng, 2.7)
      const hiss = bp1.process(wn * 0.82 + c * 0.42, ch === 0 ? 2750 : 3050, 0.88, sr, 'bp')
      const spark = bp2.process(crackle(sRng, 2.35) * 1.15, ch === 0 ? 5200 : 5700, 1.25, sr, 'bp')
      if (i >= 0) raw[i] = hiss * 0.78 + spark * 0.28
    }
    const out = sizzle.getChannelData(ch)
    for (let i = 0; i < sLen; i++) {
      if (i < sXfade) {
        const a = i / sXfade
        out[i] = raw[i] * Math.sqrt(a) + raw[sLen + i] * Math.sqrt(1 - a)
      } else {
        out[i] = raw[i]
      }
    }
    let peak = 0
    for (let i = 0; i < sLen; i++) if (Math.abs(out[i]) > peak) peak = Math.abs(out[i])
    if (peak > 1e-6) {
      const s = 0.72 / peak
      for (let i = 0; i < sLen; i++) out[i] *= s
    }
    // 8-sample smooth wrap bridge guarantees zero click discontinuity across stochastic noise seam
    const midSeam = 0.5 * (out[0] + out[sLen - 1])
    for (let k = 0; k < 4; k++) {
      const w = k / 4
      out[k] = midSeam * (1 - w) + out[k] * w
      out[sLen - 1 - k] = midSeam * (1 - w) + out[sLen - 1 - k] * w
    }
  }

  return sizzle
}

/**
 * Generate seamless, zero-click true-stereo SmoothSwing Solaris Lightsaber continuous loop buffers:
 * - `idle`: Dual-interlocking 35mm projector-motor + CRT tube magnetic hum (92.5 Hz & 94.1 Hz organic swirl)
 * - `swingLow`: Warm, deep, resonant Doppler body pair (87.5 Hz & 89.2 Hz) driven by live blade motion
 * - `swingHigh`: Bright, aggressive harmonic Doppler edge pair (110 Hz & 112.1 Hz) crossfaded with swingLow
 * - `sizzle`: Stereo ionized plasma corona shimmer & micro-crackle bed
 */
export function buildSaberHumBuffers(ctx: BaseAudioContext): SaberHumBank {
  return {
    idle: buildSaberHumLayer(ctx, 'idle'),
    swingLow: buildSaberHumLayer(ctx, 'swingLow'),
    swingHigh: buildSaberHumLayer(ctx, 'swingHigh'),
    sizzle: buildSaberHumLayer(ctx, 'sizzle'),
  }
}

// ============================================================================
// 9. DESTRUCTIBLE ENVIRONMENT PHYSICAL DSP (GLASS, CONCRETE, METAL, FUEL, LAMPS)
// ============================================================================

/** Tempered bunker observation glass spiderweb crack vs cascading multi-shard shatter! */
export function synthGlassBreak(sr: number, shatter: boolean, variant = 0): Float32Array {
  const rng = makeRng((shatter ? 0x61a55 : 0x61a11) + variant * 2381)
  const len = Math.floor(sr * (shatter ? 0.62 : 0.24))
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  // 1. Sharp brittle tempered-glass fracture snap
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0,
      durSec: shatter ? 0.045 : 0.028,
      f0: 7200 * jit,
      f1: 2400,
      q: 1.2,
      mode: 'hp',
      amp: shatter ? 0.92 : 0.68,
      attackSec: 0.0002,
      decayPow: 2.3,
      crackleMix: 0.85,
      cracklePow: 2.2,
    },
    rng,
  )

  // 2. High-frequency crystalline glass pane ring + splintering shards
  const shardCount = shatter ? 32 : 10
  for (let i = 0; i < shardCount; i++) {
    const t0 = shatter ? 0.004 + Math.pow(rng(), 1.45) * 0.44 : 0.004 + rng() * 0.12
    const fBase = (2800 + rng() * 5800) * jit
    const decay = shatter ? 0.022 + rng() * 0.055 : 0.012 + rng() * 0.022
    const amp = (shatter ? 0.14 : 0.1) * (0.4 + rng() * 0.85) * (1 - t0 * 1.1)
    if (amp > 0.015) {
      addModes(
        out,
        sr,
        t0,
        [
          [fBase, decay, amp],
          [fBase * (1.42 + rng() * 0.35), decay * 0.72, amp * 0.58],
        ],
        rng,
        0.04,
      )
    }
  }

  return finalizeMono(out, sr, 0.9, 14)
}

/** Concrete Jersey barrier spalling, rebar snap & heavy masonry collapse rumble! */
export function synthConcreteCrumble(sr: number, heavy: boolean, variant = 0): Float32Array {
  const rng = makeRng((heavy ? 0xc2b00 : 0xc2a00) + variant * 2713)
  const len = Math.floor(sr * (heavy ? 0.78 : 0.44))
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  // 1. Deep structural masonry crack & collapse thud
  for (let i = 0; i < Math.floor(sr * 0.085); i++) {
    const t = i / sr
    out[i] += softClip(
      friedlander(t, (heavy ? 0.015 : 0.009) * jit, 2.5, 0.0003) * (heavy ? 1.35 : 0.95),
      1.5,
      0.1,
    )
  }
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.004,
      durSec: heavy ? 0.36 : 0.18,
      f0: heavy ? 1100 * jit : 1650 * jit,
      f1: 180,
      q: 0.78,
      mode: 'lp',
      amp: heavy ? 0.74 : 0.52,
      attackSec: 0.004,
      decayPow: 1.75,
      crackleMix: 0.55,
    },
    rng,
  )

  // 2. Cascading tumbling concrete boulders & raining gravel chunks
  const chunks = heavy ? 28 : 14
  for (let i = 0; i < chunks; i++) {
    const t0 = 0.02 + Math.pow(rng(), 1.35) * (heavy ? 0.58 : 0.32)
    const f0 = (420 + rng() * 2400) * jit
    const amp = (heavy ? 0.24 : 0.16) * (0.45 + rng() * 0.75) * (1 - t0 / (heavy ? 0.82 : 0.48))
    if (amp > 0.015) {
      addNoiseBurst(
        out,
        sr,
        {
          startSec: t0,
          durSec: 0.014 + rng() * 0.022,
          f0,
          f1: f0 * 0.45,
          q: 1.4,
          mode: 'bp',
          amp,
          attackSec: 0.0005,
          decayPow: 2.3,
          crackleMix: 0.72,
        },
        rng,
      )
    }
  }

  return finalizeMono(out, sr, 0.92, 14)
}

/** Buckling sheet-metal rip, hollow steel crate/drum crush & clattering metal panels! */
export function synthMetalTear(sr: number, variant = 0): Float32Array {
  const rng = makeRng(0x57ee10 + variant * 3019)
  const len = Math.floor(sr * 0.52)
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  // 1. Heavy hollow drum/crate structural crunch
  for (let i = 0; i < Math.floor(sr * 0.07); i++) {
    const t = i / sr
    out[i] += softClip(friedlander(t, 0.011 * jit, 2.4, 0.0002) * 1.2, 1.6, 0.12)
  }
  // 2. Harsh sheet-metal tear screech-rip burst
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.005,
      durSec: 0.18,
      f0: 3200 * jit,
      f1: 720,
      q: 1.85,
      mode: 'bp',
      amp: 0.62,
      attackSec: 0.003,
      decayPow: 1.6,
      crackleMix: 0.78,
      cracklePow: 2.1,
    },
    rng,
  )
  // 3. Damped sheet-metal modes + clattering torn steel panels
  addModes(
    out,
    sr,
    0.002,
    [
      [285 * jit, 0.09, 0.24],
      [512 * jit, 0.075, 0.2],
      [890 * jit, 0.06, 0.17],
      [1480 * jit, 0.048, 0.14],
      [2340 * jit, 0.036, 0.1],
    ],
    rng,
    0.05,
  )
  for (let i = 0; i < 6; i++) {
    const t0 = 0.08 + i * 0.058 + rng() * 0.025
    addModes(
      out,
      sr,
      t0,
      [
        [(620 + rng() * 480) * jit, 0.032, 0.12 * (1 - i * 0.12)],
        [(1350 + rng() * 900) * jit, 0.022, 0.09 * (1 - i * 0.12)],
      ],
      rng,
      0.04,
    )
  }

  return finalizeMono(out, sr, 0.9, 14)
}

/** Pressurized steel drum liquid/vapor puncture hiss or flaring pre-detonation torch roar! */
export function synthFuelHiss(sr: number, igniting: boolean): Float32Array {
  const rng = makeRng(igniting ? 0xf1a2e0 : 0x515500)
  const len = Math.floor(sr * (igniting ? 0.38 : 0.42))
  const out = new Float32Array(len)

  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0,
      durSec: igniting ? 0.35 : 0.38,
      f0: igniting ? 3600 : 5400,
      f1: igniting ? 1100 : 2800,
      q: 0.95,
      mode: igniting ? 'bp' : 'hp',
      amp: igniting ? 0.72 : 0.52,
      attackSec: 0.018,
      decayPow: igniting ? 0.85 : 1.5,
      crackleMix: igniting ? 0.55 : 0.28,
      cracklePow: 2.5,
    },
    rng,
  )
  if (igniting) {
    // Low roaring fuel torch ignition whoosh ramping up right before detonation!
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.02,
        durSec: 0.34,
        f0: 540,
        f1: 180,
        q: 0.85,
        mode: 'lp',
        amp: 0.68,
        attackSec: 0.08,
        decayPow: 0.6,
        crackleMix: 0.2,
      },
      rng,
    )
  }

  return finalizeMono(out, sr, 0.86, 14)
}

/** Shootable range floodlight / aviation beacon glass bulb pop + short electrical arc zap! */
export function synthLampPop(sr: number): Float32Array {
  const rng = makeRng(0x1a9001)
  const len = Math.floor(sr * 0.36)
  const out = new Float32Array(len)

  // Hollow vacuum-bulb POP
  for (let i = 0; i < Math.floor(sr * 0.025); i++) {
    const t = i / sr
    out[i] += softClip(friedlander(t, 0.0042, 2.5, 0.0001) * 1.15, 1.5, 0.1)
  }
  // Electrical ballast spark crackle
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.004,
      durSec: 0.14,
      f0: 4800,
      f1: 1200,
      q: 1.5,
      mode: 'bp',
      amp: 0.56,
      attackSec: 0.001,
      decayPow: 1.9,
      crackleMix: 0.9,
      cracklePow: 1.8,
    },
    rng,
  )
  // Falling lamp glass tinkles
  for (let i = 0; i < 12; i++) {
    const t0 = 0.018 + rng() * 0.25
    const f = 3400 + rng() * 4800
    addModes(out, sr, t0, [[f, 0.025, 0.1 * (1 - t0 * 2.5)]], rng, 0.04)
  }

  return finalizeMono(out, sr, 0.88, 14)
}
