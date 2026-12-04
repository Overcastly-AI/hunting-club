import type { ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { useCallback, useMemo, useState } from 'react';
import {
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { mapTextScale } from '../theme';
import { cameraViewOf, type CameraView } from './geo';
import {
  mapLabels,
  type LabelledArea,
  type LabelSide,
  type MapLabels,
  type StandLabelSide,
} from './mapLabels';
import type { MapData } from './types';

const NONE = new Map<string, never>();
const NO_AREAS: readonly LabelledArea[] = [];
const NO_AREA_LABELS: MapLabels['areas'] = [];

/**
 * The shared label placement (`mapLabels`, `placeMapLabels`) for a map with no sheet of its own:
 * the strip of map above Check In and the clubhouse board. Hunters' names go first and the
 * stands' and `areas`' give way, so no two are drawn over each other. Empty until the map has a
 * size and a view (its first `onRegionDidChange`): until then hunters are rings, stands icons
 * only and areas unnamed.
 */
export function usePlacedLabels(
  data: Pick<MapData, 'hunters' | 'openStands'>,
  now: number,
  areas: readonly LabelledArea[] = NO_AREAS,
): {
  stands: ReadonlyMap<string, StandLabelSide>;
  hunters: ReadonlyMap<string, LabelSide>;
  areas: MapLabels['areas'];
  onLayout: (event: LayoutChangeEvent) => void;
  onRegionDidChange: (event: NativeSyntheticEvent<ViewStateChangeEvent>) => void;
} {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [view, setView] = useState<CameraView | null>(null);
  const textScale = mapTextScale(useWindowDimensions().fontScale);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize({ width, height });
  }, []);
  const onRegionDidChange = useCallback((event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    setView(cameraViewOf(event.nativeEvent));
  }, []);
  const labels = useMemo(
    () =>
      size && view
        ? mapLabels(data.openStands, areas, view, size, null, [], data.hunters, now, textScale)
        : null,
    [data.openStands, areas, data.hunters, view, size, now, textScale],
  );
  return {
    stands: labels?.stands ?? NONE,
    hunters: labels?.hunters ?? NONE,
    areas: labels?.areas ?? NO_AREA_LABELS,
    onLayout,
    onRegionDidChange,
  };
}
