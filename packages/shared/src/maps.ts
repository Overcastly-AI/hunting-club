// USGS basemaps and slippy-map tile maths: the single source for the app's live map
// and downloads, and for the club map-pack builder Lambda.

import { rgbChannels } from '@huntclub/design/contrast';
import { PUBLIC_LAND_CLASSES, publicLand, type PublicLandClass } from '@huntclub/design/publicLand';

import { WEB_DOMAINS } from './app';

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
 * USGS The National Map's dynamic map services (contours, transportation): no tile cache, so each
 * tile is an `export` of its Web Mercator box, drawn by the server as a transparent PNG.
 */
const USGS_CARTO_ROOT = 'https://carto.nationalmap.gov/arcgis/rest/services';

/**
 * USGS's Protected Areas Database (PAD-US) map service: a dynamic export too, on its own host
 * (confirmed 2026-12-05 against its `?f=json`: one layer, PADUS4_0_FeeManagers, no cache).
 */
const USGS_PADUS_ROOT = 'https://edits.nationalmap.gov/arcgis/rest/services/PAD-US';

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

export type BasemapId = 'topo' | 'aerial';

/**
 * The transparent overlays drawn over a basemap, by the tile service each comes from, in the
 * order they draw, bottom first: public land's solid fills lowest, so the shading, water,
 * contours and roads read over them, and the place names and boundaries on top of everything.
 */
export const OVERLAY_TILE_IDS = [
  'publicLand',
  'hillshade',
  'water',
  'contours',
  'roads',
  'labels',
] as const;
export type OverlayTilesId = (typeof OVERLAY_TILE_IDS)[number];

/** Any raster tile service the map draws: a basemap or an overlay. */
export type TileServiceId = BasemapId | OverlayTilesId;

/** One raster tile service: where its tiles come from, its credit and its size. */
export type TileService = {
  id: TileServiceId;
  /** Word label (the layer switcher, a downloaded area's name). */
  label: string;
  /** Stored as a map pack's or a downloaded area's `source`, and the map style's source id. */
  source: string;
  /**
   * The tile URL template: `{z}/{y}/{x}` (ArcGIS order: row before column) for a cached service,
   * or `{bbox-epsg-3857}` (the tile's Web Mercator box in metres, which MapLibre fills itself)
   * for a dynamic export. `fillTileUrl` fills either.
   */
  tileUrl: string;
  /** `cached`: a tile pyramid, saved on the phone with a download. `export`: drawn on request, live only. */
  kind: 'cached' | 'export';
  /** The tile zooms it serves; the map overzooms past the deepest and shows nothing above the first. */
  minTileZoom: number;
  maxTileZoom: number;
  /** Short credit always visible on the map. */
  credit: string;
  /** The service's own copyrightText, shown in full from the layers panel. */
  attribution: string;
  /**
   * Average bytes per tile used for download size estimates, rounded up from tiles measured in
   * farmland (Wisconsin) and steep timber (West Virginia), so estimates err high.
   */
  averageTileBytes: number;
};

export type Basemap = TileService & { id: BasemapId };
export type OverlayTiles = TileService & { id: OverlayTilesId };

const usgsTiles = (service: string) => `${USGS_BASEMAP_ROOT}/${service}/MapServer/tile/{z}/{y}/{x}`;

/** A cached USGS service on the basemap host: tile levels 0 to 16, 256 px. */
const usgsCached = { kind: 'cached', minTileZoom: 0, maxTileZoom: USGS_MAX_TILE_ZOOM } as const;

/**
 * How big an exported tile is drawn: twice the tile's 256 px at twice the dpi, so lines and
 * labels are as wide as on a 256 px tile and sharp on a phone's screen.
 */
export const EXPORT_TILE = { px: 2 * USGS_TILE_SIZE, dpi: 2 * 96 } as const;

/**
 * A dynamic USGS map service's `export` of one tile's Web Mercator box, as a transparent PNG
 * (`layers` picks which of its layers show, `show:<ids>`; else its own defaults; `dynamicLayers`
 * redraws them with a renderer of ours, sent as URL-encoded JSON so the template has no braces
 * but the box's).
 */
const usgsExport = (
  service: string,
  {
    layers,
    root = USGS_CARTO_ROOT,
    dynamicLayers,
  }: { layers?: readonly number[]; root?: string; dynamicLayers?: readonly object[] } = {},
) =>
  `${root}/${service}/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857` +
  `&size=${EXPORT_TILE.px},${EXPORT_TILE.px}&dpi=${EXPORT_TILE.dpi}&format=png32&transparent=true` +
  (layers ? `&layers=show:${layers.join(',')}` : '') +
  (dynamicLayers ? `&dynamicLayers=${encodeURIComponent(JSON.stringify(dynamicLayers))}` : '') +
  '&f=image';

/**
 * Public land's classes as PAD-US files them: the manager types (its layer 0's `Mang_Type`
 * domain, read 2026-12-05) each class draws, and the class's name in the legend. Anything not
 * listed (joint, unknown, and any type PAD-US adds later) is `other`, the renderer's default.
 */
export const PUBLIC_LAND_MANAGERS: Record<
  PublicLandClass,
  { label: string; managerTypes: readonly string[] }
> = {
  federal: { label: 'Federal', managerTypes: ['FED'] },
  state: { label: 'State or territory', managerTypes: ['STAT', 'TERR'] },
  local: { label: 'County, city or district', managerTypes: ['LOC', 'DIST'] },
  tribal: { label: 'Tribal', managerTypes: ['TRIB'] },
  conservation: { label: 'Conservation group or private', managerTypes: ['NGO', 'PVT'] },
  other: { label: 'Joint, other or unknown', managerTypes: [] },
};

/** An ArcGIS colour: 0 to 255 red, green, blue and alpha. */
const arcgisColor = (hex: string, alpha: number) => [
  ...rgbChannels(hex).map((v) => Math.round(v * 255)),
  Math.round(alpha * 255),
];

/** An exported tile's px per screen px: a 512 px tile drawn into a 256 px slot. */
const EXPORT_SCALE = EXPORT_TILE.px / USGS_TILE_SIZE;
/** Points (1/72 in) the export draws `px` screen px as, at its dpi. */
const exportPoints = (px: number) => (px * EXPORT_SCALE * 72) / EXPORT_TILE.dpi;

/** One class's fill: its colour at the fill opacity, edged in the whole colour. */
const publicLandSymbol = (id: PublicLandClass) => {
  const color = publicLand.colors[id];
  return {
    type: 'esriSFS',
    style: 'esriSFSSolid',
    color: arcgisColor(color, publicLand.fillOpacity),
    outline: {
      type: 'esriSLS',
      style: 'esriSLSSolid',
      color: arcgisColor(color, 1),
      width: exportPoints(publicLand.edgeWidth),
    },
  };
};

/**
 * The renderer the PAD-US export draws public land with (`dynamicLayers`, its layer 0 by manager
 * type): our six classes in our palette (@huntclub/design publicLand), in place of the service's
 * twenty colours. The legend's stops come from the same classes (mapLayers.ts).
 */
export const PUBLIC_LAND_DYNAMIC_LAYERS = [
  {
    id: 0,
    source: { type: 'mapLayer', mapLayerId: 0 },
    drawingInfo: {
      renderer: {
        type: 'uniqueValue',
        field1: 'Mang_Type',
        defaultSymbol: publicLandSymbol('other'),
        uniqueValueInfos: PUBLIC_LAND_CLASSES.flatMap((id) =>
          PUBLIC_LAND_MANAGERS[id].managerTypes.map((value) => ({
            value,
            symbol: publicLandSymbol(id),
          })),
        ),
      },
    },
  },
] as const;

const USGS_CREDIT = 'USGS The National Map';

export const BASEMAPS: Record<BasemapId, Basemap> = {
  topo: {
    id: 'topo',
    label: 'Topo',
    source: 'usgs-topo',
    tileUrl: usgsTiles('USGSTopo'),
    ...usgsCached,
    credit: USGS_CREDIT,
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
    credit: 'USDA, USGS The National Map',
    attribution: 'USDA, USGS The National Map: Orthoimagery.',
    averageTileBytes: 40_000,
  },
};

export const BASEMAP_IDS = Object.keys(BASEMAPS) as BasemapId[];

/**
 * The transportation service's layers a hunter wants (confirmed 2026-12-05 against its
 * `?f=json`): roads at every scale, local and 4WD roads, trails and national trails, with their
 * names and Forest Service road numbers. Ferries, rail and closed roads are left out.
 */
const ROADS_AND_TRAILS_LAYERS = [
  2, 3, 5, 8, 9, 11, 15, 16, 17, 18, 20, 21, 22, 24, 27, 28, 29, 30, 31, 32, 33, 34, 35, 37,
] as const;

/**
 * The governmental units service's layers that help a hunter find their ground on the aerial
 * (confirmed 2026-12-05 against its `?f=json` and by drawing tiles over USGSImageryOnly): state
 * and county lines (21, 22, 23) and the names of states, counties, and incorporated and
 * unincorporated places (1 to 5). The service draws each name in dark type on a light halo.
 */
const PLACES_AND_BOUNDARIES_LAYERS = [1, 2, 3, 4, 5, 21, 22, 23] as const;

/**
 * The overlays' tile services (confirmed 2026-12-05 against each service's `?f=json`):
 * - Hillshade (USGSShadedReliefOnly) and water (USGSHydroCached) are cached like the basemaps.
 * - Contours, transportation and PAD-US have no cache: each tile is an export, live only. Below
 *   their first tile zoom a tile takes the server seconds and shows a smear, so they start there.
 */
export const OVERLAY_TILES: Record<OverlayTilesId, OverlayTiles> = {
  publicLand: {
    id: 'publicLand',
    label: 'Public land',
    source: 'usgs-padus',
    // PAD-US 4 fee lands, drawn by our renderer (the service supports dynamic layers, confirmed
    // 2026-12-05 against its `?f=json`, and draws them): filled by class of manager.
    tileUrl: usgsExport('PAD_US', {
      root: USGS_PADUS_ROOT,
      dynamicLayers: PUBLIC_LAND_DYNAMIC_LAYERS,
    }),
    kind: 'export',
    // A state at a time (about a second a tile, measured); wider than that is a smear of colour.
    minTileZoom: 8,
    maxTileZoom: USGS_MAX_TILE_ZOOM,
    credit: 'USGS PAD-US',
    attribution:
      'U.S. Geological Survey (USGS) Gap Analysis Project (GAP), Protected Areas Database of the United States (PAD-US) 4: U.S. Geological Survey data release.',
    // Measured 6 to 10 KB at hunting zooms in West Virginia and Wisconsin, 41 KB across Arizona.
    averageTileBytes: 12_000,
  },
  hillshade: {
    id: 'hillshade',
    label: 'Hillshade',
    source: 'usgs-hillshade',
    tileUrl: usgsTiles('USGSShadedReliefOnly'),
    ...usgsCached,
    credit: USGS_CREDIT,
    attribution:
      'USGS The National Map: 3D Elevation Program. USGS Earth Resources Observation & Science (EROS) Center: GMTED2010.',
    averageTileBytes: 14_000,
  },
  water: {
    id: 'water',
    label: 'Water',
    source: 'usgs-hydro',
    tileUrl: usgsTiles('USGSHydroCached'),
    ...usgsCached,
    credit: USGS_CREDIT,
    attribution: 'USGS The National Map: National Hydrography Dataset.',
    averageTileBytes: 6_000,
  },
  contours: {
    id: 'contours',
    label: 'Contours',
    source: 'usgs-contours',
    tileUrl: usgsExport('contours'),
    kind: 'export',
    minTileZoom: 12,
    maxTileZoom: USGS_MAX_TILE_ZOOM,
    credit: USGS_CREDIT,
    attribution: 'USGS The National Map: 3D Elevation Program.',
    averageTileBytes: 60_000,
  },
  roads: {
    id: 'roads',
    label: 'Roads and trails',
    source: 'usgs-roads',
    tileUrl: usgsExport('transportation', { layers: ROADS_AND_TRAILS_LAYERS }),
    kind: 'export',
    minTileZoom: 10,
    maxTileZoom: USGS_MAX_TILE_ZOOM,
    credit: USGS_CREDIT,
    attribution:
      'USGS The National Map: National Transportation Dataset; U.S. Census Bureau TIGER/Line; U.S. Forest Service.',
    averageTileBytes: 8_000,
  },
  labels: {
    id: 'labels',
    label: 'Places and boundaries',
    source: 'usgs-govunits',
    tileUrl: usgsExport('govunits', { layers: PLACES_AND_BOUNDARIES_LAYERS }),
    kind: 'export',
    // From a few states across (map zoom 3), so the whole south-east shows its states and cities.
    // Measured 2026-12-05 over Georgia: about 3 s a tile across several states, under 1 s from
    // county scale in.
    minTileZoom: 4,
    maxTileZoom: USGS_MAX_TILE_ZOOM,
    credit: USGS_CREDIT,
    attribution: 'USGS The National Map: National Boundaries Dataset.',
    // Measured 2026-12-05 over Georgia: 145 KB across several states, 20 to 80 KB from county scale.
    averageTileBytes: 60_000,
  },
};

/** Every tile service by id: the basemaps and the overlays. */
export const TILE_SERVICES: Record<TileServiceId, TileService> = { ...BASEMAPS, ...OVERLAY_TILES };

export function basemapBySource(source: string): Basemap | undefined {
  return Object.values(BASEMAPS).find((basemap) => basemap.source === source);
}

/** A tile service by its stored `source` (a downloaded area may be a basemap or an overlay). */
export function tileServiceBySource(source: string): TileService | undefined {
  return Object.values(TILE_SERVICES).find((service) => service.source === source);
}

/** Half the Web Mercator world's width, in metres: x and y run from minus this to this. */
const MERCATOR_HALF_WORLD = Math.PI * 6_378_137;

/**
 * A tile's box in Web Mercator metres, [minX, minY, maxX, maxY]: what MapLibre puts in a
 * `{bbox-epsg-3857}` URL, and what the web map asks an export for.
 */
export function tileMercatorBox(
  z: number,
  x: number,
  y: number,
): [minX: number, minY: number, maxX: number, maxY: number] {
  const size = (2 * MERCATOR_HALF_WORLD) / 2 ** z;
  return [
    -MERCATOR_HALF_WORLD + x * size,
    MERCATOR_HALF_WORLD - (y + 1) * size,
    -MERCATOR_HALF_WORLD + (x + 1) * size,
    MERCATOR_HALF_WORLD - y * size,
  ];
}

/** A tile template filled for one tile (tile zoom, column, row): either kind of service. */
export function fillTileUrl(template: string, z: number, x: number, y: number): string {
  return template
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y))
    .replace('{bbox-epsg-3857}', () => tileMercatorBox(z, x, y).join(','));
}

/** The URL of one tile of a service (tile zoom, column, row). */
export function tileUrl(service: TileServiceId, z: number, x: number, y: number): string {
  return fillTileUrl(TILE_SERVICES[service].tileUrl, z, x, y);
}

/** A basemap thumbnail shows its tile under the map's middle this many levels out, so it reads as that basemap. */
export const THUMB_ZOOM_OUT = 2;

/**
 * A basemap's thumbnail in the layer picker (redesign spec 6.4: 72 x 48, cropped to fill): the
 * one live USGS tile under a point, THUMB_ZOOM_OUT levels out from a TILE zoom. The app and the
 * web both show it. When it cannot load (no signal, nothing cached) they show a bundled one:
 * `@huntclub/shared/assets/basemaps/<BasemapId>.jpg`, the real USGS tile 14/5919/4025 (farmland
 * and timber in Wisconsin, public domain) of each basemap.
 */
export function thumbTileUrl(
  service: TileServiceId,
  lon: number,
  lat: number,
  tileZoom: number,
): string {
  const { minTileZoom, maxTileZoom } = TILE_SERVICES[service];
  const z = Math.max(minTileZoom, Math.min(maxTileZoom, Math.round(tileZoom) - THUMB_ZOOM_OUT));
  const { x, y } = tileXY(lon, lat, z);
  return tileUrl(service, z, x, y);
}

/** [west, south, east, north] in degrees, as MapLibre uses. */
export type Bounds = [west: number, south: number, east: number, north: number];

/** Web Mercator stops at this latitude. */
const MAX_MERCATOR_LAT = 85.05112878;

function clampLat(lat: number): number {
  return Math.min(MAX_MERCATOR_LAT, Math.max(-MAX_MERCATOR_LAT, lat));
}

/** The Earth's circumference at the equator in Web Mercator, in metres. */
export const EARTH_CIRCUMFERENCE_METRES = 2 * Math.PI * 6_378_137;

/** The Earth's mean radius in metres, for distances over the ground (great circles). */
export const EARTH_RADIUS_METRES = 6_371_008.8;

const DEG = Math.PI / 180;

/** Great-circle distance in metres. */
export function distanceMeters(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const phi1 = a.lat * DEG;
  const phi2 = b.lat * DEG;
  const dPhi = (b.lat - a.lat) * DEG;
  const dLambda = (b.lon - a.lon) * DEG;
  const h = Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return 2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * A point in Web Mercator world units: x from 0 (180° W) to 1 (180° E), y from 0 (the north
 * edge of the map) to 1 (the south edge). One tile at zoom z is 1 / 2^z of the world.
 */
export function mercatorXY(lon: number, lat: number): [x: number, y: number] {
  const phi = (clampLat(lat) * Math.PI) / 180;
  return [(lon + 180) / 360, (1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2];
}

/** The [lon, lat] of a point in Web Mercator world units (the inverse of mercatorXY). */
export function mercatorLonLat(x: number, y: number): [lon: number, lat: number] {
  return [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];
}

/** Slippy-map tile column and row containing a point at a tile zoom. */
export function tileXY(lon: number, lat: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const [wx, wy] = mercatorXY(lon, lat);
  const clamp = (v: number) => Math.min(n - 1, Math.max(0, v));
  return { x: clamp(Math.floor(wx * n)), y: clamp(Math.floor(wy * n)) };
}

/** Tile columns and rows covering bounds at one TILE zoom. */
export type TileRange = { z: number; minX: number; maxX: number; minY: number; maxY: number };

/** The tiles covering bounds at one tile zoom. */
export function tileRangeAt(bounds: Readonly<Bounds>, z: number): TileRange {
  const [west, south, east, north] = bounds;
  const topLeft = tileXY(west, north, z);
  const bottomRight = tileXY(east, south, z);
  return { z, minX: topLeft.x, maxX: bottomRight.x, minY: topLeft.y, maxY: bottomRight.y };
}

/** Number of tiles in a range. */
export const rangeTileCount = (r: TileRange) => (r.maxX - r.minX + 1) * (r.maxY - r.minY + 1);

/** The [west, south, east, north] a tile covers (the inverse of tileXY). */
export function tileBounds(z: number, x: number, y: number): Bounds {
  const n = 2 ** z;
  const [west, north] = mercatorLonLat(x / n, y / n);
  const [east, south] = mercatorLonLat((x + 1) / n, (y + 1) / n);
  return [west, south, east, north];
}

/** The USGS tile ranges (per tile zoom) covering bounds over a MAP-zoom range. */
export function tileRanges(
  bounds: Readonly<Bounds>,
  minZoom: number,
  maxZoom: number,
): TileRange[] {
  const ranges = new Map<number, TileRange>();
  for (let mapZoom = minZoom; mapZoom <= maxZoom; mapZoom++) {
    const z = Math.min(USGS_MAX_TILE_ZOOM, mapZoom + TILE_ZOOM_OFFSET);
    ranges.set(z, tileRangeAt(bounds, z));
  }
  return [...ranges.values()];
}

/** Number of USGS tiles covering bounds over a map-zoom range. */
export function countTiles(bounds: Readonly<Bounds>, minZoom: number, maxZoom: number): number {
  return tileRanges(bounds, minZoom, maxZoom).reduce((sum, r) => sum + rangeTileCount(r), 0);
}

/** Every tile (tile zoom, column, row) covering bounds over a map-zoom range. */
export function* tilesInBounds(
  bounds: Readonly<Bounds>,
  minZoom: number,
  maxZoom: number,
): Generator<{ z: number; x: number; y: number }> {
  for (const r of tileRanges(bounds, minZoom, maxZoom))
    for (let x = r.minX; x <= r.maxX; x++)
      for (let y = r.minY; y <= r.maxY; y++) yield { z: r.z, x, y };
}

/**
 * Download limits for one layer, a basemap or a cached overlay (phone downloads and club packs alike).
 * USGS publishes no bulk-download policy, so we stay modest: a hunting property,
 * not a state. Map zoom 15 reaches the deepest cached USGS level (16).
 */
export const DOWNLOAD_LIMITS = {
  minZoom: 8,
  maxZoom: USGS_MAX_TILE_ZOOM - TILE_ZOOM_OFFSET,
  maxTiles: 6_000,
  maxBytes: 150 * 1024 * 1024,
} as const;

/** S3 key prefix (and CloudFront path) of club map packs. Never pruned by web deploys. */
export const MAP_PACKS_PREFIX = 'packs/';

/**
 * How a map pack archive is stored: its media type, and cached for a year (every pack has its
 * own id, so an archive never changes under its key). The builder Lambda and the sample pack's
 * deploy both write packs this way.
 */
export const MAP_PACK_OBJECT = {
  contentType: 'application/vnd.pmtiles',
  cacheControl: 'public, max-age=31536000, immutable',
} as const;

/** Where a club's map pack archive lives: `packs/<clubId>/<packId>.pmtiles`. */
export function mapPackKey(clubId: string, packId: string): string {
  return `${MAP_PACKS_PREFIX}${clubId}/${packId}.pmtiles`;
}

/**
 * A ready club map pack's path on the environment's web domain (CloudFront serves the
 * bucket at its S3 key). The web admin reads it from its own origin with this.
 */
export function mapPackPath(pack: { s3Key: string }): string {
  return `/${pack.s3Key}`;
}

/** Where a phone downloads a ready club map pack: the web domain plus mapPackPath. */
export function mapPackUrl(env: keyof typeof WEB_DOMAINS, pack: { s3Key: string }): string {
  return `https://${WEB_DOMAINS[env]}${mapPackPath(pack)}`;
}

/** A ring of [lon, lat] points. */
export type Ring = [lon: number, lat: number][];

/**
 * Every ring of a GeoJSON Polygon or MultiPolygon (outer rings and holes), as [lon, lat]
 * points; anything that is not a position is skipped, so a malformed polygon gives fewer
 * rings, never a crash.
 */
export function polygonRings(polygon: { coordinates: unknown }): Ring[] {
  const rings: Ring[] = [];
  const isPosition = (value: unknown): value is [number, number] =>
    Array.isArray(value) && typeof value[0] === 'number' && typeof value[1] === 'number';
  const walk = (value: unknown) => {
    if (!Array.isArray(value)) return;
    if (value.length > 0 && value.every(isPosition)) {
      rings.push(value.map(([lon, lat]) => [lon, lat]));
    } else value.forEach(walk);
  };
  walk(polygon.coordinates);
  return rings;
}

/**
 * Where a polygon's name goes: the middle of its north edge (the map sets it just inside, by
 * `mapChrome.labels.area.drop`), so stands, usually inside an area, rarely sit on it.
 */
export function ringsLabelPoint(rings: readonly Ring[]): [lon: number, lat: number] | null {
  const points = rings[0];
  if (!points || points.length === 0) return null;
  const lons = points.map((p) => p[0]);
  const north = Math.max(...points.map((p) => p[1]));
  return [(Math.min(...lons) + Math.max(...lons)) / 2, north];
}

/** Bounding box of a GeoJSON Polygon or MultiPolygon (a club's property line). */
export function polygonBounds(polygon: { coordinates: unknown }): Bounds {
  const points = polygonRings(polygon).flat();
  if (points.length === 0) throw new Error('polygon has no coordinates');
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

/** How politely the map-pack builder fetches USGS tiles (no published bulk policy). */
export const TILE_FETCH_POLICY = {
  /** Requests in flight at once. */
  concurrency: 4,
  /** At most this many requests start per second. */
  perSecond: 8,
  /** Retries for 429, 5xx and network errors, with doubling backoff. */
  retries: 3,
  backoffMs: 500,
} as const;

/** Lambda's maximum run time; the builder uses all of it. */
const BUILD_TIMEOUT_SECONDS = 900;

/** The map-pack builder Lambda's time budget. */
export const MAP_PACK_BUILD = {
  timeoutSeconds: BUILD_TIMEOUT_SECONDS,
  /**
   * Left over after fetching at the full rate: USGS latency, retries and backoff,
   * writing the archive and uploading it. A build that would not fit is refused.
   */
  marginSeconds: 300,
  /** A pending build blocks the next one for this long, even if its Lambda died. */
  lockSeconds: BUILD_TIMEOUT_SECONDS + 60,
} as const;

/**
 * Caps for a club map pack: the phone-download caps, with the tile count derived from
 * the fetch rate and the builder's time budget so every accepted pack can finish.
 */
export const MAP_PACK_LIMITS = {
  ...DOWNLOAD_LIMITS,
  maxTiles: Math.min(
    DOWNLOAD_LIMITS.maxTiles,
    TILE_FETCH_POLICY.perSecond * (MAP_PACK_BUILD.timeoutSeconds - MAP_PACK_BUILD.marginSeconds),
  ),
} as const;

export type DownloadLimits = { readonly maxTiles: number; readonly maxBytes: number };

/** Size check for one layer (a basemap, or a cached overlay) over bounds and a map-zoom range. */
export function estimatePack(
  bounds: Readonly<Bounds>,
  minZoom: number,
  maxZoom: number,
  service: TileServiceId,
  limits: DownloadLimits = DOWNLOAD_LIMITS,
): { tiles: number; bytes: number; overLimit: 'tiles' | 'bytes' | null } {
  const tiles = countTiles(bounds, minZoom, maxZoom);
  const bytes = tiles * TILE_SERVICES[service].averageTileBytes;
  const overLimit = tiles > limits.maxTiles ? 'tiles' : bytes > limits.maxBytes ? 'bytes' : null;
  return { tiles, bytes, overLimit };
}

/**
 * The size check for a club map pack of a property line, with MAP_PACK_LIMITS: one rule
 * for the API (which refuses over-limit packs) and the web admin (which says so first).
 */
export function estimateClubPack(
  boundary: { coordinates: unknown },
  request: { basemap: BasemapId; minZoom?: number; maxZoom?: number },
): ReturnType<typeof estimatePack> & { bounds: Bounds } {
  const bounds = polygonBounds(boundary);
  const minZoom = request.minZoom ?? MAP_PACK_LIMITS.minZoom;
  const maxZoom = request.maxZoom ?? MAP_PACK_LIMITS.maxZoom;
  return { bounds, ...estimatePack(bounds, minZoom, maxZoom, request.basemap, MAP_PACK_LIMITS) };
}

/** Size such as "12 MB" or "800 KB" (downloads and map packs, app and web admin). */
export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `${Math.round(mb)} MB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
