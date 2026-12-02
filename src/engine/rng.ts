/**
 * Deterministic Mulberry32 PRNG.
 * Guarantees 100% reproducible cargo generation and solver tie-breaking for a given seed.
 */
export function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

export function randStep(
  rng: () => number,
  min: number,
  max: number,
  step: number
): number {
  const steps = Math.max(0, Math.floor((max - min) / step))
  return min + Math.floor(rng() * (steps + 1)) * step
}
