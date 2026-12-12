// The map style this browser will draw (its remembered layer choices' basemap and style theme),
// for a map's place before the map or the layer catalog has loaded: the loading placeholders fill
// it with that style's ground and theme their surfaces to match. Only small token modules here
// (shared mapStyleChoice, design colors and theme): the first render reads it.
import { MAP_STYLE_ATTRIBUTE } from '@huntclub/design/cssTokens';
import { surfacePictureTheme, surfaceTheme } from '@huntclub/design/colors';
import type { ThemeName } from '@huntclub/design/themeNames';
import type { LayerChoices } from '@huntclub/shared';
import {
  mapStyleIdOf,
  parseMapStyleChoice,
  type MapStyleChoice,
} from '@huntclub/shared/mapStyleChoice';
import { useState } from 'react';
import { useColorTheme } from '../theme/useColorTheme';

/**
 * Where this browser remembers the map layer choices (shared LayerChoices as JSON: the basemap,
 * each overlay's switch and opacity, Recent), per browser and never sent.
 */
export const LAYERS_STORAGE_KEY = 'hcm-layers';

/** Where this browser kept only the basemap before `hcm-layers`; read once, then removed. */
export const LEGACY_BASEMAP_KEY = 'hcm-basemap';

/**
 * The layer choices as this browser kept them, unparsed: `hcm-layers`'s record, else the old
 * `hcm-basemap` as a record of its basemap (`legacy`), else null. Throws where storage is
 * blocked or the record is not JSON (the readers fall back to the defaults).
 */
export function storedLayersRecord(): { record: unknown; legacy: boolean } | null {
  const stored = localStorage.getItem(LAYERS_STORAGE_KEY);
  if (stored !== null) return { record: JSON.parse(stored), legacy: false };
  const legacy = localStorage.getItem(LEGACY_BASEMAP_KEY);
  return legacy === null ? null : { record: { basemap: legacy }, legacy: true };
}

/** Remembers the choices for the next visit; a browser that refuses storage just forgets. */
export function storeLayerChoices(choices: LayerChoices): void {
  try {
    localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(choices));
  } catch {
    // Private mode or blocked storage: the choices last for this visit only.
  }
}

/** The basemap and style theme this browser chose last, else the club map's (Hybrid). */
function storedMapStyleChoice(): MapStyleChoice {
  try {
    return parseMapStyleChoice(storedLayersRecord()?.record);
  } catch {
    return parseMapStyleChoice(undefined);
  }
}

/**
 * For a club map's place before its map is drawn (a loading placeholder, Stands and zones' pane
 * while its lists load): the style this browser will draw (its remembered choices in the page's
 * theme) as MAP_STYLE_ATTRIBUTE, so the place fills with that style's own ground, never another
 * colour first (UI review 2026-12-09). Spread onto the element with the `bg-(--map-style-ground)`.
 */
export function useStoredMapStyle(): Record<typeof MAP_STYLE_ATTRIBUTE, string> {
  const pageTheme = useColorTheme();
  const [choice] = useState(storedMapStyleChoice);
  return { [MAP_STYLE_ATTRIBUTE]: mapStyleIdOf(choice, pageTheme) };
}

/**
 * The theme the surfaces floating over a map drawn with `choices` take (design `surfaceTheme`):
 * Red light's reds and Night Scout's dark whatever the page's theme, else the page's (UI
 * Director's ruling, 2026-12-11). Set as their `data-theme`, and as the kit's PortalTheme so what
 * they portal out (popovers, tooltips, menus, dialogs) takes it too. `pictures`: the theme
 * Layers' thumbnails are drawn in on them (`surfacePictureTheme`).
 */
export function useSurfaceTheme(choices: MapStyleChoice): {
  theme: ThemeName;
  pictures: ThemeName;
} {
  const pageTheme = useColorTheme();
  const style = mapStyleIdOf(choices, pageTheme);
  return { theme: surfaceTheme(style, pageTheme), pictures: surfacePictureTheme(style, pageTheme) };
}

/** For a club map's place before its map is drawn: the surfaces' theme of the stored choices. */
export function useStoredSurfaceTheme(): ThemeName {
  const [choice] = useState(storedMapStyleChoice);
  return useSurfaceTheme(choice).theme;
}
