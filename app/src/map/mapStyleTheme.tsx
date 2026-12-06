import { mapPictures, type MapPicture } from '@huntclub/design';
import type { ThemeName } from '@huntclub/design/basemaps';
import { createContext, useContext } from 'react';

import { useMapPicture } from '../theme';

/**
 * The theme the map's style is drawn in (shared `mapTheme`: Night Scout's dark, Red light's red,
 * else the app's), given to everything drawn on a map (`useMapStyle`'s `theme`).
 */
const MapStyleTheme = createContext<ThemeName | null>(null);

/** Gives a map's style theme to the club's marks drawn on it. */
export const MapStyleThemeProvider = MapStyleTheme.Provider;

/**
 * The picture the club's own marks on the map (areas, the property line, a shape being drawn)
 * draw in: the map style's theme, not the app's (UI Director's re-review, 2026-12-06), as the
 * web draws them; the app's theme on a map with no style theme given.
 */
export function useClubMarkPicture(): MapPicture {
  const styleTheme = useContext(MapStyleTheme);
  const appPicture = useMapPicture();
  return styleTheme ? mapPictures[styleTheme] : appPicture;
}
