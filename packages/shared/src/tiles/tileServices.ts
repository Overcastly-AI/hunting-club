// The map's tile services (maps.ts): USGS basemaps, the Tilezen elevation tiles, the OpenFreeMap
// vector tiles and our own archives, their credits, and the tile and map sizes.

import { CONTOUR_ARCHIVE_URL, CONTOURS } from '../map/contours';
import { PUBLIC_LAND, PUBLIC_LAND_ARCHIVE_URL } from '../map/publicLand';

/**
 * Free basemaps from USGS The National Map (public domain), confirmed
 * 2026-11-26 against each service's `?f=json`:
 * - Cached Web Mercator (wkid 3857) services, 256 px JPEG tiles, `/tile/{z}/{y}/{x}`.
 * - The cache's coarsest scale (maxScale 9027.98) is tile level 16; deeper
 *   levels are not cached (404), so we cap there and let the map overzoom.
 * - USGSImageryTopo no longer exists (404), so aerial is USGSImageryOnly.
 */
const USGS_BASEMAP_ROOT = 'https://basemap.nationalmap.gov/arcgis/rest/services';

/**
 * The host the USGS basemaps and cached overlays come from. The web admin's Content-Security-Policy
 * allows every tile origin of the layer catalog (MAP_TILE_ORIGINS in mapLayers.ts), this one too.
 */
export const USGS_BASEMAP_ORIGIN = new URL(USGS_BASEMAP_ROOT).origin;

/** Deepest cached USGS tile level. */
export const USGS_MAX_TILE_ZOOM = 16;

/** USGS tiles are 256 px. MapLibre zoom is 512 px based, so map zoom = tile zoom - 1. */
export const USGS_TILE_SIZE = 256;

/** MapLibre's zoom is 512 px based: the world is this many px wide at map zoom 0. */
export const MAP_TILE_SIZE = 512;

/** The world's width in screen px at a MapLibre (512 px based) zoom. */
export const mapWorldSize = (zoom: number) => MAP_TILE_SIZE * 2 ** zoom;

/** MapLibre's deepest zoom. */
export const MAP_MAX_ZOOM = 24;

/** Tile zoom = map zoom + this. */
export const TILE_ZOOM_OFFSET = Math.log2(MAP_TILE_SIZE / USGS_TILE_SIZE);

/**
 * The MapLibre zoom Find me (and Use my location) flies to, on the app's maps and the web's: a
 * few fields across, close enough to see which side of the line you are on (UI review
 * 2026-12-09).
 */
export const FIND_ME_ZOOM = 15;

export type BasemapId = 'topo' | 'aerial';

/**
 * The tiles MapLibre draws the styles from itself: elevation (shading), vector map data and our
 * pre-built contours and public land.
 */
export const STYLE_TILE_IDS = ['dem', 'vectors', 'contours', 'publicLand'] as const;

export type StyleTilesId = (typeof STYLE_TILE_IDS)[number];

/** Any tile service the map reads: a USGS basemap, the elevation, the vectors or our archives. */
export type TileServiceId = BasemapId | StyleTilesId;

/** One tile service: where its tiles come from, what they hold, its credit and its size. */
export type TileService = {
  id: TileServiceId;
  /** Word label (the layer switcher, a downloaded area's name). */
  label: string;
  /** Stored as a map pack's or a downloaded area's `source`, and the map style's source id. */
  source: string;
  /** Images, elevation encoded as images (Terrarium), or vector tiles. */
  format: 'raster' | 'raster-dem' | 'vector';
  /**
   * Images and elevation: the tile URL template, `{z}/{y}/{x}` (ArcGIS order: row before column)
   * for a cached USGS service, `{z}/{x}/{y}` for the elevation; `fillTileUrl` fills either.
   * Vectors: the TileJSON, which names the current build's tiles. An archive: the PMTiles file,
   * read by range (`pmtiles://` before it in a style).
   */
  tileUrl: string;
  /**
   * Vectors: a tile template that names no build, which the phone reads instead of the TileJSON.
   * MapLibre Native keys saved tiles by their template and refreshes a saved TileJSON when it has
   * signal, so a TileJSON naming a newer weekly build would leave a saved area's tiles (keyed by
   * the old build) unread: blank with no signal. Under one fixed template a refresh updates the
   * saved tiles in place. The web reads the TileJSON through the tile host.
   */
  stableTileUrl?: string;
  /** The tiles' size in px: 256 for images and elevation, 512 for vectors. */
  tileSize: 256 | 512;
  /**
   * `cached`: a tile pyramid, saved on the phone with a download. `archive`: one PMTiles file of
   * ours on the tile host (tileOrigin.ts HostedArchive), read by range: live only on a phone's
   * own downloads (MapLibre Native's offline packs save tile URLs, not range reads), and cut into
   * each club's map pack instead (`hostedArchivePackKey`).
   */
  kind: 'cached' | 'archive';
  /** The tile zooms it serves; the map overzooms past the deepest and shows nothing above the first. */
  minTileZoom: number;
  maxTileZoom: number;
  /** Who it is credited to on the map, each once however many services they make (MAP_CREDITS). */
  credits: readonly CreditId[];
  /** The service's own copyrightText, shown in full from the layers panel. */
  attribution: string;
  /**
   * Average bytes per tile used for download size estimates, rounded up from tiles measured in
   * farmland (Wisconsin) and steep timber (West Virginia), so estimates err high.
   */
  averageTileBytes: number;
};

export type Basemap = TileService & { id: BasemapId };

/**
 * OpenFreeMap's planet: its TileJSON, and under it each weekly build's tiles and `latest`, its
 * documented alias for the current build (a build no longer served is served as the current one).
 */
const OPENFREEMAP_PLANET = 'https://tiles.openfreemap.org/planet';

const usgsTiles = (service: string) => `${USGS_BASEMAP_ROOT}/${service}/MapServer/tile/{z}/{y}/{x}`;

/** A cached USGS service on the basemap host: tile levels 0 to 16, 256 px images. */
const usgsCached = {
  format: 'raster',
  tileSize: USGS_TILE_SIZE,
  kind: 'cached',
  minTileZoom: 0,
  maxTileZoom: USGS_MAX_TILE_ZOOM,
} as const;

/**
 * Who the map's data is credited to (the footer line and the Map data line), each once whatever
 * it makes: `full` where the line has room, `short` on a narrow map (null: left to the full
 * list one tap away, as the source allows). The one source of every credit's words, for the
 * app's footer, the web's and MapLibre's own source attributions (mapCredit.ts builds the line).
 */
export const CREDIT_IDS = ['usda', 'usgs', 'padus', 'tilezen', 'openfreemap'] as const;

export type CreditId = (typeof CREDIT_IDS)[number];

export type MapCreditWords = { short: string | null; full: string };

export const MAP_CREDITS: Record<CreditId, MapCreditWords> = {
  usda: { short: null, full: 'USDA' },
  usgs: { short: 'USGS', full: 'USGS The National Map' },
  padus: { short: 'PAD-US', full: 'USGS PAD-US' },
  // The Tilezen list is long; it is in full under Map data (`attribution`).
  tilezen: { short: null, full: 'Tilezen' },
  // OpenMapTiles' CC-BY terms ask for "© OpenMapTiles © OpenStreetMap contributors" on the map.
  openfreemap: {
    short: '© OpenMapTiles © OSM contributors',
    full: 'OpenFreeMap © OpenMapTiles © OpenStreetMap',
  },
};

/** A service's credit in full, one line (MapLibre's source attribution, a pack's). */
export const serviceCredit = (service: Pick<TileService, 'credits'>): string =>
  service.credits.map((id) => MAP_CREDITS[id].full).join(', ');

export const BASEMAPS: Record<BasemapId, Basemap> = {
  topo: {
    id: 'topo',
    label: 'Topo',
    source: 'usgs-topo',
    tileUrl: usgsTiles('USGSTopo'),
    ...usgsCached,
    credits: ['usgs'],
    attribution:
      'USGS The National Map: National Boundaries Dataset, 3DEP Elevation Program, Geographic Names Information System, National Hydrography Dataset, National Land Cover Database, National Structures Dataset, and National Transportation Dataset; USGS Global Ecosystems; U.S. Census Bureau TIGER/Line data; USFS Road data; Natural Earth Data; U.S. Department of State HIU; NOAA National Centers for Environmental Information.',
    averageTileBytes: 32_000,
  },
  aerial: {
    id: 'aerial',
    label: 'Aerial',
    source: 'usgs-imagery',
    tileUrl: usgsTiles('USGSImageryOnly'),
    ...usgsCached,
    credits: ['usda', 'usgs'],
    attribution: 'USDA, USGS The National Map: Orthoimagery.',
    averageTileBytes: 40_000,
  },
};

export const BASEMAP_IDS = Object.keys(BASEMAPS) as BasemapId[];

/**
 * The Tilezen elevation tiles' required credit, in full (their attribution list, as published
 * with the AWS Terrain Tiles open data set).
 */
const TILEZEN_ATTRIBUTION =
  'Terrain tiles: Mapzen, Tilezen and the AWS Open Data Terrain Tiles. ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736; Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017; Austria terrain data © offene Daten Österreichs, Digitales Geländemodell (DGM) Österreich; Canada terrain data contains information licensed under the Open Government Licence, Canada; Europe terrain data produced using Copernicus data and information funded by the European Union, EU-DEM layers; Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration; Mexico terrain data source: INEGI, Continental relief, 2016; New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved); Norway terrain data © Kartverket; United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved; United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.';

/**
 * The tiles the styles are drawn from by MapLibre itself, free and keyless (the UI Director's
 * MapLibre brief, 2026-12-05; confirmed 2026-12-06): read straight from their hosts by free users
 * too (owner decision D4 is still open on a mirror of ours), and saved on the phone with a download.
 * - Elevation: the AWS Terrain Tiles (Tilezen) Terrarium PNGs, 256 px, to tile level 15; the
 *   map reads to 14 (about 10 m of US 3DEP per pixel) and overzooms past it.
 * - Vectors: OpenFreeMap's planet (the OpenMapTiles schema), 512 px tiles to level 14, and its
 *   glyphs (STYLE_GLYPHS in mapStyle.ts).
 * - Our own archives on the tile host (live only, cut into club packs): the contours
 *   (contours.ts) and PAD-US public land (publicLand.ts).
 */
export const STYLE_TILES: Record<StyleTilesId, TileService & { id: StyleTilesId }> = {
  dem: {
    id: 'dem',
    label: 'Elevation',
    source: 'tilezen-terrarium',
    format: 'raster-dem',
    tileUrl: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
    tileSize: 256,
    kind: 'cached',
    minTileZoom: 0,
    maxTileZoom: 14,
    credits: ['tilezen'],
    attribution: TILEZEN_ATTRIBUTION,
    // Measured 2026-12-06 over Cheaha, Alabama: 112 to 133 KB a tile from level 12 to 14.
    averageTileBytes: 130_000,
  },
  vectors: {
    id: 'vectors',
    label: 'Roads, water and names',
    source: 'openfreemap',
    format: 'vector',
    tileUrl: OPENFREEMAP_PLANET,
    stableTileUrl: `${OPENFREEMAP_PLANET}/latest/{z}/{x}/{y}.pbf`,
    tileSize: 512,
    kind: 'cached',
    minTileZoom: 0,
    maxTileZoom: 14,
    credits: ['openfreemap'],
    attribution:
      'OpenFreeMap © OpenMapTiles. Data from OpenStreetMap, © OpenStreetMap contributors, available under the Open Database License (ODbL).',
    // Measured 2026-12-06 over Cheaha, Alabama: 8 to 11 KB a tile from level 12 to 14 (36 KB at 10).
    averageTileBytes: 16_000,
  },
  contours: {
    id: 'contours',
    label: 'Contours',
    source: 'contours',
    format: 'vector',
    tileUrl: CONTOUR_ARCHIVE_URL,
    tileSize: 512,
    kind: 'archive',
    minTileZoom: CONTOURS.minTileZoom,
    maxTileZoom: CONTOURS.maxTileZoom,
    credits: ['tilezen'],
    attribution: CONTOURS.attribution,
    // Measured 2026-12-06 over Cheaha, Alabama (the build's verify): 20 to 60 KB a tile at 14.
    averageTileBytes: 40_000,
  },
  publicLand: {
    id: 'publicLand',
    label: 'Public land',
    source: 'public-land',
    format: 'vector',
    tileUrl: PUBLIC_LAND_ARCHIVE_URL,
    tileSize: 512,
    kind: 'archive',
    minTileZoom: PUBLIC_LAND.minTileZoom,
    maxTileZoom: PUBLIC_LAND.maxTileZoom,
    credits: ['padus'],
    attribution: PUBLIC_LAND.attribution,
    // Measured 2026-12-06: Alabama's build is 4.5 MB in 4,759 tiles, under 1 KB a tile.
    averageTileBytes: 2_000,
  },
};

/** Every tile service by id: the basemaps and the style's own tiles. */
export const TILE_SERVICES: Record<TileServiceId, TileService> = {
  ...BASEMAPS,
  ...STYLE_TILES,
};

/**
 * The USGS raster overlays the map no longer draws (the MapLibre styles, 2026-12-06): a phone's
 * saved rows of them stay, named here, until the hunter deletes them.
 */
export const RETIRED_SOURCES: Readonly<Record<string, string>> = {
  'usgs-hillshade': 'Hillshade (USGS)',
  'usgs-hydro': 'Water (USGS)',
};

/** A saved area's or a pack's source in words: its service's label, else its retired name. */
export const sourceLabel = (source: string): string =>
  tileServiceBySource(source)?.label ?? RETIRED_SOURCES[source] ?? source;

export function basemapBySource(source: string): Basemap | undefined {
  return Object.values(BASEMAPS).find((basemap) => basemap.source === source);
}

/** A tile service by its stored `source` (a downloaded area may be a basemap or an overlay). */
export function tileServiceBySource(source: string): TileService | undefined {
  return Object.values(TILE_SERVICES).find((service) => service.source === source);
}
