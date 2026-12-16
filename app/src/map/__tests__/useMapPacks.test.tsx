// The saved areas list shows what is on the phone even when picking up unfinished downloads
// fails, and that failure is recorded, never left unhandled.
import { renderHook, waitFor } from '@testing-library/react-native';

import { recordCaught } from '../../crash/recordCaught';
import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { mapPackFixture } from '../../test-utils/mapFixtures';
import { insertMapPack } from '../mapPacks';
import { resumeDownloads } from '../offline';
import { useMapPacks } from '../useMapPacks';

let mockDb: Awaited<ReturnType<typeof createMigratedTestDatabase>>;
jest.mock('../../db/useAppDatabase', () => ({ useAppDatabase: () => mockDb }));
jest.mock('../offline', () => ({ resumeDownloads: jest.fn() }));
jest.mock('../../crash/recordCaught', () => ({ recordCaught: jest.fn() }));

it('lists the saved areas after a resume that failed, and records why', async () => {
  mockDb = await createMigratedTestDatabase();
  await insertMapPack(mockDb, mapPackFixture('a', 'complete'));
  const refused = new Error('refused');
  jest.mocked(resumeDownloads).mockRejectedValueOnce(refused);

  const hook = await renderHook(() => useMapPacks());

  await waitFor(() => expect(hook.result.current.packs.map((p) => p.id)).toEqual(['a']));
  expect(recordCaught).toHaveBeenCalledWith(refused);
});
