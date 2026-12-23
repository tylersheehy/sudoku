// The engine's random number generator (SplitMix64), written in JavaScript so the old solver can be
// driven by exactly the same numbers. Must match engine/prng.hpp.
const MASK = (1n << 64n) - 1n;
export const GAMMA = 0x9E3779B97F4A7C15n;
export const GENERATOR_VERSION = 1;
export const MAX_ATTEMPTS = 4096;

export function mix64(x) {
  let z = x & MASK;
  z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & MASK;
  z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & MASK;
  return z ^ (z >> 31n);
}

export class SplitMix64 {
  constructor(state) { this.state = state & MASK; }
  next() {
    this.state = (this.state + GAMMA) & MASK;
    return mix64(this.state);
  }
  // The top 32 bits as a fraction. (fraction * n) | 0 then equals the engine's (u32 * n) >> 32 exactly,
  // because u32 * n fits in a double without rounding.
  fraction() { return Number(this.next() >> 32n) / 4294967296; }
  below(n) { return Math.floor(this.fraction() * n); }
}

// Every attempt at making a puzzle gets its own stream of numbers.
export const attemptStream = (seed, k) => new SplitMix64(mix64(seed + BigInt(k) * GAMMA));
export const dailySeed = (day, difficulty) =>
  mix64((BigInt(day) << 16n) | (BigInt(difficulty) << 8n) | BigInt(GENERATOR_VERSION));
