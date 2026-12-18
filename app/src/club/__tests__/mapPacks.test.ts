// Club map packs: downloading the newest ready pack per property and source, offline-safe.
import {
  BASEMAPS,
  CONTOUR_ARCHIVE,
  DAY_MS,
  hostedArchivePackKey,
  type MapPack,
  mapPackUrl,
  PUBLIC_LAND_ARCHIVE,
} from '@huntclub/shared';

import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { CLUB_ID, fakeClubApi, mapPack, PROPERTY_ID } from '../../test-utils/fakeClubApi';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { fakeMapPackFiles } from '../../test-utils/fakeMapPackFiles';
import {
  clubMapPackFileName,
  loadClubMapPacks,
  syncClubMapPacks,
  tidyClubMapPacks,
} from '../mapPacks';

const NOW = Date.parse('2026-11-26T12:00:00Z');
const LATER = NOW + DAY_MS;

async function setup(packs: () => MapPack[], options: { offline?: boolean } = {}) {
  const db = createTestDatabase();
  await migrate(db, migrations);
  const api = fakeClubApi({ mapPacks: packs, ...options });
  const phone = fakeMapPackFiles();
  const sync = (now = NOW) =>
    syncClubMapPacks(db, api, { files: phone.files, env: 'dev' }, CLUB_ID, now);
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
  expect(phone.files.download).toHaveBeenCalledWith([
    { name: 'new.pmtiles', url: mapPackUrl('dev', mapPack('new')), sizeBytes: 48_000_000 },
  ]);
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
      extracts: [],
    },
  ]);
  expect(phone.packs().sort()).toEqual(['img', 'new']);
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
  phone.saved.delete(clubMapPackFileName('p1'));
  expect(await sync(LATER)).toEqual({ downloaded: ['p1'], failed: [] });
  expect(phone.files.download).toHaveBeenCalledTimes(2);
  expect(phone.packs()).toEqual(['p1']);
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
  expect(phone.packs()).toEqual(['p2']);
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
    expect(phone.packs()).toEqual(['home']);
  });

  it("removes a property's deleted pack of one basemap, keeping its other basemap", async () => {
    const aerial = BASEMAPS.aerial.source;
    let packs = [mapPack('topo'), mapPack('img', { source: aerial })];
    const { db, phone, sync } = await setup(() => packs);
    await sync();
    // The Aerial pack deleted; the property and its Topo pack stay.
    packs = [mapPack('topo')];
    await sync(LATER);
    expect((await loadClubMapPacks(db)).map((p) => p.packId)).toEqual(['topo']);
    expect(phone.packs()).toEqual(['topo']);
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
    expect(phone.packs()).toEqual(['p1']);
  });
});

describe("a pack's extracts of the contours and public land", () => {
  const withExtracts = (id: string) => mapPack(id, { contoursBytes: 900, publicLandBytes: 0 });

  it('downloads each extract listed with a size, beside the archive, and saves which', async () => {
    const { db, phone, sync } = await setup(() => [withExtracts('p1')]);
    expect(await sync()).toEqual({ downloaded: ['p1'], failed: [] });
    const pack = mapPack('p1');
    // Public land listed at 0 bytes (the archive does not reach the property): none to fetch.
    expect(phone.files.download).toHaveBeenCalledWith([
      { name: 'p1.pmtiles', url: mapPackUrl('dev', pack), sizeBytes: 48_000_000 },
      {
        name: 'p1.contours.pmtiles',
        url: mapPackUrl('dev', { s3Key: hostedArchivePackKey(pack.s3Key, CONTOUR_ARCHIVE) }),
        sizeBytes: 900,
      },
    ]);
    expect(await loadClubMapPacks(db)).toEqual([
      expect.objectContaining({ packId: 'p1', extracts: ['contours'] }),
    ]);
    expect([...phone.saved].sort()).toEqual(['p1.contours.pmtiles', 'p1.pmtiles']);
  });

  it('downloads the pack again when an extract is missing (a pack saved before extracts)', async () => {
    const { phone, sync } = await setup(() => [withExtracts('p1')]);
    await sync();
    phone.saved.delete('p1.contours.pmtiles');
    expect(await sync(LATER)).toEqual({ downloaded: ['p1'], failed: [] });
    expect(phone.files.download).toHaveBeenCalledTimes(2);
  });

  it('removes the extracts with the pack', async () => {
    let packs = [mapPack('p1', { publicLandBytes: 700 })];
    const { phone, sync } = await setup(() => packs);
    await sync();
    expect(phone.saved).toContain(
      hostedArchivePackKey(clubMapPackFileName('p1'), PUBLIC_LAND_ARCHIVE),
    );
    packs = [];
    await sync(LATER);
    expect([...phone.saved]).toEqual([]);
  });
});
