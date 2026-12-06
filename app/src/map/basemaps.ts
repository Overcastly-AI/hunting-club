import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import type { ThemeName } from '@huntclub/design';

// The map styles and the layer catalog live in @huntclub/shared (mapStyle.ts, mapLayers.ts),
// also drawn by the web admin's maplibre-gl.
import {
  BASEMAPS,
  baseOf,
  buildMapStyle,
  chooseBasemap,
  clubPackSource,
  DEFAULT_LAYER_CHOICES,
  serviceCredit,
  type BasemapLayerId,
  type Bounds,
  type LayerChoices,
} from '@huntclub/shared';

export {
  BASEMAP_IDS,
  BASEMAPS,
  USGS_MAX_TILE_ZOOM,
  USGS_TILE_SIZE,
  baseOf,
  basemapBySource,
  CLUB_PACK_SOURCE,
  DEFAULT_BASEMAP_LAYER,
  RED_LIGHT_VEIL,
  type Basemap,
  type BasemapId,
  type BasemapLayerId,
} from '@huntclub/shared';

/** The whole continental US: where every map starts until it knows where anyone is. */
export const CONTINENTAL_US_VIEW = { center: [-96, 39] as [number, number], zoom: 3.5 };

/** The part of a downloaded club map pack the map needs (see club/mapPacks). */
export type ClubPackLayer = {
  /** file:// URI of the PMTiles archive on this phone. */
  localUri: string;
  bounds: Bounds;
  minZoom: number;
  maxZoom: number;
};

/**
 * The MapLibre style for a set of layer choices: the shared style catalog (Hunt Hybrid, Hunt
 * Topo, Night Scout in the dark theme, red light's reds), read straight from the upstream tile
 * hosts (`tileHost: null`: the phone's saved offline areas are keyed by those URLs) or the phone's
 * own downloads, and our contours and public land from our tile host (D4: free users may read
 * tiles there, and call nothing else of ours), with the club's map pack right above the base
 * where it covers the map. MapLibre Native reads the pack straight from the file
 * (pmtiles://), so it works with no signal. The club's areas, property line, stands, names and
 * hunters are added over the style, so they always draw above it.
 */
export function mapStyle(
  choices: LayerChoices,
  clubPack?: ClubPackLayer,
  theme: ThemeName = 'dark',
): StyleSpecification {
  const pack = clubPack
    ? clubPackSource(
        clubPack,
        { url: `pmtiles://${clubPack.localUri}` },
        serviceCredit(BASEMAPS[baseOf(choices.basemap)]),
      )
    : null;
  return buildMapStyle(choices, {
    theme,
    clubPack: pack,
    tileHost: null,
  }) as unknown as StyleSpecification;
}

/** A basemap layer's style with no overlays switched on (its preset's own overlays, if any). */
export const basemapStyle = (
  view: BasemapLayerId,
  clubPack?: ClubPackLayer,
  theme?: ThemeName,
): StyleSpecification => mapStyle(chooseBasemap(DEFAULT_LAYER_CHOICES, view), clubPack, theme);
