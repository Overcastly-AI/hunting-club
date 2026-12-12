import { darkTheme } from './theme.ts';

/**
 * The Overcastly mark (Design-approved topo, 2026-12-11): topographic contours with your party's
 * positions. The contours of one elongated, tilted ridge bunch together on the upper right like a
 * steep slope, and the party's three radios sit on them. Orange
 * (BLAZE) is you, at the steep edge; the two light dots are the rest of the party at other
 * elevations. One source for the app icon and splash (APP_ICONS), the favicons, the 180 home
 * screen icon, the header marks and the site's logo and Open Graph cards: every rendering comes
 * from these shapes and the tokens below.
 *
 * Masters by size (Design's spec): `master` (4 contours) at 88 px and up; `small` (3 heavier
 * contours) at 87 px and below (the 29 and 40 pt icon sizes, headers); `favicon32` (2 contours and
 * you) and `favicon16` (1 ring and you) for browser tabs.
 */

/** The logo's colors, named, each one an existing theme token (Field, the dark theme). */
export const LOGO_COLORS = {
  /** The icon plate. */
  logoBg: darkTheme.colors.plate,
  /** The plate's lower edge (a soft vertical gradient from logoBg). */
  logoBgRaised: darkTheme.colors.raised,
  /** Contours and the party's light dots. */
  logoLine: darkTheme.colors.text,
  /** You: hunter orange (BLAZE). */
  logoYou: darkTheme.colors.accent,
} as const;

/** Drawing area of the mark (viewBox units); 1024 px icons are 16 px per unit. */
export const LOGO_VIEWBOX = 64;

/** The largest icon size, in pixels, drawn from the `small` master (Design: 87 px and below). */
export const LOGO_SMALL_MAX_PX = 87;

export type LogoVariant = 'master' | 'small' | 'favicon32' | 'favicon16';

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
interface Geometry {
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
const TILT_DEG = -15;
/** The steep side: upper right, as drawn. */
const STEEP_DEG = -40;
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

const GEOMETRY: Record<LogoVariant, Geometry> = {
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
const KNOCKOUT = 0.5;
/** Mask luminance (what of the contours is kept or cut), not paint: no color reaches the page. */
const MASK = { keep: 'white', cut: 'black' } as const;

type Point = readonly [number, number];

const rad = (deg: number) => (deg * Math.PI) / 180;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const rotate = ([x, y]: Point, deg: number): Point => {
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
function pointOn(g: Geometry, ring: number, t: number): Point {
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
const samples = (g: Geometry, ring: number) =>
  Array.from({ length: SAMPLES }, (_, k) => pointOn(g, ring, (2 * Math.PI * k) / SAMPLES));

/** Which way the contour faces at each sample, degrees as drawn. */
const facings = (pts: readonly Point[]) =>
  pts.map((_, k) => {
    const [p0, p1] = [pts[(k + SAMPLES - 1) % SAMPLES]!, pts[(k + 1) % SAMPLES]!];
    return (Math.atan2(-(p1[0] - p0[0]), p1[1] - p0[1]) * 180) / Math.PI;
  });

/** The parameter where contour `ring` faces `deg` (as drawn). */
function paramFacing(g: Geometry, ring: number, deg: number): number {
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

function fit(g: Geometry): Fit {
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

const fmt = (n: number) => (Math.round(n * 100) / 100).toString();

/** A closed contour through NODES points, as Catmull-Rom curves turned into cubic Béziers. */
function contourPath(g: Geometry, ring: number, cx: number, cy: number): string {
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

/** The measured shapes of a master, for tests and the preview (viewBox units). */
export interface LogoMeasure {
  rings: number;
  stroke: number;
  /** The narrowest edge-to-edge gap on the gentle side (contours facing 120 degrees or more from the steep side). */
  gap: number;
  /** The narrowest gap where the contours face the steep side. */
  steepGap: number;
  /** The narrowest gap anywhere. */
  minGap: number;
  /** The outer contour's larger side (strokes included) as a share of the viewBox. */
  fill: number;
  /** Each contour's length over its width, along and across the ridge (crest first). */
  aspects: number[];
  /** The ridge's tilt, degrees (rising to the right is negative in SVG's y-down terms). */
  tilt: number;
  youDiameter: number;
  partyDiameter: number;
  knockout: number;
}

export function measureLogo(variant: LogoVariant): LogoMeasure {
  const g = GEOMETRY[variant];
  const { box } = fit(g);
  const rings = Array.from({ length: g.rings }, (_, ring) => samples(g, ring));
  // Edge-to-edge gaps: from each point of a contour to the nearest point of the next one out.
  const gaps = rings.slice(0, -1).flatMap((inner, i) => {
    const face = facings(inner);
    return inner.map((p, k) => ({
      face: face[k]!,
      gap: Math.min(...rings[i + 1]!.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]))) - g.stroke,
    }));
  });
  const off = (f: number, deg: number) => Math.abs(wrap(rad(f - deg))) * (180 / Math.PI);
  const gapsWhere = (keep: (f: number) => boolean) =>
    gaps.length ? Math.min(...gaps.filter((x) => keep(x.face)).map((x) => x.gap)) : 0;
  const aspects = rings.map((pts) => {
    const flat = pts.map((p) => rotate(p, -TILT_DEG));
    const span = (i: 0 | 1) =>
      Math.max(...flat.map((p) => p[i])) - Math.min(...flat.map((p) => p[i])) + g.stroke;
    return span(0) / span(1);
  });
  return {
    rings: g.rings,
    stroke: g.stroke,
    gap: gapsWhere((f) => off(f, STEEP_DEG) >= 120),
    steepGap: gapsWhere((f) => off(f, STEEP_DEG) <= 10),
    minGap: gapsWhere(() => true),
    fill: Math.max(box.maxX - box.minX, box.maxY - box.minY) / LOGO_VIEWBOX,
    aspects,
    tilt: TILT_DEG,
    youDiameter: 2 * g.youRadius,
    partyDiameter: 2 * g.partyRadius,
    knockout: KNOCKOUT * g.stroke,
  };
}

export interface LogoMarkOptions {
  /** Which master (default `master`). */
  variant?: LogoVariant;
  /**
   * `rounded`: the plate with rounded corners (favicons). `square`: full-bleed plate (OS icon
   * masks round it). `none`: transparent.
   */
  background?: 'rounded' | 'square' | 'none';
  /** Draw the contours and dots (off for a plain plate layer). */
  glyph?: boolean;
  /** One color for the whole glyph (Android themed-icon mask). */
  monochrome?: boolean;
  /** Empty margin around the drawing area, in viewBox units (keeps the glyph in a safe zone). */
  padding?: number;
  /**
   * The bare mark for a header, beside the wordmark: no plate, cropped to the contours, and the
   * lines and light dots in `currentColor` (the page's text color, light or dark). You stays BLAZE.
   */
  bare?: boolean;
}

/** The logo as an SVG string (colors from LOGO_COLORS only). */
export function logoMarkSvg(options: LogoMarkOptions = {}): string {
  const {
    variant = 'master',
    bare = false,
    background = bare ? 'none' : 'rounded',
    glyph = true,
    monochrome = false,
    padding = 0,
  } = options;
  const g = GEOMETRY[variant];
  const { cx, cy, box } = fit(g);
  const line = bare ? 'currentColor' : LOGO_COLORS.logoLine;
  const you = monochrome ? LOGO_COLORS.logoLine : LOGO_COLORS.logoYou;
  const extent = LOGO_VIEWBOX + 2 * padding;
  const viewBox = bare
    ? [cx + box.minX, cy + box.minY, box.maxX - box.minX, box.maxY - box.minY].map(fmt).join(' ')
    : padding
      ? `${-padding} ${-padding} ${extent} ${extent}`
      : `0 0 ${LOGO_VIEWBOX} ${LOGO_VIEWBOX}`;
  // Ids are per master, so two marks of the same master on one page share identical defs.
  const id = `ocl-${variant}${monochrome ? '-mono' : ''}`;
  const plate = `url(#${id}-plate)`;
  const tile = {
    rounded: `<rect width="${LOGO_VIEWBOX}" height="${LOGO_VIEWBOX}" rx="14" fill="${plate}"/>`,
    square: `<rect x="${-padding}" y="${-padding}" width="${extent}" height="${extent}" fill="${plate}"/>`,
    none: '',
  }[background];
  const dots = g.dots.map((dot) => {
    const [x, y] = pointOn(g, dot.ring, paramFacing(g, dot.ring, dot.deg));
    return { x: cx + x, y: cy + y, r: dot.you ? g.youRadius : g.partyRadius, you: dot.you };
  });
  const defs = [
    tile
      ? `<linearGradient id="${id}-plate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${LOGO_COLORS.logoBg}"/><stop offset="1" stop-color="${LOGO_COLORS.logoBgRaised}"/></linearGradient>`
      : '',
    // The knockout: the contours are cut around each dot, so a dot never merges with its line.
    glyph
      ? `<mask id="${id}-cut" maskUnits="userSpaceOnUse" x="-${extent}" y="-${extent}" width="${3 * extent}" height="${3 * extent}"><rect x="-${extent}" y="-${extent}" width="${3 * extent}" height="${3 * extent}" fill="${MASK.keep}"/>${dots
          .map(
            (d) =>
              `<circle cx="${fmt(d.x)}" cy="${fmt(d.y)}" r="${fmt(d.r + KNOCKOUT * g.stroke)}" fill="${MASK.cut}"/>`,
          )
          .join('')}</mask>`
      : '',
  ].join('');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">`,
    defs ? `<defs>${defs}</defs>` : '',
    tile,
    ...(glyph
      ? [
          `<g fill="none" stroke="${line}" stroke-width="${fmt(g.stroke)}" stroke-linecap="round" mask="url(#${id}-cut)">`,
          ...Array.from(
            { length: g.rings },
            (_, ring) => `<path d="${contourPath(g, ring, cx, cy)}"/>`,
          ),
          '</g>',
          ...dots.map(
            (d) =>
              `<circle cx="${fmt(d.x)}" cy="${fmt(d.y)}" r="${fmt(d.r)}" fill="${d.you ? you : line}"/>`,
          ),
        ]
      : []),
    '</svg>',
  ].join('');
}

/** The master for an icon `size` pixels across (Design: the small master at 87 px and below). */
export const logoVariantFor = (size: number): LogoVariant =>
  size <= LOGO_SMALL_MAX_PX ? 'small' : 'master';

/**
 * The app's icon and splash PNGs (app/assets), all rendered from the mark by
 * `npm run icons -w @huntclub/design`; a test keeps the committed files in sync.
 * Sizes are the ones app.config.ts uses.
 */
export const APP_ICONS = [
  // iOS and the Android legacy icon: full-bleed plate, the OS applies its mask.
  { file: 'icon.png', size: 1024, mark: { background: 'square' } },
  // Android adaptive icon: the glyph inside the safe zone, over a plain plate layer.
  { file: 'android-icon-foreground.png', size: 512, mark: { background: 'none', padding: 16 } },
  { file: 'android-icon-background.png', size: 512, mark: { background: 'square', glyph: false } },
  {
    file: 'android-icon-monochrome.png',
    size: 432,
    mark: { background: 'none', padding: 16, monochrome: true },
  },
  // Splash: the glyph on the splash background color (app.config.ts).
  { file: 'splash-icon.png', size: 1024, mark: { background: 'none', padding: 4 } },
  { file: 'favicon.png', size: 48, mark: { variant: 'small' } },
] as const satisfies readonly { file: string; size: number; mark: LogoMarkOptions }[];

/**
 * The iOS app icon slots ("All Sizes", phone and tablet): [points, scale]. Each is drawn at its own
 * pixel size from its own master (logoVariantFor), so the 29 and 40 pt Settings, Spotlight and
 * notification sizes use the small master, never a downscale of the 1024 one. The app's config
 * plugin (app/plugins/withAppIconSizes.js) puts them in the asset catalog.
 */
export const IOS_ICON_SLOTS = [
  [20, 2],
  [20, 3],
  [29, 2],
  [29, 3],
  [38, 2],
  [38, 3],
  [40, 2],
  [40, 3],
  [60, 2],
  [60, 3],
  [64, 2],
  [64, 3],
  [68, 2],
  [76, 2],
  [83.5, 2],
] as const;
export const iosSlotPx = ([points, scale]: readonly [number, number]) => Math.round(points * scale);
/** Every pixel size the slots need, once each. */
export const IOS_ICON_SIZES = [...new Set(IOS_ICON_SLOTS.map(iosSlotPx))].sort((a, b) => a - b);
/** Where the per-size icons are, under app/assets. */
export const IOS_ICON_DIR = 'ios-icon';
export const iosIconFile = (size: number) => `icon-${size}.png`;

/**
 * Android's adaptive icon foreground at the densities whose launcher icon (48 dp) is 87 px or
 * less: mdpi and hdpi get the small master; xhdpi and up keep the 1024 master's foreground. The
 * layer is 108 dp; the glyph sits in its safe zone as in APP_ICONS' foreground.
 */
const ANDROID_DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 } as const;
export const ANDROID_SMALL_FOREGROUNDS = Object.entries(ANDROID_DENSITIES)
  .filter(([, factor]) => 48 * factor <= LOGO_SMALL_MAX_PX)
  .map(([density, factor]) => ({
    density,
    size: 108 * factor,
    file: `foreground-${density}.png`,
    mark: { variant: 'small', background: 'none', padding: 16 } as const satisfies LogoMarkOptions,
  }));
export const ANDROID_ICON_DIR = 'android-icon';

/** The SVG favicon's file name at the site root (the public site writes it from the mark). */
export const FAVICON_SVG = 'favicon.svg';
/** The SVG favicon's mark: tabs draw it at 16 to 32 px. */
export const FAVICON_SVG_MARK = { variant: 'favicon32' } as const satisfies LogoMarkOptions;

/**
 * The site's /favicon.ico (site/public, served as is): one image per size browsers and crawlers
 * ask for, each from its own master, packed into one ICO by the same icons script.
 */
export const FAVICON_ICO = {
  file: 'favicon.ico',
  images: [
    { size: 16, mark: { variant: 'favicon16' } },
    { size: 32, mark: { variant: 'favicon32' } },
    { size: 48, mark: { variant: 'small' } },
  ],
} as const satisfies {
  file: string;
  images: readonly { size: number; mark: LogoMarkOptions }[];
};

/** The home screen icon a phone saves for the site (site/public; iOS rounds the corners). */
export const APPLE_TOUCH_ICON = {
  file: 'apple-touch-icon.png',
  size: 180,
  mark: { background: 'square' },
} as const satisfies { file: string; size: number; mark: LogoMarkOptions };

/**
 * The favicon links every page's head carries (the club admin's and the public site's); the files
 * are served from the site root by the public site.
 */
export const FAVICON_LINKS = [
  { rel: 'icon', href: `/${FAVICON_ICO.file}`, sizes: '48x48' },
  { rel: 'icon', type: 'image/svg+xml', href: `/${FAVICON_SVG}` },
  {
    rel: 'apple-touch-icon',
    href: `/${APPLE_TOUCH_ICON.file}`,
    sizes: `${APPLE_TOUCH_ICON.size}x${APPLE_TOUCH_ICON.size}`,
  },
] as const;

/**
 * The header lockup (Design's spec): the bare mark beside the wordmark set in live Archivo text,
 * 800 weight at 82% width. The mark is 1.4x the wordmark's cap height, 0.35x its own height from
 * the word. CSS lengths in em of the wordmark's font size, from Archivo's cap height.
 */
/** The attribute that marks the lockup and its mark for the generated CSS (ui.ts). */
export const LOGO_ATTR = 'data-logo';

/** Archivo's cap height (OS/2 sCapHeight 686 of 1000 units). */
export const ARCHIVO_CAP_HEIGHT = 0.686;
const em = (n: number) => `${Math.round(n * 1000) / 1000}em`;
export const LOGO_LOCKUP = {
  weight: 800,
  stretch: '82%',
  markHeight: em(1.4 * ARCHIVO_CAP_HEIGHT),
  gap: em(0.35 * 1.4 * ARCHIVO_CAP_HEIGHT),
} as const;
