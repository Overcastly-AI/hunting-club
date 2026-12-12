import {
  CLUB_MAP_LAYER_CHOICES,
  hideLegend,
  keepHiddenLegends,
  mapLegends,
  openLegend,
  showLegend,
  toggleLegend,
  type LayerChoices,
  type OverlayId,
} from '@huntclub/shared';
import { useState } from 'react';
import { type ClubMapProps } from './clubMapProps';

/**
 * The layer choices (the page's remembered ones, else this map's own while it is open) and the
 * legend chips the admin hid (their X) and opened (folded until then); a layer turned off forgets
 * both.
 */
export function useMapLayers(props: Pick<ClubMapProps, 'layers' | 'onLayersChange' | 'compact'>) {
  const [ownLayers, setOwnLayers] = useState<LayerChoices>(CLUB_MAP_LAYER_CHOICES);
  const choices = props.layers ?? ownLayers;
  const [hiddenLegends, setHiddenLegends] = useState<OverlayId[]>([]);
  const [openLegends, setOpenLegends] = useState<OverlayId[]>([]);
  const setChoices = (next: LayerChoices) => {
    setHiddenLegends((hidden) => keepHiddenLegends(hidden, next));
    setOpenLegends((open) => keepHiddenLegends(open, next));
    (props.onLayersChange ?? setOwnLayers)(next);
  };
  // A map drawing live layers of its own choice shows their legends (not a small map's).
  const legends =
    props.layers && !(props.compact ?? false)
      ? mapLegends(choices, hiddenLegends, openLegends)
      : [];
  return {
    choices,
    setChoices,
    legends,
    /** Puts a legend chip back on the map, open (its row's Legend button in Layers). */
    showLegend: (id: OverlayId) => {
      setHiddenLegends((hidden) => showLegend(hidden, id));
      setOpenLegends((open) => openLegend(open, id));
    },
    toggleLegend: (id: OverlayId) => setOpenLegends((open) => toggleLegend(open, id)),
    hideLegend: (id: OverlayId) => setHiddenLegends((hidden) => hideLegend(hidden, id)),
  };
}
