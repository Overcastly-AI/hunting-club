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
  MAP_PACK_BUILD,
  MAP_PACK_LIMITS,
  TILE_FETCH_POLICY,
  type Bounds,
  countTiles,
  estimateClubPack,
  estimatePack,
  formatBytes,
  clubMapPacksPrefix,
  mapPackFilesPrefix,
  mapPackKey,
  mapPackPath,
  mapPackUrl,
  clubGroundBounds,
  polygonBounds,
  polygonRings,
  rangeTileCount,
  ringsLabelPoint,
  tileBounds,
  tileRangeAt,
  tileUrl,
  tileXY,
  tilesInBounds,
  tileZoomOf,
} from '../maps';
import { PUBLIC_LAND, PUBLIC_LAND_ARCHIVE_URL } from '../publicLand';

const SMALL: Bounds = [-90.01, 39.99, -89.99, 40.01];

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

  it('bounds a polygon and keys packs under packs/<clubId>/', () => {
    expect(
      polygonBounds({
        coordinates: [
          [
            [-90, 40],
            [-89.99, 40],
            [-89.99, 40.01],
            [-90, 40],
          ],
        ],
      }),
    ).toEqual([-90, 40, -89.99, 40.01]);
    expect(mapPackKey('c1', 'p1')).toBe('packs/c1/p1.pmtiles');
    // A pack's files and a club's: one pack's prefix never covers another pack's or club's.
    expect(clubMapPacksPrefix('c1')).toBe('packs/c1/');
    expect(mapPackFilesPrefix('c1', 'p1')).toBe('packs/c1/p1.');
    expect(mapPackKey('c1', 'p1').startsWith(mapPackFilesPrefix('c1', 'p1'))).toBe(true);
    expect(mapPackKey('c1', 'p10').startsWith(mapPackFilesPrefix('c1', 'p1'))).toBe(false);
    expect(mapPackKey('c10', 'p1').startsWith(clubMapPacksPrefix('c1'))).toBe(false);
    expect(mapPackPath({ s3Key: mapPackKey('c1', 'p1') })).toBe('/packs/c1/p1.pmtiles');
    expect(mapPackUrl('dev', { s3Key: mapPackKey('c1', 'p1') })).toBe(
      'https://huntclub-dev.jaycobjones.com/packs/c1/p1.pmtiles',
    );
  });

  it('opens a club map on its property line alone, else on its areas and stands', () => {
    const square = (lon: number, lat: number, d: number) => ({
      coordinates: [
        [
          [lon, lat],
          [lon + d, lat],
          [lon + d, lat + d],
          [lon, lat + d],
          [lon, lat],
        ],
      ],
    });
    // The dev club: the line in Illinois, an area and a stand in Alabama. Only the line counts.
    const line = square(-89, 40, 0.02);
    const area = square(-85.8, 33.48, 0.01);
    expect(clubGroundBounds({ lines: [line], zones: [area], points: [[-85.79, 33.49]] })).toEqual([
      -89, 40, -88.98, 40.02,
    ]);
    expect(clubGroundBounds({ lines: [], zones: [area], points: [[-85.7, 33.5]] })).toEqual([
      -85.8, 33.48, -85.7, 33.5,
    ]);
    expect(clubGroundBounds({ points: [[-85.7, 33.5]] })).toEqual([-85.7, 33.5, -85.7, 33.5]);
    expect(clubGroundBounds({ lines: [{ coordinates: [] }] })).toBeNull();
    expect(clubGroundBounds({})).toBeNull();
  });

  it('lists the rings of a Polygon and a MultiPolygon, skipping anything malformed', () => {
    const ring = [
      [-90, 40],
      [-89.99, 40],
      [-90, 40.01],
      [-90, 40],
    ];
    expect(polygonRings({ coordinates: [ring] })).toEqual([ring]);
    expect(polygonRings({ coordinates: [[ring], [ring, ring]] })).toHaveLength(3);
    expect(polygonRings({ coordinates: [['x'], 7, null] })).toEqual([]);
  });

  it('names an area at the middle of its north edge', () => {
    const [lon, lat] = ringsLabelPoint([
      [
        [-90, 40],
        [-89.98, 40],
        [-89.98, 40.01],
        [-90, 40],
      ],
    ])!;
    expect(lon).toBeCloseTo(-89.99, 9);
    expect(lat).toBe(40.01);
    expect(ringsLabelPoint([])).toBeNull();
  });

  it('caps club packs so a build at the polite rate fits the builder timeout', () => {
    const fetchSeconds = MAP_PACK_LIMITS.maxTiles / TILE_FETCH_POLICY.perSecond;
    expect(fetchSeconds + MAP_PACK_BUILD.marginSeconds).toBeLessThanOrEqual(
      MAP_PACK_BUILD.timeoutSeconds,
    );
    expect(MAP_PACK_LIMITS.maxTiles).toBeLessThanOrEqual(DOWNLOAD_LIMITS.maxTiles);
    // A pending build's lock outlives the Lambda that holds it.
    expect(MAP_PACK_BUILD.lockSeconds).toBeGreaterThan(MAP_PACK_BUILD.timeoutSeconds);
  });

  it('applies the caps it is given', () => {
    const bounds: Bounds = [-90.2, 39.8, -89.8, 40.2];
    const tiles = countTiles(bounds, 8, 13);
    expect(
      estimatePack(bounds, 8, 13, 'topo', { maxTiles: tiles, maxBytes: 1e12 }).overLimit,
    ).toBeNull();
    expect(
      estimatePack(bounds, 8, 13, 'topo', { maxTiles: tiles - 1, maxBytes: 1e12 }).overLimit,
    ).toBe('tiles');
  });
});

describe('formatBytes', () => {
  it.each([
    [500, '1 KB'],
    [800 * 1024, '800 KB'],
    [2.5 * 1024 * 1024, '2.5 MB'],
    [42.4 * 1024 * 1024, '42 MB'],
  ])('formats %d', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });
});

describe('estimateClubPack', () => {
  const property = {
    coordinates: [
      [
        [-90.01, 39.99],
        [-90.01, 40.01],
        [-89.99, 40.01],
        [-90.01, 39.99],
      ],
    ],
  };

  it('estimates the property box with the map-pack limits and default zooms', () => {
    const club = estimateClubPack(property, { basemap: 'topo' });
    expect(club.bounds).toEqual(SMALL);
    expect(club).toMatchObject(
      estimatePack(
        SMALL,
        MAP_PACK_LIMITS.minZoom,
        MAP_PACK_LIMITS.maxZoom,
        'topo',
        MAP_PACK_LIMITS,
      ),
    );
  });

  it('flags a property over the pack tile cap', () => {
    const huge = {
      coordinates: [
        [
          [-92, 39],
          [-92, 42],
          [-89, 42],
          [-92, 39],
        ],
      ],
    };
    expect(estimateClubPack(huge, { basemap: 'aerial' }).overLimit).toBe('tiles');
  });
});
