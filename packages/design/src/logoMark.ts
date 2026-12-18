/** The mark drawn as SVG at each master, and measured (logo.ts). */
import {
  type Geometry,
  contourPath,
  facings,
  fit,
  fmt,
  GEOMETRY,
  KNOCKOUT,
  MASK,
  paramFacing,
  pointOn,
  rad,
  rotate,
  samples,
  STEEP_DEG,
  TILT_DEG,
  wrap,
} from './logoGeometry.ts';
import { LOGO_COLORS, LOGO_SMALL_MAX_PX, LOGO_VIEWBOX, type LogoVariant } from './logoShape.ts';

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
  /**
   * Your dot's colour in place of BLAZE: a theme's own `accent` where hunter orange is not
   * allowed (the app's red light theme draws its bare mark in its reds).
   */
  you?: string;
  /** The contours' and party dots' colour in place of the light line (the dim splash). */
  line?: string;
}

/** A dot as drawn: its centre and radius in the drawing area, and whether it is you. */
interface MarkDot {
  x: number;
  y: number;
  r: number;
  you: boolean;
}

/** The viewBox: the contours' own box when bare, else the drawing area and its padding. */
function markViewBox(placed: ReturnType<typeof fit>, bare: boolean, padding: number): string {
  const { cx, cy, box } = placed;
  const extent = LOGO_VIEWBOX + 2 * padding;
  if (bare)
    return [cx + box.minX, cy + box.minY, box.maxX - box.minX, box.maxY - box.minY]
      .map(fmt)
      .join(' ');
  return padding
    ? `${-padding} ${-padding} ${extent} ${extent}`
    : `0 0 ${LOGO_VIEWBOX} ${LOGO_VIEWBOX}`;
}

/**
 * The plate's gradient (with a plate), and the knockout (with the glyph): the contours are cut
 * around each dot, so a dot never merges with its line.
 */
function markDefs(
  id: string,
  mark: { tile: string; glyph: boolean },
  dots: MarkDot[],
  g: Geometry,
  extent: number,
): string {
  return [
    mark.tile
      ? `<linearGradient id="${id}-plate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${LOGO_COLORS.logoBg}"/><stop offset="1" stop-color="${LOGO_COLORS.logoBgRaised}"/></linearGradient>`
      : '',
    mark.glyph
      ? `<mask id="${id}-cut" maskUnits="userSpaceOnUse" x="-${extent}" y="-${extent}" width="${3 * extent}" height="${3 * extent}"><rect x="-${extent}" y="-${extent}" width="${3 * extent}" height="${3 * extent}" fill="${MASK.keep}"/>${dots
          .map(
            (d) =>
              `<circle cx="${fmt(d.x)}" cy="${fmt(d.y)}" r="${fmt(d.r + KNOCKOUT * g.stroke)}" fill="${MASK.cut}"/>`,
          )
          .join('')}</mask>`
      : '',
  ].join('');
}

/** The contours, cut by the knockout, then the dots: the party's in `line`, yours in `you`. */
function markGlyph(
  id: string,
  g: Geometry,
  placed: ReturnType<typeof fit>,
  dots: MarkDot[],
  ink: { line: string; you: string },
): string[] {
  return [
    `<g fill="none" stroke="${ink.line}" stroke-width="${fmt(g.stroke)}" stroke-linecap="round" mask="url(#${id}-cut)">`,
    ...Array.from(
      { length: g.rings },
      (_, ring) => `<path d="${contourPath(g, ring, placed.cx, placed.cy)}"/>`,
    ),
    '</g>',
    ...dots.map(
      (d) =>
        `<circle cx="${fmt(d.x)}" cy="${fmt(d.y)}" r="${fmt(d.r)}" fill="${d.you ? ink.you : ink.line}"/>`,
    ),
  ];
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
  const placed = fit(g);
  const line = bare ? 'currentColor' : (options.line ?? LOGO_COLORS.logoLine);
  const you = monochrome ? LOGO_COLORS.logoLine : (options.you ?? LOGO_COLORS.logoYou);
  const extent = LOGO_VIEWBOX + 2 * padding;
  // Ids are per master, so two marks of the same master on one page share identical defs.
  const id = `ocl-${variant}${monochrome ? '-mono' : ''}`;
  const plate = `url(#${id}-plate)`;
  const tile = {
    rounded: `<rect width="${LOGO_VIEWBOX}" height="${LOGO_VIEWBOX}" rx="14" fill="${plate}"/>`,
    square: `<rect x="${-padding}" y="${-padding}" width="${extent}" height="${extent}" fill="${plate}"/>`,
    none: '',
  }[background];
  const dots = g.dots.map((dot): MarkDot => {
    const [x, y] = pointOn(g, dot.ring, paramFacing(g, dot.ring, dot.deg));
    return {
      x: placed.cx + x,
      y: placed.cy + y,
      r: dot.you ? g.youRadius : g.partyRadius,
      you: dot.you,
    };
  });
  const defs = markDefs(id, { tile, glyph }, dots, g, extent);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${markViewBox(placed, bare, padding)}">`,
    defs ? `<defs>${defs}</defs>` : '',
    tile,
    ...(glyph ? markGlyph(id, g, placed, dots, { line, you }) : []),
    '</svg>',
  ].join('');
}

/**
 * The mark's contours alone, as a quiet backdrop (the app's first-run screens draw them along
 * their top edge): the bare mark's lines with no dots, so the backdrop never adds an orange
 * thing, in `currentColor`. `stroke` is in viewBox units, so a caller drawing them large keeps a
 * hairline (its px width times the viewBox's over the drawn width).
 */
export function logoContoursSvg({
  variant = 'master',
  stroke = GEOMETRY[variant].stroke,
}: { variant?: LogoVariant; stroke?: number } = {}): string {
  const g = GEOMETRY[variant];
  const placed = fit(g);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${markViewBox(placed, true, 0)}">`,
    `<g fill="none" stroke="currentColor" stroke-width="${fmt(stroke)}" stroke-linecap="round">`,
    ...Array.from(
      { length: g.rings },
      (_, ring) => `<path d="${contourPath(g, ring, placed.cx, placed.cy)}"/>`,
    ),
    '</g>',
    '</svg>',
  ].join('');
}

/** The bare mark's viewBox size in viewBox units: [width, height] (the contours' own box). */
export function logoBareSize(variant: LogoVariant = 'master'): readonly [number, number] {
  const { box } = fit(GEOMETRY[variant]);
  return [box.maxX - box.minX, box.maxY - box.minY];
}

/** The master for an icon `size` pixels across (Design: the small master at 87 px and below). */
export const logoVariantFor = (size: number): LogoVariant =>
  size <= LOGO_SMALL_MAX_PX ? 'small' : 'master';
