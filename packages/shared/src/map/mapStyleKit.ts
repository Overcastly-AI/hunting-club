// The MapLibre style's shapes and shared pieces (mapStyle.ts): style types, tilt, source and layer
// ids, fonts, the palette per base and theme, and the expression and paint helpers every part uses.

import {
  basemapPalettes,
  basemapText,
  type BasemapPalette,
  type ThemeName,
} from '@huntclub/design/basemaps';
import { BASEMAP_LAYERS } from './mapLayers';
import { styleIdFor, type BasemapBase, type BasemapLayerId } from './mapStyleChoice';
import { serviceCredit, TILE_SERVICES, type TileService, type TileServiceId } from '../tiles/maps';
import { OPENFREEMAP_GLYPHS, viaTileHost } from '../tiles/tileHost';

/**
 * A style source or layer as the MapLibre style spec has it. Kept as plain JSON here (no MapLibre
 * types in the shared package): the app and the web each hand it to their own MapLibre, which
 * checks it against the spec (and the render check, scripts/mapRenders.ts, draws every style).
 */
export type MapStyleSource = { type: 'raster' | 'raster-dem' | 'vector' | 'geojson' } & Record<
  string,
  unknown
>;

export type MapStyleLayer = {
  id: string;
  type: 'background' | 'raster' | 'hillshade' | 'fill' | 'line' | 'symbol';
  source?: string;
  'source-layer'?: string;
  minzoom?: number;
  maxzoom?: number;
  filter?: unknown[];
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
};

export type MapStyle = {
  version: 8;
  name: string;
  glyphs?: string;
  sources: Record<string, MapStyleSource>;
  layers: MapStyleLayer[];
  /** The ground raised from an elevation source (only while tilted, `TILT`). */
  terrain?: { source: string; exaggeration: number };
  /** The sky over the horizon and the fog on the far ground (only while tilted). */
  sky?: Record<string, string | number>;
};

/**
 * 3D tilt (the UI Director's MapLibre brief, item 4): the aerial raised on the AWS Terrarium
 * elevation (the hillshade's own tiles, read again as a source of their own so the shading keeps
 * its detail) half again as tall as it is, under a hazy sky that fogs the far ridges. The web's
 * one-tap 3D on Hunt Hybrid; MapLibre React Native draws no terrain, so the app never tilts (it
 * never asks for `tilted`, and shows no toggle).
 *
 * The brief's pitch was 60, but MapLibre draws no fog at 60 or below (it fades the fog in from
 * 60 to 70 degrees, calculateFogBlendOpacity) and the sky only shows past the horizon, so at 60
 * the tilt had neither (UI Director's review, 2026-12-06). The tilt opens at 65, where the far
 * ridges start to haze; MapLibre's own limit is 60, so the map raises it (`maxPitch`).
 */
export const TILT = {
  /**
   * The camera's pitch, degrees from straight down: 65 (UI Director's re-review, 2026-12-06),
   * past the 60 where MapLibre's fog starts (sky.ts calculateFogBlendOpacity: 0 under 60, fading
   * in to 70), so the far ridges haze on the first tap; a drag tilts on to `maxPitch`.
   */
  pitch: 65,
  /** The camera's limit on pitch (MapLibre's own is 60): room to drag into the haze and sky. */
  maxPitch: 72,
  /** How much taller than life the ground is drawn. */
  exaggeration: 1.5,
  /** The terrain's own source id (the same elevation tiles as the hillshade's). */
  source: 'terrain',
  /** The tilt's ease in and out, ms (none with prefers-reduced-motion). */
  durationMs: 900,
  /** A tilted map's ease to a place (a zoom button, Fit property, a place found), ms. */
  moveMs: 450,
  /**
   * How far the sky fades into the horizon, the horizon into the fog, and where on the ground the
   * fog starts (0 at the map's centre, 1 at the horizon): MapLibre's blends.
   */
  blend: { skyHorizon: 0.6, horizonFog: 0.4, fogGround: 0.15, atmosphere: 0 },
} as const;

/** The web's 3D toggle's spoken name (its tooltip; a screen reader adds on or off). */
export const TILT_CONTROL = '3D terrain';

/** The contour layers' ids: the minor and index lines and the labels, far out and close in. */
export const CONTOUR_LAYERS = {
  minor: 'contours-minor',
  index: 'contours-index',
  label: 'contours-label',
  minorClose: 'contours-minor-close',
  indexClose: 'contours-index-close',
  labelClose: 'contours-label-close',
} as const;

/**
 * The layers a tilted map leaves out: the minor contours, so only the index lines (200 ft, 100 ft
 * close in) draw over the raised ground, which otherwise fills with lines at the horizon.
 */
export const TILT_HIDDEN_LAYERS: readonly string[] = [
  CONTOUR_LAYERS.minor,
  CONTOUR_LAYERS.minorClose,
];

/** Whether a basemap can tilt to 3D in a theme: the aerial's (Hunt Hybrid's) palette has a sky. */
export const canTilt = (basemap: BasemapLayerId, theme: ThemeName): boolean =>
  stylePalette(BASEMAP_LAYERS[basemap].base, theme).sky !== null;

/**
 * OpenFreeMap's glyphs for the basemap's names and the contour labels (Noto Sans: the owner's
 * font decision for map labels is open; the club's own names on the web are Archivo), through
 * the tile host where there is one. The app's offline packs save the ranges a style uses.
 */
export const styleGlyphs = (tileHost: string | null): string =>
  viaTileHost(OPENFREEMAP_GLYPHS, tileHost);

export const FONT = {
  regular: ['Noto Sans Regular'],
  bold: ['Noto Sans Bold'],
  italic: ['Noto Sans Italic'],
} as const;

/**
 * Source and layer id of the club's map pack, drawn right above the base where it covers the map;
 * each further property's pack takes it with its number (clubPackSourceId).
 */
export const CLUB_PACK_SOURCE = 'club-pack';

/** The source and layer id of the club's `index`th map pack (one per property). */
export const clubPackSourceId = (index: number) =>
  index === 0 ? CLUB_PACK_SOURCE : `${CLUB_PACK_SOURCE}-${index + 1}`;

/** Whether a source is one of the club's map packs. */
export const isClubPackSource = (id: string) =>
  id === CLUB_PACK_SOURCE || id.startsWith(`${CLUB_PACK_SOURCE}-`);

/** Layer id of red light's veil over the imagery and the shading. */
export const RED_LIGHT_VEIL = 'red-light-veil';

/** PAD-US public land's layers, its parcels' fill and their edge (shots and tests find them by these). */
export const PUBLIC_LAND_LAYERS = { fill: 'public-land', edge: 'public-land-edge' } as const;

/** The palette a part of the map is drawn in: the aerial's (Hybrid), or the paper's for the theme. */
export function stylePalette(base: BasemapBase, theme: ThemeName): BasemapPalette {
  return basemapPalettes[styleIdFor(base, theme)];
}

/** Whether the map is drawn on light paper (the club's lines take their stronger stroke). */
export const isLightMap = (basemap: BasemapLayerId, theme: ThemeName): boolean =>
  stylePalette(BASEMAP_LAYERS[basemap].base, theme).light;

/** `#rrggbb` at an alpha, as CSS rgba(). */
export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** A zoom curve for a size, interpolated exponentially between [zoom, value] stops. */
export const curve = (...stops: [number, number][]) => [
  'interpolate',
  ['exponential', 1.4],
  ['zoom'],
  ...stops.flat(),
];

export const NAME = ['get', 'name'];

export const inClass = (...classes: string[]) => ['in', ['get', 'class'], ['literal', classes]];

export const notTunnel = ['!=', ['get', 'brunnel'], 'tunnel'];

/**
 * A source's MapLibre definition, read through `tileHost` (null: from its upstream). An archive
 * is read by range (`pmtiles://`: MapLibre Native's own, the web's packProtocol).
 */
export function sourceSpec(service: TileService, tileHost: string | null): MapStyleSource {
  const range = {
    ...(service.minTileZoom > 0 ? { minzoom: service.minTileZoom } : {}),
    maxzoom: service.maxTileZoom,
    attribution: serviceCredit(service),
  };
  // The phone (no tile host) reads the vectors by their build-less template (`stableTileUrl`).
  if (!tileHost && service.stableTileUrl)
    return { type: 'vector', tiles: [service.stableTileUrl], ...range };
  const url = viaTileHost(service.tileUrl, tileHost);
  if (service.format === 'vector')
    return { type: 'vector', url: service.kind === 'archive' ? `pmtiles://${url}` : url, ...range };
  if (service.format === 'raster-dem')
    return {
      type: 'raster-dem',
      tiles: [url],
      tileSize: service.tileSize,
      encoding: 'terrarium',
      ...range,
    };
  return { type: 'raster', tiles: [url], tileSize: service.tileSize, ...range };
}

/** The elevation tiles as a raster source (the elevation grain, `GRAIN_SOURCE`). */
export function grainSource(tileHost: string | null): MapStyleSource {
  const { encoding: _encoding, ...dem } = sourceSpec(TILE_SERVICES.dem, tileHost);
  return { ...dem, type: 'raster' };
}

/** Text on its halo, at an opacity. */
export const textPaint = (
  palette: BasemapPalette,
  opacity: number,
  color = palette.label.text,
) => ({
  'text-color': color,
  'text-halo-color': palette.label.halo,
  'text-halo-width': basemapText.halo,
  'text-halo-blur': 0.4,
  'text-opacity': opacity,
});

/** A name along a line (a road, a creek). */
export const lineName = (size: number, font: readonly string[]) => ({
  'symbol-placement': 'line',
  'text-field': NAME,
  'text-font': font,
  'text-size': size,
  'text-max-angle': 30,
  'symbol-spacing': 320,
});

/** One part's layers: what it draws under every name (fills, rasters, lines) and its names. */
export type PartLayers = { under: MapStyleLayer[]; names: MapStyleLayer[] };

export const none: PartLayers = { under: [], names: [] };

/** What a part needs to be drawn: its palette and its sources' ids. */
export type PartContext = {
  palette: BasemapPalette;
  source: (id: TileServiceId) => string;
};
