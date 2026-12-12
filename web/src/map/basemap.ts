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
import type { BasemapStyleId, MapPicture, ThemeName } from '@huntclub/design';
import { mapStylePicture } from '@huntclub/shared/clubLayers';
import { useState } from 'react';
import { useColorTheme } from '../theme/useColorTheme';
import type { ReadyPack } from './packProtocol';
import { LEGACY_BASEMAP_KEY, storedLayersRecord, storeLayerChoices } from './storedMapStyle';

/** The basemap a club map's pack is chosen for when none is picked: the default layer's base. */
export const CLUB_MAP_BASEMAP: BasemapId = baseOf(DEFAULT_BASEMAP_LAYER);

/**
 * The layer choices this browser made last, else the club map's defaults (CLUB_MAP_LAYER_CHOICES:
 * Hybrid, so towns, roads and county lines show to find the land by; also when storage is blocked).
 * A browser with only the old `hcm-basemap` keeps that basemap: it moves into `hcm-layers`.
 */
export function storedLayerChoices(): LayerChoices {
  try {
    const stored = storedLayersRecord();
    if (stored === null) return CLUB_MAP_LAYER_CHOICES;
    const choices = parseLayerChoices(stored.record, CLUB_MAP_LAYER_CHOICES);
    if (stored.legacy) {
      storeLayerChoices(choices);
      localStorage.removeItem(LEGACY_BASEMAP_KEY);
    }
    return choices;
  } catch {
    return CLUB_MAP_LAYER_CHOICES;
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
