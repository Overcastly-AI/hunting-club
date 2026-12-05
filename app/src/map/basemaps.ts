import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import { colors } from '../theme';

// USGS basemap data and the layer catalog live in @huntclub/shared (also used by the web admin
// and the club map-pack Lambda).
import {
  BASEMAP_LAYERS,
  BASEMAPS,
  type BasemapLayerId,
  type Bounds,
  USGS_MAX_TILE_ZOOM,
  USGS_TILE_SIZE,
} from '@huntclub/shared';

export {
  BASEMAP_IDS,
  BASEMAPS,
  USGS_MAX_TILE_ZOOM,
  USGS_TILE_SIZE,
  baseOf,
  basemapBySource,
  DEFAULT_BASEMAP_LAYER,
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

/** Source and layer id of the club map pack, drawn over the USGS tiles. */
export const CLUB_PACK_SOURCE = 'club-pack';

/**
 * The MapLibre style for a basemap layer: the USGS tiles it draws (live, or from the phone's own
 * downloads; Free users fetch them straight from USGS, never through our backend), each at its
 * catalog opacity (Hybrid's topo over the aerial), and the club's map pack right above the base
 * where it covers the map. The pack is read straight from the file, so it works with no signal.
 */
export function basemapStyle(view: BasemapLayerId, clubPack?: ClubPackLayer): StyleSpecification {
  const layer = BASEMAP_LAYERS[view];
  const draws = layer.draws.map((draw) => ({ ...draw, basemap: BASEMAPS[draw.basemap] }));
  const base = draws[0]!.basemap;
  const style: StyleSpecification = {
    version: 8,
    name: `Hunt Club ${layer.label}`,
    sources: Object.fromEntries(
      draws.map(({ basemap }) => [
        basemap.source,
        {
          type: 'raster',
          tiles: [basemap.tileUrl],
          tileSize: USGS_TILE_SIZE,
          maxzoom: USGS_MAX_TILE_ZOOM,
          attribution: basemap.credit,
        },
      ]),
    ),
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': colors.surface } },
      ...draws.map(({ basemap, opacity }) => ({
        id: basemap.source,
        type: 'raster' as const,
        source: basemap.source,
        ...(opacity < 1 ? { paint: { 'raster-opacity': opacity } } : {}),
      })),
    ],
  };
  if (!clubPack) return style;
  return {
    ...style,
    sources: {
      ...style.sources,
      [CLUB_PACK_SOURCE]: {
        type: 'raster',
        url: `pmtiles://${clubPack.localUri}`,
        tileSize: USGS_TILE_SIZE,
        minzoom: clubPack.minZoom,
        maxzoom: clubPack.maxZoom,
        bounds: [...clubPack.bounds],
        attribution: base.credit,
      },
    },
    // Right above its own basemap (the background and the base layer), under Hybrid's topo.
    layers: [
      ...style.layers.slice(0, 2),
      { id: CLUB_PACK_SOURCE, type: 'raster', source: CLUB_PACK_SOURCE },
      ...style.layers.slice(2),
    ],
  };
}
