import {
  BASEMAP_THUMB_NAMES,
  BASEMAPS,
  basemapBySource,
  hostedArchiveUrl,
  HOSTED_ARCHIVES,
  mapPackPath,
  polygonBounds,
  tileRangeAt,
  tileZoomOf,
  type MapPack,
  serviceCredit,
} from '@huntclub/shared';
import { fetchRangeReader, parseHeader } from '@huntclub/pmtiles/reader';
import { TILE_TYPE, writePmtiles } from '@huntclub/pmtiles';
import { basemapPacks } from '../map/basemap';
import { BASEMAP_THUMBS } from '../map/basemapThumbs';
import { missingTileJson, onPackUnreadable, packProtocol, packSource } from '../map/packProtocol';
import { SAMPLE_PACK, SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { readFileSync } from 'node:fs';
import { samplePackFile } from '../../scripts/samplePackFile';
import { sampleData } from '../testing/fakeClubApi';
import {
  memoryRead,
  nodeGunzip,
  packArchive,
  packFetch,
  packTileUrl,
  tileBytes,
} from '../testing/packArchive';

/** Our hosted archives (the contours, public land) at their URLs on the tile host. */
const HOSTED_ARCHIVE_URLS = HOSTED_ARCHIVES.map((archive) => hostedArchiveUrl(archive));
const BOUNDS = polygonBounds(SAMPLE_PROPERTY.boundary);
const [topo] = sampleData().mapPacks as [Extract<MapPack, { status: 'ready' }>];
const ready = (n: number, source: string, builtAt: string): MapPack => ({
  ...topo,
  id: `${topo.id.slice(0, -2)}${String(n).padStart(2, '0')}`,
  source,
  builtAt,
});

describe('which packs My club draws', () => {
  it("each property's newest ready aerial, else its newest ready topo, else none", () => {
    const oldAerial = ready(3, 'usgs-imagery', '2026-11-01T00:00:00.000Z');
    const newAerial = ready(4, 'usgs-imagery', '2026-11-21T00:00:00.000Z');
    const newTopo = ready(5, 'usgs-topo', '2026-11-25T00:00:00.000Z');
    const ids = (packs: Parameters<typeof basemapPacks>[0]) => basemapPacks(packs).map((p) => p.id);
    expect(ids([newTopo, oldAerial, newAerial])).toEqual([newAerial.id]);
    expect(ids([topo, newTopo])).toEqual([newTopo.id]);
    const failed = sampleData().mapPacks.filter((p) => p.status !== 'ready');
    expect(basemapPacks(failed)).toEqual([]);
    expect(basemapPacks(undefined)).toEqual([]);
    expect(basemapPacks([ready(6, 'someone-else', '2026-11-26T00:00:00.000Z')])).toEqual([]);
    // One per property: another property's pack is drawn beside this one's, not instead of it.
    const other = { ...ready(7, 'usgs-topo', '2026-11-27T00:00:00.000Z'), propertyId: 'other' };
    expect(ids([newAerial, other])).toEqual([other.id, newAerial.id]);
  });
});

const pack = topo;

describe('reading a pack: its tiles', () => {
  it('is a raster source within its own bounds and zooms, credited as its basemap', () => {
    expect(packSource(pack)).toEqual({
      type: 'raster',
      tiles: [`pmtiles://${mapPackPath(pack)}/{z}/{x}/{y}`],
      tileSize: 256,
      // The pack's map zooms 8 to 15 are tile zooms 9 to 16 on USGS's 256 px tiles.
      minzoom: 9,
      maxzoom: 16,
      bounds: [...pack.bounds],
      attribution: serviceCredit(BASEMAPS.topo),
    });
  });

  it("asks MapLibre only for the zooms the archive holds (the sample pack's own header)", () => {
    const header = parseHeader(readFileSync(samplePackFile()));
    const source = packSource(SAMPLE_PACK);
    expect([source.minzoom, source.maxzoom]).toEqual([header.minZoom, header.maxZoom]);
    // Within the pack's own bounds (the test below reads every tile there from the archive).
    expect(source.bounds).toEqual([...SAMPLE_PACK.bounds]);
  });

  it('hands MapLibre each tile of the archive, and an empty tile (no error) for one it lacks', async () => {
    const tile = packProtocol({ read: () => memoryRead(packArchive(pack)), gunzip: nodeGunzip });
    const z = tileZoomOf(pack.maxZoom);
    const range = tileRangeAt(BOUNDS, z);
    const data = await tileBytes(tile, packTileUrl(pack, z, range.minX, range.minY));
    expect(new TextDecoder().decode(data)).toBe(`tile ${z}/${range.minX}/${range.minY}`);
    // Outside the pack: MapLibre draws an empty body as nothing (the base under it shows).
    expect((await tileBytes(tile, packTileUrl(pack, z, 0, 0))).byteLength).toBe(0);
    expect(
      (await tileBytes(tile, packTileUrl(pack, z + 1, range.minX, range.minY))).byteLength,
    ).toBe(0);
    // Not a pack tile, or an archive that cannot be read: still an error.
    await expect(tile({ url: 'https://example.test/1/2/3' })).rejects.toThrow();
    const offline = packProtocol({
      read: () => () => Promise.reject(new TypeError('Failed to fetch')),
      gunzip: nodeGunzip,
    });
    await expect(offline({ url: packTileUrl(pack, z, range.minX, range.minY) })).rejects.toThrow();
  });
});

describe('reading a pack: hosted archives', () => {
  it('answers a whole archive (the contours on the tile host) with its TileJSON, then its tiles', async () => {
    const url = 'https://tiles.example.test/contours/v/contours.pmtiles';
    const archive = writePmtiles([{ z: 10, x: 268, y: 410, data: Buffer.from('lines') }], {
      tileType: TILE_TYPE.mvt,
      bounds: [-86, 33, -85, 34],
    });
    const read = vi.fn(() => memoryRead(archive));
    const protocol = packProtocol({ read, gunzip: nodeGunzip });
    const { data } = await protocol({ url: `pmtiles://${url}` });
    expect(data).toEqual({
      tilejson: '3.0.0',
      tiles: [`pmtiles://${url}/{z}/{x}/{y}`],
      minzoom: 10,
      maxzoom: 10,
      bounds: [-86, 33, -85, 34],
    });
    const bytes = await tileBytes(protocol, `pmtiles://${url}/10/268/410`);
    expect(new TextDecoder().decode(bytes)).toBe('lines');
    // Opened once, at its own URL.
    expect(read.mock.calls).toEqual([[url]]);
  });

  it('draws a hosted archive that is not uploaded yet (a 404) as nothing, quietly, asking once', async () => {
    const url = HOSTED_ARCHIVE_URLS[0]!;
    const unreadable = vi.fn();
    const stop = onPackUnreadable(unreadable);
    const fetch = vi.fn(async () => new Response(null, { status: 404 }));
    const protocol = packProtocol({ read: (path) => fetchRangeReader(path, fetch) });
    try {
      for (const archiveUrl of HOSTED_ARCHIVE_URLS) {
        const { data } = await protocol({ url: `pmtiles://${archiveUrl}` });
        expect(data).toEqual(missingTileJson(archiveUrl));
        expect(data).toEqual({ tilejson: '3.0.0', tiles: [`pmtiles://${archiveUrl}/{z}/{x}/{y}`] });
      }
      // Its tiles are empty (MapLibre draws nothing), with no request and no error.
      expect((await tileBytes(protocol, `pmtiles://${url}/10/268/410`)).byteLength).toBe(0);
      expect((await protocol({ url: `pmtiles://${url}` })).data).toEqual(missingTileJson(url));
      expect(fetch).toHaveBeenCalledTimes(HOSTED_ARCHIVE_URLS.length);
      expect(unreadable).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });
});

describe('reading a pack: archives that fail', () => {
  it.each([
    ['a server error', async () => new Response(null, { status: 503 })],
    ['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('still fails a hosted archive on %s, and tries it again', async (_, answer) => {
    const url = HOSTED_ARCHIVE_URLS[0]!;
    const fetch = vi.fn(answer);
    const protocol = packProtocol({ read: (path) => fetchRangeReader(path, fetch) });
    await expect(protocol({ url: `pmtiles://${url}` })).rejects.toThrow();
    await expect(protocol({ url: `pmtiles://${url}` })).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('reports an archive it cannot open (not an archive: an index.html at its URL), each try', async () => {
    const unreadable = vi.fn();
    const stop = onPackUnreadable(unreadable);
    const tile = packProtocol({
      read: () => async () => new TextEncoder().encode('<!doctype html>'.padEnd(200)),
    });
    try {
      for (const attempt of [1, 2]) {
        await expect(tile({ url: packTileUrl(pack, 16, 0, 0) })).rejects.toThrow(
          'not a PMTiles archive',
        );
        expect(unreadable).toHaveBeenCalledTimes(attempt);
      }
      expect(unreadable).toHaveBeenCalledWith(mapPackPath(pack));
    } finally {
      stop();
    }
    await expect(tile({ url: packTileUrl(pack, 16, 0, 0) })).rejects.toThrow();
    expect(unreadable).toHaveBeenCalledTimes(2);
  });
});

describe('reading a pack: its own origin', () => {
  it('reads the pack from its own origin only, by range, opening it once', async () => {
    const fetch = packFetch(pack, packArchive(pack));
    vi.stubGlobal('fetch', fetch);
    const z = tileZoomOf(pack.maxZoom);
    const range = tileRangeAt(BOUNDS, z);
    try {
      const tile = packProtocol({ gunzip: nodeGunzip });
      await tile({ url: packTileUrl(pack, z, range.minX, range.minY) });
      const opened = fetch.mock.calls.length;
      await tile({ url: packTileUrl(pack, z, range.maxX, range.maxY) });
      // The header and directory are read once; each later tile is one more range.
      expect(fetch.mock.calls.length).toBe(opened + 1);
    } finally {
      vi.unstubAllGlobals();
    }
    for (const [url, init] of fetch.mock.calls) {
      expect(url).toBe(`/${pack.s3Key}`);
      expect(new Headers(init?.headers).get('range')).toMatch(/^bytes=\d+-\d+$/);
    }
  });
});

describe('the sample pack behind the sign-in form', () => {
  it('is committed at its bucket key, small, and holds the sample property and its surroundings in aerial', async () => {
    const archive = readFileSync(samplePackFile());
    expect(samplePackFile().endsWith(`sample-pack/${SAMPLE_PACK.s3Key}`)).toBe(true);
    expect(archive.length).toBeLessThan(2 * 1024 * 1024);
    const header = parseHeader(archive);
    expect(basemapBySource(SAMPLE_PACK.source)?.id).toBe('aerial');
    // Aerial on every side of the property, so the sign-in map pane is imagery edge to edge.
    const [west, south, east, north] = SAMPLE_PACK.bounds;
    expect(west < BOUNDS[0] && south < BOUNDS[1] && east > BOUNDS[2] && north > BOUNDS[3]).toBe(
      true,
    );
    const tile = packProtocol({ read: () => memoryRead(archive), gunzip: nodeGunzip });
    const range = tileRangeAt(SAMPLE_PACK.bounds, header.maxZoom);
    for (let x = range.minX; x <= range.maxX; x++)
      for (let y = range.minY; y <= range.maxY; y++) {
        const data = await tileBytes(tile, packTileUrl(SAMPLE_PACK, header.maxZoom, x, y));
        // JPEG, every one.
        expect([...new Uint8Array(data).subarray(0, 2)]).toEqual([0xff, 0xd8]);
      }
  });
});

describe('the Layers thumbnails', () => {
  it('bundle one picture for every basemap and style it can be drawn in', () => {
    expect(Object.keys(BASEMAP_THUMBS).sort()).toEqual([...BASEMAP_THUMB_NAMES].sort());
    for (const name of BASEMAP_THUMB_NAMES) {
      const file = readFileSync(`../packages/shared/assets/basemaps/${name}.jpg`);
      // A real JPEG, a few kilobytes: a render, not a placeholder.
      expect([...file.subarray(0, 2)]).toEqual([0xff, 0xd8]);
      expect(file.length).toBeGreaterThan(1024);
      expect(file.length).toBeLessThan(40 * 1024);
    }
  });
});
