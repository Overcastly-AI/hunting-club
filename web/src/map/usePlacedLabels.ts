import { type PlacedMapLabels } from '@huntclub/design';
import { propertyNamePlaces } from '@huntclub/shared';
import { useMemo, useState } from 'react';
import { type ClubMapProps } from './clubMapProps';
import { type GroundMap } from './engine';
import { mapLabels, NO_LABELS } from './mapLabels';
import { type PlanStand } from './mapTypes';
import { type Projection } from './plan';
import { useEscapeKey } from './useEscapeKey';
import { type PlanExtent } from './usePlanExtent';

/**
 * Where each place is on the map (`placing`): flat, the view's own projection (MapLibre draws
 * the same); tilted, where MapLibre draws it on the terrain, as the map came to rest. Then the
 * names placed there: the stands', the zones' and every property's name and acreage, placed
 * after the zones' (it gives way to them). A compact map shows no names, but its stands close
 * together still share a picker.
 */
export function usePlacedLabels(
  props: ClubMapProps,
  extent: Pick<PlanExtent, 'stands' | 'zones' | 'properties'>,
  ground: { projection: Projection | null; tilted: boolean; map: GroundMap | null; width: number },
) {
  const { projection, tilted, map } = ground;
  const placing =
    projection && tilted && map
      ? { ...projection, project: (lon: number, lat: number) => map.project([lon, lat]) }
      : projection;
  const propertyNames = useMemo(() => propertyNamePlaces(extent.properties), [extent.properties]);
  const placed = placing
    ? mapLabels({
        stands: extent.stands,
        zones: [...extent.zones, ...propertyNames],
        projection: placing,
        mapWidth: ground.width,
        selected: props.hotStandId ?? props.selectedStandId ?? null,
        covered: props.sheetRects,
      })
    : NO_LABELS;
  const labels = props.compact ? { ...NO_LABELS, groups: placed.groups } : placed;
  return { placing, propertyNames, labels };
}

/**
 * Stands close together (`standGroups`): the one tapped, whose group the picker lists (`group`,
 * `tapped`). A tap on the map, a move or Esc closes it.
 */
export function useStandPicking(groups: PlacedMapLabels['groups'], stands: readonly PlanStand[]) {
  const [picking, setPicking] = useState<string | null>(null);
  const group = picking ? groups.get(picking) : undefined;
  const tapped = group ? stands.find((s) => s.id === picking) : undefined;
  useEscapeKey(!!picking, () => setPicking(null));
  return { group, tapped, setPicking };
}
