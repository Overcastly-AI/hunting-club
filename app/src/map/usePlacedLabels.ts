import type { ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { useCallback, useMemo, useState } from 'react';
import { type LayoutChangeEvent, type NativeSyntheticEvent } from 'react-native';

import { useTextScale } from '../theme';
import { cameraViewOf, type CameraView } from './geo';
import {
  mapLabels,
  type LabelledZone,
  type LabelSide,
  type MapLabels,
  type StandLabelSide,
} from './mapLabels';
import type { MapData } from './types';

const NONE = new Map<string, never>();
const NO_ZONES: readonly LabelledZone[] = [];
const NO_ZONE_LABELS: MapLabels['zones'] = [];

/**
 * The shared label placement (`mapLabels`, `placeMapLabels`) for a map with no sheet of its own:
 * the strip of map above Check In and the clubhouse board. Hunters' names go first and the
 * stands' and zones' give way, so no two are drawn over each other. Empty until the map has a
 * size and a view (its first `onRegionDidChange`): until then hunters are rings, stands icons
 * only and zones unnamed.
 */
export function usePlacedLabels(
  data: Pick<MapData, 'hunters' | 'openStands'>,
  now: number,
  zones: readonly LabelledZone[] = NO_ZONES,
): {
  stands: ReadonlyMap<string, StandLabelSide>;
  hunters: ReadonlyMap<string, LabelSide>;
  zones: MapLabels['zones'];
  onLayout: (event: LayoutChangeEvent) => void;
  onRegionDidChange: (event: NativeSyntheticEvent<ViewStateChangeEvent>) => void;
} {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [view, setView] = useState<CameraView | null>(null);
  const textScale = useTextScale().scale;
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
        ? mapLabels(data.openStands, zones, view, size, null, [], data.hunters, now, textScale)
        : null,
    [data.openStands, zones, data.hunters, view, size, now, textScale],
  );
  return {
    stands: labels?.stands ?? NONE,
    hunters: labels?.hunters ?? NONE,
    zones: labels?.zones ?? NO_ZONE_LABELS,
    onLayout,
    onRegionDidChange,
  };
}
