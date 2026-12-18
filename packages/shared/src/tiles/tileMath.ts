// Slippy-map tile maths (maps.ts): Web Mercator, distances, and the tiles that cover bounds at
// each zoom.

import {
  MAP_TILE_SIZE,
  TILE_SERVICES,
  type TileServiceId,
  USGS_MAX_TILE_ZOOM,
  USGS_TILE_SIZE,
} from './tileServices';

/** Half the Web Mercator world's width, in metres: x and y run from minus this to this. */
const MERCATOR_HALF_WORLD = Math.PI * 6_378_137;

/** A tile's box in Web Mercator metres, [minX, minY, maxX, maxY] (the contour build's grid). */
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

/** A tile template filled for one tile (tile zoom, column, row). */
export function fillTileUrl(template: string, z: number, x: number, y: number): string {
  return template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
}

/** The URL of one tile of a service (tile zoom, column, row). */
export function tileUrl(service: TileServiceId, z: number, x: number, y: number): string {
  return fillTileUrl(TILE_SERVICES[service].tileUrl, z, x, y);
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

/** Degrees to radians: multiply by it (divide to go back). */
export const RADIANS_PER_DEGREE = Math.PI / 180;

/** Great-circle distance in metres. */
export function distanceMeters(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const phi1 = a.lat * RADIANS_PER_DEGREE;
  const phi2 = b.lat * RADIANS_PER_DEGREE;
  const dPhi = (b.lat - a.lat) * RADIANS_PER_DEGREE;
  const dLambda = (b.lon - a.lon) * RADIANS_PER_DEGREE;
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

/** How a tile service's tile zooms follow the map's: its tile size and deepest level. */
export type TileGrid = { tileSize: number; maxTileZoom: number };

/** The USGS basemaps' grid: 256 px tiles to level 16 (club packs, phone downloads). */
const USGS_GRID: TileGrid = { tileSize: USGS_TILE_SIZE, maxTileZoom: USGS_MAX_TILE_ZOOM };

/**
 * The tile zoom a MAP zoom reads on a service's grid (USGS's unless given): a level deeper for
 * 256 px tiles, never past the grid's deepest. A club pack's `minZoom` and `maxZoom` are map
 * zooms; its archive holds these tile zooms, and its style source's `minzoom` and `maxzoom` are
 * these (MapLibre's source zooms are tile zooms).
 */
export const tileZoomOf = (mapZoom: number, grid: TileGrid = USGS_GRID): number =>
  Math.min(grid.maxTileZoom, mapZoom + Math.log2(MAP_TILE_SIZE / grid.tileSize));

/** The tile ranges (per tile zoom) covering bounds over a MAP-zoom range, on a service's grid. */
export function tileRanges(
  bounds: Readonly<Bounds>,
  minZoom: number,
  maxZoom: number,
  grid: TileGrid = USGS_GRID,
): TileRange[] {
  const ranges = new Map<number, TileRange>();
  for (let mapZoom = minZoom; mapZoom <= maxZoom; mapZoom++) {
    const z = tileZoomOf(mapZoom, grid);
    ranges.set(z, tileRangeAt(bounds, z));
  }
  return [...ranges.values()];
}

/** Number of tiles covering bounds over a map-zoom range (USGS's grid unless given). */
export function countTiles(
  bounds: Readonly<Bounds>,
  minZoom: number,
  maxZoom: number,
  grid?: TileGrid,
): number {
  return tileRanges(bounds, minZoom, maxZoom, grid).reduce((sum, r) => sum + rangeTileCount(r), 0);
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
