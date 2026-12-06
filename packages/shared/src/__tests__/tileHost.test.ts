import { CONTOUR_ARCHIVE_URL, CONTOURS, contourArchiveKey, contourMinTileZoom } from '../contours';
import { STYLE_TILES, TILE_SERVICES } from '../maps';
import {
  mirrorTileJson,
  OPENFREEMAP_GLYPHS,
  OPENFREEMAP_TILEJSON,
  TILE_HOST,
  TILE_MIRRORS,
  upstreamOf,
  viaTileHost,
} from '../tileHost';

const HOST = 'https://tiles.example.test';

describe('tile host', () => {
  it('is tiles.<the dev web domain>', () => {
    expect(TILE_HOST).toBe('https://tiles.huntclub-dev.jaycobjones.com');
  });

  it.each([
    [
      TILE_SERVICES.aerial.tileUrl,
      '/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}',
    ],
    [STYLE_TILES.dem.tileUrl, '/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
    [OPENFREEMAP_GLYPHS, '/fonts/{fontstack}/{range}.pbf'],
    [STYLE_TILES.vectors.tileUrl, '/planet'],
  ])('mirrors %s at the same path', (url, path) => {
    expect(viaTileHost(url, HOST)).toBe(`${HOST}${path}`);
  });

  it('keeps a dynamic export whole, its query and all', () => {
    const url = TILE_SERVICES.publicLand.tileUrl;
    const mirrored = viaTileHost(url, HOST);
    expect(mirrored.startsWith(`${HOST}/arcgis/rest/services/PAD-US/`)).toBe(true);
    expect(mirrored.slice(HOST.length)).toBe(
      url.slice(new URL(url.replace(/[{}]/g, '')).origin.length),
    );
  });

  it('leaves what it does not mirror, and everything without a host, as it is', () => {
    expect(viaTileHost('https://example.com/a.png', HOST)).toBe('https://example.com/a.png');
    expect(viaTileHost(TILE_SERVICES.aerial.tileUrl, null)).toBe(TILE_SERVICES.aerial.tileUrl);
  });

  it('has one mirror per upstream path, none inside another', () => {
    const paths = TILE_MIRRORS.map((m) => m.prefix);
    for (const a of paths) for (const b of paths) if (a !== b) expect(a.startsWith(b)).toBe(false);
    for (const m of TILE_MIRRORS) expect(m.id).toMatch(/^[A-Za-z]+$/);
  });

  it('finds the upstream of a mirrored URL, and none for our own files', () => {
    const tile =
      'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/14/6528/4285';
    expect(upstreamOf(viaTileHost(tile, HOST), HOST)).toBe(tile);
    expect(upstreamOf(`${HOST}/${OPENFREEMAP_TILEJSON.key}`, HOST)).toBeNull();
    expect(upstreamOf(`${HOST}/${contourArchiveKey()}`, HOST)).toBeNull();
    expect(upstreamOf('https://elsewhere.test/fonts/a', HOST)).toBeNull();
  });

  it("rewrites OpenFreeMap's TileJSON onto the host and keeps the rest", () => {
    const upstream = {
      tilejson: '3.0.0',
      tiles: ['https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf'],
      vector_layers: [{ id: 'water' }],
      maxzoom: 14,
    };
    expect(mirrorTileJson(upstream, HOST)).toEqual({
      ...upstream,
      tiles: [`${HOST}/planet/20261122_124456_pt/{z}/{x}/{y}.pbf`],
    });
  });

  it.each([null, {}, { tiles: [] }, { tiles: ['https://elsewhere.test/{z}/{x}/{y}.pbf'] }])(
    'refuses a TileJSON it cannot mirror whole: %j',
    (json) => expect(() => mirrorTileJson(json, HOST)).toThrow(),
  );
});

describe('contours', () => {
  it('keeps 200 ft lines from tile zoom 10, 40 ft from 12 and 20 ft from 14', () => {
    expect(contourMinTileZoom(2200)).toBe(10);
    expect(contourMinTileZoom(0)).toBe(10);
    expect(contourMinTileZoom(-400)).toBe(10);
    expect(contourMinTileZoom(2240)).toBe(12);
    expect(contourMinTileZoom(2100)).toBe(14);
    expect(contourMinTileZoom(2220)).toBe(14);
    expect(contourMinTileZoom(2210)).toBeNull();
  });

  it('holds every line the style draws, at or above the zoom it draws them', () => {
    const { far, close } = CONTOURS.intervals;
    for (const every of [far.minor, far.index, close.minor, close.index])
      expect(every % CONTOURS.interval).toBe(0);
    // The close-in lines draw from closeZoom, past the archive's deepest tiles.
    expect(contourMinTileZoom(close.minor)).toBeLessThanOrEqual(CONTOURS.closeZoom);
    expect(contourMinTileZoom(close.index)).toBeLessThanOrEqual(CONTOURS.maxTileZoom);
  });

  it('is hosted under contours/<version>/ on the tile host', () => {
    expect(CONTOUR_ARCHIVE_URL).toBe(`${TILE_HOST}/contours/${CONTOURS.version}/contours.pmtiles`);
  });
});
