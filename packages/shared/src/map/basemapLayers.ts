// The catalog's basemap layers (mapLayers.ts), and the USGS basemap and tile service each one
// stands for.

import { BASEMAPS, TILE_SERVICES, type BasemapId, type TileServiceId } from '../tiles/maps';
import {
  BASEMAP_BASES,
  BASEMAP_LAYER_BASES,
  type BasemapBase,
  type BasemapLayerId,
} from './mapStyleChoice';

import {
  BASE_SERVICES,
  type BasemapLayer,
  ELEVATION_INFO_SOURCE,
  type LayerCommon,
  OPENSTREETMAP_INFO_SOURCE,
  USGS_INFO_SOURCE,
  USGS_SOURCE,
  VECTOR_PRESET,
  basemapServices,
} from './mapLayerTypes';

/**
 * The USGS basemap a base stands for where only a USGS raster will do: the club's map pack drawn
 * under it (the map-pack builder makes USGS packs) and its fallback picture.
 */
const BASE_PACKS: Record<BasemapBase, BasemapId> = { imagery: 'aerial', paper: 'topo' };

const servicesAttribution = (services: readonly TileServiceId[]) =>
  [...new Set(services.map((id) => TILE_SERVICES[id].attribution))].join(' ');

function basemapLayer(
  id: BasemapLayerId,
  label: string,
  adds: BasemapLayer['adds'],
  rest: Pick<LayerCommon, 'info' | 'vintage' | 'sourceLine'>,
): BasemapLayer {
  const base = BASEMAP_LAYER_BASES[id];
  const services = basemapServices({ base, adds });
  return {
    kind: 'basemap',
    id,
    group: 'basemap',
    label,
    offline: 'pack',
    plan: 'free',
    attribution: servicesAttribution(services),
    web: true,
    base,
    adds,
    ...rest,
  };
}

/** The basemaps, one picked at a time. */
export const BASEMAP_LAYERS: Record<BasemapLayerId, BasemapLayer> = {
  hybrid: basemapLayer('hybrid', 'Hybrid', VECTOR_PRESET, {
    sourceLine: 'USGS aerial, OpenStreetMap',
    info: {
      shows:
        'Hunt Hybrid: the aerial photos with a subtle hillshade, creeks and ponds, roads and trails, park and forest edges, state and county lines, and the names of places, peaks and roads.',
      why: 'Find your land on the photos, then see cover and terrain together: where the timber meets the ridge, and how to get there.',
      source: `${USGS_INFO_SOURCE}; ${ELEVATION_INFO_SOURCE}; ${OPENSTREETMAP_INFO_SOURCE}`,
      accuracy:
        'The photos are about 1 m per pixel and soften past the closest zoom. Roads, trails and water are as OpenStreetMap volunteers mapped them: a road shown may be gated or closed, and is no right to cross private land. A park or forest edge is a hint, not public land.',
    },
    vintage:
      'USDA NAIP photos, refreshed by state every 2 to 3 years; OpenStreetMap, rebuilt every week',
  }),
  topo: basemapLayer('topo', 'Topo', VECTOR_PRESET, {
    sourceLine: 'OpenStreetMap, USGS elevation',
    info: {
      shows:
        'Hunt Topo in daylight, Night Scout in the dark: timber, water, roads, trails and names drawn on plain paper over the shape of the ground.',
      why: 'Read ridges, saddles and draws, and plan a walk in with the wind. The smallest download.',
      source: `${OPENSTREETMAP_INFO_SOURCE}; ${ELEVATION_INFO_SOURCE}`,
      accuracy:
        'As OpenStreetMap volunteers mapped it, so a creek or trail may be missing or a little off. The shading is drawn from about 10 m elevation.',
    },
    vintage: 'OpenStreetMap, rebuilt every week; USGS 3D Elevation Program',
  }),
  aerial: basemapLayer('aerial', BASEMAPS.aerial.label, [], {
    sourceLine: USGS_SOURCE,
    info: {
      shows: 'Photos taken from the air: timber, fields, water, roads and buildings.',
      why: 'Find edges, openings and funnels, and see the ground as it looks from a stand.',
      source: USGS_INFO_SOURCE,
      accuracy: 'About 2.4 m per pixel at the closest zoom. Closer in, the photo is enlarged.',
    },
    vintage: 'USDA NAIP photos, refreshed by state every 2 to 3 years',
  }),
};

/**
 * The USGS basemap a basemap layer stands for where only a USGS raster will do: the club's map
 * pack drawn under it and the area a phone saved of it before the vector styles.
 */
export const baseOf = (id: BasemapLayerId): BasemapId => BASE_PACKS[BASEMAP_LAYERS[id].base];

/** The tile service a basemap layer is drawn on (the aerial, or the vector paper). */
export const baseService = (id: BasemapLayerId): TileServiceId =>
  BASE_SERVICES[BASEMAP_LAYERS[id].base];

/** The base a club map pack of a USGS basemap is drawn on (the inverse of `baseOf`'s packs). */
export const packBase = (id: BasemapId): BasemapBase =>
  BASEMAP_BASES.find((base) => BASE_PACKS[base] === id)!;
