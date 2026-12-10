import { DEFAULT_LAYER_CHOICES, type LayerChoices } from '@huntclub/shared';
import { useEffect, useRef, useState } from 'react';

import { loadLayerChoices, saveLayerChoices } from '../db/mapLayers';
import { useAppDatabase } from '../db/useAppDatabase';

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
