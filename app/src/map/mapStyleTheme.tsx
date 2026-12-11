import { stylePictures, type MapPicture } from '@huntclub/design';
import type { ThemeName } from '@huntclub/design/basemaps';
import { BASEMAP_LAYERS, styleIdFor, type BasemapLayerId } from '@huntclub/shared';
import { clubMarkPicture } from '@huntclub/shared/clubLayers';
import { createContext, useContext } from 'react';

import { useMapPicture, useUiTheme, uiThemes, type UiTheme } from '../theme';

/** The style a map is drawn in: its theme (shared `mapTheme`) and its basemap. */
export interface MapStyleTheme {
  theme: ThemeName;
  basemap: BasemapLayerId;
}

/**
 * The style a map is drawn in (shared `mapTheme`: Night Scout's dark, Red light's red, else the
 * app's, and the basemap), given to everything drawn on a map (`useMapStyle`'s `theme`).
 */
const MapStyleThemeContext = createContext<MapStyleTheme | null>(null);

/** Gives a map's style to the club's marks and words drawn on it. */
export const MapStyleThemeProvider = MapStyleThemeContext.Provider;

/**
 * The picture the club's own marks on the map (zones, the property line, a shape being drawn)
 * draw in: the map style's (shared `clubMarkPicture`: its theme's, with Night Scout's own zones),
 * not the app's (UI Director's re-review, 2026-12-06; UI review 2026-12-08), as the web draws
 * them; the app's theme on a map with no style given.
 */
export function useClubMarkPicture(): MapPicture {
  const style = useContext(MapStyleThemeContext);
  const appPicture = useMapPicture();
  return style ? clubMarkPicture(BASEMAP_LAYERS[style.basemap].base, style.theme) : appPicture;
}

/**
 * The colours words on a map are drawn in (a label's ink and halo): the map style's theme's, so
 * Night Scout's names are light on dark in a daylight app (UI review 2026-12-08), as the web's;
 * the app's off a map.
 */
export function useMapUiColors(): UiTheme['colors'] {
  const style = useContext(MapStyleThemeContext);
  const app = useUiTheme();
  return style ? uiThemes[style.theme].colors : app.colors;
}

/**
 * The picture the map's footer line (the scale bar, its length, their backing and the credit)
 * draws in: the map style's own (`stylePictures`: a dark backing and halo on the aerial and Night
 * Scout, a light one on Topo's paper, Red light's reds), whatever the app's theme, as the web's
 * footer does (UI Director's footer review, 2026-12-11); the app's theme on a map with no style given.
 */
export function useStylePicture(): MapPicture {
  const style = useContext(MapStyleThemeContext);
  const appPicture = useMapPicture();
  return style
    ? stylePictures[styleIdFor(BASEMAP_LAYERS[style.basemap].base, style.theme)]
    : appPicture;
}
