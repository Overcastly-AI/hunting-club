import {
  BASEMAPS,
  DOWNLOAD_LIMITS,
  EARTH_CIRCUMFERENCE_METRES,
  fillTileUrl,
  RETIRED_SOURCES,
  sourceLabel,
  STYLE_TILES,
  TILE_SERVICES,
  tileMercatorBox,
  tileServiceBySource,
  USGS_MAX_TILE_ZOOM,
  mercatorXY,
  countTiles,
  estimatePack,
  rangeTileCount,
  tileBounds,
  tileRangeAt,
  tileUrl,
  tileXY,
  tilesInBounds,
  tileZoomOf,
} from '../maps';
import { PUBLIC_LAND, PUBLIC_LAND_ARCHIVE_URL } from '../../map/publicLand';

import { SMALL } from '../../testing/mapsFixtures';

describe('shared map maths', () => {
  it('fills the USGS template with y before x', () => {
    expect(tileUrl('topo', 12, 1000, 1500)).toMatch(/\/tile\/12\/1500\/1000$/);
    expect(tileUrl('aerial', 12, 1000, 1500)).toBe(
      'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/12/1500/1000',
    );
    // The elevation tiles are x before y, as the slippy-map convention has it.
    expect(tileUrl('dem', 12, 1000, 1500)).toBe(
      'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/1000/1500.png',
    );
  });

  it('boxes a tile in Web Mercator metres', () => {
    const half = EARTH_CIRCUMFERENCE_METRES / 2;
    expect(tileMercatorBox(0, 0, 0)).toEqual([-half, -half, half, half]);
    // Zoom 1: the north-west quarter, then the south-east one.
    expect(tileMercatorBox(1, 0, 0)).toEqual([-half, 0, 0, half]);
    expect(tileMercatorBox(1, 1, 1)).toEqual([0, -half, half, 0]);
    // A deep tile: as wide as the world over 2^z, and it holds the point tileXY put in it.
    const [lon, lat] = [-91.5, 44.6];
    const { x, y } = tileXY(lon, lat, 16);
    const [minX, minY, maxX, maxY] = tileMercatorBox(16, x, y);
    expect(maxX - minX).toBeCloseTo(EARTH_CIRCUMFERENCE_METRES / 2 ** 16, 6);
    expect(maxY - minY).toBeCloseTo(maxX - minX, 6);
    const [wx, wy] = mercatorXY(lon, lat);
    const [mx, my] = [wx * 2 * half - half, half - wy * 2 * half];
    expect(mx).toBeGreaterThanOrEqual(minX);
    expect(mx).toBeLessThan(maxX);
    expect(my).toBeGreaterThan(minY);
    expect(my).toBeLessThanOrEqual(maxY);
  });

  it('fills a tile template, and leaves other text alone', () => {
    expect(fillTileUrl('https://h/{z}/{x}/{y}.png?k={z}', 3, 4, 5)).toBe(
      'https://h/3/4/5.png?k={z}',
    );
  });
});

describe('shared map maths', () => {
  it('reads public land as an archive of ours: vector tiles on the tile host, live only', () => {
    expect(STYLE_TILES.publicLand).toMatchObject({
      kind: 'archive',
      format: 'vector',
      tileSize: 512,
      tileUrl: PUBLIC_LAND_ARCHIVE_URL,
      minTileZoom: PUBLIC_LAND.minTileZoom,
      maxTileZoom: PUBLIC_LAND.maxTileZoom,
      credits: ['padus'],
    });
    // No service reads the USGS exports any more (edits.nationalmap.gov failed CORS).
    for (const service of Object.values(TILE_SERVICES))
      expect(service.tileUrl).not.toMatch(/nationalmap\.gov.*\/export|bbox-epsg-3857/);
  });

  it('saves the USGS basemaps, the elevation and the vectors; every source is its own', () => {
    for (const service of Object.values(TILE_SERVICES)) {
      expect(tileServiceBySource(service.source)).toBe(service);
      expect(service.averageTileBytes).toBeGreaterThan(0);
    }
    for (const basemap of Object.values(BASEMAPS)) {
      expect(basemap.tileUrl).toMatch(/\/MapServer\/tile\/\{z\}\/\{y\}\/\{x\}$/);
      expect(basemap).toMatchObject({ minTileZoom: 0, maxTileZoom: USGS_MAX_TILE_ZOOM });
    }
    expect(STYLE_TILES.dem).toMatchObject({ format: 'raster-dem', tileSize: 256, maxTileZoom: 14 });
    // OpenFreeMap's TileJSON names the week's build; its 512 px tiles stop at level 14.
    expect(STYLE_TILES.vectors).toMatchObject({
      format: 'vector',
      tileUrl: 'https://tiles.openfreemap.org/planet',
      tileSize: 512,
      maxTileZoom: 14,
    });
    expect(
      Object.values(TILE_SERVICES)
        .filter((s) => s.kind === 'cached')
        .map((s) => s.id),
    ).toEqual(['topo', 'aerial', 'dem', 'vectors']);
    expect(new Set(Object.values(TILE_SERVICES).map((s) => s.source)).size).toBe(
      Object.keys(TILE_SERVICES).length,
    );
    expect(tileServiceBySource('usgs-nope')).toBeUndefined();
  });
});

describe('shared map maths', () => {
  it('names a saved area of a retired USGS overlay, and any other source as it is', () => {
    expect(sourceLabel(BASEMAPS.aerial.source)).toBe('Aerial');
    expect(sourceLabel('usgs-hillshade')).toBe(RETIRED_SOURCES['usgs-hillshade']);
    expect(sourceLabel('usgs-nope')).toBe('usgs-nope');
  });

  it('enumerates exactly the tiles it counts', () => {
    const tiles = [...tilesInBounds(SMALL, 10, 14)];
    expect(tiles).toHaveLength(countTiles(SMALL, 10, 14));
    expect(new Set(tiles.map((t) => `${t.z}/${t.x}/${t.y}`)).size).toBe(tiles.length);
  });

  it('reads a map zoom at the tile zoom a level deeper on 256 px tiles, never past the deepest', () => {
    expect(tileZoomOf(15)).toBe(16);
    expect(tileZoomOf(DOWNLOAD_LIMITS.maxZoom)).toBe(USGS_MAX_TILE_ZOOM);
    expect(tileZoomOf(16)).toBe(USGS_MAX_TILE_ZOOM);
    expect(tileZoomOf(12, STYLE_TILES.vectors)).toBe(12);
    expect(tileZoomOf(15, STYLE_TILES.dem)).toBe(STYLE_TILES.dem.maxTileZoom);
    // A pack's tiles are at exactly these zooms (the builder writes tilesInBounds).
    const zooms = new Set([...tilesInBounds(SMALL, 10, 15)].map((t) => t.z));
    expect([...zooms].sort((a, b) => a - b)).toEqual([11, 12, 13, 14, 15, 16]);
    expect(Math.min(...zooms)).toBe(tileZoomOf(10));
    expect(Math.max(...zooms)).toBe(tileZoomOf(15));
  });

  it('bounds a tile exactly where tileXY puts a point, and covers bounds with whole tiles', () => {
    const [west, south, east, north] = tileBounds(16, 16_000, 24_000);
    expect(west).toBeLessThan(east);
    expect(south).toBeLessThan(north);
    // A point just inside each corner is in that tile.
    for (const [lon, lat] of [
      [west + 1e-9, north - 1e-9],
      [east - 1e-9, south + 1e-9],
    ] as const) {
      expect(tileXY(lon, lat, 16)).toEqual({ x: 16_000, y: 24_000 });
    }
    const range = tileRangeAt(SMALL, 15);
    const first = tileBounds(15, range.minX, range.minY);
    const last = tileBounds(15, range.maxX, range.maxY);
    expect(first[0]).toBeLessThanOrEqual(SMALL[0]);
    expect(first[3]).toBeGreaterThanOrEqual(SMALL[3]);
    expect(last[2]).toBeGreaterThanOrEqual(SMALL[2]);
    expect(last[1]).toBeLessThanOrEqual(SMALL[1]);
    expect(rangeTileCount(range)).toBe(countTiles(SMALL, 14, 14));
  });
});

describe('shared map maths', () => {
  it("counts each service's tiles on its own grid: 512 px  the elevation stops at 14", () => {
    const usgs = countTiles(SMALL, DOWNLOAD_LIMITS.minZoom, DOWNLOAD_LIMITS.maxZoom);
    const vectors = estimatePack(
      SMALL,
      DOWNLOAD_LIMITS.minZoom,
      DOWNLOAD_LIMITS.maxZoom,
      'vectors',
    );
    const dem = estimatePack(SMALL, DOWNLOAD_LIMITS.minZoom, DOWNLOAD_LIMITS.maxZoom, 'dem');
    expect(dem.tiles).toBeLessThan(usgs);
    expect(vectors.tiles).toBe(
      countTiles(SMALL, DOWNLOAD_LIMITS.minZoom, DOWNLOAD_LIMITS.maxZoom, STYLE_TILES.vectors),
    );
    expect(dem.bytes).toBe(dem.tiles * STYLE_TILES.dem.averageTileBytes);
  });

  it('estimates a pack against the shared caps', () => {
    const small = estimatePack(SMALL, DOWNLOAD_LIMITS.minZoom, DOWNLOAD_LIMITS.maxZoom, 'topo');
    expect(small.overLimit).toBeNull();
    expect(small.bytes).toBe(small.tiles * BASEMAPS.topo.averageTileBytes);
    const huge = estimatePack([-100, 30, -80, 45], 8, 15, 'aerial');
    expect(huge.overLimit).toBe('tiles');
  });
});
