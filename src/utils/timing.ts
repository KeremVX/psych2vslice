/** Rounds to `digits` decimals; removes float noise such as 5625.000000000001. */
export function round(n: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** Milliseconds per beat. */
export function beatMs(bpm: number): number {
  return 60000 / bpm;
}

/** Milliseconds per step (a quarter of a beat). */
export function stepMs(bpm: number): number {
  return 15000 / bpm;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
