// The dawn scene's drawing helpers (dawnScene.ts): the sun, the ridges' lines, trees, groves, fog
// banks and the animals' frame strips. Internal to the design package.
import { colors } from './colors';
import { dawnSprites, type DawnSprite } from './dawnSprites.generated';
import { DAWN_PAINTS, DAWN_VIEW, type Paint } from './dawnPaints';

export const SUN = { x: 815, y: 688, r: 46, rings: [140, 240, 360] } as const;

/** The line the doe and the turkeys stand on. */
export const GROUND_Y = 800;
export const MID_Y = 734;
export const FAR_Y = 684;

/** The far ridge's skyline: seed, height, roll and step for ridge(). */
export const FAR_RIDGE = [11, FAR_Y, 34, 40] as const;

/** Clip path: the sky above the far ridge. The sun and its light are drawn inside it. */
export const SKY_CLIP = 'dawn-sky';

/** Extra drawing beyond both sides, so the slow sideways drift never shows an edge. */
export const BLEED = 80;

// ---------------------------------------------------------------- small helpers
export const n = (v: number) => String(Math.round(v * 10) / 10);

export const fill = (p: Paint) =>
  `fill="${colors[p.token]}"${p.opacity < 1 ? ` fill-opacity="${p.opacity}"` : ''}`;

/** Deterministic random numbers, so the drawing is the same on every build. */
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

/**
 * A rolling skyline from left to right, closed along the bottom of the picture (the ridge) or, with
 * `closeY` 0, along the top (the sky above it, to clip things that rise from behind the ridge).
 */
export function ridge(
  seed: number,
  y: number,
  roll: number,
  step: number,
  closeY: number = DAWN_VIEW.height,
): string {
  const rnd = random(seed);
  const pts: string[] = [];
  let level = y;
  for (let x = -BLEED; x <= DAWN_VIEW.width + BLEED; x += step) {
    level += (rnd() - 0.5) * roll;
    level += (y - level) * 0.25;
    pts.push(`${n(x)} ${n(level)}`);
  }
  const [first, ...rest] = pts;
  // Pairs of points make quadratic curves (control, end). With an odd count the last point has
  // no partner: complete its Q by ending on that same point (a straight segment to it).
  const curve = (p: string, i: number) =>
    i % 2 ? p : i === rest.length - 1 ? `Q${p} ${p}` : `Q${p}`;
  return `M${first} ${rest.map(curve).join(' ')} L${DAWN_VIEW.width + BLEED} ${closeY} L${-BLEED} ${closeY}Z`;
}

/**
 * A bare hardwood: a tapering trunk that forks into rising limbs and twigs. Returns one path
 * per stroke width (thick first).
 */
function tree(
  seed: number,
  x: number,
  baseY: number,
  height: number,
  girth: number,
  depth: number,
): string {
  const rnd = random(seed);
  const strokes = new Map<number, string[]>();
  const line = (x1: number, y1: number, x2: number, y2: number, w: number) => {
    const key = Math.max(1, Math.round(w));
    const list = strokes.get(key) ?? [];
    list.push(`M${Math.round(x1)} ${Math.round(y1)}L${Math.round(x2)} ${Math.round(y2)}`);
    strokes.set(key, list);
  };
  const grow = (
    x0: number,
    y0: number,
    angle: number,
    length: number,
    w: number,
    depth: number,
  ) => {
    const x1 = x0 + Math.sin(angle) * length;
    const y1 = y0 - Math.cos(angle) * length;
    line(x0, y0, x1, y1, w);
    if (depth === 0 || w < 1.2) return;
    // the leader carries on nearly straight; one or two limbs leave it at an acute angle
    grow(x1, y1, angle * 0.6 + (rnd() - 0.5) * 0.22, length * 0.8, w * 0.72, depth - 1);
    const limbs = rnd() < 0.3 ? 2 : 1;
    for (let i = 0; i < limbs; i++) {
      const side = (i === 0 ? 1 : -1) * (rnd() < 0.5 ? 1 : -1);
      grow(
        x1,
        y1,
        angle + side * (0.35 + rnd() * 0.3),
        length * (0.45 + rnd() * 0.25),
        w * 0.45,
        depth - 1,
      );
    }
  };
  grow(x, baseY + 6, (rnd() - 0.5) * 0.06, height * 0.36, girth, depth);
  return [...strokes.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([w, d]) => `<path stroke-width="${w}" d="${d.join('')}"/>`)
    .join('');
}

/** A row of trees as strokes in one paint. */
export function grove(
  seed: number,
  paint: Paint,
  trees: readonly [x: number, height: number, girth: number][],
  baseY: number,
  depth: number,
): string {
  return `<g fill="none" stroke="${colors[paint.token]}" stroke-linecap="round">${trees
    .map(([x, h, g], i) => tree(seed + i * 101, x, baseY, h, g, depth))
    .join('')}</g>`;
}

/** A fog bank: a long flat shape with a scalloped top, drawn twice so it can drift for ever. */
export function fogBank(seed: number, y: number, thickness: number, name: string): string {
  const rnd = random(seed);
  const period = DAWN_VIEW.width + 2 * BLEED;
  let d = '';
  for (let x = 0; x < period;) {
    const w = 180 + rnd() * 260;
    const h = thickness * (0.5 + rnd() * 0.5);
    d += `M${n(x - 30)} ${y}a${n(w / 2 + 30)} ${n(h)} 0 0 1 ${n(w + 60)} 0z`;
    x += w * 0.72;
  }
  const bank = `<path d="${d}"/><rect x="0" y="${y - 1}" width="${period}" height="${n(thickness * 0.5)}"/>`;
  return `<g class="dawn-fog dawn-fog-${name}" ${fill(DAWN_PAINTS.fog)}><g>${bank}</g><g transform="translate(${period})">${bank}</g></g>`;
}

// ---------------------------------------------------------------- animals (frame strips)
export interface Placement {
  /** Unique name: the CSS animation and clip path are named after it. */
  id: string;
  sprite: DawnSprite;
  /** Where the animal's ground point goes. */
  x: number;
  y: number;
  /** Viewbox units per path unit. */
  scale: number;
  /** Sprites face right; true turns the animal to face left. */
  faceLeft?: boolean;
  /** Start this far into the loop (seconds), so animals of one kind are out of step. */
  offset?: number;
  /** When motion is off, the animal shows its pose at this time into the loop (seconds). */
  still: number;
  paint: Paint;
}

const cellAt = (s: DawnSprite, seconds: number) =>
  s.frames[Math.round(seconds * s.fps) % s.frames.length] ?? 0;

/**
 * One animal: its distinct frames side by side behind a one-frame window, and a stepped
 * animation that slides the right frame into the window. Returns the markup and its CSS.
 */
export function animal(p: Placement): { svg: string; css: string } {
  const s = p.sprite;
  const seconds = s.frames.length / s.fps;
  const steps: string[] = [];
  let last = -1;
  s.frames.forEach((cell, i) => {
    if (cell === last) return;
    last = cell;
    steps.push(
      `${Math.round((i / s.frames.length) * 100000) / 1000}%{transform:translateX(${-cell * s.width}px)}`,
    );
  });
  const flip = p.faceLeft ? -1 : 1;
  const svg =
    `<g transform="translate(${n(p.x)} ${n(p.y)}) scale(${p.scale * flip} ${p.scale}) translate(${-s.originX} ${-s.groundY})" ${fill(p.paint)} fill-rule="evenodd">` +
    `<g clip-path="url(#dawn-window-${p.id})"><g class="dawn-strip dawn-${p.id}">${s.cells
      .map((d, i) => `<path${i ? ` transform="translate(${i * s.width})"` : ''} d="${d}"/>`)
      .join('')}</g></g></g>`;
  const css =
    `.dawn-${p.id}{transform:translateX(${-cellAt(s, p.still) * s.width}px);animation:dawn-${p.id} ${seconds}s step-end ${-(p.offset ?? 0)}s infinite}` +
    `@keyframes dawn-${p.id}{${steps.join('')}}`;
  return { svg, css };
}

export const window_ = (id: string, s: DawnSprite) =>
  `<clipPath id="dawn-window-${id}"><rect width="${s.width}" height="${s.height}"/></clipPath>`;

export const sprite = (name: keyof typeof dawnSprites): DawnSprite => dawnSprites[name];

/** Scale that draws a path unit at the size of an animal standing on the near ground. */
export const NEAR_SCALE = 0.62;
export const WALK_SECONDS = 84;
