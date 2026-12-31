/**
 * Fast, zero-allocation deterministic PRNG (Mulberry32) with transparent fallback to `Math.random()`.
 * - Unseeded (`seed === null`): delegates directly to `Math.random()` for normal gameplay.
 * - Seeded (`setSeed(n)`): produces an identical stream across resets and runs for reproducible
 *   combat soaks, physics debugging, and bug reproductions (`?seed=1337`).
 */
export class SeededRng {
  private seedValue: number | null = null
  private state = 0

  getSeed(): number | null {
    return this.seedValue
  }

  setSeed(seed: number | null) {
    if (seed === null || !Number.isFinite(seed)) {
      this.seedValue = null
      this.state = 0
      return
    }
    const normalized = Math.trunc(seed) >>> 0
    this.seedValue = normalized
    this.state = normalized
  }

  reset() {
    if (this.seedValue !== null) {
      this.state = this.seedValue
    }
  }

  next(): number {
    if (this.seedValue === null) return Math.random()
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
