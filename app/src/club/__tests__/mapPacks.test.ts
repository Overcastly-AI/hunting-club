// Club map packs: downloading the newest ready pack per property and source, offline-safe.
import { BASEMAPS, DAY_MS, type MapPack, mapPackUrl } from '@huntclub/shared';

import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { CLUB_ID, fakeClubApi, mapPack, PROPERTY_ID } from '../../test-utils/fakeClubApi';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { fakeMapPackFiles } from '../../test-utils/fakeMapPackFiles';
import { loadClubMapPacks, syncClubMapPacks, tidyClubMapPacks } from '../mapPacks';

const NOW = Date.parse('2026-11-26T12:00:00Z');
const LATER = NOW + DAY_MS;

async function setup(packs: () => MapPack[], options: { offline?: boolean } = {}) {
  const db = createTestDatabase();
  await migrate(db, migrations);
  const api = fakeClubApi({ mapPacks: packs, ...options });
  const phone = fakeMapPackFiles();
  const sync = (now = NOW) => syncClubMapPacks(db, api, phone.files, 'dev', CLUB_ID, now);
  return { db, api, phone, sync };
}

it('downloads the newest ready pack per source and skips building and failed ones', async () => {
  const aerial = BASEMAPS.aerial.source;
  const { db, phone, sync } = await setup(() => [
    mapPack('old', { builtAt: '2026-11-01T00:00:00.000Z' }),
    mapPack('new'),
    mapPack('img', { source: aerial }),
    mapPack('wip', { status: 'building', expiresAt: '2026-11-27T00:00:00.000Z' }),
    mapPack('bad', { source: 'usgs-other', status: 'failed', reason: 'Too big' }),
  ]);

  expect(await sync()).toEqual({ downloaded: ['new', 'img'], failed: [] });
  // With the size listed, which the download is checked against.
  expect(phone.files.download).toHaveBeenCalledWith(
    mapPackUrl('dev', mapPack('new')),
    'new',
    48_000_000,
  );
  expect(await loadClubMapPacks(db)).toEqual([
    expect.objectContaining({ source: aerial, packId: 'img' }),
    {
      clubId: CLUB_ID,
      propertyId: PROPERTY_ID,
      // Not synced here (the test saves no club): named once the club's properties are.
      propertyName: null,
      source: BASEMAPS.topo.source,
      packId: 'new',
      bounds: mapPack('new').bounds,
      minZoom: 10,
      maxZoom: 16,
      sizeBytes: 48_000_000,
      builtAt: '2026-11-20T08:00:00.000Z',
      downloadedAt: NOW,
    },
  ]);
  expect([...phone.saved].sort()).toEqual(['img', 'new']);
});

it('skips a pack it already has', async () => {
  const { phone, sync } = await setup(() => [mapPack('p1')]);
  await sync();
  expect(await sync(LATER)).toEqual({ downloaded: [], failed: [] });
  expect(phone.files.download).toHaveBeenCalledTimes(1);
});

it('downloads again a pack whose archive has gone from the phone', async () => {
  const { db, phone, sync } = await setup(() => [mapPack('p1')]);
  await sync();
  phone.saved.delete('p1');
  expect(await sync(LATER)).toEqual({ downloaded: ['p1'], failed: [] });
  expect(phone.files.download).toHaveBeenCalledTimes(2);
  expect(phone.saved).toEqual(new Set(['p1']));
  expect(await loadClubMapPacks(db)).toEqual([
    expect.objectContaining({ packId: 'p1', downloadedAt: LATER }),
  ]);
});

it('tidies the folder down to the packs the database lists', async () => {
  const { db, phone, sync } = await setup(() => [mapPack('p1'), mapPack('img', { source: 'x' })]);
  await sync();
  await tidyClubMapPacks(db, phone.files);
  expect(phone.files.tidy).toHaveBeenCalledWith(new Set(['p1', 'img']));
});

it('replaces a rebuilt pack and removes the old file', async () => {
  let packs = [mapPack('p1')];
  const { db, phone, sync } = await setup(() => packs);
  await sync();
  packs = [mapPack('p1'), mapPack('p2', { builtAt: '2026-11-25T00:00:00.000Z' })];

  expect(await sync(LATER)).toEqual({ downloaded: ['p2'], failed: [] });
  expect(await loadClubMapPacks(db)).toEqual([
    expect.objectContaining({ packId: 'p2', downloadedAt: LATER }),
  ]);
  expect([...phone.saved]).toEqual(['p2']);
});

it('keeps the pack on the phone when the new one fails to download', async () => {
  let packs = [mapPack('p1')];
  const { db, phone, sync } = await setup(() => packs);
  await sync();
  packs = [mapPack('p2', { builtAt: '2026-11-25T00:00:00.000Z' })];
  phone.fail(true);

  const result = await sync(LATER);
  expect(result.downloaded).toEqual([]);
  expect(result.failed).toEqual([{ packId: 'p2', error: expect.any(Error) }]);
  expect(await loadClubMapPacks(db)).toEqual([expect.objectContaining({ packId: 'p1' })]);
  expect(phone.files.remove).not.toHaveBeenCalled();
});

it('changes nothing offline', async () => {
  const { db, phone, sync } = await setup(() => [mapPack('p1')], { offline: true });
  await expect(sync()).rejects.toThrow();
  expect(phone.files.download).not.toHaveBeenCalled();
  expect(await loadClubMapPacks(db)).toEqual([]);
});

describe('one pack per property', () => {
  const EAST = '00000000-0000-4000-8000-d00000000002';

  it("keeps each property's newest pack, and removes those of a property that is gone", async () => {
    let packs = [mapPack('home'), mapPack('east', { propertyId: EAST })];
    const { db, phone, sync } = await setup(() => packs);
    expect(await sync()).toEqual({ downloaded: ['home', 'east'], failed: [] });
    expect((await loadClubMapPacks(db)).map((p) => [p.propertyId, p.packId])).toEqual(
      expect.arrayContaining([
        [PROPERTY_ID, 'home'],
        [EAST, 'east'],
      ]),
    );
    // The east property deleted: its pack leaves the list, and its file the phone.
    packs = [mapPack('home')];
    await sync(LATER);
    expect((await loadClubMapPacks(db)).map((p) => p.packId)).toEqual(['home']);
    expect([...phone.saved]).toEqual(['home']);
  });

  it('moves a pack saved before properties to its property, without downloading it again', async () => {
    const { db, phone, sync } = await setup(() => [mapPack('p1')]);
    await sync();
    // As the phone's properties migration leaves it: under the club's old line.
    await db.runAsync(`UPDATE club_map_packs SET property_id = ?`, `line:${CLUB_ID}`);
    expect(await sync(LATER)).toEqual({ downloaded: [], failed: [] });
    expect(phone.files.download).toHaveBeenCalledTimes(1);
    expect(phone.files.remove).not.toHaveBeenCalled();
    expect(await loadClubMapPacks(db)).toEqual([
      expect.objectContaining({ propertyId: PROPERTY_ID, packId: 'p1' }),
    ]);
    expect([...phone.saved]).toEqual(['p1']);
  });
});
