// The MapLibre styles (the UI Director's MapLibre brief, 2026-12-05): one style catalog for the
// app (@maplibre/maplibre-react-native) and the web admin (maplibre-gl), built from the layer
// catalog's choices (mapLayers.ts `mapDraws`), the tile services (maps.ts) and the basemap
// palettes (@huntclub/design/basemaps). Hunt Hybrid (the default) is the USGS aerial with the
// shading, water, roads and names over it; Hunt Topo is the same drawing on paper, Night Scout in
// the dark theme and Night Scout in red light's reds. Every source is free and keyless, read
// through our tile host (tileHost.ts; owner decision D4: free users may read tiles from it, and
// call nothing else of ours) or, with `tileHost: null` (the app), straight from its upstream.

import type { BasemapPalette, ThemeName } from '@huntclub/design/basemaps';
import {
  BASEMAP_LAYERS,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  mapDraws,
  servicesDrawn,
  switchOverlay,
  type LayerChoices,
} from './mapLayers';
import type { BasemapBase, BasemapLayerId } from './mapStyleChoice';
import { TILE_SERVICES, tileZoomOf, USGS_TILE_SIZE, type Bounds, type TileServiceId } from './maps';
import { TILE_HOST } from './tileHost';
import {
  type MapStyle,
  type MapStyleLayer,
  type MapStyleSource,
  type PartContext,
  RED_LIGHT_VEIL,
  TILT,
  TILT_HIDDEN_LAYERS,
  clubPackSourceId,
  grainSource,
  sourceSpec,
  styleGlyphs,
  stylePalette,
} from './mapStyleKit';
import { GRAIN_SOURCE, imageryPaint } from './mapStyleGround';
import { partLayers } from './mapStyleOverlays';

export * from './mapStyleThumbs';

export {
  canTilt,
  CLUB_PACK_SOURCE,
  clubPackSourceId,
  CONTOUR_LAYERS,
  isClubPackSource,
  isLightMap,
  type MapStyle,
  type MapStyleLayer,
  type MapStyleSource,
  PUBLIC_LAND_LAYERS,
  RED_LIGHT_VEIL,
  styleGlyphs,
  stylePalette,
  TILT,
  TILT_CONTROL,
  TILT_HIDDEN_LAYERS,
} from './mapStyleKit';

export { FOREST_PARK_CLASSES, GRAIN_SOURCE } from './mapStyleGround';

export { CONTOUR_LABEL_ZOOM, PUBLIC_LAND_COLOR } from './mapStyleOverlays';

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
  const veil = veilLayers(palette);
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

/** Red light's veil (none in other palettes). */
function veilLayers(palette: BasemapPalette): MapStyleLayer[] {
  if (!palette.veil) return [];
  return [
    {
      id: RED_LIGHT_VEIL,
      type: 'background',
      paint: {
        'background-color': palette.veil.veil,
        'background-opacity': palette.veil.veilOpacity,
      },
    },
  ];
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
