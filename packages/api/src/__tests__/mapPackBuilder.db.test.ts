// The map-pack builder end to end: fake USGS tiles → PMTiles archive → "S3" → the
// club's map_pack item on DynamoDB Local. No network.
import { SERVICE } from '@huntclub/club-data';
import { World, box } from '@huntclub/club-data/testing';
import {
  type Bounds,
  MAP_PACKS_PREFIX,
  MAP_PACK_BUILD,
  type MapPackBuild,
  TILE_FETCH_POLICY,
  countTiles,
  hostedArchivePackKey,
  mapPackFilesPrefix,
  mapPackKey,
  tileRanges,
} from '@huntclub/shared';
import { TILE_TYPE, writePmtiles } from '@huntclub/pmtiles';
import {
  type MapPackBuilderDeps,
  buildMapPack,
  PACK_EXTRACT_IDS,
  PACK_EXTRACTS,
  politeTileFetcher,
} from '../mapPackBuilder';

const BOUNDS: Bounds = [-90.01, 40.0, -89.99, 40.02];
let w: World;
const oak = () => w.club('Oak Ridge');

/** Starts a pack as the API does (admin, building + lock) and returns its build job. */
async function startBuild(
  job: Omit<MapPackBuild, 'clubId' | 'packId'>,
  propertyId = w.property('Home Farm'),
): Promise<MapPackBuild> {
  const { bounds, minZoom, maxZoom } = job;
  const pack = await w.data.startMapPackBuild(w.as('ada'), oak(), {
    propertyId,
    bounds,
    minZoom,
    maxZoom,
    source: 'usgs',
  });
  return { ...job, clubId: oak(), packId: pack.id };
}
const deps = (over: Partial<MapPackBuilderDeps> = {}): MapPackBuilderDeps => ({
  data: w.data,
  fetchTile: async () => Buffer.from('jpeg'),
  putObject: async () => undefined,
  ...over,
});
const packStatus = async (id: string) =>
  (await w.data.listMapPacks(SERVICE, oak())).find((p) => p.id === id);

beforeAll(async () => {
  w = await World.seedTwoClubs();
});
afterAll(() => w.destroy());

/** Reads the PMTiles v3 header fields we care about. */
const header = (archive: Buffer) => ({
  magic: archive.subarray(0, 7).toString('ascii'),
  version: archive.readUInt8(7),
  addressedTiles: Number(archive.readBigUInt64LE(72)),
  tileType: archive.readUInt8(99),
});

it('fetches every tile of the property, writes a PMTiles archive and marks the pack ready', async () => {
  const urls: string[] = [];
  const stored = new Map<string, Buffer>();
  const job = await startBuild({ basemap: 'topo', bounds: BOUNDS, minZoom: 12, maxZoom: 13 });
  const pack = await buildMapPack(
    job,
    deps({
      fetchTile: async (url) => {
        urls.push(url);
        return url.endsWith('/0/0') ? null : Buffer.from(`jpeg ${url}`);
      },
      putObject: async (key, body) => void stored.set(key, body),
    }),
  );
  expect(urls).toHaveLength(countTiles(BOUNDS, 12, 13));
  expect(urls[0]).toMatch(
    /^https:\/\/basemap\.nationalmap\.gov\/.+\/USGSTopo\/MapServer\/tile\/13\/\d+\/\d+$/,
  );
  const key = `${MAP_PACKS_PREFIX}${oak()}/${job.packId}.pmtiles`;
  const archive = stored.get(key)!;
  expect(header(archive)).toEqual({
    magic: 'PMTiles',
    version: 3,
    addressedTiles: urls.length,
    tileType: 3,
  });
  expect(pack).toMatchObject({
    id: job.packId,
    status: 'ready',
    s3Key: key,
    sizeBytes: archive.length,
    minZoom: 12,
    maxZoom: 13,
  });
  expect(await w.data.listMapPacks(w.as('max'), oak())).toEqual([pack]);
});

it('records map_pack_built for the admin who asked for it (the API passes them on)', async () => {
  const job = await startBuild({ basemap: 'topo', bounds: BOUNDS, minZoom: 12, maxZoom: 12 });
  const pack = await buildMapPack({ ...job, requestedBy: w.user('ada') }, deps());
  const built = (await w.eventItemsOf('ada')).filter((e) => e.event === 'map_pack_built');
  expect(built).toEqual([
    expect.objectContaining({
      clubId: oak(),
      sizeBytes: pack?.status === 'ready' && pack.sizeBytes,
    }),
  ]);
});

it('puts the contours and public land the hosted archives have over the property beside the pack', async () => {
  const stored = new Map<string, Buffer>();
  const job = await startBuild({ basemap: 'aerial', bounds: BOUNDS, minZoom: 12, maxZoom: 13 });
  const hosted = writePmtiles(
    tileRanges(BOUNDS, 6, 14, { tileSize: 512, maxTileZoom: 14 }).flatMap((r) => [
      { z: r.z, x: r.minX, y: r.minY, data: Buffer.from(`mvt ${r.z}`) },
    ]),
    { tileType: TILE_TYPE.mvt, bounds: BOUNDS, gzipTiles: true },
  );
  const read = async (offset: number, length: number) =>
    new Uint8Array(hosted.subarray(offset, offset + length));
  const pack = await buildMapPack(
    job,
    deps({
      putObject: async (key, body) => void stored.set(key, body),
      extracts: { contours: read, publicLand: read },
    }),
  );
  for (const id of PACK_EXTRACT_IDS) {
    const { archive, bytesField } = PACK_EXTRACTS[id];
    const extract = stored.get(hostedArchivePackKey(mapPackKey(oak(), job.packId), archive))!;
    // Tile zooms 12 and 13 only: the pack's zooms.
    expect(header(extract)).toMatchObject({ magic: 'PMTiles', addressedTiles: 2, tileType: 1 });
    expect(pack).toMatchObject({ status: 'ready', [bytesField]: extract.length });
  }
});

it('leaves a pack ready without an extract whose hosted archive cannot be read', async () => {
  const job = await startBuild({ basemap: 'aerial', bounds: BOUNDS, minZoom: 12, maxZoom: 12 });
  const warn = jest.fn();
  const pack = await buildMapPack(
    job,
    deps({
      extracts: {
        contours: async () => {
          throw new Error('offline');
        },
      },
      warn,
    }),
  );
  expect(pack?.status).toBe('ready');
  expect(pack).not.toHaveProperty('contoursBytes');
  expect(pack).not.toHaveProperty('publicLandBytes');
  expect(warn).toHaveBeenCalledWith(expect.stringContaining(job.packId));
});

it('refuses a build over the club pack caps without fetching, and records why', async () => {
  const fetchTile = jest.fn();
  const job = await startBuild({
    basemap: 'aerial',
    bounds: [-91, 39, -89, 41],
    minZoom: 8,
    maxZoom: 15,
  });
  await expect(buildMapPack(job, deps({ fetchTile }))).rejects.toThrow(
    'too big for one pack (tiles)',
  );
  expect(fetchTile).not.toHaveBeenCalled();
  expect(await packStatus(job.packId)).toMatchObject({
    status: 'failed',
    reason: 'the property is too big for one pack (tiles)',
  });
});

it('records a USGS outage as the reason, and frees the club for the next build', async () => {
  const job = await startBuild({ basemap: 'topo', bounds: BOUNDS, minZoom: 12, maxZoom: 12 });
  const outage = politeTileFetcher({
    fetch: async () => ({ status: 503, arrayBuffer: async () => new ArrayBuffer(0) }),
    userAgent: 'test',
    sleep: async () => undefined,
  });
  await expect(buildMapPack(job, deps({ fetchTile: outage }))).rejects.toThrow();
  expect(await packStatus(job.packId)).toMatchObject({
    status: 'failed',
    reason: 'USGS tiles could not be fetched (503)',
  });
  await expect(
    startBuild({ basemap: 'topo', bounds: BOUNDS, minZoom: 12, maxZoom: 12 }),
  ).resolves.toBeDefined();
});

it('never shows admins the details of an unexpected error', async () => {
  // The previous test left a build pending; time it out so a new one can start.
  w.clock.advance(MAP_PACK_BUILD.lockSeconds * 1000 + 1000);
  const job = await startBuild({ basemap: 'topo', bounds: BOUNDS, minZoom: 12, maxZoom: 12 });
  const putObject = async () => {
    throw new Error('AccessDenied arn:aws:s3:::secret-bucket');
  };
  await expect(buildMapPack(job, deps({ putObject }))).rejects.toThrow('AccessDenied');
  const failed = await packStatus(job.packId);
  expect(failed).toMatchObject({ status: 'failed' });
  expect(JSON.stringify(failed)).not.toMatch(/AccessDenied|arn:/);
});

describe('a property deleted while its pack builds', () => {
  /** A build of a new property (so the world's Home Farm stays) and the property's id. */
  async function buildOfNewProperty(name: string, west: number) {
    const property = await w.data.createProperty(SERVICE, oak(), {
      name,
      boundary: box(west, 41),
    });
    const job = await startBuild(
      { basemap: 'topo', bounds: BOUNDS, minZoom: 12, maxZoom: 12 },
      property.id,
    );
    return { job, propertyId: property.id };
  }
  /** The builder writes to the world's pack bucket, as it writes to S3. */
  const upload = async (key: string) => void w.packFiles.keys.add(key);
  const filesOf = (packId: string) =>
    [...w.packFiles.keys].filter((k) => k.startsWith(mapPackFilesPrefix(oak(), packId)));
  /** Deletes the property once, at the build's first tile: after the delete's file removal. */
  const deleteOnFirstTile = (propertyId: string) => {
    let deleting: Promise<void> | undefined;
    return async () => {
      deleting ??= w.data.deleteProperty(w.as('ada'), oak(), propertyId);
      await deleting;
      return Buffer.from('jpeg');
    };
  };

  it('leaves no files and no pack: the files it uploaded after the delete are removed', async () => {
    const { job, propertyId } = await buildOfNewProperty('Lease', -89);
    const warn = jest.fn();
    const pack = await buildMapPack(
      job,
      deps({ fetchTile: deleteOnFirstTile(propertyId), putObject: upload, warn }),
    );
    expect(pack).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(job.packId));
    expect(filesOf(job.packId)).toEqual([]);
    expect(await packStatus(job.packId)).toBeUndefined();
    // Its lock went with the property's delete: the club can build again.
    await expect(
      startBuild({ basemap: 'topo', bounds: BOUNDS, minZoom: 12, maxZoom: 12 }),
    ).resolves.toBeDefined();
    w.clock.advance(MAP_PACK_BUILD.lockSeconds * 1000 + 1000);
  });

  it('nor when the build then fails after uploading', async () => {
    const { job, propertyId } = await buildOfNewProperty('Back Forty', -88);
    const pack = await buildMapPack(
      job,
      deps({
        fetchTile: deleteOnFirstTile(propertyId),
        putObject: async (key) => {
          await upload(key);
          throw new Error('the upload timed out');
        },
      }),
    );
    expect(pack).toBeNull();
    expect(filesOf(job.packId)).toEqual([]);
    expect(await packStatus(job.packId)).toBeUndefined();
  });

  it('leaves a normal build of the same property untouched: its files and a ready pack', async () => {
    const { job } = await buildOfNewProperty('North Lease', -87);
    const pack = await buildMapPack(job, deps({ putObject: upload }));
    expect(pack).toMatchObject({ id: job.packId, status: 'ready' });
    expect(filesOf(job.packId)).toEqual([mapPackKey(oak(), job.packId)]);
    expect(await packStatus(job.packId)).toEqual(pack);
  });
});

describe('politeTileFetcher', () => {
  const response = (status: number) => ({
    status,
    arrayBuffer: async () => new Uint8Array([1, 2]).buffer,
  });

  it('retries 429/5xx with backoff, gives null for 404 and fails on other errors', async () => {
    const statuses = [503, 429, 200, 404, 400];
    const sleeps: number[] = [];
    const fetchTile = politeTileFetcher({
      fetch: async () => response(statuses.shift()!),
      userAgent: 'test',
      sleep: async (ms) => void sleeps.push(ms),
      now: () => 0,
    });
    expect(await fetchTile('a')).toEqual(new Uint8Array([1, 2]));
    expect(sleeps.filter((ms) => ms >= TILE_FETCH_POLICY.backoffMs)).toEqual([
      TILE_FETCH_POLICY.backoffMs,
      TILE_FETCH_POLICY.backoffMs * 2,
    ]);
    expect(await fetchTile('b')).toBeNull();
    await expect(fetchTile('c')).rejects.toThrow('USGS tiles could not be fetched (400)');
  });

  it(`starts at most ${TILE_FETCH_POLICY.perSecond} requests per second and sends its user agent`, async () => {
    let clock = 0;
    const starts: number[] = [];
    const agents: string[] = [];
    const fetchTile = politeTileFetcher({
      fetch: async (_url, init) => {
        starts.push(clock);
        agents.push(init.headers['user-agent']!);
        return response(200);
      },
      userAgent: 'HuntClubMesh-MapPacks/1.0',
      sleep: async (ms) => void (clock += ms),
      now: () => clock,
    });
    for (let i = 0; i < 9; i++) await fetchTile(String(i));
    expect(starts[8]! - starts[0]!).toBeGreaterThanOrEqual(1000);
    expect(new Set(agents)).toEqual(new Set(['HuntClubMesh-MapPacks/1.0']));
  });
});
