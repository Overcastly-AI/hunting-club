// Where the plan's names go (the shared label rule) and the text geometry they are drawn with.
import {
  mapChrome,
  placeMapLabels,
  labelBlockHeight,
  type PlacedMapLabels,
  type Rect,
} from '@huntclub/design';
import { polygonRings, ringsLabelPoint } from '@huntclub/shared';
import { type Projection } from './plan';
import { type PlanStand, type PlanZone } from './mapTypes';

/** Stand marker and label geometry (mapChrome.labels). */
export const LABEL = mapChrome.labels;

/** From a label's middle to its text's baseline, px (13 px text, centred on its halo). */
export const LABEL_BASELINE = LABEL.text.size * 0.35;
/** From one row of a two-line name to the next, px (the labels' line, `labelBlockHeight`). */
export const LABEL_LINE = labelBlockHeight(2) - labelBlockHeight(1);
/** No names (a compact map, or nothing drawn yet). */
export const NO_LABELS: PlacedMapLabels = {
  stands: new Map(),
  zones: new Map(),
  groups: new Map(),
};

/**
 * The plan to name: its `stands` and `zones`, where they fall on the map (`projection`), its
 * width in px, the stand tapped (`selected`) and what the sheet takes of it (`covered`).
 */
interface MapLabelsOptions {
  stands: readonly PlanStand[];
  zones: readonly PlanZone[];
  projection: Projection;
  mapWidth: number;
  selected: string | null;
  covered?: readonly Rect[];
}

/**
 * Which names show and where (docs/DESIGN.md "Map chrome" 8, the app's own rule): stands'
 * names from `labels.minZoom` (13) where they fit, and each zone's name inside its north edge, moved off or
 * hidden from any stand or stand name it would cover, and none on the sheet (`covered`,
 * `sheetCovers`; `placeMapLabels`).
 */
export function mapLabels({
  stands,
  zones,
  projection,
  mapWidth,
  selected,
  covered = [],
}: MapLabelsOptions): PlacedMapLabels {
  const at = (lon: number, lat: number) => {
    const [x, y] = projection.project(lon, lat);
    return { x, y };
  };
  return placeMapLabels({
    stands: stands.map((stand) => ({
      id: stand.id,
      name: stand.name,
      ...at(stand.lon, stand.lat),
    })),
    zones: zones.flatMap((zone) => {
      const point = ringsLabelPoint(polygonRings(zone.boundary));
      return point ? [{ id: zone.id, name: zone.name, ...at(...point) }] : [];
    }),
    mapWidth,
    zoom: projection.view.zoom,
    selected,
    covered,
  });
}

/** A label's middle, px. */
export const middle = (r: Rect): [number, number] => [r.x + r.width / 2, r.y + r.height / 2];
