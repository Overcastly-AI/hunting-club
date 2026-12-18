// Helpers for the design package's deterministic SVG drawings (aerial.ts, the dawn scene's
// dawnShapes.ts): seeded random numbers and coordinates written to a tenth of a px.

/** A coordinate for an SVG path, to a tenth of a px. */
export const n = (v: number) => String(Math.round(v * 10) / 10);

/** Deterministic random numbers in [0, 1) from a seed, so a drawing is the same on every build. */
export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
