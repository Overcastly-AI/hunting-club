/**
 * The mark's geometry (logo.ts): the ridge's contours, where the party sits on them and the fit in
 * the drawing area. Internal to the design package: logoMark.ts draws and measures from it.
 */
import { LOGO_VIEWBOX, type LogoVariant } from './logoShape.ts';

interface Dot {
  /** The contour it sits on (0 is the crest). */
  ring: number;
  /**
   * Where on it: the direction the contour faces there, in degrees clockwise from east as drawn
   * (SVG's y runs down; -40 is the upper right).
   */
  deg: number;
  you: boolean;
}

/** One master's shapes, in viewBox units. */
export interface Geometry {
  rings: number;
  stroke: number;
  /** Edge-to-edge gap between contours across the ridge, before the steep side closes it up. */
  gap: number;
  /** The crest (innermost contour): half its length and half its width, before the tilt. */
  crest: readonly [number, number];
  /** How far the gaps close up on the steep side (0.5: to half the gap). */
  steepness: number;
  youRadius: number;
  partyRadius: number;
  dots: readonly Dot[];
}

/**
 * Terrain, not waves (Legal, 2026-12-11: clearly unlike a broadcast mark): the contours form an
 * elongated, asymmetric ridge, about 1.3:1 overall and tilted about 15 degrees, rising to the right.
 * Every contour follows the long, narrow crest, so none is a circle; each sits a little further from
 * the steep side than the one inside it, so no two share a centre and the lines close up on the
 * upper right.
 */
export const TILT_DEG = -15;

/** The steep side: upper right, as drawn. */
export const STEEP_DEG = -40;

/** You: on the outer contour at the lower right, clear of the steep bunch so it reads. */
const YOU_DEG = 30;

/**
 * The crest's asymmetry: one end broader than the other, like a real ridge, from two gentle
 * harmonics (an instrument-drawn line, not a hand's wobble). Each is [frequency, amplitude, phase].
 */
const OUTLINE: readonly (readonly [number, number, number])[] = [
  [1, 0.06, 0.3],
  [2, 0.025, 1.2],
];

/** Points per contour before smoothing: few nodes, so the curves stay clean at small sizes. */
const NODES = 72;

export const GEOMETRY: Record<LogoVariant, Geometry> = {
  // 1024 px: a 40 px stroke (2.5 units), gaps at least 1.25x the stroke.
  master: {
    rings: 4,
    stroke: 2.5,
    gap: 3.4,
    crest: [8.6, 2],
    steepness: 0.5,
    youRadius: 3.2, // 10% of the width, across
    partyRadius: 2.24, // 7%
    dots: [
      { ring: 3, deg: YOU_DEG, you: true },
      { ring: 3, deg: 165, you: false },
      { ring: 1, deg: 250, you: false },
    ],
  },
  // 87 px and below: three contours at 7% of the canvas.
  small: {
    rings: 3,
    stroke: 4.48,
    gap: 5,
    crest: [6.8, 1.3],
    steepness: 0.5,
    youRadius: 4.2,
    partyRadius: 3.2,
    dots: [
      { ring: 2, deg: YOU_DEG, you: true },
      { ring: 2, deg: 165, you: false },
      { ring: 1, deg: 250, you: false },
    ],
  },
  // 32 px: two contours and you, a 2 px stroke.
  favicon32: {
    rings: 2,
    stroke: 4,
    gap: 6,
    crest: [11, 5],
    steepness: 0.5,
    youRadius: 6,
    partyRadius: 0,
    dots: [{ ring: 1, deg: YOU_DEG, you: true }],
  },
  // 16 px: one ring and you on the plate.
  favicon16: {
    rings: 1,
    stroke: 8,
    gap: 0,
    crest: [22, 15],
    steepness: 0,
    youRadius: 10,
    partyRadius: 0,
    dots: [{ ring: 0, deg: YOU_DEG, you: true }],
  },
};

/** The knockout around a dot (background showing through), as a share of the stroke. */
export const KNOCKOUT = 0.5;

/** Mask luminance (what of the contours is kept or cut), not paint: no color reaches the page. */
export const MASK = { keep: 'white', cut: 'black' } as const;
type Point = readonly [number, number];
export const rad = (deg: number) => (deg * Math.PI) / 180;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export const rotate = ([x, y]: Point, deg: number): Point => {
  const [c, s] = [Math.cos(rad(deg)), Math.sin(rad(deg))];
  return [x * c - y * s, x * s + y * c];
};

/** The crest at parameter `t`, before the tilt. */
function crestAt(g: Geometry, t: number): Point {
  const shape = 1 + OUTLINE.reduce((sum, [k, a, p]) => sum + a * Math.sin(k * t + p), 0);
  return [g.crest[0] * shape * Math.cos(t), g.crest[1] * shape * Math.sin(t)];
}

/**
 * A point of contour `ring` at parameter `t`, tilted, around (0, 0). Each contour runs parallel to
 * the crest (an outward offset of a smooth convex loop stays smooth), and reaches further away from
 * the steep side than towards it: there the gaps close up.
 */
export function pointOn(g: Geometry, ring: number, t: number): Point {
  const h = 1e-4;
  const [x0, y0] = crestAt(g, t - h);
  const [x1, y1] = crestAt(g, t + h);
  const [x, y] = crestAt(g, t);
  const len = Math.hypot(x1 - x0, y1 - y0);
  const [nx, ny] = [(y1 - y0) / len, -(x1 - x0) / len];
  const out = ring * (g.stroke + g.gap);
  const shift = -ring * g.gap * g.steepness;
  const steep = rad(STEEP_DEG - TILT_DEG);
  return rotate(
    [x + out * nx + shift * Math.cos(steep), y + out * ny + shift * Math.sin(steep)],
    TILT_DEG,
  );
}

const SAMPLES = 360;

export const samples = (g: Geometry, ring: number) =>
  Array.from({ length: SAMPLES }, (_, k) => pointOn(g, ring, (2 * Math.PI * k) / SAMPLES));

/** Which way the contour faces at each sample, degrees as drawn. */
export const facings = (pts: readonly Point[]) =>
  pts.map((_, k) => {
    const [p0, p1] = [pts[(k + SAMPLES - 1) % SAMPLES]!, pts[(k + 1) % SAMPLES]!];
    return (Math.atan2(-(p1[0] - p0[0]), p1[1] - p0[1]) * 180) / Math.PI;
  });

/** The parameter where contour `ring` faces `deg` (as drawn). */
export function paramFacing(g: Geometry, ring: number, deg: number): number {
  const face = facings(samples(g, ring));
  let best = 0;
  face.forEach((f, k) => {
    if (Math.abs(wrap(rad(f - deg))) < Math.abs(wrap(rad(face[best]! - deg)))) best = k;
  });
  return (2 * Math.PI * best) / SAMPLES;
}

/** The mark's placement: the outer contour's box (with its stroke) centred in the viewBox. */
interface Fit {
  cx: number;
  cy: number;
  /** The outer contour's bounds around (0, 0), strokes included. */
  box: { minX: number; maxX: number; minY: number; maxY: number };
}

export function fit(g: Geometry): Fit {
  const half = g.stroke / 2;
  let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let k = 0; k < 720; k++) {
    const [x, y] = pointOn(g, g.rings - 1, (2 * Math.PI * k) / 720);
    [minX, maxX, minY, maxY] = [
      Math.min(minX, x),
      Math.max(maxX, x),
      Math.min(minY, y),
      Math.max(maxY, y),
    ];
  }
  const box = { minX: minX - half, maxX: maxX + half, minY: minY - half, maxY: maxY + half };
  return {
    cx: LOGO_VIEWBOX / 2 - (box.minX + box.maxX) / 2,
    cy: LOGO_VIEWBOX / 2 - (box.minY + box.maxY) / 2,
    box,
  };
}

export const fmt = (n: number) => (Math.round(n * 100) / 100).toString();

/** A closed contour through NODES points, as Catmull-Rom curves turned into cubic Béziers. */
export function contourPath(g: Geometry, ring: number, cx: number, cy: number): string {
  const pts = Array.from({ length: NODES }, (_, k) => {
    const [x, y] = pointOn(g, ring, (2 * Math.PI * k) / NODES);
    return [cx + x, cy + y] as const;
  });
  const at = (k: number) => pts[((k % NODES) + NODES) % NODES]!;
  let d = `M${fmt(at(0)[0])} ${fmt(at(0)[1])}`;
  for (let k = 0; k < NODES; k++) {
    const [p0, p1, p2, p3] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${fmt(c1[0]!)} ${fmt(c1[1]!)} ${fmt(c2[0]!)} ${fmt(c2[1]!)} ${fmt(p2[0])} ${fmt(p2[1])}`;
  }
  return `${d}Z`;
}
