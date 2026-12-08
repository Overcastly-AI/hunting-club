import { useMemo } from 'react';
import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import type { ThemeName } from '@huntclub/design/basemaps';
import { isLightMap, mapTheme, type LayerChoices } from '@huntclub/shared';

import { useThemeName } from '../theme';
import { mapStyle, type ClubPackLayer } from './basemaps';

/**
 * A map's style for its layer choices in its theme (the chosen style's own, Night Scout or Red
 * light, else the app's: shared `mapTheme`) (shared mapStyle.ts via `mapStyle`),
 * rebuilt only when the choices, the packs (by file and box) or the theme change, so MapLibre restyles only then
 * (issue 235: the layers over it keep their keys); and whether it is light paper (Hunt Topo by day),
 * where the club's lines take their stronger stroke; and the theme, which the club's marks on
 * the map draw in too (`MapStyleThemeProvider`).
 */
export function useMapStyle(
  choices: LayerChoices,
  clubPacks: readonly ClubPackLayer[] = [],
): { style: StyleSpecification; onLight: boolean; theme: ThemeName } {
  const theme = mapTheme(choices.styleTheme, useThemeName());
  const key = JSON.stringify(choices);
  const packsKey = JSON.stringify(
    clubPacks.map(({ localUri, bounds, minZoom, maxZoom }) => ({
      localUri,
      bounds,
      minZoom,
      maxZoom,
    })),
  );
  const style = useMemo(
    () => mapStyle(JSON.parse(key) as LayerChoices, JSON.parse(packsKey) as ClubPackLayer[], theme),
    [key, packsKey, theme],
  );
  return { style, onLight: isLightMap(choices.basemap, theme), theme };
}
