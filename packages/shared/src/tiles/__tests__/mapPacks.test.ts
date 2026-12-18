// Map pack keys, club map bounds, polygon rings, pack caps and sizes.

import {
  DOWNLOAD_LIMITS,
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
  ringsLabelPoint,
} from '../maps';

import { SMALL } from '../../testing/mapsFixtures';

describe('shared map maths', () => {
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
});

describe('shared map maths', () => {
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
});

describe('shared map maths', () => {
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
