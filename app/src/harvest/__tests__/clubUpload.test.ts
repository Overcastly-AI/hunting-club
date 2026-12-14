// A harvest shared with the club reaches the club API (UI Director H03): queued in the club
// outbox, sent with signal, never sent again once the club refused it, and saved once however
// often it is sent (the phone's id).
import { CheckInMode } from '@huntclub/mesh';
import { ClubApiRequestError, refusalWords } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';

import { sendQueuedEdits } from '../../club/edits';
import { loadOutbox } from '../../club/outbox';
import { loadRefusedEdits, refusalNotice, STILL_ON_PHONE } from '../../club/refusals';
import { markClubLeft } from '../../club/store';
import type { SqlDatabase } from '../../db/types';
import { syncedClubPhone } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  fakeClubApi,
  OTHER_USER_ID,
  stand,
  USER_ID,
  zone,
} from '../../test-utils/fakeClubApi';
import { harvestUploadKey, queueHarvestUpload, type SharedPlace } from '../clubUpload';
import { insertHarvest, listHarvests, type LocalHarvest } from '../harvests';

const NOW = Date.parse('2026-12-12T12:00:00Z');
const TAKEN = NOW - 3_600_000;
const CREEK = stand(1, 'Creek Stand');
const NORTH = zone(101, SAMPLE_PROPERTY.zones.north);
const PIN = { lat: 40.0005, lon: -90.0005 };
const EXACT: SharedPlace = { zoneOnly: false };

/** A member's phone that joined and synced the club (its stands and zones on the phone). */
const memberPhone = () => syncedClubPhone(fakeClubApi({ onRoster: true, zones: [NORTH] }), NOW);

/** A deer logged at Creek Stand in the North zone, shared with the club over the radio. */
async function logDeer(db: SqlDatabase): Promise<LocalHarvest> {
  await insertHarvest(
    db,
    {
      species: 'Deer',
      sex: 'male',
      notes: '8 point',
      placeMode: CheckInMode.Stand,
      placeLabel: 'Creek Stand',
      pin: PIN,
      standMeshId: CREEK.meshId,
      zoneMeshId: NORTH.meshId,
      sharedWith: 'club',
      sharedAt: TAKEN,
      harvestedAt: TAKEN,
    },
    TAKEN,
  );
  return (await listHarvests(db))[0]!;
}

const uploadOf = async (db: SqlDatabase) => (await listHarvests(db))[0]?.clubUpload;

it('queues the upload offline, waits with no signal, then the club saves it', async () => {
  const db = await memberPhone();
  const deer = await logDeer(db);
  const key = await queueHarvestUpload(db, CLUB_ID, deer, EXACT, USER_ID, NOW);
  expect(key).toBe(harvestUploadKey(CLUB_ID, deer.id));
  expect(await uploadOf(db)).toBe('queued');

  const offline = fakeClubApi({ onRoster: true, offline: true });
  expect(await sendQueuedEdits(db, offline, USER_ID, NOW)).toMatchObject({
    failed: 1,
    harvests: 0,
  });
  expect(await uploadOf(db)).toBe('queued');
  expect((await loadOutbox(db, ['harvest'])).map((e) => e.key)).toEqual([key]);

  const api = fakeClubApi({ onRoster: true });
  const sent = await sendQueuedEdits(db, api, USER_ID, NOW);
  // Not a map edit: nothing tells the club its map changed.
  expect(sent).toMatchObject({ failed: 0, refused: 0, harvests: 1, changed: [] });
  expect(api.createHarvest).toHaveBeenCalledWith(CLUB_ID, {
    id: deer.id,
    species: 'Deer',
    sex: 'male',
    notes: '8 point',
    shared: true,
    harvestedAt: new Date(TAKEN).toISOString(),
    lat: PIN.lat,
    lon: PIN.lon,
    standId: CREEK.id,
    areaId: NORTH.id,
  });
  expect(await uploadOf(db)).toBe('uploaded');
  expect(await loadOutbox(db, ['harvest'])).toEqual([]);
  expect(await api.listHarvests()).toEqual([
    expect.objectContaining({ id: deer.id, clubId: CLUB_ID, species: 'Deer', standId: CREEK.id }),
  ]);
  // Nothing more to send.
  await sendQueuedEdits(db, api, USER_ID, NOW);
  expect(api.createHarvest).toHaveBeenCalledTimes(1);
});

it('sends the same harvest again after a lost response, and the club keeps one', async () => {
  const db = await memberPhone();
  const deer = await logDeer(db);
  await queueHarvestUpload(db, CLUB_ID, deer, EXACT, USER_ID, NOW);
  const api = fakeClubApi({ onRoster: true });
  const create = api.createHarvest.getMockImplementation()!;
  // The club saved it, but the answer never reached the phone (weak signal).
  api.createHarvest.mockImplementationOnce(async (...args) => {
    await create(...args);
    throw new ClubApiRequestError('network', 0);
  });
  expect(await sendQueuedEdits(db, api, USER_ID, NOW)).toMatchObject({ failed: 1 });
  expect(await uploadOf(db)).toBe('queued');

  expect(await sendQueuedEdits(db, api, USER_ID, NOW)).toMatchObject({ failed: 0, harvests: 1 });
  expect(api.createHarvest).toHaveBeenCalledTimes(2);
  expect(api.createHarvest.mock.calls[1]![1]).toMatchObject({ id: deer.id });
  expect((await api.listHarvests()).map((h) => h.id)).toEqual([deer.id]);
  expect(await uploadOf(db)).toBe('uploaded');
});

it('waits for the account that shared it: another signed in never uploads it as theirs', async () => {
  const db = await memberPhone();
  await queueHarvestUpload(db, CLUB_ID, await logDeer(db), EXACT, USER_ID, NOW);
  const api = fakeClubApi({ onRoster: true });
  expect(await sendQueuedEdits(db, api, OTHER_USER_ID, NOW)).toMatchObject({ harvests: 0 });
  expect(api.createHarvest).not.toHaveBeenCalled();
  expect(await uploadOf(db)).toBe('queued');

  expect(await sendQueuedEdits(db, api, USER_ID, NOW)).toMatchObject({ harvests: 1 });
  expect(await uploadOf(db)).toBe('uploaded');
});

it('leaving the club drops its waiting upload: the harvest is on this phone only', async () => {
  const db = await memberPhone();
  await queueHarvestUpload(db, CLUB_ID, await logDeer(db), EXACT, USER_ID, NOW);
  await markClubLeft(db, CLUB_ID);
  expect(await loadOutbox(db, ['harvest'])).toEqual([]);
  expect(await uploadOf(db)).toBeUndefined();
  // Signed in again later: nothing is sent to a club already left.
  const api = fakeClubApi({ onRoster: true });
  await sendQueuedEdits(db, api, USER_ID, NOW);
  expect(api.createHarvest).not.toHaveBeenCalled();
});

it('stops at a refusal: the row says so, a note says why, and it is never sent again', async () => {
  const db = await memberPhone();
  const deer = await logDeer(db);
  await queueHarvestUpload(db, CLUB_ID, deer, EXACT, USER_ID, NOW);
  const api = fakeClubApi({ onRoster: true, harvestRefusal: 'forbidden' });
  expect(await sendQueuedEdits(db, api, USER_ID, NOW)).toMatchObject({
    failed: 0,
    refused: 1,
    harvests: 1,
  });
  expect(await uploadOf(db)).toBe('refused');
  expect(await loadOutbox(db, ['harvest'])).toEqual([]);
  const [note] = await loadRefusedEdits(db);
  expect(note).toMatchObject({ kind: 'harvest', name: 'Deer', code: 'forbidden' });
  expect(refusalNotice(note!)).toEqual({
    title: 'Harvest “Deer” not saved',
    body: `${refusalWords({ code: 'forbidden' }, 'harvest', true)} ${STILL_ON_PHONE}`,
  });
  // The harvest itself stays on the phone, shared over the radio as it was.
  expect((await listHarvests(db))[0]).toMatchObject({ id: deer.id, sharedWith: 'club' });

  await sendQueuedEdits(db, api, USER_ID, NOW);
  expect(api.createHarvest).toHaveBeenCalledTimes(1);
});

it('under Zone only sends the zone alone, as the radio share did: no pin, no stand', async () => {
  const db = await memberPhone();
  const deer = await logDeer(db);
  await queueHarvestUpload(
    db,
    CLUB_ID,
    deer,
    { zoneOnly: true, where: { zoneId: NORTH.meshId } },
    USER_ID,
    NOW,
  );
  const api = fakeClubApi({ onRoster: true });
  await sendQueuedEdits(db, api, USER_ID, NOW);
  const fields = api.createHarvest.mock.calls[0]![1];
  expect(fields).toMatchObject({ id: deer.id, areaId: NORTH.id });
  expect(fields).not.toHaveProperty('lat');
  expect(fields).not.toHaveProperty('lon');
  expect(fields).not.toHaveProperty('standId');
});
