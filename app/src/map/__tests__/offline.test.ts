// Downloaded areas (MapLibre offline packs): a download cut off by lost signal picks up where it
// stopped, at the next start or with Retry, and none starts without room on the phone. One that
// cannot resume (refused, its style moved by an iOS update) is marked failed without holding up
// the rest, and Retry starts it afresh.
import { OfflineManager } from '@maplibre/maplibre-react-native';
import { Paths } from 'expo-file-system';

import { TILE_SERVICES } from '@huntclub/shared';

import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { DISK_SPACE_MARGIN_BYTES, NotEnoughSpaceError } from '../../storage/diskSpace';
import { memoryDocuments } from '../../test-utils/memoryDocuments';
import { insertMapPack, listMapPacks, type MapPack } from '../mapPacks';
import { resumeDownloads, retryDownload, startDownload, type DownloadRequest } from '../offline';
import { DETAIL_LEVELS, estimateForLayers } from '../tiles';

jest.mock(
  '../../storage/documents',
  () => jest.requireActual('../../test-utils/memoryDocuments').memoryDocumentsModule,
);

type Listener = (pack: unknown, payload: unknown) => void;
/** MapLibre's offline packs on a pretend phone, as its OfflineManager keeps them. */
class MockPack {
  state: 'inactive' | 'active' | 'complete' = 'active';
  progress?: Listener;
  error?: Listener;
  constructor(
    readonly id: string,
    readonly metadata: Record<string, unknown>,
  ) {}
  status = jest.fn(async () => ({
    id: this.id,
    state: this.state,
    percentage: this.state === 'complete' ? 100 : 40,
    completedResourceSize: 1000,
    completedTileCount: 10,
  }));
  resume = jest.fn(async () => {
    this.state = 'active';
  });
}
const mockPacks = new Map<string, MockPack>();
let mockNextId = 0;
jest.mock('@maplibre/maplibre-react-native', () => ({
  OfflineManager: {
    setTileCountLimit: jest.fn(),
    createPack: jest.fn(
      async (options: { metadata: object }, progress: Listener, error: Listener) => {
        const pack = new MockPack(`maplibre-${++mockNextId}`, { ...options.metadata });
        Object.assign(pack, { progress, error });
        mockPacks.set(pack.id, pack);
        return pack;
      },
    ),
    getPack: jest.fn(async (id: string) => {
      const pack = mockPacks.get(id);
      if (!pack) throw new Error(`OfflinePack ${id} not found`);
      return pack;
    }),
    addListener: jest.fn(async (id: string, progress: Listener, error: Listener) => {
      Object.assign(mockPacks.get(id)!, { progress, error });
    }),
    deletePack: jest.fn(async (id: string) => void mockPacks.delete(id)),
  },
}));

const REQUEST: DownloadRequest = {
  name: 'Creek bottom',
  bounds: [-94.01, 45.99, -93.99, 46.01],
  level: DETAIL_LEVELS[0]!,
  basemaps: ['aerial'],
};
/** Lets the listeners' database writes land. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function started() {
  const db = await createMigratedTestDatabase();
  const [id] = await startDownload(db, REQUEST);
  const pack = mockPacks.get(id!)!;
  const row = async (): Promise<MapPack | undefined> =>
    (await listMapPacks(db)).find((p) => p.id === pack.id);
  return { db, pack, row };
}

/** The pack stops with an error (signal lost for good, or a style it cannot load). */
async function stop(pack: MockPack) {
  pack.state = 'inactive';
  pack.error!(pack, { id: pack.id, message: 'stopped' });
  await settle();
}

/** The one saved area left, which Retry started again under a new id. */
async function startedAgain(db: Awaited<ReturnType<typeof started>>['db'], old: MockPack) {
  const rows = await listMapPacks(db);
  expect(rows).toEqual([expect.objectContaining({ status: 'downloading' })]);
  expect(rows[0]!.id).not.toBe(old.id);
  expect(mockPacks.has(old.id)).toBe(false);
  expect(old.resume).not.toHaveBeenCalled();
}

beforeEach(() => {
  mockPacks.clear();
  jest.restoreAllMocks();
});

it('an error while the pack is still active is recoverable: it keeps downloading', async () => {
  const { pack, row } = await started();
  pack.error!(pack, { id: pack.id, message: 'The Internet connection appears to be offline.' });
  await settle();
  expect((await row())?.status).toBe('downloading');
});

it('an error that stopped the pack marks it failed', async () => {
  const { pack, row } = await started();
  await stop(pack);
  expect((await row())?.status).toBe('failed');
});

it('at the next start, a failed download resumes where it stopped (getPack, then resume)', async () => {
  const { db, pack, row } = await started();
  await stop(pack);

  await resumeDownloads(db);
  expect(pack.resume).toHaveBeenCalledTimes(1);
  expect((await row())?.status).toBe('downloading');
  pack.state = 'complete';
  pack.progress!(pack, await pack.status());
  await settle();
  expect((await row())?.status).toBe('complete');
});

describe('Retry', () => {
  it('resumes a failed download', async () => {
    const { db, pack, row } = await started();
    await stop(pack);
    await retryDownload(db, pack.id);
    expect(pack.resume).toHaveBeenCalledTimes(1);
    expect((await row())?.status).toBe('downloading');
  });

  it('starts one MapLibre lost again: the same area, detail and layer', async () => {
    const { db, pack } = await started();
    mockPacks.delete(pack.id);
    await retryDownload(db, pack.id);
    expect(await listMapPacks(db)).toEqual([
      expect.objectContaining({
        name: REQUEST.name,
        bounds: REQUEST.bounds,
        minZoom: REQUEST.level.minZoom,
        status: 'downloading',
      }),
    ]);
    expect((await listMapPacks(db))[0]?.id).not.toBe(pack.id);
  });
});

it('refuses a download with too little room on the phone for it and the margin', async () => {
  const db = await createMigratedTestDatabase();
  const bytes = estimateForLayers(REQUEST.bounds, REQUEST.level, ['aerial']).bytes;
  const free = jest.spyOn(Paths, 'availableDiskSpace', 'get');
  free.mockReturnValue(bytes + DISK_SPACE_MARGIN_BYTES - 1);
  await expect(startDownload(db, REQUEST)).rejects.toThrow(NotEnoughSpaceError);
  expect(await listMapPacks(db)).toEqual([]);
  free.mockReturnValue(bytes + DISK_SPACE_MARGIN_BYTES);
  await expect(startDownload(db, REQUEST)).resolves.toHaveLength(1);
});

describe('one pack that cannot resume', () => {
  const refusals: [string, (pack: MockPack) => void][] = [
    ['its status', (pack) => pack.status.mockRejectedValueOnce(new Error('refused'))],
    [
      'its listener',
      () => jest.mocked(OfflineManager.addListener).mockRejectedValueOnce(new Error('refused')),
    ],
    ['its resume', (pack) => pack.resume.mockRejectedValueOnce(new Error('refused'))],
  ];

  it.each(refusals)(
    'MapLibre refusing %s is marked failed, and the next pack still resumes',
    async (_what, refuse) => {
      const db = await createMigratedTestDatabase();
      for (let i = 0; i < 2; i++) await startDownload(db, REQUEST);
      const [first, next] = (await listMapPacks(db)).map((row) => mockPacks.get(row.id)!);
      for (const pack of [first!, next!]) await stop(pack);
      refuse(first!);

      await expect(resumeDownloads(db)).resolves.toBeUndefined();
      const status = async (pack: MockPack) =>
        (await listMapPacks(db)).find((row) => row.id === pack.id)?.status;
      expect(await status(first!)).toBe('failed');
      expect(next!.resume).toHaveBeenCalledTimes(1);
      expect(await status(next!)).toBe('downloading');
    },
  );

  it('Retry starts one MapLibre refuses to resume afresh', async () => {
    const { db, pack } = await started();
    await stop(pack);
    pack.status.mockRejectedValueOnce(new Error('refused'));
    await retryDownload(db, pack.id);
    await startedAgain(db, pack);
  });
});

describe('a download whose style moved (iOS moves the app on an update)', () => {
  /** Where the style was before the update. */
  const OLD_STYLE =
    'file:///var/mobile/Containers/Data/Application/OLD/Documents/map-styles/a.json';

  it('is marked failed at the next start, never resumed, and Retry starts it afresh', async () => {
    const { db, pack, row } = await started();
    await stop(pack);
    pack.metadata.style = OLD_STYLE;
    await resumeDownloads(db);
    expect((await row())?.status).toBe('failed');
    await retryDownload(db, pack.id);
    await startedAgain(db, pack);
  });

  it("resumes one made with this run's style, its style file written again first", async () => {
    const { db, pack } = await started();
    await stop(pack);
    memoryDocuments.reset();
    await resumeDownloads(db);
    expect(pack.resume).toHaveBeenCalledTimes(1);
    expect(memoryDocuments.files.has(`map-styles/${TILE_SERVICES.aerial.source}.json`)).toBe(true);
  });

  it('Retry starts afresh one whose resume stopped with an error', async () => {
    const { db, pack } = await started();
    await stop(pack);
    await resumeDownloads(db);
    pack.resume.mockClear();
    await stop(pack);
    await retryDownload(db, pack.id);
    await startedAgain(db, pack);
  });
});

it('Retry downloads again a vectors area saved under a weekly build (no style kept with it)', async () => {
  const db = await createMigratedTestDatabase();
  const saved = new MockPack('maplibre-saved', { name: 'Creek bottom', source: 'openfreemap' });
  saved.state = 'complete';
  mockPacks.set(saved.id, saved);
  await insertMapPack(db, {
    id: saved.id,
    name: 'Creek bottom',
    bounds: REQUEST.bounds,
    minZoom: REQUEST.level.minZoom,
    maxZoom: REQUEST.level.maxZoom,
    source: TILE_SERVICES.vectors.source,
    sizeBytes: 1000,
    tileCount: 10,
    status: 'failed',
    createdAt: 1,
    downloadedAt: 1,
  });
  await resumeDownloads(db);
  expect((await listMapPacks(db))[0]?.status).toBe('failed');
  await retryDownload(db, saved.id);
  await startedAgain(db, saved);
});
