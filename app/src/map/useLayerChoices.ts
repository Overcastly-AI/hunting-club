import { DEFAULT_LAYER_CHOICES, type LayerChoices } from '@huntclub/shared';
import { useEffect, useRef, useState } from 'react';

import { loadLayerChoices, saveLayerChoices } from '../db/mapLayers';
import { useAppDatabase } from '../db/useAppDatabase';
import { useLegendChoices } from './useLegendChoices';

/**
 * The hunter's map layer choices, kept on this phone (db/mapLayers): the Map tab opens as it was
 * left, offline too. Until the saved ones are read it shows the defaults; a change made before
 * then wins over them. Every change is saved.
 */
export function useLayerChoices(): [LayerChoices, (choices: LayerChoices) => void] {
  const db = useAppDatabase();
  const [choices, setChoices] = useState<LayerChoices>(DEFAULT_LAYER_CHOICES);
  const changed = useRef(false);
  useEffect(() => {
    let live = true;
    void loadLayerChoices(db).then((saved) => {
      if (live && !changed.current) setChoices(saved);
    });
    return () => {
      live = false;
    };
  }, [db]);
  useEffect(() => {
    if (changed.current) void saveLayerChoices(db, choices);
  }, [db, choices]);
  const change = (next: LayerChoices) => {
    changed.current = true;
    setChoices(next);
  };
  return [choices, change];
}

/**
 * The Map tab's layers and their legend chips. Requested layers (the dev-only screenshot mode)
 * apply when they change, during render (no effect round trip); they are kept on the phone, as
 * a hunter's are.
 */
export function useMapTabLayers(requested: LayerChoices | undefined) {
  const [choices, setStoredChoices] = useLayerChoices();
  const legends = useLegendChoices(choices, setStoredChoices);
  const [applied, setApplied] = useState<LayerChoices>();
  if (requested && requested !== applied) {
    setApplied(requested);
    legends.setChoices(requested);
  }
  return { choices, ...legends };
}
