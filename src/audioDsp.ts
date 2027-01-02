/**
 * Sample-accurate physical-modeling DSP synthesis library for OpenSourceOperator.
 *
 * Generates realistic, multi-variant procedural AudioBuffers (firearms, dry gunmetal actions,
 * metallic/ceramic/masonry/flesh impacts, footsteps, explosions, exotic weapons, and a true
 * stereo Dustfall Range outdoor desert canyon impulse response) with zero external asset files.
 */

export type Rng = () => number

type FastRng = Rng & { _s?: number }

const INV_U32 = 1 / 4294967296
const MAX_U01 = 4294967295 * INV_U32

function nextU01(rng: Rng): number {
  const prev = (rng as FastRng)._s
  if (prev === undefined) return rng()
  const s = (prev + 0x6d2b79f5) | 0
  ;(rng as FastRng)._s = s
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) * INV_U32
}

function nextU01Unit(rng: Rng): number {
  const prev = (rng as FastRng)._s
  if (prev === undefined) {
    const v = rng()
    return !(v > 0) ? 0 : v >= 1 ? MAX_U01 : v
  }
  const s = (prev + 0x6d2b79f5) | 0
  ;(rng as FastRng)._s = s
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) * INV_U32
}

/** Fast deterministic PRNG (Mulberry32) for reproducible round-robin sound banks */
export function makeRng(seed: number): Rng {
  const fn = (() => nextU01(fn)) as FastRng
  fn._s = seed | 0
  return fn
}

/** Smooth bipolar white sample in [-1, 1] */
const white = (rng: Rng) => nextU01(rng) * 2 - 1

const CRACKLE_LUT_HALF = 256
const CRACKLE_LUT_SPAN = CRACKLE_LUT_HALF * 2
const crackleLuts = new Map<number, Float32Array>()
const crackleFastLuts: (Float32Array | null)[] = new Array(501).fill(null)

function buildCrackleLut(power: number): Float32Array {
  const lut = new Float32Array(CRACKLE_LUT_SPAN + 1)
  const inv = 1 / CRACKLE_LUT_HALF
  lut[CRACKLE_LUT_HALF] = 0
  for (let i = 1; i < CRACKLE_LUT_HALF; i++) {
    const mag = Math.pow(i * inv, power)
    lut[CRACKLE_LUT_HALF + i] = mag
    lut[CRACKLE_LUT_HALF - i] = -mag
  }
  lut[0] = -1
  lut[CRACKLE_LUT_SPAN] = 1
  return lut
}

function getCrackleLut(power: number): Float32Array | null {
  if (power > 0 && power <= 5) {
    const key = Math.round(power * 100)
    if (key / 100 === power) {
      let fast = crackleFastLuts[key]
      if (!fast) {
        fast = buildCrackleLut(power)
        crackleFastLuts[key] = fast
      }
      return fast
    }
  }
  let lut = crackleLuts.get(power)
  if (!lut) {
    if (!Number.isFinite(power) || power <= 0 || crackleLuts.size >= 64) return null
    lut = buildCrackleLut(power)
    crackleLuts.set(power, lut)
  }
  return lut
}

function crackleFromLut(rng: Rng, lut: Float32Array | null, power: number): number {
  if (!lut) {
    const u = nextU01(rng) * 2 - 1
    const a = u < 0 ? -u : u
    return (u < 0 ? -1 : u > 0 ? 1 : 0) * Math.pow(a, power)
  }
  const pos = nextU01Unit(rng) * CRACKLE_LUT_SPAN
  const idx = pos | 0
  return lut[idx] + (lut[idx + 1] - lut[idx]) * (pos - idx)
}

/** Spiky super-Gaussian crackle sample (models supersonic gas turbulence, gravel, ceramic shatter) */
function crackle(rng: Rng, power = 3.2): number {
  if (power === 2) {
    const u = nextU01(rng) * 2 - 1
    return u * Math.abs(u)
  }
  if (power === 3) {
    const u = nextU01(rng) * 2 - 1
    return u * u * u
  }
  if (power === 2.5) {
    const u = nextU01(rng) * 2 - 1
    const a = u < 0 ? -u : u
    return u * a * Math.sqrt(a)
  }
  if (power === 4) {
    const u = nextU01(rng) * 2 - 1
    const u2 = u * u
    return u * Math.abs(u) * u2
  }
  const lut = getCrackleLut(power)
  if (!lut) {
    const u = nextU01(rng) * 2 - 1
    const a = u < 0 ? -u : u
    return (u < 0 ? -1 : u > 0 ? 1 : 0) * Math.pow(a, power)
  }
  const pos = nextU01Unit(rng) * CRACKLE_LUT_SPAN
  const idx = pos | 0
  return lut[idx] + (lut[idx + 1] - lut[idx]) * (pos - idx)
}

/** Accurate [5/4] Padé tanh(x) for |x| <= 2.5, exact Math.tanh beyond (monotonic, bounded in (-1, 1)) */
function fastTanh(x: number): number {
  const x2 = x * x
  if (x2 <= 6.25) {
    return (x * (945 + x2 * (105 + x2))) / (945 + x2 * (420 + 15 * x2))
  }
  return Math.tanh(x)
}

/** Asymmetric soft-saturation / acoustic overpressure waveshaper */
function softClip(x: number, drive = 1, bias = 0): number {
  if (bias === 0) return fastTanh(x * drive)
  return fastTanh(x * drive + bias) - fastTanh(bias)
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

function computeSvfCoeffs(cutoffHz: number, q: number, sr: number) {
  const safeSr = Number.isFinite(sr) && sr > 0 ? sr : 44100
  const maxFc = Math.max(15, safeSr * 0.43)
  const safeFc = Number.isFinite(cutoffHz) ? cutoffHz : 1000
  const fc = safeFc < 15 ? 15 : safeFc > maxFc ? maxFc : safeFc
  const qClamped = Number.isFinite(q) && q >= 0.25 ? q : 0.25
  const g = fastTan((Math.PI * fc) / safeSr)
  const k = 1 / qClamped
  const a1 = 1 / (1 + g * (g + k))
  const a2 = g * a1
  const a3 = g * a2
  return { fc, qClamped, safeSr, k, a1, a2, a3 }
}

/** Next sample index where monotonic exponential cutoff sweep `f0 * (f1/f0)^(u^exp)` can cross SVF's 0.4% threshold */
function nextSweepUpdateIndex(
  k: number,
  span: number,
  lastFc: number,
  f0: number,
  logRatio: number,
  invExp: number,
  maxFc: number,
): number {
  if (Math.abs(logRatio) < 1e-9 || !(f0 > 0)) return span
  let targetFc: number
  if (logRatio < 0) {
    if (lastFc <= 15) return span
    targetFc = lastFc / 1.004
    if (targetFc <= 15) return span
  } else {
    if (lastFc >= maxFc) return span
    targetFc = lastFc / 0.996
    if (targetFc >= maxFc) return span
  }
  const ratioLog = Math.log(targetFc / f0) / logRatio
  if (!(ratioLog > 0)) return k + 1
  if (ratioLog >= 1) return span
  return Math.max(k + 1, Math.ceil(Math.pow(ratioLog, invExp) * span))
}

/** Stateful 2-pole Chamberlin / SVF filter with cached coefficients for fast click-free synthesis */
export class SVF {
  private ic1eq = 0
  private ic2eq = 0
  private lastFc = -1
  private lastQ = -1
  private lastSr = -1
  private a1 = 0
  private a2 = 0
  private a3 = 0
  private k = 1

  reset() {
    this.ic1eq = 0
    this.ic2eq = 0
    this.lastFc = -1
    this.lastQ = -1
    this.lastSr = -1
  }

  process(x: number, cutoffHz: number, q: number, sr: number, mode: 'lp' | 'hp' | 'bp' | 'notch'): number {
    if (!Number.isFinite(x)) return 0
    const safeSr = Number.isFinite(sr) && sr > 0 ? sr : 44100
    const maxFc = Math.max(15, safeSr * 0.43)
    const safeFc = Number.isFinite(cutoffHz) ? cutoffHz : 1000
    const fc = safeFc < 15 ? 15 : safeFc > maxFc ? maxFc : safeFc
    const qClamped = Number.isFinite(q) && q >= 0.25 ? q : 0.25
    if (Math.abs(fc - this.lastFc) > fc * 0.004 || qClamped !== this.lastQ || safeSr !== this.lastSr) {
      this.lastFc = fc
      this.lastQ = qClamped
      this.lastSr = safeSr
      const g = fastTan((Math.PI * fc) / safeSr)
      const k = 1 / qClamped
      this.k = k
      this.a1 = 1 / (1 + g * (g + k))
      this.a2 = g * this.a1
      this.a3 = g * this.a2
    }
    const v3 = x - this.ic2eq
    const v1 = this.a1 * this.ic1eq + this.a2 * v3
    const v2 = this.ic2eq + this.a2 * this.ic1eq + this.a3 * v3
    let ic1 = 2 * v1 - this.ic1eq
    let ic2 = 2 * v2 - this.ic2eq
    if (Math.abs(ic1) < 1e-24) ic1 = 0
    if (Math.abs(ic2) < 1e-24) ic2 = 0
    this.ic1eq = ic1
    this.ic2eq = ic2
    if (mode === 'lp') return v2
    if (mode === 'bp') return v1
    if (mode === 'hp') return x - this.k * v1 - v2
    return x - this.k * v1
  }
}

export type StereoData = readonly [Float32Array, Float32Array]
export type AudioSampleData = Float32Array | StereoData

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

/** Linked-stereo 20 Hz DC blocker + boundary fade + exact balance-preserving peak normalization */
function finalizeStereo(
  left: Float32Array,
  right: Float32Array,
  sr: number,
  targetPeak = 0.94,
  fadeOutMs = 14,
): StereoData {
  const n = Math.min(left.length, right.length)
  const r = Math.exp((-2 * Math.PI * 20) / sr)
  let lx1 = 0
  let ly1 = 0
  let rx1 = 0
  let ry1 = 0
  let peak = 0
  for (let i = 0; i < n; i++) {
    const lx = Number.isFinite(left[i]) ? left[i] : 0
    const ly = lx - lx1 + r * ly1
    lx1 = lx
    ly1 = ly
    left[i] = ly

    const rx = Number.isFinite(right[i]) ? right[i] : 0
    const ry = rx - rx1 + r * ry1
    rx1 = rx
    ry1 = ry
    right[i] = ry

    const m = Math.max(Math.abs(ly), Math.abs(ry))
    if (m > peak) peak = m
  }
  const fadeSamples = Math.min(Math.floor((fadeOutMs / 1000) * sr), Math.floor(n * 0.25))
  for (let i = 0; i < fadeSamples; i++) {
    const idx = n - 1 - i
    const w = i / fadeSamples
    left[idx] *= w
    right[idx] *= w
  }
  if (peak > 1e-6) {
    const scale = targetPeak / peak
    for (let i = 0; i < n; i++) {
      left[i] *= scale
      right[i] *= scale
    }
  }
  return [left, right] as const
}

/**
 * Physically modeled supersonic ballistic propellant / downrange micro-N-wave crackle.
 * Real outdoor gunfire crackle is NOT smooth Gaussian noise — it is a Poisson stream of
 * discrete asymmetric micro-shocklets (Mach shock cells & supersonic bullet wake reflections)
 * with heavy-tailed amplitudes and micro-second N-wave steepening!
 */
function addSupersonicCrackle(
  out: Float32Array,
  sr: number,
  opts: {
    startSec: number
    durSec: number
    rateHz: number
    amp: number
    widthMsMin?: number
    widthMsMax?: number
    decayPow?: number
    fLow?: number
    fHigh?: number
  },
  rng: Rng,
) {
  const n = out.length
  const startSec = Math.max(0, opts.startSec)
  const dur = Math.max(0.004, opts.durSec)
  const endSec = Math.min(n / sr, startSec + dur)
  const wMin = (opts.widthMsMin ?? 0.1) / 1000
  const wMax = (opts.widthMsMax ?? 0.55) / 1000
  const decayPow = opts.decayPow ?? 1.85
  const rate = Math.max(20, opts.rateHz)

  const sIdx = Math.max(0, Math.floor(startSec * sr))
  const eIdx = Math.min(n, Math.ceil((endSec + 0.005) * sr))
  if (sIdx >= eIdx) return
  const span = eIdx - sIdx
  const temp = new Float32Array(span)
  let t = startSec
  let count = 0
  const maxEvents = 420
  while (t < endSec && count < maxEvents) {
    const u = (t - startSec) / dur
    const env = (u < 0.06 ? u / 0.06 : 1) * Math.pow(Math.max(0, 1 - u), decayPow)
    // Heavy-tailed Pareto-like amplitude distribution: occasional loud snapping whips amidst finer crackle!
    const heavyTail = Math.pow(Math.max(0.08, rng()), -0.35)
    const a = Math.min(1.45, heavyTail * 0.34) * env * opts.amp
    const w = wMin + (wMax - wMin) * Math.pow(rng(), 1.4) * (0.65 + u * 0.85)
    const sign = rng() < 0.72 ? 1 : -0.85
    const idx0 = Math.floor(t * sr) - sIdx
    const wSamp = Math.max(4, Math.floor(w * sr * 3.4))
    for (let k = 0; k < wSamp; k++) {
      const dst = idx0 + k
      if (dst < 0) continue
      if (dst >= span) break
      const tau = k / sr / w
      // Sharp asymmetric N-wave micro-shocklet: instant positive rise -> linear fall -> negative rarefaction
      const shape = (k < 2 ? (k + 1) / 2 : 1) * (1 - tau * 1.15) * Math.exp(-tau * 1.95)
      temp[dst] += shape * sign * a
    }
    // Density tapers slightly over time as shock expands downrange
    const localRate = rate * (1.25 - 0.65 * u)
    const dt = -Math.log(Math.max(1e-5, 1 - rng())) / Math.max(15, localRate)
    t += dt
    count++
  }

  const f0 = opts.fHigh ?? 5800
  const f1 = opts.fLow ?? 620
  const safeSr = Number.isFinite(sr) && sr > 0 ? sr : 44100
  const maxFc = Math.max(15, safeSr * 0.43)
  const fRatio = f0 > 0 && f1 > 0 ? f1 / f0 : 1
  const logRatio = Math.log(fRatio)
  const kCoeff = 1 / 0.68
  const invSpan = 1 / span
  const invExp = 1 / 0.75
  let ic1 = 0
  let ic2 = 0
  let lastFc = -1
  let a1 = 0
  let a2 = 0
  let a3 = 0
  let nextUpdateK = 0

  for (let k = 0; k < span; k++) {
    if (k >= nextUpdateK) {
      const rawFc = k === 0 ? f0 : f0 * Math.pow(fRatio, Math.pow(k * invSpan, 0.75))
      const fc = rawFc < 15 ? 15 : rawFc > maxFc ? maxFc : rawFc
      if (lastFc < 0 || Math.abs(fc - lastFc) > fc * 0.004) {
        lastFc = fc
        const g = fastTan((Math.PI * fc) / safeSr)
        a1 = 1 / (1 + g * (g + kCoeff))
        a2 = g * a1
        a3 = g * a2
        nextUpdateK = nextSweepUpdateIndex(k, span, lastFc, f0, logRatio, invExp, maxFc)
      } else {
        nextUpdateK = k + 1
      }
    }
    const x = temp[k]
    if (x === 0 && ic1 === 0 && ic2 === 0) continue
    const v3 = x - ic2
    const v1 = a1 * ic1 + a2 * v3
    const v2 = ic2 + a2 * ic1 + a3 * v3
    ic1 = 2 * v1 - ic1
    ic2 = 2 * v2 - ic2
    if (Math.abs(ic1) < 1e-24) ic1 = 0
    if (Math.abs(ic2) < 1e-24) ic2 = 0
    out[sIdx + k] += softClip(v2, 1.35) * 0.74
  }
}

/**
 * Physically models an outdoor shooter-perspective stereo firearm recording:
 * - Centered rock-solid direct shock & chest punch
 * - Sub-2ms weapon chassis/barrel/shoulder comb reflections (real mic-near-gun realism!)
 * - Concrete pad ground bounce (~7.8ms)
 * - Asymmetric L/R Dustfall Range barrier & corrugated shipping container early slaps (15-52ms)
 * - Right-panned ejection-port / bolt-carrier mechanical layer (`mechMono`, pan +0.18)
 * - Optional wide lateral muzzle-brake blast wave (`lateralBrake`, L/R decorrelated!)
 */
function stereoizeGunshot(
  dryMono: Float32Array,
  sr: number,
  opts: {
    mechMono?: Float32Array
    mechPan?: number
    lateralL?: Float32Array
    lateralR?: Float32Array
    tailL?: Float32Array
    tailR?: Float32Array
    earlyGain?: number
    groundGain?: number
    wallGain?: number
    width?: number
  },
  rng: Rng,
): [Float32Array, Float32Array] {
  const n = dryMono.length
  const mech = opts.mechMono
  const latL = opts.lateralL
  const latR = opts.lateralR
  const tailL = opts.tailL
  const tailR = opts.tailR
  const reuseTail =
    !!tailL &&
    !!tailR &&
    tailL !== tailR &&
    tailL !== dryMono &&
    tailR !== dryMono &&
    tailL !== mech &&
    tailR !== mech &&
    tailL !== latL &&
    tailL !== latR &&
    tailR !== latL &&
    tailR !== latR &&
    tailL.length === n &&
    tailR.length === n
  const L = reuseTail ? tailL : new Float32Array(n)
  const R = reuseTail ? tailR : new Float32Array(n)
  const earlyG = opts.earlyGain ?? 0.24
  const groundG = opts.groundGain ?? 0.2
  const wallG = opts.wallGain ?? 0.22
  const w = opts.width ?? 1.0

  // Direct center shock + subtle chassis micro-comb (0.38ms L / 0.61ms R) + shoulder bounce (1.6ms / 2.0ms)
  const dCombL = Math.max(2, Math.floor((0.00038 + rng() * 0.00018) * sr))
  const dCombR = Math.max(2, Math.floor((0.00062 + rng() * 0.00022) * sr))
  const dShL = Math.floor((0.00155 + rng() * 0.0003) * sr)
  const dShR = Math.floor((0.00205 + rng() * 0.00035) * sr)
  // Concrete shooting deck ground reflection (~7.6ms / ~8.3ms)
  const dGndL = Math.floor((0.0075 + rng() * 0.0008) * sr)
  const dGndR = Math.floor((0.0082 + rng() * 0.0008) * sr)
  // Nearby Dustfall Range concrete barrier & steel shipping container wall reflections
  const dW1L = Math.floor((0.0175 + rng() * 0.0025) * sr)
  const dW1R = Math.floor((0.0235 + rng() * 0.003) * sr)
  const dW2L = Math.floor((0.0385 + rng() * 0.004) * sr)
  const dW2R = Math.floor((0.0495 + rng() * 0.005) * sr)

  const mechPan = opts.mechPan ?? 0.18
  const mechGL = Math.sqrt(0.5 * (1 - mechPan))
  const mechGR = Math.sqrt(0.5 * (1 + mechPan))

  // 1-pole air/surface absorption states for ground & wall reflections (blazingly fast!)
  const aGnd = Math.exp((-2 * Math.PI * 3600) / sr)
  const aW1 = Math.exp((-2 * Math.PI * 2700) / sr)
  const aW2 = Math.exp((-2 * Math.PI * 1750) / sr)
  let gLpL = 0
  let gLpR = 0
  let w1LpL = 0
  let w1LpR = 0
  let w2LpL = 0
  let w2LpR = 0

  for (let i = 0; i < n; i++) {
    const x = dryMono[i]
    const cL = i >= dCombL ? dryMono[i - dCombL] : 0
    const cR = i >= dCombR ? dryMono[i - dCombR] : 0
    const sL = i >= dShL ? dryMono[i - dShL] : 0
    const sR = i >= dShR ? dryMono[i - dShR] : 0

    const rawGL = i >= dGndL ? dryMono[i - dGndL] : 0
    const rawGR = i >= dGndR ? dryMono[i - dGndR] : 0
    gLpL = gLpL * aGnd + rawGL * (1 - aGnd)
    gLpR = gLpR * aGnd + rawGR * (1 - aGnd)

    const rawW1L = i >= dW1L ? dryMono[i - dW1L] : 0
    const rawW1R = i >= dW1R ? dryMono[i - dW1R] : 0
    w1LpL = w1LpL * aW1 + rawW1L * (1 - aW1)
    w1LpR = w1LpR * aW1 + rawW1R * (1 - aW1)

    const rawW2L = i >= dW2L ? dryMono[i - dW2L] : 0
    const rawW2R = i >= dW2R ? dryMono[i - dW2R] : 0
    w2LpL = w2LpL * aW2 + rawW2L * (1 - aW2)
    w2LpR = w2LpR * aW2 + rawW2R * (1 - aW2)

    let l =
      x +
      (cL * 0.16 - cR * 0.06 * w + sL * 0.12) * earlyG +
      gLpL * groundG +
      (w1LpL * 0.72 + w1LpR * 0.22 * (1 - 0.5 * w)) * wallG +
      (w2LpL * 0.48 + w2LpR * 0.16) * wallG
    let r =
      x +
      (cR * 0.16 - cL * 0.06 * w + sR * 0.12) * earlyG +
      gLpR * groundG +
      (w1LpR * 0.72 + w1LpL * 0.22 * (1 - 0.5 * w)) * wallG +
      (w2LpR * 0.48 + w2LpL * 0.16) * wallG

    if (mech) {
      const m = mech[i]
      l += m * mechGL
      r += m * mechGR
    }
    if (latL && latR) {
      l += latL[i]
      r += latR[i]
    }
    if (tailL && tailR) {
      l += tailL[i]
      r += tailR[i]
    }
    L[i] = l
    R[i] = r
  }
  return [L, R]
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
  const attackSamples = Math.max(2, Math.floor(0.0003 * sr))
  const invAttack = 1 / attackSamples
  const invSr = 1 / sr
  const twoPiInvSr = 2 * Math.PI * invSr
  for (const [baseFreq, decaySec, amp] of modes) {
    const freq = baseFreq * (1 + (rng() - 0.5) * 2 * pitchJitter)
    const phase0 = rng() * Math.PI * 2
    if (!(freq > 0 && freq < sr * 0.46)) continue
    const endIdx = Math.min(n, startIdx + Math.ceil(decaySec * 5.8 * sr))
    if (startIdx >= endIdx || amp === 0) continue
    const invDecay = 1 / Math.max(0.0008, decaySec)
    if (pitchDropRatio === 0) {
      const w = twoPiInvSr * freq
      const cosW = Math.cos(w)
      const sinW = Math.sin(w)
      const decayStep = Math.exp(-invDecay * invSr)
      let env = 1
      let s = 0
      let c = 1
      for (let i = startIdx; i < endIdx; i++) {
        const k = i - startIdx
        if ((k & 2047) === 0) {
          const p = phase0 + (k + 1) * w
          s = Math.sin(p)
          c = Math.cos(p)
          env = Math.exp(-(k * invSr) * invDecay)
        } else {
          const ns = s * cosW + c * sinW
          c = c * cosW - s * sinW
          s = ns
          env *= decayStep
        }
        const atk = k < attackSamples ? k * invAttack : 1
        out[i] += s * atk * env * amp
      }
    } else {
      let phase = phase0
      for (let i = startIdx; i < endIdx; i++) {
        const k = i - startIdx
        const t = k * invSr
        const atk = k < attackSamples ? k * invAttack : 1
        const env = atk * Math.exp(-t * invDecay)
        const instFreq = freq * (1 - pitchDropRatio * (1 - Math.exp(-t * 32)))
        phase += twoPiInvSr * instFreq
        out[i] += Math.sin(phase) * env * amp
      }
    }
  }
}

/**
 * Realistic Hertzian rigid-body gunmetal / polymer / ceramic mechanical impact primitive:
 * Models real steel-on-steel latches, bolts, slides, pump action locks, triggers & mag catches
 * using a sub-millisecond Hertzian contact pulse + broadband friction burst + tightly damped
 * inharmonic rigid-body eigenmodes + optional micro-rebound chatter!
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
    reboundMs?: number
  },
  rng: Rng,
) {
  const strike = (startSec: number, ampScale: number, durScale: number) => {
    const startIdx = Math.max(0, Math.floor(startSec * sr))
    const dur = (opts.durSec ?? 0.018) * durScale
    const len = Math.max(8, Math.floor(dur * sr))
    const endIdx = Math.min(out.length, startIdx + len)
    const svfMid = new SVF()
    const svfHi = new SVF()
    const svfBody = new SVF()
    const bodyHz = opts.bodyHz ?? opts.midHz * 0.36
    const thud = opts.thud ?? 0.35
    const metalness = opts.metalness ?? 0.35
    const contactSec = Math.max(0.00008, Math.min(0.00038, dur * 0.018))
    const amp = opts.amp * ampScale

    for (let i = startIdx; i < endIdx; i++) {
      const k = i - startIdx
      const t = k / sr
      // Sub-millisecond Hertzian contact pulse (sharp physical collision impulse!)
      const hertz = t < contactSec ? Math.pow(Math.sin((Math.PI * t) / contactSec), 1.45) * 1.15 : 0
      const imp = (k < 3 ? (k + 1) / 3 : 1) * Math.exp(-t * (1 / Math.max(0.0014, dur * 0.2)))
      const exc = (white(rng) * 0.5 + crackle(rng, 2.15) * 1.55) * imp + hertz * 0.72
      const mid = svfMid.process(exc, opts.midHz, 1.9 + metalness * 1.8, sr, 'bp')
      const hi = svfHi.process(exc, opts.hiHz, 1.6 + metalness * 1.6, sr, 'bp')
      const body = svfBody.process(exc, bodyHz, 0.95, sr, 'lp')
      const hit = friedlander(t, dur * 0.15, 2.75, 0.00008) * thud
      out[i] += softClip((mid * 0.9 + hi * 0.78 + body * thud * 0.75 + hit + hertz * 0.24) * amp, 1.45, 0.05)
    }

    // Tightly damped inharmonic steel/alloy rigid-body modes (frequency-dependent internal damping -> ZERO bell!)
    if (metalness > 0.18) {
      const mScale = amp * (0.1 + metalness * 0.16)
      addModes(
        out,
        sr,
        startSec,
        [
          [opts.midHz * 0.89, 0.0085 + metalness * 0.008, mScale * 0.82],
          [opts.midHz * 1.41, 0.0062 + metalness * 0.006, mScale * 0.9],
          [opts.hiHz * 0.93, 0.0045 + metalness * 0.0045, mScale * 0.76],
          [opts.hiHz * 1.37, 0.003 + metalness * 0.0028, mScale * 0.52],
        ],
        rng,
        0.035,
      )
    }
  }

  strike(opts.startSec, 1, 1)
  // Authentic steel-on-steel micro-rebound chatter when heavy latches/bolts slam shut!
  if (opts.reboundMs && opts.reboundMs > 0) {
    strike(opts.startSec + opts.reboundMs / 1000, 0.36, 0.72)
  }
}

/** Realistic tumbling deformed-lead bullet ricochet (aero tumble flutter + jagged Doppler, ZERO cartoon sine pew!) */
function addRealRicochet(
  out: Float32Array,
  sr: number,
  startSec: number,
  durSec: number,
  fStart: number,
  fEnd: number,
  amp: number,
  rng: Rng,
) {
  const sIdx = Math.max(0, Math.floor(startSec * sr))
  const len = Math.max(1, Math.floor(durSec * sr))
  const eIdx = Math.min(out.length, sIdx + len)
  const svf1 = new SVF()
  const svf2 = new SVF()
  let ph = rng() * Math.PI * 2
  let ph2 = rng() * Math.PI * 2
  let tumblePh = rng() * Math.PI * 2
  const tumbleBase = 62 + rng() * 58
  for (let i = sIdx; i < eIdx; i++) {
    const u = (i - sIdx) / len
    const f = fStart * Math.pow(fEnd / fStart, Math.pow(u, 0.62))
    const jitter = 1 + (rng() - 0.5) * 0.075
    ph += (2 * Math.PI * f * jitter) / sr
    ph2 += (2 * Math.PI * f * 1.47 * jitter) / sr
    tumblePh += (2 * Math.PI * tumbleBase * (1 - 0.35 * u)) / sr
    // Deformed bullet tumbling end-over-end creates rapid choppy flutter AM!
    const flutter = 0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(tumblePh), 2.1)
    const env = Math.sin(Math.min(1, u * 9) * (Math.PI / 2)) * Math.pow(1 - u, 1.85)
    // Rich asymmetric harmonic core + turbulent wake noise (never a clean sci-fi/western sine!)
    const raw =
      Math.tanh(Math.sin(ph) * 2.4 + Math.sin(ph2) * 0.9) * 0.52 +
      white(rng) * 0.38 +
      crackle(rng, 2.5) * 0.35
    const y = svf1.process(raw, f, 2.2, sr, 'bp') * 0.72 + svf2.process(raw, f * 1.9, 2.6, sr, 'bp') * 0.35
    out[i] += y * env * flutter * amp
  }
}

/** Realistic brittle cortical bone / cranium fracture cracks (clustered ultra-short dry snaps) */
function addBoneFracture(
  out: Float32Array,
  sr: number,
  startSec: number,
  count: number,
  spreadSec: number,
  amp: number,
  rng: Rng,
) {
  for (let k = 0; k < count; k++) {
    const tc = startSec + Math.pow(rng(), 1.35) * spreadSec
    const sIdx = Math.max(0, Math.floor(tc * sr))
    const dur = 0.005 + rng() * 0.0085
    const len = Math.max(8, Math.floor(dur * sr))
    const eIdx = Math.min(out.length, sIdx + len)
    const f1 = 1150 + rng() * 1450
    const f2 = 2650 + rng() * 2400
    const svf1 = new SVF()
    const svf2 = new SVF()
    const a = amp * (0.55 + rng() * 0.65) * (1 - (k / Math.max(1, count)) * 0.35)
    for (let i = sIdx; i < eIdx; i++) {
      const t = (i - sIdx) / sr
      const imp = (i === sIdx ? 1.4 : Math.exp(-t * 520)) * (white(rng) * 0.35 + crackle(rng, 1.95) * 1.8)
      const y = svf1.process(imp, f1, 2.1, sr, 'bp') * 0.78 + svf2.process(imp, f2, 1.8, sr, 'bp') * 0.62
      out[i] += softClip(y * a, 1.6, 0.08)
    }
  }
}

/** Realistic organic liquid / arterial splatter via damped micro-cavitation chirps + wet fluid tear */
function addWetSplatter(
  out: Float32Array,
  sr: number,
  startSec: number,
  durSec: number,
  droplets: number,
  amp: number,
  rng: Rng,
) {
  const n = out.length
  const svf = new SVF()
  for (let d = 0; d < droplets; d++) {
    const td = startSec + Math.pow(rng(), 1.3) * durSec
    const sIdx = Math.max(0, Math.floor(td * sr))
    const dropDur = 0.0022 + rng() * 0.0052
    const len = Math.max(8, Math.floor(dropDur * sr))
    const eIdx = Math.min(n, sIdx + len)
    const f0 = 520 + rng() * 2100
    const sweep = 1.28 + rng() * 0.35
    const a = amp * (0.1 + rng() * 0.2) * Math.max(0.25, 1 - (td - startSec) / Math.max(0.01, durSec))
    let ph = rng() * Math.PI * 2
    for (let i = sIdx; i < eIdx; i++) {
      const u = (i - sIdx) / len
      const f = f0 * (1 + (sweep - 1) * u * u)
      ph += (2 * Math.PI * f) / sr
      const env = Math.sin(u * Math.PI) * Math.exp(-u * 2.8)
      const wet = Math.sin(ph) * 0.55 + svf.process(crackle(rng, 2.2) * 1.4, f * 1.15, 2.2, sr, 'bp') * 0.65
      out[i] += wet * env * a
    }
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
  if (startIdx >= endIdx) return
  const atkIdx = Math.max(1, Math.floor((opts.attackSec ?? 0.0008) * sr))
  const invAtk = 1 / atkIdx
  const invLen = 1 / len
  const q = opts.q ?? 0.8
  const qClamped = Number.isFinite(q) && q >= 0.25 ? q : 0.25
  const kCoeff = 1 / qClamped
  const mode = opts.mode ?? 'bp'
  const modeCode = mode === 'lp' ? 0 : mode === 'bp' ? 1 : 2
  const decayPow = opts.decayPow ?? 1.8
  const crackleMix = opts.crackleMix ?? 0
  const hasCrackle = crackleMix > 0
  const dryMix = 1 - crackleMix
  const crackleGain = crackleMix * 2.8
  const cracklePow = opts.cracklePow ?? 3.0
  const fastCrackle = cracklePow === 2 || cracklePow === 2.5 || cracklePow === 3 || cracklePow === 4
  const crackleLut = hasCrackle && !fastCrackle ? getCrackleLut(cracklePow) : null
  const drive = opts.drive ?? 0
  const hasDrive = drive > 0
  const bias = opts.bias ?? 0
  const amp = opts.amp
  const safeSr = Number.isFinite(sr) && sr > 0 ? sr : 44100
  const maxFc = Math.max(15, safeSr * 0.43)
  const f0 = opts.f0
  const fRatio = Math.max(20, opts.f1) / Math.max(20, f0)
  const logRatio = Math.log(fRatio)
  const invExp = 1 / 0.72
  const decayMode =
    decayPow === 1 ? 1 : decayPow === 1.5 ? 2 : decayPow === 2 ? 3 : decayPow >= 1 && len >= 256 ? 4 : 0
  let decayVal = 1
  let decayNext = 1
  let decayStep = 0
  let ic1 = 0
  let ic2 = 0
  let lastFc = -1
  let a1 = 0
  let a2 = 0
  let a3 = 0
  let nextUpdateK = 0

  for (let i = startIdx; i < endIdx; i++) {
    const k = i - startIdx
    const u = k * invLen
    const atk = k < atkIdx ? k * invAtk : 1
    let dec: number
    if (decayMode === 1) {
      dec = 1 - u
    } else if (decayMode === 2) {
      const r = 1 - u
      dec = r * Math.sqrt(r)
    } else if (decayMode === 3) {
      const r = 1 - u
      dec = r * r
    } else if (decayMode === 4) {
      if ((k & 15) === 0) {
        if (k >= len - 1) {
          decayVal = 0
          decayNext = 0
          decayStep = 0
        } else {
          const kEnd = k + 16 < len - 1 ? k + 16 : len - 1
          decayVal = decayNext
          decayNext = kEnd >= len - 1 ? 0 : Math.pow(1 - kEnd * invLen, decayPow)
          decayStep = (decayNext - decayVal) / (kEnd - k)
        }
      } else {
        decayVal += decayStep
      }
      dec = k === len - 1 ? 0 : decayVal > 0 ? decayVal : 0
    } else {
      dec = Math.pow(1 - u, decayPow)
    }
    const env = atk * dec
    if (k >= nextUpdateK) {
      const rawFc =
        k === 0
          ? f0
          : fRatio > 0
            ? f0 * Math.exp(logRatio * Math.pow(u, 0.72))
            : f0 * Math.pow(fRatio, Math.pow(u, 0.72))
      const fc = rawFc < 15 ? 15 : rawFc > maxFc ? maxFc : rawFc
      if (lastFc < 0 || Math.abs(fc - lastFc) > fc * 0.004) {
        lastFc = fc
        const g = fastTan((Math.PI * fc) / safeSr)
        a1 = 1 / (1 + g * (g + kCoeff))
        a2 = g * a1
        a3 = g * a2
        nextUpdateK = nextSweepUpdateIndex(k, len, lastFc, f0, logRatio, invExp, maxFc)
      } else {
        nextUpdateK = k + 1
      }
    }
    let s = white(rng)
    if (hasCrackle) {
      s =
        s * dryMix +
        (fastCrackle ? crackle(rng, cracklePow) : crackleFromLut(rng, crackleLut, cracklePow)) * crackleGain
    }
    const v3 = s - ic2
    const v1 = a1 * ic1 + a2 * v3
    const v2 = ic2 + a2 * ic1 + a3 * v3
    ic1 = 2 * v1 - ic1
    ic2 = 2 * v2 - ic2
    if (Math.abs(ic1) < 1e-24) ic1 = 0
    if (Math.abs(ic2) < 1e-24) ic2 = 0
    let y = modeCode === 0 ? v2 : modeCode === 1 ? v1 : s - kCoeff * v1 - v2
    if (hasDrive) y = softClip(y, drive, bias)
    out[i] += y * env * amp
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
  const svfHi = new SVF()
  for (let i = startIdx; i < endIdx; i++) {
    const k = i - startIdx
    const u = k / len
    const t = k / sr
    const env = Math.sin(Math.pow(u, 0.85) * Math.PI)
    const mod = 0.52 + 0.48 * Math.sin(2 * Math.PI * toothRateHz * t + rng() * 0.65)
    const raw = white(rng) * 0.52 + crackle(rng, 2.35) * 1.15
    const y =
      svf1.process(raw, fLow + (fHigh - fLow) * u, 2.2, sr, 'bp') * 0.56 +
      svf2.process(raw, fHigh * 1.42, 2.8, sr, 'bp') * 0.34 +
      svfHi.process(raw, Math.min(sr * 0.38, fHigh * 2.2), 2.0, sr, 'bp') * 0.22
    out[i] += y * env * mod * amp
  }
}

/** Wrap a Float32Array into a mono AudioBuffer */
export function toMonoBuffer(
  ctx: BaseAudioContext,
  data: Float32Array,
  sampleRate = ctx.sampleRate,
): AudioBuffer {
  const buf = ctx.createBuffer(1, data.length, sampleRate)
  buf.getChannelData(0).set(data)
  return buf
}

/** Wrap a stereo pair into a 2-channel AudioBuffer */
export function toStereoBuffer(
  ctx: BaseAudioContext,
  left: Float32Array,
  right: Float32Array,
  sampleRate = ctx.sampleRate,
): AudioBuffer {
  const len = Math.min(left.length, right.length)
  const buf = ctx.createBuffer(2, len, sampleRate)
  buf.getChannelData(0).set(left.subarray(0, len))
  buf.getChannelData(1).set(right.subarray(0, len))
  return buf
}

/** Convert either mono or stereo synthesized data into an AudioBuffer */
export function toAudioBuffer(
  ctx: BaseAudioContext,
  data: AudioSampleData,
  sampleRate = ctx.sampleRate,
): AudioBuffer {
  return data instanceof Float32Array
    ? toMonoBuffer(ctx, data, sampleRate)
    : toStereoBuffer(ctx, data[0], data[1], sampleRate)
}

// ============================================================================
// 1. TRUE STEREO OUTDOOR DESERT RANGE & CANYON IMPULSE RESPONSE
// ============================================================================

const CANYON_SLAP_LUT_SIZE = 256
const CANYON_SLAP_ENV_LUT = (() => {
  const lut = new Float32Array(CANYON_SLAP_LUT_SIZE + 1)
  const inv = 1 / CANYON_SLAP_LUT_SIZE
  for (let i = 0; i <= CANYON_SLAP_LUT_SIZE; i++) {
    const u = i * inv
    lut[i] = Math.pow(Math.max(0, Math.sin(Math.pow(u, 0.65) * Math.PI)), 0.9)
  }
  lut[0] = 0
  lut[CANYON_SLAP_LUT_SIZE] = 0
  return lut
})()

export function buildDesertRangeIR(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate
  const dur = 1.85
  const len = Math.floor(sr * dur)
  const buf = ctx.createBuffer(2, len, sr)
  const rng = makeRng(0x51a9c0de)

  // Specular early taps off concrete deck, Jersey barriers, corrugated steel containers & range tower
  const earlyTaps: readonly [number, number, number, number, number][] = [
    [0.0042, 0.36, 0.34, 9800, 1.1],
    [0.0155, 0.44, 0.16, 7200, 2.0],
    [0.0258, 0.15, 0.42, 6500, 2.4],
    [0.039, 0.32, 0.21, 5600, 3.2],
    [0.058, 0.19, 0.31, 4700, 4.4],
    [0.084, 0.28, 0.18, 4000, 5.8],
    [0.116, 0.17, 0.27, 3400, 7.2],
  ]

  // Sparse, authentic arid desert mesa & rocky canyon slapbacks (alternating L/R across valley!)
  const canyonSlaps: readonly [number, number, number, number, number][] = [
    [0.162, 0.36, 0.12, 2650, 22],
    [0.224, 0.11, 0.34, 2250, 30],
    [0.318, 0.28, 0.13, 1750, 44],
    [0.438, 0.12, 0.26, 1320, 58],
    [0.585, 0.21, 0.11, 980, 76],
    [0.765, 0.1, 0.18, 720, 96],
    [0.985, 0.13, 0.09, 520, 124],
    [1.26, 0.07, 0.1, 380, 155],
  ]

  const invSr = 1 / sr
  const atkSamples = 0.012 * sr
  const invAtkSamples = 1 / atkSamples
  const decayStep1 = Math.exp(-3.8 * invSr)
  const decayStep2 = Math.exp(-1.65 * invSr)
  const fcStep = Math.exp(-1.95 * invSr)
  const hpC = computeSvfCoeffs(145, 0.72, sr)
  const hpK = hpC.k,
    hpA1 = hpC.a1,
    hpA2 = hpC.a2,
    hpA3 = hpC.a3
  const slapHpC = computeSvfCoeffs(140, 0.7, sr)
  const slapHpK = slapHpC.k,
    slapHpA1 = slapHpC.a1,
    slapHpA2 = slapHpC.a2,
    slapHpA3 = slapHpC.a3
  const diffuseCrackleLut = getCrackleLut(2.65)
  const tapCrackleLut = getCrackleLut(2.3)
  const slapCrackleLut = getCrackleLut(2.55)

  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let lp1 = 0
    let lp2 = 0
    let hp1 = 0
    let hp2 = 0
    let lastLpFc = -1
    let lpA1 = 0
    let lpA2 = 0
    let lpA3 = 0
    let e1 = 1
    let e2 = 1
    let eFc = 1
    // Sparse rocky-terrain diffuse scatter (lighter than an indoor hall so desert air stays dry & crisp!)
    for (let i = 0; i < len; i++) {
      if ((i & 4095) === 0) {
        const t = i * invSr
        e1 = Math.exp(-t * 3.8)
        e2 = Math.exp(-t * 1.65)
        eFc = Math.exp(-t * 1.95)
      } else {
        e1 *= decayStep1
        e2 *= decayStep2
        eFc *= fcStep
      }
      const attack = i < atkSamples ? i * invAtkSamples : 1
      const env = attack * (0.58 * e1 + 0.42 * e2)
      const rawFc = 5400 * eFc
      const fc = rawFc > 290 ? rawFc : 290
      if (lastLpFc < 0 || Math.abs(fc - lastLpFc) > fc * 0.005) {
        const lpC = computeSvfCoeffs(fc, 0.68, sr)
        lastLpFc = fc
        lpA1 = lpC.a1
        lpA2 = lpC.a2
        lpA3 = lpC.a3
      }
      const raw = white(rng) * 0.62 + crackleFromLut(rng, diffuseCrackleLut, 2.65) * 0.62
      const lv3 = raw - lp2
      const lv1 = lpA1 * lp1 + lpA2 * lv3
      const lv2 = lp2 + lpA2 * lp1 + lpA3 * lv3
      lp1 = 2 * lv1 - lp1
      lp2 = 2 * lv2 - lp2
      if (Math.abs(lp1) < 1e-24) lp1 = 0
      if (Math.abs(lp2) < 1e-24) lp2 = 0

      const hv3 = lv2 - hp2
      const hv1 = hpA1 * hp1 + hpA2 * hv3
      const hv2 = hp2 + hpA2 * hp1 + hpA3 * hv3
      hp1 = 2 * hv1 - hp1
      hp2 = 2 * hv2 - hp2
      if (Math.abs(hp1) < 1e-24) hp1 = 0
      if (Math.abs(hp2) < 1e-24) hp2 = 0
      const hpOut = lv2 - hpK * hv1 - hv2
      d[i] = hpOut * env * 0.14
    }

    for (const [delaySec, gL, gR, fc, widthMs] of earlyTaps) {
      const g = ch === 0 ? gL : gR
      const start = Math.floor((delaySec + (ch === 1 ? 0.00055 : 0)) * sr)
      const wLen = Math.max(6, Math.floor((widthMs / 1000) * sr))
      const tapC = computeSvfCoeffs(fc, 0.72, sr)
      const tA1 = tapC.a1,
        tA2 = tapC.a2,
        tA3 = tapC.a3
      const tapStep = Math.exp(-4.8 / wLen)
      const scale = g * 0.85
      let t1 = 0
      let t2 = 0
      let eDecay = 1
      const maxK = Math.min(wLen, len - start)
      for (let k = 0; k < maxK; k++) {
        if (k > 0) eDecay *= tapStep
        // Specular hard-surface leading impulse + short textured scatter
        const spec = k === 0 ? 1.8 : k === 1 ? -0.9 : 0
        const e = (k < 3 ? (k + 1) / 3 : 1) * eDecay
        const raw = spec + (white(rng) * 0.65 + crackleFromLut(rng, tapCrackleLut, 2.3) * 0.7) * e
        const v3 = raw - t2
        const v1 = tA1 * t1 + tA2 * v3
        const v2 = t2 + tA2 * t1 + tA3 * v3
        t1 = 2 * v1 - t1
        t2 = 2 * v2 - t2
        if (Math.abs(t1) < 1e-24) t1 = 0
        if (Math.abs(t2) < 1e-24) t2 = 0
        d[start + k] += v2 * scale
      }
    }

    for (const [delaySec, gL, gR, fc, widthMs] of canyonSlaps) {
      const g = ch === 0 ? gL : gR
      const start = Math.floor((delaySec + (ch === 1 ? 0.006 : 0)) * sr)
      const wLen = Math.max(24, Math.floor((widthMs / 1000) * sr))
      const slapLpC = computeSvfCoeffs(fc, 0.7, sr)
      const lA1 = slapLpC.a1,
        lA2 = slapLpC.a2,
        lA3 = slapLpC.a3
      const invWLen = 1 / wLen
      const slapStep = Math.exp(-1.15 * invWLen)
      const scale = g * 0.56
      let l1 = 0
      let l2 = 0
      let h1 = 0
      let h2 = 0
      let eDecay = 1
      const maxK = Math.min(wLen, len - start)
      for (let k = 0; k < maxK; k++) {
        const u = k * invWLen
        if ((k & 4095) === 0) eDecay = Math.exp(-u * 1.15)
        else eDecay *= slapStep
        // Steep cliff-face onset + rocky scatter decay
        const pos = u * CANYON_SLAP_LUT_SIZE
        const idx = pos | 0
        const envShape =
          idx >= CANYON_SLAP_LUT_SIZE
            ? 0
            : CANYON_SLAP_ENV_LUT[idx] +
              (CANYON_SLAP_ENV_LUT[idx + 1] - CANYON_SLAP_ENV_LUT[idx]) * (pos - idx)
        const e = envShape * eDecay
        const raw = white(rng) * 0.5 + crackleFromLut(rng, slapCrackleLut, 2.55) * 0.95
        const lv3 = raw - l2
        const lv1 = lA1 * l1 + lA2 * lv3
        const lv2 = l2 + lA2 * l1 + lA3 * lv3
        l1 = 2 * lv1 - l1
        l2 = 2 * lv2 - l2
        if (Math.abs(l1) < 1e-24) l1 = 0
        if (Math.abs(l2) < 1e-24) l2 = 0

        const hv3 = lv2 - h2
        const hv1 = slapHpA1 * h1 + slapHpA2 * hv3
        const hv2 = h2 + slapHpA2 * h1 + slapHpA3 * hv3
        h1 = 2 * hv1 - h1
        h2 = 2 * hv2 - h2
        if (Math.abs(h1) < 1e-24) h1 = 0
        if (Math.abs(h2) < 1e-24) h2 = 0
        const hpOut = lv2 - slapHpK * hv1 - hv2
        d[start + k] += hpOut * e * scale
      }
    }

    let rms = 0
    for (let i = 0; i < len; i++) rms += d[i] * d[i]
    rms = Math.sqrt(rms / len)
    const norm = rms > 1e-6 ? 0.072 / rms : 1
    for (let i = 0; i < len; i++) d[i] *= norm
  }
  return buf
}

// ============================================================================
// 2. REALISTIC FIREARM SYNTHESIS (MULTI-LAYER TRUE-STEREO PHYSICAL MODELING)
// ============================================================================

/** VX-07 — 5.56x45mm NATO Carbine (M4A1 / MK18): fierce supersonic crack + woody chest bark + dry AR bolt cycle + stereo desert rip */
export function synthVX07(sr: number, variant: number): StereoData {
  const rng = makeRng(0x1055600 + variant * 7919)
  const len = Math.floor(sr * 0.56)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.965 + rng() * 0.07

  const svfCrack = new SVF()
  const svfAirSnap = new SVF()
  const svfBark = new SVF()
  const svfBody = new SVF()
  const svfChest = new SVF()
  const dryLen = Math.floor(sr * 0.16)
  for (let i = 0; i < dryLen; i++) {
    const t = i / sr
    // 1. Sub-millisecond supersonic muzzle shock front (Friedlander N-wave) — ZERO drum sine!
    const shock = friedlander(t, 0.0024 * jit, 2.0, 0.00005)
    const punch = friedlander(t - 0.0005, 0.011 * jit, 2.45, 0.00022)
    // 2. Broadband turbulent sternum punch (85-230 Hz air overpressure)
    const subNoise =
      svfChest.process(white(rng) * 0.78 + crackle(rng, 2.3) * 0.65, 205 * jit, 0.75, sr, 'lp') *
      (t < 0.0008 ? t / 0.0008 : 1) *
      Math.exp(-t * 28)

    // 3. Blinding supersonic air-splitting crack (2.0 - 12 kHz — fierce outdoor 5.56mm snap!)
    const snapEnv = (t < 0.00014 ? t / 0.00014 : 1) * Math.exp(-t * 105)
    const snap = svfCrack.process(
      white(rng) * 0.34 + crackle(rng, 2.1) * 1.75,
      (5400 - 2900 * Math.min(1, t * 42)) * jit,
      0.68,
      sr,
      'bp',
    )
    const airWhip =
      svfAirSnap.process(crackle(rng, 2.0) * 1.9 + white(rng) * 0.28, 7200 * jit, 0.8, sr, 'hp') *
      Math.exp(-t * 145)

    // 4. Ferocious 5.56mm short-barrel chamber bark (580 - 1950 Hz woody-sharp roar)
    const barkEnv = (t < 0.0007 ? t / 0.0007 : 1) * Math.exp(-t * 34)
    const bark = svfBark.process(
      white(rng) * 0.48 + crackle(rng, 2.45) * 1.48,
      (1680 * Math.exp(-t * 14) + 580) * jit,
      0.82,
      sr,
      'bp',
    )

    // 5. Dense turbulent supersonic propellant gas jet
    const bodyEnv = (t < 0.001 ? t / 0.001 : 1) * Math.exp(-t * 21)
    const body = svfBody.process(
      white(rng) * 0.52 + crackle(rng, 2.75) * 1.3,
      (3100 * Math.exp(-t * 13.5) + 280) * jit,
      0.65,
      sr,
      'lp',
    )

    const mix =
      shock * 1.32 +
      punch * 1.05 +
      subNoise * 0.88 +
      snap * snapEnv * 2.4 +
      airWhip * 1.28 +
      bark * barkEnv * 1.55 +
      body * bodyEnv * 1.12
    dry[i] += softClip(mix, 1.9, 0.14)
  }

  // Authentic Poisson supersonic micro-N-wave propellant crackle on the muzzle blast itself
  addSupersonicCrackle(
    dry,
    sr,
    {
      startSec: 0.0018,
      durSec: 0.09,
      rateHz: 780,
      amp: 0.55,
      widthMsMin: 0.07,
      widthMsMax: 0.3,
      decayPow: 2.1,
      fHigh: 7800,
      fLow: 1050,
    },
    rng,
  )

  // True stereo downrange supersonic flight crackle & arid desert range reflections
  addSupersonicCrackle(
    tailL,
    sr,
    {
      startSec: 0.016,
      durSec: 0.38,
      rateHz: 420,
      amp: 0.36,
      widthMsMin: 0.12,
      widthMsMax: 0.52,
      decayPow: 2.0,
      fHigh: 5200,
      fLow: 520,
    },
    rng,
  )
  addSupersonicCrackle(
    tailR,
    sr,
    {
      startSec: 0.019,
      durSec: 0.4,
      rateHz: 400,
      amp: 0.36,
      widthMsMin: 0.12,
      widthMsMax: 0.54,
      decayPow: 2.0,
      fHigh: 5000,
      fLow: 500,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.02,
      durSec: 0.36,
      f0: 3100 * jit,
      f1: 310,
      q: 0.62,
      mode: 'lp',
      amp: 0.28,
      attackSec: 0.005,
      decayPow: 2.2,
      crackleMix: 0.54,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.024,
      durSec: 0.38,
      f0: 2950 * jit,
      f1: 295,
      q: 0.62,
      mode: 'lp',
      amp: 0.28,
      attackSec: 0.006,
      decayPow: 2.2,
      crackleMix: 0.54,
    },
    rng,
  )

  // Crisp steel AR-15 bolt carrier cycle (panned right +0.18 at ejection port!) + subtle buffer spring
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.01,
      bodyHz: 460,
      midHz: 2350,
      hiHz: 5600,
      durSec: 0.015,
      amp: 0.36,
      thud: 0.26,
      metalness: 0.54,
      reboundMs: 2.8,
    },
    rng,
  )
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.044,
      bodyHz: 520,
      midHz: 2680,
      hiHz: 6200,
      durSec: 0.016,
      amp: 0.34,
      thud: 0.28,
      metalness: 0.56,
      reboundMs: 3.4,
    },
    rng,
  )
  addModes(
    mech,
    sr,
    0.014,
    [
      [418 * jit, 0.036, 0.034],
      [856 * jit, 0.026, 0.024],
    ],
    rng,
    0.025,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.18,
      tailL,
      tailR,
      earlyGain: 0.28,
      groundGain: 0.22,
      wallGain: 0.24,
      width: 1.0,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.52)
    R[i] = softClip(R[i], 1.52)
  }
  return finalizeStereo(L, R, sr, 0.97, 22)
}

/** K-50 Kodiak — .50 BMG Anti-Materiel Rifle (Barrett M82/M107): ear-splitting brake crack + seismic broadband shock + canyon thunder */
export function synthK50(sr: number, variant: number): StereoData {
  const rng = makeRng(0x50b0000 + variant * 6133)
  const len = Math.floor(sr * 1.42)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.965 + rng() * 0.07

  const svfCrack = new SVF()
  const svfAirWhip = new SVF()
  const svfBark = new SVF()
  const svfBrake = new SVF()
  const svfSub = new SVF()
  const dryLen = Math.floor(sr * 0.42)
  for (let i = 0; i < dryLen; i++) {
    const t = i / sr
    // 1. Blistering high-pressure Friedlander shock front + massive broadband low-end overpressure (ZERO 808 sine!)
    const shockHi = friedlander(t, 0.0036 * jit, 1.85, 0.00005)
    const shockSub = friedlander(t - 0.0008, 0.027 * jit, 1.95, 0.00045)
    const subNoise =
      svfSub.process(white(rng) * 0.8 + crackle(rng, 2.25) * 0.72, 125 * jit, 0.8, sr, 'lp') *
      (t < 0.0018 ? t / 0.0018 : 1) *
      Math.exp(-t * 8.6)

    // 2. EAR-SPLITTING supersonic muzzle-brake CRACK (2.0 - 12 kHz — tears the desert air open!)
    const snapEnv = (t < 0.00016 ? t / 0.00016 : 1) * Math.exp(-t * 42)
    const snap = svfCrack.process(
      white(rng) * 0.3 + crackle(rng, 2.05) * 1.85,
      (5600 * Math.exp(-t * 14) + 1050) * jit,
      0.66,
      sr,
      'bp',
    )
    const airWhip =
      svfAirWhip.process(crackle(rng, 1.95) * 1.95 + white(rng) * 0.25, 6800 * jit, 0.8, sr, 'hp') *
      Math.exp(-t * 72)

    // 3. Violent high-pressure .50 cannon bark (420 - 2100 Hz)
    const barkEnv = (t < 0.0009 ? t / 0.0009 : 1) * Math.exp(-t * 16.5)
    const bark = svfBark.process(
      white(rng) * 0.46 + crackle(rng, 2.45) * 1.5,
      (1850 * Math.exp(-t * 9.5) + 460) * jit,
      0.76,
      sr,
      'bp',
    )

    // 4. Thunderous propellant exhaust roar
    const brakeEnv = (t < 0.0016 ? t / 0.0016 : 1) * Math.exp(-t * 9.0)
    const brake = svfBrake.process(
      white(rng) * 0.48 + crackle(rng, 2.7) * 1.4,
      (3400 * Math.exp(-t * 7.2) + 160) * jit,
      0.62,
      sr,
      'lp',
    )

    const mix =
      shockHi * 1.35 +
      shockSub * 1.15 +
      subNoise * 1.05 +
      snap * snapEnv * 2.55 +
      airWhip * 1.45 +
      bark * barkEnv * 1.55 +
      brake * brakeEnv * 1.15
    dry[i] += softClip(mix, 1.95, 0.16)
  }

  // Wide stereo dual-baffle lateral muzzle brake blast wave (slams left & right ears simultaneously!)
  addSupersonicCrackle(
    latL,
    sr,
    {
      startSec: 0.001,
      durSec: 0.16,
      rateHz: 700,
      amp: 0.65,
      widthMsMin: 0.08,
      widthMsMax: 0.4,
      decayPow: 1.85,
      fHigh: 8800,
      fLow: 920,
    },
    rng,
  )
  addSupersonicCrackle(
    latR,
    sr,
    {
      startSec: 0.0014,
      durSec: 0.16,
      rateHz: 700,
      amp: 0.65,
      widthMsMin: 0.08,
      widthMsMax: 0.4,
      decayPow: 1.85,
      fHigh: 8600,
      fLow: 900,
    },
    rng,
  )

  // Colossal stereo rolling supersonic .50 slug desert canyon crackle & thunder (25ms - 1.35s)
  addSupersonicCrackle(
    tailL,
    sr,
    {
      startSec: 0.025,
      durSec: 0.96,
      rateHz: 440,
      amp: 0.54,
      widthMsMin: 0.14,
      widthMsMax: 0.72,
      decayPow: 1.8,
      fHigh: 5400,
      fLow: 240,
    },
    rng,
  )
  addSupersonicCrackle(
    tailR,
    sr,
    {
      startSec: 0.03,
      durSec: 0.98,
      rateHz: 430,
      amp: 0.54,
      widthMsMin: 0.14,
      widthMsMax: 0.74,
      decayPow: 1.8,
      fHigh: 5200,
      fLow: 230,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.038,
      durSec: 1.18,
      f0: 2550 * jit,
      f1: 92,
      q: 0.6,
      mode: 'lp',
      amp: 0.46,
      attackSec: 0.01,
      decayPow: 1.9,
      crackleMix: 0.6,
      drive: 1.3,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.046,
      durSec: 1.22,
      f0: 2400 * jit,
      f1: 88,
      q: 0.6,
      mode: 'lp',
      amp: 0.46,
      attackSec: 0.012,
      decayPow: 1.9,
      crackleMix: 0.6,
      drive: 1.3,
    },
    rng,
  )

  // Heavy Barrett M82 recoiling barrel & steel bolt mass (right-of-center)
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.056,
      bodyHz: 290,
      midHz: 1180,
      hiHz: 3200,
      durSec: 0.026,
      amp: 0.34,
      thud: 0.52,
      metalness: 0.46,
      reboundMs: 4.2,
    },
    rng,
  )
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.138,
      bodyHz: 340,
      midHz: 1420,
      hiHz: 3650,
      durSec: 0.024,
      amp: 0.3,
      thud: 0.46,
      metalness: 0.46,
      reboundMs: 3.8,
    },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.16,
      lateralL: latL,
      lateralR: latR,
      tailL,
      tailR,
      earlyGain: 0.32,
      groundGain: 0.25,
      wallGain: 0.28,
      width: 1.15,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.25)
    R[i] = softClip(R[i], 1.25)
  }
  return finalizeStereo(L, R, sr, 0.97, 45)
}

/** SG-12 Shredder — 12-Gauge Combat Shotgun: wide 18.5mm bore cannon BOOM + fierce powder crack + stereo range roar */
export function synthSG12Shot(sr: number, variant: number): StereoData {
  const rng = makeRng(0x129a000 + variant * 5381)
  const len = Math.floor(sr * 0.86)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.96 + rng() * 0.08

  const svfLow = new SVF()
  const svfBore = new SVF()
  const svfMid = new SVF()
  const svfCrack = new SVF()
  const svfAir = new SVF()
  const dryLen = Math.floor(sr * 0.32)
  for (let i = 0; i < dryLen; i++) {
    const t = i / sr
    // 1. Wide 18.5mm bore booming low-pressure shockwave + crisp muzzle ignition snap (ZERO 808 sine!)
    const boreWave = friedlander(t, 0.02 * jit, 1.85, 0.00016)
    const snapWave = friedlander(t, 0.0032 * jit, 2.05, 0.00005)
    const lowBoom =
      svfLow.process(white(rng) * 0.8 + crackle(rng, 2.3) * 0.72, 165 * jit, 0.82, sr, 'lp') *
      (t < 0.0014 ? t / 0.0014 : 1) *
      Math.exp(-t * 12.2)
    // 2. Signature cavernous 12-gauge tubular barrel bark (210 - 720 Hz)
    const hollowBore =
      svfBore.process(
        white(rng) * 0.56 + crackle(rng, 2.6) * 1.25,
        (660 * Math.exp(-t * 9.2) + 235) * jit,
        0.9,
        sr,
        'bp',
      ) *
      (t < 0.0011 ? t / 0.0011 : 1) *
      Math.exp(-t * 16)
    // 3. Fierce wide-open smokeless powder CRACK (1.8 - 10 kHz!)
    const hiSnap =
      svfCrack.process(
        white(rng) * 0.32 + crackle(rng, 2.1) * 1.8,
        (4800 * Math.exp(-t * 16) + 960) * jit,
        0.66,
        sr,
        'bp',
      ) * Math.exp(-t * 52)
    const airCrack =
      svfAir.process(crackle(rng, 2.0) * 1.85 + white(rng) * 0.25, 6400 * jit, 0.82, sr, 'hp') *
      Math.exp(-t * 84)
    // 4. Dense roaring buckshot propellant jet
    const midRoar =
      svfMid.process(
        white(rng) * 0.48 + crackle(rng, 2.65) * 1.38,
        (2750 * Math.exp(-t * 9.5) + 195) * jit,
        0.64,
        sr,
        'lp',
      ) *
      (t < 0.0009 ? t / 0.0009 : 1) *
      Math.exp(-t * 13)

    const mix =
      boreWave * 1.48 +
      snapWave * 1.18 +
      lowBoom * 1.52 +
      hollowBore * 1.32 +
      midRoar * 1.16 +
      hiSnap * 2.38 +
      airCrack * 1.25
    dry[i] += softClip(mix, 1.95, 0.16)
  }

  // Coarse gritty buckshot powder blast crackle
  addSupersonicCrackle(
    dry,
    sr,
    {
      startSec: 0.0014,
      durSec: 0.115,
      rateHz: 640,
      amp: 0.52,
      widthMsMin: 0.1,
      widthMsMax: 0.44,
      decayPow: 1.9,
      fHigh: 6800,
      fLow: 560,
    },
    rng,
  )

  // Heavy booming stereo outdoor range echo & buckshot air rip
  addSupersonicCrackle(
    tailL,
    sr,
    {
      startSec: 0.022,
      durSec: 0.56,
      rateHz: 340,
      amp: 0.4,
      widthMsMin: 0.16,
      widthMsMax: 0.68,
      decayPow: 1.95,
      fHigh: 3600,
      fLow: 250,
    },
    rng,
  )
  addSupersonicCrackle(
    tailR,
    sr,
    {
      startSec: 0.027,
      durSec: 0.58,
      rateHz: 330,
      amp: 0.4,
      widthMsMin: 0.16,
      widthMsMax: 0.7,
      decayPow: 1.95,
      fHigh: 3450,
      fLow: 240,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.025,
      durSec: 0.66,
      f0: 2150 * jit,
      f1: 115,
      q: 0.62,
      mode: 'lp',
      amp: 0.44,
      attackSec: 0.007,
      decayPow: 2.0,
      crackleMix: 0.54,
      drive: 1.25,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.031,
      durSec: 0.68,
      f0: 2050 * jit,
      f1: 110,
      q: 0.62,
      mode: 'lp',
      amp: 0.44,
      attackSec: 0.008,
      decayPow: 2.0,
      crackleMix: 0.54,
      drive: 1.25,
    },
    rng,
  )

  // Dry shotgun steel action-bar unlock clack
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.015,
      bodyHz: 400,
      midHz: 1620,
      hiHz: 3950,
      durSec: 0.018,
      amp: 0.3,
      thud: 0.36,
      metalness: 0.45,
      reboundMs: 3.0,
    },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.16,
      tailL,
      tailR,
      earlyGain: 0.3,
      groundGain: 0.24,
      wallGain: 0.26,
      width: 1.05,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.5)
    R[i] = softClip(R[i], 1.5)
  }
  return finalizeStereo(L, R, sr, 0.97, 32)
}

/** SG-12 Iconic Remington 870 / Mossberg 590 Steel Pump-Action Slide Rack (`CHK-CHACK!`) */
export function synthSG12Pump(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x129a999 + variant * 3571)
  const len = Math.floor(sr * 0.34)
  const out = new Float32Array(len)
  const jit = 0.97 + rng() * 0.06

  // BACKSTROKE (0.00 - 0.105s): action-bar unlock -> twin solid steel bars grinding back -> hollow shell pop -> heavy steel rear stop!
  addMechClick(
    out,
    sr,
    {
      startSec: 0.002,
      bodyHz: 460 * jit,
      midHz: 1820 * jit,
      hiHz: 4450 * jit,
      durSec: 0.014,
      amp: 0.52,
      thud: 0.34,
      metalness: 0.48,
    },
    rng,
  )
  addRailScrape(out, sr, 0.008, 0.08, 1080 * jit, 3450 * jit, 0.56, 195, rng)
  // Hollow polymer 12ga hull eject pop (~64ms)
  addMechClick(
    out,
    sr,
    {
      startSec: 0.064,
      bodyHz: 620 * jit,
      midHz: 1850 * jit,
      hiHz: 4100 * jit,
      durSec: 0.014,
      amp: 0.36,
      thud: 0.28,
      metalness: 0.18,
    },
    rng,
  )
  // Heavy steel slide-assembly hitting rear receiver stop (~86ms) — crisp first half of "CHK-"!
  addMechClick(
    out,
    sr,
    {
      startSec: 0.086,
      bodyHz: 380 * jit,
      midHz: 1520 * jit,
      hiHz: 3950 * jit,
      durSec: 0.02,
      amp: 0.72,
      thud: 0.52,
      metalness: 0.55,
      reboundMs: 3.6,
    },
    rng,
  )

  // FORWARD STROKE (0.14 - 0.26s): shell carrier elevator snap -> brisk forward steel rail drive -> MASSIVE authoritative breech lock "CHACK!"
  addMechClick(
    out,
    sr,
    {
      startSec: 0.138,
      bodyHz: 560 * jit,
      midHz: 2350 * jit,
      hiHz: 5400 * jit,
      durSec: 0.012,
      amp: 0.44,
      thud: 0.24,
      metalness: 0.5,
    },
    rng,
  )
  addRailScrape(out, sr, 0.144, 0.072, 1450 * jit, 4200 * jit, 0.62, 225, rng)
  // Authoritative heavy bolt locking block slamming shut into barrel extension (~216ms) + crisp detent snap (~226ms)!
  addMechClick(
    out,
    sr,
    {
      startSec: 0.216,
      bodyHz: 310 * jit,
      midHz: 1680 * jit,
      hiHz: 4650 * jit,
      durSec: 0.026,
      amp: 0.94,
      thud: 0.68,
      metalness: 0.58,
      reboundMs: 4.4,
    },
    rng,
  )
  addMechClick(
    out,
    sr,
    {
      startSec: 0.228,
      bodyHz: 520 * jit,
      midHz: 2620 * jit,
      hiHz: 6100 * jit,
      durSec: 0.015,
      amp: 0.52,
      thud: 0.26,
      metalness: 0.52,
    },
    rng,
  )

  return finalizeMono(out, sr, 0.93, 12)
}

/** M-90 Railgun — 14mm Hypersonic EM Lance: gigawatt arc snap + Mach-7 double sonic boom + tungsten rail Lorentz snap + relay reset */
export function synthM90(sr: number, variant: number): StereoData {
  const rng = makeRng(0x90ea11 + variant * 4219)
  const len = Math.floor(sr * 1.44)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.97 + rng() * 0.06

  const svfArc = new SVF()
  const svfAirWhip = new SVF()
  const svfBoom = new SVF()
  const svfSub = new SVF()
  let railPhase1 = 0
  let railPhase2 = 0

  const mainLen = Math.floor(sr * 0.78)
  for (let i = 0; i < mainLen; i++) {
    const t = i / sr
    // 1. Gigawatt HV plasma-arc ignition shock + apocalyptic Mach-7 DOUBLE N-wave sonic boom (bow + stern!)
    const arcShock = friedlander(t, 0.0015 * jit, 2.05, 0.00004)
    const sonicBoom1 = friedlander(t - 0.0026, 0.017 * jit, 1.95, 0.0001)
    const sonicBoom2 = friedlander(t - 0.014, 0.028 * jit, 2.05, 0.0003)
    // 2. Massive broadband hypersonic shock concussion (ZERO 808 sine!)
    const subBoom =
      svfSub.process(white(rng) * 0.8 + crackle(rng, 2.2) * 0.72, 112 * jit, 0.82, sr, 'lp') *
      (t < 0.0016 ? t / 0.0016 : 1) *
      Math.exp(-t * 6.8)

    // 3. Blinding superheated HV plasma-arc discharge crack (2.5 - 14 kHz)
    const arcEnv = (t < 0.00014 ? t / 0.00014 : 1) * Math.exp(-t * 22)
    const arcNoise = svfArc.process(
      crackle(rng, 1.95) * 1.95 + white(rng) * 0.24,
      (8800 * Math.exp(-t * 10.5) + 1500) * jit,
      0.7,
      sr,
      'bp',
    )
    const airWhip =
      svfAirWhip.process(crackle(rng, 1.95) * 1.95 + white(rng) * 0.22, 8200 * jit, 0.8, sr, 'hp') *
      Math.exp(-t * 48)

    // 4. Hypersonic atmospheric tear thunder
    const boomEnv = (t < 0.0018 ? t / 0.0018 : 1) * Math.exp(-t * 6.4)
    const boom = svfBoom.process(
      white(rng) * 0.5 + crackle(rng, 2.6) * 1.38,
      (2450 * Math.exp(-t * 6.5) + 95) * jit,
      0.64,
      sr,
      'lp',
    )

    // 5. Ultra-brief gritty Lorentz magnetic rail discharge impulse (dies cleanly in ~70ms — ZERO vocal moan!)
    const f1 = (980 * Math.exp(-t * 16) + 95) * jit
    const f2 = (1960 * Math.exp(-t * 20) + 190) * jit
    railPhase1 += (2 * Math.PI * f1) / sr
    railPhase2 += (2 * Math.PI * f2) / sr
    const emEnv = (t < 0.0008 ? t / 0.0008 : 1) * Math.exp(-t * 24)
    const emSing =
      (Math.tanh(Math.sin(railPhase1) * 2.5) * 0.52 + Math.tanh(Math.sin(railPhase2) * 1.8) * 0.32) *
      emEnv *
      0.34

    const mix =
      arcShock * 1.38 +
      sonicBoom1 * 1.25 +
      sonicBoom2 * 0.92 +
      subBoom * 0.96 +
      arcNoise * arcEnv * 2.25 +
      airWhip * 1.35 +
      boom * boomEnv * 1.12 +
      emSing
    dry[i] += softClip(mix, 1.9, 0.12)
  }

  // Tight, high-tension tungsten-copper rail Lorentz recoil snap (crisp industrial steel recoil!)
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.0025,
      bodyHz: 460,
      midHz: 2250,
      hiHz: 5600,
      durSec: 0.024,
      amp: 0.62,
      thud: 0.44,
      metalness: 0.72,
      reboundMs: 3.4,
    },
    rng,
  )
  addModes(
    mech,
    sr,
    0.002,
    [
      [1520 * jit, 0.032, 0.13],
      [2640 * jit, 0.024, 0.12],
      [4240 * jit, 0.016, 0.09],
      [6580 * jit, 0.01, 0.055],
    ],
    rng,
    0.02,
    0.08,
  )
  // Crisp mechanical HV bus-bar relay reset click at 0.42s (replaces old weird vocal hum!)
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.42,
      bodyHz: 520,
      midHz: 2450,
      hiHz: 5800,
      durSec: 0.014,
      amp: 0.26,
      thud: 0.2,
      metalness: 0.54,
    },
    rng,
  )

  // Wide stereo ionized hypersonic plasma crackle & rolling canyon sonic thunder
  addSupersonicCrackle(
    latL,
    sr,
    {
      startSec: 0.0008,
      durSec: 0.24,
      rateHz: 780,
      amp: 0.64,
      widthMsMin: 0.06,
      widthMsMax: 0.32,
      decayPow: 1.75,
      fHigh: 10200,
      fLow: 1200,
    },
    rng,
  )
  addSupersonicCrackle(
    latR,
    sr,
    {
      startSec: 0.0012,
      durSec: 0.24,
      rateHz: 780,
      amp: 0.64,
      widthMsMin: 0.06,
      widthMsMax: 0.32,
      decayPow: 1.75,
      fHigh: 9900,
      fLow: 1150,
    },
    rng,
  )
  addSupersonicCrackle(
    tailL,
    sr,
    {
      startSec: 0.03,
      durSec: 1.08,
      rateHz: 480,
      amp: 0.54,
      widthMsMin: 0.13,
      widthMsMax: 0.66,
      decayPow: 1.8,
      fHigh: 6000,
      fLow: 220,
    },
    rng,
  )
  addSupersonicCrackle(
    tailR,
    sr,
    {
      startSec: 0.036,
      durSec: 1.12,
      rateHz: 470,
      amp: 0.54,
      widthMsMin: 0.13,
      widthMsMax: 0.68,
      decayPow: 1.8,
      fHigh: 5800,
      fLow: 210,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.034,
      durSec: 1.15,
      f0: 3800 * jit,
      f1: 98,
      q: 0.62,
      mode: 'lp',
      amp: 0.44,
      attackSec: 0.008,
      decayPow: 1.85,
      crackleMix: 0.64,
      drive: 1.3,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.042,
      durSec: 1.18,
      f0: 3650 * jit,
      f1: 94,
      q: 0.62,
      mode: 'lp',
      amp: 0.44,
      attackSec: 0.01,
      decayPow: 1.85,
      crackleMix: 0.64,
      drive: 1.3,
    },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.1,
      lateralL: latL,
      lateralR: latR,
      tailL,
      tailR,
      earlyGain: 0.3,
      groundGain: 0.22,
      wallGain: 0.28,
      width: 1.2,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.25)
    R[i] = softClip(R[i], 1.25)
  }
  return finalizeStereo(L, R, sr, 0.97, 45)
}

/** X-4 Phaser — Directed Thermal Plasma Pulse: broadband thermal-blooming THUMP + air-ionization SNAP + focused plasma torch roar */
export function synthX4(sr: number, variant: number): StereoData {
  const rng = makeRng(0x44f000 + variant * 2971)
  const len = Math.floor(sr * 0.28)
  const dry = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const mech = new Float32Array(len)
  const jit = 0.96 + rng() * 0.08

  const svfSnap = new SVF()
  const svfSear = new SVF()
  const svfTorch = new SVF()
  const svfLow = new SVF()
  let ph1 = 0
  let phMod = 0
  for (let i = 0; i < len; i++) {
    const t = i / sr
    // 1. Broadband thermal-blooming atmospheric pressure THUMP (ZERO drum sine!)
    const snapShock = friedlander(t, 0.0017 * jit, 2.2, 0.00004)
    const bloomThump = friedlander(t - 0.0004, 0.0125 * jit, 2.35, 0.00025)
    const lowNoise =
      svfLow.process(white(rng) * 0.72 + crackle(rng, 2.35) * 0.85, 290 * jit, 0.8, sr, 'lp') *
      (t < 0.001 ? t / 0.001 : 1) *
      Math.exp(-t * 23)

    // 2. Crisp pulsed air-ionization SNAP (1.8 - 6.8 kHz)
    const snapEnv = (t < 0.00016 ? t / 0.00016 : 1) * Math.exp(-t * 88)
    const snapNoise = svfSnap.process(
      crackle(rng, 2.05) * 1.85 + white(rng) * 0.25,
      4600 * jit,
      0.86,
      sr,
      'bp',
    )

    // 3. Focused superheated plasma-torch roaring jet body (280 - 1250 Hz)
    const torchEnv = (t < 0.001 ? t / 0.001 : 1) * Math.exp(-t * 19)
    const torch = svfTorch.process(
      white(rng) * 0.5 + crackle(rng, 2.4) * 1.4,
      (1120 * Math.exp(-t * 11) + 290) * jit,
      0.9,
      sr,
      'bp',
    )
    // Subtle gritty 185Hz magnetic emitter plasma buzz
    phMod += (2 * Math.PI * 185 * jit) / sr
    ph1 += (2 * Math.PI * (245 * jit + Math.sin(phMod) * 70)) / sr
    const plasmaGrit = Math.tanh(Math.sin(ph1) * 2.2) * Math.exp(-t * 26) * 0.24

    // 4. Controlled hot thermal sear hiss
    const searEnv = (t < 0.0018 ? t / 0.0018 : 1) * Math.exp(-t * 15)
    const sear = svfSear.process(
      white(rng) * 0.44 + crackle(rng, 2.5) * 1.3,
      (3500 * Math.exp(-t * 8.5) + 1150) * jit,
      0.92,
      sr,
      'bp',
    )

    const mix =
      snapShock * 1.15 +
      bloomThump * 1.02 +
      lowNoise * 0.85 +
      snapNoise * snapEnv * 1.45 +
      torch * torchEnv * 1.35 +
      plasmaGrit +
      sear * searEnv * 0.82
    dry[i] += softClip(mix, 1.65, 0.08)
  }

  addSupersonicCrackle(
    latL,
    sr,
    {
      startSec: 0.0015,
      durSec: 0.16,
      rateHz: 420,
      amp: 0.34,
      widthMsMin: 0.07,
      widthMsMax: 0.28,
      decayPow: 2.1,
      fHigh: 5600,
      fLow: 980,
    },
    rng,
  )
  addSupersonicCrackle(
    latR,
    sr,
    {
      startSec: 0.002,
      durSec: 0.16,
      rateHz: 420,
      amp: 0.34,
      widthMsMin: 0.07,
      widthMsMax: 0.28,
      decayPow: 2.1,
      fHigh: 5400,
      fLow: 950,
    },
    rng,
  )
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.001,
      bodyHz: 520,
      midHz: 2650,
      hiHz: 5800,
      durSec: 0.011,
      amp: 0.32,
      thud: 0.22,
      metalness: 0.42,
    },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.08,
      lateralL: latL,
      lateralR: latR,
      earlyGain: 0.2,
      groundGain: 0.14,
      wallGain: 0.16,
      width: 0.9,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.52)
    R[i] = softClip(R[i], 1.52)
  }
  return finalizeStereo(L, R, sr, 0.96, 16)
}

/** P-42 Lancet — 4.2mm Experimental HV-AP Pistol: blinding hyper-velocity whip-crack + punchy pistol bark + crisp titanium slide */
export function synthP42(sr: number, variant: number): StereoData {
  const rng = makeRng(0x42a900 + variant * 6737)
  const len = Math.floor(sr * 0.44)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.965 + rng() * 0.07

  const svfWhip = new SVF()
  const svfAirWhip = new SVF()
  const svfBark = new SVF()
  const svfPop = new SVF()
  const svfSub = new SVF()
  const dryLen = Math.floor(sr * 0.125)
  for (let i = 0; i < dryLen; i++) {
    const t = i / sr
    // 1. Needle-sharp hyper-velocity micro-caliber shock front (ZERO tom-drum sine!)
    const shock = friedlander(t, 0.0016 * jit, 2.1, 0.00004)
    const chamberPop = friedlander(t - 0.0003, 0.0085 * jit, 2.5, 0.00016)
    const tightPunch =
      svfSub.process(white(rng) * 0.78 + crackle(rng, 2.3) * 0.65, 295 * jit, 0.78, sr, 'lp') *
      (t < 0.0006 ? t / 0.0006 : 1) *
      Math.exp(-t * 36)

    // 2. Blistering supersonic tungsten-needle whip-CRACK (2.8 - 13.5 kHz!)
    const whipEnv = (t < 0.00012 ? t / 0.00012 : 1) * Math.exp(-t * 130)
    const whip = svfWhip.process(
      white(rng) * 0.28 + crackle(rng, 2.0) * 1.85,
      (6800 - 3400 * Math.min(1, t * 52)) * jit,
      0.76,
      sr,
      'bp',
    )
    const airNeedle =
      svfAirWhip.process(crackle(rng, 1.95) * 1.95 + white(rng) * 0.22, 8600 * jit, 0.82, sr, 'hp') *
      Math.exp(-t * 165)

    // 3. Tight high-pressure pistol compensator bark (780 - 2600 Hz — gives lethal pistol authority!)
    const barkEnv = (t < 0.0004 ? t / 0.0004 : 1) * Math.exp(-t * 44)
    const bark = svfBark.process(
      white(rng) * 0.45 + crackle(rng, 2.4) * 1.5,
      (2350 * Math.exp(-t * 18) + 820) * jit,
      0.86,
      sr,
      'bp',
    )

    // 4. Compact high-pressure muzzle gas jet
    const popEnv = (t < 0.00055 ? t / 0.00055 : 1) * Math.exp(-t * 30)
    const pop = svfPop.process(
      white(rng) * 0.52 + crackle(rng, 2.7) * 1.25,
      (3800 * Math.exp(-t * 20) + 460) * jit,
      0.68,
      sr,
      'lp',
    )

    const mix =
      shock * 1.44 +
      chamberPop * 1.08 +
      tightPunch * 0.92 +
      whip * whipEnv * 2.55 +
      airNeedle * 1.35 +
      bark * barkEnv * 1.72 +
      pop * popEnv * 1.05
    dry[i] += softClip(mix, 1.92, 0.13)
  }

  // Sharp high-velocity propellant micro-crackle
  addSupersonicCrackle(
    dry,
    sr,
    {
      startSec: 0.001,
      durSec: 0.068,
      rateHz: 880,
      amp: 0.54,
      widthMsMin: 0.055,
      widthMsMax: 0.22,
      decayPow: 2.2,
      fHigh: 9600,
      fLow: 1450,
    },
    rng,
  )

  // Whip-fast stereo downrange ballistic zip & tight range wall slap
  addSupersonicCrackle(
    tailL,
    sr,
    {
      startSec: 0.01,
      durSec: 0.24,
      rateHz: 480,
      amp: 0.36,
      widthMsMin: 0.08,
      widthMsMax: 0.36,
      decayPow: 2.2,
      fHigh: 6800,
      fLow: 820,
    },
    rng,
  )
  addSupersonicCrackle(
    tailR,
    sr,
    {
      startSec: 0.012,
      durSec: 0.25,
      rateHz: 460,
      amp: 0.36,
      widthMsMin: 0.08,
      widthMsMax: 0.38,
      decayPow: 2.2,
      fHigh: 6600,
      fLow: 800,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.011,
      durSec: 0.24,
      f0: 4400 * jit,
      f1: 560,
      q: 0.7,
      mode: 'bp',
      amp: 0.28,
      attackSec: 0.002,
      decayPow: 2.3,
      crackleMix: 0.56,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.014,
      durSec: 0.25,
      f0: 4250 * jit,
      f1: 540,
      q: 0.7,
      mode: 'bp',
      amp: 0.28,
      attackSec: 0.0025,
      decayPow: 2.3,
      crackleMix: 0.56,
    },
    rng,
  )

  // Lightning-fast machined titanium/steel pistol slide reciprocation (rear stop 7.5ms, battery lock 32ms!)
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.0075,
      bodyHz: 620,
      midHz: 3150,
      hiHz: 7100,
      durSec: 0.012,
      amp: 0.4,
      thud: 0.2,
      metalness: 0.6,
      reboundMs: 2.2,
    },
    rng,
  )
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.032,
      bodyHz: 680,
      midHz: 3500,
      hiHz: 7600,
      durSec: 0.013,
      amp: 0.38,
      thud: 0.22,
      metalness: 0.62,
      reboundMs: 2.5,
    },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.14,
      tailL,
      tailR,
      earlyGain: 0.24,
      groundGain: 0.18,
      wallGain: 0.22,
      width: 0.95,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.65)
    R[i] = softClip(R[i], 1.65)
  }
  return finalizeStereo(L, R, sr, 0.97, 16)
}

/**
 * SR-01 Oracle — Skunkworks Omnimatter Smart Rifle:
 * Featherweight, laser-tight futuristic signature fusing a sub-millisecond crystalline Micro-Forge synthesis chirp,
 * a hyper-velocity hollow carbon-rail supersonic snap, and a sleek ionized downrange tail!
 */
export function synthSR01(sr: number, variant: number): StereoData {
  const rng = makeRng(0x520100 + variant * 8191)
  const len = Math.floor(sr * 0.48)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.97 + rng() * 0.06

  const svfWhip = new SVF()
  const svfAir = new SVF()
  const svfRail = new SVF()
  const svfSub = new SVF()
  const dryLen = Math.floor(sr * 0.14)
  for (let i = 0; i < dryLen; i++) {
    const t = i / sr
    // 1. Sub-millisecond crystalline Omnimatter Micro-Forge print chirp (0..9ms — unmistakable futuristic synthesis!)
    const chirpEnv = (t < 0.00035 ? t / 0.00035 : 1) * Math.exp(-t * 235)
    const chirpFreq = (2850 + 3900 * Math.min(1, t * 145)) * jit
    const chirp =
      (Math.sin(2 * Math.PI * chirpFreq * t) * 0.62 + Math.sin(2 * Math.PI * chirpFreq * 1.504 * t) * 0.34) *
      chirpEnv

    // 2. Crisp hyper-velocity caseless magnetic sabot Friedlander shock + tight carbon-rail punch
    const tFire = Math.max(0, t - 0.0009)
    const shock = t >= 0.0009 ? friedlander(tFire, 0.0019 * jit, 2.2, 0.00004) : 0
    const bodyPop = t >= 0.0009 ? friedlander(tFire, 0.0095 * jit, 2.4, 0.00018) : 0
    const subPunch =
      svfSub.process(white(rng) * 0.72 + crackle(rng, 2.1) * 0.58, 250 * jit, 0.85, sr, 'lp') *
      (tFire < 0.0007 ? tFire / 0.0007 : 1) *
      Math.exp(-tFire * 32)

    // 3. Featherweight hollow ceramic-carbon acoustic rail resonance (640 -> 2100 Hz)
    const railEnv = (tFire < 0.00045 ? tFire / 0.00045 : 1) * Math.exp(-tFire * 48)
    const rail = svfRail.process(
      white(rng) * 0.42 + crackle(rng, 2.3) * 1.38,
      (2050 * Math.exp(-tFire * 24) + 640) * jit,
      1.08,
      sr,
      'bp',
    )

    // 4. Razor-sharp ionized supersonic dart whip-crack (4.2 - 12.8 kHz)
    const whipEnv = (tFire < 0.00012 ? tFire / 0.00012 : 1) * Math.exp(-tFire * 118)
    const whip = svfWhip.process(
      white(rng) * 0.25 + crackle(rng, 1.95) * 1.82,
      (6400 - 2600 * Math.min(1, tFire * 48)) * jit,
      0.8,
      sr,
      'bp',
    )
    const air =
      svfAir.process(crackle(rng, 1.9) * 1.65 + white(rng) * 0.24, 8200 * jit, 0.84, sr, 'hp') *
      Math.exp(-tFire * 140)

    const mix =
      chirp * 0.68 +
      shock * 1.32 +
      bodyPop * 0.96 +
      subPunch * 1.04 +
      rail * railEnv * 1.56 +
      whip * whipEnv * 2.15 +
      air * 1.12
    dry[i] += softClip(mix, 1.78, 0.12)
  }

  // Subtle crystalline piezo micro-forge chamber ring & rapid vent shimmer (ZERO clattering brass/bolt!)
  addModes(
    mech,
    sr,
    0.002,
    [
      [3420 * jit, 0.032, 0.18],
      [5140 * jit, 0.024, 0.14],
      [7680 * jit, 0.016, 0.09],
    ],
    rng,
    0.008,
  )
  addNoiseBurst(
    mech,
    sr,
    {
      startSec: 0.012,
      durSec: 0.052,
      f0: 7800 * jit,
      f1: 3100 * jit,
      q: 1.4,
      mode: 'bp',
      amp: 0.22,
      attackSec: 0.003,
      decayPow: 1.9,
    },
    rng,
  )

  // Clean wide-stereo supersonic zip & ionized canyon reflection
  addSupersonicCrackle(
    tailL,
    sr,
    {
      startSec: 0.01,
      durSec: 0.26,
      rateHz: 420,
      amp: 0.34,
      widthMsMin: 0.08,
      widthMsMax: 0.36,
      decayPow: 2.1,
      fHigh: 7200,
      fLow: 920,
    },
    rng,
  )
  addSupersonicCrackle(
    tailR,
    sr,
    {
      startSec: 0.012,
      durSec: 0.27,
      rateHz: 400,
      amp: 0.34,
      widthMsMin: 0.08,
      widthMsMax: 0.38,
      decayPow: 2.1,
      fHigh: 7000,
      fLow: 900,
    },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.1,
      tailL,
      tailR,
      earlyGain: 0.26,
      groundGain: 0.16,
      wallGain: 0.24,
      width: 0.98,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.62)
    R[i] = softClip(R[i], 1.62)
  }
  return finalizeStereo(L, R, sr, 0.95, 16)
}

/** SR-01 Oracle Surgical Bio-Disruptor Kill Resonance: crisp sub-harmonic neural drop + iridescent crystal shimmer! */
export function synthSmartKill(sr: number, throughWall: boolean, variant: number): Float32Array {
  const rng = makeRng(0x529900 + (throughWall ? 131 : 0) + variant * 4993)
  const len = Math.floor(sr * 0.34)
  const out = new Float32Array(len)
  const jit = 0.96 + rng() * 0.08

  for (let i = 0; i < len; i++) {
    const t = i / sr
    // Clean downward sub-harmonic nerve-collapse pulse (175 Hz -> 48 Hz)
    const dropEnv = (t < 0.0025 ? t / 0.0025 : 1) * Math.exp(-t * 14.5)
    const fSub = (48 + 132 * Math.exp(-t * 28)) * jit
    const sub = Math.sin(2 * Math.PI * fSub * t) * dropEnv * 0.54
    // Crystalline surgical disruptor shimmer harmonic (chilling, clean, high-tech!)
    const shimEnv = (t < 0.0012 ? t / 0.0012 : 1) * Math.exp(-t * (throughWall ? 16 : 22))
    const fA = (throughWall ? 2480 : 2120) * jit
    const fB = fA * 1.498
    const shim =
      (Math.sin(2 * Math.PI * fA * t) * 0.24 + Math.sin(2 * Math.PI * fB * t) * 0.16) * shimEnv
    out[i] += sub + shim
  }
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.001,
      durSec: 0.055,
      f0: 5400 * jit,
      f1: 1850 * jit,
      q: 1.5,
      mode: 'bp',
      amp: 0.28,
      attackSec: 0.0015,
      decayPow: 2.1,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.88, 10)
}

/** Enemy soldier weapons — 6 distinct role-authentic outdoor ballistic signatures (ZERO drum sines!) */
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
  const jit = 0.955 + rng() * 0.09

  if (role === 'recon') {
    // Integrally suppressed 300BLK tactical carbine: tight trapped-gas baffle PHUT + pressurized whisper + LOUD steel bolt cycle!
    const len = Math.floor(sr * 0.22)
    const out = new Float32Array(len)
    const svfThump = new SVF()
    const svfPuff = new SVF()
    for (let i = 0; i < len; i++) {
      const t = i / sr
      const puffShock = friedlander(t, 0.0062 * jit, 2.35, 0.0002)
      const lowGas =
        svfThump.process(
          white(rng) * 0.78 + crackle(rng, 2.4) * 0.82,
          (460 * Math.exp(-t * 16) + 145) * jit,
          0.85,
          sr,
          'lp',
        ) *
        (t < 0.0008 ? t / 0.0008 : 1) *
        Math.exp(-t * 25)
      const puff =
        svfPuff.process(
          white(rng) * 0.58 + crackle(rng, 2.45) * 1.02,
          (2350 * Math.exp(-t * 22) + 420) * jit,
          0.9,
          sr,
          'bp',
        ) *
        (t < 0.0009 ? t / 0.0009 : 1) *
        Math.exp(-t * 34)
      out[i] += softClip(puffShock * 1.05 + lowGas * 1.45 + puff * 0.95, 1.62, 0.09)
    }
    addMechClick(
      out,
      sr,
      {
        startSec: 0.009,
        bodyHz: 460,
        midHz: 2350,
        hiHz: 5600,
        durSec: 0.015,
        amp: 0.62,
        thud: 0.3,
        metalness: 0.56,
        reboundMs: 2.8,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.042,
        bodyHz: 520,
        midHz: 2750,
        hiHz: 6200,
        durSec: 0.013,
        amp: 0.46,
        thud: 0.24,
        metalness: 0.54,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.92, 12)
  }

  if (role === 'marksman') {
    // .338 Lapua / .308 High-Velocity DMR: spine-tingling supersonic whip-crack + booming body + rolling canyon crackle!
    const len = Math.floor(sr * 0.92)
    const out = new Float32Array(len)
    const svfCrack = new SVF()
    const svfAir = new SVF()
    const svfBody = new SVF()
    const svfSub = new SVF()
    for (let i = 0; i < Math.floor(sr * 0.28); i++) {
      const t = i / sr
      const shock = friedlander(t, 0.0036 * jit, 1.9, 0.00005)
      const sub = friedlander(t - 0.0007, 0.019 * jit, 2.25, 0.00035)
      const subBody =
        svfSub.process(white(rng) * 0.8 + crackle(rng, 2.3) * 0.65, 145 * jit, 0.8, sr, 'lp') *
        Math.exp(-t * 13) *
        0.72
      const snap =
        svfCrack.process(
          white(rng) * 0.3 + crackle(rng, 2.1) * 1.85,
          (5400 * Math.exp(-t * 18) + 840) * jit,
          0.66,
          sr,
          'bp',
        ) * Math.exp(-t * 56)
      const airWhip =
        svfAir.process(crackle(rng, 1.95) * 1.9 + white(rng) * 0.22, 7400 * jit, 0.82, sr, 'hp') *
        Math.exp(-t * 92)
      const body =
        svfBody.process(
          white(rng) * 0.46 + crackle(rng, 2.65) * 1.4,
          (3100 * Math.exp(-t * 9.2) + 185) * jit,
          0.64,
          sr,
          'lp',
        ) * Math.exp(-t * 13)
      out[i] += softClip(
        shock * 1.32 + sub * 0.98 + subBody + snap * 2.35 + airWhip * 1.25 + body * 1.15,
        1.9,
        0.15,
      )
    }
    addSupersonicCrackle(
      out,
      sr,
      {
        startSec: 0.016,
        durSec: 0.72,
        rateHz: 440,
        amp: 0.5,
        widthMsMin: 0.13,
        widthMsMax: 0.6,
        decayPow: 1.9,
        fHigh: 5600,
        fLow: 250,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.022,
        durSec: 0.78,
        f0: 2900 * jit,
        f1: 145,
        q: 0.6,
        mode: 'lp',
        amp: 0.46,
        attackSec: 0.005,
        decayPow: 1.95,
        crackleMix: 0.6,
        drive: 1.3,
      },
      rng,
    )
    for (let i = 0; i < len; i++) out[i] = softClip(out[i], 1.25)
    return finalizeMono(out, sr, 0.96, 28)
  }

  if (role === 'heavy') {
    // 7.62x51mm NATO SAW/LMG: ferocious hammering bark + crisp crack + dry steel feed-tray clatter!
    const len = Math.floor(sr * 0.62)
    const out = new Float32Array(len)
    const svfCrack = new SVF()
    const svfAir = new SVF()
    const svfBody = new SVF()
    const svfSub = new SVF()
    for (let i = 0; i < Math.floor(sr * 0.2); i++) {
      const t = i / sr
      const shock = friedlander(t, 0.0046 * jit, 2.0, 0.00007)
      const thump = friedlander(t - 0.0007, 0.016 * jit, 2.35, 0.0003)
      const subNoise =
        svfSub.process(white(rng) * 0.8 + crackle(rng, 2.3) * 0.65, 165 * jit, 0.8, sr, 'lp') *
        Math.exp(-t * 16.5) *
        0.74
      const snap =
        svfCrack.process(
          white(rng) * 0.34 + crackle(rng, 2.15) * 1.75,
          (4300 * Math.exp(-t * 19) + 660) * jit,
          0.68,
          sr,
          'bp',
        ) * Math.exp(-t * 64)
      const air = svfAir.process(crackle(rng, 2.05) * 1.85, 6200 * jit, 0.82, sr, 'hp') * Math.exp(-t * 102)
      const body =
        svfBody.process(
          white(rng) * 0.5 + crackle(rng, 2.7) * 1.35,
          (2550 * Math.exp(-t * 11.5) + 175) * jit,
          0.64,
          sr,
          'lp',
        ) * Math.exp(-t * 16)
      out[i] += softClip(
        shock * 1.28 + thump * 0.98 + subNoise + snap * 2.15 + air * 1.05 + body * 1.15,
        1.85,
        0.16,
      )
    }
    addSupersonicCrackle(
      out,
      sr,
      {
        startSec: 0.014,
        durSec: 0.44,
        rateHz: 480,
        amp: 0.44,
        widthMsMin: 0.11,
        widthMsMax: 0.48,
        decayPow: 2.0,
        fHigh: 5000,
        fLow: 290,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.016,
        durSec: 0.48,
        f0: 2450 * jit,
        f1: 180,
        q: 0.64,
        mode: 'lp',
        amp: 0.38,
        attackSec: 0.004,
        decayPow: 2.1,
        crackleMix: 0.55,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.016,
        bodyHz: 460,
        midHz: 1920,
        hiHz: 4650,
        durSec: 0.016,
        amp: 0.32,
        thud: 0.28,
        metalness: 0.52,
        reboundMs: 3.0,
      },
      rng,
    )
    for (let i = 0; i < len; i++) out[i] = softClip(out[i], 1.25)
    return finalizeMono(out, sr, 0.96, 22)
  }

  // Rifleman (5.56), Medic (snappy compact 9mm/4.6mm PDW), Grenadier (punchy short-barrel carbine)
  const isMedic = role === 'medic'
  const isGren = role === 'grenadier'
  const len = Math.floor(sr * (isMedic ? 0.4 : 0.52))
  const out = new Float32Array(len)
  const svfCrack = new SVF()
  const svfAir = new SVF()
  const svfBody = new SVF()
  const svfSub = new SVF()
  const fScale = isMedic ? 1.24 : isGren ? 0.86 : 1.0
  for (let i = 0; i < Math.floor(sr * 0.15); i++) {
    const t = i / sr
    const shock = friedlander(t, (0.0028 / fScale) * jit, 2.05, 0.00005)
    const punch = friedlander(t - 0.0005, (0.0105 / fScale) * jit, 2.45, 0.00025)
    const subNoise =
      svfSub.process(white(rng) * 0.78 + crackle(rng, 2.3) * 0.65, 200 * fScale * jit, 0.78, sr, 'lp') *
      Math.exp(-t * 26) *
      0.58
    const snap =
      svfCrack.process(
        white(rng) * 0.34 + crackle(rng, 2.1) * 1.8,
        (5100 * fScale * Math.exp(-t * 24) + 720) * jit,
        0.68,
        sr,
        'bp',
      ) * Math.exp(-t * 88)
    const air =
      svfAir.process(crackle(rng, 2.0) * 1.85, Math.min(sr * 0.36, 7000 * fScale * jit), 0.82, sr, 'hp') *
      Math.exp(-t * 128)
    const body =
      svfBody.process(
        white(rng) * 0.5 + crackle(rng, 2.75) * 1.28,
        (2850 * fScale * Math.exp(-t * 14) + 250) * jit,
        0.64,
        sr,
        'lp',
      ) * Math.exp(-t * 21)
    out[i] += softClip(
      shock * 1.24 + punch * 0.86 + subNoise + snap * 2.18 + air * 1.05 + body * 1.05,
      1.8,
      0.14,
    )
  }
  addSupersonicCrackle(
    out,
    sr,
    {
      startSec: 0.011,
      durSec: isMedic ? 0.25 : 0.36,
      rateHz: 480,
      amp: 0.4,
      widthMsMin: 0.09,
      widthMsMax: 0.42,
      decayPow: 2.1,
      fHigh: 5800 * fScale,
      fLow: 380,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.014,
      durSec: isMedic ? 0.29 : 0.38,
      f0: 2950 * fScale * jit,
      f1: 255,
      q: 0.64,
      mode: 'lp',
      amp: 0.34,
      attackSec: 0.004,
      decayPow: 2.2,
      crackleMix: 0.54,
    },
    rng,
  )
  for (let i = 0; i < len; i++) out[i] = softClip(out[i], 1.25)
  return finalizeMono(out, sr, 0.95, 18)
}

// ============================================================================
// 3. WEAPON-SPECIFIC DRY MECHANICAL RELOAD & HANDLING FOLEY (HERTZIAN STEEL!)
// ============================================================================

export function synthReloadFoley(
  sr: number,
  weapon: 'vx07' | 'k50' | 'sr01' | 'sg12' | 'm90' | 'x4' | 'p42' | 'm77',
  stage: 'magOut' | 'magIn' | 'boltRack',
  mode:
    | 'standard'
    | 'ap'
    | 'bolter'
    | 'cryo'
    | 'singularity'
    | 'dragons_breath'
    | 'breacher'
    | 'disintegrator'
    | 'saw_diag'
    | 'saw_vert' = 'standard',
): Float32Array {
  const modeSalt =
    mode === 'cryo' ? 409 : mode === 'bolter' ? 211 : mode === 'singularity' ? 613 : mode === 'ap' ? 307 : 0
  const rng = makeRng(
    (weapon.charCodeAt(0) * 997 + weapon.charCodeAt(1) * 313 + stage.charCodeAt(3) * 71 + modeSalt) >>> 0,
  )

  if (weapon === 'sg12') {
    if (stage === 'boltRack') return synthSG12Pump(sr, 0)
    const len = Math.floor(sr * 0.34)
    const out = new Float32Array(len)
    const clicks = stage === 'magOut' ? [0.015, 0.155] : [0.018, 0.162]
    clicks.forEach((t0, idx) => {
      const pitch = stage === 'magIn' ? 1.05 + idx * 0.06 : 0.96 + idx * 0.05
      // Thumb pushing brass-rimmed 12ga shell past stiff steel loading gate into tubular magazine spring!
      addRailScrape(out, sr, t0, 0.042, 1300 * pitch, 2950 * pitch, 0.42, 175, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: t0 + 0.038,
          bodyHz: 420 * pitch,
          midHz: 1980 * pitch,
          hiHz: 4850 * pitch,
          durSec: 0.017,
          amp: 0.72,
          thud: 0.4,
          metalness: 0.48,
          reboundMs: 3.0,
        },
        rng,
      )
    })
    return finalizeMono(out, sr, 0.88, 12)
  }

  if (weapon === 'm90' || weapon === 'm77') {
    // M-90 Railgun: magnetic clamp release + pressurized cryogenic coolant purge + heavy battery seat + industrial HV rail lock!
    const len = Math.floor(sr * (stage === 'boltRack' ? 0.42 : 0.3))
    const out = new Float32Array(len)
    if (stage === 'magOut') {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.004,
          bodyHz: 340,
          midHz: 1680,
          hiHz: 4150,
          durSec: 0.019,
          amp: 0.68,
          thud: 0.48,
          metalness: 0.52,
          reboundMs: 3.4,
        },
        rng,
      )
      // Crisp pressurized cryogenic coolant vent hiss (PSSSSHH!)
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.014,
          durSec: 0.19,
          f0: 6400,
          f1: 1950,
          q: 1.05,
          mode: 'bp',
          amp: 0.52,
          attackSec: 0.004,
          decayPow: 1.7,
          crackleMix: 0.18,
        },
        rng,
      )
      addRailScrape(out, sr, 0.044, 0.115, 760, 1850, 0.42, 125, rng)
    } else if (stage === 'magIn') {
      addRailScrape(out, sr, 0.008, 0.072, 860, 2050, 0.42, 135, rng)
      // Heavy tungsten battery-cell magnetic clamp THUNK!
      addMechClick(
        out,
        sr,
        {
          startSec: 0.074,
          bodyHz: 195,
          midHz: 1120,
          hiHz: 3150,
          durSec: 0.03,
          amp: 0.86,
          thud: 0.76,
          metalness: 0.48,
          reboundMs: 4.5,
        },
        rng,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.098,
          bodyHz: 480,
          midHz: 2450,
          hiHz: 5400,
          durSec: 0.015,
          amp: 0.52,
          thud: 0.28,
          metalness: 0.52,
        },
        rng,
      )
    } else {
      // Heavy mechanical tungsten rail lock-in + pressurized pneumatic solenoid clamp + HV bus-bar engage (ZERO synth drone!)
      addRailScrape(out, sr, 0.006, 0.075, 1150, 2950, 0.48, 175, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.082,
          bodyHz: 250,
          midHz: 1480,
          hiHz: 4100,
          durSec: 0.026,
          amp: 0.84,
          thud: 0.64,
          metalness: 0.58,
          reboundMs: 4.2,
        },
        rng,
      )
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.115,
          durSec: 0.14,
          f0: 4200,
          f1: 1200,
          q: 1.2,
          mode: 'bp',
          amp: 0.34,
          attackSec: 0.008,
          decayPow: 1.8,
          crackleMix: 0.32,
        },
        rng,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.255,
          bodyHz: 390,
          midHz: 2250,
          hiHz: 5450,
          durSec: 0.018,
          amp: 0.78,
          thud: 0.4,
          metalness: 0.6,
          reboundMs: 3.0,
        },
        rng,
      )
    }
    return finalizeMono(out, sr, 0.9, 14)
  }

  if (weapon === 'x4') {
    // X-4 Phaser: pressurized thermal steam purge hiss -> magnetic cell snap -> optical relay lock!
    const len = Math.floor(sr * (stage === 'magOut' ? 0.32 : 0.24))
    const out = new Float32Array(len)
    if (stage === 'magOut') {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.004,
          bodyHz: 480,
          midHz: 2150,
          hiHz: 4950,
          durSec: 0.015,
          amp: 0.56,
          thud: 0.32,
          metalness: 0.44,
          reboundMs: 2.6,
        },
        rng,
      )
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.01,
          durSec: 0.26,
          f0: 6600,
          f1: 1550,
          q: 0.92,
          mode: 'bp',
          amp: 0.62,
          attackSec: 0.005,
          decayPow: 1.65,
          crackleMix: 0.22,
        },
        rng,
      )
    } else if (stage === 'magIn') {
      addRailScrape(out, sr, 0.006, 0.04, 1450, 2950, 0.32, 165, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.044,
          bodyHz: 280,
          midHz: 1580,
          hiHz: 3950,
          durSec: 0.022,
          amp: 0.76,
          thud: 0.58,
          metalness: 0.45,
          reboundMs: 3.4,
        },
        rng,
      )
    } else {
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.01,
          durSec: 0.13,
          f0: 1850,
          f1: 3600,
          q: 1.25,
          mode: 'bp',
          amp: 0.28,
          attackSec: 0.022,
          crackleMix: 0.32,
        },
        rng,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.118,
          bodyHz: 440,
          midHz: 2550,
          hiHz: 5650,
          durSec: 0.016,
          amp: 0.72,
          thud: 0.34,
          metalness: 0.5,
          reboundMs: 2.6,
        },
        rng,
      )
    }
    return finalizeMono(out, sr, 0.88, 12)
  }

  if (weapon === 'sr01') {
    // SR-01 Oracle: featherweight ceramic magnetic latch -> solid-state Omnimatter core snap -> piezo micro-forge calibration!
    const len = Math.floor(sr * (stage === 'boltRack' ? 0.22 : 0.2))
    const out = new Float32Array(len)
    if (stage === 'magOut') {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.003,
          bodyHz: 680,
          midHz: 3250,
          hiHz: 7100,
          durSec: 0.011,
          amp: 0.56,
          thud: 0.16,
          metalness: 0.42,
        },
        rng,
      )
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.012,
          durSec: 0.11,
          f0: 6800,
          f1: 2400,
          q: 1.3,
          mode: 'bp',
          amp: 0.36,
          attackSec: 0.004,
          decayPow: 1.85,
        },
        rng,
      )
    } else if (stage === 'magIn') {
      addRailScrape(out, sr, 0.006, 0.038, 1850, 4100, 0.28, 220, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.044,
          bodyHz: 420,
          midHz: 2450,
          hiHz: 5900,
          durSec: 0.016,
          amp: 0.72,
          thud: 0.34,
          metalness: 0.5,
          reboundMs: 2.4,
        },
        rng,
      )
      addModes(
        out,
        sr,
        0.048,
        [
          [2640, 0.045, 0.14],
          [3960, 0.035, 0.1],
        ],
        rng,
        0.006,
      )
    } else {
      addModes(
        out,
        sr,
        0.008,
        [
          [2820, 0.042, 0.15],
          [4240, 0.052, 0.14],
          [5660, 0.038, 0.1],
        ],
        rng,
        0.005,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.088,
          bodyHz: 580,
          midHz: 3350,
          hiHz: 7400,
          durSec: 0.013,
          amp: 0.68,
          thud: 0.22,
          metalness: 0.52,
          reboundMs: 2.2,
        },
        rng,
      )
    }
    return finalizeMono(out, sr, 0.88, 12)
  }

  if (weapon === 'p42') {
    // P-42 Lancet: snappy tactical pistol mag drop -> brisk grip mag slap-seat -> crisp titanium slide release SHLIK-CLAK!
    const len = Math.floor(sr * (stage === 'boltRack' ? 0.19 : 0.18))
    const out = new Float32Array(len)
    if (stage === 'magOut') {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.003,
          bodyHz: 600,
          midHz: 2850,
          hiHz: 6450,
          durSec: 0.012,
          amp: 0.62,
          thud: 0.22,
          metalness: 0.48,
        },
        rng,
      )
      addRailScrape(out, sr, 0.014, 0.068, 1300, 3650, 0.44, 200, rng)
    } else if (stage === 'magIn') {
      addRailScrape(out, sr, 0.005, 0.04, 1450, 3300, 0.36, 185, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.044,
          bodyHz: 360,
          midHz: 2050,
          hiHz: 5200,
          durSec: 0.018,
          amp: 0.78,
          thud: 0.5,
          metalness: 0.46,
          reboundMs: 2.8,
        },
        rng,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.058,
          bodyHz: 680,
          midHz: 3450,
          hiHz: 7200,
          durSec: 0.011,
          amp: 0.54,
          thud: 0.18,
          metalness: 0.55,
        },
        rng,
      )
    } else {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.003,
          bodyHz: 640,
          midHz: 3050,
          hiHz: 6800,
          durSec: 0.011,
          amp: 0.52,
          thud: 0.18,
          metalness: 0.52,
        },
        rng,
      )
      addRailScrape(out, sr, 0.013, 0.036, 2350, 5600, 0.48, 280, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.048,
          bodyHz: 520,
          midHz: 2780,
          hiHz: 6650,
          durSec: 0.018,
          amp: 0.9,
          thud: 0.42,
          metalness: 0.6,
          reboundMs: 3.0,
        },
        rng,
      )
    }
    return finalizeMono(out, sr, 0.9, 10)
  }

  // Ballistic box-magazine rifles: VX-07 (crisp 5.56 AR-15) vs K-50 (massive heavy steel .50 BMG / Cryo-Stasis)
  const heavy = weapon === 'k50'
  const cryo = heavy && mode === 'cryo'
  const pitch = heavy ? 0.66 : 1.0
  const len = Math.floor(
    sr * (stage === 'boltRack' ? (cryo ? 0.44 : heavy ? 0.36 : 0.25) : cryo ? 0.28 : 0.23),
  )
  const out = new Float32Array(len)

  if (stage === 'magOut') {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.004,
        bodyHz: 420 * pitch,
        midHz: 2050 * pitch,
        hiHz: 5000 * pitch,
        durSec: 0.015,
        amp: 0.64,
        thud: 0.32,
        metalness: 0.46,
        reboundMs: 2.6,
      },
      rng,
    )
    addRailScrape(out, sr, 0.018, heavy ? 0.12 : 0.086, 820 * pitch, 2550 * pitch, 0.48, 150, rng)
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.022, durSec: 0.09, f0: 1350 * pitch, f1: 360, q: 1.0, mode: 'bp', amp: 0.26 },
      rng,
    )
    if (cryo) {
      // Pressurized cryo-cell depressurization vent hiss when unseating spent sub-zero magazine
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.012,
          durSec: 0.21,
          f0: 8400,
          f1: 2350,
          q: 1.1,
          mode: 'bp',
          amp: 0.46,
          attackSec: 0.004,
          decayPow: 1.7,
          crackleMix: 0.24,
        },
        rng,
      )
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.016,
          durSec: 0.14,
          f0: 7600,
          f1: 4200,
          q: 0.9,
          mode: 'hp',
          amp: 0.24,
          decayPow: 1.9,
        },
        rng,
      )
    }
  } else if (stage === 'magIn') {
    addRailScrape(out, sr, 0.006, heavy ? 0.072 : 0.048, 900 * pitch, 2250 * pitch, 0.38, 145, rng)
    // Solid palm-seat THOCK + crisp steel mag-catch latch SNAP!
    addMechClick(
      out,
      sr,
      {
        startSec: heavy ? 0.074 : 0.05,
        bodyHz: 220 * pitch,
        midHz: 1420 * pitch,
        hiHz: 4050 * pitch,
        durSec: heavy ? 0.028 : 0.022,
        amp: 0.86,
        thud: heavy ? 0.78 : 0.62,
        metalness: 0.44,
        reboundMs: 3.6,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: heavy ? 0.094 : 0.068,
        bodyHz: 500 * pitch,
        midHz: 2650 * pitch,
        hiHz: 5800 * pitch,
        durSec: 0.013,
        amp: 0.56,
        thud: 0.22,
        metalness: 0.54,
      },
      rng,
    )
    if (cryo) {
      // Crisp cold-seal engagement hiss + delicate frost-contact micro-ticks
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.088,
          durSec: 0.15,
          f0: 9200,
          f1: 3100,
          q: 1.25,
          mode: 'bp',
          amp: 0.36,
          attackSec: 0.003,
          decayPow: 1.9,
          crackleMix: 0.3,
        },
        rng,
      )
      for (let k = 0; k < 4; k++) {
        const tc = 0.098 + k * 0.024 + rng() * 0.012
        const fIce = 3600 + rng() * 3800
        addModes(
          out,
          sr,
          tc,
          [
            [fIce, 0.008, 0.075],
            [fIce * 1.49, 0.006, 0.05],
          ],
          rng,
          0.03,
        )
      }
    }
  } else {
    if (heavy) {
      // K-50: Heavy steel charging handle grind back -> rear stop -> thunderous .50 BMG bolt carrier slam home!
      addRailScrape(out, sr, 0.008, 0.102, 720, 2150, 0.56, 165, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.108,
          bodyHz: 290,
          midHz: 1380,
          hiHz: 3450,
          durSec: 0.022,
          amp: 0.68,
          thud: 0.54,
          metalness: 0.52,
          reboundMs: 3.8,
        },
        rng,
      )
      addRailScrape(out, sr, 0.152, 0.068, 920, 2550, 0.52, 185, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.218,
          bodyHz: 195,
          midHz: 1220,
          hiHz: 3750,
          durSec: 0.032,
          amp: 0.96,
          thud: 0.82,
          metalness: 0.56,
          reboundMs: 5.0,
        },
        rng,
      )
      addMechClick(
        out,
        sr,
        {
          startSec: 0.236,
          bodyHz: 440,
          midHz: 2250,
          hiHz: 5250,
          durSec: 0.016,
          amp: 0.52,
          thud: 0.28,
          metalness: 0.5,
        },
        rng,
      )
      if (cryo) {
        // Cryo-chamber manifold prime purge & frosted check-valve seal right after heavy bolt lock!
        addNoiseBurst(
          out,
          sr,
          {
            startSec: 0.242,
            durSec: 0.155,
            f0: 9600,
            f1: 2800,
            q: 1.2,
            mode: 'bp',
            amp: 0.42,
            attackSec: 0.004,
            decayPow: 1.85,
            crackleMix: 0.28,
          },
          rng,
        )
        addMechClick(
          out,
          sr,
          {
            startSec: 0.355,
            bodyHz: 560,
            midHz: 2650,
            hiHz: 6200,
            durSec: 0.012,
            amp: 0.36,
            thud: 0.16,
            metalness: 0.62,
          },
          rng,
        )
      }
    } else {
      // VX-07: Authentic palm bolt-catch ping-paddle slap + rapid steel carrier slide + crisp dry AR-15 chamber KLACK + buffer spring!
      addMechClick(
        out,
        sr,
        {
          startSec: 0.004,
          bodyHz: 310,
          midHz: 1180,
          hiHz: 2950,
          durSec: 0.016,
          amp: 0.48,
          thud: 0.54,
          metalness: 0.16,
        },
        rng,
      )
      addRailScrape(out, sr, 0.022, 0.05, 1750, 4250, 0.48, 230, rng)
      addMechClick(
        out,
        sr,
        {
          startSec: 0.07,
          bodyHz: 340,
          midHz: 1880,
          hiHz: 4950,
          durSec: 0.024,
          amp: 0.92,
          thud: 0.58,
          metalness: 0.56,
          reboundMs: 3.8,
        },
        rng,
      )
      addModes(
        out,
        sr,
        0.076,
        [
          [424, 0.044, 0.052],
          [862, 0.034, 0.032],
        ],
        rng,
        0.02,
      )
    }
  }
  return finalizeMono(out, sr, 0.91, 12)
}

/** Crisp dry-fire hammer/striker drop click (ballistic) or dry electronic safety-relay double-click (energy) */
export function synthDryFire(sr: number, energy: boolean): Float32Array {
  const rng = makeRng(energy ? 0xd0e1 : 0xd0b1)
  const len = Math.floor(sr * 0.09)
  const out = new Float32Array(len)
  if (energy) {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.002,
        bodyHz: 580,
        midHz: 2550,
        hiHz: 5600,
        durSec: 0.012,
        amp: 0.62,
        thud: 0.22,
        metalness: 0.42,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.034,
        bodyHz: 460,
        midHz: 1980,
        hiHz: 4450,
        durSec: 0.012,
        amp: 0.52,
        thud: 0.22,
        metalness: 0.36,
      },
      rng,
    )
  } else {
    // Unmistakable dry steel firing-pin / hammer drop TIK!
    addMechClick(
      out,
      sr,
      {
        startSec: 0.001,
        bodyHz: 680,
        midHz: 3150,
        hiHz: 6900,
        durSec: 0.012,
        amp: 0.86,
        thud: 0.2,
        metalness: 0.58,
        reboundMs: 2.2,
      },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.86, 8)
}

/** Realistic cloth/sling/polymer/metal handling foley for weapon draws */
export function synthWeaponDraw(
  sr: number,
  kind:
    | 'rifle'
    | 'heavy'
    | 'smart'
    | 'shotgun'
    | 'pistol'
    | 'railgun'
    | 'phaser'
    | 'blade'
    | 'katana'
    | 'breacher'
    | 'arc'
    | 'airstrike',
): Float32Array {
  const rng = makeRng(kind.charCodeAt(0) * 8191 + kind.length * 131)
  const len = Math.floor(sr * (kind === 'katana' || kind === 'heavy' ? 0.32 : 0.24))
  const out = new Float32Array(len)

  // Tactical Cordura nylon vest / glove cloth sweep
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.005,
      durSec: 0.14,
      f0: kind === 'heavy' ? 1050 : 1750,
      f1: 320,
      q: 0.85,
      mode: 'bp',
      amp: 0.34,
      attackSec: 0.018,
      decayPow: 1.6,
    },
    rng,
  )

  if (kind === 'blade' || kind === 'katana') {
    // Authentic high-carbon steel blade sliding cleanly out of scabbard mouth (SHIIING!)
    const hi = kind === 'katana' ? 1.24 : 0.96
    addMechClick(
      out,
      sr,
      {
        startSec: 0.006,
        bodyHz: 520,
        midHz: 2250 * hi,
        hiHz: 5400 * hi,
        durSec: 0.012,
        amp: 0.38,
        thud: 0.22,
        metalness: 0.45,
      },
      rng,
    )
    addRailScrape(out, sr, 0.014, 0.18, 2850 * hi, 7400 * hi, 0.5, 290, rng)
    addModes(
      out,
      sr,
      0.036,
      [
        [3640 * hi, 0.095, 0.09],
        [5780 * hi, 0.072, 0.085],
        [8420 * hi, 0.048, 0.055],
      ],
      rng,
      0.015,
    )
  } else if (kind === 'breacher') {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.012, durSec: 0.12, f0: 3200, f1: 880, q: 1.15, mode: 'bp', amp: 0.36, attackSec: 0.014 },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.088,
        bodyHz: 190,
        midHz: 960,
        hiHz: 2650,
        durSec: 0.03,
        amp: 0.82,
        thud: 0.78,
        metalness: 0.44,
        reboundMs: 4.0,
      },
      rng,
    )
  } else if (kind === 'arc') {
    addSupersonicCrackle(
      out,
      sr,
      {
        startSec: 0.014,
        durSec: 0.17,
        rateHz: 260,
        amp: 0.48,
        widthMsMin: 0.07,
        widthMsMax: 0.24,
        decayPow: 1.7,
        fHigh: 6200,
        fLow: 1650,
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
        f1: 3000,
        q: 1.35,
        mode: 'bp',
        amp: 0.24,
        attackSec: 0.022,
        crackleMix: 0.28,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.092,
        bodyHz: 340,
        midHz: 1820,
        hiHz: 4450,
        durSec: 0.019,
        amp: 0.66,
        thud: 0.4,
        metalness: 0.48,
        reboundMs: 3.0,
      },
      rng,
    )
  } else if (kind === 'smart') {
    // Featherweight carbon chassis shoulder + crisp crystalline terahertz optic boot-up chime-click!
    addMechClick(
      out,
      sr,
      {
        startSec: 0.048,
        bodyHz: 620,
        midHz: 3150,
        hiHz: 7200,
        durSec: 0.012,
        amp: 0.54,
        thud: 0.18,
        metalness: 0.48,
        reboundMs: 2.0,
      },
      rng,
    )
    addModes(
      out,
      sr,
      0.068,
      [
        [2740, 0.046, 0.16],
        [4120, 0.042, 0.14],
        [6180, 0.028, 0.08],
      ],
      rng,
      0.005,
    )
  } else if (kind === 'pistol') {
    // Fast kydex holster zip draw + crisp steel safety tick
    addRailScrape(out, sr, 0.012, 0.07, 1750, 4500, 0.4, 225, rng)
    addMechClick(
      out,
      sr,
      {
        startSec: 0.068,
        bodyHz: 580,
        midHz: 2950,
        hiHz: 6750,
        durSec: 0.013,
        amp: 0.62,
        thud: 0.22,
        metalness: 0.54,
        reboundMs: 2.2,
      },
      rng,
    )
  } else {
    // Ballistic firearms: polymer/steel sling shoulder + safety selector click / forend rattle
    const p = kind === 'heavy' ? 0.68 : kind === 'shotgun' ? 0.86 : 1.0
    addMechClick(
      out,
      sr,
      {
        startSec: 0.066,
        bodyHz: 360 * p,
        midHz: 1920 * p,
        hiHz: 4800 * p,
        durSec: 0.017,
        amp: 0.58,
        thud: 0.38,
        metalness: 0.45,
        reboundMs: 2.8,
      },
      rng,
    )
    if (kind === 'shotgun' || kind === 'heavy') {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.132,
          bodyHz: 295 * p,
          midHz: 1540 * p,
          hiHz: 3850 * p,
          durSec: 0.019,
          amp: 0.54,
          thud: 0.44,
          metalness: 0.46,
          reboundMs: 3.4,
        },
        rng,
      )
    }
  }
  return finalizeMono(out, sr, 0.84, 12)
}

export function synthAdsRustle(sr: number, raise: boolean): Float32Array {
  const rng = makeRng(raise ? 0xad51 : 0xad50)
  const len = Math.floor(sr * 0.115)
  const out = new Float32Array(len)
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.004,
      durSec: 0.086,
      f0: raise ? 1750 : 1320,
      f1: raise ? 520 : 360,
      q: 0.92,
      mode: 'bp',
      amp: raise ? 0.44 : 0.34,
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
      bodyHz: 380,
      midHz: 1920,
      hiHz: 4550,
      durSec: 0.011,
      amp: 0.24,
      thud: 0.18,
      metalness: 0.32,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.7, 10)
}

// ============================================================================
// 4. REALISTIC BALLISTIC & MATERIAL IMPACTS (METAL, CONCRETE, SAND, GLASS, ARMOR, FLESH)
// ============================================================================

export function synthImpactMetal(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x3e7a10 + variant * 2897)
  const len = Math.floor(sr * 0.34)
  const out = new Float32Array(len)
  const jit = 0.93 + rng() * 0.14

  // 1. Blinding supersonic bullet-on-steel lead-splatter CRACK + heavy corrugated steel panel punch
  const svf = new SVF()
  const svfHi = new SVF()
  const svfLow = new SVF()
  const svfClang = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.09); i++) {
    const t = i / sr
    const shock = friedlander(t, 0.0014 * jit, 2.3, 0.00004)
    const panelThump = friedlander(t - 0.0006, 0.0095 * jit, 2.4, 0.00024)
    const lowBody =
      svfLow.process(white(rng) * 0.76 + crackle(rng, 2.35) * 0.7, 360 * jit, 0.85, sr, 'lp') *
      Math.exp(-t * 34)
    const smack =
      svf.process(
        crackle(rng, 2.0) * 1.95 + white(rng) * 0.28,
        (6200 * Math.exp(-t * 18) + 1450) * jit,
        0.75,
        sr,
        'bp',
      ) * Math.exp(-t * 62)
    const splatter =
      svfHi.process(crackle(rng, 1.9) * 2.0 + white(rng) * 0.2, 6800 * jit, 0.85, sr, 'hp') *
      Math.exp(-t * 95)
    const gritClang =
      svfClang.process(white(rng) * 0.5 + crackle(rng, 2.4) * 1.25, 1950 * jit, 1.9, sr, 'bp') *
      Math.exp(-t * 42)
    out[i] += softClip(
      shock * 1.28 + panelThump * 1.02 + lowBody * 0.95 + smack * 1.85 + splatter * 1.35 + gritClang * 0.75,
      1.8,
      0.1,
    )
  }

  // 2. Dry tightly damped structural steel plate modes (wide spectrum, crisp metallic bite, ZERO tin-can/cowbell!)
  const f0 = 420 * jit
  addModes(
    out,
    sr,
    0.0008,
    [
      [f0 * 1.0, 0.024, 0.052],
      [f0 * 1.63, 0.028, 0.058],
      [f0 * 2.31, 0.028, 0.058],
      [f0 * 3.14, 0.022, 0.052],
      [f0 * 4.42, 0.017, 0.048],
      [f0 * 6.28, 0.013, 0.044],
      [f0 * 8.95, 0.009, 0.036],
      [f0 * 12.6, 0.006, 0.026],
    ],
    rng,
    0.04,
  )

  // Real tumbling deformed-lead ricochet zing on variant 2 (zero cartoon western sine!)
  if (variant === 2) {
    addRealRicochet(out, sr, 0.008, 0.22, 4150 * jit, 1080 * jit, 0.34, rng)
  }

  for (let i = 0; i < len; i++) out[i] = softClip(out[i], 1.35)
  return finalizeMono(out, sr, 0.95, 16)
}

export function synthImpactConcrete(sr: number, variant: number): Float32Array {
  const rng = makeRng(0xc09c00 + variant * 3191)
  const len = Math.floor(sr * 0.38)
  const out = new Float32Array(len)
  const jit = 0.93 + rng() * 0.14

  // 1. Solid masonry slab THUD-CRACK (heavy low-mid stone punch + sharp brittle fracture snap)
  const svfCrack = new SVF()
  const svfRock = new SVF()
  const svfLow = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.075); i++) {
    const t = i / sr
    const thud = friedlander(t, 0.0076 * jit, 2.35, 0.00014)
    const lowStone =
      svfLow.process(white(rng) * 0.78 + crackle(rng, 2.25) * 0.8, 340 * jit, 0.82, sr, 'lp') *
      Math.exp(-t * 30)
    const rockMid =
      svfRock.process(
        white(rng) * 0.56 + crackle(rng, 2.2) * 1.45,
        (920 * Math.exp(-t * 20) + 320) * jit,
        0.85,
        sr,
        'bp',
      ) * Math.exp(-t * 38)
    const crack =
      svfCrack.process(
        crackle(rng, 2.0) * 1.85 + white(rng) * 0.28,
        (4000 * Math.exp(-t * 25) + 860) * jit,
        0.8,
        sr,
        'bp',
      ) * Math.exp(-t * 72)
    out[i] += softClip(thud * 1.22 + lowStone * 1.35 + rockMid * 1.38 + crack * 1.55, 1.75, 0.1)
  }

  // 2. Dry powdery concrete dust puff
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.006,
      durSec: 0.12,
      f0: 2150 * jit,
      f1: 360,
      q: 0.8,
      mode: 'bp',
      amp: 0.36,
      crackleMix: 0.46,
    },
    rng,
  )

  // 3. Cascading concrete masonry chunks & pebbles bouncing onto hard ground
  const numChips = 18 + Math.floor(rng() * 8)
  for (let c = 0; c < numChips; c++) {
    const tChip = 0.018 + Math.pow(rng(), 1.3) * 0.28
    const fChip = (1650 + rng() * 4400) * jit
    const aChip = (0.1 + rng() * 0.18) * Math.max(0.2, 1 - tChip * 2.4)
    addNoiseBurst(
      out,
      sr,
      {
        startSec: tChip,
        durSec: 0.005 + rng() * 0.007,
        f0: fChip,
        f1: fChip * 0.58,
        q: 1.9,
        mode: 'bp',
        amp: aChip,
        attackSec: 0.0002,
        crackleMix: 0.72,
      },
      rng,
    )
  }

  // Realistic gritty grazing concrete ricochet on variant 2 (zero cartoon sine!)
  if (variant === 2) {
    addRealRicochet(out, sr, 0.014, 0.22, 3350 * jit, 920 * jit, 0.26, rng)
  }

  return finalizeMono(out, sr, 0.93, 16)
}

/** Dedicated crisp oblique glancing ricochet whine + surface scrape for shallow grazing hits! */
export function synthImpactRicochet(sr: number, isMetal: boolean, variant: number): Float32Array {
  const rng = makeRng((isMetal ? 0x71c0a0 : 0x71c0b0) + variant * 2713)
  const len = Math.floor(sr * 0.36)
  const out = new Float32Array(len)
  const jit = 0.92 + rng() * 0.16
  const svf = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.045); i++) {
    const t = i / sr
    const snap = friedlander(t, isMetal ? 0.0012 * jit : 0.0022 * jit, 2.2, 0.00005)
    const scrape =
      svf.process(crackle(rng, 2.0) * 1.65 + white(rng) * 0.4, (isMetal ? 5200 : 3200) * jit, 1.1, sr, 'bp') *
      Math.exp(-t * 68)
    out[i] += softClip(snap * 0.95 + scrape * 1.15, 1.4, 0.1)
  }
  addRealRicochet(
    out,
    sr,
    0.004,
    0.26 + rng() * 0.05,
    (isMetal ? 4650 : 3450) * jit,
    (isMetal ? 1180 : 880) * jit,
    isMetal ? 0.56 : 0.44,
    rng,
  )
  for (let i = 0; i < len; i++) out[i] = softClip(out[i], 1.25)
  return finalizeMono(out, sr, 0.9, 16)
}

export function synthImpactSand(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x5a9d00 + variant * 2411)
  const len = Math.floor(sr * 0.32)
  const out = new Float32Array(len)
  const jit = 0.93 + rng() * 0.14

  const svfEarth = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.065); i++) {
    const t = i / sr
    const low =
      svfEarth.process(white(rng) * 0.78 + crackle(rng, 2.3) * 0.65, 220 * jit, 0.8, sr, 'lp') *
      Math.exp(-t * 28)
    out[i] += softClip(friedlander(t, 0.0105 * jit, 2.4, 0.00028) * 1.1 + low * 0.85, 1.45, 0.08)
  }
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.003,
      durSec: 0.15,
      f0: 1450 * jit,
      f1: 210,
      q: 0.75,
      mode: 'lp',
      amp: 0.68,
      attackSec: 0.003,
      decayPow: 1.95,
      crackleMix: 0.42,
    },
    rng,
  )
  // Coarse desert grit & pebbles raining back down onto sand
  for (let g = 0; g < 18; g++) {
    const tg = 0.02 + Math.pow(rng(), 1.25) * 0.22
    addNoiseBurst(
      out,
      sr,
      {
        startSec: tg,
        durSec: 0.007 + rng() * 0.009,
        f0: (1900 + rng() * 3400) * jit,
        f1: 680,
        q: 1.6,
        mode: 'bp',
        amp: 0.1 + rng() * 0.12,
        crackleMix: 0.68,
      },
      rng,
    )
  }

  return finalizeMono(out, sr, 0.91, 16)
}

/** Realistic tempered glass impact & cascading crystal shard shatter */
export function synthImpactGlass(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x61a550 + variant * 3109)
  const len = Math.floor(sr * 0.44)
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  // 1. Instant razor crystalline glass-pane crack
  const svfCrack = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.032); i++) {
    const t = i / sr
    const shock = friedlander(t, 0.0011 * jit, 2.5, 0.00004)
    const crack =
      svfCrack.process(crackle(rng, 1.9) * 1.95 + white(rng) * 0.25, 6800 * jit, 0.85, sr, 'hp') *
      Math.exp(-t * 95)
    out[i] += softClip(shock * 0.95 + crack * 1.35, 1.5, 0.05)
  }

  // 2. Dense cascading crystalline glass shards (44 tiny Hertzian glass tinkles 3.2 - 14 kHz!)
  for (let s = 0; s < 44; s++) {
    const ts = 0.0015 + Math.pow(rng(), 1.65) * 0.34
    const fBase = (3400 + rng() * 7600) * jit
    const dec = 0.006 + rng() * 0.016
    const a = (0.065 + rng() * 0.13) * Math.max(0.22, 1 - ts * 2.1)
    addModes(
      out,
      sr,
      ts,
      [
        [fBase, dec, a],
        [Math.min(sr * 0.42, fBase * 1.57), dec * 0.72, a * 0.76],
      ],
      rng,
      0.04,
    )
    if (s % 2 === 0) {
      addNoiseBurst(
        out,
        sr,
        {
          startSec: ts,
          durSec: 0.004 + rng() * 0.005,
          f0: fBase * 1.15,
          f1: fBase * 0.7,
          q: 2.2,
          mode: 'bp',
          amp: a * 1.15,
          attackSec: 0.00015,
          crackleMix: 0.75,
        },
        rng,
      )
    }
  }

  return finalizeMono(out, sr, 0.9, 20)
}

/** Heavy composite Level IV Kevlar/ceramic SAPI plate strike THOCK & violent brittle ceramic slab SHATTER */
export function synthImpactArmor(sr: number, broken: boolean, variant: number): Float32Array {
  const rng = makeRng((broken ? 0xa2b00 : 0xa2a00) + variant * 1993)
  const len = Math.floor(sr * (broken ? 0.38 : 0.19))
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  // 1. Heavy dense trauma-plate THOCK-SMACK (broadband composite punch + hard ceramic crack, ZERO drum sine!)
  const svfCrack = new SVF()
  const svfBody = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.052); i++) {
    const t = i / sr
    const thock = friedlander(t, (broken ? 0.0072 : 0.0052) * jit, 2.35, 0.00007)
    const trauma =
      svfBody.process(white(rng) * 0.72 + crackle(rng, 2.3) * 0.85, 320 * jit, 0.85, sr, 'lp') *
      Math.exp(-t * 32) *
      (broken ? 1.1 : 0.9)
    const surfaceCrack =
      svfCrack.process(
        crackle(rng, 2.0) * 1.85 + white(rng) * 0.28,
        (3500 * Math.exp(-t * 24) + 740) * jit,
        0.9,
        sr,
        'bp',
      ) * Math.exp(-t * 68)
    out[i] += softClip(thock * 1.38 + trauma + surfaceCrack * 1.32, 1.62, 0.1)
  }
  addMechClick(
    out,
    sr,
    {
      startSec: 0.001,
      bodyHz: 280 * jit,
      midHz: 1420 * jit,
      hiHz: 3750 * jit,
      durSec: 0.024,
      amp: 0.88,
      thud: 0.68,
      metalness: 0.34,
      reboundMs: 3.2,
    },
    rng,
  )

  if (broken) {
    // Catastrophic Level IV SAPI ceramic plate CRUSH & explosive brittle porcelain slab SHATTER!
    addBoneFracture(out, sr, 0.002, 12, 0.065, 0.72, rng)
    for (let s = 0; s < 24; s++) {
      const tShard = 0.004 + Math.pow(rng(), 1.5) * 0.24
      const fShard = (2200 + rng() * 5400) * jit
      const amp = (0.14 + rng() * 0.22) * Math.max(0.2, 1 - tShard * 2.9)
      addNoiseBurst(
        out,
        sr,
        {
          startSec: tShard,
          durSec: 0.005 + rng() * 0.008,
          f0: fShard,
          f1: fShard * 0.55,
          q: 2.0,
          mode: 'bp',
          amp,
          attackSec: 0.0002,
          decayPow: 2.4,
          crackleMix: 0.8,
          cracklePow: 2.15,
        },
        rng,
      )
      if (s < 10) {
        addModes(out, sr, tShard, [[fShard * 0.95, 0.008, amp * 0.26]], rng, 0.04)
      }
    }
    // Heavy trauma backing-plate dull metallic clunk
    addMechClick(
      out,
      sr,
      {
        startSec: 0.012,
        bodyHz: 340 * jit,
        midHz: 1120 * jit,
        hiHz: 2850 * jit,
        durSec: 0.03,
        amp: 0.66,
        thud: 0.6,
        metalness: 0.42,
      },
      rng,
    )
  }

  return finalizeMono(out, sr, 0.94, 18)
}

/** Visceral ballistic flesh, cranial fracture, vital thoracic kill, and hydraulic dismemberment impacts */
export function synthImpactFlesh(
  sr: number,
  kind: 'hit' | 'headshot' | 'headPop' | 'vital' | 'sever',
  variant: number,
): Float32Array {
  const rng = makeRng(kind.charCodeAt(0) * 5113 + kind.length * 919 + variant * 1777)
  const heavy = kind === 'headPop' || kind === 'sever'
  const len = Math.floor(sr * (heavy ? 0.34 : 0.22))
  const out = new Float32Array(len)
  const jit = 0.93 + rng() * 0.14

  // 1. Visceral ballistic meat slap & dense hydrostatic tissue punch (ZERO drum-head sine!)
  const svfMeat = new SVF()
  const svfSlap = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.075); i++) {
    const t = i / sr
    const thud =
      friedlander(t, (kind === 'hit' ? 0.0088 : 0.0074) * jit, 2.35, 0.00016) * (heavy ? 1.35 : 1.12)
    const meatBody =
      svfMeat.process(
        white(rng) * 0.72 + crackle(rng, 2.35) * 0.85,
        (320 * Math.exp(-t * 24) + 120) * jit,
        0.85,
        sr,
        'lp',
      ) *
      (t < 0.0008 ? t / 0.0008 : 1) *
      Math.exp(-t * 28) *
      (kind === 'vital' ? 1.15 : 0.9)
    // Unmistakable wet skin/muscle entry slap (500 - 2400 Hz!)
    const slap =
      svfSlap.process(
        white(rng) * 0.48 + crackle(rng, 2.15) * 1.55,
        (2200 * Math.exp(-t * 32) + 480) * jit,
        0.88,
        sr,
        'bp',
      ) * Math.exp(-t * 50)
    out[i] += softClip(thud + meatBody + slap * 1.48, 1.58, 0.12)
  }

  // Tight organic wet tissue entry squelch
  addWetSplatter(out, sr, 0.003, 0.052, kind === 'hit' ? 7 : 10, kind === 'hit' ? 0.42 : 0.48, rng)

  if (kind === 'headshot') {
    // Unmistakable crisp dry cranium bone CRACK!
    addBoneFracture(out, sr, 0.0015, 8, 0.028, 0.85, rng)
    addWetSplatter(out, sr, 0.007, 0.085, 12, 0.45, rng)
  } else if (kind === 'vital') {
    // Deep sternum/rib snap + thoracic hydro-shock
    addBoneFracture(out, sr, 0.002, 6, 0.024, 0.68, rng)
    addWetSplatter(out, sr, 0.007, 0.08, 10, 0.42, rng)
  } else if (heavy) {
    // Catastrophic cranial pop or ballistic limb dismemberment: violent bone shatter + hydraulic tear + rich wet arterial splatter!
    addBoneFracture(out, sr, 0.001, kind === 'headPop' ? 14 : 11, 0.056, 0.94, rng)
    addWetSplatter(out, sr, 0.005, 0.22, kind === 'headPop' ? 30 : 24, 0.68, rng)
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.008,
        durSec: 0.2,
        f0: 2150 * jit,
        f1: 320,
        q: 1.05,
        mode: 'bp',
        amp: 0.5,
        attackSec: 0.006,
        decayPow: 1.85,
        crackleMix: 0.56,
      },
      rng,
    )
  }

  return finalizeMono(out, sr, 0.94, 14)
}

export function synthImpactThermal(sr: number, variant: number): Float32Array {
  const rng = makeRng(0x74e00 + variant * 1871)
  const len = Math.floor(sr * 0.32)
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  // Flash-steam contact thump + sizzling molten char
  for (let i = 0; i < Math.floor(sr * 0.035); i++) {
    out[i] += friedlander(i / sr, 0.0052 * jit, 2.4, 0.00012) * 0.85
  }
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0,
      durSec: 0.038,
      f0: 5200 * jit,
      f1: 1250,
      q: 1.05,
      mode: 'bp',
      amp: 0.72,
      attackSec: 0.0004,
      crackleMix: 0.74,
      cracklePow: 2.2,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.008,
      durSec: 0.27,
      f0: 5800 * jit,
      f1: 1650,
      q: 0.82,
      mode: 'bp',
      amp: 0.48,
      attackSec: 0.006,
      decayPow: 1.7,
      crackleMix: 0.56,
      cracklePow: 2.8,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    { startSec: 0.004, durSec: 0.16, f0: 640 * jit, f1: 170, q: 1.15, mode: 'bp', amp: 0.34 },
    rng,
  )
  return finalizeMono(out, sr, 0.9, 16)
}

// ============================================================================
// 5. SUPERSONIC BULLET WHIZ, CASINGS, TRUE-STEREO EXPLOSIONS, FOOTSTEPS & FOLEY
// ============================================================================

/** Terrifying authentic supersonic near-miss bullet N-wave CRACK + broadband aerodynamic Doppler RIP! */
export function synthBulletWhiz(sr: number, variant: number): StereoData {
  const rng = makeRng(0xb011e7 + variant * 2713)
  const len = Math.floor(sr * 0.2)
  const L = new Float32Array(len)
  const R = new Float32Array(len)
  const jit = 0.93 + rng() * 0.14
  const dir = variant % 2 === 0 ? 1 : -1

  // 1. Ear-splitting supersonic ballistic bow-shock N-wave CRACK (0 - 16ms)
  const svfCrack = new SVF()
  const svfAir = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.028); i++) {
    const t = i / sr
    const nWave = friedlander(t, 0.0011 * jit, 2.25, 0.00004)
    const crack =
      svfCrack.process(
        crackle(rng, 2.0) * 1.9 + white(rng) * 0.22,
        (5800 * Math.exp(-t * 60) + 1400) * jit,
        0.78,
        sr,
        'bp',
      ) * Math.exp(-t * 145)
    const whip = svfAir.process(crackle(rng, 1.95) * 1.85, 8600 * jit, 0.85, sr, 'hp') * Math.exp(-t * 195)
    const s = softClip(nWave * 1.25 + crack * 1.7 + whip * 0.85, 1.8, 0.1)
    L[i] += s
    R[i] += s * 0.96
  }

  // 2. Fast broadband aerodynamic Doppler vortex RIP (wide Q = 1.35 -> organic tearing air, ZERO squeaky whistle!)
  const svfL = new SVF()
  const svfR = new SVF()
  const zipStart = Math.floor(sr * 0.004)
  const zipLen = Math.max(1, len - zipStart)
  for (let i = zipStart; i < len; i++) {
    const u = (i - zipStart) / zipLen
    const f = 4400 * Math.pow(0.11, Math.pow(u, 0.62)) * jit
    const env = Math.sin(Math.min(1, u * 8) * (Math.PI / 2)) * Math.pow(1 - u, 1.85)
    const rawL = white(rng) * 0.68 + crackle(rng, 2.55) * 0.65
    const rawR = white(rng) * 0.68 + crackle(rng, 2.55) * 0.65
    const pan = dir * (0.42 - u * 0.84)
    const gL = Math.sqrt(0.5 * (1 - pan))
    const gR = Math.sqrt(0.5 * (1 + pan))
    L[i] += svfL.process(rawL, f, 1.35, sr, 'bp') * env * 0.72 * gL
    R[i] += svfR.process(rawR, f * 1.03, 1.35, sr, 'bp') * env * 0.72 * gR
  }

  return finalizeStereo(L, R, sr, 0.95, 14)
}

/** Realistic physical multi-bounce hollow brass shell casings & 12ga polymer hulls */
export function synthCasing(
  sr: number,
  kind: 'rifle' | 'heavy' | 'shotgun' | 'pistol',
  surface: 'concrete' | 'sand',
  variant: number,
): Float32Array {
  const rng = makeRng((kind.charCodeAt(0) * 6007 + surface.charCodeAt(0) * 977 + variant * 1361) >>> 0)
  const hard = surface === 'concrete'
  const len = Math.floor(sr * (hard ? 0.19 : 0.09))
  const out = new Float32Array(len)
  const jit = 0.94 + rng() * 0.12

  if (kind === 'shotgun') {
    // Hollow plastic polymer 12ga hull tumbling on concrete (`klak-tok-tok` + faint brass head tick)
    const bounces = hard
      ? [
          [0.001, 1.0],
          [0.044 + rng() * 0.012, 0.62],
          [0.078 + rng() * 0.014, 0.38],
          [0.104 + rng() * 0.012, 0.22],
        ]
      : [
          [0.001, 0.85],
          [0.036 + rng() * 0.01, 0.34],
        ]
    for (const [tb, a] of bounces) {
      const p = jit * (0.96 + rng() * 0.08)
      addMechClick(
        out,
        sr,
        {
          startSec: tb,
          bodyHz: 420 * p,
          midHz: 1380 * p,
          hiHz: 3850 * p,
          durSec: hard ? 0.015 : 0.012,
          amp: 0.72 * a,
          thud: 0.36,
          metalness: hard ? 0.28 : 0.1,
        },
        rng,
      )
      if (hard) {
        addModes(
          out,
          sr,
          tb,
          [
            [6200 * p, 0.009, 0.12 * a],
            [9400 * p, 0.006, 0.08 * a],
          ],
          rng,
          0.03,
        )
      }
    }
    if (!hard) {
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.001,
          durSec: 0.045,
          f0: 2100,
          f1: 580,
          q: 0.9,
          mode: 'bp',
          amp: 0.34,
          crackleMix: 0.52,
        },
        rng,
      )
    }
    return finalizeMono(out, sr, 0.88, 10)
  }

  // Hollow thin-walled brass cartridge cases with genuine gravitational bounce acceleration!
  const heavy = kind === 'heavy'
  const pistol = kind === 'pistol'
  const base = (heavy ? 0.6 : pistol ? 1.32 : 1.0) * jit
  const dec = (heavy ? 1.45 : pistol ? 0.82 : 1.0) * (hard ? 1.0 : 0.32)
  const bounces = hard
    ? [
        [0.001, 1.0],
        [0.042 + rng() * 0.015, 0.68],
        [0.074 + rng() * 0.016, 0.45],
        [0.098 + rng() * 0.015, 0.28],
        [0.118 + rng() * 0.012, 0.16],
      ]
    : [
        [0.001, 0.8],
        [0.032 + rng() * 0.01, 0.32],
      ]

  for (const [tb, a] of bounces) {
    const bp = base * (0.97 + rng() * 0.06)
    addMechClick(
      out,
      sr,
      {
        startSec: tb,
        bodyHz: 1450 * bp,
        midHz: 4650 * bp,
        hiHz: Math.min(sr * 0.4, 9200 * bp),
        durSec: 0.01,
        amp: 0.62 * a,
        thud: 0.08,
        metalness: 0.62,
      },
      rng,
    )
    // True hollow brass cylinder ring modes (crisp 14-28ms metallic brass tink — bright, glassy, zero church bell!)
    const f1 = Math.min(sr * 0.41, 4850 * bp)
    const f2 = Math.min(sr * 0.42, 7420 * bp)
    const f3 = Math.min(sr * 0.43, 10680 * bp)
    const f4 = Math.min(sr * 0.44, 13850 * bp)
    addModes(
      out,
      sr,
      tb,
      [
        [f1, 0.022 * dec, (hard ? 0.28 : 0.11) * a],
        [f2, 0.017 * dec, (hard ? 0.26 : 0.09) * a],
        [f3, 0.012 * dec, (hard ? 0.2 : 0.05) * a],
        [f4, 0.008 * dec, (hard ? 0.14 : 0.03) * a],
      ],
      rng,
      0.025,
    )
  }
  if (!hard) {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.001, durSec: 0.042, f0: 2500, f1: 720, q: 0.95, mode: 'bp', amp: 0.36, crackleMix: 0.56 },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.88, 10)
}

/** Realistic M67 Composition-B Frag Grenade Detonation (TRUE STEREO!): blinding HE crack + broadband sub concussion + stereo shrapnel + raining desert debris */
export function synthExplosion(sr: number, variant: number): StereoData {
  const rng = makeRng(0xe89105 + variant * 4999)
  const len = Math.floor(sr * 2.15)
  const dry = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.96 + rng() * 0.08

  const svfCrack = new SVF()
  const svfAirWhip = new SVF()
  const svfBlast = new SVF()
  const svfSub = new SVF()
  const coreLen = Math.floor(sr * 0.85)
  for (let i = 0; i < coreLen; i++) {
    const t = i / sr
    // 1. Instantaneous air-splitting Composition-B supersonic detonation shock front (ZERO 808 sine!)
    const heCrack = friedlander(t, 0.003 * jit, 1.85, 0.00004)
    const pressureWave = friedlander(t - 0.0014, 0.044 * jit, 1.8, 0.00055)
    // 2. Earth-shaking broadband 28-115 Hz chest concussion wave
    const sub =
      svfSub.process(white(rng) * 0.82 + crackle(rng, 2.2) * 0.72, 108 * jit, 0.82, sr, 'lp') *
      (t < 0.003 ? t / 0.003 : 1) *
      Math.exp(-t * 4.2)
    // 3. Blinding high-frequency HE shockwave CRACK (1.8 - 13 kHz!)
    const crack =
      svfCrack.process(
        crackle(rng, 2.0) * 1.9 + white(rng) * 0.28,
        (5800 * Math.exp(-t * 13) + 740) * jit,
        0.65,
        sr,
        'bp',
      ) * Math.exp(-t * 28)
    const airWhip =
      svfAirWhip.process(crackle(rng, 1.95) * 1.95 + white(rng) * 0.22, 7200 * jit, 0.8, sr, 'hp') *
      Math.exp(-t * 48)
    // 4. Violent expanding fireball & overpressure roar
    const blast =
      svfBlast.process(
        white(rng) * 0.48 + crackle(rng, 2.6) * 1.44,
        (3100 * Math.exp(-t * 4.4) + 105) * jit,
        0.62,
        sr,
        'lp',
      ) *
      (t < 0.0018 ? t / 0.0018 : 1) *
      Math.exp(-t * 4.6)

    dry[i] += softClip(
      heCrack * 1.38 + pressureWave * 1.2 + sub * 1.15 + crack * 2.45 + airWhip * 1.4 + blast * 1.22,
      1.95,
      0.16,
    )
  }

  // Wide stereo ripping supersonic steel shrapnel & Mach shock crackle (6ms - 380ms)
  addSupersonicCrackle(
    latL,
    sr,
    {
      startSec: 0.005,
      durSec: 0.34,
      rateHz: 660,
      amp: 0.62,
      widthMsMin: 0.07,
      widthMsMax: 0.42,
      decayPow: 1.75,
      fHigh: 8800,
      fLow: 980,
    },
    rng,
  )
  addSupersonicCrackle(
    latR,
    sr,
    {
      startSec: 0.007,
      durSec: 0.36,
      rateHz: 640,
      amp: 0.62,
      widthMsMin: 0.07,
      widthMsMax: 0.44,
      decayPow: 1.75,
      fHigh: 8600,
      fLow: 940,
    },
    rng,
  )

  // Rolling true-stereo desert canyon explosion thunder (0.08s - 2.05s)
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.085,
      durSec: 1.75,
      f0: 1350 * jit,
      f1: 72,
      q: 0.64,
      mode: 'lp',
      amp: 0.48,
      attackSec: 0.032,
      decayPow: 1.9,
      crackleMix: 0.54,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.105,
      durSec: 1.8,
      f0: 1280 * jit,
      f1: 68,
      q: 0.64,
      mode: 'lp',
      amp: 0.48,
      attackSec: 0.036,
      decayPow: 1.9,
      crackleMix: 0.54,
    },
    rng,
  )

  // Crisp stereo raining blast debris, concrete chunks, and desert gravel pattering down around the crater!
  for (let d = 0; d < 44; d++) {
    const td = 0.18 + Math.pow(rng(), 1.18) * 1.55
    const amp = (0.045 + rng() * 0.115) * Math.max(0.18, 1 - td * 0.48)
    const ch = rng() < 0.5 ? tailL : tailR
    const other = ch === tailL ? tailR : tailL
    const f0 = 1650 + rng() * 4800
    const dur = 0.009 + rng() * 0.018
    addNoiseBurst(
      ch,
      sr,
      {
        startSec: td,
        durSec: dur,
        f0,
        f1: 480,
        q: 1.5,
        mode: 'bp',
        amp,
        attackSec: 0.0004,
        crackleMix: 0.66,
      },
      rng,
    )
    addNoiseBurst(
      other,
      sr,
      {
        startSec: td + 0.0005,
        durSec: dur,
        f0: f0 * 0.96,
        f1: 460,
        q: 1.4,
        mode: 'bp',
        amp: amp * 0.38,
        attackSec: 0.0004,
        crackleMix: 0.6,
      },
      rng,
    )
  }

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      lateralL: latL,
      lateralR: latR,
      tailL,
      tailR,
      earlyGain: 0.24,
      groundGain: 0.22,
      wallGain: 0.28,
      width: 1.1,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.25)
    R[i] = softClip(R[i], 1.25)
  }
  return finalizeStereo(L, R, sr, 0.97, 65)
}

/** Realistic heel-to-toe surface-aware tactical combat boot footsteps (concrete, granular desert sand, corrugated steel deck) */
export function synthFootstep(
  sr: number,
  surface: 'concrete' | 'sand' | 'metal',
  heavy: boolean,
  variant: number,
): Float32Array {
  const rng = makeRng((surface.charCodeAt(0) * 4441 + (heavy ? 777 : 333) + variant * 1237) >>> 0)
  const len = Math.floor(sr * (surface === 'sand' ? 0.165 : 0.135))
  const out = new Float32Array(len)
  const jit = 0.93 + rng() * 0.14
  const w = heavy ? 0.78 : 1.0

  if (surface === 'concrete') {
    // Solid Vibram rubber-sole heel strike THUMP + crisp dry concrete grit + toe-off roll (+36ms)
    const svfSole = new SVF()
    for (let i = 0; i < Math.floor(sr * 0.042); i++) {
      const t = i / sr
      const low =
        svfSole.process(white(rng) * 0.75 + crackle(rng, 2.4) * 0.5, 220 * w * jit, 0.8, sr, 'lp') *
        Math.exp(-t * 42)
      out[i] += friedlander(t, 0.0072 / w, 2.6, 0.0004) * (heavy ? 1.05 : 0.82) + low * (heavy ? 0.65 : 0.5)
    }
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.001,
        durSec: 0.036,
        f0: 2350 * jit,
        f1: 420,
        q: 1.1,
        mode: 'bp',
        amp: 0.62,
        crackleMix: 0.44,
      },
      rng,
    )
    for (let i = Math.floor(sr * 0.034); i < Math.floor(sr * 0.068); i++) {
      const t = (i - Math.floor(sr * 0.034)) / sr
      out[i] += friedlander(t, 0.006 / w, 2.8, 0.0006) * 0.36
    }
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.034,
        durSec: 0.042,
        f0: 1750 * jit,
        f1: 350,
        q: 1.05,
        mode: 'bp',
        amp: 0.42,
        crackleMix: 0.42,
      },
      rng,
    )
  } else if (surface === 'metal') {
    // Heavy hollow corrugated steel shipping-container deck stomp
    const svfDeck = new SVF()
    for (let i = 0; i < Math.floor(sr * 0.048); i++) {
      const t = i / sr
      const low =
        svfDeck.process(white(rng) * 0.8 + crackle(rng, 2.3) * 0.6, 210 * w * jit, 0.8, sr, 'lp') *
        Math.exp(-t * 32)
      out[i] += friedlander(t, 0.0092 / w, 2.4, 0.00038) * 1.05 + low * 0.68
    }
    addMechClick(
      out,
      sr,
      {
        startSec: 0.002,
        bodyHz: 185 * jit * w,
        midHz: 680 * jit,
        hiHz: 2150 * jit,
        durSec: 0.03,
        amp: 0.66,
        thud: 0.62,
        metalness: 0.4,
      },
      rng,
    )
    addModes(
      out,
      sr,
      0.002,
      [
        [158 * jit * w, 0.036, 0.12],
        [312 * jit * w, 0.026, 0.08],
      ],
      rng,
      0.03,
    )
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.026, durSec: 0.038, f0: 1750 * jit, f1: 400, q: 1.1, mode: 'bp', amp: 0.36 },
      rng,
    )
  } else {
    // Grounded desert sand/gravel boot step: soft low-end weight compression THUD + organic granular pebble crunch!
    const svfSand = new SVF()
    for (let i = 0; i < Math.floor(sr * 0.056); i++) {
      const t = i / sr
      const low =
        svfSand.process(white(rng) * 0.78 + crackle(rng, 2.4) * 0.55, 190 * w * jit, 0.8, sr, 'lp') *
        Math.exp(-t * 28)
      out[i] += friedlander(t, 0.012 / w, 2.4, 0.0012) * (heavy ? 0.96 : 0.78) + low * (heavy ? 0.68 : 0.52)
    }
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.003,
        durSec: 0.11,
        f0: 1720 * jit,
        f1: 320,
        q: 0.82,
        mode: 'bp',
        amp: 0.58,
        attackSec: 0.009,
        decayPow: 1.75,
        crackleMix: 0.46,
        cracklePow: 2.8,
      },
      rng,
    )
    for (let g = 0; g < 28; g++) {
      const u = g / 28
      const tg = 0.006 + u * 0.095 + (rng() - 0.5) * 0.006
      const rollEnv = Math.sin(u * Math.PI)
      addNoiseBurst(
        out,
        sr,
        {
          startSec: Math.max(0.002, tg),
          durSec: 0.005 + rng() * 0.006,
          f0: (1450 + rng() * 2400) * jit,
          f1: 620,
          q: 1.75,
          mode: 'bp',
          amp: (0.1 + rng() * 0.12) * (0.4 + 0.6 * rollEnv),
          attackSec: 0.0002,
          crackleMix: 0.72,
        },
        rng,
      )
    }
  }

  return finalizeMono(out, sr, 0.9, 12)
}

/** Heavy cast-iron M67 frag grenade floor bounce (dull dense iron clunk-tumble + natural settle tap!) */
export function synthGrenadeBounce(sr: number, surface: 'concrete' | 'sand', variant: number): Float32Array {
  const rng = makeRng(0x67e9b + surface.charCodeAt(0) * 419 + variant * 1117)
  const hard = surface === 'concrete'
  const len = Math.floor(sr * (hard ? 0.16 : 0.12))
  const out = new Float32Array(len)
  const jit = 0.93 + rng() * 0.14

  for (let i = 0; i < Math.floor(sr * 0.028); i++) {
    const t = i / sr
    out[i] += friedlander(t, 0.0058 * jit, 2.55, 0.00018) * (hard ? 0.98 : 0.82)
  }
  addMechClick(
    out,
    sr,
    {
      startSec: 0.001,
      bodyHz: (hard ? 340 : 250) * jit,
      midHz: (hard ? 1120 : 740) * jit,
      hiHz: (hard ? 2750 : 1620) * jit,
      durSec: hard ? 0.02 : 0.015,
      amp: hard ? 0.78 : 0.5,
      thud: 0.62,
      metalness: hard ? 0.44 : 0.16,
      reboundMs: hard ? 3.8 : 0,
    },
    rng,
  )
  if (hard) {
    // Dull cast-iron shell body resonance (very short 16ms) + small secondary spoon rattle
    addModes(
      out,
      sr,
      0.001,
      [
        [920 * jit, 0.016, 0.12],
        [1740 * jit, 0.011, 0.09],
      ],
      rng,
      0.04,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.052 + rng() * 0.018,
        bodyHz: 420 * jit,
        midHz: 1450 * jit,
        hiHz: 3450 * jit,
        durSec: 0.013,
        amp: 0.34,
        thud: 0.25,
        metalness: 0.46,
      },
      rng,
    )
  } else {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.001, durSec: 0.055, f0: 1350, f1: 320, q: 0.9, mode: 'bp', amp: 0.42, crackleMix: 0.5 },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.88, 12)
}

/** Dry metallic grenade pull-ring scrape -> crisp cotter-pin SNAP -> spring-loaded safety spoon fly-off PING-TIK! */
export function synthGrenadePin(sr: number): Float32Array {
  const rng = makeRng(0x67e911)
  const len = Math.floor(sr * 0.22)
  const out = new Float32Array(len)
  // Ring twisting + cotter pin pulling free of fuse tunnel
  addRailScrape(out, sr, 0.004, 0.04, 2900, 6400, 0.44, 260, rng)
  addMechClick(
    out,
    sr,
    {
      startSec: 0.042,
      bodyHz: 860,
      midHz: 3550,
      hiHz: 7400,
      durSec: 0.013,
      amp: 0.72,
      thud: 0.14,
      metalness: 0.62,
      reboundMs: 2.5,
    },
    rng,
  )
  // Spring-loaded sheet-steel safety spoon flying off (~105ms) with brief crisp spring ping!
  addMechClick(
    out,
    sr,
    {
      startSec: 0.104,
      bodyHz: 720,
      midHz: 2650,
      hiHz: 5900,
      durSec: 0.017,
      amp: 0.64,
      thud: 0.18,
      metalness: 0.64,
    },
    rng,
  )
  addModes(
    out,
    sr,
    0.105,
    [
      [3420, 0.024, 0.14],
      [5680, 0.017, 0.11],
    ],
    rng,
    0.03,
  )
  return finalizeMono(out, sr, 0.88, 12)
}

/** Ragdoll body collapse thud: heavy torso weight + plate-carrier/gear flop + ground scuff */
export function synthBodyThud(sr: number, surface: 'concrete' | 'sand', variant: number): Float32Array {
  const rng = makeRng(0xb0d700 + surface.charCodeAt(0) * 313 + variant * 1609)
  const len = Math.floor(sr * 0.3)
  const out = new Float32Array(len)
  const jit = 0.88 + (variant % 4) * 0.065 + (rng() - 0.5) * 0.05

  const svfLow = new SVF()
  for (let i = 0; i < Math.floor(sr * 0.09); i++) {
    const t = i / sr
    const low =
      svfLow.process(white(rng) * 0.78 + crackle(rng, 2.35) * 0.6, 145 * jit, 0.8, sr, 'lp') *
      Math.exp(-t * 20)
    out[i] += softClip(friedlander(t, 0.019 * jit, 2.25, 0.001) * 1.18 + low * 0.72, 1.38, 0.1)
  }
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.004,
      durSec: 0.17,
      f0: surface === 'concrete' ? 1200 * jit : 1550 * jit,
      f1: 170,
      q: 0.75,
      mode: 'lp',
      amp: 0.6,
      attackSec: 0.006,
      decayPow: 1.8,
      crackleMix: surface === 'sand' ? 0.52 : 0.28,
    },
    rng,
  )
  addMechClick(
    out,
    sr,
    {
      startSec: 0.016,
      bodyHz: 310 * jit,
      midHz: 1220 * jit,
      hiHz: 2850 * jit,
      durSec: 0.018,
      amp: 0.34,
      thud: 0.34,
      metalness: 0.28,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.89, 16)
}

/**
 * Multi-layered surface-aware 3D ragdoll wall/floor slam, head/helmet knock, and secondary limb slap.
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
    const len = Math.floor(sr * (surface === 'metal' ? 0.36 : 0.3))
    const out = new Float32Array(len)
    const svfLow = new SVF()
    for (let i = 0; i < Math.floor(sr * 0.09); i++) {
      const t = i / sr
      const low =
        svfLow.process(white(rng) * 0.78 + crackle(rng, 2.35) * 0.6, 155 * jit, 0.8, sr, 'lp') *
        Math.exp(-t * 19)
      out[i] += softClip(friedlander(t, 0.019 * jit, 2.2, 0.0009) * 1.2 + low * 0.76, 1.42, 0.1)
    }
    if (surface === 'metal') {
      addMechClick(
        out,
        sr,
        {
          startSec: 0.002,
          bodyHz: 155 * jit,
          midHz: 620 * jit,
          hiHz: 2050 * jit,
          durSec: 0.048,
          amp: 0.78,
          thud: 0.78,
          metalness: 0.48,
        },
        rng,
      )
      addModes(
        out,
        sr,
        0.002,
        [
          [142 * jit, 0.078, 0.24],
          [268 * jit, 0.058, 0.18],
          [495 * jit, 0.038, 0.11],
        ],
        rng,
        0.03,
      )
      addNoiseBurst(
        out,
        sr,
        { startSec: 0.004, durSec: 0.14, f0: 1850 * jit, f1: 300, q: 1.0, mode: 'bp', amp: 0.38 },
        rng,
      )
    } else if (surface === 'concrete') {
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.002,
          durSec: 0.14,
          f0: 1180 * jit,
          f1: 175,
          q: 0.85,
          mode: 'lp',
          amp: 0.58,
          crackleMix: 0.3,
        },
        rng,
      )
    } else {
      addNoiseBurst(
        out,
        sr,
        {
          startSec: 0.004,
          durSec: 0.19,
          f0: 1550 * jit,
          f1: 195,
          q: 0.75,
          mode: 'lp',
          amp: 0.58,
          attackSec: 0.006,
          decayPow: 1.8,
          crackleMix: 0.52,
        },
        rng,
      )
    }
    addMechClick(
      out,
      sr,
      {
        startSec: 0.017,
        bodyHz: 310 * jit,
        midHz: 1280 * jit,
        hiHz: 3100 * jit,
        durSec: 0.018,
        amp: 0.34,
        thud: 0.34,
        metalness: 0.32,
        reboundMs: 3.2,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.9, 18)
  }

  if (kind === 'head') {
    const len = Math.floor(sr * 0.17)
    const out = new Float32Array(len)
    for (let i = 0; i < Math.floor(sr * 0.036); i++) {
      const t = i / sr
      out[i] += softClip(friedlander(t, 0.0074 * jit, 2.55, 0.00028) * 0.98, 1.35, 0.08)
    }
    const hard = surface !== 'sand'
    addMechClick(
      out,
      sr,
      {
        startSec: 0.001,
        bodyHz: (surface === 'metal' ? 300 : hard ? 235 : 175) * jit,
        midHz: (surface === 'metal' ? 1180 : hard ? 920 : 620) * jit,
        hiHz: (surface === 'metal' ? 2950 : hard ? 2200 : 1450) * jit,
        durSec: hard ? 0.022 : 0.016,
        amp: hard ? 0.68 : 0.48,
        thud: 0.52,
        metalness: surface === 'metal' ? 0.42 : 0.18,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.002,
        durSec: 0.085,
        f0: 1520 * jit,
        f1: 320,
        q: 1.0,
        mode: 'bp',
        amp: 0.34,
        crackleMix: surface === 'sand' ? 0.48 : 0.25,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.86, 12)
  }

  const len = Math.floor(sr * 0.145)
  const out = new Float32Array(len)
  for (let i = 0; i < Math.floor(sr * 0.038); i++) {
    const t = i / sr
    out[i] += friedlander(t, 0.009 * jit, 2.65, 0.00045) * 0.82
  }
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.002,
      durSec: 0.088,
      f0: (surface === 'concrete' ? 1420 : surface === 'metal' ? 1680 : 1120) * jit,
      f1: 260,
      q: 0.9,
      mode: 'bp',
      amp: 0.46,
      crackleMix: surface === 'sand' ? 0.46 : 0.24,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.82, 12)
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
function saberCoreVoiceFromTrig(
  sa1: number,
  ca1: number,
  sb1: number,
  cb1: number,
  sub: number,
  drive: number,
  flutter: number,
  brightness = 1,
  subAmt = 0.14,
): number {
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

  const body =
    sub * subAmt +
    (a1 * 0.64 + b1 * 0.54) +
    (a2 * 0.33 + b2 * 0.27) +
    (a3 * 0.17 + b3 * 0.14) * (0.76 + 0.24 * brightness) +
    (a4 * 0.085 + b4 * 0.065 + a5 * 0.048) * brightness

  return fastTanh(body * flutter * drive + 0.035) - TANH_0035
}

function saberCoreVoice(
  phA: number,
  phB: number,
  phSub: number,
  drive: number,
  flutter: number,
  brightness = 1,
  subAmt = 0.14,
): number {
  return saberCoreVoiceFromTrig(
    Math.sin(phA),
    Math.cos(phA),
    Math.sin(phB),
    Math.cos(phB),
    Math.sin(phSub),
    drive,
    flutter,
    brightness,
    subAmt,
  )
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

/** Razor Monoblade / Phantom Katana slash (TRUE STEREO wind-shear + authentic high-carbon steel Tachikaze fuller cut!) */
export function synthBladeSlash(sr: number, isKatana: boolean, variant: number): StereoData {
  const rng = makeRng((isKatana ? 0x4a7a0 : 0xb1ad0) + variant * 1553)
  const len = Math.floor(sr * (isKatana ? 0.26 : 0.3))
  const L = new Float32Array(len)
  const R = new Float32Array(len)
  const jit = 0.95 + rng() * 0.1
  const dir = variant % 2 === 0 ? 1 : -1
  const svfAir = new SVF()
  const svfTachi = new SVF()
  const svfBody = new SVF()
  const hi = isKatana ? 1.28 : 0.94

  for (let i = 0; i < len; i++) {
    const u = i / len
    const env = Math.sin(Math.pow(u, 0.58) * Math.PI)
    const fBody = (950 * Math.pow(0.24, u) + 180) * hi * jit
    const fAir = (3400 * Math.pow(0.18, u) + 460) * hi * jit
    // Authentic katana "Tachikaze" aerodynamic fuller whistle (sharp sweeping narrow wind-edge!)
    const fEdge = (5400 * Math.pow(0.35, u) + 1450) * hi * jit
    const w = white(rng)
    const body = svfBody.process(w, fBody, 1.0, sr, 'bp')
    const air = svfAir.process(w * 0.8 + crackle(rng, 2.7) * 0.45, fAir, 1.5, sr, 'bp')
    const edge = svfTachi.process(w * 0.65 + crackle(rng, 2.4) * 0.75, fEdge, isKatana ? 4.4 : 2.8, sr, 'bp')
    const s = (body * 0.48 + air * 0.76 + edge * (isKatana ? 0.68 : 0.42)) * env
    const pan = dir * (0.38 - u * 0.76)
    L[i] += s * Math.sqrt(0.5 * (1 - pan))
    R[i] += s * Math.sqrt(0.5 * (1 + pan))
  }
  addModes(
    L,
    sr,
    0.016,
    [
      [3520 * hi * jit, 0.042, 0.06],
      [5840 * hi * jit, 0.032, 0.05],
    ],
    rng,
    0.02,
  )
  addModes(
    R,
    sr,
    0.018,
    [
      [3560 * hi * jit, 0.042, 0.06],
      [5910 * hi * jit, 0.032, 0.05],
    ],
    rng,
    0.02,
  )
  return finalizeStereo(L, R, sr, 0.88, 16)
}

/** Bullet deflected off hardened Monoblade / Katana steel (sharp spark SHING + REAL tumbling lead ricochet!) */
export function synthBladeDeflect(sr: number, isKatana: boolean): Float32Array {
  const rng = makeRng(isKatana ? 0x4a7df : 0xb1adf)
  const len = Math.floor(sr * 0.36)
  const out = new Float32Array(len)
  const hi = isKatana ? 1.16 : 0.94

  for (let i = 0; i < Math.floor(sr * 0.018); i++) {
    out[i] += friedlander(i / sr, 0.0012, 2.4, 0.00004) * 1.08
  }
  addMechClick(
    out,
    sr,
    {
      startSec: 0.001,
      bodyHz: 980 * hi,
      midHz: 3350 * hi,
      hiHz: 7200 * hi,
      durSec: 0.017,
      amp: 0.74,
      thud: 0.22,
      metalness: 0.68,
      reboundMs: 2.5,
    },
    rng,
  )
  // Authentic high-carbon steel sword parry inharmonic shimmer modes
  addModes(
    out,
    sr,
    0.001,
    [
      [2460 * hi, 0.11, 0.16],
      [3940 * hi, 0.088, 0.18],
      [6120 * hi, 0.062, 0.14],
      [8860 * hi, 0.038, 0.09],
    ],
    rng,
    0.018,
  )
  // Real tumbling deformed-lead ricochet away from the blade (ZERO cartoon sine glide!)
  addRealRicochet(out, sr, 0.006, 0.25, 4450 * hi, 1120 * hi, 0.36, rng)
  return finalizeMono(out, sr, 0.92, 18)
}

/** Juggernaut Titan Shock Fist punch & Seismic Slam (TRUE STEREO on slam!) */
export function synthBreacher(sr: number, slam: boolean): AudioSampleData {
  const rng = makeRng(slam ? 0xb4eac5 : 0xb4eac1)

  if (!slam) {
    const len = Math.floor(sr * 0.36)
    const out = new Float32Array(len)
    const svfAir = new SVF()
    const svfSub = new SVF()
    addNoiseBurst(
      out,
      sr,
      { startSec: 0, durSec: 0.085, f0: 2600, f1: 540, q: 1.15, mode: 'bp', amp: 0.38, attackSec: 0.007 },
      rng,
    )
    const punchStart = Math.floor(sr * 0.026)
    for (let i = punchStart; i < Math.floor(sr * 0.3); i++) {
      const t = (i - punchStart) / sr
      const punch = friedlander(t, 0.019, 2.1, 0.00035)
      const subBody =
        svfSub.process(white(rng) * 0.8 + crackle(rng, 2.3) * 0.65, 165, 0.8, sr, 'lp') *
        Math.exp(-t * 14) *
        0.92
      const air =
        svfAir.process(
          white(rng) * 0.65 + crackle(rng, 2.2) * 1.1,
          1850 * Math.exp(-t * 14) + 140,
          0.72,
          sr,
          'lp',
        ) * Math.exp(-t * 13)
      out[i] += softClip(punch * 1.28 + subBody + air * 1.1, 1.72, 0.14)
    }
    addMechClick(
      out,
      sr,
      {
        startSec: 0.025,
        bodyHz: 220,
        midHz: 940,
        hiHz: 2650,
        durSec: 0.028,
        amp: 0.68,
        thud: 0.68,
        metalness: 0.44,
        reboundMs: 3.8,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.94, 18)
  }

  // Seismic Slam (TRUE STEREO!): earth-shattering broadband shockwave + concrete slab crack + raining desert boulders!
  const len = Math.floor(sr * 1.12)
  const dry = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const svfSub = new SVF()
  const svfCrack = new SVF()
  const svfAir = new SVF()

  for (let i = 0; i < Math.floor(sr * 0.72); i++) {
    const t = i / sr
    const shock = friedlander(t, 0.034, 1.85, 0.0003)
    const snap = friedlander(t, 0.0038, 2.05, 0.00006)
    const sub =
      svfSub.process(white(rng) * 0.82 + crackle(rng, 2.25) * 0.68, 108, 0.82, sr, 'lp') * Math.exp(-t * 4.8)
    const crack =
      svfCrack.process(
        crackle(rng, 2.0) * 1.9 + white(rng) * 0.28,
        4200 * Math.exp(-t * 13) + 520,
        0.72,
        sr,
        'bp',
      ) * Math.exp(-t * 25)
    const rumble =
      svfAir.process(
        crackle(rng, 2.5) * 1.5 + white(rng) * 0.45,
        2500 * Math.exp(-t * 7.2) + 135,
        0.64,
        sr,
        'lp',
      ) * Math.exp(-t * 6.8)
    dry[i] += softClip(shock * 1.32 + snap * 1.08 + sub * 1.15 + crack * 2.1 + rumble * 1.1, 1.9, 0.14)
  }
  addBoneFracture(dry, sr, 0.002, 12, 0.055, 0.85, rng)
  for (let g = 0; g < 34; g++) {
    const tg = 0.025 + Math.pow(rng(), 1.2) * 0.86
    const ch = rng() < 0.5 ? tailL : tailR
    const other = ch === tailL ? tailR : tailL
    const f0 = 1650 + rng() * 3800
    const amp = 0.18 * Math.max(0.18, 1 - tg * 0.9)
    addNoiseBurst(
      ch,
      sr,
      {
        startSec: tg,
        durSec: 0.012 + rng() * 0.02,
        f0,
        f1: 380,
        q: 1.4,
        mode: 'bp',
        amp,
        attackSec: 0.0004,
        crackleMix: 0.66,
      },
      rng,
    )
    addNoiseBurst(
      other,
      sr,
      {
        startSec: tg + 0.0005,
        durSec: 0.012 + rng() * 0.02,
        f0: f0 * 0.95,
        f1: 360,
        q: 1.3,
        mode: 'bp',
        amp: amp * 0.35,
        attackSec: 0.0004,
        crackleMix: 0.6,
      },
      rng,
    )
  }
  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    { tailL, tailR, earlyGain: 0.24, groundGain: 0.22, wallGain: 0.28, width: 1.15 },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.25)
    R[i] = softClip(R[i], 1.25)
  }
  return finalizeStereo(L, R, sr, 0.96, 40)
}

/**
 * Arc-Soldier High-Voltage Bio-Electric Cast, Impact & Nova (TRUE STEREO on Nova!):
 * Authentic substation arc-flash & close lightning strike physics — staccato micro-second leader snaps
 * with real dynamic crest gaps + deep broadband thermal-expansion thunderclap!
 */
export function synthArc(sr: number, kind: 'cast' | 'impact' | 'nova'): AudioSampleData {
  const rng = makeRng(kind === 'nova' ? 0xa4c99 : kind === 'impact' ? 0xa4c22 : 0xa4c11)
  const isNova = kind === 'nova'
  const dur = isNova ? 1.15 : kind === 'impact' ? 0.54 : 0.34
  const len = Math.floor(sr * dur)
  const dry = new Float32Array(len)
  const latL = isNova ? new Float32Array(len) : undefined
  const latR = isNova ? new Float32Array(len) : undefined
  const svfThunder = new SVF()
  const svfSub = new SVF()
  const svfArc = new SVF()

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = t / dur
    const snap = friedlander(t, isNova ? 0.0055 : kind === 'cast' ? 0.002 : 0.0034, 2.05, 0.00004)
    const boomWave = friedlander(
      t - 0.0018,
      isNova ? 0.034 : kind === 'impact' ? 0.017 : 0.0075,
      2.0,
      0.00035,
    )
    const subNoise =
      svfSub.process(white(rng) * 0.82 + crackle(rng, 2.2) * 0.72, 130, 0.82, sr, 'lp') *
      Math.exp(-t * (isNova ? 3.8 : kind === 'impact' ? 7.6 : 16)) *
      (isNova ? 1.55 : kind === 'impact' ? 0.95 : 0.42)

    // Intermittent high-crest 120Hz nonlinear arc sputter (gated with quiet breathing gaps — NEVER a flat noise wall!)
    const s1 = Math.sin(2 * Math.PI * 120 * t + Math.sin(t * 58) * 0.8)
    const burstGate = Math.pow(Math.max(0, Math.abs(s1) - 0.34) / 0.66, 1.65)
    const arcEnv = (t < 0.0004 ? t / 0.0004 : 1) * Math.pow(1 - u, isNova ? 2.05 : 2.15)
    const arcBuzz =
      svfArc.process(
        crackle(rng, 1.95) * 1.7 + white(rng) * 0.18,
        (kind === 'cast' ? 5600 : 4400) * Math.exp(-t * 4.8) + 920,
        1.05,
        sr,
        'bp',
      ) *
      burstGate *
      arcEnv *
      0.95

    const thunder =
      svfThunder.process(
        white(rng) * 0.56 + crackle(rng, 2.55) * 1.32,
        (isNova ? 1550 : 1320) * Math.exp(-t * (isNova ? 4.4 : 7.5)) + 78,
        0.65,
        sr,
        'lp',
      ) *
      Math.exp(-t * (isNova ? 3.4 : kind === 'impact' ? 6.6 : 15)) *
      (isNova ? 1.48 : kind === 'impact' ? 0.92 : 0.48)

    dry[i] += softClip(
      snap * (isNova ? 1.38 : 1.12) + boomWave * (isNova ? 1.32 : 0.8) + subNoise + arcBuzz + thunder,
      1.8,
      0.08,
    )
  }

  if (isNova && latL && latR) {
    addSupersonicCrackle(
      latL,
      sr,
      {
        startSec: 0.001,
        durSec: 0.55,
        rateHz: 290,
        amp: 0.62,
        widthMsMin: 0.06,
        widthMsMax: 0.25,
        decayPow: 2.1,
        fHigh: 8600,
        fLow: 1200,
      },
      rng,
    )
    addSupersonicCrackle(
      latR,
      sr,
      {
        startSec: 0.002,
        durSec: 0.58,
        rateHz: 280,
        amp: 0.62,
        widthMsMin: 0.06,
        widthMsMax: 0.27,
        decayPow: 2.1,
        fHigh: 8400,
        fLow: 1150,
      },
      rng,
    )
    const [L, R] = stereoizeGunshot(
      dry,
      sr,
      { lateralL: latL, lateralR: latR, earlyGain: 0.24, groundGain: 0.18, wallGain: 0.26, width: 1.2 },
      rng,
    )
    for (let i = 0; i < len; i++) {
      L[i] = softClip(L[i], 1.25)
      R[i] = softClip(R[i], 1.25)
    }
    return finalizeStereo(L, R, sr, 0.95, 36)
  }

  addSupersonicCrackle(
    dry,
    sr,
    {
      startSec: 0.001,
      durSec: kind === 'cast' ? 0.2 : 0.34,
      rateHz: kind === 'cast' ? 340 : 300,
      amp: 0.58,
      widthMsMin: 0.06,
      widthMsMax: 0.23,
      decayPow: 2.15,
      fHigh: 8800,
      fLow: 1300,
    },
    rng,
  )
  return finalizeMono(dry, sr, 0.94, 24)
}

/** Authentic military PRC-152 / Motorola VHF tactical radio squelch + band-limited encrypted comms chirp */
export function synthRadioChirp(
  sr: number,
  kind: 'contact' | 'frag' | 'manDown' | 'flank' | 'suppress' | 'reload',
): Float32Array {
  const rng = makeRng(0x4ad10 + kind.charCodeAt(0) * 97 + kind.length * 31)
  const len = Math.floor(sr * 0.24)
  const out = new Float32Array(len)
  const svf = new SVF()

  // 1. Crisp PTT key-in FM discriminator white-noise squelch kerchunk (0 - 36 ms)
  for (let i = 0; i < Math.floor(sr * 0.038); i++) {
    const t = i / sr
    const env = (t < 0.0018 ? t / 0.0018 : 1) * Math.exp(-t * 58)
    out[i] += softClip(svf.process(white(rng), 1980, 1.35, sr, 'bp') * 1.75, 1.85) * env * 0.7
  }

  // 2. Band-limited Motorola/PRC-152 tactical telemetry confirmation pip
  const notes: readonly [number, number, number][] =
    kind === 'frag' || kind === 'manDown'
      ? [
          [0.028, 0.046, 1340],
          [0.082, 0.046, 980],
        ]
      : kind === 'flank' || kind === 'suppress'
        ? [
            [0.028, 0.044, 1060],
            [0.078, 0.042, 1380],
          ]
        : [[0.03, 0.05, 1180]]

  for (const [startSec, durSec, freq] of notes) {
    const sIdx = Math.floor(startSec * sr)
    const nLen = Math.floor(durSec * sr)
    const bp = new SVF()
    let ph = 0
    for (let k = 0; k < nLen && sIdx + k < len; k++) {
      const env = Math.min(1, k / (0.002 * sr)) * Math.min(1, (nLen - k) / (0.003 * sr))
      ph += (2 * Math.PI * freq) / sr
      const tone = softClip(Math.sin(ph) * 0.58 + white(rng) * 0.22, 1.65)
      out[sIdx + k] += bp.process(tone, 1580, 0.95, sr, 'bp') * env * 0.28
    }
  }

  // 3. Crisp VHF squelch-tail release snap
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.144,
      durSec: 0.052,
      f0: 2450,
      f1: 920,
      q: 1.55,
      mode: 'bp',
      amp: 0.5,
      attackSec: 0.001,
      decayPow: 2.35,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.8, 10)
}

/** Cinematic Bullet Time transition (TRUE STEREO!): entering deep sub dive & vacuum draw; exiting reverse air rush & snap */
export function synthBulletTimeShift(sr: number, entering: boolean): StereoData {
  const rng = makeRng(entering ? 0xb7101 : 0xb7100)
  const dur = entering ? 0.58 : 0.3
  const len = Math.floor(sr * dur)
  const L = new Float32Array(len)
  const R = new Float32Array(len)
  const svfAirL = new SVF()
  const svfAirR = new SVF()
  const svfSub = new SVF()
  let phSub = 0
  let phHarm = 0

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = t / dur
    if (entering) {
      const fSub = 148 * Math.pow(0.23, Math.pow(u, 0.64))
      phSub += (2 * Math.PI * fSub) / sr
      phHarm += (2 * Math.PI * fSub * 1.5) / sr
      const subEnv = (t < 0.014 ? t / 0.014 : 1) * Math.pow(1 - u, 1.32)
      const sub = (Math.sin(phSub) * 0.82 + Math.sin(phHarm) * 0.18) * subEnv * 0.96
      const fc = 3100 * Math.pow(0.075, Math.pow(u, 0.68))
      const airEnv = Math.sin(u * Math.PI) * 0.52
      const airL = svfAirL.process(white(rng), fc, 1.25, sr, 'lp') * airEnv
      const airR = svfAirR.process(white(rng), fc * 1.05, 1.25, sr, 'lp') * airEnv
      L[i] += softClip(sub + airL, 1.32)
      R[i] += softClip(sub + airR, 1.32)
    } else {
      const airEnv = Math.pow(u, 1.12) * Math.pow(1 - u, 0.52) * 2.4
      const fc = 300 * Math.pow(17, u)
      const airL =
        svfAirL.process(white(rng) * 0.85 + crackle(rng, 2.9) * 0.3, fc, 1.1, sr, 'bp') * airEnv * 0.78
      const airR =
        svfAirR.process(white(rng) * 0.85 + crackle(rng, 2.9) * 0.3, fc * 1.06, 1.1, sr, 'bp') * airEnv * 0.78
      const snap = friedlander(t - dur * 0.72, 0.013, 2.55, 0.0008) * 0.68
      const sub = svfSub.process(white(rng), 115, 0.8, sr, 'lp') * Math.sin(u * Math.PI) * 0.36
      L[i] += softClip(airL + snap + sub, 1.38)
      R[i] += softClip(airR + snap + sub, 1.38)
    }
  }
  return finalizeStereo(L, R, sr, 0.9, 18)
}

/** Realistic Player Hurt impact (brutal dense SAPI ceramic plate THOCK vs visceral chest body hit) */
export function synthPlayerHurt(sr: number, armor: boolean, heavy: boolean): Float32Array {
  const rng = makeRng((armor ? 0x91a0 : 0x91f0) + (heavy ? 7 : 1))
  const len = Math.floor(sr * (heavy ? 0.44 : 0.25))
  const out = new Float32Array(len)
  const svfLow = new SVF()

  for (let i = 0; i < Math.floor(sr * 0.095); i++) {
    const t = i / sr
    const low =
      svfLow.process(white(rng) * 0.78 + crackle(rng, 2.3) * 0.65, heavy ? 145 : 195, 0.8, sr, 'lp') *
      Math.exp(-t * 20)
    out[i] += softClip(friedlander(t, heavy ? 0.023 : 0.013, 2.15, 0.0003) * 1.25 + low * 0.82, 1.58, 0.12)
  }
  if (armor) {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.001,
        bodyHz: 270,
        midHz: 1220,
        hiHz: 3250,
        durSec: 0.024,
        amp: 0.82,
        thud: 0.68,
        metalness: 0.3,
        reboundMs: 3.2,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.001, durSec: 0.095, f0: 2650, f1: 360, q: 1.0, mode: 'bp', amp: 0.52, crackleMix: 0.52 },
      rng,
    )
  } else {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.002, durSec: 0.15, f0: 1080, f1: 155, q: 0.85, mode: 'lp', amp: 0.62, crackleMix: 0.28 },
      rng,
    )
    addWetSplatter(out, sr, 0.005, 0.06, 8, 0.34, rng)
  }
  if (heavy) {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.01, durSec: 0.36, f0: 440, f1: 64, q: 0.7, mode: 'lp', amp: 0.52, decayPow: 1.8 },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.93, 20)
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
        ? white(rng) * 0.45 + crackle(rng, 2.25) * 1.25
        : white(rng) * 0.85 + crackle(rng, 3.0) * 0.4
    out[i] += svf.process(raw, fc, kind === 'reaper' ? 1.55 : 0.95, sr, 'bp') * env * 0.86
    if (kind === 'juggernaut' || kind === 'vanguard') {
      out[i] +=
        friedlander(t, kind === 'juggernaut' ? 0.022 : 0.011, 2.4, 0.001) *
        (kind === 'juggernaut' ? 0.84 : 0.48)
    }
  }
  return finalizeMono(out, sr, 0.88, 18)
}

/** Crate / steel barrel prop grab, drop, throw, and impact foley */
export function synthPropFoley(sr: number, kind: 'grab' | 'drop' | 'throw' | 'impact'): Float32Array {
  const rng = makeRng(0x9809 + kind.charCodeAt(0) * 211)
  const len = Math.floor(sr * (kind === 'impact' ? 0.3 : 0.22))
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
        amp: 0.68,
        attackSec: 0.014,
        decayPow: 1.7,
      },
      rng,
    )
    for (let i = 0; i < Math.floor(sr * 0.05); i++) {
      out[i] += friedlander(i / sr, 0.014, 2.5, 0.002) * 0.56
    }
  } else {
    const heavy = kind === 'impact' ? 1.22 : kind === 'drop' ? 0.96 : 0.74
    for (let i = 0; i < Math.floor(sr * 0.055); i++) {
      out[i] += friedlander(i / sr, 0.0115, 2.45, 0.00038) * heavy
    }
    addMechClick(
      out,
      sr,
      {
        startSec: 0.002,
        bodyHz: 210,
        midHz: 780,
        hiHz: 2250,
        durSec: 0.03,
        amp: 0.68 * heavy,
        thud: 0.64,
        metalness: 0.4,
        reboundMs: kind === 'impact' ? 4.2 : 0,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.002, durSec: 0.08, f0: 1680, f1: 300, q: 1.0, mode: 'bp', amp: 0.36 * heavy },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.86, 14)
}

/** Dropped helmet or dropped soldier rifle ground clatter */
export function synthEquipmentDrop(sr: number, kind: 'helmet' | 'weapon'): Float32Array {
  const rng = makeRng(kind === 'helmet' ? 0x4e1e7 : 0x5ea90)
  const len = Math.floor(sr * 0.24)
  const out = new Float32Array(len)
  if (kind === 'helmet') {
    addMechClick(
      out,
      sr,
      {
        startSec: 0.002,
        bodyHz: 320,
        midHz: 940,
        hiHz: 2250,
        durSec: 0.022,
        amp: 0.72,
        thud: 0.52,
        metalness: 0.22,
        reboundMs: 3.5,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.092,
        bodyHz: 360,
        midHz: 1050,
        hiHz: 2450,
        durSec: 0.016,
        amp: 0.4,
        thud: 0.34,
        metalness: 0.2,
      },
      rng,
    )
  } else {
    addNoiseBurst(
      out,
      sr,
      { startSec: 0.002, durSec: 0.055, f0: 1750, f1: 320, q: 1.0, mode: 'bp', amp: 0.36 },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.004,
        bodyHz: 360,
        midHz: 1580,
        hiHz: 3950,
        durSec: 0.022,
        amp: 0.72,
        thud: 0.48,
        metalness: 0.44,
        reboundMs: 3.5,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.076,
        bodyHz: 460,
        midHz: 1980,
        hiHz: 4550,
        durSec: 0.016,
        amp: 0.44,
        thud: 0.28,
        metalness: 0.42,
      },
      rng,
    )
  }
  return finalizeMono(out, sr, 0.82, 12)
}

/** Generate continuous stereo arid desert breeze buffer (seamless 4-second loop) */
export function buildDesertAmbienceBuffer(ctx: BaseAudioContext, sampleRate = ctx.sampleRate): AudioBuffer {
  const sr = sampleRate
  const dur = 4.0
  const len = Math.floor(sr * dur)
  const buf = ctx.createBuffer(2, len, sr)
  const rng = makeRng(0xde5e47)
  const xfade = Math.min(len, Math.floor(sr * 0.35))
  const invXfade = xfade > 0 ? 1 / xfade : 0
  const lpC = computeSvfCoeffs(230, 0.72, sr)
  const lpA1 = lpC.a1,
    lpA2 = lpC.a2,
    lpA3 = lpC.a3
  const totalLen = len + xfade

  for (let ch = 0; ch < 2; ch++) {
    const bpC = computeSvfCoeffs(640 + (ch === 0 ? -42 : 42), 0.75, sr)
    const bpA1 = bpC.a1,
      bpA2 = bpC.a2,
      bpA3 = bpC.a3
    const out = buf.getChannelData(ch)
    let lp1 = 0
    let lp2 = 0
    let bp1 = 0
    let bp2 = 0
    for (let i = 0; i < totalLen; i++) {
      const w = white(rng)
      const lv3 = w - lp2
      const lv1 = lpA1 * lp1 + lpA2 * lv3
      const lv2 = lp2 + lpA2 * lp1 + lpA3 * lv3
      lp1 = 2 * lv1 - lp1
      lp2 = 2 * lv2 - lp2

      const bv3 = w - bp2
      const bv1 = bpA1 * bp1 + bpA2 * bv3
      const bv2 = bp2 + bpA2 * bp1 + bpA3 * bv3
      bp1 = 2 * bv1 - bp1
      bp2 = 2 * bv2 - bp2

      const sample = lv2 * 0.68 + bv1 * 0.32
      if (i < len) {
        out[i] = sample
      } else {
        const k = i - len
        const a = k * invXfade
        out[k] = out[k] * Math.sqrt(a) + sample * Math.sqrt(1 - a)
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
  const xfade = Math.min(len, Math.floor(sr * 0.24))
  const invXfade = xfade > 0 ? 1 / xfade : 0
  const buf = ctx.createBuffer(2, len, sr)
  const rng = makeRng(seed)

  // Snap every oscillator frequency to an exact integer number of cycles over `actualDur` for 0-click looping!
  const snap = (hz: number) => Math.max(1, Math.round(hz * actualDur)) / actualDur
  const fA = snap(fAHz)
  const fB = snap(fBHz)
  const fSub = snap(fAHz * 0.5)
  const fFlut = snap(flutterHz)
  const fBreath = snap(0.625)

  const invSr = 1 / sr
  const wA = 2 * Math.PI * fA * invSr
  const wB = 2 * Math.PI * fB * invSr
  const wSub = 2 * Math.PI * fSub * invSr
  const wFlut = 2 * Math.PI * fFlut * invSr
  const wBreath = 2 * Math.PI * fBreath * invSr
  const cosWA = Math.cos(wA),
    sinWA = Math.sin(wA)
  const cosWB = Math.cos(wB),
    sinWB = Math.sin(wB)
  const cosWSub = Math.cos(wSub),
    sinWSub = Math.sin(wSub)
  const cosWFlut = Math.cos(wFlut),
    sinWFlut = Math.sin(wFlut)
  const cosWBreath = Math.cos(wBreath),
    sinWBreath = Math.sin(wBreath)

  const bodyC = computeSvfCoeffs(bodyHz, 1.08, sr)
  const bodyA1 = bodyC.a1,
    bodyA2 = bodyC.a2,
    bodyA3 = bodyC.a3
  const airC = computeSvfCoeffs(edgeHz * 2.1, 0.95, sr)
  const airA1 = airC.a1,
    airA2 = airC.a2,
    airA3 = airC.a3
  const edgeGain = 0.22 * bright
  const ionGain = 0.055 * bright
  const flutBase = 1 - flutterDepth
  const totalEnd = len + xfade
  const airCrackleLut = getCrackleLut(2.7)

  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch)
    const chPhase = ch === 0 ? 0 : 0.22
    const chThroatOff = ch === 0 ? -12 : 12
    const throatC = computeSvfCoeffs(throatHz + chThroatOff, 1.45, sr)
    const thA1 = throatC.a1,
      thA2 = throatC.a2,
      thA3 = throatC.a3
    const edgeC = computeSvfCoeffs(edgeHz - chThroatOff * 1.4, 1.25, sr)
    const edA1 = edgeC.a1,
      edA2 = edgeC.a2,
      edA3 = edgeC.a3
    const phA0 = chPhase * 0.32
    const phB0 = -chPhase * 0.48
    const phFlut0 = chPhase * 0.35

    let b1 = 0,
      b2 = 0
    let t1 = 0,
      t2 = 0
    let e1 = 0,
      e2 = 0
    let a1s = 0,
      a2s = 0
    let sa = 0,
      ca = 1
    let sb = 0,
      cb = 1
    let sSub = 0,
      cSub = 1
    let sFlut = 0,
      cFlut = 1
    let sBreath = 0,
      cBreath = 1

    // Pre-roll filters for 0.3s so steady-state SVF memory matches exact periodic boundary (zero click!)
    for (let i = -preRoll; i < totalEnd; i++) {
      if (((i + preRoll) & 2047) === 0) {
        const phA = wA * i + phA0
        const phB = wB * i + phB0
        const phSub = wSub * i
        const phFlut = wFlut * i + phFlut0
        const phBreath = wBreath * i + chPhase
        sa = Math.sin(phA)
        ca = Math.cos(phA)
        sb = Math.sin(phB)
        cb = Math.cos(phB)
        sSub = Math.sin(phSub)
        cSub = Math.cos(phSub)
        sFlut = Math.sin(phFlut)
        cFlut = Math.cos(phFlut)
        sBreath = Math.sin(phBreath)
        cBreath = Math.cos(phBreath)
      } else {
        let ns = sa * cosWA + ca * sinWA
        ca = ca * cosWA - sa * sinWA
        sa = ns
        ns = sb * cosWB + cb * sinWB
        cb = cb * cosWB - sb * sinWB
        sb = ns
        ns = sSub * cosWSub + cSub * sinWSub
        cSub = cSub * cosWSub - sSub * sinWSub
        sSub = ns
        ns = sFlut * cosWFlut + cFlut * sinWFlut
        cFlut = cFlut * cosWFlut - sFlut * sinWFlut
        sFlut = ns
        ns = sBreath * cosWBreath + cBreath * sinWBreath
        cBreath = cBreath * cosWBreath - sBreath * sinWBreath
        sBreath = ns
      }

      const breath = 0.95 + 0.05 * sBreath
      const flutter = (flutBase + flutterDepth * sFlut) * breath
      const core = saberCoreVoiceFromTrig(sa, ca, sb, cb, sSub, drive, flutter, bright, subAmt)

      const bv3 = core - b2
      const bv1 = bodyA1 * b1 + bodyA2 * bv3
      const bv2 = b2 + bodyA2 * b1 + bodyA3 * bv3
      b1 = 2 * bv1 - b1
      b2 = 2 * bv2 - b2

      const tv3 = core - t2
      const tv1 = thA1 * t1 + thA2 * tv3
      const tv2 = t2 + thA2 * t1 + thA3 * tv3
      t1 = 2 * tv1 - t1
      t2 = 2 * tv2 - t2

      const ev3 = core - e2
      const ev1 = edA1 * e1 + edA2 * ev3
      const ev2 = e2 + edA2 * e1 + edA3 * ev3
      e1 = 2 * ev1 - e1
      e2 = 2 * ev2 - e2

      const ax = white(rng) * 0.55 + crackleFromLut(rng, airCrackleLut, 2.7) * 0.72
      const av3 = ax - a2s
      const av1 = airA1 * a1s + airA2 * av3
      const av2 = a2s + airA2 * a1s + airA3 * av3
      a1s = 2 * av1 - a1s
      a2s = 2 * av2 - a2s

      const sample = bv2 * 0.68 + tv1 * 0.4 + ev1 * edgeGain + av1 * ionGain
      if (i >= 0) {
        if (i < len) {
          out[i] = sample
        } else {
          const k = i - len
          const a = k * invXfade
          out[k] = out[k] * Math.sqrt(a) + sample * Math.sqrt(1 - a)
        }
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
export function buildSaberHumLayer(
  ctx: BaseAudioContext,
  layer: SaberHumLayer,
  sampleRate = ctx.sampleRate,
): AudioBuffer {
  const sr = sampleRate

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
  const sXfade = Math.min(sLen, Math.floor(sr * 0.25))
  const invSXfade = sXfade > 0 ? 1 / sXfade : 0
  const sTotal = sLen + sXfade
  const sizzle = ctx.createBuffer(2, sLen, sr)
  const sRng = makeRng(0x5ab104)
  const warmSizzle = makeWarmNoise(sRng)
  const sizzleCrackleLut1 = getCrackleLut(2.7)
  const sizzleCrackleLut2 = getCrackleLut(2.35)
  for (let ch = 0; ch < 2; ch++) {
    const out = sizzle.getChannelData(ch)
    const c1 = computeSvfCoeffs(ch === 0 ? 2750 : 3050, 0.88, sr)
    const c1A1 = c1.a1,
      c1A2 = c1.a2,
      c1A3 = c1.a3
    const c2 = computeSvfCoeffs(ch === 0 ? 5200 : 5700, 1.25, sr)
    const c2A1 = c2.a1,
      c2A2 = c2.a2,
      c2A3 = c2.a3
    let p1 = 0,
      p2 = 0
    let q1 = 0,
      q2 = 0
    for (let i = -sPre; i < sTotal; i++) {
      const wn = warmSizzle(0.68)
      const c = crackleFromLut(sRng, sizzleCrackleLut1, 2.7)
      const hx = wn * 0.82 + c * 0.42
      const hv3 = hx - p2
      const hv1 = c1A1 * p1 + c1A2 * hv3
      const hv2 = p2 + c1A2 * p1 + c1A3 * hv3
      p1 = 2 * hv1 - p1
      p2 = 2 * hv2 - p2

      const sx = crackleFromLut(sRng, sizzleCrackleLut2, 2.35) * 1.15
      const sv3 = sx - q2
      const sv1 = c2A1 * q1 + c2A2 * sv3
      const sv2 = q2 + c2A2 * q1 + c2A3 * sv3
      q1 = 2 * sv1 - q1
      q2 = 2 * sv2 - q2

      if (i >= 0) {
        const sample = hv1 * 0.78 + sv1 * 0.28
        if (i < sLen) {
          out[i] = sample
        } else {
          const k = i - sLen
          const a = k * invSXfade
          out[k] = out[k] * Math.sqrt(a) + sample * Math.sqrt(1 - a)
        }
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
export function buildSaberHumBuffers(ctx: BaseAudioContext, sampleRate = ctx.sampleRate): SaberHumBank {
  return {
    idle: buildSaberHumLayer(ctx, 'idle', sampleRate),
    swingLow: buildSaberHumLayer(ctx, 'swingLow', sampleRate),
    swingHigh: buildSaberHumLayer(ctx, 'swingHigh', sampleRate),
    sizzle: buildSaberHumLayer(ctx, 'sizzle', sampleRate),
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

/** LD-9 Valkyrie SOFLAM laser-lock chirp + encrypted satellite targeting confirm tone */
export function synthDesignatorLock(sr: number): Float32Array {
  const rng = makeRng(0x1d9a11)
  const len = Math.floor(sr * 0.62)
  const out = new Float32Array(len)
  // Tactile switch snap
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0,
      durSec: 0.018,
      f0: 3600,
      f1: 1200,
      q: 1.4,
      mode: 'bp',
      amp: 0.55,
      attackSec: 0.0004,
      decayPow: 2.2,
    },
    rng,
  )
  // Triple rapid military laser rangefinder lock chirps -> crisp sustained target-confirmed tone
  const beeps: readonly [number, number, number, number][] = [
    [0.02, 0.055, 1680, 0.42],
    [0.095, 0.055, 1980, 0.46],
    [0.17, 0.06, 2340, 0.52],
    [0.255, 0.28, 2680, 0.58],
  ]
  for (const [t0, dur, freq, amp] of beeps) {
    const start = Math.floor(t0 * sr)
    const n = Math.min(len - start, Math.floor(dur * sr))
    for (let i = 0; i < n; i++) {
      const u = i / Math.max(1, n)
      const env = Math.min(1, u * 18) * Math.pow(Math.max(0, 1 - u), t0 > 0.2 ? 1.45 : 0.7)
      const t = i / sr
      const sig = Math.sin(Math.PI * 2 * freq * t) * 0.72 + Math.sin(Math.PI * 2 * freq * 1.5 * t) * 0.24
      out[start + i] += sig * env * amp
    }
  }
  return finalizeMono(out, sr, 0.88, 12)
}

/** Military VHF CAS air-support radio squelch & encrypted confirmation burst */
export function synthAirstrikeRadio(sr: number, stage: 'inbound' | 'splash'): Float32Array {
  const rng = makeRng(stage === 'inbound' ? 0xca5001 : 0xca5002)
  const len = Math.floor(sr * (stage === 'inbound' ? 0.92 : 0.78))
  const out = new Float32Array(len)
  // VHF carrier squelch bed (bandpass 600–2900 Hz)
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.01,
      durSec: stage === 'inbound' ? 0.82 : 0.68,
      f0: 1950,
      f1: 1450,
      q: 1.5,
      mode: 'bp',
      amp: 0.34,
      attackSec: 0.004,
      decayPow: 0.45,
      crackleMix: 0.42,
    },
    rng,
  )
  // Opening PTT click + modulated NATO tactical comms cadence + closing roger beep!
  const tones =
    stage === 'inbound'
      ? [
          [0.015, 0.032, 1180, 0.5],
          [0.09, 0.09, 1480, 0.22],
          [0.24, 0.11, 1320, 0.24],
          [0.44, 0.12, 1620, 0.26],
          [0.72, 0.065, 1920, 0.48],
          [0.8, 0.075, 2240, 0.42],
        ]
      : [
          [0.015, 0.032, 1260, 0.48],
          [0.12, 0.1, 1520, 0.24],
          [0.34, 0.12, 1740, 0.24],
          [0.58, 0.065, 1680, 0.46],
          [0.66, 0.08, 1280, 0.44],
        ]
  for (const [t0, dur, f, amp] of tones) {
    const start = Math.floor(t0 * sr)
    const n = Math.min(len - start, Math.floor(dur * sr))
    for (let i = 0; i < n; i++) {
      const u = i / Math.max(1, n)
      const env = Math.min(1, u * 16) * Math.min(1, (1 - u) * 14)
      const t = i / sr
      out[start + i] += Math.sin(Math.PI * 2 * f * t) * env * amp
    }
  }
  return finalizeMono(out, sr, 0.85, 12)
}

/**
 * TRUE STEREO Supersonic Low-Altitude Twin-Jet Afterburner Flyover!
 * Models realistic Doppler pitch glide, approaching twin turbine compressor whine,
 * violent transonic overhead shock-wash crackle, roaring afterburner rumble, and L->R stereo sweep.
 */
export function synthJetFlyover(sr: number): StereoData {
  const rng = makeRng(0xf16a77)
  const dur = 3.5
  const len = Math.floor(sr * dur)
  const L = new Float32Array(len)
  const R = new Float32Array(len)

  let phase1 = 0
  let phase2 = 0
  const passTime = 1.48 // Closest approach directly overhead!
  const altitude = 34
  const altSq = altitude * altitude
  const invSr = 1 / sr
  const phaseScale1 = Math.PI * 2 * 520 * invSr
  const phaseScale2 = Math.PI * 2 * 548 * invSr
  const BLOCK = 16

  let jL1 = 0,
    jL2 = 0,
    jR1 = 0,
    jR2 = 0
  let sL1 = 0,
    sL2 = 0,
    sR1 = 0,
    sR2 = 0
  let aL1 = 0,
    aL2 = 0,
    aR1 = 0,
    aR2 = 0

  let lastFcRoar = -1
  let jLA1 = 0,
    jLA2 = 0,
    jLA3 = 0
  let jRA1 = 0,
    jRA2 = 0,
    jRA3 = 0
  let lastDop = -1
  let sLA1 = 0,
    sLA2 = 0,
    sLA3 = 0
  let sRA1 = 0,
    sRA2 = 0,
    sRA3 = 0
  let aLA1 = 0,
    aLA2 = 0,
    aLA3 = 0
  let aRA1 = 0,
    aRA2 = 0,
    aRA3 = 0

  const evalKinematics = (t: number) => {
    const dt = t - passTime
    const xPos = dt * 115 // meters along flight path (Mach ~0.85 low pass!)
    const dist = Math.sqrt(xPos * xPos + altSq)
    const radialVel = (xPos * 115) / dist // negative approaching, positive receding
    const doppler = 340 / (340 + radialVel * 0.62) // ~1.25 approaching -> 1.0 overhead -> ~0.78 receding
    const prox = Math.pow(altitude / dist, 1.32)
    const fadeIn = t < 0.42 ? t / 0.42 : 1
    const rem = dur - t
    const fadeOut = rem < 0.85 ? (rem > 0 ? rem / 0.85 : 0) : 1
    const env = prox * fadeIn * fadeOut
    const exhaustBias = 0.55 + 0.65 / (1 + Math.exp(-dt * 4.5))
    const pan = Math.tanh(dt * 1.15) * 0.86
    const pAngle = (pan + 1) * 0.25 * Math.PI
    return {
      doppler,
      prox,
      env,
      exhaustBias,
      gL: Math.cos(pAngle),
      gR: Math.sin(pAngle),
    }
  }

  const roarCrackleLut = getCrackleLut(2.3)
  const subCrackleLut = getCrackleLut(2.6)
  const airCrackleLut = getCrackleLut(2.1)

  let cur = evalKinematics(0)
  for (let i0 = 0; i0 < len; i0 += BLOCK) {
    const i1 = i0 + BLOCK < len ? i0 + BLOCK : len
    const nBlk = i1 - i0
    const next = evalKinematics(i1 * invSr)
    const invBlock = 1 / nBlk

    const midDop = 0.5 * (cur.doppler + next.doppler)
    const midProx = 0.5 * (cur.prox + next.prox)
    const fcRoar = Math.max(140, Math.min(4200, (980 + 1850 * midProx) * midDop))
    if (lastFcRoar < 0 || Math.abs(fcRoar - lastFcRoar) > fcRoar * 0.004) {
      lastFcRoar = fcRoar
      const cJL = computeSvfCoeffs(fcRoar, 0.72, sr)
      jLA1 = cJL.a1
      jLA2 = cJL.a2
      jLA3 = cJL.a3
      const cJR = computeSvfCoeffs(fcRoar * 0.96, 0.72, sr)
      jRA1 = cJR.a1
      jRA2 = cJR.a2
      jRA3 = cJR.a3
    }
    if (lastDop < 0 || Math.abs(midDop - lastDop) > midDop * 0.004) {
      lastDop = midDop
      const cSL = computeSvfCoeffs(135 * midDop, 0.78, sr)
      sLA1 = cSL.a1
      sLA2 = cSL.a2
      sLA3 = cSL.a3
      const cSR = computeSvfCoeffs(132 * midDop, 0.78, sr)
      sRA1 = cSR.a1
      sRA2 = cSR.a2
      sRA3 = cSR.a3
      const cAL = computeSvfCoeffs(3600 * midDop, 0.8, sr)
      aLA1 = cAL.a1
      aLA2 = cAL.a2
      aLA3 = cAL.a3
      const cAR = computeSvfCoeffs(3520 * midDop, 0.8, sr)
      aRA1 = cAR.a1
      aRA2 = cAR.a2
      aRA3 = cAR.a3
    }

    let prox = cur.prox
    let env = cur.env
    let exBias = cur.exhaustBias
    let gL = cur.gL
    let gR = cur.gR
    const dDop = (next.doppler - cur.doppler) * invBlock
    const dProx = (next.prox - prox) * invBlock
    const dEnv = (next.env - env) * invBlock
    const dExBias = (next.exhaustBias - exBias) * invBlock
    const dgL = (next.gL - gL) * invBlock
    const dgR = (next.gR - gR) * invBlock

    const avgDop = cur.doppler + dDop * 0.5 * (nBlk - 1)
    const w1 = phaseScale1 * avgDop
    const w1h = w1 * 2.02
    const w2 = phaseScale2 * avgDop
    const w2h = w2 * 2.98
    const sw1 = Math.sin(w1),
      cw1 = Math.cos(w1)
    const sw1h = Math.sin(w1h),
      cw1h = Math.cos(w1h)
    const sw2 = Math.sin(w2),
      cw2 = Math.cos(w2)
    const sw2h = Math.sin(w2h),
      cw2h = Math.cos(w2h)
    let sp1 = Math.sin(phase1),
      cp1 = Math.cos(phase1)
    const ph1h = phase1 * 2.02
    let sp1h = Math.sin(ph1h),
      cp1h = Math.cos(ph1h)
    let sp2 = Math.sin(phase2),
      cp2 = Math.cos(phase2)
    const ph2h = phase2 * 2.98
    let sp2h = Math.sin(ph2h),
      cp2h = Math.cos(ph2h)
    phase1 += w1 * nBlk
    phase2 += w2 * nBlk

    for (let i = i0; i < i1; i++) {
      const dt = i * invSr - passTime

      // Twin turbofan compressor whine (slightly detuned for twin-jet formation!)
      let rot = sp1 * cw1 + cp1 * sw1
      cp1 = cp1 * cw1 - sp1 * sw1
      sp1 = rot
      rot = sp1h * cw1h + cp1h * sw1h
      cp1h = cp1h * cw1h - sp1h * sw1h
      sp1h = rot
      rot = sp2 * cw2 + cp2 * sw2
      cp2 = cp2 * cw2 - sp2 * sw2
      sp2 = rot
      rot = sp2h * cw2h + cp2h * sw2h
      cp2h = cp2h * cw2h - sp2h * sw2h
      sp2h = rot
      const whine = (sp1 * 0.45 + sp1h * 0.22 + sp2 * 0.35 + sp2h * 0.14) * (dt < 0.25 ? 0.38 : 0.14)

      // Broadband roaring twin afterburner exhaust (strongest as jets pass and blast exhaust rearward!)
      const nL = white(rng) * 0.55 + crackleFromLut(rng, roarCrackleLut, 2.3) * 0.95
      const nR = white(rng) * 0.55 + crackleFromLut(rng, roarCrackleLut, 2.3) * 0.95
      const jLv3 = nL - jL2
      const jLv1 = jLA1 * jL1 + jLA2 * jLv3
      const jLv2 = jL2 + jLA2 * jL1 + jLA3 * jLv3
      jL1 = 2 * jLv1 - jL1
      jL2 = 2 * jLv2 - jL2
      if (Math.abs(jL1) < 1e-24) jL1 = 0
      if (Math.abs(jL2) < 1e-24) jL2 = 0
      const roarL = jLv2 * exBias

      const jRv3 = nR - jR2
      const jRv1 = jRA1 * jR1 + jRA2 * jRv3
      const jRv2 = jR2 + jRA2 * jR1 + jRA3 * jRv3
      jR1 = 2 * jRv1 - jR1
      jR2 = 2 * jRv2 - jR2
      if (Math.abs(jR1) < 1e-24) jR1 = 0
      if (Math.abs(jR2) < 1e-24) jR2 = 0
      const roarR = jRv2 * exBias

      // Heavy jet-wash sub rumble
      const snL = white(rng) + crackleFromLut(rng, subCrackleLut, 2.6) * 0.6
      const sLv3 = snL - sL2
      const sLv1 = sLA1 * sL1 + sLA2 * sLv3
      const sLv2 = sL2 + sLA2 * sL1 + sLA3 * sLv3
      sL1 = 2 * sLv1 - sL1
      sL2 = 2 * sLv2 - sL2
      if (Math.abs(sL1) < 1e-24) sL1 = 0
      if (Math.abs(sL2) < 1e-24) sL2 = 0

      const snR = white(rng) + crackleFromLut(rng, subCrackleLut, 2.6) * 0.6
      const sRv3 = snR - sR2
      const sRv1 = sRA1 * sR1 + sRA2 * sRv3
      const sRv2 = sR2 + sRA2 * sR1 + sRA3 * sRv3
      sR1 = 2 * sRv1 - sR1
      sR2 = 2 * sRv2 - sR2
      if (Math.abs(sR1) < 1e-24) sR1 = 0
      if (Math.abs(sR2) < 1e-24) sR2 = 0

      // High-speed supersonic air-rip hiss right at closest approach
      const anL = crackleFromLut(rng, airCrackleLut, 2.1)
      const aLv3 = anL - aL2
      const aLv1 = aLA1 * aL1 + aLA2 * aLv3
      const aLv2 = aL2 + aLA2 * aL1 + aLA3 * aLv3
      aL1 = 2 * aLv1 - aL1
      aL2 = 2 * aLv2 - aL2
      if (Math.abs(aL1) < 1e-24) aL1 = 0
      if (Math.abs(aL2) < 1e-24) aL2 = 0
      const airRipL = aLv1 * prox * 0.42

      const anR = crackleFromLut(rng, airCrackleLut, 2.1)
      const aRv3 = anR - aR2
      const aRv1 = aRA1 * aR1 + aRA2 * aRv3
      const aRv2 = aR2 + aRA2 * aR1 + aRA3 * aRv3
      aR1 = 2 * aRv1 - aR1
      aR2 = 2 * aRv2 - aR2
      if (Math.abs(aR1) < 1e-24) aR1 = 0
      if (Math.abs(aR2) < 1e-24) aR2 = 0
      const airRipR = aRv1 * prox * 0.42

      // Transonic overhead shock-thump right at closest approach
      const shock = dt > -0.02 && dt < 0.18 ? friedlander(dt + 0.02, 0.035, 1.9, 0.002) * 0.62 : 0

      const sigL = (whine + roarL * 1.15 + sLv2 * 0.95 + airRipL + shock) * env
      const sigR = (whine + roarR * 1.15 + sRv2 * 0.95 + airRipR + shock) * env

      // Keep wide stereo presence with subtle crossfeed for outdoor desert acoustics
      L[i] = softClip(sigL * (0.28 + 0.88 * gL) + sigR * 0.16, 1.35)
      R[i] = softClip(sigR * (0.28 + 0.88 * gR) + sigL * 0.16, 1.35)

      prox += dProx
      env += dEnv
      exBias += dExBias
      gL += dgL
      gR += dgR
    }
    cur = next
  }

  return finalizeStereo(L, R, sr, 0.94, 48)
}

/** Descending aerodynamic JDAM / GBU bomb whistle right before ground impact */
export function synthBombWhistle(sr: number, variant = 0): Float32Array {
  const rng = makeRng(0xb09b11 + variant * 733)
  const dur = 0.88
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const svfAir = new SVF()
  const fStart = 1280 + (variant % 3) * 140
  const fEnd = 360 + (variant % 3) * 35
  let ph = 0
  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = t / dur
    const freq = fStart * Math.pow(fEnd / fStart, Math.pow(u, 1.35))
    ph += (Math.PI * 2 * freq) / sr
    const env = Math.min(1, u * 5.5) * (0.35 + 0.65 * u * u) * Math.min(1, (1 - u) * 18)
    const whistle = Math.sin(ph) * 0.62 + Math.sin(ph * 2.01) * 0.22
    const airRush = svfAir.process(white(rng), 650 + u * 2400, 0.9, sr, 'bp') * (0.3 + 0.7 * u)
    out[i] = (whistle + airRush * 0.55) * env * 0.78
  }
  return finalizeMono(out, sr, 0.86, 12)
}

/**
 * TRUE STEREO Colossal Bunker-Buster / Carpet Air Strike Detonation!
 * Huge seismic sub-pressure wave + dual-stage HE supersonic shock front + structural collapse roar
 * + wide stereo desert canyon thunder & raining concrete/steel wreckage.
 */
export function synthAirstrikeBlast(sr: number, mega: boolean, variant = 0): StereoData {
  const rng = makeRng((mega ? 0x9e6a01 : 0xc09e01) + variant * 6131)
  const dur = mega ? 3.85 : 2.75
  const len = Math.floor(sr * dur)
  const dry = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.95 + rng() * 0.1

  const subC = computeSvfCoeffs((mega ? 78 : 96) * jit, 0.86, sr)
  const subA1 = subC.a1,
    subA2 = subC.a2,
    subA3 = subC.a3
  const shearC = computeSvfCoeffs(880 * jit, 0.72, sr)
  const shA1 = shearC.a1,
    shA2 = shearC.a2,
    shA3 = shearC.a3

  const invSr = 1 / sr
  const subDecay = mega ? 1.85 : 2.9
  const crackEnvRate = mega ? 14 : 20
  const blastFcRate = mega ? 2.1 : 3.2
  const blastEnvRate = mega ? 1.95 : 3.1
  const shearRate = mega ? 2.4 : 4.2
  const subStep = Math.exp(-subDecay * invSr)
  const crackFcStep = Math.exp(-9.5 * invSr)
  const crackEnvStep = Math.exp(-crackEnvRate * invSr)
  const blastFcStep = Math.exp(-blastFcRate * invSr)
  const blastEnvStep = Math.exp(-blastEnvRate * invSr)
  const shearStep = Math.exp(-shearRate * invSr)
  const shock1Pos = (mega ? 0.0055 : 0.0038) * jit
  const wave1Pos = (mega ? 0.095 : 0.062) * jit
  const shock2Pos = 0.012 * jit
  const wave2Pos = 0.145 * jit
  const shock1End = shock1Pos * 20
  const shock2End = 0.036 + shock2Pos * 20
  const subGain = mega ? 1.55 : 1.25
  const blastGain = mega ? 1.48 : 1.24
  const shearGain = mega ? 0.92 : 0.42

  let sub1 = 0,
    sub2 = 0
  let crk1 = 0,
    crk2 = 0
  let bl1 = 0,
    bl2 = 0
  let sh1 = 0,
    sh2 = 0
  let lastCrackFc = -1
  let crkA1 = 0,
    crkA2 = 0,
    crkA3 = 0
  let lastBlastFc = -1
  let blA1 = 0,
    blA2 = 0,
    blA3 = 0
  let eSub = 1
  let eCrackFc = 1
  let eCrackEnv = 1
  let eBlastFc = 1
  let eBlastEnv = 1
  let eShear = 1
  let shearStarted = false

  const crkLut = getCrackleLut(1.85)
  const shearLut = getCrackleLut(1.75)

  const coreLen = Math.floor(sr * (mega ? 1.75 : 1.15))
  for (let i = 0; i < coreLen; i++) {
    const t = i * invSr
    if ((i & 4095) === 0) {
      eSub = Math.exp(-t * subDecay)
      eCrackFc = Math.exp(-t * 9.5)
      eCrackEnv = Math.exp(-t * crackEnvRate)
      eBlastFc = Math.exp(-t * blastFcRate)
      eBlastEnv = Math.exp(-t * blastEnvRate)
    } else {
      eSub *= subStep
      eCrackFc *= crackFcStep
      eCrackEnv *= crackEnvStep
      eBlastFc *= blastFcStep
      eBlastEnv *= blastEnvStep
    }

    // Primary penetration shock + secondary massive thermobaric core detonation 38ms later (mega)!
    const shock1 = t < shock1End ? friedlander(t, shock1Pos, 1.85, 0.00008) : 0
    const wave1 = t >= 0.002 ? friedlander(t - 0.002, wave1Pos, 1.75, 0.0012) : 0
    const shock2 =
      mega && t > 0.036 && t < shock2End ? friedlander(t - 0.036, shock2Pos, 1.9, 0.0003) * 1.25 : 0
    const wave2 = mega && t > 0.04 ? friedlander(t - 0.04, wave2Pos, 1.65, 0.0025) * 1.4 : 0

    // Seismic 22-85 Hz chest-rattling overpressure wave
    const subX = white(rng) * 0.85 + crackle(rng, 2.0) * 0.9
    const subV3 = subX - sub2
    const subV1 = subA1 * sub1 + subA2 * subV3
    const subV2 = sub2 + subA2 * sub1 + subA3 * subV3
    sub1 = 2 * subV1 - sub1
    sub2 = 2 * subV2 - sub2
    if (Math.abs(sub1) < 1e-24) sub1 = 0
    if (Math.abs(sub2) < 1e-24) sub2 = 0
    const subAtk = t < 0.004 ? t * 250 : 1
    const sub = subV2 * subAtk * eSub

    // Air-splitting supersonic HE crack
    const crackFc = (6400 * eCrackFc + 520) * jit
    if (lastCrackFc < 0 || Math.abs(crackFc - lastCrackFc) > crackFc * 0.005) {
      const cCrk = computeSvfCoeffs(crackFc, 0.68, sr)
      lastCrackFc = crackFc
      crkA1 = cCrk.a1
      crkA2 = cCrk.a2
      crkA3 = cCrk.a3
    }
    const crkX = crackleFromLut(rng, crkLut, 1.85) * 2.1 + white(rng) * 0.35
    const crkV3 = crkX - crk2
    const crkV1 = crkA1 * crk1 + crkA2 * crkV3
    const crkV2 = crk2 + crkA2 * crk1 + crkA3 * crkV3
    crk1 = 2 * crkV1 - crk1
    crk2 = 2 * crkV2 - crk2
    if (Math.abs(crk1) < 1e-24) crk1 = 0
    if (Math.abs(crk2) < 1e-24) crk2 = 0
    const crack = crkV1 * eCrackEnv

    // Expanding fireball & earth-cratering roar
    const blastFc = (2800 * eBlastFc + 82) * jit
    if (lastBlastFc < 0 || Math.abs(blastFc - lastBlastFc) > blastFc * 0.005) {
      const cBl = computeSvfCoeffs(blastFc, 0.64, sr)
      lastBlastFc = blastFc
      blA1 = cBl.a1
      blA2 = cBl.a2
      blA3 = cBl.a3
    }
    const blX = white(rng) * 0.55 + crackle(rng, 2.5) * 1.55
    const blV3 = blX - bl2
    const blV1 = blA1 * bl1 + blA2 * blV3
    const blV2 = bl2 + blA2 * bl1 + blA3 * blV3
    bl1 = 2 * blV1 - bl1
    bl2 = 2 * blV2 - bl2
    if (Math.abs(bl1) < 1e-24) bl1 = 0
    if (Math.abs(bl2) < 1e-24) bl2 = 0
    const blAtk = t < 0.0025 ? t * 400 : 1
    const blast = blV2 * blAtk * eBlastEnv

    // Concrete & steel structural collapse shear crunch (especially violent on mega base-cratering hit!)
    let shearEnv = 0
    if (t > 0.06) {
      const dtShear = t - 0.06
      if (!shearStarted || (i & 4095) === 0) {
        shearStarted = true
        eShear = Math.exp(-dtShear * shearRate)
      } else {
        eShear *= shearStep
      }
      const sAtk = dtShear * 8
      shearEnv = (sAtk < 1 ? sAtk : 1) * eShear
    }
    const shX = crackleFromLut(rng, shearLut, 1.75) * 1.8 + white(rng) * 0.4
    const shV3 = shX - sh2
    const shV1 = shA1 * sh1 + shA2 * shV3
    const shV2 = sh2 + shA2 * sh1 + shA3 * shV3
    sh1 = 2 * shV1 - sh1
    sh2 = 2 * shV2 - sh2
    if (Math.abs(sh1) < 1e-24) sh1 = 0
    if (Math.abs(sh2) < 1e-24) sh2 = 0
    const shear = shV1 * shearEnv * shearGain

    dry[i] += softClip(
      (shock1 + shock2) * 1.42 +
        (wave1 + wave2) * 1.35 +
        sub * subGain +
        crack * 2.15 +
        blast * blastGain +
        shear,
      2.15,
      0.18,
    )
  }

  // Wide stereo ripping supersonic shock crackle & structural tear
  addSupersonicCrackle(
    latL,
    sr,
    {
      startSec: 0.006,
      durSec: mega ? 0.68 : 0.44,
      rateHz: mega ? 760 : 660,
      amp: mega ? 0.72 : 0.62,
      widthMsMin: 0.08,
      widthMsMax: 0.52,
      decayPow: 1.55,
      fHigh: 8200,
      fLow: 760,
    },
    rng,
  )
  addSupersonicCrackle(
    latR,
    sr,
    {
      startSec: 0.009,
      durSec: mega ? 0.72 : 0.46,
      rateHz: mega ? 740 : 640,
      amp: mega ? 0.72 : 0.62,
      widthMsMin: 0.08,
      widthMsMax: 0.54,
      decayPow: 1.55,
      fHigh: 8000,
      fLow: 720,
    },
    rng,
  )

  // Huge rolling true-stereo desert canyon thunder tail
  const tailDur = mega ? 3.45 : 2.35
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.09,
      durSec: tailDur,
      f0: (mega ? 1120 : 1280) * jit,
      f1: 48,
      q: 0.65,
      mode: 'lp',
      amp: mega ? 0.68 : 0.52,
      attackSec: 0.045,
      decayPow: mega ? 1.65 : 1.85,
      crackleMix: 0.58,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.125,
      durSec: tailDur,
      f0: (mega ? 1050 : 1220) * jit,
      f1: 46,
      q: 0.65,
      mode: 'lp',
      amp: mega ? 0.68 : 0.52,
      attackSec: 0.052,
      decayPow: mega ? 1.65 : 1.85,
      crackleMix: 0.58,
    },
    rng,
  )

  // Cascading heavy concrete slab crashes, twisted steel groans & raining debris shower!
  const debrisCount = mega ? 76 : 44
  for (let d = 0; d < debrisCount; d++) {
    const td = 0.24 + Math.pow(rng(), 1.15) * (mega ? 2.95 : 1.95)
    const amp = (0.05 + rng() * (mega ? 0.14 : 0.1)) * Math.max(0.16, 1 - td / dur)
    const ch = rng() < 0.5 ? tailL : tailR
    const other = ch === tailL ? tailR : tailL
    const isHeavySlab = mega && d % 5 === 0
    const f0 = isHeavySlab ? 420 + rng() * 680 : 1450 + rng() * 4400
    const dDur = isHeavySlab ? 0.055 + rng() * 0.07 : 0.012 + rng() * 0.024
    addNoiseBurst(
      ch,
      sr,
      {
        startSec: td,
        durSec: dDur,
        f0,
        f1: isHeavySlab ? 110 : 420,
        q: isHeavySlab ? 0.9 : 1.5,
        mode: isHeavySlab ? 'lp' : 'bp',
        amp,
        attackSec: 0.0008,
        crackleMix: 0.72,
      },
      rng,
    )
    addNoiseBurst(
      other,
      sr,
      {
        startSec: td + 0.0008,
        durSec: dDur,
        f0: f0 * 0.95,
        f1: isHeavySlab ? 105 : 400,
        q: isHeavySlab ? 0.9 : 1.4,
        mode: isHeavySlab ? 'lp' : 'bp',
        amp: amp * 0.42,
        attackSec: 0.0008,
        crackleMix: 0.66,
      },
      rng,
    )
  }

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      lateralL: latL,
      lateralR: latR,
      tailL,
      tailR,
      earlyGain: 0.26,
      groundGain: 0.24,
      wallGain: 0.32,
      width: 1.18,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.28)
    R[i] = softClip(R[i], 1.28)
  }
  return finalizeStereo(L, R, sr, 0.98, 80)
}

// ============================================================================
// ALTERNATE FUTURISTIC AMMO MODES (5.56 AP, BOLTER M-RPG, CRYO-STASIS, SINGULARITY)
// ============================================================================

/** Tactile mechanical ammo-selector & breech-lock switch with subtle mode signature */
export function synthAmmoSwitch(
  sr: number,
  mode:
    | 'standard'
    | 'ap'
    | 'bolter'
    | 'cryo'
    | 'singularity'
    | 'dragons_breath'
    | 'breacher'
    | 'disintegrator'
    | 'saw_diag'
    | 'saw_vert',
): Float32Array {
  const rng = makeRng(
    mode === 'bolter'
      ? 91201
      : mode === 'cryo'
        ? 91202
        : mode === 'singularity'
          ? 91203
          : mode === 'ap'
            ? 91204
            : mode === 'dragons_breath'
              ? 91205
              : mode === 'breacher'
                ? 91206
                : mode === 'disintegrator'
                  ? 91207
                  : mode === 'saw_diag'
                    ? 91208
                    : mode === 'saw_vert'
                      ? 91209
                      : 91200,
  )

  if (mode === 'saw_diag' || mode === 'saw_vert') {
    // Precision machined-steel rotary jaw collar indexing: detent release -> steel bearing/rail turn -> heavy lock-in!
    const dur = 0.22
    const len = Math.floor(sr * dur)
    const out = new Float32Array(len)
    const pitch = mode === 'saw_vert' ? 1.08 : 0.96
    addMechClick(
      out,
      sr,
      {
        startSec: 0.004,
        bodyHz: 420 * pitch,
        midHz: 2150 * pitch,
        hiHz: 5200 * pitch,
        durSec: 0.014,
        amp: 0.62,
        thud: 0.34,
        metalness: 0.62,
      },
      rng,
    )
    addRailScrape(out, sr, 0.022, 0.078, 1050 * pitch, 2650 * pitch, 0.52, 185, rng)
    addMechClick(
      out,
      sr,
      {
        startSec: 0.106,
        bodyHz: 295 * pitch,
        midHz: 1760 * pitch,
        hiHz: 4650 * pitch,
        durSec: 0.022,
        amp: 0.88,
        thud: 0.62,
        metalness: 0.68,
        reboundMs: 3.2,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.86, 20)
  }

  if (mode === 'disintegrator') {
    // X-4 Max-Setting safety interlock throw + brief HV capacitor-bank arc lock + thermal emitter aperture click!
    const dur = 0.28
    const len = Math.floor(sr * dur)
    const out = new Float32Array(len)
    addMechClick(
      out,
      sr,
      {
        startSec: 0.004,
        bodyHz: 460,
        midHz: 2350,
        hiHz: 5750,
        durSec: 0.015,
        amp: 0.68,
        thud: 0.38,
        metalness: 0.58,
      },
      rng,
    )
    // Short gritty HV capacitor discharge tick & thermal shutter slide (ZERO musical sine sweep!)
    addRailScrape(out, sr, 0.022, 0.056, 1250, 3100, 0.38, 160, rng)
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.048,
        durSec: 0.13,
        f0: 5400,
        f1: 1650,
        q: 1.35,
        mode: 'bp',
        amp: 0.34,
        attackSec: 0.006,
        decayPow: 1.9,
        crackleMix: 0.62,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.092,
        bodyHz: 265,
        midHz: 1580,
        hiHz: 4350,
        durSec: 0.02,
        amp: 0.82,
        thud: 0.56,
        metalness: 0.62,
        reboundMs: 3.0,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.85, 22)
  }

  if (mode === 'dragons_breath' || mode === 'breacher') {
    // Grounded 12-Ga steel loading-gate slide + heavy brass-rimmed shell seat & tube-spring lock!
    const dur = 0.26
    const len = Math.floor(sr * dur)
    const out = new Float32Array(len)
    const heavy = mode === 'breacher'
    addRailScrape(out, sr, 0.008, 0.068, heavy ? 860 : 1020, heavy ? 2050 : 2350, 0.48, 165, rng)
    addMechClick(
      out,
      sr,
      {
        startSec: 0.082,
        bodyHz: heavy ? 220 : 285,
        midHz: heavy ? 1360 : 1580,
        hiHz: 4150,
        durSec: 0.022,
        amp: 0.88,
        thud: heavy ? 0.78 : 0.58,
        metalness: 0.54,
        reboundMs: 3.2,
      },
      rng,
    )
    addMechClick(
      out,
      sr,
      {
        startSec: 0.132,
        bodyHz: 440,
        midHz: 1920,
        hiHz: 4750,
        durSec: 0.013,
        amp: 0.44,
        thud: 0.24,
        metalness: 0.52,
      },
      rng,
    )
    return finalizeMono(out, sr, 0.86, 20)
  }

  if (mode === 'cryo') {
    // K-50 Cryo-Stasis breech engagement: heavy steel selector throw -> rail slide -> breech lock -> pressurized LN2 chill hiss & frost seal!
    const dur = 0.34
    const len = Math.floor(sr * dur)
    const out = new Float32Array(len)

    // 1. Heavy steel selector detent click + mechanical cryo-feed slide
    addMechClick(
      out,
      sr,
      {
        startSec: 0.004,
        bodyHz: 380,
        midHz: 1980,
        hiHz: 4950,
        durSec: 0.016,
        amp: 0.68,
        thud: 0.42,
        metalness: 0.58,
        reboundMs: 2.8,
      },
      rng,
    )
    addRailScrape(out, sr, 0.022, 0.064, 880, 2450, 0.44, 175, rng)

    // 2. Solid K-50 cryogenic breech manifold seat & lock
    addMechClick(
      out,
      sr,
      {
        startSec: 0.084,
        bodyHz: 255,
        midHz: 1380,
        hiHz: 3850,
        durSec: 0.024,
        amp: 0.86,
        thud: 0.64,
        metalness: 0.54,
        reboundMs: 3.6,
      },
      rng,
    )

    // 3. Crisp pressurized liquid-nitrogen manifold chill purge hiss ("PSSSShh!")
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.092,
        durSec: 0.21,
        f0: 9400,
        f1: 2550,
        q: 1.18,
        mode: 'bp',
        amp: 0.54,
        attackSec: 0.005,
        decayPow: 1.65,
        crackleMix: 0.26,
      },
      rng,
    )
    addNoiseBurst(
      out,
      sr,
      {
        startSec: 0.096,
        durSec: 0.16,
        f0: 7800,
        f1: 4200,
        q: 0.9,
        mode: 'hp',
        amp: 0.28,
        attackSec: 0.006,
        decayPow: 1.85,
      },
      rng,
    )

    // 4. Delicate flash-frost micro-crystallization ticks as sub-zero feed chills the breech
    for (let c = 0; c < 6; c++) {
      const tc = 0.108 + c * 0.026 + rng() * 0.012
      const fIce = 3400 + rng() * 4400
      addModes(
        out,
        sr,
        tc,
        [
          [fIce, 0.007 + rng() * 0.005, 0.09],
          [Math.min(sr * 0.42, fIce * 1.52), 0.005, 0.06],
        ],
        rng,
        0.03,
      )
    }

    // 5. Crisp high-pressure check-valve lock-in click
    addMechClick(
      out,
      sr,
      {
        startSec: 0.252,
        bodyHz: 520,
        midHz: 2650,
        hiHz: 6150,
        durSec: 0.013,
        amp: 0.52,
        thud: 0.24,
        metalness: 0.62,
      },
      rng,
    )

    return finalizeMono(out, sr, 0.9, 14)
  }

  if (mode === 'ap') {
    // VX-07 5.56mm Tungsten AP: crisp selector detent -> rapid nanobot tungsten-core assembly clicks -> hardened steel breech lock
    const dur = 0.25
    const len = Math.floor(sr * dur)
    const out = new Float32Array(len)

    addMechClick(
      out,
      sr,
      {
        startSec: 0.004,
        bodyHz: 520,
        midHz: 2680,
        hiHz: 6200,
        durSec: 0.014,
        amp: 0.62,
        thud: 0.28,
        metalness: 0.64,
        reboundMs: 2.2,
      },
      rng,
    )
    // Rapid micro-mechanical nanobot assembly ticks stepping upward into hardened tungsten lock
    for (let c = 0; c < 4; c++) {
      const tc = 0.024 + c * 0.013
      const fCore = 2400 + c * 620 + rng() * 180
      addModes(
        out,
        sr,
        tc,
        [
          [fCore, 0.008, 0.14],
          [Math.min(sr * 0.42, fCore * 1.48), 0.005, 0.08],
        ],
        rng,
        0.02,
      )
    }
    addMechClick(
      out,
      sr,
      {
        startSec: 0.082,
        bodyHz: 410,
        midHz: 2240,
        hiHz: 5850,
        durSec: 0.018,
        amp: 0.78,
        thud: 0.42,
        metalness: 0.68,
        reboundMs: 2.8,
      },
      rng,
    )
    // Crisp hardened-tungsten confirmation shimmer
    const toneStart = Math.floor(0.08 * sr)
    let ph = 0
    for (let i = toneStart; i < len; i++) {
      const t = (i - toneStart) / sr
      const u = t / (dur - 0.08)
      const env = Math.min(1, t / 0.005) * Math.pow(1 - u, 2.2)
      const f = 1320 * Math.pow(940 / 1320, u)
      ph += (2 * Math.PI * f) / sr
      out[i] += Math.sin(ph) * env * 0.18
    }
    return finalizeMono(out, sr, 0.86, 12)
  }

  const dur = 0.24
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)

  // Crisp metallic detent snap + slide lock
  addNoiseBurst(
    out,
    sr,
    { startSec: 0.004, durSec: 0.028, f0: 4200, f1: 1650, q: 1.8, mode: 'bp', amp: 0.52, crackleMix: 0.45 },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    { startSec: 0.068, durSec: 0.036, f0: 2900, f1: 1100, q: 1.5, mode: 'bp', amp: 0.62, crackleMix: 0.4 },
    rng,
  )

  // Mode-distinctive subtle futuristic lock-in confirmation cue
  const toneStart = Math.floor(0.055 * sr)
  let ph1 = 0
  let ph2 = 0
  for (let i = toneStart; i < len; i++) {
    const t = (i - toneStart) / sr
    const u = t / (dur - 0.055)
    const env = Math.min(1, t / 0.008) * Math.pow(1 - u, 1.9)
    if (mode === 'bolter') {
      const f = 190 * Math.pow(72 / 190, u)
      ph1 += (2 * Math.PI * f) / sr
      out[i] += Math.sin(ph1) * env * 0.42
    } else if (mode === 'singularity') {
      const f1 = 240 * Math.pow(88 / 240, u)
      const f2 = 480 * Math.pow(176 / 480, u)
      ph1 += (2 * Math.PI * f1) / sr
      ph2 += (2 * Math.PI * f2) / sr
      out[i] += (Math.sin(ph1) * 0.36 + Math.sin(ph2) * 0.18) * env
    } else {
      const f = 820 * Math.pow(520 / 820, u)
      ph1 += (2 * Math.PI * f) / sr
      out[i] += Math.sin(ph1) * env * 0.22
    }
  }
  return finalizeMono(out, sr, 0.86, 12)
}

/** VX-07 5.56mm Tungsten Armor-Piercing shot: hotter supersonic whip-crack + tighter high-pressure bark + crisp steel bolt cycle */
export function synthVX07AP(sr: number, variant: number): StereoData {
  const rng = makeRng(0x10556a0 + variant * 8231)
  const len = Math.floor(sr * 0.58)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.968 + rng() * 0.064

  const svfCrack = new SVF()
  const svfAirSnap = new SVF()
  const svfBark = new SVF()
  const svfBody = new SVF()
  const svfChest = new SVF()
  const dryLen = Math.floor(sr * 0.16)
  for (let i = 0; i < dryLen; i++) {
    const t = i / sr
    // 1. Faster, sharper hot-loaded AP Friedlander N-wave shock front
    const shock = friedlander(t, 0.0018 * jit, 2.15, 0.00004)
    const punch = friedlander(t - 0.0004, 0.0088 * jit, 2.55, 0.00018)
    // 2. Tighter high-pressure sternum punch
    const subNoise =
      svfChest.process(white(rng) * 0.72 + crackle(rng, 2.2) * 0.72, 235 * jit, 0.78, sr, 'lp') *
      (t < 0.0006 ? t / 0.0006 : 1) *
      Math.exp(-t * 31)
    // 3. Blistering hyper-velocity tungsten air-splitting crack (2.6 - 13 kHz!)
    const snapEnv = (t < 0.00011 ? t / 0.00011 : 1) * Math.exp(-t * 112)
    const snap = svfCrack.process(
      white(rng) * 0.3 + crackle(rng, 1.95) * 1.92,
      (6400 - 3100 * Math.min(1, t * 44)) * jit,
      0.72,
      sr,
      'bp',
    )
    const airWhip =
      svfAirSnap.process(crackle(rng, 1.88) * 2.15 + white(rng) * 0.26, 8200 * jit, 0.85, sr, 'hp') *
      Math.exp(-t * 135)
    // 4. Sharper high-pressure tungsten chamber bark (740 - 2350 Hz)
    const barkEnv = (t < 0.00055 ? t / 0.00055 : 1) * Math.exp(-t * 38)
    const bark = svfBark.process(
      white(rng) * 0.44 + crackle(rng, 2.3) * 1.62,
      (2150 * Math.exp(-t * 16) + 720) * jit,
      0.88,
      sr,
      'bp',
    )
    // 5. Focused supersonic propellant jet
    const bodyEnv = (t < 0.0008 ? t / 0.0008 : 1) * Math.exp(-t * 24)
    const body = svfBody.process(
      white(rng) * 0.48 + crackle(rng, 2.6) * 1.38,
      (3600 * Math.exp(-t * 14) + 340) * jit,
      0.68,
      sr,
      'lp',
    )

    const mix =
      shock * 1.42 +
      punch * 1.06 +
      subNoise * 0.82 +
      snap * snapEnv * 2.65 +
      airWhip * 1.56 +
      bark * barkEnv * 1.62 +
      body * bodyEnv * 1.08
    dry[i] += softClip(mix, 1.95, 0.14)
  }

  // Intense micro-N-wave high-velocity muzzle crackle
  addSupersonicCrackle(
    dry,
    sr,
    {
      startSec: 0.0014,
      durSec: 0.088,
      rateHz: 920,
      amp: 0.64,
      widthMsMin: 0.055,
      widthMsMax: 0.24,
      decayPow: 2.15,
      fHigh: 8800,
      fLow: 1350,
    },
    rng,
  )

  // True stereo downrange hyper-velocity tungsten flight crackle & arid slapback
  addSupersonicCrackle(
    tailL,
    sr,
    {
      startSec: 0.014,
      durSec: 0.39,
      rateHz: 480,
      amp: 0.4,
      widthMsMin: 0.1,
      widthMsMax: 0.44,
      decayPow: 1.95,
      fHigh: 6100,
      fLow: 680,
    },
    rng,
  )
  addSupersonicCrackle(
    tailR,
    sr,
    {
      startSec: 0.017,
      durSec: 0.41,
      rateHz: 460,
      amp: 0.4,
      widthMsMin: 0.1,
      widthMsMax: 0.46,
      decayPow: 1.95,
      fHigh: 5900,
      fLow: 640,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.018,
      durSec: 0.36,
      f0: 3600 * jit,
      f1: 360,
      q: 0.64,
      mode: 'lp',
      amp: 0.26,
      attackSec: 0.004,
      decayPow: 2.25,
      crackleMix: 0.58,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.022,
      durSec: 0.38,
      f0: 3450 * jit,
      f1: 340,
      q: 0.64,
      mode: 'lp',
      amp: 0.26,
      attackSec: 0.005,
      decayPow: 2.25,
      crackleMix: 0.58,
    },
    rng,
  )

  // Crisp high-pressure steel bolt carrier reciprocation + subtle metallic tungsten ping
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.009,
      bodyHz: 510,
      midHz: 2620,
      hiHz: 6350,
      durSec: 0.014,
      amp: 0.4,
      thud: 0.24,
      metalness: 0.64,
      reboundMs: 2.5,
    },
    rng,
  )
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.041,
      bodyHz: 560,
      midHz: 2880,
      hiHz: 6800,
      durSec: 0.015,
      amp: 0.36,
      thud: 0.26,
      metalness: 0.64,
      reboundMs: 3.0,
    },
    rng,
  )
  addModes(
    mech,
    sr,
    0.012,
    [
      [520 * jit, 0.032, 0.036],
      [1120 * jit, 0.022, 0.026],
    ],
    rng,
    0.025,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.18,
      tailL,
      tailR,
      earlyGain: 0.28,
      groundGain: 0.21,
      wallGain: 0.25,
      width: 1.0,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.54)
    R[i] = softClip(R[i], 1.54)
  }
  return finalizeStereo(L, R, sr, 0.97, 22)
}

/** VX-07 18mm Mass-Reactive Gyrojet Bolter launch: heavy propellant kick + ignited micro-rocket motor hiss */
export function synthBolterShot(sr: number, variant: number): StereoData {
  const dur = 0.62
  const len = Math.floor(sr * dur)
  const rng = makeRng(92101 + variant * 131)
  const jit = 0.96 + rng() * 0.08
  const dry = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)

  // Stage 1: Heavy bolt-breech launch shockwave (deep chesty kick)
  let subPh = 0
  for (let i = 0; i < Math.floor(0.24 * sr); i++) {
    const t = i / sr
    const shock = friedlander(t, 0.0048, 2.2) * 0.96
    const f = 165 * jit * Math.pow(34 / 165, Math.min(1, t / 0.18))
    subPh += (2 * Math.PI * f) / sr
    const thump = Math.sin(subPh) * Math.exp(-t * 17) * 0.72
    dry[i] += shock + thump
  }
  addNoiseBurst(
    dry,
    sr,
    {
      startSec: 0.0002,
      durSec: 0.14,
      f0: 5400 * jit,
      f1: 220,
      q: 0.85,
      mode: 'lp',
      amp: 0.82,
      attackSec: 0.0002,
      decayPow: 1.9,
      crackleMix: 0.55,
      drive: 1.4,
    },
    rng,
  )
  // Stage 2: Secondary gyrojet rocket motor ignition whoosh (~24ms after muzzle clear)
  addNoiseBurst(
    dry,
    sr,
    {
      startSec: 0.022,
      durSec: 0.26,
      f0: 3600 * jit,
      f1: 680,
      q: 1.1,
      mode: 'bp',
      amp: 0.56,
      attackSec: 0.012,
      decayPow: 1.5,
      crackleMix: 0.62,
    },
    rng,
  )
  // Chunky mechanical bolt-carrier slam
  addNoiseBurst(
    latR,
    sr,
    { startSec: 0.036, durSec: 0.042, f0: 2400, f1: 780, q: 1.6, mode: 'bp', amp: 0.34, crackleMix: 0.35 },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    { startSec: 0.04, durSec: 0.48, f0: 1450 * jit, f1: 110, q: 0.7, mode: 'lp', amp: 0.42, decayPow: 2.0 },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    { startSec: 0.044, durSec: 0.48, f0: 1380 * jit, f1: 105, q: 0.7, mode: 'lp', amp: 0.42, decayPow: 2.0 },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    { lateralL: latL, lateralR: latR, tailL, tailR, earlyGain: 0.22, groundGain: 0.2, wallGain: 0.26 },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.24)
    R[i] = softClip(R[i], 1.24)
  }
  return finalizeStereo(L, R, sr, 0.96, 28)
}

/** Mass-reactive Micro-RPG impact detonation: razor-sharp shaped-charge crack + tight explosive thump */
export function synthBolterExplode(sr: number, variant: number): StereoData {
  const dur = 0.82
  const len = Math.floor(sr * dur)
  const rng = makeRng(92301 + variant * 179)
  const jit = 0.95 + rng() * 0.1
  const dry = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)

  let subPh = 0
  for (let i = 0; i < Math.floor(0.32 * sr); i++) {
    const t = i / sr
    const shock = friedlander(t, 0.0085, 2.0) * 1.15
    const f = 148 * jit * Math.pow(28 / 148, Math.min(1, t / 0.24))
    subPh += (2 * Math.PI * f) / sr
    dry[i] += shock + Math.sin(subPh) * Math.exp(-t * 13.5) * 0.88
  }
  addNoiseBurst(
    dry,
    sr,
    {
      startSec: 0,
      durSec: 0.28,
      f0: 6800 * jit,
      f1: 140,
      q: 0.75,
      mode: 'lp',
      amp: 0.95,
      attackSec: 0.0002,
      decayPow: 1.75,
      crackleMix: 0.65,
      drive: 1.5,
    },
    rng,
  )
  // Shrapnel zing & scorching debris pop
  addNoiseBurst(
    tailL,
    sr,
    { startSec: 0.055, durSec: 0.65, f0: 1850 * jit, f1: 90, q: 0.7, mode: 'lp', amp: 0.48, crackleMix: 0.5 },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    { startSec: 0.06, durSec: 0.65, f0: 1760 * jit, f1: 86, q: 0.7, mode: 'lp', amp: 0.48, crackleMix: 0.5 },
    rng,
  )
  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    { tailL, tailR, earlyGain: 0.24, groundGain: 0.22, wallGain: 0.28, width: 1.08 },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.28)
    R[i] = softClip(R[i], 1.28)
  }
  return finalizeStereo(L, R, sr, 0.96, 40)
}

/**
 * K-50 Cryo-Stasis Lance shot:
 * Heavy .50-class ballistic projectile launch (Friedlander muzzle shock + broadband breech concussion +
 * razor supersonic crack + K-50 steel bolt recoil) fused with an unmistakable sub-zero cryogenic signature:
 * icy-clean crystalline shock snap, muzzle-air flash-frost micro-fractures, glassy endothermic pressure bite,
 * dual-baffle lateral LN2 brake vents, frosted supersonic downrange wake, and right-panned cryo-valve purge.
 */
export function synthCryoShot(sr: number, variant: number): StereoData {
  const rng = makeRng(0x50c2000 + variant * 6271)
  const len = Math.floor(sr * 1.38)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.965 + rng() * 0.07

  const svfCrack = new SVF()
  const svfAirWhip = new SVF()
  const svfBark = new SVF()
  const svfCryoJet = new SVF()
  const svfSub = new SVF()
  const dryLen = Math.floor(sr * 0.44)

  // Clean glassy endothermic dispersion core (models sub-zero projectile freezing air on barrel exit — NOT a laser pew!)
  let dispPh1 = rng() * Math.PI * 2
  let dispPh2 = rng() * Math.PI * 2
  let subLockPh = 0
  for (let i = 0; i < dryLen; i++) {
    const t = i / sr

    // 1. Heavy .50-class ballistic projectile muzzle shock + deep pneumatic/sabot chest concussion
    const shockHi = friedlander(t, 0.0026 * jit, 1.95, 0.00004)
    const shockSub = friedlander(t - 0.0006, 0.022 * jit, 2.02, 0.00035)
    const subPunch =
      svfSub.process(white(rng) * 0.78 + crackle(rng, 2.2) * 0.72, 128 * jit, 0.82, sr, 'lp') *
      (t < 0.0014 ? t / 0.0014 : 1) *
      Math.exp(-t * 10.2)

    // 2. Razor-sharp, glassy supersonic sabot muzzle crack (cleaner & icier than hot powder!)
    const snapEnv = (t < 0.00013 ? t / 0.00013 : 1) * Math.exp(-t * 50)
    const snap = svfCrack.process(
      white(rng) * 0.22 + crackle(rng, 1.92) * 1.9,
      (7200 * Math.exp(-t * 14) + 1450) * jit,
      0.75,
      sr,
      'bp',
    )
    const airWhip =
      svfAirWhip.process(crackle(rng, 1.85) * 1.95 + white(rng) * 0.2, 8200 * jit, 0.85, sr, 'hp') *
      Math.exp(-t * 70)

    // 3. Tight, dry heavy rifle barrel report (leaves clean midrange pocket so the sub-zero coldness reads clearly!)
    const barkEnv = (t < 0.00075 ? t / 0.00075 : 1) * Math.exp(-t * 23)
    const bark = svfBark.process(
      white(rng) * 0.42 + crackle(rng, 2.4) * 1.38,
      (1780 * Math.exp(-t * 12) + 390) * jit,
      0.86,
      sr,
      'bp',
    )

    // 4. High-pressure cryogenic sublimation muzzle jet (sharp icy rush right behind the crack)
    const jetEnv = (t < 0.0025 ? t / 0.0025 : 1) * Math.exp(-t * 9.5)
    const cryoJet = svfCryoJet.process(
      white(rng) * 0.42 + crackle(rng, 2.1) * 1.35,
      (9400 * Math.exp(-t * 7.2) + 2150) * jit,
      1.05,
      sr,
      'bp',
    )

    const mix =
      shockHi * 1.32 +
      shockSub * 1.08 +
      subPunch * 1.02 +
      snap * snapEnv * 2.38 +
      airWhip * 1.42 +
      bark * barkEnv * 1.18 +
      cryoJet * jetEnv * 0.96
    dry[i] += softClip(mix, 1.54, 0.09)

    // 5. Post-clip crystal-clean endothermic thermal-shock dispersion & glassy sub-zero barrel ping!
    // Models rapid thermal contraction & black-ice acoustic dispersion on muzzle exit (zero muddy clipping!)
    if (t < 0.24) {
      // Fast glassy downward acoustic dispersion (like a bullet snapping through frozen steel/ice — dies cleanly in ~115ms)
      const fDisp = (2450 * Math.exp(-t * 28) + 240) * jit
      const fDisp2 = fDisp * 1.63
      dispPh1 += (2 * Math.PI * fDisp) / sr
      dispPh2 += (2 * Math.PI * fDisp2) / sr
      const dispEnv = (t < 0.0018 ? t / 0.0018 : 1) * Math.exp(-t * 19.5)
      // Brief clean sub-zero pressure drop core right behind the muzzle blast
      const fSub = (135 * Math.exp(-t * 16) + 46) * jit
      subLockPh += (2 * Math.PI * fSub) / sr
      const subDrop = Math.sin(subLockPh) * (t < 0.004 ? t / 0.004 : 1) * Math.exp(-t * 18) * 0.22
      dry[i] += (Math.sin(dispPh1) * 0.16 + Math.sin(dispPh2) * 0.1) * dispEnv + subDrop
    }
  }

  // 6. Post-clip razor-clean muzzle-air flash-frost fractures & super-chilled crystalline sheen!
  // Kept AFTER the ballistic softClip so every microscopic ice-snap sparkles vividly on top of the rifle boom!
  addModes(
    dry,
    sr,
    0.0018,
    [
      [2180 * jit, 0.055, 0.12],
      [3490 * jit, 0.042, 0.11],
      [5380 * jit, 0.032, 0.095],
      [7820 * jit, 0.022, 0.075],
    ],
    rng,
    0.03,
    0.14,
  )
  for (let c = 0; c < 18; c++) {
    const u = c / 18
    const tc = 0.004 + Math.pow(u, 1.32) * 0.22 + rng() * 0.008
    const fIce = (3100 + rng() * 6200) * jit
    const dec = 0.007 + rng() * 0.016
    const amp = (0.14 + rng() * 0.14) * Math.max(0.24, 1 - u * 0.72)
    addModes(
      dry,
      sr,
      tc,
      [
        [fIce, dec, amp],
        [Math.min(sr * 0.43, fIce * (1.43 + rng() * 0.24)), dec * 0.68, amp * 0.74],
      ],
      rng,
      0.035,
    )
    addNoiseBurst(
      dry,
      sr,
      {
        startSec: tc,
        durSec: 0.0045 + rng() * 0.006,
        f0: Math.min(sr * 0.42, fIce * 1.15),
        f1: fIce * 0.58,
        q: 2.4,
        mode: 'bp',
        amp: amp * 1.3,
        attackSec: 0.00016,
        crackleMix: 0.88,
      },
      rng,
    )
  }

  // 7. Wide stereo dual-baffle lateral muzzle brake: supersonic blast + pressurized liquid-nitrogen vent jets!
  addSupersonicCrackle(
    latL,
    sr,
    {
      startSec: 0.001,
      durSec: 0.155,
      rateHz: 720,
      amp: 0.56,
      widthMsMin: 0.06,
      widthMsMax: 0.34,
      decayPow: 1.9,
      fHigh: 10200,
      fLow: 1250,
    },
    rng,
  )
  addSupersonicCrackle(
    latR,
    sr,
    {
      startSec: 0.0014,
      durSec: 0.155,
      rateHz: 720,
      amp: 0.56,
      widthMsMin: 0.06,
      widthMsMax: 0.34,
      decayPow: 1.9,
      fHigh: 9900,
      fLow: 1200,
    },
    rng,
  )
  // Sharp pressurized LN2 sublimation blast venting sideways out left & right brake baffles
  addNoiseBurst(
    latL,
    sr,
    {
      startSec: 0.005,
      durSec: 0.34,
      f0: 11200 * jit,
      f1: 2350,
      q: 1.25,
      mode: 'bp',
      amp: 0.5,
      attackSec: 0.0025,
      decayPow: 1.75,
      crackleMix: 0.34,
    },
    rng,
  )
  addNoiseBurst(
    latR,
    sr,
    {
      startSec: 0.008,
      durSec: 0.35,
      f0: 10700 * jit,
      f1: 2250,
      q: 1.25,
      mode: 'bp',
      amp: 0.5,
      attackSec: 0.0025,
      decayPow: 1.75,
      crackleMix: 0.34,
    },
    rng,
  )
  // High airy frost-sizzle sheen on lateral vents
  addNoiseBurst(
    latL,
    sr,
    {
      startSec: 0.012,
      durSec: 0.28,
      f0: 8800 * jit,
      f1: 4600,
      q: 0.9,
      mode: 'hp',
      amp: 0.26,
      decayPow: 1.95,
    },
    rng,
  )
  addNoiseBurst(
    latR,
    sr,
    {
      startSec: 0.015,
      durSec: 0.29,
      f0: 8500 * jit,
      f1: 4400,
      q: 0.9,
      mode: 'hp',
      amp: 0.26,
      decayPow: 1.95,
    },
    rng,
  )

  // 8. Stereo supersonic frosted projectile downrange wake + desert canyon thunder reflection (22ms - 1.32s)
  addSupersonicCrackle(
    tailL,
    sr,
    {
      startSec: 0.022,
      durSec: 0.9,
      rateHz: 450,
      amp: 0.48,
      widthMsMin: 0.1,
      widthMsMax: 0.58,
      decayPow: 1.85,
      fHigh: 7200,
      fLow: 310,
    },
    rng,
  )
  addSupersonicCrackle(
    tailR,
    sr,
    {
      startSec: 0.028,
      durSec: 0.92,
      rateHz: 440,
      amp: 0.48,
      widthMsMin: 0.1,
      widthMsMax: 0.6,
      decayPow: 1.85,
      fHigh: 6900,
      fLow: 295,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.036,
      durSec: 1.12,
      f0: 2350 * jit,
      f1: 105,
      q: 0.62,
      mode: 'lp',
      amp: 0.38,
      attackSec: 0.01,
      decayPow: 1.95,
      crackleMix: 0.54,
      drive: 1.2,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.044,
      durSec: 1.16,
      f0: 2240 * jit,
      f1: 98,
      q: 0.62,
      mode: 'lp',
      amp: 0.38,
      attackSec: 0.012,
      decayPow: 1.95,
      crackleMix: 0.54,
      drive: 1.2,
    },
    rng,
  )
  // Frosty shimmering high-air ice vapor trail hanging in the canyon behind the lance
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.04,
      durSec: 0.56,
      f0: 7400 * jit,
      f1: 2050,
      q: 1.25,
      mode: 'bp',
      amp: 0.28,
      attackSec: 0.012,
      decayPow: 1.95,
      crackleMix: 0.68,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.046,
      durSec: 0.58,
      f0: 7100 * jit,
      f1: 1950,
      q: 1.25,
      mode: 'bp',
      amp: 0.28,
      attackSec: 0.014,
      decayPow: 1.95,
      crackleMix: 0.68,
    },
    rng,
  )
  // Subtle left/right frosted air-crystal micro-ticks in the chilled muzzle wake (70ms - 420ms)
  for (let w = 0; w < 8; w++) {
    const tw = 0.075 + w * 0.042 + rng() * 0.02
    const fw = (3800 + rng() * 4800) * jit
    const dst = w % 2 === 0 ? tailL : tailR
    const aw = 0.065 * Math.max(0.25, 1 - tw * 1.9)
    addModes(
      dst,
      sr,
      tw,
      [
        [fw, 0.008, aw],
        [Math.min(sr * 0.43, fw * 1.51), 0.006, aw * 0.65],
      ],
      rng,
      0.04,
    )
  }

  // 9. Heavy K-50 recoiling steel bolt mass + crisp cryogenic breech purge & valve reseal (right-of-center)
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.056,
      bodyHz: 300,
      midHz: 1240,
      hiHz: 3350,
      durSec: 0.024,
      amp: 0.36,
      thud: 0.5,
      metalness: 0.52,
      reboundMs: 4.0,
    },
    rng,
  )
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.142,
      bodyHz: 350,
      midHz: 1480,
      hiHz: 3850,
      durSec: 0.022,
      amp: 0.32,
      thud: 0.44,
      metalness: 0.52,
      reboundMs: 3.4,
    },
    rng,
  )
  // Tactile post-shot cryogenic breech relief hiss & check-valve snap ("psshh-tk!")
  addNoiseBurst(
    mech,
    sr,
    {
      startSec: 0.16,
      durSec: 0.165,
      f0: 9400 * jit,
      f1: 3100,
      q: 1.25,
      mode: 'bp',
      amp: 0.3,
      attackSec: 0.005,
      decayPow: 1.85,
      crackleMix: 0.28,
    },
    rng,
  )
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.295,
      bodyHz: 540,
      midHz: 2550,
      hiHz: 6050,
      durSec: 0.012,
      amp: 0.26,
      thud: 0.16,
      metalness: 0.62,
    },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.17,
      lateralL: latL,
      lateralR: latR,
      tailL,
      tailR,
      earlyGain: 0.3,
      groundGain: 0.23,
      wallGain: 0.28,
      width: 1.2,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.16)
    R[i] = softClip(R[i], 1.16)
  }
  return finalizeStereo(L, R, sr, 0.97, 45)
}

/**
 * Flash-freeze instant crystallization lock:
 * Kinetic cryo-capsule rupture impact -> crystal-clean black-ice acoustic dispersion wave ->
 * violent cascading brittle ice-lattice fractures racing head-to-toe -> pressurized LN2 sublimation rush ->
 * clean solid-ice lock thud & eerie settling thermal-contraction ticks (ZERO fairy chime, ZERO muddy rasp!).
 */
export function synthCryoFreeze(sr: number, variant: number): Float32Array {
  const dur = 1.08
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const rng = makeRng(0x50cf000 + variant * 1997)
  const jit = 0.955 + rng() * 0.09

  const svfImpact = new SVF()
  const svfCrack = new SVF()
  const svfLock = new SVF()

  // 1. Kinetic cryo-round impact & capsule burst (0 - 65ms) + clean glassy black-ice acoustic dispersion + solid lock thud (240ms)
  let iceDispPh1 = rng() * Math.PI * 2
  let iceDispPh2 = rng() * Math.PI * 2
  let lockPh = 0
  const bodyLen = Math.floor(sr * 0.56)
  for (let i = 0; i < bodyLen; i++) {
    const t = i / sr

    // Ballistic cryo-capsule strike & brittle shell rupture
    const strikeShock = friedlander(t, 0.0038 * jit, 2.3, 0.00007)
    const strikeBody =
      svfImpact.process(white(rng) * 0.72 + crackle(rng, 2.2) * 0.8, 260 * jit, 0.85, sr, 'lp') *
      Math.exp(-t * 32)
    const capsuleBurst =
      svfCrack.process(
        crackle(rng, 1.88) * 1.95 + white(rng) * 0.24,
        (7200 * Math.exp(-t * 15) + 1750) * jit,
        0.85,
        sr,
        'bp',
      ) * Math.exp(-t * 50)

    // Subtle glassy real black-ice flexural dispersion wave (kept delicate so it reads as resonant solid ice, NEVER a synth chirp!)
    const td = t - 0.012
    let iceDisp = 0
    if (td > 0 && td < 0.24) {
      const ud = td / 0.24
      const f1 = (1480 * Math.exp(-td * 13.5) + 96) * jit
      const f2 = (2560 * Math.exp(-td * 15.5) + 220) * jit
      iceDispPh1 += (2 * Math.PI * f1) / sr
      iceDispPh2 += (2 * Math.PI * f2) / sr
      const env = Math.min(1, td / 0.016) * Math.pow(1 - ud, 2.35)
      iceDisp = (Math.sin(iceDispPh1) * 0.14 + Math.sin(iceDispPh2) * 0.08) * env
    }

    // Decisive clean SOLID-ICE ENCASEMENT LOCK THUD at ~235ms (target freezes completely solid!)
    const tl = t - 0.235
    let lock = 0
    if (tl > 0 && tl < 0.22) {
      const lockShock = friedlander(tl, 0.015 * jit, 2.15, 0.00045)
      const fLock = (108 * Math.exp(-tl * 12) + 44) * jit
      lockPh += (2 * Math.PI * fLock) / sr
      const lockNoise =
        svfLock.process(white(rng) * 0.68 + crackle(rng, 2.25) * 0.85, 195 * jit, 0.85, sr, 'lp') *
        Math.exp(-tl * 16.5)
      lock = (lockShock * 0.86 + Math.sin(lockPh) * Math.exp(-tl * 19) * 0.34 + lockNoise * 0.68) * 0.92
    }

    const dryMix = strikeShock * 1.15 + strikeBody * 0.88 + capsuleBurst * 1.42 + lock
    out[i] += softClip(dryMix, 1.38, 0.05) + iceDisp
  }

  // 2. Violent rapid cascading brittle ice-lattice fractures racing head-to-toe across the target (38 razor snaps!)
  // Rising crystalline density & crispness as frost climbs up the armor & locks the head solid!
  for (let c = 0; c < 38; c++) {
    const u = c / 38
    const startSec = 0.006 + Math.pow(u, 1.12) * 0.34 + rng() * 0.01
    const fBase = (1950 + u * 4200 + rng() * 3400) * jit
    const dec = 0.007 + rng() * 0.016
    const amp = (0.15 + rng() * 0.16) * (0.68 + 0.52 * Math.sin(u * Math.PI))
    addModes(
      out,
      sr,
      startSec,
      [
        [fBase, dec, amp],
        [Math.min(sr * 0.43, fBase * (1.41 + rng() * 0.25)), dec * 0.68, amp * 0.74],
        [Math.min(sr * 0.44, fBase * (2.11 + rng() * 0.22)), dec * 0.46, amp * 0.4],
      ],
      rng,
      0.04,
    )
    addNoiseBurst(
      out,
      sr,
      {
        startSec,
        durSec: 0.005 + rng() * 0.01,
        f0: Math.min(sr * 0.42, fBase * 1.16),
        f1: fBase * 0.54,
        q: 2.4,
        mode: 'bp',
        amp: amp * 1.55,
        attackSec: 0.0002,
        decayPow: 2.25,
        crackleMix: 0.88,
        cracklePow: 2.0,
      },
      rng,
    )
  }

  // Crisp final jagged ice-shell encasement lock-crack right at the 0.235s freeze lock!
  addBoneFracture(out, sr, 0.228, 10, 0.046, 0.62, rng)
  addModes(
    out,
    sr,
    0.236,
    [
      [2680 * jit, 0.085, 0.16],
      [4120 * jit, 0.068, 0.14],
      [6240 * jit, 0.05, 0.11],
      [8950 * jit, 0.034, 0.08],
    ],
    rng,
    0.03,
    0.04,
  )

  // 3. Pressurized sub-zero sublimation cold-mist flash rush enveloping the body
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.003,
      durSec: 0.54,
      f0: 10200 * jit,
      f1: 2100,
      q: 1.1,
      mode: 'bp',
      amp: 0.48,
      attackSec: 0.005,
      decayPow: 1.75,
      crackleMix: 0.36,
    },
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.01,
      durSec: 0.42,
      f0: 8200 * jit,
      f1: 3600,
      q: 0.85,
      mode: 'hp',
      amp: 0.32,
      attackSec: 0.007,
      decayPow: 1.9,
      crackleMix: 0.32,
    },
    rng,
  )

  // 4. Haunting post-freeze settling thermal-contraction ice ticks (370ms - 980ms)
  for (let s = 0; s < 10; s++) {
    const ts = 0.37 + Math.pow(rng(), 0.92) * 0.58
    const fTick = (2800 + rng() * 5800) * jit
    const dec = 0.005 + rng() * 0.011
    const amp = (0.085 + rng() * 0.095) * Math.max(0.24, 1 - (ts - 0.35) * 1.05)
    addModes(
      out,
      sr,
      ts,
      [
        [fTick, dec, amp],
        [Math.min(sr * 0.43, fTick * 1.54), dec * 0.65, amp * 0.66],
      ],
      rng,
      0.04,
    )
    addNoiseBurst(
      out,
      sr,
      {
        startSec: ts,
        durSec: 0.004 + rng() * 0.005,
        f0: Math.min(sr * 0.42, fTick * 1.12),
        f1: fTick * 0.6,
        q: 2.5,
        mode: 'bp',
        amp: amp * 1.25,
        attackSec: 0.00015,
        crackleMix: 0.88,
      },
      rng,
    )
  }

  for (let i = 0; i < len; i++) out[i] = softClip(out[i], 1.15)
  return finalizeMono(out, sr, 0.95, 28)
}

/** Frozen ice statue chip / cryo surface impact vs catastrophic solid-ice statue shatter */
export function synthCryoShatter(sr: number, fullShatter: boolean, variant: number): Float32Array {
  const dur = fullShatter ? 1.16 : 0.44
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const rng = makeRng((fullShatter ? 0x50c5000 : 0x50c7000) + variant * 1747)
  const jit = 0.95 + rng() * 0.1

  const svfCore = new SVF()
  const svfSnap = new SVF()
  const svfAir = new SVF()
  const impLen = Math.floor(sr * (fullShatter ? 0.2 : 0.09))

  // 1. Explosive solid-ice core cleavage shock + brittle surface rupture (ZERO pure-sine boom!)
  for (let i = 0; i < impLen; i++) {
    const t = i / sr
    const shockHi = friedlander(t, (fullShatter ? 0.0032 : 0.0018) * jit, 2.15, 0.00005)
    const shockCore = friedlander(t - 0.0006, (fullShatter ? 0.014 : 0.0065) * jit, 2.1, 0.00025)
    const iceMass =
      svfCore.process(
        white(rng) * 0.72 + crackle(rng, 2.2) * 0.9,
        (fullShatter ? 220 : 340) * jit,
        0.85,
        sr,
        'lp',
      ) * Math.exp(-t * (fullShatter ? 14 : 28))
    const cleave =
      svfSnap.process(
        crackle(rng, 1.9) * 1.98 + white(rng) * 0.24,
        ((fullShatter ? 5200 : 6200) * Math.exp(-t * 14) + 1250) * jit,
        0.82,
        sr,
        'bp',
      ) * Math.exp(-t * (fullShatter ? 28 : 54))
    const airCrack =
      svfAir.process(crackle(rng, 1.85) * 1.95 + white(rng) * 0.2, 7400 * jit, 0.85, sr, 'hp') *
      Math.exp(-t * (fullShatter ? 46 : 78))
    const mix =
      shockHi * (fullShatter ? 1.28 : 1.05) +
      shockCore * (fullShatter ? 1.15 : 0.72) +
      iceMass * (fullShatter ? 1.22 : 0.78) +
      cleave * (fullShatter ? 1.75 : 1.38) +
      airCrack * (fullShatter ? 1.25 : 1.05)
    out[i] += softClip(mix, 1.65, 0.08)
  }

  // 2. Staggered brittle slab cleavage snaps + pressurized cold frost cloud burst
  addBoneFracture(
    out,
    sr,
    0.002,
    fullShatter ? 14 : 5,
    fullShatter ? 0.095 : 0.036,
    fullShatter ? 0.72 : 0.52,
    rng,
  )
  addNoiseBurst(
    out,
    sr,
    {
      startSec: 0.002,
      durSec: fullShatter ? 0.34 : 0.21,
      f0: (fullShatter ? 8800 : 9200) * jit,
      f1: fullShatter ? 1650 : 2400,
      q: 1.05,
      mode: 'bp',
      amp: fullShatter ? 0.44 : 0.34,
      attackSec: 0.002,
      decayPow: 1.8,
      crackleMix: 0.44,
    },
    rng,
  )

  if (fullShatter) {
    // Violent outward spray of splintering ice dust & crystalline micro-shards
    addSupersonicCrackle(
      out,
      sr,
      {
        startSec: 0.005,
        durSec: 0.42,
        rateHz: 540,
        amp: 0.48,
        widthMsMin: 0.06,
        widthMsMax: 0.28,
        decayPow: 1.75,
        fHigh: 10200,
        fLow: 1650,
      },
      rng,
    )

    // 3. Heavy solid ice chunks tumbling & clacking onto concrete/desert floor (with secondary bounces!)
    for (let b = 0; b < 14; b++) {
      const tHit = 0.09 + Math.pow(rng(), 1.25) * 0.68
      const fChunk = (480 + rng() * 980) * jit
      const amp = (0.24 + rng() * 0.22) * Math.max(0.28, 1 - tHit * 0.85)
      addMechClick(
        out,
        sr,
        {
          startSec: tHit,
          bodyHz: fChunk * 0.55,
          midHz: fChunk * 1.45,
          hiHz: Math.min(sr * 0.42, fChunk * 3.4),
          durSec: 0.016 + rng() * 0.012,
          amp,
          thud: 0.46,
          metalness: 0.36,
          reboundMs: rng() < 0.65 ? 28 + rng() * 58 : 0,
        },
        rng,
      )
      addModes(
        out,
        sr,
        tHit,
        [
          [fChunk * 1.85, 0.018 + rng() * 0.016, amp * 0.26],
          [Math.min(sr * 0.43, fChunk * 2.82), 0.012 + rng() * 0.012, amp * 0.18],
        ],
        rng,
        0.05,
      )
    }
  } else {
    // Small clipped ice chips bouncing off target/surface
    for (let b = 0; b < 4; b++) {
      const tHit = 0.045 + rng() * 0.24
      const fChunk = (820 + rng() * 1100) * jit
      addMechClick(
        out,
        sr,
        {
          startSec: tHit,
          bodyHz: fChunk * 0.5,
          midHz: fChunk * 1.6,
          hiHz: Math.min(sr * 0.42, fChunk * 3.6),
          durSec: 0.012,
          amp: 0.22 + rng() * 0.16,
          thud: 0.28,
          metalness: 0.42,
        },
        rng,
      )
    }
  }

  // 4. Sparkling cascading razor ice-splinters (inharmonic crystal modal pairs + Hertzian contact ticks — ZERO arcade sines!)
  const shards = fullShatter ? 36 : 14
  for (let s = 0; s < shards; s++) {
    const startSec = 0.006 + Math.pow(rng(), 1.38) * (fullShatter ? 0.92 : 0.28)
    const fBase = (2350 + rng() * 6200) * jit
    const dec = (fullShatter ? 0.012 : 0.008) + rng() * (fullShatter ? 0.028 : 0.014)
    const amp =
      (fullShatter ? 0.11 : 0.1) *
      (0.45 + rng() * 0.75) *
      Math.max(0.22, 1 - startSec * (fullShatter ? 0.85 : 2.2))
    addModes(
      out,
      sr,
      startSec,
      [
        [fBase, dec, amp],
        [Math.min(sr * 0.43, fBase * (1.42 + rng() * 0.28)), dec * 0.7, amp * 0.72],
        [Math.min(sr * 0.44, fBase * (2.08 + rng() * 0.25)), dec * 0.48, amp * 0.36],
      ],
      rng,
      0.045,
    )
    addNoiseBurst(
      out,
      sr,
      {
        startSec,
        durSec: 0.004 + rng() * 0.007,
        f0: Math.min(sr * 0.42, fBase * 1.15),
        f1: fBase * 0.62,
        q: 2.5,
        mode: 'bp',
        amp: amp * 1.45,
        attackSec: 0.00018,
        crackleMix: 0.88,
      },
      rng,
    )
  }

  for (let i = 0; i < len; i++) out[i] = softClip(out[i], 1.24)
  return finalizeMono(out, sr, 0.95, 32)
}

/** M-90 Singularity Generator fire: heavy EM coil release + diving gravitational warp whoomp */
export function synthSingularityShot(sr: number, variant: number): StereoData {
  const dur = 0.86
  const len = Math.floor(sr * dur)
  const rng = makeRng(94101 + variant * 163)
  const jit = 0.96 + rng() * 0.08
  const dry = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)

  let phBass = 0
  let phMid = 0
  let phHigh = 0
  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = t / dur
    const snap = friedlander(t, 0.0055, 2.2) * 0.78
    const fBass = 170 * jit * Math.pow(34 / 170, Math.min(1, t / 0.36))
    const fMid = 520 * jit * Math.pow(92 / 520, Math.min(1, t / 0.42))
    const fHigh = 1880 * jit * Math.pow(340 / 1880, Math.min(1, t / 0.3))
    phBass += (2 * Math.PI * fBass) / sr
    phMid += (2 * Math.PI * fMid) / sr
    phHigh += (2 * Math.PI * fHigh) / sr
    const wobble = 0.78 + 0.22 * Math.sin(2 * Math.PI * 19 * t)
    const bass = Math.sin(phBass) * Math.exp(-t * 5.2) * 0.86 * wobble
    const mid = Math.sin(phMid) * Math.exp(-t * 7.5) * 0.38
    const high = Math.sin(phHigh) * Math.exp(-t * 11) * 0.26
    dry[i] += snap + (bass + mid + high) * (1 - u * 0.4)
  }
  addNoiseBurst(
    dry,
    sr,
    {
      startSec: 0,
      durSec: 0.26,
      f0: 5200 * jit,
      f1: 180,
      q: 1.0,
      mode: 'lp',
      amp: 0.68,
      attackSec: 0.0004,
      crackleMix: 0.48,
      drive: 1.35,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    { startSec: 0.04, durSec: 0.68, f0: 980 * jit, f1: 72, q: 0.9, mode: 'lp', amp: 0.48 },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    { startSec: 0.045, durSec: 0.68, f0: 920 * jit, f1: 68, q: 0.9, mode: 'lp', amp: 0.48 },
    rng,
  )
  const [L, R] = stereoizeGunshot(dry, sr, { tailL, tailR, earlyGain: 0.24, wallGain: 0.28, width: 1.2 }, rng)
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.24)
    R[i] = softClip(R[i], 1.24)
  }
  return finalizeStereo(L, R, sr, 0.96, 40)
}

/** Active micro-black-hole gravitational hum pulse (played spatially while vortex pulls objects inward) */
export function synthSingularityPulse(sr: number): Float32Array {
  const dur = 0.62
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const rng = makeRng(94301)
  let ph1 = 0
  let ph2 = 0
  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = t / dur
    const env = Math.sin(u * Math.PI)
    const f1 = 56 + 18 * Math.sin(u * Math.PI * 2)
    const f2 = 168 + 64 * u
    ph1 += (2 * Math.PI * f1) / sr
    ph2 += (2 * Math.PI * f2) / sr
    out[i] = (Math.sin(ph1) * 0.68 + Math.sin(ph2) * 0.24) * env
  }
  addNoiseBurst(
    out,
    sr,
    { startSec: 0.04, durSec: 0.52, f0: 420, f1: 1250, q: 1.8, mode: 'bp', amp: 0.22, attackSec: 0.16 },
    rng,
  )
  return finalizeMono(out, sr, 0.88, 25)
}

/** Singularity Hawking collapse: rising inward vacuum pinch -> colossal sub-bass shockwave burst! */
export function synthSingularityCollapse(sr: number, variant: number): StereoData {
  const dur = 1.35
  const len = Math.floor(sr * dur)
  const rng = makeRng(94501 + variant * 193)
  const jit = 0.96 + rng() * 0.08
  const dry = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)

  // Brief 85ms inward vacuum suction pinch right before detonation!
  const pinchLen = Math.floor(0.085 * sr)
  let pPh = 0
  for (let i = 0; i < pinchLen; i++) {
    const u = i / pinchLen
    const f = 140 + u * u * 1120
    pPh += (2 * Math.PI * f) / sr
    dry[i] += Math.sin(pPh) * u * u * 0.42
  }
  // Colossal Hawking shockwave bass drop!
  let subPh = 0
  let ringPh = 0
  for (let i = pinchLen; i < len; i++) {
    const t = (i - pinchLen) / sr
    const shock = friedlander(t, 0.015, 1.75) * 1.18
    const fSub = 128 * jit * Math.pow(24 / 128, Math.min(1, t / 0.55))
    const fRing = 960 * jit * Math.pow(180 / 960, Math.min(1, t / 0.62))
    subPh += (2 * Math.PI * fSub) / sr
    ringPh += (2 * Math.PI * fRing) / sr
    dry[i] +=
      shock + Math.sin(subPh) * Math.exp(-t * 4.2) * 0.95 + Math.sin(ringPh) * Math.exp(-t * 7.5) * 0.26
  }
  addNoiseBurst(
    dry,
    sr,
    {
      startSec: 0.085,
      durSec: 0.52,
      f0: 5400 * jit,
      f1: 95,
      q: 0.72,
      mode: 'lp',
      amp: 0.92,
      attackSec: 0.0004,
      decayPow: 1.65,
      crackleMix: 0.56,
      drive: 1.4,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    {
      startSec: 0.14,
      durSec: 1.05,
      f0: 1400 * jit,
      f1: 58,
      q: 0.68,
      mode: 'lp',
      amp: 0.58,
      crackleMix: 0.48,
    },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    {
      startSec: 0.145,
      durSec: 1.05,
      f0: 1320 * jit,
      f1: 54,
      q: 0.68,
      mode: 'lp',
      amp: 0.58,
      crackleMix: 0.48,
    },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    { tailL, tailR, earlyGain: 0.28, groundGain: 0.26, wallGain: 0.32, width: 1.24 },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.28)
    R[i] = softClip(R[i], 1.28)
  }
  return finalizeStereo(L, R, sr, 0.98, 60)
}

/**
 * Heavy M-99 High Explosive Demolition Grenade (TRUE STEREO!):
 * Violently concussive overpressure slam, deep sub-bass cavity boom, tearing masonry/rebar collapse crunch,
 * and raining concrete slabs! Distinctly heavier & wider than a standard M-67 Frag.
 */
export function synthHeGrenadeBlast(sr: number, variant = 0): StereoData {
  const rng = makeRng(0x4e9901 + variant * 7919)
  const dur = 2.85
  const len = Math.floor(sr * dur)
  const dry = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.95 + rng() * 0.1
  const invSr = 1 / sr

  const subC = computeSvfCoeffs(74 * jit, 0.9, sr)
  const subA1 = subC.a1,
    subA2 = subC.a2,
    subA3 = subC.a3
  const midC = computeSvfCoeffs(640 * jit, 0.72, sr)
  const midA1 = midC.a1,
    midA2 = midC.a2,
    midA3 = midC.a3
  const hiC = computeSvfCoeffs(3600 * jit, 0.68, sr)
  const hiA1 = hiC.a1,
    hiA2 = hiC.a2,
    hiA3 = hiC.a3
  const subStep = Math.exp(-2.3 * invSr)
  const midStep = Math.exp(-3.8 * invSr)
  const hiStep = Math.exp(-15.5 * invSr)
  const thumpFreqStep = Math.exp(-7.5 * invSr)
  const thumpAmpStep = Math.exp(-3.1 * invSr)
  const shearStep = Math.exp(-4.2 * invSr)
  const latStep = Math.exp(-4.8 * invSr)
  const tailStep = Math.exp(-1.95 * invSr)
  const inv003 = 1 / 0.003
  const inv002 = 1 / 0.002
  let s1 = 0,
    s2 = 0,
    m1 = 0,
    m2 = 0,
    h1 = 0,
    h2 = 0
  let eSub = 1,
    eMid = 1,
    eHi = 1,
    eThumpFreq = 1,
    eThumpAmp = 1,
    eShear = 1,
    eLat = 1,
    eTail = 1
  let shearStarted = false
  let tailStarted = false

  const bodyCrackleLut = getCrackleLut(2.2)
  const hiCrackleLut = getCrackleLut(1.8)

  const coreLen = Math.floor(sr * 1.45)
  for (let i = 0; i < coreLen; i++) {
    const t = i * invSr
    const anchor = (i & 4095) === 0
    if (anchor) {
      eSub = Math.exp(-t * 2.3)
      eMid = Math.exp(-t * 3.8)
      eHi = Math.exp(-t * 15.5)
      eThumpFreq = Math.exp(-t * 7.5)
      eThumpAmp = Math.exp(-t * 3.1)
      eLat = Math.exp(-t * 4.8)
    } else {
      eSub *= subStep
      eMid *= midStep
      eHi *= hiStep
      eThumpFreq *= thumpFreqStep
      eThumpAmp *= thumpAmpStep
      eLat *= latStep
    }
    const shock = t < 0.08 ? friedlander(t, 0.0042 * jit, 1.9, 0.0001) * 1.55 : 0
    const concWave = t >= 0.002 ? friedlander(t - 0.002, 0.072 * jit, 1.65, 0.0014) * 1.45 : 0
    const subEnv = (t < 0.003 ? t * inv003 : 1) * eSub
    const midEnv = (t < 0.002 ? t * inv002 : 1) * eMid
    const hiEnv = eHi

    const nx = white(rng) * 0.75 + crackleFromLut(rng, bodyCrackleLut, 2.2) * 1.15
    const sv3 = nx - s2
    const sv1 = subA1 * s1 + subA2 * sv3
    const sv2 = s2 + subA2 * s1 + subA3 * sv3
    s1 = 2 * sv1 - s1
    s2 = 2 * sv2 - s2

    const mv3 = nx - m2
    const mv1 = midA1 * m1 + midA2 * mv3
    const mv2 = m2 + midA2 * m1 + midA3 * mv3
    m1 = 2 * mv1 - m1
    m2 = 2 * mv2 - m2

    const hx = crackleFromLut(rng, hiCrackleLut, 1.8) * 1.9 + white(rng) * 0.4
    const hv3 = hx - h2
    const hv1 = hiA1 * h1 + hiA2 * hv3
    const hv2 = h2 + hiA2 * h1 + hiA3 * hv3
    h1 = 2 * hv1 - h1
    h2 = 2 * hv2 - h2

    // Resonant sub-pressure chest thump (58Hz -> 24Hz)
    const thump = Math.sin(2 * Math.PI * (24 + 34 * eThumpFreq) * t) * eThumpAmp * 0.95
    // Structural concrete/steel shear wave after 35ms
    let shear = 0
    if (t > 0.035) {
      if (!shearStarted || anchor) {
        shearStarted = true
        eShear = Math.exp(-(t - 0.035) * 4.2)
      } else {
        eShear *= shearStep
      }
      shear = mv1 * eShear * 0.92
    }

    dry[i] = softClip(
      shock + concWave + sv2 * subEnv * 1.65 + thump + mv2 * midEnv * 1.15 + hv1 * hiEnv * 1.6 + shear,
      1.45,
    )

    if (t < 0.6) {
      latL[i] = (crackle(rng, 2.0) * 0.7 + white(rng) * 0.35) * eLat
      latR[i] = (crackle(rng, 2.0) * 0.7 + white(rng) * 0.35) * eLat
    }
    if (t > 0.04) {
      if (!tailStarted || anchor) {
        tailStarted = true
        eTail = Math.exp(-(t - 0.04) * 1.95)
      } else {
        eTail *= tailStep
      }
      const tEnv = eTail * 0.48
      tailL[i] = (sv2 * 0.65 + white(rng) * 0.25) * tEnv
      tailR[i] = (sv2 * 0.65 + white(rng) * 0.25) * tEnv
    }
  }

  // Heavy raining concrete slabs & torn rubble debris pattering down around the blast breach!
  for (let d = 0; d < 22; d++) {
    const td = 0.26 + Math.pow(rng(), 1.35) * 1.65
    if (td >= dur - 0.14) continue
    const heavy = d < 9
    const ch = rng() < 0.5 ? tailL : tailR
    const other = ch === tailL ? tailR : tailL
    const amp = (heavy ? 0.32 : 0.16) * (0.55 + rng() * 0.7)
    addNoiseBurst(
      ch,
      sr,
      {
        startSec: td,
        durSec: heavy ? 0.055 + rng() * 0.05 : 0.015 + rng() * 0.02,
        f0: heavy ? 380 + rng() * 480 : 1400 + rng() * 3200,
        f1: heavy ? 95 : 420,
        q: heavy ? 0.85 : 1.4,
        mode: heavy ? 'lp' : 'bp',
        amp,
        attackSec: 0.0008,
        crackleMix: 0.72,
      },
      rng,
    )
    addNoiseBurst(
      other,
      sr,
      {
        startSec: td + 0.001,
        durSec: heavy ? 0.045 : 0.014,
        f0: heavy ? 340 + rng() * 420 : 1300 + rng() * 2800,
        f1: 110,
        q: 1.0,
        mode: heavy ? 'lp' : 'bp',
        amp: amp * 0.4,
        attackSec: 0.0008,
        crackleMix: 0.65,
      },
      rng,
    )
  }

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      lateralL: latL,
      lateralR: latR,
      tailL,
      tailR,
      earlyGain: 0.24,
      groundGain: 0.22,
      wallGain: 0.28,
      width: 1.15,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.25)
    R[i] = softClip(R[i], 1.25)
  }
  return finalizeStereo(L, R, sr, 0.98, 72)
}

/**
 * Forever War Nova Bomb Detonation Audio (TRUE STEREO!):
 * Realistic, cataclysmic close-range mega-lightning strike & atmospheric implosion (ZERO cartoon synth sweeps!):
 * - Phase 1: Instantaneous microsecond dielectric arc SNAP + branching return-stroke cracks (ear-splitting whip-crack!)
 * - Phase 2: Supersonic superheated sky-rip / violent plasma air-tear shockwave
 * - Phase 3: Monumental chest-slamming seismic thunderclap + staggered rolling canyon thunder fractures
 * - Phase 4: Dry turbulent inward air-collapse & heavy secondary atmospheric pressure clap
 */
export function synthNovaDetonation(sr: number, mega = false, variant = 0): StereoData {
  const rng = makeRng((mega ? 0x00fa99 : 0x00fa11) + variant * 5233)
  const dur = mega ? 4.2 : 2.95
  const len = Math.floor(sr * dur)
  const dry = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const invSr = 1 / sr
  const jit = 0.96 + rng() * 0.08

  // Micro-staggered branching lightning return-stroke cracks (0..38ms)
  const strokeTimes = mega ? [0, 0.0038, 0.0095, 0.0175, 0.028, 0.041] : [0, 0.0036, 0.0092, 0.017]
  const strokeGains = mega ? [1.65, 1.15, 0.95, 0.78, 0.62, 0.45] : [1.48, 0.98, 0.76, 0.52]

  // Staggered rolling thunderbolt fractures across terrain/altitude (broadband — zero tonal hum!)
  const clapSpec: readonly [t0: number, pan: number, decay: number, fc: number, amp: number][] = mega
    ? [
        [0.14, -0.35, 4.6, 1350, 1.05],
        [0.31, 0.44, 3.8, 860, 0.92],
        [0.54, -0.52, 3.1, 520, 0.85],
        [0.88, 0.25, 2.5, 340, 0.95], // coincides with atmospheric collapse!
        [1.24, 0.58, 2.1, 210, 0.72],
        [1.68, -0.46, 1.75, 145, 0.58],
        [2.22, 0.34, 1.4, 98, 0.44],
      ]
    : [
        [0.12, -0.32, 5.4, 1480, 0.9],
        [0.29, 0.42, 4.4, 820, 0.76],
        [0.58, -0.22, 3.3, 380, 0.82], // coincides with atmospheric collapse!
        [0.92, 0.48, 2.5, 210, 0.58],
        [1.38, -0.38, 1.95, 125, 0.42],
      ]

  const implosionTime = mega ? 0.88 : 0.58

  // SVF filter banks: razor-sharp dielectric crack (HP/BP), supersonic air-tear (sweeping LP),
  // seismic thunder sub-body (deep LP), and rolling stereo thunder tails!
  const crackC = computeSvfCoeffs((mega ? 3800 : 4400) * jit, 0.72, sr)
  const subC = computeSvfCoeffs((mega ? 62 : 76) * jit, 0.84, sr)
  const rumbleC = computeSvfCoeffs((mega ? 135 : 165) * jit, 0.75, sr)
  const collapseC = computeSvfCoeffs((mega ? 95 : 120) * jit, 0.85, sr)
  const rushC = computeSvfCoeffs(1650 * jit, 0.82, sr)
  const latCrackC = computeSvfCoeffs((mega ? 2100 : 2500) * jit, 0.72, sr)
  const tailRollC = computeSvfCoeffs((mega ? 175 : 220) * jit, 0.78, sr)

  let ck1 = 0,
    ck2 = 0
  let tear1 = 0,
    tear2 = 0
  let sb1 = 0,
    sb2 = 0
  let rm1 = 0,
    rm2 = 0
  let col1 = 0,
    col2 = 0
  let rsh1 = 0,
    rsh2 = 0
  let lckL1 = 0,
    lckL2 = 0,
    lckR1 = 0,
    lckR2 = 0
  let trL1 = 0,
    trL2 = 0,
    trR1 = 0,
    trR2 = 0

  let lastTearFc = -1
  let tearA1 = 0,
    tearA2 = 0,
    tearA3 = 0

  const snapLut = getCrackleLut(1.65)
  const tearLut = getCrackleLut(2.15)
  const thunderLut = getCrackleLut(2.35)

  const tearFcRate = mega ? 4.4 : 6.2
  const tearAmpRate = mega ? 2.85 : 4.2
  const subDecayRate = mega ? 1.55 : 2.25
  const rumbleDecayRate = mega ? 1.15 : 1.7
  const crackDecayRate = mega ? 13.5 : 17.5
  const impAmpRate = mega ? 3.2 : 4.6

  const tearFcStep = Math.exp(-tearFcRate * invSr)
  const tearAmpStep = Math.exp(-tearAmpRate * invSr)
  const subDecayStep = Math.exp(-subDecayRate * invSr)
  const rumbleDecayStep = Math.exp(-rumbleDecayRate * invSr)
  const crackDecayStep = Math.exp(-crackDecayRate * invSr)
  const impAmpStep = Math.exp(-impAmpRate * invSr)

  let eTearFc = 1
  let eTearAmp = 1
  let eSub = 1
  let eRumble = 1
  let eCrack = 1
  let eImp = 1
  let impStarted = false

  // Precompute brownian low-pressure drift for authentic seismic thunder displacement
  let brown = 0

  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const anchor = (i & 4095) === 0
    if (anchor) {
      eTearFc = Math.exp(-t * tearFcRate)
      eTearAmp = Math.exp(-t * tearAmpRate)
      eSub = Math.exp(-t * subDecayRate)
      eRumble = Math.exp(-t * rumbleDecayRate)
      eCrack = Math.exp(-t * crackDecayRate)
    } else {
      eTearFc *= tearFcStep
      eTearAmp *= tearAmpStep
      eSub *= subDecayStep
      eRumble *= rumbleDecayStep
      eCrack *= crackDecayStep
    }

    const w0 = white(rng)
    brown = brown * 0.992 + w0 * 0.14

    // 1. Instantaneous hyper-sharp lightning dielectric arc SNAP + return-stroke cracks (ZERO sine sweep!)
    let boltSnap = 0
    if (t < 0.12) {
      for (let s = 0; s < strokeTimes.length; s++) {
        const dt = t - strokeTimes[s]
        if (dt >= 0 && dt < 0.045) {
          boltSnap += friedlander(dt, (s === 0 ? 0.0011 : 0.0019) * jit, 2.35, 0.00003) * strokeGains[s]
        }
      }
      const cx = crackleFromLut(rng, snapLut, 1.65) * 2.4 + w0 * 0.65
      const ckv3 = cx - ck2
      const ckv1 = crackC.a1 * ck1 + crackC.a2 * ckv3
      const ckv2 = ck2 + crackC.a2 * ck1 + crackC.a3 * ckv3
      ck1 = 2 * ckv1 - ck1
      ck2 = 2 * ckv2 - ck2
      // High-energy broadband arc snap (BP + HP component)
      const ckHp = cx - ckv2
      boltSnap += (ckv1 * 0.72 + ckHp * 0.55) * eCrack * (mega ? 1.45 : 1.25)
    }

    // 2. Violent supersonic sky-rip / superheated plasma tearing roar (decaying SVF 5400Hz -> 160Hz)
    let skyTear = 0
    if (t < 1.35) {
      const tearFc = ((mega ? 4800 : 5600) * eTearFc + 165) * jit
      if (lastTearFc < 0 || Math.abs(tearFc - lastTearFc) > tearFc * 0.008) {
        const cT = computeSvfCoeffs(tearFc, 0.66, sr)
        lastTearFc = tearFc
        tearA1 = cT.a1
        tearA2 = cT.a2
        tearA3 = cT.a3
      }
      const tx = crackleFromLut(rng, tearLut, 2.15) * 1.95 + w0 * 0.55
      const tv3 = tx - tear2
      const tv1 = tearA1 * tear1 + tearA2 * tv3
      const tv2 = tear2 + tearA2 * tear1 + tearA3 * tv3
      tear1 = 2 * tv1 - tear1
      tear2 = 2 * tv2 - tear2
      const tearAtk = t < 0.0018 ? t / 0.0018 : 1
      // Asymmetric saturation gives authentic ripping air-shock harmonic crunch
      skyTear = softClip((tv1 * 0.65 + tv2 * 0.85) * 1.35, 1.4) * tearAtk * eTearAmp * (mega ? 1.48 : 1.22)
    }

    // 3. Chest-crushing seismic thunder overpressure wave (broadband N-wave + deep 22-80Hz pressure)
    const nWave =
      t >= 0.0015 && t < 0.9
        ? friedlander(t - 0.0015, (mega ? 0.115 : 0.072) * jit, 1.65, 0.0012) * (mega ? 1.65 : 1.35)
        : 0
    const sx = w0 * 0.72 + crackleFromLut(rng, thunderLut, 2.35) * 1.15 + brown * 1.4
    const sv3 = sx - sb2
    const sv1 = subC.a1 * sb1 + subC.a2 * sv3
    const sv2 = sb2 + subC.a2 * sb1 + subC.a3 * sv3
    sb1 = 2 * sv1 - sb1
    sb2 = 2 * sv2 - sb2
    const subAtk = t < 0.004 ? t * 250 : 1
    const subThunder = sv2 * subAtk * eSub * (mega ? 1.72 : 1.38)

    // Mid-low rolling thunder body (80-220Hz broadband)
    const rmx = w0 * 0.55 + crackleFromLut(rng, thunderLut, 2.35) * 0.95
    const rmv3 = rmx - rm2
    const rmv1 = rumbleC.a1 * rm1 + rumbleC.a2 * rmv3
    const rmv2 = rm2 + rumbleC.a2 * rm1 + rumbleC.a3 * rmv3
    rm1 = 2 * rmv1 - rm1
    rm2 = 2 * rmv2 - rm2
    const midRumble = rmv2 * subAtk * eRumble * (mega ? 0.92 : 0.72)

    // 4. Dry atmospheric vacuum-collapse secondary thunderclap (NO sine drop, NO cartoon whoosh!)
    let collapse = 0
    const dtImp = t - implosionTime
    if (dtImp > -0.11 && dtImp < 0) {
      // Brief dry inward turbulent air-rush right before air slams shut
      const pre = Math.pow((dtImp + 0.11) / 0.11, 2.4)
      const rshv3 = w0 - rsh2
      const rshv1 = rushC.a1 * rsh1 + rushC.a2 * rshv3
      const rshv2 = rsh2 + rushC.a2 * rsh1 + rushC.a3 * rshv3
      rsh1 = 2 * rshv1 - rsh1
      rsh2 = 2 * rshv2 - rsh2
      collapse += rshv1 * pre * (mega ? 0.52 : 0.42)
    } else if (dtImp >= 0 && dtImp < 1.35) {
      if (!impStarted || anchor) {
        impStarted = true
        eImp = Math.exp(-dtImp * impAmpRate)
      } else {
        eImp *= impAmpStep
      }
      const impPulse = dtImp < 0.09 ? friedlander(dtImp, (mega ? 0.024 : 0.016) * jit, 1.85, 0.0005) : 0
      const clx = w0 * 0.75 + crackleFromLut(rng, thunderLut, 2.35) * 1.25
      const clv3 = clx - col2
      const clv1 = collapseC.a1 * col1 + collapseC.a2 * clv3
      const clv2 = col2 + collapseC.a2 * col1 + collapseC.a3 * clv3
      col1 = 2 * clv1 - col1
      col2 = 2 * clv2 - col2
      collapse += impPulse * (mega ? 1.35 : 1.05) + clv2 * eImp * (mega ? 1.28 : 0.96)
    }

    dry[i] = softClip(boltSnap + skyTear + nWave + subThunder + midRumble + collapse, 1.48)

    // 5. Wide stereo branching air-tear crackle (early shock)
    if (t < 0.75) {
      const envLat = Math.exp(-t * (mega ? 4.8 : 6.8))
      const lxL = crackleFromLut(rng, snapLut, 1.65) * 1.45 + white(rng) * 0.35
      const lv3L = lxL - lckL2
      const lv1L = latCrackC.a1 * lckL1 + latCrackC.a2 * lv3L
      const lv2L = lckL2 + latCrackC.a2 * lckL1 + latCrackC.a3 * lv3L
      lckL1 = 2 * lv1L - lckL1
      lckL2 = 2 * lv2L - lckL2

      const lxR = crackleFromLut(rng, snapLut, 1.65) * 1.45 + white(rng) * 0.35
      const lv3R = lxR - lckR2
      const lv1R = latCrackC.a1 * lckR1 + latCrackC.a2 * lv3R
      const lv2R = lckR2 + latCrackC.a2 * lckR1 + latCrackC.a3 * lv3R
      lckR1 = 2 * lv1R - lckR1
      lckR2 = 2 * lv2R - lckR2

      latL[i] = lv1L * envLat * (mega ? 0.85 : 0.68)
      latR[i] = lv1R * envLat * (mega ? 0.85 : 0.68)
    }

    // 6. Deep decorrelated stereo rolling thunder tail (canyon & sky reflections!)
    if (t > 0.06) {
      const tailEnv = Math.min(1, (t - 0.06) * 8) * Math.exp(-(t - 0.06) * (mega ? 0.92 : 1.38))
      const txL = white(rng) * 0.65 + crackleFromLut(rng, thunderLut, 2.35) * 0.95
      const tv3L = txL - trL2
      const tv1L = tailRollC.a1 * trL1 + tailRollC.a2 * tv3L
      const tv2L = trL2 + tailRollC.a2 * trL1 + tailRollC.a3 * tv3L
      trL1 = 2 * tv1L - trL1
      trL2 = 2 * tv2L - trL2

      const txR = white(rng) * 0.65 + crackleFromLut(rng, thunderLut, 2.35) * 0.95
      const tv3R = txR - trR2
      const tv1R = tailRollC.a1 * trR1 + tailRollC.a2 * tv3R
      const tv2R = trR2 + tailRollC.a2 * trR1 + tailRollC.a3 * tv3R
      trR1 = 2 * tv1R - trR1
      trR2 = 2 * tv2R - trR2

      tailL[i] = tv2L * tailEnv * (mega ? 0.92 : 0.68)
      tailR[i] = tv2R * tailEnv * (mega ? 0.92 : 0.68)
    }
  }

  // Stamp staggered secondary thunderbolt fractures directly into stereo tailL / tailR!
  for (let c = 0; c < clapSpec.length; c++) {
    const [t0, pan, decay, fc, amp] = clapSpec[c]
    const startIdx = Math.floor(t0 * sr)
    const clapDur = Math.min(dur - t0, 1.45)
    if (startIdx >= len || clapDur <= 0.05) continue
    const clapLen = Math.min(len - startIdx, Math.floor(clapDur * sr))
    const cFilt = computeSvfCoeffs(fc * jit, 0.72, sr)
    let fL1 = 0,
      fL2 = 0,
      fR1 = 0,
      fR2 = 0
    const gL = Math.sqrt(0.5 * (1 - pan)) * amp
    const gR = Math.sqrt(0.5 * (1 + pan)) * amp
    const lrDelay = Math.floor(Math.abs(pan) * 0.018 * sr)
    const decayStep = Math.exp(-decay * invSr)
    let env = 1
    for (let k = 0; k < clapLen; k++) {
      const tk = k * invSr
      env *= decayStep
      const atk = tk < 0.004 ? tk * 250 : 1
      const burst = tk < 0.025 ? friedlander(tk, 0.0045 * jit, 1.9, 0.0002) * 0.65 : 0
      const xL = white(rng) * 0.6 + crackleFromLut(rng, thunderLut, 2.35) * 1.15
      const v3L = xL - fL2
      const v1L = cFilt.a1 * fL1 + cFilt.a2 * v3L
      const v2L = fL2 + cFilt.a2 * fL1 + cFilt.a3 * v3L
      fL1 = 2 * v1L - fL1
      fL2 = 2 * v2L - fL2

      const xR = white(rng) * 0.6 + crackleFromLut(rng, thunderLut, 2.35) * 1.15
      const v3R = xR - fR2
      const v1R = cFilt.a1 * fR1 + cFilt.a2 * v3R
      const v2R = fR2 + cFilt.a2 * fR1 + cFilt.a3 * v3R
      fR1 = 2 * v1R - fR1
      fR2 = 2 * v2R - fR2

      const idxL = startIdx + k + (pan > 0 ? lrDelay : 0)
      const idxR = startIdx + k + (pan < 0 ? lrDelay : 0)
      const sigL = (v2L * 0.8 + v1L * 0.35 + burst) * atk * env * gL
      const sigR = (v2R * 0.8 + v1R * 0.35 + burst) * atk * env * gR
      if (idxL < len) tailL[idxL] += sigL
      if (idxR < len) tailR[idxR] += sigR
    }
  }

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      lateralL: latL,
      lateralR: latR,
      tailL,
      tailR,
      earlyGain: 0.24,
      groundGain: 0.22,
      wallGain: 0.28,
      width: 1.32,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.34)
    R[i] = softClip(R[i], 1.34)
  }
  return finalizeStereo(L, R, sr, 0.99, 52)
}

/**
 * Fast Nova Strike Drone Rocket Launch & Supersonic Descent Audio (TRUE STEREO!):
 * - 'player': crisp launch-rail clamp release + violent high-thrust solid-rocket boost roar receding rapidly!
 * - 'orbit': supersonic atmospheric entry & rocket-boosted steep dive tear approaching rapidly to impact!
 * Realistic rocket acoustics — zero cartoon bomb whistle or synth sweep!
 */
export function synthNovaDroneLaunch(
  sr: number,
  delivery: 'player' | 'orbit',
  mega = false,
  variant = 0,
): StereoData {
  const rng = makeRng((delivery === 'orbit' ? 0xd0b17 : 0xd0a11) + (mega ? 911 : 0) + variant * 3571)
  const dur = delivery === 'orbit' ? (mega ? 1.35 : 0.78) : mega ? 1.05 : 0.76
  const len = Math.floor(sr * dur)
  const L = new Float32Array(len)
  const R = new Float32Array(len)
  const invSr = 1 / sr
  const jit = 0.96 + rng() * 0.08
  const rocketLut = getCrackleLut(1.95)

  const svfThroatL = new SVF()
  const svfThroatR = new SVF()
  const svfHissL = new SVF()
  const svfHissR = new SVF()
  const svfSub = new SVF()

  if (delivery === 'player') {
    for (let i = 0; i < len; i++) {
      const t = i * invSr
      const u = t / dur
      // Crisp metallic launcher rail release + igniter pop (0..25ms)
      const railPop = t < 0.025 ? friedlander(t, 0.0022 * jit, 2.2, 0.00008) * (mega ? 1.15 : 0.92) : 0
      const igPop =
        t > 0.012 && t < 0.065 ? friedlander(t - 0.012, 0.0075 * jit, 1.8, 0.0004) * (mega ? 1.25 : 0.95) : 0

      // Violent solid-rocket motor roar receding rapidly (Doppler lowpass sweep down!)
      const env = Math.min(1, t / 0.022) * Math.pow(1 - u, 1.65)
      const throatFc = ((mega ? 1350 : 1650) * Math.exp(-t * 2.4) + 210) * jit
      const hissFc = ((mega ? 4600 : 5400) * Math.exp(-t * 2.1) + 750) * jit

      const srcL = white(rng) * 0.65 + crackleFromLut(rng, rocketLut, 1.95) * 1.15
      const srcR = white(rng) * 0.65 + crackleFromLut(rng, rocketLut, 1.95) * 1.15
      const thL = svfThroatL.process(srcL, throatFc, 0.78, sr, 'bp')
      const thR = svfThroatR.process(srcR, throatFc * 1.03, 0.78, sr, 'bp')
      const hsL = svfHissL.process(srcL, hissFc, 0.68, sr, 'bp')
      const hsR = svfHissR.process(srcR, hissFc * 0.97, 0.68, sr, 'bp')
      const sub = svfSub.process((srcL + srcR) * 0.5, (mega ? 125 : 155) * jit, 0.85, sr, 'lp')

      const boostGain = mega ? 1.28 : 1.05
      L[i] = softClip(railPop + igPop + (thL * 0.95 + hsL * 0.55 + sub * 0.72) * env * boostGain, 1.32)
      R[i] = softClip(railPop + igPop + (thR * 0.95 + hsR * 0.55 + sub * 0.72) * env * boostGain, 1.32)
    }
  } else {
    // High-altitude orbital supersonic rocket-drone plunge: intense approaching atmospheric tear + rocket roar!
    for (let i = 0; i < len; i++) {
      const t = i * invSr
      const u = t / dur
      const approach = Math.pow(u, 1.45)
      const env = Math.min(1, u * 6.5) * (0.18 + 0.82 * approach) * Math.min(1, (1 - u) * 28)
      // Approaching supersonic Doppler brightening (deep sky-roar tightening into sharp terminal air-rip!)
      const throatFc = ((mega ? 260 : 320) + approach * (mega ? 1650 : 2100)) * jit
      const hissFc = ((mega ? 1200 : 1500) + approach * (mega ? 4200 : 4800)) * jit
      const subFc = ((mega ? 95 : 115) + approach * 110) * jit

      const srcL = white(rng) * 0.68 + crackleFromLut(rng, rocketLut, 1.95) * 1.12
      const srcR = white(rng) * 0.68 + crackleFromLut(rng, rocketLut, 1.95) * 1.12
      const thL = svfThroatL.process(srcL, throatFc, 0.82, sr, 'bp')
      const thR = svfThroatR.process(srcR, throatFc * 1.04, 0.82, sr, 'bp')
      const hsL = svfHissL.process(srcL, hissFc, 0.72, sr, 'bp')
      const hsR = svfHissR.process(srcR, hissFc * 0.96, 0.72, sr, 'bp')
      const sub = svfSub.process((srcL + srcR) * 0.5, subFc, 0.86, sr, 'lp')

      const gain = mega ? 1.24 : 1.02
      L[i] = softClip((thL * 0.92 + hsL * 0.58 + sub * 0.78) * env * gain, 1.3)
      R[i] = softClip((thR * 0.92 + hsR * 0.58 + sub * 0.78) * env * gain, 1.3)
    }
  }

  return finalizeStereo(L, R, sr, 0.95, 24)
}

/**
 * Aegis Orbital Drop Pod atmospheric plunge & retro-thruster braking roar (TRUE STEREO).
 * Starts with high-altitude supersonic plasma tear, transitions into heavy inverted rocket braking burn!
 */
export function synthDropPodEntry(sr: number, variant = 0): StereoData {
  const rng = makeRng(0xae61501 + variant * 4099)
  const dur = 1.65
  const len = Math.floor(sr * dur)
  const L = new Float32Array(len)
  const R = new Float32Array(len)
  const invSr = 1 / sr
  const jit = 0.96 + rng() * 0.08
  const lut = getCrackleLut(1.9)

  const svfL = new SVF()
  const svfR = new SVF()
  const svfRetroL = new SVF()
  const svfRetroR = new SVF()
  const svfSub = new SVF()

  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const u = t / dur
    // Stage 1 (0..1.15s): Supersonic plasma atmospheric tear approaching rapidly
    const plungeEnv =
      Math.min(1, u * 5.2) *
      Math.pow(Math.min(1, u / 0.72), 1.35) *
      (u < 0.78 ? 1 : Math.max(0, 1 - (u - 0.78) / 0.22))
    const tearFc = (340 + u * 2250) * jit
    const nL = white(rng) * 0.7 + crackleFromLut(rng, lut, 1.9) * 0.95
    const nR = white(rng) * 0.7 + crackleFromLut(rng, lut, 1.9) * 0.95
    const tearL = svfL.process(nL, tearFc, 0.76, sr, 'bp')
    const tearR = svfR.process(nR, tearFc * 1.04, 0.76, sr, 'bp')

    // Stage 2 (0.98..1.65s): Retro-thruster ignition pop + sustained roaring braking burn
    let retroL = 0
    let retroR = 0
    let sub = 0
    if (t >= 0.98) {
      const tr = t - 0.98
      const ru = tr / (dur - 0.98)
      const pop = tr < 0.04 ? friedlander(tr, 0.006 * jit, 1.9, 0.00025) * 1.15 : 0
      const rEnv = Math.min(1, tr / 0.03) * Math.pow(Math.max(0, 1 - ru), 0.55)
      const rFc = (1120 - ru * 420) * jit
      const rSrcL = white(rng) * 0.65 + crackleFromLut(rng, lut, 1.9) * 1.25
      const rSrcR = white(rng) * 0.65 + crackleFromLut(rng, lut, 1.9) * 1.25
      retroL = pop + svfRetroL.process(rSrcL, rFc, 0.72, sr, 'bp') * rEnv * 1.18
      retroR = pop + svfRetroR.process(rSrcR, rFc * 0.97, 0.72, sr, 'bp') * rEnv * 1.18
      sub = svfSub.process((rSrcL + rSrcR) * 0.5, 130 * jit, 0.85, sr, 'lp') * rEnv * 0.92
    }

    L[i] = softClip(tearL * plungeEnv * 0.88 + retroL + sub, 1.32)
    R[i] = softClip(tearR * plungeEnv * 0.88 + retroR + sub, 1.32)
  }
  return finalizeStereo(L, R, sr, 0.94, 24)
}

/**
 * Heavy armored Orbital Drop Pod touchdown slam into desert rock/sand + metallic landing-gear crunch.
 */
export function synthDropPodSlam(sr: number, variant = 0): StereoData {
  const rng = makeRng(0xae61599 + variant * 5113)
  const dur = 1.15
  const len = Math.floor(sr * dur)
  const L = new Float32Array(len)
  const R = new Float32Array(len)
  const invSr = 1 / sr
  const jit = 0.95 + rng() * 0.1

  const svfDirtL = new SVF()
  const svfDirtR = new SVF()
  const svfClang = new SVF()

  let phaseSub = 0
  let phaseRing1 = 0
  let phaseRing2 = 0
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    // Kinetic shock-wave punch
    const shock = t < 0.045 ? friedlander(t, 0.0085 * jit, 2.2, 0.00025) * 1.35 : 0
    // Ground-shaking seismic sub thump (115Hz -> 36Hz pitch drop)
    const subF = (36 + 82 * Math.exp(-t * 14)) * jit
    phaseSub += subF * invSr * Math.PI * 2
    const sub = Math.sin(phaseSub) * Math.exp(-t * 5.4) * 1.1
    // Metallic armored hull ring + hydraulic leg lock
    phaseRing1 += 412 * jit * invSr * Math.PI * 2
    phaseRing2 += 698 * jit * invSr * Math.PI * 2
    const clang =
      (Math.sin(phaseRing1) * 0.55 + Math.sin(phaseRing2) * 0.45) * Math.exp(-t * 11.5) * 0.34 +
      svfClang.process(white(rng), 1650 * jit, 2.4, sr, 'bp') * Math.exp(-t * 18) * 0.42
    // Spraying desert sand & gravel blast ring
    const dirtEnv = Math.min(1, t / 0.014) * Math.exp(-t * 3.1)
    const dL = svfDirtL.process(white(rng), (920 * Math.exp(-t * 1.6) + 240) * jit, 0.72, sr, 'bp') * dirtEnv
    const dR = svfDirtR.process(white(rng), (960 * Math.exp(-t * 1.6) + 250) * jit, 0.72, sr, 'bp') * dirtEnv

    L[i] = softClip(shock + sub + clang + dL * 0.85, 1.35)
    R[i] = softClip(shock + sub + clang + dR * 0.85, 1.35)
  }
  return finalizeStereo(L, R, sr, 0.96, 22)
}

/**
 * Explosive bolt pop + pressurized split-door pneumatic hiss + cryo-coolant heat-vent jet.
 */
export function synthDropPodHatch(sr: number): Float32Array {
  const rng = makeRng(0xae615aa)
  const dur = 0.62
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const invSr = 1 / sr
  const svfHiss = new SVF()
  const svfVent = new SVF()
  const svfClang = new SVF()
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    // Explosive separation bolts pop
    const bolt = t < 0.025 ? friedlander(t, 0.0024, 2.4, 0.0001) * 0.95 : 0
    // Pressurized nitrogen door-actuation hiss (0.015..0.42s)
    const hissEnv = t > 0.015 ? Math.min(1, (t - 0.015) / 0.02) * Math.exp(-(t - 0.015) * 6.2) : 0
    const hiss = svfHiss.process(white(rng), 3800 * Math.exp(-t * 2.1) + 950, 0.85, sr, 'bp') * hissEnv * 0.68
    // Pressurized cryo-coolant radiator steam vent tail (0.06..0.62s)
    const ventEnv = t > 0.06 ? Math.min(1, (t - 0.06) / 0.04) * Math.exp(-(t - 0.06) * 4.4) : 0
    const vent =
      svfVent.process(white(rng), 5200 * Math.exp(-t * 1.4) + 1400, 1.15, sr, 'bp') * ventEnv * 0.42
    // Split clamshell doors latching fully open at 0.21s
    const latch =
      t > 0.2 ? svfClang.process(white(rng), 580, 1.35, sr, 'bp') * Math.exp(-(t - 0.2) * 18) * 0.62 : 0
    out[i] = softClip(bolt + hiss + vent + latch, 1.2)
  }
  return finalizeMono(out, sr, 0.88, 35)
}

/**
 * Aegis Mk-IV upper stealth capsule magnetic unlatch + vectored thruster spool-up + sub-orbital boost-back roar (TRUE STEREO).
 */
export function synthDropPodBoostBack(sr: number, variant = 0): StereoData {
  const rng = makeRng(0xae615b0 + variant * 6131)
  const dur = 1.72
  const len = Math.floor(sr * dur)
  const L = new Float32Array(len)
  const R = new Float32Array(len)
  const invSr = 1 / sr
  const jit = 0.96 + rng() * 0.08
  const lut = getCrackleLut(1.85)

  const svfJetL = new SVF()
  const svfJetR = new SVF()
  const svfSub = new SVF()
  const svfClank = new SVF()

  let phaseSpool = 0
  let phaseHarm = 0
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    // Stage 1 (0..0.38s): Magnetic clamp release clank + rising plasma thruster turbine whine
    const clank =
      t < 0.08 ? svfClank.process(white(rng), 920 * jit, 2.2, sr, 'bp') * Math.exp(-t * 36) * 0.65 : 0
    const spoolU = Math.min(1, t / 0.44)
    const spoolFreq = (290 + spoolU * spoolU * 1240) * jit
    phaseSpool += spoolFreq * invSr * Math.PI * 2
    phaseHarm += spoolFreq * 1.5 * invSr * Math.PI * 2
    const spoolEnv = Math.min(1, t / 0.04) * (t < 0.36 ? 1 : Math.exp(-(t - 0.36) * 4.5))
    const spool = (Math.sin(phaseSpool) * 0.65 + Math.sin(phaseHarm) * 0.35) * spoolEnv * 0.34

    // Stage 2 (0.28..1.72s): Crisp plasma ignition pop + soaring boost-back ascent roar fading with altitude!
    let jetL = 0
    let jetR = 0
    let sub = 0
    if (t >= 0.28) {
      const tj = t - 0.28
      const ju = tj / (dur - 0.28)
      const ign = tj < 0.045 ? friedlander(tj, 0.007 * jit, 2.0, 0.00025) * 1.2 : 0
      const jEnv = Math.min(1, tj / 0.04) * Math.pow(Math.max(0, 1 - ju), 1.35)
      // Rising air-tear filter shift as capsule climbs away into sky
      const jFc = (680 + ju * 1650) * jit
      const srcL = white(rng) * 0.62 + crackleFromLut(rng, lut, 1.85) * 1.15
      const srcR = white(rng) * 0.62 + crackleFromLut(rng, lut, 1.85) * 1.15
      jetL = ign + svfJetL.process(srcL, jFc, 0.72, sr, 'bp') * jEnv * 1.18
      jetR = ign + svfJetR.process(srcR, jFc * 1.04, 0.72, sr, 'bp') * jEnv * 1.18
      sub = svfSub.process((srcL + srcR) * 0.5, (145 - ju * 55) * jit, 0.85, sr, 'lp') * jEnv * 0.96
    }

    L[i] = softClip(clank + spool + jetL + sub, 1.3)
    R[i] = softClip(clank + spool + jetR + sub, 1.3)
  }
  return finalizeStereo(L, R, sr, 0.94, 24)
}

/**
 * Aegis Tactical Plinth emitter pylon rise + hard-light ballistic energy shield projection hum.
 */
export function synthDropPodShieldDeploy(sr: number): Float32Array {
  const rng = makeRng(0xae615c2)
  const dur = 0.68
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const invSr = 1 / sr
  const svfServo = new SVF()
  let phA = 0
  let phB = 0
  let phC = 0
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const u = t / dur
    // Precision telescopic servo whirr (0..0.22s)
    const servoEnv = t < 0.24 ? Math.min(1, t / 0.02) * Math.exp(-t * 9.5) : 0
    const servo = svfServo.process(white(rng), 1450 + t * 2800, 2.2, sr, 'bp') * servoEnv * 0.45
    // Clean futuristic hard-light projection harmonic sweep (0.06..0.68s)
    const fBase = 230 + 390 * (1 - Math.exp(-Math.max(0, t - 0.06) * 6.5))
    phA += fBase * invSr * Math.PI * 2
    phB += fBase * 1.5 * invSr * Math.PI * 2
    phC += fBase * 2.0 * invSr * Math.PI * 2
    const fieldEnv = t > 0.06 ? Math.min(1, (t - 0.06) / 0.05) * Math.pow(Math.max(0, 1 - u), 0.72) : 0
    const shimmer = 0.85 + 0.15 * Math.sin(t * 72)
    const field = (Math.sin(phA) * 0.52 + Math.sin(phB) * 0.34 + Math.sin(phC) * 0.22) * fieldEnv * shimmer
    // Crisp crystalline lock snap at 0.32s
    const lock =
      t > 0.31 && t < 0.4 ? Math.sin((t - 0.31) * 1480 * Math.PI * 2) * Math.exp(-(t - 0.31) * 42) * 0.34 : 0
    out[i] = softClip(servo + field * 0.78 + lock, 1.18)
  }
  return finalizeMono(out, sr, 0.84, 30)
}

/**
 * Reactive Aegis Hard-Light Energy Shield ballistic impact deflection ping.
 */
export function synthDropPodShieldHit(sr: number): Float32Array {
  const rng = makeRng(0xae615d4)
  const dur = 0.26
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const invSr = 1 / sr
  const svfSpark = new SVF()
  let ph1 = 0
  let ph2 = 0
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const f1 = 1040 * Math.exp(-t * 6.5) + 460
    const f2 = 1780 * Math.exp(-t * 8.2) + 890
    ph1 += f1 * invSr * Math.PI * 2
    ph2 += f2 * invSr * Math.PI * 2
    const ring = (Math.sin(ph1) * 0.58 + Math.sin(ph2) * 0.42) * Math.exp(-t * 15.5)
    const snap = t < 0.018 ? friedlander(t, 0.0018, 2.2, 0.0001) * 0.72 : 0
    const fizz =
      svfSpark.process(white(rng), 4200 * Math.exp(-t * 5) + 1200, 1.4, sr, 'bp') * Math.exp(-t * 22) * 0.55
    out[i] = softClip(snap + ring * 0.82 + fizz, 1.15)
  }
  return finalizeMono(out, sr, 0.82, 40)
}

/**
 * Aegis IP-Denial Nanite Reclamation: shield power-down + rising shimmering crystalline nanite swarm dissolve!
 */
export function synthDropPodReclaim(sr: number): Float32Array {
  const rng = makeRng(0xae615e8)
  const dur = 1.38
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const invSr = 1 / sr
  const svfMist = new SVF()
  let phDown = 0
  let phSwarm1 = 0
  let phSwarm2 = 0
  let phGlint = 0
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const u = t / dur
    // Shield power-down pitch drop (0..0.32s)
    const fDown = 640 * Math.exp(-t * 6.2) + 140
    phDown += fDown * invSr * Math.PI * 2
    const downEnv = Math.min(1, t / 0.015) * Math.exp(-t * 7.8)
    const powerDown = Math.sin(phDown) * downEnv * 0.56

    // Ascending crystalline nanite swarm sweep (0.12..1.38s)
    let nanite = 0
    if (t >= 0.12) {
      const tn = t - 0.12
      const nu = tn / (dur - 0.12)
      const nEnv = Math.min(1, tn / 0.12) * Math.pow(Math.max(0, 1 - nu), 0.85)
      const fRise = 360 + nu * nu * 1480
      phSwarm1 += fRise * invSr * Math.PI * 2
      phSwarm2 += fRise * 1.498 * invSr * Math.PI * 2
      // Micro-granular arpeggiated glint shimmer
      const stepIdx = Math.floor(tn * 18) % 4
      const glintMult = stepIdx === 0 ? 1.0 : stepIdx === 1 ? 1.25 : stepIdx === 2 ? 1.5 : 2.0
      phGlint += (680 + nu * 720) * glintMult * invSr * Math.PI * 2
      const glintPulse = 0.5 + 0.5 * Math.sin(tn * 18 * Math.PI * 2)
      const mist = svfMist.process(white(rng), 2200 + nu * 4200, 1.8, sr, 'bp') * 0.48
      nanite =
        (Math.sin(phSwarm1) * 0.36 +
          Math.sin(phSwarm2) * 0.28 +
          Math.sin(phGlint) * 0.22 * glintPulse +
          mist) *
        nEnv *
        0.78
    }
    out[i] = softClip(powerDown + nanite, 1.2)
  }
  return finalizeMono(out, sr, 0.82, 30)
}

/**
 * Heavy Armored Syndicate QRF Transport Gunship twin-rotor blade slap + turboshaft turbine + desert wash (TRUE STEREO).
 */
export function synthQrfGunshipPass(sr: number, stage: 'approach' | 'hover' | 'egress'): StereoData {
  const rng = makeRng(stage === 'approach' ? 0x91f001 : stage === 'hover' ? 0x91f002 : 0x91f003)
  const dur = stage === 'hover' ? 2.5 : 2.85
  const len = Math.floor(sr * dur)
  const L = new Float32Array(len)
  const R = new Float32Array(len)
  const invSr = 1 / sr
  const svfWashL = new SVF()
  const svfWashR = new SVF()
  const svfSlap = new SVF()

  let rotorPhaseA = 0
  let rotorPhaseB = 1.7
  let turbPhase = 0
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const u = t / dur
    const env =
      stage === 'approach'
        ? Math.min(1, u * 2.2) * (0.32 + 0.68 * Math.pow(u, 0.9)) * Math.min(1, (1 - u) * 14)
        : stage === 'hover'
          ? Math.min(1, u * 9) * Math.min(1, (1 - u) * 9)
          : Math.min(1, u * 12) * Math.pow(Math.max(0, 1 - u), 1.35)

    // Twin slightly-detuned heavy rotor blade-passage rates (~15.5 Hz & 16.2 Hz)
    const rateScale = stage === 'approach' ? 1.08 - u * 0.12 : stage === 'egress' ? 0.96 + u * 0.18 : 1.0
    rotorPhaseA += 15.6 * rateScale * invSr * Math.PI * 2
    rotorPhaseB += 16.15 * rateScale * invSr * Math.PI * 2
    const bladePulseA = Math.pow(0.5 + 0.5 * Math.sin(rotorPhaseA), 3.4)
    const bladePulseB = Math.pow(0.5 + 0.5 * Math.sin(rotorPhaseB), 3.4)
    const slapMod = 0.28 + 0.72 * Math.max(bladePulseA, bladePulseB)

    // Heavy low-frequency rotor thump & air-chop
    const thump =
      (Math.sin(rotorPhaseA * 2) * bladePulseA * 0.55 + Math.sin(rotorPhaseB * 2) * bladePulseB * 0.45) * 0.68
    const chop = svfSlap.process(white(rng), 145 + slapMod * 120, 0.9, sr, 'lp') * slapMod * 0.92

    // Twin turboshaft high compressor whine (subtle menacing mechanical signature)
    const turbHz = stage === 'egress' ? 920 + u * 240 : stage === 'approach' ? 1080 - u * 150 : 940
    turbPhase += turbHz * invSr * Math.PI * 2
    const turbine = (Math.sin(turbPhase) * 0.5 + Math.sin(turbPhase * 1.49) * 0.25) * 0.085

    // Swirling desert sand & rotor downwash
    const washFc = stage === 'hover' ? 560 : 440 + u * 180
    const washL = svfWashL.process(white(rng), washFc, 0.68, sr, 'bp') * (0.45 + 0.55 * bladePulseA) * 0.62
    const washR =
      svfWashR.process(white(rng), washFc * 1.05, 0.68, sr, 'bp') * (0.45 + 0.55 * bladePulseB) * 0.62

    L[i] = softClip((thump + chop + turbine + washL) * env, 1.3)
    R[i] = softClip((thump + chop + turbine + washR) * env, 1.3)
  }
  return finalizeStereo(L, R, sr, 0.92, 22)
}

/**
 * Enemy QRF red signal flare launch pop + burning chemical hiss.
 */
export function synthQrfFlare(sr: number): Float32Array {
  const rng = makeRng(0x91f1a4e)
  const dur = 0.95
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const invSr = 1 / sr
  const svfBurn = new SVF()
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const pop = t < 0.03 ? friedlander(t, 0.0032, 2.1, 0.00015) * 0.95 : 0
    const burnEnv = t > 0.02 ? Math.min(1, (t - 0.02) / 0.05) * Math.exp(-(t - 0.02) * 2.2) : 0
    const burn = svfBurn.process(white(rng), 2850 + Math.sin(t * 42) * 320, 0.95, sr, 'bp') * burnEnv * 0.58
    out[i] = softClip(pop + burn, 1.2)
  }
  return finalizeMono(out, sr, 0.86, 40)
}

/**
 * Aegis Orbital Fab-Pod petal unfold, anti-grav spire ascension & holographic CAD blueprint lock-on swell.
 */
export function synthFabSpireDeploy(sr: number): Float32Array {
  const rng = makeRng(0xfa8591e)
  const dur = 1.45
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const invSr = 1 / sr
  const svfServo = new SVF()
  const svfAir = new SVF()
  let phSub = 0
  let phA = 0
  let phB = 0
  let phC = 0
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const u = t / dur
    // Precision hydraulic armored petal bloom (0..0.38s)
    const servoEnv = t < 0.42 ? Math.min(1, t / 0.025) * Math.exp(-t * 6.5) : 0
    const servo = svfServo.process(white(rng), 920 + t * 2400, 2.6, sr, 'bp') * servoEnv * 0.44
    // Rising magnetic core / containment dome harmonic sweep (0.12..1.45s)
    const fSub = 68 + 74 * (1 - Math.exp(-Math.max(0, t - 0.08) * 3.8))
    phSub += fSub * invSr * Math.PI * 2
    const subEnv = Math.min(1, t / 0.14) * Math.pow(Math.max(0, 1 - u), 0.72)
    const sub = Math.sin(phSub) * subEnv * 0.42

    // Crystalline holographic blueprint projection fifth chord (0.22..1.45s)
    let holo = 0
    if (t > 0.18) {
      const th = t - 0.18
      const hu = th / (dur - 0.18)
      const hEnv = Math.min(1, th / 0.12) * Math.pow(Math.max(0, 1 - hu), 0.92)
      const fBase = 294 + hu * 146
      phA += fBase * invSr * Math.PI * 2
      phB += fBase * 1.498 * invSr * Math.PI * 2
      phC += fBase * 2.0 * invSr * Math.PI * 2
      const shimmer = 0.8 + 0.2 * Math.sin(th * 44)
      const mist = svfAir.process(white(rng), 2100 + hu * 2600, 1.8, sr, 'bp') * 0.22
      holo = (Math.sin(phA) * 0.42 + Math.sin(phB) * 0.34 + Math.sin(phC) * 0.22 + mist) * hEnv * shimmer * 0.68
    }
    out[i] = softClip(servo + sub + holo, 1.18)
  }
  return finalizeMono(out, sr, 0.84, 28)
}

/**
 * Shimmering crystalline Omnimatter 3D-printer sintering & nanite swarm weave pulse.
 */
export function synthNaniteWeavePulse(sr: number, variant = 0): Float32Array {
  const rng = makeRng(0xfa8ea70 + variant * 131)
  const dur = 0.82
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const invSr = 1 / sr
  const svfSpark = new SVF()
  const baseHz = variant === 0 ? 420 : 495
  let ph1 = 0
  let ph2 = 0
  let phG = 0
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const u = t / dur
    const env = Math.sin(Math.min(1, u) * Math.PI) * Math.pow(Math.max(0, 1 - u), 0.35)
    const sweep = baseHz * (0.94 + u * 0.34)
    ph1 += sweep * invSr * Math.PI * 2
    ph2 += sweep * 1.498 * invSr * Math.PI * 2
    // Micro-granular hexagonal assembly crystal ticks
    const step = Math.floor(t * 22) % 4
    const mult = step === 0 ? 1.5 : step === 1 ? 2.0 : step === 2 ? 2.5 : 3.0
    phG += sweep * mult * invSr * Math.PI * 2
    const tick = 0.45 + 0.55 * Math.sin(t * 22 * Math.PI * 2)
    const sizzle = svfSpark.process(white(rng), 3100 + u * 2400, 2.2, sr, 'bp') * 0.28
    out[i] = softClip((Math.sin(ph1) * 0.34 + Math.sin(ph2) * 0.26 + Math.sin(phG) * 0.2 * tick + sizzle) * env, 1.15)
  }
  return finalizeMono(out, sr, 0.72, 36)
}

/**
 * Omnimatter Base Reconstruction structural lock-in: deep resonant stabilization boom + crystalline power chord.
 */
export function synthFabComplete(sr: number): Float32Array {
  const rng = makeRng(0xfa8c091)
  const dur = 1.65
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const invSr = 1 / sr
  const svfAir = new SVF()
  let phSub = 0
  let ph1 = 0
  let ph2 = 0
  let ph3 = 0
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const u = t / dur
    // Deep cinematic molecular-bond lock-in drop
    const fSub = 118 * Math.exp(-t * 3.6) + 46
    phSub += fSub * invSr * Math.PI * 2
    const subEnv = Math.min(1, t / 0.018) * Math.exp(-t * 2.4)
    const sub = Math.sin(phSub) * subEnv * 0.78

    // Radiant ascending harmonic fifth-octave stabilization chord
    const cEnv = Math.min(1, t / 0.05) * Math.pow(Math.max(0, 1 - u), 1.25)
    ph1 += 330 * invSr * Math.PI * 2
    ph2 += 495 * invSr * Math.PI * 2
    ph3 += 660 * invSr * Math.PI * 2
    const shimmer = 0.85 + 0.15 * Math.sin(t * 28)
    const chord = (Math.sin(ph1) * 0.42 + Math.sin(ph2) * 0.34 + Math.sin(ph3) * 0.24) * cEnv * shimmer * 0.68
    const air = svfAir.process(white(rng), 2800 * Math.exp(-t * 1.4) + 900, 1.4, sr, 'bp') * Math.exp(-t * 3.2) * 0.32
    out[i] = softClip(sub + chord + air, 1.22)
  }
  return finalizeMono(out, sr, 0.88, 26)
}

// ============================================================================
// NEW ARSENAL PHYSICAL-MODELING DSP: M-77 SAWBLADE, DRAGON'S BREATH, BREACHER SLUG, DISINTEGRATOR
// (Zero 808 sines, zero cartoon synth pews — grounded Friedlander shocks, broadband acoustics & stereo canyon tails!)
// ============================================================================

/**
 * M-77 Sawblade — Twin-Rail Electromagnetic Monomolecular Disc Launcher:
 * Grounded industrial EM rail discharge snap (M-90 cousin at sub-Mach launch) + pneumatic air-displacement thump +
 * machined tungsten-steel guide-rail slide + spinning 12-tooth serrated blade chopping dry air downrange!
 */
export function synthM77Sawblade(sr: number, variant = 0): StereoData {
  const rng = makeRng(0x775a01 + variant * 4127)
  const len = Math.floor(sr * 0.62)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.965 + rng() * 0.07

  const svfLow = new SVF()
  const svfArc = new SVF()
  const svfAir = new SVF()
  const svfBladeL = new SVF()
  const svfBladeR = new SVF()
  const warm = makeWarmNoise(rng)
  let toothPhase = rng() * Math.PI * 2

  const mainLen = Math.floor(sr * 0.38)
  for (let i = 0; i < mainLen; i++) {
    const t = i / sr
    // 1. Sharp electromagnetic rail release pressure snap + tight linear-accelerator thump (ZERO 808 sine!)
    const railSnap = friedlander(t, 0.0018 * jit, 2.15, 0.00004)
    const kickWave = friedlander(t - 0.0006, 0.0115 * jit, 2.25, 0.00018)
    const lowThump =
      svfLow.process(white(rng) * 0.78 + crackle(rng, 2.25) * 0.75, 175 * jit, 0.82, sr, 'lp') *
      (t < 0.0012 ? t / 0.0012 : 1) *
      Math.exp(-t * 17.5)

    // 2. Brief gritty HV Lorentz coil arc crack (dies cleanly in ~45ms — industrial power, zero raygun whine!)
    const arcEnv = (t < 0.00018 ? t / 0.00018 : 1) * Math.exp(-t * 38)
    const arcCrack =
      svfArc.process(
        crackle(rng, 2.0) * 1.9 + white(rng) * 0.25,
        (6200 * Math.exp(-t * 16) + 1350) * jit,
        0.78,
        sr,
        'bp',
      ) * arcEnv

    // 3. Spinning 12-tooth tungsten disc tearing through dry desert air (tooth-chopped broadband airflow + faint metallic blade-slot Doppler!)
    const toothRate = (285 * Math.exp(-t * 2.6) + 115) * jit
    toothPhase += (2 * Math.PI * toothRate) / sr
    const chop = 0.66 + 0.34 * Math.sin(toothPhase)
    const airEnv = (t < 0.005 ? t / 0.005 : 1) * Math.exp(-t * 8.4)
    const bladeAir =
      svfAir.process(
        warm(0.52) * 0.72 + crackle(rng, 2.4) * 0.96,
        (3450 * Math.exp(-t * 4.0) + 920) * jit,
        1.15,
        sr,
        'bp',
      ) *
      chop *
      airEnv

    const mix = railSnap * 1.32 + kickWave * 1.12 + lowThump * 1.24 + arcCrack * 1.62 + bladeAir * 1.18
    dry[i] += softClip(mix, 1.58, 0.09)

    // Wide stereo aerodynamic disc rush panning downrange
    const stereoEnv = (t < 0.01 ? t / 0.01 : 1) * Math.exp(-t * 6.4)
    latL[i] +=
      svfBladeL.process(white(rng) * 0.55 + crackle(rng, 2.4) * 0.75, (2800 * Math.exp(-t * 3.2) + 680) * jit, 0.95, sr, 'bp') *
      chop *
      stereoEnv *
      0.56
    latR[i] +=
      svfBladeR.process(white(rng) * 0.55 + crackle(rng, 2.4) * 0.75, (2650 * Math.exp(-t * 3.1) + 640) * jit, 0.95, sr, 'bp') *
      (0.68 - 0.32 * Math.sin(toothPhase)) *
      stereoEnv *
      0.56
  }

  // Machined tungsten-steel rail guide slide + crisp electromagnetic jaw recoil clack!
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.0018,
      bodyHz: 420 * jit,
      midHz: 2150 * jit,
      hiHz: 5400 * jit,
      durSec: 0.019,
      amp: 0.72,
      thud: 0.44,
      metalness: 0.74,
      reboundMs: 3.0,
    },
    rng,
  )
  addRailScrape(mech, sr, 0.003, 0.044, 1350 * jit, 3650 * jit, 0.56, 210, rng)
  // Ultra-brief damped hardened-steel rail ring (dies in 28ms so it feels like real metal, never a bell)
  addModes(
    mech,
    sr,
    0.002,
    [
      [1680 * jit, 0.026, 0.14],
      [2940 * jit, 0.019, 0.11],
      [4820 * jit, 0.012, 0.075],
    ],
    rng,
    0.02,
    0.08,
  )
  // Crisp mechanical auto-feed next-disc chamber click at 0.16s
  addMechClick(
    mech,
    sr,
    {
      startSec: 0.165,
      bodyHz: 390 * jit,
      midHz: 1920 * jit,
      hiHz: 4700 * jit,
      durSec: 0.014,
      amp: 0.28,
      thud: 0.22,
      metalness: 0.62,
    },
    rng,
  )

  // Grounded desert canyon reflection
  addNoiseBurst(
    tailL,
    sr,
    { startSec: 0.024, durSec: 0.36, f0: 1850 * jit, f1: 180, q: 0.68, mode: 'lp', amp: 0.28, decayPow: 2.1, crackleMix: 0.42 },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    { startSec: 0.029, durSec: 0.38, f0: 1760 * jit, f1: 170, q: 0.68, mode: 'lp', amp: 0.28, decayPow: 2.1, crackleMix: 0.42 },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.12,
      lateralL: latL,
      lateralR: latR,
      tailL,
      tailR,
      earlyGain: 0.24,
      groundGain: 0.18,
      wallGain: 0.22,
      width: 1.04,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.48)
    R[i] = softClip(R[i], 1.48)
  }
  return finalizeStereo(L, R, sr, 0.96, 24)
}

/** High-Q metallic sawblade wall ricochet zing + sizzling spark transient! */
export function synthSawRicochet(sr: number, variant = 0): Float32Array {
  const rng = makeRng(0x775a42 + variant * 193)
  const dur = 0.42
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const invSr = 1 / sr
  const baseHz = (1950 + variant * 340) * (0.95 + rng() * 0.1)
  let ph1 = 0
  let ph2 = 0
  for (let i = 0; i < len; i++) {
    const t = i * invSr
    const sweep = baseHz * (0.72 + 0.65 * Math.exp(-t * 14))
    ph1 += sweep * invSr * Math.PI * 2
    ph2 += sweep * 1.58 * invSr * Math.PI * 2
    const env = Math.min(1, t / 0.003) * Math.exp(-t * 8.2)
    out[i] = softClip((Math.sin(ph1) * 0.52 + Math.sin(ph2) * 0.34) * env, 1.2)
  }
  addNoiseBurst(
    out,
    sr,
    { startSec: 0.002, durSec: 0.14, f0: 7200, f1: 2100, q: 1.5, mode: 'bp', amp: 0.48, crackleMix: 0.55 },
    rng,
  )
  return finalizeMono(out, sr, 0.9, 28)
}

/**
 * Visceral exact-plane sawblade bisection cleave:
 * Physical Friedlander impact snap + armor-plate steel shear + wet organic tearing + crisp spine/bone fracture (ZERO sine drops!).
 */
export function synthSawBisect(sr: number, variant = 0): Float32Array {
  const rng = makeRng(0x775ab1 + variant * 311)
  const dur = 0.56
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const jit = 0.95 + rng() * 0.1
  const warm = makeWarmNoise(rng)
  const svfLow = new SVF()
  const svfWet = new SVF()
  const svfTear = new SVF()

  for (let i = 0; i < len; i++) {
    const t = i / sr
    // 1. Physical high-momentum blade entry & torso separation shock (ZERO 808 sine!)
    const entrySnap = friedlander(t, 0.0022 * jit, 2.25, 0.00005)
    const impactThud = friedlander(t - 0.001, 0.0165 * jit, 2.15, 0.0004)
    const lowBody =
      svfLow.process(warm(0.75) * 0.9 + crackle(rng, 2.3) * 0.65, 195 * jit, 0.85, sr, 'lp') *
      (t < 0.002 ? t / 0.002 : 1) *
      Math.exp(-t * 11.5)
    // 2. Wet visceral high-speed tissue/arterial shear through chest & spine
    const wetEnv = (t < 0.005 ? t / 0.005 : 1) * Math.exp(-t * 6.8)
    const wet =
      svfWet.process(
        warm(0.65) * 0.85 + crackle(rng, 2.45) * 1.15,
        (1650 * Math.exp(-t * 4.2) + 320) * jit,
        0.95,
        sr,
        'bp',
      ) * wetEnv
    const hiTear =
      svfTear.process(crackle(rng, 2.05) * 1.7 + white(rng) * 0.28, (4800 * Math.exp(-t * 7.5) + 980) * jit, 0.9, sr, 'bp') *
      Math.exp(-t * 14)

    out[i] += softClip(entrySnap * 0.95 + impactThud * 0.88 + lowBody * 1.05 + wet * 1.25 + hiTear * 0.9, 1.55, 0.12)
  }

  // Crisp dry brittle rib/spine fracture snaps right along the cut plane
  for (const tc of [0.008, 0.024, 0.046]) {
    addNoiseBurst(
      out,
      sr,
      { startSec: tc, durSec: 0.022, f0: 3600 * jit, f1: 1100, q: 1.45, mode: 'bp', amp: 0.44, crackleMix: 0.72 },
      rng,
    )
  }
  // Brief cold monomolecular steel-through-plate shear ring (dies in 48ms)
  addModes(
    out,
    sr,
    0.002,
    [
      [2350 * jit, 0.044, 0.13],
      [3880 * jit, 0.032, 0.095],
      [5640 * jit, 0.02, 0.055],
    ],
    rng,
    0.03,
    0.08,
  )
  return finalizeMono(out, sr, 0.94, 24)
}

/**
 * SG-12 Dragon's Breath — Real 12-Gauge Combat Shotgun firing Incendiary Magnesium Slag:
 * Built directly on the authentic 18.5mm SG-12 bore boom, tubular barrel bark & smokeless powder crack,
 * followed seamlessly by an open-air roaring magnesium flame-jet combustion surge & spitting stereo slag sparks!
 */
export function synthDragonsBreath(sr: number, variant = 0): StereoData {
  const rng = makeRng(0xd4a601 + variant * 5179)
  const len = Math.floor(sr * 0.96)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.96 + rng() * 0.08
  const warm = makeWarmNoise(rng)

  const svfLow = new SVF()
  const svfBore = new SVF()
  const svfMid = new SVF()
  const svfCrack = new SVF()
  const svfAir = new SVF()
  const svfFlame = new SVF()

  const dryLen = Math.floor(sr * 0.56)
  for (let i = 0; i < dryLen; i++) {
    const t = i / sr
    // 1. Authentic SG-12 18.5mm wide-bore shotgun blast (identical acoustic chassis to synthSG12Shot!)
    const boreWave = friedlander(t, 0.021 * jit, 1.85, 0.00016)
    const snapWave = friedlander(t, 0.0033 * jit, 2.05, 0.00005)
    const lowBoom =
      svfLow.process(white(rng) * 0.8 + crackle(rng, 2.3) * 0.72, 160 * jit, 0.82, sr, 'lp') *
      (t < 0.0014 ? t / 0.0014 : 1) *
      Math.exp(-t * 11.8)
    const hollowBore =
      svfBore.process(
        white(rng) * 0.56 + crackle(rng, 2.6) * 1.25,
        (640 * Math.exp(-t * 8.8) + 225) * jit,
        0.9,
        sr,
        'bp',
      ) *
      (t < 0.0011 ? t / 0.0011 : 1) *
      Math.exp(-t * 14.5)
    const hiSnap =
      svfCrack.process(
        white(rng) * 0.32 + crackle(rng, 2.1) * 1.75,
        (4650 * Math.exp(-t * 15) + 920) * jit,
        0.66,
        sr,
        'bp',
      ) * Math.exp(-t * 48)
    const airCrack =
      svfAir.process(crackle(rng, 2.0) * 1.8 + white(rng) * 0.25, 6200 * jit, 0.82, sr, 'hp') * Math.exp(-t * 78)
    const midRoar =
      svfMid.process(
        white(rng) * 0.48 + crackle(rng, 2.65) * 1.38,
        (2650 * Math.exp(-t * 8.5) + 190) * jit,
        0.64,
        sr,
        'lp',
      ) *
      (t < 0.0009 ? t / 0.0009 : 1) *
      Math.exp(-t * 11.5)

    // 2. Signature Dragon's Breath open-air magnesium-thermite flame jet WHOOSH surging right behind the shotgun boom!
    const tFire = Math.max(0, t - 0.007)
    const fireEnv = t > 0.007 ? (tFire < 0.028 ? tFire / 0.028 : 1) * Math.exp(-tFire * 5.2) : 0
    const flameRoar =
      svfFlame.process(
        warm(0.76) * 0.92 + crackle(rng, 2.55) * 0.95,
        (1180 * Math.exp(-tFire * 4.2) + 235) * jit,
        0.74,
        sr,
        'bp',
      ) * fireEnv

    const mix =
      boreWave * 1.44 +
      snapWave * 1.12 +
      lowBoom * 1.48 +
      hollowBore * 1.28 +
      midRoar * 1.1 +
      hiSnap * 2.22 +
      airCrack * 1.18 +
      flameRoar * 1.32
    dry[i] += softClip(mix, 1.92, 0.16)
  }

  // Fiery spitting magnesium slag crackle spraying wide into the dry desert air!
  addSupersonicCrackle(
    dry,
    sr,
    {
      startSec: 0.002,
      durSec: 0.24,
      rateHz: 680,
      amp: 0.56,
      widthMsMin: 0.09,
      widthMsMax: 0.42,
      decayPow: 1.65,
      fHigh: 7600,
      fLow: 720,
    },
    rng,
  )
  addSupersonicCrackle(
    latL,
    sr,
    {
      startSec: 0.018,
      durSec: 0.52,
      rateHz: 290,
      amp: 0.46,
      widthMsMin: 0.1,
      widthMsMax: 0.48,
      decayPow: 1.55,
      fHigh: 6800,
      fLow: 950,
    },
    rng,
  )
  addSupersonicCrackle(
    latR,
    sr,
    {
      startSec: 0.022,
      durSec: 0.54,
      rateHz: 280,
      amp: 0.46,
      widthMsMin: 0.1,
      widthMsMax: 0.48,
      decayPow: 1.55,
      fHigh: 6600,
      fLow: 920,
    },
    rng,
  )

  // Booming stereo desert canyon echo
  addNoiseBurst(
    tailL,
    sr,
    { startSec: 0.026, durSec: 0.72, f0: 2050 * jit, f1: 115, q: 0.62, mode: 'lp', amp: 0.44, attackSec: 0.007, decayPow: 1.95, crackleMix: 0.54, drive: 1.25 },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    { startSec: 0.032, durSec: 0.74, f0: 1960 * jit, f1: 110, q: 0.62, mode: 'lp', amp: 0.44, attackSec: 0.008, decayPow: 1.95, crackleMix: 0.54, drive: 1.25 },
    rng,
  )

  // Authentic SG-12 steel action-bar unlock clack
  addMechClick(
    mech,
    sr,
    { startSec: 0.015, bodyHz: 400, midHz: 1620, hiHz: 3950, durSec: 0.018, amp: 0.3, thud: 0.36, metalness: 0.45, reboundMs: 3.0 },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.16,
      lateralL: latL,
      lateralR: latR,
      tailL,
      tailR,
      earlyGain: 0.3,
      groundGain: 0.24,
      wallGain: 0.26,
      width: 1.08,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.52)
    R[i] = softClip(R[i], 1.52)
  }
  return finalizeStereo(L, R, sr, 0.97, 32)
}

/**
 * SG-12 Breacher Slug — 3-Inch High-Brass Magnum Tungsten Demolition Sabot:
 * Unmistakably the same 18.5mm 12-gauge combat shotgun, pushed to heavy magnum chamber pressure:
 * deeper chest-thumping bore concussion, meaner supersonic sabot whip-crack, heavier steel recoil & huge canyon boom!
 */
export function synthBreacherSlug(sr: number, variant = 0): StereoData {
  const rng = makeRng(0xb4ea01 + variant * 5861)
  const len = Math.floor(sr * 0.98)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.96 + rng() * 0.08

  const svfLow = new SVF()
  const svfBore = new SVF()
  const svfMid = new SVF()
  const svfCrack = new SVF()
  const svfAir = new SVF()
  const dryLen = Math.floor(sr * 0.38)
  for (let i = 0; i < dryLen; i++) {
    const t = i / sr
    // 1. Heavy 3-inch magnum 18.5mm bore shockwave + sharp high-pressure sabot exit snap (ZERO 808 sine!)
    const boreWave = friedlander(t, 0.0245 * jit, 1.8, 0.00018)
    const sabotSnap = friedlander(t, 0.0023 * jit, 2.05, 0.00004)
    const lowBoom =
      svfLow.process(white(rng) * 0.84 + crackle(rng, 2.2) * 0.76, 138 * jit, 0.82, sr, 'lp') *
      (t < 0.0014 ? t / 0.0014 : 1) *
      Math.exp(-t * 10.4)
    // 2. Deeper cavernous 12-gauge magnum barrel bark (195 - 590 Hz)
    const hollowBore =
      svfBore.process(
        white(rng) * 0.58 + crackle(rng, 2.55) * 1.28,
        (590 * Math.exp(-t * 8.4) + 195) * jit,
        0.9,
        sr,
        'bp',
      ) *
      (t < 0.0011 ? t / 0.0011 : 1) *
      Math.exp(-t * 13.8)
    // 3. Meaner solid-sabot supersonic crack (2.2 - 11 kHz)
    const hiSnap =
      svfCrack.process(
        white(rng) * 0.3 + crackle(rng, 2.0) * 1.92,
        (5400 * Math.exp(-t * 14) + 1080) * jit,
        0.65,
        sr,
        'bp',
      ) * Math.exp(-t * 44)
    const airCrack =
      svfAir.process(crackle(rng, 1.95) * 1.95 + white(rng) * 0.24, 7200 * jit, 0.82, sr, 'hp') * Math.exp(-t * 72)
    // 4. Heavy high-pressure propellant roar
    const midRoar =
      svfMid.process(
        white(rng) * 0.5 + crackle(rng, 2.6) * 1.4,
        (2450 * Math.exp(-t * 8.4) + 165) * jit,
        0.64,
        sr,
        'lp',
      ) *
      (t < 0.001 ? t / 0.001 : 1) *
      Math.exp(-t * 11.4)

    const mix =
      boreWave * 1.62 +
      sabotSnap * 1.32 +
      lowBoom * 1.72 +
      hollowBore * 1.42 +
      midRoar * 1.22 +
      hiSnap * 2.52 +
      airCrack * 1.36
    dry[i] += softClip(mix, 2.02, 0.16)
  }

  // Heavy magnum downrange supersonic crackle & huge rolling canyon thunder
  addSupersonicCrackle(
    dry,
    sr,
    {
      startSec: 0.0014,
      durSec: 0.135,
      rateHz: 620,
      amp: 0.56,
      widthMsMin: 0.1,
      widthMsMax: 0.46,
      decayPow: 1.85,
      fHigh: 7400,
      fLow: 520,
    },
    rng,
  )
  addSupersonicCrackle(
    tailL,
    sr,
    {
      startSec: 0.022,
      durSec: 0.64,
      rateHz: 340,
      amp: 0.44,
      widthMsMin: 0.16,
      widthMsMax: 0.72,
      decayPow: 1.9,
      fHigh: 3800,
      fLow: 220,
    },
    rng,
  )
  addSupersonicCrackle(
    tailR,
    sr,
    {
      startSec: 0.027,
      durSec: 0.66,
      rateHz: 330,
      amp: 0.44,
      widthMsMin: 0.16,
      widthMsMax: 0.74,
      decayPow: 1.9,
      fHigh: 3650,
      fLow: 210,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    { startSec: 0.026, durSec: 0.76, f0: 2050 * jit, f1: 98, q: 0.62, mode: 'lp', amp: 0.5, attackSec: 0.007, decayPow: 1.92, crackleMix: 0.56, drive: 1.3 },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    { startSec: 0.032, durSec: 0.78, f0: 1960 * jit, f1: 94, q: 0.62, mode: 'lp', amp: 0.5, attackSec: 0.008, decayPow: 1.92, crackleMix: 0.56, drive: 1.3 },
    rng,
  )

  // Heavy magnum steel breech recoil slam
  addMechClick(
    mech,
    sr,
    { startSec: 0.014, bodyHz: 335, midHz: 1480, hiHz: 3850, durSec: 0.022, amp: 0.42, thud: 0.54, metalness: 0.52, reboundMs: 3.4 },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.16,
      tailL,
      tailR,
      earlyGain: 0.32,
      groundGain: 0.26,
      wallGain: 0.28,
      width: 1.08,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.54)
    R[i] = softClip(R[i], 1.54)
  }
  return finalizeStereo(L, R, sr, 0.98, 34)
}

/**
 * X-4 Phaser — Max-Setting Phase Disintegrator:
 * Built directly on the real X-4 Phaser acoustic chassis (thermal-blooming atmospheric pressure concussion +
 * violent high-voltage air-ionization rip + roaring superheated plasma-lance torch + saturated magnetic grit),
 * escalated to maximum capacitor dump with waste-heat emitter vent hiss — ZERO cheesy raygun vibrato sines!
 */
export function synthDisintegrator(sr: number, variant = 0): StereoData {
  const rng = makeRng(0xd15101 + variant * 3989)
  const len = Math.floor(sr * 0.84)
  const dry = new Float32Array(len)
  const mech = new Float32Array(len)
  const latL = new Float32Array(len)
  const latR = new Float32Array(len)
  const tailL = new Float32Array(len)
  const tailR = new Float32Array(len)
  const jit = 0.96 + rng() * 0.08

  const svfSnap = new SVF()
  const svfAirWhip = new SVF()
  const svfTorch = new SVF()
  const svfSear = new SVF()
  const svfLow = new SVF()
  let ph1 = 0
  let phMod = 0

  const mainLen = Math.floor(sr * 0.56)
  for (let i = 0; i < mainLen; i++) {
    const t = i / sr
    // 1. Overcharged thermal-blooming atmospheric pressure concussion (bigger, deeper brother of synthX4!)
    const snapShock = friedlander(t, 0.002 * jit, 2.15, 0.00004)
    const bloomThump = friedlander(t - 0.0006, 0.0225 * jit, 2.1, 0.00028)
    const lowBoom =
      svfLow.process(white(rng) * 0.78 + crackle(rng, 2.25) * 0.82, 185 * jit, 0.82, sr, 'lp') *
      (t < 0.0014 ? t / 0.0014 : 1) *
      Math.exp(-t * 9.8)

    // 2. Violent atmospheric dielectric breakdown SNAP (lightning-arc air rip, 2.4 - 12 kHz!)
    const snapEnv = (t < 0.00016 ? t / 0.00016 : 1) * Math.exp(-t * 34)
    const snapNoise =
      svfSnap.process(crackle(rng, 1.98) * 1.9 + white(rng) * 0.24, (6400 * Math.exp(-t * 13) + 1450) * jit, 0.82, sr, 'bp') *
      snapEnv
    const airWhip =
      svfAirWhip.process(crackle(rng, 1.95) * 1.9 + white(rng) * 0.22, 7600 * jit, 0.82, sr, 'hp') * Math.exp(-t * 54)

    // 3. Sustained overcharged superheated plasma-lance roaring jet body (230 - 1480 Hz)
    const torchEnv = (t < 0.0018 ? t / 0.0018 : 1) * Math.exp(-t * 9.2)
    const torch =
      svfTorch.process(
        white(rng) * 0.5 + crackle(rng, 2.38) * 1.38,
        (1420 * Math.exp(-t * 7.2) + 235) * jit,
        0.88,
        sr,
        'bp',
      ) * torchEnv

    // Dark saturated 125 Hz industrial emitter transformer/containment grit (dies cleanly in ~140ms — ominous, zero "pew"!)
    phMod += (2 * Math.PI * 124 * jit) / sr
    ph1 += (2 * Math.PI * (152 * jit + Math.sin(phMod) * 48)) / sr
    const plasmaGrit = Math.tanh(Math.sin(ph1) * 2.2) * Math.exp(-t * 15.5) * 0.22

    // 4. Intense focused thermal ionization sear hiss
    const searEnv = (t < 0.003 ? t / 0.003 : 1) * Math.exp(-t * 8.4)
    const sear =
      svfSear.process(
        white(rng) * 0.44 + crackle(rng, 2.45) * 1.3,
        (3950 * Math.exp(-t * 6.0) + 1050) * jit,
        0.92,
        sr,
        'bp',
      ) * searEnv

    const mix =
      snapShock * 1.38 +
      bloomThump * 1.24 +
      lowBoom * 1.15 +
      snapNoise * 1.62 +
      airWhip * 1.05 +
      torch * 1.28 +
      plasmaGrit +
      sear * 0.78
    dry[i] += softClip(mix, 1.56, 0.09)
  }

  // Wide stereo ionized air crackle down the beam path
  addSupersonicCrackle(
    latL,
    sr,
    {
      startSec: 0.0018,
      durSec: 0.34,
      rateHz: 460,
      amp: 0.42,
      widthMsMin: 0.07,
      widthMsMax: 0.3,
      decayPow: 1.85,
      fHigh: 6800,
      fLow: 920,
    },
    rng,
  )
  addSupersonicCrackle(
    latR,
    sr,
    {
      startSec: 0.0024,
      durSec: 0.34,
      rateHz: 450,
      amp: 0.42,
      widthMsMin: 0.07,
      widthMsMax: 0.3,
      decayPow: 1.85,
      fHigh: 6500,
      fLow: 880,
    },
    rng,
  )
  addNoiseBurst(
    tailL,
    sr,
    { startSec: 0.032, durSec: 0.56, f0: 1750 * jit, f1: 120, q: 0.68, mode: 'lp', amp: 0.36, decayPow: 2.0, crackleMix: 0.48 },
    rng,
  )
  addNoiseBurst(
    tailR,
    sr,
    { startSec: 0.037, durSec: 0.58, f0: 1680 * jit, f1: 115, q: 0.68, mode: 'lp', amp: 0.36, decayPow: 2.0, crackleMix: 0.48 },
    rng,
  )

  // Mechanical emitter trigger snap + waste-heat thermal shutter vent hiss at 0.25s!
  addMechClick(
    mech,
    sr,
    { startSec: 0.0012, bodyHz: 480, midHz: 2450, hiHz: 5600, durSec: 0.013, amp: 0.36, thud: 0.26, metalness: 0.48 },
    rng,
  )
  addMechClick(
    mech,
    sr,
    { startSec: 0.24, bodyHz: 420, midHz: 2050, hiHz: 4900, durSec: 0.014, amp: 0.26, thud: 0.2, metalness: 0.5 },
    rng,
  )
  addNoiseBurst(
    mech,
    sr,
    { startSec: 0.248, durSec: 0.21, f0: 6800, f1: 2100, q: 1.15, mode: 'bp', amp: 0.22, attackSec: 0.008, decayPow: 1.85, crackleMix: 0.28 },
    rng,
  )

  const [L, R] = stereoizeGunshot(
    dry,
    sr,
    {
      mechMono: mech,
      mechPan: 0.08,
      lateralL: latL,
      lateralR: latR,
      tailL,
      tailR,
      earlyGain: 0.26,
      groundGain: 0.2,
      wallGain: 0.22,
      width: 1.04,
    },
    rng,
  )
  for (let i = 0; i < len; i++) {
    L[i] = softClip(L[i], 1.54)
    R[i] = softClip(R[i], 1.54)
  }
  return finalizeStereo(L, R, sr, 0.97, 26)
}

/**
 * Molecular vaporization & dry ash-sublimation collapse when a target disintegrates:
 * Electrostatic X-ray flash arc snap -> dense dry molecular ionization crackle & thermal sublimation hiss ->
 * subtle low-end air-inrush pressure drop as the body's mass vanishes into ash (ZERO synth chords!).
 */
export function synthDisintegrateDissolve(sr: number, variant = 0): Float32Array {
  const rng = makeRng(0xd15501 + variant * 2909)
  const dur = 1.05
  const len = Math.floor(sr * dur)
  const out = new Float32Array(len)
  const jit = 0.95 + rng() * 0.1
  const warm = makeWarmNoise(rng)
  const svfFlash = new SVF()
  const svfSublim = new SVF()
  const svfAsh = new SVF()
  const svfVac = new SVF()

  for (let i = 0; i < len; i++) {
    const t = i / sr
    const u = t / dur
    // 1. Initial electrostatic flash breakdown as X-ray skeleton flares (0..90ms)
    const flashSnap = friedlander(t, 0.0024 * jit, 2.2, 0.00005)
    const flashArc =
      svfFlash.process(crackle(rng, 1.98) * 1.85 + white(rng) * 0.25, (6200 * Math.exp(-t * 10) + 1400) * jit, 0.85, sr, 'bp') *
      Math.exp(-t * 15)

    // 2. Dry thermal sublimation rush as armor & tissue flash directly into ash (40..920ms)
    const subEnv = Math.min(1, t / 0.055) * Math.pow(Math.max(0, 1 - u), 1.35)
    const sublim =
      svfSublim.process(
        warm(0.6) * 0.82 + crackle(rng, 2.35) * 1.12,
        (3600 * Math.pow(0.28, u) + 780) * jit,
        0.82,
        sr,
        'bp',
      ) * subEnv

    // 3. Delicate dry rising ash whisper tail
    const ashEnv = Math.sin(Math.min(1, u) * Math.PI) * Math.pow(Math.max(0, 1 - u), 0.85)
    const ashWhisper = svfAsh.process(white(rng) * 0.55 + warm(0.4) * 0.45, (4800 - u * 2400) * jit, 0.9, sr, 'hp') * ashEnv * 0.34

    // 4. Subtle low-frequency air-inrush rumble as solid volume collapses into empty space
    const vacEnv = Math.sin(Math.min(1, u) * Math.PI) * 0.75
    const vac = svfVac.process(warm(0.82), (140 - u * 55) * jit, 0.8, sr, 'lp') * vacEnv * 0.58

    out[i] += softClip(flashSnap * 0.82 + flashArc * 1.05 + sublim * 1.12 + ashWhisper + vac, 1.48, 0.08)
  }

  // Granular electrostatic ionization crackle pops decaying smoothly into silent empty air
  addSupersonicCrackle(
    out,
    sr,
    {
      startSec: 0.014,
      durSec: 0.88,
      rateHz: 390,
      amp: 0.52,
      widthMsMin: 0.06,
      widthMsMax: 0.28,
      decayPow: 1.5,
      fHigh: 7800,
      fLow: 1150,
    },
    rng,
  )
  return finalizeMono(out, sr, 0.88, 28)
}
