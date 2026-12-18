// The map-pack builder (mapPackBuilder.ts) over the sample club's map-pack data in memory (no
// database): what it uploads, what it records the pack as, and how it settles a pack deleted
// while it built. mapPackBuilder.db.test.ts runs it end to end on club-data.
import { SERVICE } from '@huntclub/club-data';
import { hostedArchivePackKey, type MapPackBuild, mapPackKey } from '@huntclub/shared';
import {
  buildMapPack,
  type MapPackBuilderDeps,
  PACK_EXTRACT_IDS,
  PACK_EXTRACTS,
} from '../mapPackBuilder';
import {
  builderDeps,
  hostedArchiveReader,
  PACK_BOUNDS,
  pmtilesHeader,
} from '../testing/mapPackFixtures';
import { memoryMapPackData } from '../testing/mapPackData';

const NOW = new Date('2026-12-01T12:00:00.000Z');
const ADMIN = '00000000-0000-4000-8000-0000000000ad';

let world: ReturnType<typeof memoryMapPackData>;
let stored: Map<string, Buffer>;

beforeEach(() => {
  world = memoryMapPackData();
  stored = new Map();
});

/** A pack started as the API starts one (building), and its build job. */
async function startBuild(): Promise<MapPackBuild> {
  const fields = { bounds: PACK_BOUNDS, minZoom: 12, maxZoom: 13 };
  const pack = await world.calls.startMapPackBuild(SERVICE, world.club.id, {
    ...fields,
    propertyId: world.sample.properties[0]!.id,
    source: 'usgs-imagery',
  });
  return { ...fields, basemap: 'aerial', clubId: world.club.id, packId: pack.id };
}

const deps = (over: Partial<MapPackBuilderDeps> = {}) =>
  builderDeps(world.data, {
    putObject: async (key, body) => void stored.set(key, body),
    now: () => NOW,
    ...over,
  });

/** Deletes the pack (its property's delete) at the first tile the build fetches. */
const deletePackOnFirstTile = (packId: string) => async () => {
  world.sample.mapPacks = world.sample.mapPacks.filter((p) => p.id !== packId);
  return Buffer.from('jpeg');
};

it('uploads the pack and its extracts, and records it ready for the admin who asked', async () => {
  const job = await startBuild();
  const read = hostedArchiveReader();
  const pack = await buildMapPack(
    { ...job, requestedBy: ADMIN },
    deps({ extracts: { contours: read, publicLand: read } }),
  );

  const archive = stored.get(mapPackKey(job.clubId, job.packId))!;
  expect(pmtilesHeader(archive)).toMatchObject({ magic: 'PMTiles', version: 3, tileType: 3 });
  const extractBytes = Object.fromEntries(
    PACK_EXTRACT_IDS.map((id) => {
      const { archive: hosted, bytesField } = PACK_EXTRACTS[id];
      const key = hostedArchivePackKey(mapPackKey(job.clubId, job.packId), hosted);
      return [bytesField, stored.get(key)!.length];
    }),
  );
  const ready = { sizeBytes: archive.length, builtAt: NOW.toISOString(), ...extractBytes };
  expect(world.calls.finishMapPack).toHaveBeenCalledWith(SERVICE, job.clubId, job.packId, {
    ready,
    requestedBy: ADMIN,
  });
  expect(pack).toMatchObject({ id: job.packId, status: 'ready', ...ready });
});

it('carries no extract of a hosted archive with nothing over the property', async () => {
  const job = await startBuild();
  const elsewhere = hostedArchiveReader([-120.01, 45.0, -119.99, 45.02]);
  const pack = await buildMapPack(job, deps({ extracts: { contours: elsewhere } }));
  expect([...stored.keys()]).toEqual([mapPackKey(job.clubId, job.packId)]);
  expect(pack?.status).toBe('ready');
  expect(pack).not.toHaveProperty(PACK_EXTRACTS.contours.bytesField);
});

it('refuses a job that is not a build before fetching anything', async () => {
  const fetchTile = jest.fn();
  await expect(buildMapPack({ clubId: world.club.id }, deps({ fetchTile }))).rejects.toThrow();
  expect(fetchTile).not.toHaveBeenCalled();
  expect(world.calls.failMapPack).not.toHaveBeenCalled();
});

describe('a pack deleted while it builds', () => {
  it('settles as nothing when it is gone at the finish, and says so', async () => {
    const job = await startBuild();
    const warn = jest.fn();
    const pack = await buildMapPack(
      job,
      deps({ fetchTile: deletePackOnFirstTile(job.packId), warn }),
    );
    expect(pack).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(job.packId));
    expect(world.calls.failMapPack).not.toHaveBeenCalled();
  });

  it('nor when the build then fails: there is no pack left to mark failed', async () => {
    const job = await startBuild();
    const putObject = async () => {
      throw new Error('the upload timed out');
    };
    const fetchTile = deletePackOnFirstTile(job.packId);
    await expect(buildMapPack(job, deps({ fetchTile, putObject }))).resolves.toBeNull();
    expect(world.calls.failMapPack).toHaveBeenCalled();
  });
});

it('rethrows a failure to record the failed pack, other than its being gone', async () => {
  const job = await startBuild();
  world.calls.failMapPack.mockRejectedValueOnce(new Error('table throttled'));
  const putObject = async () => {
    throw new Error('the upload timed out');
  };
  await expect(buildMapPack(job, deps({ putObject }))).rejects.toThrow('table throttled');
});
