// The MapLibre styles (the UI Director's MapLibre brief, 2026-12-05): one style catalog for the
// app (@maplibre/maplibre-react-native) and the web admin (maplibre-gl), built from the layer
// catalog's choices (mapLayers.ts `mapDraws`), the tile services (maps.ts) and the basemap
// palettes (@huntclub/design/basemaps). Hunt Hybrid (the default) is the USGS aerial with the
// shading, water, roads and names over it; Hunt Topo is the same drawing on paper, Night Scout in
// the dark theme and Night Scout in red light's reds. Every source is free and keyless, and read
// straight from its host, so a free user never calls our backend.

import {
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
  partService,
  type BasemapBase,
  type BasemapLayerId,
  type LayerChoices,
  type MapDraw,
} from './mapLayers';
import {
  TILE_SERVICES,
  tileZoomOf,
  USGS_TILE_SIZE,
  type Bounds,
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
 * its detail) half again as tall as it is, seen from 60 degrees off straight down, under a hazy
 * sky that fogs the far ridges. The web's one-tap 3D on Hunt Hybrid; MapLibre React Native draws
 * no terrain, so the app never tilts (it never asks for `tilted`, and shows no toggle).
 */
export const TILT = {
  /** The camera's pitch, degrees from straight down. */
  pitch: 60,
  /** How much taller than life the ground is drawn. */
  exaggeration: 1.5,
  /** The terrain's own source id (the same elevation tiles as the hillshade's). */
  source: 'terrain',
  /** The tilt's ease in and out, ms (none with prefers-reduced-motion). */
  durationMs: 900,
  /** A tilted map's ease to a place (a zoom button, Fit property, a place found), ms. */
  moveMs: 450,
  /** How far the sky fades into the horizon, and the horizon into the fog (MapLibre's blends). */
  blend: { skyHorizon: 0.6, horizonFog: 0.5, fogGround: 0.4, atmosphere: 0 },
} as const;

/** The web's 3D toggle's spoken name (its tooltip; a screen reader adds on or off). */
export const TILT_CONTROL = '3D terrain';

/**
 * The layers a tilted map leaves out: the minor contours, so only the index lines (200 ft, 100 ft
 * close in) draw over the raised ground, which otherwise fills with lines at the horizon. The
 * hook for the pre-built contours (CONTOUR_SOURCE); the raster contour export has no minor layer.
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
  attribution: string;
};

/**
 * The contour tiles' slot: null until the pipeline ships, so no style draws vector contours yet
 * and the Contours overlay is the USGS export. Setting it draws them in every style (the
 * palettes' `contour` colours), with their elevation labels.
 */
export const CONTOUR_SOURCE: ContourSource | null = null;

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
    attribution: service.credit,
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

/** A USGS raster (the aerial, public land, the contour export) at an opacity. */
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

/** The paper's timber and grass (OpenMapTiles `landcover`). */
function paperPart(ctx: PartContext): PartLayers {
  const cover = ctx.palette.cover;
  if (!cover) return none;
  const source = ctx.source('vectors');
  const fill = (id: string, classes: string[], color: string): MapStyleLayer => ({
    id,
    type: 'fill',
    source,
    'source-layer': 'landcover',
    filter: inClass(...classes),
    paint: { 'fill-color': color, 'fill-opacity': cover.opacity },
  });
  return {
    under: [
      fill('paper-grass', ['grass', 'farmland', 'wetland'], cover.grass),
      fill('paper-wood', ['wood', 'forest'], cover.wood),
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
  const source = 'contours';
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

/**
 * The MapLibre style for the parts a set of choices draws (`mapDraws`), bottom first: the ground,
 * the base (the aerial, or the paper's timber), the club's map pack right above it where it
 * covers the map (it is read from the phone, so it shows with no signal), then each overlay, red
 * light's veil over the imagery and shading, every line, and every name on top. The club's areas,
 * property line, stands, names and hunters are drawn over the whole style by the app and the web.
 */
export function buildMapStyle(choices: LayerChoices, options: MapStyleOptions): MapStyle {
  const draws = mapDraws(choices);
  const base = BASEMAP_LAYERS[choices.basemap].base;
  const palette = stylePalette(base, options.theme);
  const contours = options.contours === undefined ? CONTOUR_SOURCE : options.contours;
  const ctx: PartContext = {
    palette,
    source: (id) => TILE_SERVICES[id].source,
    contours,
  };
  const parts = draws.map((draw) => ({ draw, layers: partLayers(draw, ctx) }));
  const services = [
    ...new Set(
      draws.flatMap((d) => (d.part === 'contours' && contours ? [] : [partService(d.part)])),
    ),
  ];
  const sources: Record<string, MapStyleSource> = Object.fromEntries(
    services.map((id) => [TILE_SERVICES[id].source, sourceSpec(TILE_SERVICES[id])]),
  );
  if (contours && draws.some((d) => d.part === 'contours'))
    sources.contours = { type: 'vector', url: contours.url, attribution: contours.attribution };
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
  const tilt = options.tilted && palette.sky ? tiltSpec(palette.sky, sources) : null;
  const layers = [
    groundLayer(palette),
    ...baseLayers!.layers.under,
    ...pack,
    ...shaded.flatMap((p) => p.layers.under),
    ...veil,
    ...lines.flatMap((p) => p.layers.under),
    ...parts.flatMap((p) => p.layers.names),
  ].filter((l) => !tilt || !TILT_HIDDEN_LAYERS.includes(l.id));
  const usesGlyphs = layers.some((l) => l.type === 'symbol');
  return {
    version: 8,
    name: palette.name,
    ...(usesGlyphs ? { glyphs: STYLE_GLYPHS } : {}),
    sources,
    layers,
    ...tilt,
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
