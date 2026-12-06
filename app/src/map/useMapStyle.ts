import { useMemo } from 'react';
import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import { isLightMap, mapTheme, type LayerChoices } from '@huntclub/shared';

import { useThemeName } from '../theme';
import { mapStyle, type ClubPackLayer } from './basemaps';

/**
 * A map's style for its layer choices in its theme (the chosen style's own, Night Scout or Red
 * light, else the app's: shared `mapTheme`) (shared mapStyle.ts via `mapStyle`),
 * rebuilt only when the choices, the pack or the theme change, so MapLibre restyles only then
 * (issue 235: the layers over it keep their keys); and whether it is light paper (Hunt Topo by day),
 * where the club's lines take their stronger stroke.
 */
export function useMapStyle(
  choices: LayerChoices,
  clubPack?: ClubPackLayer,
): { style: StyleSpecification; onLight: boolean } {
  const theme = mapTheme(choices.styleTheme, useThemeName());
  const key = JSON.stringify(choices);
  const style = useMemo(
    () => mapStyle(JSON.parse(key) as LayerChoices, clubPack, theme),
    [key, clubPack, theme],
  );
  return { style, onLight: isLightMap(choices.basemap, theme) };
}
