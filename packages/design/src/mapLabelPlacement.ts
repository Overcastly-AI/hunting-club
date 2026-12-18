// Placing every label of a map at once (mapChrome.ts): stands, zones and hunters, each giving way
// to the markers and chrome it would cover.
import { mapChrome } from './mapChromeSpec';
import { type Rect, rectsOverlap } from './mapCoverage';
import { labelBlockHeight, mapLabelText, plateSide, visibleLabels } from './mapLabelText';
import {
  standGroups,
  standLabelCandidate,
  type StandLabelLayout,
  standTarget,
  type ZoneLabelBox,
  zoneLabelBox,
} from './standLabels';

const MARKERS = mapChrome.markers;

/** A marker as drawn, `size` px square, centred on (`x`, `y`) (its tap target is larger). */
const drawnMarker = (x: number, y: number, size: number): Rect => ({
  x: x - size / 2,
  y: y - size / 2,
  width: size,
  height: size,
});

/** A hunter's label: two lines (the name over how long ago), over its halo. */
export const HUNTER_LABEL_HEIGHT = labelBlockHeight(2);

/** From a hunter marker's centre to its label's near edge: half the circle, then the gap. */
const HUNTER_LABEL_FROM_CENTRE = MARKERS.hunter.size / 2 + mapChrome.labels.gap;

/** A hunter at (`x`, `y`) to label: their name over `detail` (how long ago they were heard). */
export interface HunterLabelPoint extends MapLabelPoint {
  detail: string;
}

/**
 * Which hunters show their label, and on which side (redesign spec 3, HunterMarker): each in
 * turn, on the right, else the left, where its marker is clear of `covered` (the sheet, as
 * `plateClear`) and its label overlaps none of `covered`, no marker but its own (`markers`:
 * every stand and hunter as drawn) and no hunter label placed
 * before it. Hunters show at every zoom: who is out matters more than a place name, so stand
 * and zone names give way to them (`placeMapLabels`). Ids missing show the ring only. At
 * `scale` (large text) the name and the age each take as many lines as they wrap to.
 */
export function placeHunterLabels(
  hunters: readonly HunterLabelPoint[],
  mapWidth: number,
  markers: readonly { id: string; rect: Rect }[],
  covered: readonly Rect[] = [],
  scale = 1,
): Map<string, { side: 'right' | 'left'; rect: Rect }> {
  const placed = new Map<string, { side: 'right' | 'left'; rect: Rect }>();
  for (const h of hunters) {
    // A hunter under the sheet keeps the ring only: no label is drawn out from under it.
    if (!plateClear(h.x, h.y, covered)) continue;
    const [name, detail] = [mapLabelText(h.name, 0, scale), mapLabelText(h.detail, 0, scale)];
    const width = Math.max(name.width, detail.width);
    const height = labelBlockHeight(name.lines + detail.lines, scale);
    const preferred = plateSide(h.x, HUNTER_LABEL_FROM_CENTRE, width, mapWidth);
    const sides =
      preferred === 'right' ? (['right', 'left'] as const) : (['left', 'right'] as const);
    const taken = [...covered, ...[...placed.values()].map((p) => p.rect)];
    for (const side of sides) {
      const x =
        side === 'right' ? h.x + HUNTER_LABEL_FROM_CENTRE : h.x - HUNTER_LABEL_FROM_CENTRE - width;
      const rect = { x, y: h.y - height / 2, width, height };
      const clear =
        !taken.some((r) => rectsOverlap(r, rect)) &&
        !markers.some((m) => m.id !== h.id && rectsOverlap(m.rect, rect));
      if (clear) {
        placed.set(h.id, { side, rect });
        break;
      }
    }
  }
  return placed;
}

/**
 * Where `label` goes so it overlaps none of `obstacles`: where it is, else moved straight up or
 * down just clear of one (with `labels.gap` to spare), the smallest move first and down before
 * up, at most `maxShift` px. Null when no such place exists: the label hides.
 */
export function giveWay(
  label: Rect,
  obstacles: readonly Rect[],
  maxShift: number = mapChrome.labels.zone.maxShift,
): Rect | null {
  const gap = mapChrome.labels.gap;
  const clear = (r: Rect) => !obstacles.some((o) => rectsOverlap(o, r));
  if (clear(label)) return label;
  const across = obstacles.filter((o) => o.x < label.x + label.width && label.x < o.x + o.width);
  const moves = across
    .flatMap((o) => [o.y + o.height + gap - label.y, o.y - gap - (label.y + label.height)])
    .filter((dy) => Math.abs(dy) <= maxShift)
    .sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
  for (const dy of moves) {
    const moved = { ...label, y: label.y + dy };
    if (clear(moved)) return moved;
  }
  return null;
}

/**
 * The zone labels that show, and where (docs/DESIGN.md "Map chrome" 8): none below
 * `labels.minZoom`; above it each, in order, gives way (`giveWay`) to `obstacles` (the stands'
 * tap targets and their shown labels) and to the zone labels already placed, so a tap on a
 * stand never lands on a zone's name. Ids missing from the result are hidden.
 */
export function placeZoneLabels(
  labels: readonly { id: string; rect: Rect }[],
  obstacles: readonly Rect[],
  zoom: number,
): Map<string, Rect> {
  const placed = new Map<string, Rect>();
  if (zoom < mapChrome.labels.minZoom) return placed;
  for (const { id, rect } of labels) {
    const at = giveWay(rect, [...obstacles, ...placed.values()]);
    if (at) placed.set(id, at);
  }
  return placed;
}

/** A stand or a zone to label, at (`x`, `y`) in map px. */
export interface MapLabelPoint {
  id: string;
  name: string;
  x: number;
  y: number;
}

/**
 * Every name the map shows, the stands' (and on which side) and the zones' (and where), and
 * the stands close together that share a picker (`standGroups`).
 */
export interface PlacedMapLabels {
  stands: Map<string, StandLabelLayout>;
  zones: Map<string, ZoneLabelBox>;
  groups: Map<string, readonly string[]>;
}

/** With them, the hunters whose label shows and on which side (`placeHunterLabels`). */
export interface PlacedMapLabelsWithHunters extends PlacedMapLabels {
  hunters: Map<string, 'right' | 'left'>;
}

/**
 * Whether a marker at (`x`, `y`) shows its plate: its 48 px target is clear of `covered`
 * (`sheetCovers`), so no plate is drawn out from under the sheet (a hunter's plate;
 * `placeMapLabels` places the stands' and zones' names).
 */
export const plateClear = (x: number, y: number, covered: readonly Rect[]) =>
  !covered.some((r) => rectsOverlap(r, standTarget(x, y)));

/** The hunters' labels, clear of every hunter's and stand's drawn marker (`placeHunterLabels`). */
const placeHunters = (
  hunters: readonly HunterLabelPoint[],
  stands: readonly MapLabelPoint[],
  mapWidth: number,
  covered: readonly Rect[],
  textScale: number,
) =>
  placeHunterLabels(
    hunters,
    mapWidth,
    [
      ...hunters.map((h) => ({ id: h.id, rect: drawnMarker(h.x, h.y, MARKERS.hunter.size) })),
      ...stands.map((s) => ({
        id: `stand:${s.id}`,
        rect: drawnMarker(s.x, s.y, MARKERS.stand.size),
      })),
    ],
    covered,
    textScale,
  );

/** The zones' names that show, each moved clear of `obstacles` (`placeZoneLabels`), by zone id. */
function placeZones(
  zones: readonly MapLabelPoint[],
  obstacles: readonly Rect[],
  zoom: number,
  textScale: number,
): Map<string, ZoneLabelBox> {
  const boxes = zones.map((z) => ({ id: z.id, ...zoneLabelBox(z.name, z.x, z.y, textScale) }));
  const placed = placeZoneLabels(boxes, obstacles, zoom);
  const zoneLabels = new Map<string, ZoneLabelBox>();
  for (const { id, text, rows } of boxes) {
    const rect = placed.get(id);
    if (rect) zoneLabels.set(id, { text, rows, rect });
  }
  return zoneLabels;
}

/**
 * A map to place names on: its `stands` and `zones` (each zone at the point its name hangs
 * from), its width in px and `zoom`, the stand tapped (`selected`), what the sheet takes of it
 * (`covered`), the `hunters` heard, and the text size (`textScale`); see `placeMapLabels`.
 */
interface PlaceMapLabelsOptions {
  stands: readonly MapLabelPoint[];
  zones: readonly MapLabelPoint[];
  mapWidth: number;
  zoom: number;
  selected?: string | null;
  covered?: readonly Rect[];
  hunters?: readonly HunterLabelPoint[];
  textScale?: number;
}

/**
 * Which names a map `mapWidth` px wide at `zoom` shows, and where (docs/DESIGN.md "Map chrome"
 * 8), the one rule for the app and the web: stands by `visibleLabels`, on the side
 * `standLabelLayout` picks (clear of the hunters and the other stands where it can be); then each zone's name (`zoneLabelBox`, at the point given for it)
 * by `placeZoneLabels`, giving way to every stand's 48 px target and every shown stand name, so
 * a tap on a stand never lands on a zone's name. With `covered` (what the sheet and its footer
 * line take of the map, `sheetCovers`), the names give way to the sheet: a stand's name
 * goes on the side clear of it, else it hides, and a zone's name moves or hides (`giveWay`)
 * rather than sit under the sheet. With `hunters`, their names go first (`placeHunterLabels`), and
 * every stand and zone name gives way to each hunter's 48 px target and shown label, so no two
 * names are ever drawn over each other. Ids missing from a map show no name. With them, at
 * every zoom, the stands whose targets overlap (`standGroups`). `textScale` is how many times
 * its 13 px size the text is drawn: the app follows the system text size up to 200%, where a
 * name can wrap within its 140 px, and each label's box is as tall as its lines (`mapLabelText`).
 *
 * Hunters are the app's alone. The web never has a hunter's position (positions travel only over
 * the mesh, and the club API stores none: the web's "Out now" says "Live in the app only."), so
 * the web passes none and places stands and zones only; nor does it scale text (the browser's
 * zoom scales the whole map, so its `textScale` is 1).
 */
export function placeMapLabels({
  stands,
  zones,
  mapWidth,
  zoom,
  selected,
  covered = [],
  hunters = [],
  textScale = 1,
}: PlaceMapLabelsOptions): PlacedMapLabelsWithHunters {
  const hunterTargets = hunters.map((h) => standTarget(h.x, h.y));
  const people = placeHunters(hunters, stands, mapWidth, covered, textScale);
  const hunterRects = [...hunterTargets, ...[...people.values()].map((p) => p.rect)];
  // Each stand's name on the side clear of the hunters and the other stands, where one is.
  const candidates = stands.map((s) =>
    standLabelCandidate({
      ...s,
      mapWidth,
      covered,
      scale: textScale,
      avoid: [
        ...hunterRects,
        ...stands.filter((o) => o.id !== s.id).map((o) => standTarget(o.x, o.y)),
      ],
    }),
  );
  const shown = visibleLabels(candidates, zoom, selected, covered, hunterRects);
  const standLabels = new Map<string, StandLabelLayout>();
  const obstacles: Rect[] = [...covered, ...hunterRects];
  candidates.forEach((candidate, i) => {
    obstacles.push(candidate.marker);
    if (!shown.has(candidate.id)) return;
    standLabels.set(stands[i]!.id, candidate.layout);
    obstacles.push(candidate.label);
  });
  const zoneLabels = placeZones(zones, obstacles, zoom, textScale);
  const hunterSides = new Map([...people].map(([id, { side }]) => [id, side]));
  return {
    stands: standLabels,
    zones: zoneLabels,
    groups: standGroups(stands),
    hunters: hunterSides,
  };
}
