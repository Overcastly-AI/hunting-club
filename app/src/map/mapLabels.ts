import { placeMapLabels, type Rect, type StandLabelSide } from '@huntclub/design';
import {
  describeFreshness,
  polygonRings,
  propertyOfLabelId,
  ringsLabelPoint,
} from '@huntclub/shared';

import type { PlanArea } from '../club/store';
import { screenPoint, type CameraView } from './geo';
import type { HunterOnMap, OpenStandOnMap } from './types';

/** Which side of its marker a shown hunter's name goes. */
export type LabelSide = 'left' | 'right';

/** Where a shown stand's name goes: beside its marker, or under or over it (`standLabelLayout`). */
export type { StandLabelSide };

/** An area's name on the map: where it is, its words, and how far below that point it sits. */
export type AreaLabel = {
  id: string;
  text: string;
  position: { lat: number; lon: number };
  /** px from `position` down to the label's centre: the drop inside the north edge, moved by `giveWay`. */
  dy: number;
};

export type MapLabels = {
  /** The stands that show their name, and on which side; the rest are icons. */
  stands: ReadonlyMap<string, StandLabelSide>;
  /** The areas whose name shows, clear of every stand. */
  areas: readonly AreaLabel[];
  /** Stands close together (`standGroups`): a tap on one asks which (StandPickerSheet). */
  groups: ReadonlyMap<string, readonly string[]>;
  /**
   * The hunters whose label shows, and on which side (`placeHunterLabels`): their marker is clear
   * of the sheet and their name clear of every other marker and name. The rest are rings only.
   */
  hunters: ReadonlyMap<string, LabelSide>;
};

type MapSize = { width: number; height: number };

/** An area to name: the club's, as saved on the phone (the Map tab and the editor alike). */
export type LabelledArea = Pick<PlanArea, 'id' | 'name' | 'boundary'>;

/** Placed names split into the properties' and the areas'. */
export function splitPropertyNames(labels: readonly AreaLabel[]): {
  properties: AreaLabel[];
  areas: AreaLabel[];
} {
  const properties = labels.filter((l) => propertyOfLabelId(l.id) !== null);
  return { properties, areas: labels.filter((l) => propertyOfLabelId(l.id) === null) };
}

/**
 * Which names show on a map `size` points big at `view` (docs/DESIGN.md "Map chrome" 8), with
 * the same shared rule as the web (`placeMapLabels`): stands by `visibleLabels` (none below `labels.minZoom`
 * but the one tapped, none that would overlap another label or stand), on the side `plateSide`
 * picks; then areas by `placeAreaLabels`, each moving off or hiding from any stand or stand name
 * it would cover, so a tap there lands on the stand. With them, the stands whose 48 px targets
 * overlap at this view, which share a picker (`standGroups`). With `covered` (what the sheet and
 * its footer line take of the map, `sheetCovers`), every name gives way to the sheet: none sits
 * under it. With `hunters` (heard as of `now`), their names go first and every stand's and
 * area's name gives way to them: no two names are drawn over each other. `textScale` is the
 * system text size the map's text follows (`mapTextScale`): at large text a name wraps, and its
 * box is as tall as its lines.
 */
export function mapLabels(
  stands: readonly OpenStandOnMap[],
  areas: readonly LabelledArea[],
  view: CameraView,
  size: MapSize,
  selected: string | null,
  covered: readonly Rect[] = [],
  hunters: readonly Pick<HunterOnMap, 'id' | 'position' | 'displayName' | 'heardAt'>[] = [],
  now = 0,
  textScale = 1,
): MapLabels {
  const at = (p: { lat: number; lon: number }) => screenPoint(p, view, size);
  const areaPoints = areas.flatMap((area) => {
    const point = ringsLabelPoint(polygonRings(area.boundary));
    if (!point) return [];
    const position = { lon: point[0], lat: point[1] };
    return [{ id: area.id, name: area.name, position, ...at(position) }];
  });
  const placed = placeMapLabels(
    stands.map((stand) => ({ id: stand.id, name: stand.name, ...at(stand.position) })),
    areaPoints,
    size.width,
    view.zoom,
    selected,
    covered,
    hunters.map((h) => ({
      id: h.id,
      name: h.displayName,
      detail: describeFreshness(h.heardAt, now).short,
      ...at(h.position),
    })),
    textScale,
  );
  const sides = new Map<string, StandLabelSide>(
    [...placed.stands].map(([id, layout]) => [id, layout.side]),
  );
  const areaLabels = areaPoints.flatMap(({ id, position, y }) => {
    const label = placed.areas.get(id);
    return label
      ? [{ id, text: label.text, position, dy: label.rect.y + label.rect.height / 2 - y }]
      : [];
  });
  return { stands: sides, areas: areaLabels, groups: placed.groups, hunters: placed.hunters };
}
