import type { LayerChoices } from '@huntclub/shared';
import { useCallback, useMemo } from 'react';

import { useTextScale } from '../theme';
import type { CameraView } from './geo';
import { mapLabels, splitPropertyNames, type LabelledZone } from './mapLabels';
import type { MapData } from './types';
import { useLabelNow } from './usePlacedLabels';
import type { MapScreenLayout } from './useMapScreenLayout';
import type { MapSelection } from './useMapSelection';

type MapScreenLabelsProps = {
  data: Pick<MapData, 'openStands' | 'hunters'>;
  namedGround: readonly LabelledZone[];
  layers: LayerChoices['on'];
  view: CameraView;
  layout: MapScreenLayout;
  selection: MapSelection;
  now: number;
};

/**
 * Names on the Map tab: stands beside their markers, zones clear of every stand, none under the
 * sheet, and none over a hunter or their name (shared rules); hunters' names only where their
 * marker is in the open map. A tap on a stand shows its name; on stands close together it asks
 * which first (`onStandPress`).
 */
export function useMapScreenLabels({
  data,
  namedGround,
  layers,
  view,
  layout: { size, covered },
  selection: { selectedStand, pressStand },
  now,
}: MapScreenLabelsProps) {
  const textScale = useTextScale().scale;
  // Placed again on a clock tick only when a hunter's "heard" words changed.
  const labelNow = useLabelNow(data.hunters, now);
  const labels = useMemo(
    () =>
      mapLabels({
        stands: layers.stands ? data.openStands : [],
        zones: namedGround,
        view,
        size,
        selected: selectedStand,
        covered,
        hunters: layers.hunters ? data.hunters : [],
        now: labelNow,
        textScale,
      }),
    [
      data.openStands,
      data.hunters,
      namedGround,
      layers.stands,
      layers.hunters,
      view,
      size,
      selectedStand,
      covered,
      labelNow,
      textScale,
    ],
  );
  const onStandPress = useCallback(
    (id: string) => pressStand(id, labels.groups),
    [pressStand, labels.groups],
  );
  return { labels, placedNames: splitPropertyNames(labels.zones), onStandPress };
}
