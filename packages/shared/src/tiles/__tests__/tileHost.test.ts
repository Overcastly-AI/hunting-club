import {
  CONTOUR_ARCHIVE,
  CONTOUR_ARCHIVE_URL,
  CONTOURS,
  contourMinTileZoom,
} from '../../map/contours';
import { mapPackFilesPrefix, mapPackKey, STYLE_TILES, TILE_SERVICES } from '../maps';
import { PUBLIC_LAND, PUBLIC_LAND_ARCHIVE, PUBLIC_LAND_ARCHIVE_URL } from '../../map/publicLand';
import { fetchedUrl } from '../../testing';
import {
  ARCHIVE_SERVICES,
  hostedArchiveKey,
  hostedArchivePackKey,
  hostedArchivePresence,
  hostedArchiveUrl,
  HOSTED_ARCHIVES,
  checkTileHost,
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
    for (const archive of HOSTED_ARCHIVES)
      expect(upstreamOf(hostedArchiveUrl(archive, HOST), HOST)).toBeNull();
    expect(upstreamOf('https://elsewhere.test/fonts/a', HOST)).toBeNull();
  });
});

describe('tile host', () => {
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

describe('our hosted archives', () => {
  it('are the contours and public land, each at its own versioned key', () => {
    expect(HOSTED_ARCHIVES).toEqual([CONTOUR_ARCHIVE, PUBLIC_LAND_ARCHIVE]);
    expect(PUBLIC_LAND_ARCHIVE_URL).toBe(
      `${TILE_HOST}/public-land/${PUBLIC_LAND.version}/public-land.pmtiles`,
    );
    expect(PUBLIC_LAND_ARCHIVE.version).toBe(PUBLIC_LAND.version);
    expect(STYLE_TILES.publicLand.tileUrl).toBe(PUBLIC_LAND_ARCHIVE_URL);
  });

  it.each(HOSTED_ARCHIVES.map((a) => [a.prefix, a] as const))(
    '%s: a new version is a new key, under its own prefix, beside a pack as <pack>.<file>',
    (_, archive) => {
      expect(hostedArchiveKey(archive, 'v2')).toBe(`${archive.prefix}v2/${archive.file}`);
      expect(hostedArchiveKey(archive)).toBe(hostedArchiveKey(archive, archive.version));
      expect(hostedArchiveUrl(archive, HOST)).toBe(`${HOST}/${hostedArchiveKey(archive)}`);
      expect(hostedArchivePackKey(mapPackKey('c1', 'p1'), archive)).toBe(
        `packs/c1/p1.${archive.file}`,
      );
      // Removed with the pack's own archive (mapPackFilesPrefix).
      expect(
        hostedArchivePackKey(mapPackKey('c1', 'p1'), archive).startsWith(
          mapPackFilesPrefix('c1', 'p1'),
        ),
      ).toBe(true);
      // No prefix inside another, and none a mirror's path.
      for (const other of HOSTED_ARCHIVES)
        if (other !== archive) expect(other.prefix.startsWith(archive.prefix)).toBe(false);
      for (const m of TILE_MIRRORS) expect(m.prefix.startsWith(`/${archive.prefix}`)).toBe(false);
    },
  );
});

/** A tile host answering `status` for each archive URL (or failing for `null`: offline). */
const host = (status: (url: string) => number | null) =>
  jest.fn(async (input: string | URL | Request) => {
    const code = status(fetchedUrl(input));
    if (code === null) throw new TypeError('offline');
    return new Response(code === 206 ? 'P' : null, { status: code });
  });

describe('whether a hosted archive is up', () => {
  it('reads one byte by range: a 404 is missing, the archive is present, anything else unknown', async () => {
    const missing = host(() => 404);
    expect(await hostedArchivePresence(CONTOUR_ARCHIVE, missing, HOST)).toBe('missing');
    expect(missing).toHaveBeenCalledWith(
      hostedArchiveUrl(CONTOUR_ARCHIVE, HOST),
      expect.objectContaining({ headers: { range: 'bytes=0-0' } }),
    );
    expect(
      await hostedArchivePresence(
        CONTOUR_ARCHIVE,
        host(() => 206),
        HOST,
      ),
    ).toBe('present');
    expect(
      await hostedArchivePresence(
        CONTOUR_ARCHIVE,
        host(() => 503),
        HOST,
      ),
    ).toBe('unknown');
    expect(
      await hostedArchivePresence(
        CONTOUR_ARCHIVE,
        host(() => null),
        HOST,
      ),
    ).toBe('unknown');
  });
});

describe('whether a hosted archive is up', () => {
  it("names the style's services whose archive is missing, never one it could not reach, and whether the host answered", async () => {
    expect(Object.values(ARCHIVE_SERVICES)).toEqual(HOSTED_ARCHIVES);
    const contoursOnly = host((url) => (url.includes(CONTOUR_ARCHIVE.prefix) ? 206 : 404));
    expect(await checkTileHost(contoursOnly, HOST)).toEqual({
      missing: ['publicLand'],
      signal: true,
    });
    // Every archive a 404: the host still answered, so the phone has signal.
    expect(
      await checkTileHost(
        host(() => 404),
        HOST,
      ),
    ).toEqual({
      missing: ['contours', 'publicLand'],
      signal: true,
    });
    // No answer at all (no signal): nothing missing, and no signal.
    expect(
      await checkTileHost(
        host(() => null),
        HOST,
      ),
    ).toEqual({ missing: [], signal: false });
    // One answer is enough to know there is signal.
    const oneUp = host((url) => (url.includes(CONTOUR_ARCHIVE.prefix) ? 206 : null));
    expect(await checkTileHost(oneUp, HOST)).toEqual({ missing: [], signal: true });
  });
});
