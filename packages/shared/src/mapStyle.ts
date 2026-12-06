// The MapLibre styles (the UI Director's MapLibre brief, 2026-12-05): one style catalog for the
// app (@maplibre/maplibre-react-native) and the web admin (maplibre-gl), built from the layer
// catalog's choices (mapLayers.ts `mapDraws`), the tile services (maps.ts) and the basemap
// palettes (@huntclub/design/basemaps). Hunt Hybrid (the default) is the USGS aerial with the
// shading, water, roads and names over it; Hunt Topo is the same drawing on paper, Night Scout in
// the dark theme and Night Scout in red light's reds. Every source is free and keyless, and read
// straight from its host, so a free user never calls our backend.

import {
  BASEMAP_STYLE_IDS,
  basemapPalettes,
  basemapText,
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
  type BasemapBase,
  type BasemapLayerId,
  type LayerChoices,
  type MapDraw,
} from './mapLayers';
import {
  serviceCredit,
  TILE_SERVICES,
  tileZoomOf,
  USGS_TILE_SIZE,
  type Bounds,
  type CreditId,
  type TileService,
  type TileServiceId,
} from './maps';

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
 * the tilt had neither (UI Director's review, 2026-12-06). At 68 the far ridges haze over as in
 * the reference (3d-desktop.png); MapLibre's own limit is 60, so the map raises it (`maxPitch`).
 */
export const TILT = {
  /**
   * The camera's pitch, degrees from straight down: the approved brief's 60 (its 3d-desktop.png
   * shows ridges to the top edge, no sky). MapLibre draws no fog on the terrain below 61 degrees
   * (sky.ts calculateFogBlendOpacity: 0 under 60, fading in to 70) and the sky only above the
   * horizon, which at 60 is past the top of the window, so the blends below show from a steeper
   * drag of the gestures, never at the tilt's own pitch.
   */
  pitch: 60,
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

/**
 * The layers a tilted map leaves out: the minor contours, so only the index lines (200 ft, 100 ft
 * close in) draw over the raised ground, which otherwise fills with lines at the horizon.
 */
export const TILT_HIDDEN_LAYERS: readonly string[] = ['contours-minor'];

/** Whether a basemap can tilt to 3D in a theme: the aerial's (Hunt Hybrid's) palette has a sky. */
export const canTilt = (basemap: BasemapLayerId, theme: ThemeName): boolean =>
  stylePalette(BASEMAP_LAYERS[basemap].base, theme).sky !== null;

/**
 * OpenFreeMap's glyphs for the basemap's names (Noto Sans: the owner's font decision for map
 * labels is open; the club's own names on the web are Archivo). The app's offline packs save the
 * ranges a style uses.
 */
export const STYLE_GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

const FONT = {
  regular: ['Noto Sans Regular'],
  bold: ['Noto Sans Bold'],
  italic: ['Noto Sans Italic'],
} as const;

/** Source and layer id of the club's map pack, drawn right above the base where it covers the map. */
export const CLUB_PACK_SOURCE = 'club-pack';

/** Layer id of red light's veil over the imagery and the shading. */
export const RED_LIGHT_VEIL = 'red-light-veil';

/** Layer id of PAD-US public land (screenshot shots and tests find it by this). */
export const PUBLIC_LAND_LAYER = 'public-land';

/**
 * The pre-built contour tiles (docs/research/contours-pipeline-2026-12-06.md): a vector source
 * whose `contour` layer has each line's `ele_ft` and `index` (1 on the 200 ft lines, 100 ft from
 * zoom 15), read from a PMTiles archive (hosted, and in club packs).
 */
export type ContourSource = {
  /** `pmtiles://` URL of the archive (or a TileJSON). */
  url: string;
  /** Who the lines are credited to (the elevation they are drawn from). */
  credits: readonly CreditId[];
};

/**
 * The contour tiles' slot: null until the pipeline ships (the owner's approval of its build
 * tools), so the Contours overlay is the USGS image export until then, off by default. Setting
 * it draws the Contours overlay from these tiles instead, in every style (the palettes' `contour`
 * colours), with their elevation labels; mapLayers.ts PRESET_CONTOURS then puts them in Hybrid's
 * and Topo's presets.
 */
export const CONTOUR_SOURCE: ContourSource | null = null;

/** The style's source id for the pre-built contours. */
const CONTOUR_SOURCE_ID = 'contours';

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

/** A source's MapLibre definition. */
function sourceSpec(service: TileService): MapStyleSource {
  const range = {
    ...(service.minTileZoom > 0 ? { minzoom: service.minTileZoom } : {}),
    maxzoom: service.maxTileZoom,
    attribution: serviceCredit(service),
  };
  if (service.format === 'vector') return { type: 'vector', url: service.tileUrl, ...range };
  if (service.format === 'raster-dem')
    return {
      type: 'raster-dem',
      tiles: [service.tileUrl],
      tileSize: service.tileSize,
      encoding: 'terrarium',
      ...range,
    };
  return { type: 'raster', tiles: [service.tileUrl], tileSize: service.tileSize, ...range };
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

/** What a part needs to be drawn: its palette, the imagery's paint, sources and contours. */
type PartContext = {
  palette: BasemapPalette;
  source: (id: TileServiceId) => string;
  contours: ContourSource | null;
};

/** Raster paint for imagery: the palette's lift, or red light's grey under its veil. */
function imageryPaint(palette: BasemapPalette, opacity: number): Record<string, unknown> {
  const veil = palette.veil;
  const lift = basemapPalettes.hybrid.imagery;
  return {
    ...(opacity < 1 ? { 'raster-opacity': opacity } : {}),
    ...(veil
      ? { 'raster-saturation': veil.saturation, 'raster-brightness-max': veil.brightnessMax }
      : { 'raster-contrast': lift.contrast, 'raster-saturation': lift.saturation }),
  };
}

/** A USGS raster (the aerial, public land) at an opacity. */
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

/** The shading from the elevation tiles, lit from the northwest. */
function hillshadePart(ctx: PartContext, opacity: number): PartLayers {
  const { shade } = ctx.palette;
  return {
    under: [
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
  const major: [number, number][] = [
    [8, 1],
    [12, 2.2],
    [14, 4.2],
    [18, 12],
  ];
  const minor: [number, number][] = [
    [11, 0.5],
    [14, 2.4],
    [18, 7],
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

/** The pre-built contours: minor and index lines, labels on the index lines. */
function vectorContours(ctx: PartContext, opacity: number): PartLayers {
  const { contour } = ctx.palette;
  const source = CONTOUR_SOURCE_ID;
  const isIndex = ['==', ['get', 'index'], 1];
  const contourLine = (id: string, index: boolean, color: string, width: unknown) => ({
    id,
    type: 'line' as const,
    source,
    'source-layer': 'contour',
    filter: index ? isIndex : ['!', isIndex],
    layout: { 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity },
  });
  return {
    under: [
      contourLine('contours-minor', false, contour.minor, curve([12, 0.5], [16, 1])),
      contourLine('contours-index', true, contour.index, curve([12, 1], [16, 1.8])),
    ],
    names: [
      {
        id: 'contours-label',
        type: 'symbol',
        source,
        'source-layer': 'contour',
        minzoom: 13,
        filter: isIndex,
        layout: {
          ...lineName(basemapText.min, FONT.regular),
          'text-field': ['concat', ['number-format', ['get', 'ele_ft'], { locale: 'en-US' }], "'"],
        },
        paint: textPaint(ctx.palette, opacity, contour.label),
      },
    ],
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
      return rasterPart(PUBLIC_LAND_LAYER, 'publicLand', ctx, draw.opacity);
    case 'hillshade':
      return hillshadePart(ctx, draw.opacity);
    case 'water':
      return waterPart(ctx, draw.opacity);
    case 'contours':
      // The pre-built contours where they exist, else the USGS image (off by default).
      return ctx.contours
        ? vectorContours(ctx, draw.opacity)
        : rasterPart('contours', 'contours', ctx, draw.opacity);
    case 'roads':
      return roadsPart(ctx, draw.opacity);
    case 'labels':
      return labelsPart(ctx, draw.opacity);
  }
}

export type MapStyleOptions = {
  /** The theme the map is drawn in: Topo is Night Scout in the dark, everything red in red light. */
  theme: ThemeName;
  /** The club's map pack, as a raster source each surface reads its own way (app: the file). */
  clubPack?: MapStyleSource | null;
  /** The pre-built contours (CONTOUR_SOURCE unless given). */
  contours?: ContourSource | null;
  /** Tilted to 3D (`TILT`): terrain, sky and fog, where the basemap `canTilt` (else ignored). */
  tilted?: boolean;
};

/** The plain ground under everything: the paper, or what shows before the aerial loads. */
const groundLayer = (palette: BasemapPalette): MapStyleLayer => ({
  id: 'ground',
  type: 'background',
  paint: { 'background-color': palette.ground },
});

/** The club's map pack (none without one), its source added to `sources`. */
function packLayers(
  palette: BasemapPalette,
  clubPack: MapStyleSource | null | undefined,
  sources: Record<string, MapStyleSource>,
  opacity = 1,
): MapStyleLayer[] {
  if (!clubPack) return [];
  sources[CLUB_PACK_SOURCE] = clubPack;
  return [
    {
      id: CLUB_PACK_SOURCE,
      type: 'raster',
      source: CLUB_PACK_SOURCE,
      paint: imageryPaint(palette, opacity),
    },
  ];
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
  options: Pick<MapStyleOptions, 'theme' | 'clubPack'> & { opacity?: number },
): MapStyle {
  const palette = stylePalette(base, options.theme);
  const sources: Record<string, MapStyleSource> = {};
  const layers = [
    groundLayer(palette),
    ...packLayers(palette, options.clubPack, sources, options.opacity),
  ];
  return { version: 8, name: palette.name, sources, layers };
}

/** What a style is drawn from, for its sources and its credit (mapCredit.ts). */
export type StyleSources = {
  /** The tile services, each once, bottom first. */
  services: TileServiceId[];
  /** The pre-built contours, where they are drawn. */
  contours: ContourSource | null;
};

/**
 * Every source the style of a set of choices reads: the services its parts draw (`servicesDrawn`),
 * the elevation again while tilted (the terrain), and the pre-built contours in place of the USGS
 * image wherever the Contours overlay draws. The one
 * list `buildMapStyle` makes its sources from and the map's credit is built from, so the credit
 * names exactly what is on the map.
 */
export function styleSources(
  choices: LayerChoices,
  options: { contours?: ContourSource | null | undefined; tilted?: boolean | undefined } = {},
): StyleSources {
  const slot = options.contours === undefined ? CONTOUR_SOURCE : options.contours;
  const services = servicesDrawn(choices);
  // The pre-built contours stand in for the USGS image wherever the Contours overlay draws.
  const contours = slot && services.includes('contours') ? slot : null;
  const read = contours ? services.filter((id) => id !== 'contours') : services;
  return {
    services: options.tilted && !read.includes('dem') ? [...read, 'dem'] : read,
    contours,
  };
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
  // The terrain reads the elevation as a source of its own (`tiltSpec`).
  const { services, contours } = styleSources(choices, { contours: options.contours });
  const ctx: PartContext = {
    palette,
    source: (id) => TILE_SERVICES[id].source,
    contours,
  };
  const parts = mapDraws(choices).map((draw) => ({ draw, layers: partLayers(draw, ctx) }));
  const sources: Record<string, MapStyleSource> = Object.fromEntries(
    services.map((id) => [TILE_SERVICES[id].source, sourceSpec(TILE_SERVICES[id])]),
  );
  if (contours)
    sources[CONTOUR_SOURCE_ID] = {
      type: 'vector',
      url: contours.url,
      attribution: serviceCredit(contours),
    };
  const [baseLayers, ...overlays] = parts;
  const pack = packLayers(palette, options.clubPack, sources);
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
  const tilted = tilt ? tiltSpec(tilt, sources) : null;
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
    ...(usesGlyphs ? { glyphs: STYLE_GLYPHS } : {}),
    sources,
    layers,
    ...tilted,
  };
}

/** A tilted style's terrain (its source added to `sources`) and sky, in the palette's sky. */
function tiltSpec(
  sky: NonNullable<BasemapPalette['sky']>,
  sources: Record<string, MapStyleSource>,
): Pick<MapStyle, 'terrain' | 'sky'> {
  sources[TILT.source] = sourceSpec(TILE_SERVICES.dem);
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
      (['light', 'dark', 'red'] as const).map((theme) => basemapThumbName(basemap, theme)),
    ),
  ),
];

/**
 * Where the thumbnails are drawn: Cheaha, Alabama's high point (ridges, timber, a lake, roads and
 * trails, a park edge), at MapLibre zoom 13.5, 216 x 144 px (the 72 x 48 thumbnail at 3x).
 */
export const BASEMAP_THUMB_AT = {
  center: [-85.8086, 33.4853] as [number, number],
  zoom: 13.5,
  width: 216,
  height: 144,
} as const;

/** A basemap layer's style with no overlays switched on (its preset's own, if any). */
export const basemapStyle = (basemap: BasemapLayerId, options: MapStyleOptions): MapStyle =>
  buildMapStyle(chooseBasemap(DEFAULT_LAYER_CHOICES, basemap), options);

/**
 * The style an offline pack of one service downloads with (the app's OfflineManager needs a
 * style): that service alone, drawn as the map draws it, so its tiles (and for the vectors, the
 * glyphs of every name) are the ones the live map asks for. The vectors are Topo's drawing:
 * every vector layer any style reads.
 */
export function serviceStyle(service: TileServiceId): MapStyle {
  if (service === 'vectors') return basemapStyle('topo', { theme: 'light', contours: null });
  const spec = TILE_SERVICES[service];
  const layer: MapStyleLayer =
    spec.format === 'raster-dem'
      ? { id: spec.source, type: 'hillshade', source: spec.source }
      : { id: spec.source, type: 'raster', source: spec.source };
  return {
    version: 8,
    name: spec.label,
    sources: { [spec.source]: sourceSpec(spec) },
    layers: [layer],
  };
}

/**
 * One style the map can be drawn in, as the Layers picker offers it by name (UI Director's
 * review, 2026-12-06: Night Scout and red light by name, not only through the app's theme).
 */
export type MapStyleEntry = {
  id: BasemapStyleId;
  /** Its name in the picker and the Info sheet (the palette's). */
  name: string;
  /** The basemap layer it draws (`LayerChoices.basemap`). */
  basemap: BasemapLayerId;
  /** The theme it is always drawn in, or null where it follows the app's (`mapStyleTheme`). */
  theme: ThemeName | null;
};

/** The basemap and the theme each style is drawn as (Night Scout and red light are Topo's paper). */
const STYLE_DRAWN_AS: Record<BasemapStyleId, Pick<MapStyleEntry, 'basemap' | 'theme'>> = {
  hybrid: { basemap: 'hybrid', theme: null },
  topo: { basemap: 'topo', theme: null },
  nightScout: { basemap: 'topo', theme: 'dark' },
  redLight: { basemap: 'topo', theme: 'red' },
};

/**
 * The style catalog, in the picker's order: Hunt Hybrid, Hunt Topo (Night Scout in the dark),
 * Night Scout, and red light. Build one with `buildMapStyle(choices with its basemap,
 * { theme: mapStyleTheme(entry, appTheme) })`; its thumbnail is `mapStyleThumb`.
 */
export const MAP_STYLES: readonly MapStyleEntry[] = BASEMAP_STYLE_IDS.map((id) => ({
  id,
  name: basemapPalettes[id].name,
  ...STYLE_DRAWN_AS[id],
}));

/** A style by its id. */
export const mapStyleEntry = (id: BasemapStyleId): MapStyleEntry =>
  MAP_STYLES.find((entry) => entry.id === id)!;

/**
 * The theme a style is drawn in under the app's theme: its own, else the app's. Red light wins
 * over every style, so nothing on the map is bright before dawn.
 */
export const mapStyleTheme = (entry: MapStyleEntry, appTheme: ThemeName): ThemeName =>
  appTheme === 'red' ? 'red' : (entry.theme ?? appTheme);

/** A style's thumbnail under the app's theme (the asset `basemapThumbName` names). */
export const mapStyleThumb = (entry: MapStyleEntry, appTheme: ThemeName): string =>
  basemapThumbName(entry.basemap, mapStyleTheme(entry, appTheme));

/** The style a basemap is drawn as now (the picker marks it chosen). */
export const activeMapStyle = (basemap: BasemapLayerId, theme: ThemeName): MapStyleEntry =>
  mapStyleEntry(styleIdFor(BASEMAP_LAYERS[basemap].base, theme));
