import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import { mapPictures } from '@huntclub/design';
import type { MapPicture } from '../theme';

// USGS basemap data and the layer catalog live in @huntclub/shared (also used by the web admin
// and the club map-pack Lambda).
import {
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  rasterDraws,
  TILE_SERVICES,
  type BasemapLayerId,
  type Bounds,
  type RasterDraw,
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

/** Layer id of red light's veil over the rasters (`RED_LIGHT_IMAGERY`). */
export const RED_LIGHT_VEIL = 'red-light-veil';

/**
 * `style` in the map's `picture`: as it is, or in red light every raster greyed and dimmed and a
 * deep red veil over them all, under the club's lines and every mark (added over the style).
 */
function inPicture(style: StyleSpecification, picture: MapPicture): StyleSpecification {
  const { imagery } = picture;
  if (!imagery) return style;
  return {
    ...style,
    layers: [
      ...style.layers.map((layer) =>
        layer.type === 'raster'
          ? {
              ...layer,
              paint: {
                ...layer.paint,
                'raster-saturation': imagery.saturation,
                'raster-brightness-max': imagery.brightnessMax,
              },
            }
          : layer,
      ),
      {
        id: RED_LIGHT_VEIL,
        type: 'background',
        paint: { 'background-color': imagery.veil, 'background-opacity': imagery.veilOpacity },
      },
    ],
  };
}

/**
 * The MapLibre style for the rasters the map draws (shared `rasterDraws`, bottom first): the USGS
 * tiles of the basemap and of each raster overlay (live, or from the phone's own downloads; Free
 * users fetch them straight from USGS, never through our backend), each at its opacity, and the
 * club's map pack right above the base where it covers the map. The pack is read straight from
 * the file, so it works with no signal. Every raster is in the style itself, so the club's areas,
 * the property line, stands, names and hunters (added over the style) always draw above them.
 * A contour or road tile is an export of the tile's box: MapLibre fills `{bbox-epsg-3857}` itself
 * (MapLibre Native's tile URL tokens, on iOS and Android alike).
 */
export function rasterStyle(
  draws: readonly RasterDraw[],
  clubPack?: ClubPackLayer,
  picture: MapPicture = mapPictures.dark,
): StyleSpecification {
  const services = draws.map((draw) => ({ ...draw, service: TILE_SERVICES[draw.service] }));
  const base = services[0]!.service;
  const style: StyleSpecification = {
    version: 8,
    name: `Hunt Club ${services.map((d) => d.service.label).join(', ')}`,
    sources: Object.fromEntries(
      services.map(({ service }) => [
        service.source,
        {
          type: 'raster',
          tiles: [service.tileUrl],
          tileSize: USGS_TILE_SIZE,
          ...(service.minTileZoom > 0 ? { minzoom: service.minTileZoom } : {}),
          maxzoom: service.maxTileZoom,
          attribution: service.credit,
        },
      ]),
    ),
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': picture.ground } },
      ...services.map(({ service, opacity }) => ({
        id: service.source,
        type: 'raster' as const,
        source: service.source,
        ...(opacity < 1 ? { paint: { 'raster-opacity': opacity } } : {}),
      })),
    ],
  };
  if (!clubPack) return inPicture(style, picture);
  return inPicture(
    {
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
      // Right above its own basemap (the background and the base layer), under the overlays.
      layers: [
        ...style.layers.slice(0, 2),
        { id: CLUB_PACK_SOURCE, type: 'raster', source: CLUB_PACK_SOURCE },
        ...style.layers.slice(2),
      ],
    },
    picture,
  );
}

/** A basemap layer's style with no overlays switched on (its preset's own overlays, if any). */
export const basemapStyle = (
  view: BasemapLayerId,
  clubPack?: ClubPackLayer,
  picture?: MapPicture,
): StyleSpecification =>
  rasterStyle(rasterDraws(chooseBasemap(DEFAULT_LAYER_CHOICES, view)), clubPack, picture);
