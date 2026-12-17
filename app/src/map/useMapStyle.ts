import { useMemo } from 'react';
import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import type { ThemeName } from '@huntclub/design/basemaps';
import { isLightMap, mapTheme, type LayerChoices } from '@huntclub/shared';

import { useThemeName } from '../theme';
import { mapStyle, NO_CLUB_PACKS, type ClubPackArchive, type ClubPackLayers } from './basemaps';
import { useSurfaceThemes } from './mapStyleTheme';

/** What of a pack its style reads (not its name, size or dates, which change no tile). */
const archiveOf = ({ packId, bounds, minZoom, maxZoom }: ClubPackArchive): ClubPackArchive => ({
  packId,
  bounds,
  minZoom,
  maxZoom,
});

/**
 * A map's style for its layer choices in its theme (the chosen style's own, Night Scout or Red
 * light, else the app's: shared `mapTheme`) (shared mapStyle.ts via `mapStyle`),
 * rebuilt only when the choices, the packs (by pack id, box and extracts) or the theme change, so MapLibre restyles only then
 * (issue 235: the layers over it keep their keys); and whether it is light paper (Hunt Topo by day),
 * where the club's lines take their stronger stroke; and the theme, which the club's marks on
 * the map draw in too (`MapStyleThemeProvider`).
 */
export function useMapStyle(
  choices: LayerChoices,
  clubPacks: ClubPackLayers = NO_CLUB_PACKS,
): { style: StyleSpecification; onLight: boolean; theme: ThemeName } {
  const theme = mapTheme(choices.styleTheme, useThemeName());
  const key = JSON.stringify(choices);
  const packsKey = JSON.stringify({
    base: clubPacks.base.map(archiveOf),
    extracts: clubPacks.extracts.map((pack) => ({ ...archiveOf(pack), extracts: pack.extracts })),
  });
  const style = useMemo(
    () => mapStyle(JSON.parse(key) as LayerChoices, JSON.parse(packsKey) as ClubPackLayers, theme),
    [key, packsKey, theme],
  );
  return { style, onLight: isLightMap(choices.basemap, theme), theme };
}

/**
 * A map's style and the themes it draws in (the Map tab and the club map editor): its marks and
 * words in the style's own (`drawnIn`, for `MapStyleThemeProvider`), the surfaces floating over
 * it in theirs (`surfaces`).
 */
export function useMapStyleThemes(
  choices: LayerChoices,
  clubPacks: ClubPackLayers = NO_CLUB_PACKS,
) {
  const { style, onLight, theme } = useMapStyle(choices, clubPacks);
  const drawnIn = { theme, basemap: choices.basemap };
  const surfaces = useSurfaceThemes(drawnIn)!;
  return { mapStyle: style, onLight, drawnIn, surfaces };
}
