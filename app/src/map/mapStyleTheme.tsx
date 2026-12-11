import { surfacePictureTheme, surfaceTheme, type MapPicture } from '@huntclub/design';
import type { ThemeName } from '@huntclub/design/basemaps';
import { BASEMAP_LAYERS, styleIdFor, type BasemapLayerId } from '@huntclub/shared';
import { mapStylePicture } from '@huntclub/shared/clubLayers';
import { createContext, useContext, type ReactNode } from 'react';

import {
  ThemeOverride,
  useMapPicture,
  useThemeName,
  useUiTheme,
  uiThemes,
  type UiTheme,
} from '../theme';

/** The style a map is drawn in: its theme (shared `mapTheme`) and its basemap. */
export interface MapStyleTheme {
  theme: ThemeName;
  basemap: BasemapLayerId;
}

/**
 * The style a map is drawn in (shared `mapTheme`: Night Scout's dark, Red light's red, else the
 * app's, and the basemap), given to everything drawn on or over a map (`useMapStyle`'s `theme`).
 */
const MapStyleThemeContext = createContext<MapStyleTheme | null>(null);

/** Gives a map's style to everything drawn on it and over it (its words, marks and footer). */
export const MapStyleThemeProvider = MapStyleThemeContext.Provider;

/**
 * What is drawn on the map's ground (the stands', hunters' and help plates, your dot), in the map
 * style's theme, not the app's (Red light's reds on a daylight phone), as the web's ground is.
 */
export function MapGround({ children }: { children: ReactNode }) {
  const style = useContext(MapStyleThemeContext);
  return style ? <ThemeOverride name={style.theme}>{children}</ThemeOverride> : <>{children}</>;
}

/** The theme Layers' thumbnails show the styles in on the surfaces over a map (`MapSurfaces`). */
const SurfacePictureContext = createContext<ThemeName | null>(null);

/**
 * The surfaces floating over the map (the pill and its card, the icon stack, the compass, the
 * bottom sheet, Layers and every sheet over the map, a legend's head) in the theme of the map's
 * style (design `surfaceTheme`): Red light's reds and Night Scout's dark whatever the app's theme,
 * the app's on Hybrid, Topo and Aerial (UI Director's ruling, 2026-12-11: a white slab on a
 * red-light map ruins night vision), as the web's surfaces take it under `data-theme`.
 */
export function MapSurfaces({ children }: { children: ReactNode }) {
  const style = useContext(MapStyleThemeContext);
  const surfaces = useSurfaceThemes(style);
  if (!surfaces) return <>{children}</>;
  return (
    <SurfacePictureContext.Provider value={surfaces.pictures}>
      <ThemeOverride name={surfaces.theme}>{children}</ThemeOverride>
    </SurfacePictureContext.Provider>
  );
}

/**
 * The theme of the surfaces over a map drawn in `style` (design `surfaceTheme`) and of the
 * thumbnails on them (`surfacePictureTheme`), in the app's theme; null with no style. For what
 * sits under them outside `MapSurfaces` (the screen's own fill, where a sliding sheet shows it).
 */
export function useSurfaceThemes(
  style: MapStyleTheme | null,
): { theme: ThemeName; pictures: ThemeName } | null {
  const app = useThemeName();
  if (!style) return null;
  const id = styleIdFor(BASEMAP_LAYERS[style.basemap].base, style.theme);
  return { theme: surfaceTheme(id, app), pictures: surfacePictureTheme(id, app) };
}

/**
 * The theme a style's thumbnail is drawn in (design `surfacePictureTheme`): red light's on its own
 * surfaces, else the app's, so each shows what choosing it draws; the app's off a map.
 */
export function useSurfacePictureTheme(): ThemeName {
  const surfaces = useContext(SurfacePictureContext);
  const app = useThemeName();
  return surfaces ?? app;
}

/**
 * The picture everything on a map draws in (the club's zones and property line, every word on the
 * map and its halo, the footer line): the map style's (shared `mapStylePicture`: `stylePictures`,
 * with Night Scout's own zones), never the app's theme, as the web draws them (UI Director's
 * reviews, 2026-12-06 to 2026-12-11); the app's theme on a map with no style given.
 */
export function useStylePicture(): MapPicture {
  const style = useContext(MapStyleThemeContext);
  const appPicture = useMapPicture();
  return style ? mapStylePicture(BASEMAP_LAYERS[style.basemap].base, style.theme) : appPicture;
}

/**
 * The colours of the map style's theme for a word's tones on the map (the "You" orange, an open
 * stand's green, Ask for a Hand's gold); the app's off a map.
 */
export function useMapUiColors(): UiTheme['colors'] {
  const style = useContext(MapStyleThemeContext);
  const app = useUiTheme();
  return style ? uiThemes[style.theme].colors : app.colors;
}
