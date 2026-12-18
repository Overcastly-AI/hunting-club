// Stand labels and zone names on the map (mapChrome.ts): which side of its marker a stand's label
// goes, stands close enough to share a tap, and a zone's name as placed.
import { sizes } from './sizes';
import { mapChrome } from './mapChromeSpec';
import { type Rect, rectsOverlap } from './mapCoverage';
import {
  LABEL_FROM_CENTRE,
  type LabelCandidate,
  mapLabelText,
  PLATE_EDGE_ROOM,
  plateSide,
  ZONE_LABEL_SPACING,
} from './mapLabelText';

/**
 * Where a stand's name sits from its marker: beside it on the right or the left, or centred under
 * or over it where neither side is clear (a hunter right beside the stand).
 */
export const STAND_LABEL_SIDES = ['right', 'left', 'below', 'above'] as const;
export type StandLabelSide = (typeof STAND_LABEL_SIDES)[number];

/**
 * A stand's label: its text, its box with the halo, its side, and where its box sits from the
 * marker's centre.
 */
export interface StandLabelLayout {
  text: string;
  width: number;
  /** Its height with the halo: one line, or more where large text wraps (`mapLabelText`). */
  height: number;
  side: StandLabelSide;
  /** The label's left edge, px from the marker's centre (negative on the left). */
  offset: number;
  /** The label's middle, px below the marker's centre (0 beside it; negative over it). */
  dy: number;
}

/** A stand label laid out on `side`: its near edge `LABEL_FROM_CENTRE` from the marker's centre. */
function sideLayout(
  side: StandLabelSide,
  label: { text: string; width: number; height: number },
): StandLabelLayout {
  const { width, height } = label;
  const across = LABEL_FROM_CENTRE + height / 2;
  const at = {
    right: { offset: LABEL_FROM_CENTRE, dy: 0 },
    left: { offset: -(LABEL_FROM_CENTRE + width), dy: 0 },
    below: { offset: -width / 2, dy: across },
    above: { offset: -width / 2, dy: -across },
  }[side];
  return { ...label, side, ...at };
}

/** The rect of a stand's label laid out by `layout` around a marker at (`x`, `y`). */
const labelRect = (layout: StandLabelLayout, x: number, y: number): Rect => ({
  x: x + layout.offset,
  y: y + layout.dy - layout.height / 2,
  width: layout.width,
  height: layout.height,
});

/**
 * A stand's label to lay out: its `name`, its marker at (`x`, `y`) on a map `mapWidth` px wide,
 * what it must stay off (`covered`: the sheet, `sheetCovers`) and keep clear of where it can
 * (`avoid`), and its text at `scale` times its size (`mapLabelText`).
 */
interface StandLabelOptions {
  name: string;
  x: number;
  y?: number;
  mapWidth: number;
  covered?: readonly Rect[];
  scale?: number;
  avoid?: readonly Rect[];
}

/**
 * Where a stand's label goes beside a marker at `x` (and `y`) on a map `mapWidth` px wide: right
 * of the stand, or left of it where the right would run off the map; and where that side lies
 * over `covered` (the sheet, `sheetCovers`) and the other does not, the other. Where that side
 * runs into `avoid` (a hunter's marker or name, another stand's target), the first of the other
 * side, under the marker and over it that is clear of `avoid` and `covered` and inside the map's
 * edges, so a stand with a hunter just beside it is still named (as a hunter's name moves sides,
 * `placeHunterLabels`); with none clear, the first side (`visibleLabels` then drops it). Its text
 * at `scale` times its size (`mapLabelText`).
 */
export function standLabelLayout({
  name,
  x: markerX,
  y: markerY = 0,
  mapWidth,
  covered = [],
  scale = 1,
  avoid = [],
}: StandLabelOptions): StandLabelLayout {
  const { text, width, height } = mapLabelText(name, 0, scale);
  const side = plateSide(markerX, LABEL_FROM_CENTRE, width, mapWidth);
  const at = (s: StandLabelSide) => sideLayout(s, { text, width, height });
  const layout = at(side);
  const flipped = at(side === 'right' ? 'left' : 'right');
  const rect = (l: StandLabelLayout) => labelRect(l, markerX, markerY);
  const hits = (l: StandLabelLayout, rects: readonly Rect[]) =>
    rects.some((r) => rectsOverlap(r, rect(l)));
  if (hits(layout, covered)) return hits(flipped, covered) ? layout : flipped;
  if (!hits(layout, avoid)) return layout;
  const onMap = (l: StandLabelLayout) => {
    const r = rect(l);
    return r.x >= PLATE_EDGE_ROOM && r.x + r.width <= mapWidth - PLATE_EDGE_ROOM && r.y >= 0;
  };
  const clear = [flipped, at('below'), at('above')].find(
    (l) => onMap(l) && !hits(l, covered) && !hits(l, avoid),
  );
  return clear ?? layout;
}

/** A stand marker's tap target at (`x`, `y`) on the map: `sizes.minTapTarget` square, centred. */
export function standTarget(x: number, y: number): Rect {
  const hit = sizes.minTapTarget;
  return { x: x - hit / 2, y: y - hit / 2, width: hit, height: hit };
}

/**
 * Stands close together (docs/DESIGN.md "Map chrome" 8): where stands' tap targets overlap, at
 * a low zoom or because they stand a few metres apart, no stand may hide another. So stands
 * whose targets overlap, directly or through a chain of them, share one picker: a tap anywhere
 * on any of their targets lists them all, one 48 px row each, and a row opens that stand. Each
 * such stand maps to its group (the ids in the order given, one array per group); a stand whose
 * target overlaps no other is not in the map, and a tap on it opens it at once.
 */
export function standGroups(
  points: readonly { id: string; x: number; y: number }[],
): Map<string, readonly string[]> {
  const targets = points.map((p) => standTarget(p.x, p.y));
  // Union-find over the overlaps; each root keeps the lowest index, so groups keep the order.
  const root = points.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
  targets.forEach((a, i) => {
    for (let j = 0; j < i; j++) {
      if (!rectsOverlap(a, targets[j]!)) continue;
      const [ri, rj] = [find(i), find(j)];
      if (ri !== rj) root[Math.max(ri, rj)] = Math.min(ri, rj);
    }
  });
  const members = new Map<number, string[]>();
  points.forEach((p, i) => {
    const r = find(i);
    members.set(r, [...(members.get(r) ?? []), p.id]);
  });
  const groups = new Map<string, readonly string[]>();
  for (const ids of members.values()) {
    if (ids.length > 1) for (const id of ids) groups.set(id, ids);
  }
  return groups;
}

/**
 * The picker that lists stands close together (`standGroups`), the app's and the web's: its
 * title, then one `sizes.minTapTarget` row per stand. On the web it floats beside the tapped
 * stand, `width` px wide at most; the app lists them in a sheet.
 */
export const STAND_PICKER = { title: 'Which stand?', width: 264 } as const;

/**
 * A stand `id` at (`x`, `y`) on the map as `visibleLabels` and `placeZoneLabels` see it: its
 * 48 px tap target and the label it would show (`standLabelLayout`, on the side clear of `avoid`
 * where one is), with that layout.
 */
export function standLabelCandidate({
  id,
  ...options
}: StandLabelOptions & { id: string; y: number }): LabelCandidate & { layout: StandLabelLayout } {
  const { x, y } = options;
  const layout = standLabelLayout(options);
  return { id, marker: standTarget(x, y), label: labelRect(layout, x, y), layout };
}

/** A zone's or a property's name as placed: its text, its rows as drawn and its rect. */
export interface ZoneLabelBox {
  text: string;
  rows: readonly string[];
  rect: Rect;
}

/**
 * A zone's name: its text as drawn and its rect, centred `zone.drop` px below (`x`, `y`), its
 * text at `scale` times its size (`mapLabelText`).
 */
export function zoneLabelBox(name: string, x: number, y: number, scale = 1): ZoneLabelBox {
  const { text, width, height, rows } = mapLabelText(
    name,
    ZONE_LABEL_SPACING,
    scale,
    mapChrome.labels.zone.maxLines,
  );
  const cy = y + mapChrome.labels.zone.drop;
  return { text, rows, rect: { x: x - width / 2, y: cy - height / 2, width, height } };
}
