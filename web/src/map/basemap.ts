// What the club plan is drawn on, as My club and Stands and zones choose it: the layer choices
// this browser remembers (the basemap, each overlay's switch and opacity), and the club's newest
// ready map pack of the chosen basemap's base. The map draws both with MapLibre (engine.ts): the
// catalog's style read through our tile host (the CSP's MAP_TILE_ORIGINS), and the pack read
// from the admin's own origin (packProtocol.ts), which still shows when the tiles cannot be
// reached.
import {
  baseOf,
  BASEMAP_LAYERS,
  basemapBySource,
  CLUB_MAP_LAYER_CHOICES,
  DEFAULT_BASEMAP_LAYER,
  mapStyleIdOf,
  mapTheme,
  parseLayerChoices,
  type BasemapId,
  type LayerChoices,
  type MapPack,
} from '@huntclub/shared';
import {
  MAP_STYLE_ATTRIBUTE,
  surfacePictureTheme,
  surfaceTheme,
  type BasemapStyleId,
  type MapPicture,
  type ThemeName,
} from '@huntclub/design';
import { mapStylePicture } from '@huntclub/shared/clubLayers';
import { useState } from 'react';
import { useColorTheme } from '../theme/useColorTheme';
import type { ReadyPack } from './packProtocol';

/** The basemap a club map's pack is chosen for when none is picked: the default layer's base. */
export const CLUB_MAP_BASEMAP: BasemapId = baseOf(DEFAULT_BASEMAP_LAYER);

/**
 * Where this browser remembers the map layer choices (shared LayerChoices as JSON: the basemap,
 * each overlay's switch and opacity, Recent), per browser and never sent.
 */
export const LAYERS_STORAGE_KEY = 'hcm-layers';

/** Where this browser kept only the basemap before `hcm-layers`; read once, then removed. */
export const LEGACY_BASEMAP_KEY = 'hcm-basemap';

/**
 * The layer choices this browser made last, else the club map's defaults (CLUB_MAP_LAYER_CHOICES:
 * Hybrid, so towns, roads and county lines show to find the land by; also when storage is blocked).
 * A browser with only the old `hcm-basemap` keeps that basemap: it moves into `hcm-layers`.
 */
export function storedLayerChoices(): LayerChoices {
  try {
    const stored = localStorage.getItem(LAYERS_STORAGE_KEY);
    if (stored !== null) return parseLayerChoices(JSON.parse(stored), CLUB_MAP_LAYER_CHOICES);
    const legacy = localStorage.getItem(LEGACY_BASEMAP_KEY);
    if (legacy === null) return CLUB_MAP_LAYER_CHOICES;
    const choices = parseLayerChoices({ basemap: legacy }, CLUB_MAP_LAYER_CHOICES);
    storeLayerChoices(choices);
    localStorage.removeItem(LEGACY_BASEMAP_KEY);
    return choices;
  } catch {
    return CLUB_MAP_LAYER_CHOICES;
  }
}

/** Remembers the choices for the next visit; a browser that refuses storage just forgets. */
export function storeLayerChoices(choices: LayerChoices): void {
  try {
    localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(choices));
  } catch {
    // Private mode or blocked storage: the choices last for this visit only.
  }
}

/**
 * The packs drawn under the plan, one per property: each property's newest ready one of the
 * `prefer`red basemap (aerial, the picture the design is drawn for, unless the map shows
 * another), else its newest ready one. None while every pack is building or failed.
 */
export function basemapPacks(
  packs: readonly MapPack[] | undefined,
  prefer: BasemapId = CLUB_MAP_BASEMAP,
): ReadyPack[] {
  const ready = (packs ?? [])
    .filter((p): p is ReadyPack => p.status === 'ready' && basemapBySource(p.source) !== undefined)
    .sort((a, b) => Date.parse(b.builtAt) - Date.parse(a.builtAt));
  const properties = [...new Set(ready.map((p) => p.propertyId))];
  return properties.map((id) => {
    const its = ready.filter((p) => p.propertyId === id);
    return its.find((p) => basemapBySource(p.source)!.id === prefer) ?? its[0]!;
  });
}

/**
 * A club map's layers and pack, as My club draws them: the layer choices this browser made
 * last (pass `layers` and `setLayers` to ClubMap's `layers` and `onLayersChange`), remembered
 * across reloads so every club map opens the same way, and each property's newest ready pack of
 * the chosen basemap's base (ClubMap's `packs`), which still shows when the tile hosts cannot be reached.
 * `saved` is each basemap with a ready pack (its Layers badge reads Offline).
 */
export function useClubBasemap(packs: readonly MapPack[] | undefined): {
  layers: LayerChoices;
  setLayers: (layers: LayerChoices) => void;
  packs: ReadyPack[];
  saved: BasemapId[];
} {
  const [layers, setLayersState] = useState<LayerChoices>(storedLayerChoices);
  const setLayers = (next: LayerChoices) => {
    setLayersState(next);
    storeLayerChoices(next);
  };
  const saved = (packs ?? []).flatMap((p) =>
    p.status === 'ready' && basemapBySource(p.source) ? [basemapBySource(p.source)!.id] : [],
  );
  return {
    layers,
    setLayers,
    packs: basemapPacks(packs, baseOf(layers.basemap)),
    saved,
  };
}

/**
 * For a club map's place before its map is drawn (a loading placeholder, Stands and zones' pane
 * while its lists load): the style this browser will draw (its remembered choices in the page's
 * theme) as MAP_STYLE_ATTRIBUTE, so the place fills with that style's own ground, never another
 * colour first (UI review 2026-12-09). Spread onto the element with the `bg-(--map-style-ground)`.
 */
export function useStoredMapStyle(): Record<typeof MAP_STYLE_ATTRIBUTE, string> {
  const pageTheme = useColorTheme();
  const [choices] = useState(storedLayerChoices);
  return { [MAP_STYLE_ATTRIBUTE]: mapStyleIdOf(choices, pageTheme) };
}

/**
 * How a map drawn with `choices` in the page's theme draws: its style (MAP_STYLE_ATTRIBUTE), its
 * theme (shared `mapTheme`: the chosen style's own, else the page's), which its marks take, and
 * its picture (shared `mapStylePicture`), which its words, zones and a legend's swatches take.
 */
export function useMapDrawing(choices: LayerChoices): {
  style: BasemapStyleId;
  theme: ThemeName;
  picture: MapPicture;
} {
  const pageTheme = useColorTheme();
  const theme = mapTheme(choices.styleTheme, pageTheme);
  return {
    style: mapStyleIdOf(choices, pageTheme),
    theme,
    picture: mapStylePicture(BASEMAP_LAYERS[choices.basemap].base, theme),
  };
}

/**
 * The theme the surfaces floating over a map drawn with `choices` take (design `surfaceTheme`):
 * Red light's reds and Night Scout's dark whatever the page's theme, else the page's (UI
 * Director's ruling, 2026-12-11). Set as their `data-theme`, and as the kit's PortalTheme so what
 * they portal out (popovers, tooltips, menus, dialogs) takes it too. `pictures`: the theme
 * Layers' thumbnails are drawn in on them (`surfacePictureTheme`).
 */
export function useSurfaceTheme(choices: LayerChoices): { theme: ThemeName; pictures: ThemeName } {
  const pageTheme = useColorTheme();
  const style = mapStyleIdOf(choices, pageTheme);
  return { theme: surfaceTheme(style, pageTheme), pictures: surfacePictureTheme(style, pageTheme) };
}

/** For a club map's place before its map is drawn: the surfaces' theme of the stored choices. */
export function useStoredSurfaceTheme(): ThemeName {
  const [choices] = useState(storedLayerChoices);
  return useSurfaceTheme(choices).theme;
}
