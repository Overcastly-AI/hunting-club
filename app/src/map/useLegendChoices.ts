import {
  hideLegend,
  keepHiddenLegends,
  mapLegends,
  openLegend,
  showLegend,
  toggleLegend,
  type LayerChoices,
  type OverlayId,
} from '@huntclub/shared';
import { useCallback, useState } from 'react';

/**
 * The legend chips of a map's layers (the Map tab and the club map editor): the ones the hunter
 * hid (their X) and opened (folded until then). A layer turned off forgets both. `setChoices`
 * stores new layer choices through `setStoredChoices` and keeps the chips in step.
 */
export function useLegendChoices(
  choices: LayerChoices,
  setStoredChoices: (next: LayerChoices) => void,
) {
  const [hiddenLegends, setHiddenLegends] = useState<OverlayId[]>([]);
  const [openLegends, setOpenLegends] = useState<OverlayId[]>([]);
  const setChoices = useCallback(
    (next: LayerChoices) => {
      setStoredChoices(next);
      setHiddenLegends((hidden) => keepHiddenLegends(hidden, next));
      setOpenLegends((open) => keepHiddenLegends(open, next));
    },
    [setStoredChoices],
  );
  /** Puts an overlay's chip back on the map, open (its Layers row's Legend button). */
  const showChip = useCallback((id: OverlayId) => {
    setHiddenLegends((hidden) => showLegend(hidden, id));
    setOpenLegends((open) => openLegend(open, id));
  }, []);
  /** MapLegend's props: the chips, a tap folding or opening one, its X hiding it. */
  const legend = {
    legends: mapLegends(choices, hiddenLegends, openLegends),
    onToggle: (id: OverlayId) => setOpenLegends((open) => toggleLegend(open, id)),
    onHide: (id: OverlayId) => setHiddenLegends((hidden) => hideLegend(hidden, id)),
  };
  return { setChoices, showLegend: showChip, legend };
}
