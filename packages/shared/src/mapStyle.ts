// The MapLibre styles (the UI Director's MapLibre brief, 2026-12-05): one style catalog for the
// app (@maplibre/maplibre-react-native) and the web admin (maplibre-gl), built from the layer
// catalog's choices (mapLayers.ts `mapDraws`), the tile services (maps.ts) and the basemap
// palettes (@huntclub/design/basemaps). Hunt Hybrid (the default) is the USGS aerial with the
// shading, water, roads and names over it; Hunt Topo is the same drawing on paper, Night Scout in
// the dark theme and Night Scout in red light's reds. Every source is free and keyless, read
// through our tile host (tileHost.ts; owner decision D4: free users may read tiles from it, and
// call nothing else of ours) or, with `tileHost: null` (the app), straight from its upstream.

import { PUBLIC_LAND_CLASSES, publicLand } from '@huntclub/design/publicLand';
import {
  BASEMAP_STYLE_IDS,
  basemapPalettes,
  basemapText,
  THEME_NAMES,
  type BasemapPalette,
  type BasemapStyleId,
  type ThemeName,
} from '@huntclub/design/basemaps';

import {
  BASEMAP_LAYERS,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  mapDraws,
  servicesDrawn,
  switchOverlay,
  type BasemapBase,
  type BasemapLayerId,
  type LayerChoices,
  type MapDraw,
  type MapStyleEntry,
  mapTheme,
  OPACITY_STEP_VALUES,
  OVERLAY_LAYERS,
} from './mapLayers';
import { CONTOURS } from './contours';
import {
  serviceCredit,
  TILE_SERVICES,
  tileZoomOf,
  USGS_TILE_SIZE,
  type Bounds,
  type TileService,
  type TileServiceId,
} from './maps';
import { PUBLIC_LAND, PUBLIC_LAND_FIELDS, PUBLIC_LAND_MANAGERS } from './publicLand';
import { OPENFREEMAP_GLYPHS, TILE_HOST, viaTileHost } from './tileHost';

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

const FONT = {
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

/** Which style a base is drawn as in a theme. */
export function styleIdFor(base: BasemapBase, theme: ThemeName): BasemapStyleId {
  if (theme === 'red') return 'redLight';
  if (base === 'imagery') return 'hybrid';
  return theme === 'dark' ? 'nightScout' : 'topo';
}

/**
 * The style a club map draws for its layer choices in the app's theme (the chosen style's own
 * theme, else the app's): what names its ground colour while its tiles load (`MAP_STYLE_ATTRIBUTE`).
 */
export const mapStyleIdOf = (choices: LayerChoices, appTheme: ThemeName): BasemapStyleId =>
  styleIdFor(BASEMAP_LAYERS[choices.basemap].base, mapTheme(choices.styleTheme, appTheme));

/** Whether the map is drawn on light paper (the club's lines take their stronger stroke). */
export const isLightMap = (basemap: BasemapLayerId, theme: ThemeName): boolean =>
  stylePalette(BASEMAP_LAYERS[basemap].base, theme).light;

/** `#rrggbb` at an alpha, as CSS rgba(). */
function rgba(hex: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** A zoom curve for a size, interpolated exponentially between [zoom, value] stops. */
const curve = (...stops: [number, number][]) => [
  'interpolate',
  ['exponential', 1.4],
  ['zoom'],
  ...stops.flat(),
];

const NAME = ['get', 'name'];
const inClass = (...classes: string[]) => ['in', ['get', 'class'], ['literal', classes]];
const notTunnel = ['!=', ['get', 'brunnel'], 'tunnel'];

/**
 * A source's MapLibre definition, read through `tileHost` (null: from its upstream). An archive
 * is read by range (`pmtiles://`: MapLibre Native's own, the web's packProtocol).
 */
function sourceSpec(service: TileService, tileHost: string | null): MapStyleSource {
  const range = {
    ...(service.minTileZoom > 0 ? { minzoom: service.minTileZoom } : {}),
    maxzoom: service.maxTileZoom,
    attribution: serviceCredit(service),
  };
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
function grainSource(tileHost: string | null): MapStyleSource {
  const { encoding: _encoding, ...dem } = sourceSpec(TILE_SERVICES.dem, tileHost);
  return { ...dem, type: 'raster' };
}

/** Text on its halo, at an opacity. */
const textPaint = (palette: BasemapPalette, opacity: number, color = palette.label.text) => ({
  'text-color': color,
  'text-halo-color': palette.label.halo,
  'text-halo-width': basemapText.halo,
  'text-halo-blur': 0.4,
  'text-opacity': opacity,
});

/** A name along a line (a road, a creek). */
const lineName = (size: number, font: readonly string[]) => ({
  'symbol-placement': 'line',
  'text-field': NAME,
  'text-font': font,
  'text-size': size,
  'text-max-angle': 30,
  'symbol-spacing': 320,
});

/** One part's layers: what it draws under every name (fills, rasters, lines) and its names. */
type PartLayers = { under: MapStyleLayer[]; names: MapStyleLayer[] };

const none: PartLayers = { under: [], names: [] };

/** What a part needs to be drawn: its palette and its sources' ids. */
type PartContext = {
  palette: BasemapPalette;
  source: (id: TileServiceId) => string;
};

/**
 * Raster paint for imagery (the aerial, a club pack): red light's grey under its veil, a dark
 * style's night picture of its pack (`palette.pack`: Night Scout), else the aerial's lift.
 */
function imageryPaint(palette: BasemapPalette, opacity: number): Record<string, unknown> {
  const { veil, pack } = palette;
  const lift = basemapPalettes.hybrid.imagery;
  return {
    ...(opacity < 1 ? { 'raster-opacity': opacity } : {}),
    ...(veil
      ? { 'raster-saturation': veil.saturation, 'raster-brightness-max': veil.brightnessMax }
      : pack
        ? {
            'raster-brightness-min': pack.brightnessMin,
            'raster-brightness-max': pack.brightnessMax,
            'raster-hue-rotate': pack.hueRotate,
            'raster-saturation': pack.saturation,
          }
        : { 'raster-contrast': lift.contrast, 'raster-saturation': lift.saturation }),
  };
}

/** A USGS raster (the aerial) at an opacity. */
function rasterPart(
  id: string,
  service: TileServiceId,
  ctx: PartContext,
  opacity: number,
): PartLayers {
  return {
    under: [
      {
        id,
        type: 'raster',
        source: ctx.source(service),
        paint: imageryPaint(ctx.palette, opacity),
      },
    ],
    names: [],
  };
}

/**
 * The national and state forests OpenMapTiles' `park` layer holds: the paper's timber where
 * OpenStreetMap maps the forest's edge but not its woods (Talladega National Forest at Cheaha
 * has no wood in `landcover`), under the mapped grass and fields. Timber, not public land: the
 * edge is a hint (`labels-park-edge`), PAD-US is the public land layer.
 */
export const FOREST_PARK_CLASSES = ['national_forest', 'state_forest', 'forest_reserve', 'forest'];

/** The paper's timber and grass (OpenMapTiles `landcover`, and its `park` forests). */
function paperPart(ctx: PartContext): PartLayers {
  const cover = ctx.palette.cover;
  if (!cover) return none;
  const source = ctx.source('vectors');
  const fill = (
    id: string,
    layer: 'landcover' | 'park',
    classes: string[],
    color: string,
  ): MapStyleLayer => ({
    id,
    type: 'fill',
    source,
    'source-layer': layer,
    filter: inClass(...classes),
    paint: { 'fill-color': color, 'fill-opacity': cover.opacity },
  });
  return {
    under: [
      fill('paper-forest', 'park', FOREST_PARK_CLASSES, cover.wood),
      fill('paper-grass', 'landcover', ['grass', 'farmland', 'wetland'], cover.grass),
      fill('paper-wood', 'landcover', ['wood', 'forest'], cover.wood),
    ],
    names: [],
  };
}

/**
 * The elevation grain's source id: the elevation tiles again, read as a picture (`shade.grain`).
 * The same tiles as the hillshade's, so the same host and credit, and saved with them.
 */
export const GRAIN_SOURCE = 'terrain-grain';

/**
 * The shading from the elevation tiles, lit from the northwest; under it, where the palette has
 * one, the elevation grain: the Terrarium tiles drawn grey and faint, whose metre-by-metre bands
 * give flat ground a dim texture where the shading has nothing to show (Night Scout over flat
 * farmland, UI Director's re-review 2026-12-06).
 */
function hillshadePart(ctx: PartContext, opacity: number): PartLayers {
  const { shade } = ctx.palette;
  const grain: MapStyleLayer[] = shade.grain
    ? [
        {
          id: 'hillshade-grain',
          type: 'raster',
          source: GRAIN_SOURCE,
          paint: { 'raster-opacity': shade.grain * opacity, 'raster-saturation': -1 },
        },
      ]
    : [];
  return {
    under: [
      ...grain,
      {
        id: 'hillshade',
        type: 'hillshade',
        source: ctx.source('dem'),
        paint: {
          'hillshade-illumination-direction': 315,
          'hillshade-exaggeration': shade.exaggeration * opacity,
          'hillshade-shadow-color': shade.shadow,
          'hillshade-highlight-color': rgba(shade.highlight, shade.highlightAlpha),
          'hillshade-accent-color': shade.accent,
        },
      },
    ],
    names: [],
  };
}

/** Lakes and ponds, rivers and creeks, and their names (OpenMapTiles `water`, `waterway`). */
function waterPart(ctx: PartContext, opacity: number): PartLayers {
  const { water } = ctx.palette;
  const source = ctx.source('vectors');
  return {
    under: [
      {
        id: 'water-fill',
        type: 'fill',
        source,
        'source-layer': 'water',
        filter: notTunnel,
        paint: { 'fill-color': water.fill, 'fill-opacity': 0.85 * opacity },
      },
      {
        id: 'water-river',
        type: 'line',
        source,
        'source-layer': 'waterway',
        filter: ['all', notTunnel, inClass('river', 'canal')],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': water.line,
          'line-width': curve([9, 1], [14, 2.5], [18, 6]),
          'line-opacity': opacity,
        },
      },
      {
        id: 'water-creek',
        type: 'line',
        source,
        'source-layer': 'waterway',
        minzoom: 11,
        filter: ['all', notTunnel, ['!', inClass('river', 'canal')]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': water.line,
          'line-width': curve([11, 0.6], [14, 1.3], [18, 3]),
          'line-opacity': opacity,
        },
      },
    ],
    names: [
      {
        id: 'water-name-creek',
        type: 'symbol',
        source,
        'source-layer': 'waterway',
        minzoom: 13,
        layout: lineName(basemapText.min, FONT.italic),
        paint: textPaint(ctx.palette, opacity, water.label),
      },
      {
        id: 'water-name',
        type: 'symbol',
        source,
        'source-layer': 'water_name',
        minzoom: 12,
        layout: {
          'text-field': NAME,
          'text-font': FONT.italic,
          'text-size': basemapText.min,
          'text-max-width': 8,
        },
        paint: textPaint(ctx.palette, opacity, water.label),
      },
    ],
  };
}

/** Roads over their casings, tracks and trails dashed, and their names (`transportation`). */
function roadsPart(ctx: PartContext, opacity: number): PartLayers {
  const { roads, trail } = ctx.palette;
  const source = ctx.source('vectors');
  const majorClasses = ['motorway', 'trunk', 'primary', 'secondary'];
  const minorClasses = ['tertiary', 'minor', 'service', 'unclassified', 'residential'];
  // Held thin through the hunting zooms, 14 and 15 (UI Director's re-review, 2026-12-06: Hybrid's
  // roads read thick over the aerial), widening past them.
  const major: [number, number][] = [
    [8, 1],
    [12, 2],
    [15, 3.2],
    [18, 10],
  ];
  const minor: [number, number][] = [
    [11, 0.5],
    [15, 1.8],
    [18, 6],
  ];
  /** A casing: the line's own stops, a px wider each side. */
  const casing = (stops: [number, number][]) =>
    curve(...stops.map(([z, w]): [number, number] => [z, w + 2]));
  const line = (
    id: string,
    classes: string[],
    color: string,
    width: unknown,
    extra: Partial<MapStyleLayer> = {},
  ): MapStyleLayer => ({
    id,
    type: 'line',
    source,
    'source-layer': 'transportation',
    filter: ['all', notTunnel, inClass(...classes)],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    ...extra,
    paint: {
      'line-color': color,
      'line-width': width,
      'line-opacity': opacity,
      ...(extra.paint ?? {}),
    },
  });
  const dashed = (id: string, cls: string, color: string, minzoom: number, dash: number[]) =>
    line(id, [cls], color, curve([minzoom, 1], [15, 1.8], [18, 3]), {
      minzoom,
      layout: { 'line-join': 'round' },
      paint: { 'line-dasharray': dash },
    });
  return {
    under: [
      dashed('roads-track', 'track', trail.track, 11, [3, 2]),
      dashed('roads-path', 'path', trail.path, 12, [2, 1.6]),
      line('roads-minor-casing', minorClasses, roads.minor.casing, casing(minor), { minzoom: 11 }),
      line('roads-minor', minorClasses, roads.minor.line, curve(...minor), { minzoom: 11 }),
      line('roads-major-casing', majorClasses, roads.major.casing, casing(major)),
      line('roads-major', majorClasses, roads.major.line, curve(...major)),
    ],
    names: [
      {
        id: 'roads-name',
        type: 'symbol',
        source,
        'source-layer': 'transportation_name',
        minzoom: 13,
        filter: ['!', inClass('rail', 'transit', 'ferry')],
        layout: lineName(basemapText.min, FONT.bold),
        paint: textPaint(ctx.palette, opacity),
      },
    ],
  };
}

/** State and county lines, park and forest edges (a hint), and places, peaks and points. */
function labelsPart(ctx: PartContext, opacity: number): PartLayers {
  const { palette } = ctx;
  const source = ctx.source('vectors');
  const placeSize = [
    'match',
    ['get', 'class'],
    'city',
    basemapText.city,
    'town',
    basemapText.town,
    basemapText.min,
  ];
  return {
    under: [
      {
        id: 'labels-park-edge',
        type: 'line',
        source,
        'source-layer': 'park',
        minzoom: 8,
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': palette.parkEdge,
          'line-width': curve([8, 1], [13, 1.6], [16, 2.4]),
          'line-opacity': 0.9 * opacity,
        },
      },
      {
        id: 'labels-boundary',
        type: 'line',
        source,
        'source-layer': 'boundary',
        filter: [
          'all',
          ['in', ['get', 'admin_level'], ['literal', [4, 6]]],
          ['!=', ['get', 'maritime'], 1],
        ],
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': palette.boundary,
          'line-width': curve([5, 0.8], [12, 1.4], [16, 2]),
          'line-dasharray': [3, 2],
          'line-opacity': 0.8 * opacity,
        },
      },
    ],
    names: [
      {
        id: 'labels-poi',
        type: 'symbol',
        source,
        'source-layer': 'poi',
        minzoom: 13,
        filter: ['<=', ['get', 'rank'], ['step', ['zoom'], 3, 14, 12, 15, 30]],
        layout: {
          'text-field': NAME,
          'text-font': FONT.regular,
          'text-size': basemapText.min,
          'text-max-width': 8,
        },
        paint: textPaint(palette, opacity),
      },
      {
        id: 'labels-peak',
        type: 'symbol',
        source,
        'source-layer': 'mountain_peak',
        minzoom: 11,
        layout: {
          'text-field': [
            'case',
            ['has', 'ele_ft'],
            [
              'format',
              NAME,
              {},
              '\n',
              {},
              ['concat', ['number-format', ['get', 'ele_ft'], { locale: 'en-US' }], "'"],
              {},
            ],
            NAME,
          ],
          'text-font': FONT.regular,
          'text-size': basemapText.min,
          'text-max-width': 8,
        },
        paint: textPaint(palette, opacity),
      },
      {
        id: 'labels-place',
        type: 'symbol',
        source,
        'source-layer': 'place',
        filter: inClass(
          'state',
          'city',
          'town',
          'village',
          'hamlet',
          'suburb',
          'locality',
          'isolated_dwelling',
        ),
        layout: {
          'text-field': NAME,
          'text-font': FONT.bold,
          'text-size': placeSize,
          'text-max-width': 8,
        },
        paint: textPaint(palette, opacity),
      },
    ],
  };
}

/** A contour's label: its elevation in feet with the foot mark, 2,200'. */
const contourLabel = [
  'concat',
  ['number-format', ['get', CONTOURS.field], { locale: 'en-US' }],
  "'",
];

/** The map zoom from which the index lines are labelled (below it they crowd the names). */
export const CONTOUR_LABEL_ZOOM = 12;

/** Whether a line's elevation is a multiple of `ft`. */
const everyFt = (ft: number) => ['==', ['%', ['get', CONTOURS.field], ft], 0];

/**
 * The pre-built contours (contours.ts CONTOURS): 400 ft index lines below zoom 12 (`wideZoom`),
 * 200 ft index lines from there, the 40 ft minor lines from
 * map zoom 13 (`minorZoom`), then 20 ft and 100 ft from map zoom 15, each band its own layers
 * (`CONTOUR_LAYERS`), and the index lines labelled in feet (2,200') from zoom 12. One definition
 * for every style that draws contours (Hybrid, Topo, Night Scout, Red light; the app's and the
 * web's). The minor lines are left out while tilted (TILT_HIDDEN_LAYERS).
 */
function vectorContours(ctx: PartContext, opacity: number): PartLayers {
  const { contour } = ctx.palette;
  const source = ctx.source('contours');
  const sourceLayer = CONTOURS.sourceLayer;
  const { wide, far, close } = CONTOURS.intervals;
  const zooms = (closeIn: boolean, minor: boolean) =>
    closeIn
      ? { minzoom: CONTOURS.closeZoom }
      : { ...(minor ? { minzoom: CONTOURS.minorZoom } : {}), maxzoom: CONTOURS.closeZoom };
  const line = (
    id: string,
    closeIn: boolean,
    minor: boolean,
    filter: unknown[],
    color: string,
    width: unknown,
  ): MapStyleLayer => ({
    id,
    type: 'line',
    source,
    'source-layer': sourceLayer,
    ...zooms(closeIn, minor),
    filter,
    layout: { 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity },
  });
  const minorWidth = curve([12, 0.5], [16, 1]);
  const indexWidth = curve([12, 1], [16, 1.8]);
  const lines = (closeIn: boolean, step: { minor: number; index: number }) => [
    line(
      closeIn ? CONTOUR_LAYERS.minorClose : CONTOUR_LAYERS.minor,
      closeIn,
      true,
      ['all', everyFt(step.minor), ['!', everyFt(step.index)]],
      contour.minor,
      minorWidth,
    ),
    line(
      closeIn ? CONTOUR_LAYERS.indexClose : CONTOUR_LAYERS.index,
      closeIn,
      false,
      closeIn
        ? everyFt(step.index)
        : ['step', ['zoom'], everyFt(wide.index), CONTOURS.wideZoom, everyFt(step.index)],
      contour.index,
      indexWidth,
    ),
  ];
  const label = (closeIn: boolean, step: { index: number }, minzoom: number): MapStyleLayer => ({
    id: closeIn ? CONTOUR_LAYERS.labelClose : CONTOUR_LAYERS.label,
    type: 'symbol',
    source,
    'source-layer': sourceLayer,
    minzoom,
    ...(closeIn ? {} : { maxzoom: CONTOURS.closeZoom }),
    filter: everyFt(step.index),
    layout: {
      ...lineName(basemapText.min, FONT.regular),
      'text-field': contourLabel,
    },
    paint: textPaint(ctx.palette, opacity, contour.label),
  });
  return {
    under: [...lines(false, far), ...lines(true, close)],
    names: [label(false, far, CONTOUR_LABEL_ZOOM), label(true, close, CONTOURS.closeZoom)],
  };
}

/**
 * A parcel's colour: its class's (@huntclub/design publicLand) by its PAD-US manager type
 * (publicLand.ts PUBLIC_LAND_MANAGERS, the legend's own classes), `other` for any type not listed.
 */
export const PUBLIC_LAND_COLOR: unknown[] = [
  'match',
  ['get', PUBLIC_LAND_FIELDS.managerType],
  ...PUBLIC_LAND_CLASSES.flatMap((id) => {
    const types = PUBLIC_LAND_MANAGERS[id].managerTypes;
    return types.length ? [[...types], publicLand.colors[id]] : [];
  }),
  publicLand.colors.other,
];

/** The opacity public land is drawn at by default (its Layers row's default step). */
const PUBLIC_LAND_DEFAULT_OPACITY =
  OPACITY_STEP_VALUES[OVERLAY_LAYERS.publicLand.defaultOpacity ?? 'full'];

/**
 * PAD-US public land from our archive (publicLand.ts): each fee parcel filled in its class's
 * colour as a light wash (`publicLand.fillOpacity` at the default step), the aerial showing
 * through, and edged crisp and whole in the colour where public ground meets private. Low dims
 * both; Full strengthens the wash, the edge already whole.
 */
function publicLandPart(ctx: PartContext, opacity: number): PartLayers {
  const source = ctx.source('publicLand');
  const sourceLayer = PUBLIC_LAND.sourceLayer;
  const strength = opacity / PUBLIC_LAND_DEFAULT_OPACITY;
  return {
    under: [
      {
        id: PUBLIC_LAND_LAYERS.fill,
        type: 'fill',
        source,
        'source-layer': sourceLayer,
        paint: {
          'fill-color': PUBLIC_LAND_COLOR,
          'fill-opacity': publicLand.fillOpacity * strength,
        },
      },
      {
        id: PUBLIC_LAND_LAYERS.edge,
        type: 'line',
        source,
        'source-layer': sourceLayer,
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': PUBLIC_LAND_COLOR,
          'line-width': publicLand.edgeWidth,
          'line-opacity': Math.min(1, strength),
        },
      },
    ],
    names: [],
  };
}

/** One part's layers. */
function partLayers(draw: MapDraw, ctx: PartContext): PartLayers {
  switch (draw.part) {
    case 'imagery':
      return rasterPart('imagery', 'aerial', ctx, draw.opacity);
    case 'paper':
      return paperPart(ctx);
    case 'publicLand':
      return publicLandPart(ctx, draw.opacity);
    case 'hillshade':
      return hillshadePart(ctx, draw.opacity);
    case 'water':
      return waterPart(ctx, draw.opacity);
    case 'contours':
      return vectorContours(ctx, draw.opacity);
    case 'roads':
      return roadsPart(ctx, draw.opacity);
    case 'labels':
      return labelsPart(ctx, draw.opacity);
  }
}

export type MapStyleOptions = {
  /** The theme the map is drawn in: Topo is Night Scout in the dark, everything red in red light. */
  theme: ThemeName;
  /**
   * The club's map packs (one per property), as raster sources each surface reads its own way
   * (app: the file).
   */
  clubPacks?: readonly MapStyleSource[];
  /**
   * Where the tiles are read from: the tile host (TILE_HOST, the default; the web), or null for
   * each upstream host (the app: its saved offline areas are keyed by those URLs). Our own
   * archives (the contours, public land) are on the tile host either way.
   */
  tileHost?: string | null;
  /** Tilted to 3D (`TILT`): terrain, sky and fog, where the basemap `canTilt` (else ignored). */
  tilted?: boolean;
};

/** The plain ground under everything: the paper, or what shows before the aerial loads. */
const groundLayer = (palette: BasemapPalette): MapStyleLayer => ({
  id: 'ground',
  type: 'background',
  paint: { 'background-color': palette.ground },
});

/** The club's map packs (none without any), their sources added to `sources`. */
function packLayers(
  palette: BasemapPalette,
  clubPacks: readonly MapStyleSource[] | undefined,
  sources: Record<string, MapStyleSource>,
  opacity = 1,
): MapStyleLayer[] {
  return (clubPacks ?? []).map((pack, i) => {
    const id = clubPackSourceId(i);
    sources[id] = pack;
    return { id, type: 'raster', source: id, paint: imageryPaint(palette, opacity) };
  });
}

/** Where a club map pack covers and how deep (the pack record, or what the phone saved of it). */
export type ClubPackExtent = {
  readonly bounds: Bounds;
  readonly minZoom: number;
  readonly maxZoom: number;
};

/**
 * A club map pack as a raster source: `at` is how this surface reads the archive (the app: the
 * file, `url: pmtiles://file...`; the web: its own pmtiles protocol over same-origin range
 * reads, `tiles`). Drawn only within its bounds and zooms, credited as its basemap is. The pack's
 * zooms are map zooms; the source's are the tile zooms its archive holds (`tileZoomOf`), so
 * MapLibre asks only for tiles the pack has: none above them, and overzooms past the deepest.
 */
export const clubPackSource = (
  pack: ClubPackExtent,
  at: { url: string } | { tiles: string[] },
  attribution: string,
): MapStyleSource => ({
  type: 'raster',
  ...at,
  tileSize: USGS_TILE_SIZE,
  minzoom: tileZoomOf(pack.minZoom),
  maxzoom: tileZoomOf(pack.maxZoom),
  bounds: [...pack.bounds],
  attribution,
});

/**
 * Only the club's map pack on its ground (a map with no layer choices of its own: the sign-in
 * page's sample property): nothing read from any tile host. `opacity` dims it into the ground (a
 * quiet backdrop).
 */
export function packStyle(
  base: BasemapBase,
  options: Pick<MapStyleOptions, 'theme' | 'clubPacks'> & { opacity?: number },
): MapStyle {
  const palette = stylePalette(base, options.theme);
  const sources: Record<string, MapStyleSource> = {};
  const layers = [
    groundLayer(palette),
    ...packLayers(palette, options.clubPacks, sources, options.opacity),
  ];
  return { version: 8, name: palette.name, sources, layers };
}

/**
 * Every tile service the style of a set of choices reads, each once, bottom first: the services
 * its parts draw (`servicesDrawn`) and the elevation again while tilted (the terrain). The one
 * list `buildMapStyle` makes its sources from and the map's credit is built from, so the credit
 * names exactly what is on the map.
 */
export function styleSources(
  choices: LayerChoices,
  options: { tilted?: boolean | undefined } = {},
): TileServiceId[] {
  const services = servicesDrawn(choices);
  return options.tilted && !services.includes('dem') ? [...services, 'dem'] : services;
}

/**
 * The MapLibre style for the parts a set of choices draws (`mapDraws`), bottom first: the ground,
 * the base (the aerial, or the paper's timber), the club's map pack right above it where it
 * covers the map (it is read from the phone, so it shows with no signal), then each overlay, red
 * light's veil over the imagery and shading, every line (the pre-built contours over the water,
 * where there are any), and every name on top. The club's areas, property line, stands, names and
 * hunters are drawn over the whole style by the app and the web.
 */
export function buildMapStyle(choices: LayerChoices, options: MapStyleOptions): MapStyle {
  const base = BASEMAP_LAYERS[choices.basemap].base;
  const palette = stylePalette(base, options.theme);
  const tilt = options.tilted && palette.sky ? palette.sky : null;
  const tileHost = options.tileHost === undefined ? TILE_HOST : options.tileHost;
  // The terrain reads the elevation as a source of its own (`tiltSpec`).
  const services = styleSources(choices);
  const ctx: PartContext = { palette, source: (id) => TILE_SERVICES[id].source };
  const parts = mapDraws(choices).map((draw) => ({ draw, layers: partLayers(draw, ctx) }));
  const sources: Record<string, MapStyleSource> = Object.fromEntries(
    services.map((id) => [TILE_SERVICES[id].source, sourceSpec(TILE_SERVICES[id], tileHost)]),
  );
  // The elevation grain reads the elevation tiles as a picture (`hillshadePart`).
  if (parts.some((p) => p.layers.under.some((l) => l.source === GRAIN_SOURCE)))
    sources[GRAIN_SOURCE] = grainSource(tileHost);
  const [baseLayers, ...overlays] = parts;
  const pack = packLayers(palette, options.clubPacks, sources);
  // Red light's veil dims what lights the screen (imagery, public land, the shading) under the
  // lines and names drawn in its reds.
  const shaded = overlays.filter(
    (p) => p.draw.part === 'publicLand' || p.draw.part === 'hillshade',
  );
  const lines = overlays.filter((p) => !shaded.includes(p));
  const veil: MapStyleLayer[] = palette.veil
    ? [
        {
          id: RED_LIGHT_VEIL,
          type: 'background',
          paint: {
            'background-color': palette.veil.veil,
            'background-opacity': palette.veil.veilOpacity,
          },
        },
      ]
    : [];
  const tilted = tilt ? tiltSpec(tilt, sources, tileHost) : null;
  const layers = [
    groundLayer(palette),
    ...baseLayers!.layers.under,
    ...pack,
    ...shaded.flatMap((p) => p.layers.under),
    ...veil,
    ...lines.flatMap((p) => p.layers.under),
    ...parts.flatMap((p) => p.layers.names),
  ].filter((l) => !tilted || !TILT_HIDDEN_LAYERS.includes(l.id));
  const usesGlyphs = layers.some((l) => l.type === 'symbol');
  return {
    version: 8,
    name: palette.name,
    ...(usesGlyphs ? { glyphs: styleGlyphs(tileHost) } : {}),
    sources,
    layers,
    ...tilted,
  };
}

/** A tilted style's terrain (its source added to `sources`) and sky, in the palette's sky. */
function tiltSpec(
  sky: NonNullable<BasemapPalette['sky']>,
  sources: Record<string, MapStyleSource>,
  tileHost: string | null,
): Pick<MapStyle, 'terrain' | 'sky'> {
  sources[TILT.source] = sourceSpec(TILE_SERVICES.dem, tileHost);
  const { blend } = TILT;
  return {
    terrain: { source: TILT.source, exaggeration: TILT.exaggeration },
    sky: {
      'sky-color': sky.sky,
      'horizon-color': sky.horizon,
      'fog-color': sky.fog,
      'sky-horizon-blend': blend.skyHorizon,
      'horizon-fog-blend': blend.horizonFog,
      'fog-ground-blend': blend.fogGround,
      'atmosphere-blend': blend.atmosphere,
    },
  };
}

/**
 * A basemap's thumbnail in Layers in a theme: a still render of its style (the web's
 * scripts/basemap-thumbs.ts draws each with MapLibre in headless Chromium over BASEMAP_THUMB_AT),
 * the asset packages/shared/assets/basemaps/<name>.jpg. Hybrid in the dark and in daylight are
 * one picture; Topo is Night Scout's in the dark.
 */
export const basemapThumbName = (basemap: BasemapLayerId, theme: ThemeName): string =>
  `${basemap}-${styleIdFor(BASEMAP_LAYERS[basemap].base, theme)}`;

/** Every thumbnail there is, one per basemap and style it can be drawn in. */
export const BASEMAP_THUMB_NAMES: readonly string[] = [
  ...new Set(
    (Object.keys(BASEMAP_LAYERS) as BasemapLayerId[]).flatMap((basemap) =>
      THEME_NAMES.map((theme) => basemapThumbName(basemap, theme)),
    ),
  ),
];

/**
 * Cheaha, Alabama's high point (in Talladega National Forest), [lon, lat]: where a built tile
 * archive is checked (infra) and the map render check is drawn (web/scripts/map-renders.ts).
 */
export const CHEAHA: [lon: number, lat: number] = [-85.8086, 33.4853];

/**
 * Where the thumbnails are drawn: Cheaha, Alabama's high point, just east of the summit so the
 * state park's open ground, the national forest's timber, the shading on the ridge, creeks,
 * trails and the park edge are all in the picture, at MapLibre zoom 13, over 216 x 144 CSS px
 * (basemap-thumbs.ts sets the pixel ratio that makes it the 96 x 64 thumbnail at 3x).
 */
export const BASEMAP_THUMB_AT = {
  center: [-85.804, 33.4858] as [number, number],
  zoom: 13,
  width: 216,
  height: 144,
} as const;

/** A basemap layer's style with no overlays switched on (its preset's own, if any). */
export const basemapStyle = (basemap: BasemapLayerId, options: MapStyleOptions): MapStyle =>
  buildMapStyle(chooseBasemap(DEFAULT_LAYER_CHOICES, basemap), options);

/**
 * The style an offline pack of one cached service downloads with (the app's OfflineManager needs
 * a style): that service alone, drawn as the app's map draws it (from the upstream hosts), so its
 * tiles (and for the vectors, the glyphs of every name) are the ones the live map asks for. The
 * vectors are Topo's drawing, every vector layer any style reads, less the contours (an archive,
 * never saved this way; public land is off in the defaults).
 */
export function serviceStyle(service: TileServiceId): MapStyle {
  const spec = TILE_SERVICES[service];
  if (spec.kind !== 'cached') throw new Error(`${service} is not saved with a download`);
  if (service === 'vectors')
    return buildMapStyle(
      switchOverlay(chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo'), 'contours', false),
      { theme: 'light', tileHost: null },
    );
  const layer: MapStyleLayer =
    spec.format === 'raster-dem'
      ? { id: spec.source, type: 'hillshade', source: spec.source }
      : { id: spec.source, type: 'raster', source: spec.source };
  return {
    version: 8,
    name: spec.label,
    sources: { [spec.source]: sourceSpec(spec, null) },
    layers: [layer],
  };
}

/** A style's thumbnail under the app's theme (the asset `basemapThumbName` names). */
export const mapStyleThumb = (entry: MapStyleEntry, appTheme: ThemeName): string =>
  basemapThumbName(entry.basemap, mapTheme(entry.theme, appTheme));
