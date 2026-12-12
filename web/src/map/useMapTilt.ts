import { type ThemeName } from '@huntclub/design';
import { canTilt, type LayerChoices } from '@huntclub/shared';
import { useEffect, useState } from 'react';
import { type ClubMapProps } from './clubMapProps';
import { type ThreeD } from './Ground';

/**
 * 3D (the UI Director's MapLibre brief, item 4): one tap tilts Hunt Hybrid onto the terrain
 * (`TILT`), on a map that pans and zooms with live layers, while nothing is being drawn or
 * moved. Tilted, MapLibre takes the gestures (the club drapes over the terrain, drawn as it is
 * flat); turned back, it eases flat and north up, then hands them back (`land`).
 */
export function useMapTilt(props: ClubMapProps, choices: LayerChoices, theme: ThemeName) {
  const [threeD, setThreeD] = useState<ThreeD>('off');
  const tiltable =
    (props.interactive ?? false) &&
    !!props.layers &&
    !props.editing &&
    !props.onMapClick &&
    !props.overlay &&
    canTilt(choices.basemap, theme);
  useEffect(() => {
    if (!tiltable && threeD === 'on') setThreeD('landing');
  }, [tiltable, threeD]);
  return {
    threeD,
    tiltable,
    tilted: threeD !== 'off',
    land: () => setThreeD('off'),
    toggle: () => setThreeD((now) => (now === 'on' ? 'landing' : 'on')),
  };
}
