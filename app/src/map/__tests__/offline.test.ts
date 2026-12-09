// Downloaded areas (MapLibre offline packs): a download cut off by lost signal picks up where it
// stopped, at the next start or with Retry, and none starts without room on the phone.
import { Paths } from 'expo-file-system';

import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { DISK_SPACE_MARGIN_BYTES, NotEnoughSpaceError } from '../../storage/diskSpace';
import { listMapPacks, type MapPack } from '../mapPacks';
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
  constructor(readonly id: string) {}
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
    createPack: jest.fn(async (_options: unknown, progress: Listener, error: Listener) => {
      const pack = new MockPack(`maplibre-${++mockNextId}`);
      Object.assign(pack, { progress, error });
      mockPacks.set(pack.id, pack);
      return pack;
    }),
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
  pack.state = 'inactive';
  pack.error!(pack, { id: pack.id, message: 'stopped' });
  await settle();
  expect((await row())?.status).toBe('failed');
});

it('at the next start, a failed download resumes where it stopped (getPack, then resume)', async () => {
  const { db, pack, row } = await started();
  pack.state = 'inactive';
  pack.error!(pack, { id: pack.id, message: 'stopped' });
  await settle();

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
    pack.state = 'inactive';
    pack.error!(pack, { id: pack.id, message: 'stopped' });
    await settle();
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
