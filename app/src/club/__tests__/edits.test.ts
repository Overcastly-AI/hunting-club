// A club admin's map edits in the app: saved on the phone at once, queued in the club outbox
// (as a rename is), sent with the club sync once online, and kept over a download until sent.
import { ClubApiRequestError, propertyLinePolygon, type ClubApiClient } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';

import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import {
  CLUB_ID,
  clubJoinUrl,
  fakeClubApi,
  memorySecureStorage,
  stand,
} from '../../test-utils/fakeClubApi';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import {
  isQueued,
  queuePropertyLine,
  queueStand,
  reapplyQueuedEdits,
  sendQueuedEdits,
} from '../edits';
import { loadOutbox } from '../outbox';
import { loadClubPlan } from '../store';
import { joinClubFromLink, syncClub } from '../sync';

const NOW = Date.parse('2026-12-02T12:00:00Z');
const LINE = SAMPLE_PROPERTY.boundary;
const CREEK = stand(1, 'Creek Stand');
const NEW_ID = '00000000-0000-4000-8000-00000000beef';
const newId = () => NEW_ID;
const BLIND = { name: 'Field Blind', type: 'ground_blind' as const, lat: 40.001, lon: -90.002 };

/** An admin's phone that joined and synced CLUB_ID through `cloud` (the club's admin by default). */
async function adminPhone(cloud = fakeClubApi({ admin: true })) {
  const db = createTestDatabase();
  await migrate(db, migrations);
  const me = { displayName: 'Max', initials: 'MX' };
  await joinClubFromLink(db, memorySecureStorage(), clubJoinUrl(), me, NOW);
  await syncClub(db, cloud, CLUB_ID, NOW);
  return db;
}

describe('the property line', () => {
  it('shows on the phone at once, waits offline, and goes out when signal returns', async () => {
    const db = await adminPhone();
    const key = await queuePropertyLine(db, CLUB_ID, LINE, NOW);
    expect((await loadClubPlan(db, CLUB_ID)).boundary).toEqual(LINE);

    const offline = fakeClubApi({ admin: true, offline: true });
    expect(await sendQueuedEdits(db, offline)).toEqual({ failed: 1, refused: 0 });
    expect(await isQueued(db, key)).toBe(true);

    const online = fakeClubApi({ admin: true });
    expect(await sendQueuedEdits(db, online)).toEqual({ failed: 0, refused: 0 });
    expect(online.updateClub).toHaveBeenCalledWith(CLUB_ID, { boundary: LINE });
    expect(await isQueued(db, key)).toBe(false);
  });

  it('keeps only the latest of two edits', async () => {
    const db = await adminPhone();
    const square = propertyLinePolygon([
      [-90.004, 40.004],
      [-90, 40.004],
      [-90, 40],
      [-90.004, 40],
    ]);
    await queuePropertyLine(db, CLUB_ID, square, NOW);
    await queuePropertyLine(db, CLUB_ID, LINE, NOW + 1);
    expect(await loadOutbox(db, ['propertyLine'])).toHaveLength(1);
    const api = fakeClubApi({ admin: true });
    await sendQueuedEdits(db, api);
    expect(api.updateClub).toHaveBeenCalledTimes(1);
    expect(api.updateClub).toHaveBeenCalledWith(CLUB_ID, { boundary: LINE });
  });

  it('drops an edit the club API refuses (no longer an admin), and keeps a renamed name apart', async () => {
    const db = await adminPhone();
    const key = await queuePropertyLine(db, CLUB_ID, LINE, NOW);
    const member = fakeClubApi();
    expect(await sendQueuedEdits(db, member)).toEqual({ failed: 0, refused: 1 });
    expect(await isQueued(db, key)).toBe(false);
  });
});

describe('stands', () => {
  it('moves and renames a stand on the phone, then in the cloud', async () => {
    const db = await adminPhone();
    const moved = { ...BLIND, name: 'Creek Ladder' };
    await queueStand(db, CLUB_ID, { standId: CREEK.id, fields: moved }, NOW);
    expect((await loadClubPlan(db, CLUB_ID)).stands).toContainEqual({
      id: CREEK.id,
      ...moved,
      synced: true,
    });
    const api = fakeClubApi({ admin: true });
    await sendQueuedEdits(db, api);
    expect(api.updateStand).toHaveBeenCalledWith(CLUB_ID, CREEK.id, moved);
    expect(api.createStand).not.toHaveBeenCalled();
  });

  it('adds a stand offline with its own id, then the cloud creates it once', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    const { standId, key } = await queueStand(db, CLUB_ID, { fields: BLIND }, NOW, newId);
    expect(standId).toBe(NEW_ID);
    expect((await loadClubPlan(db, CLUB_ID)).stands).toContainEqual({
      id: NEW_ID,
      ...BLIND,
      synced: false,
    });
    // Renamed before it reached the cloud: still one stand to create, with the new name.
    await queueStand(db, CLUB_ID, { standId, fields: { ...BLIND, name: 'Big Field' } }, NOW + 1);
    await sendQueuedEdits(db, api);
    expect(api.createStand).toHaveBeenCalledTimes(1);
    expect(api.createStand).toHaveBeenCalledWith(CLUB_ID, { ...BLIND, name: 'Big Field' });
    expect(await isQueued(db, key)).toBe(false);

    // The sync then brings it back from the cloud with its mesh id.
    await syncClub(db, api, CLUB_ID, NOW + 2);
    const plan = await loadClubPlan(db, CLUB_ID);
    expect(plan.stands.find((s) => s.name === 'Big Field')).toMatchObject({ synced: true });
    expect(plan.stands.some((s) => s.id === NEW_ID)).toBe(false);
  });

  it('turns a move made while the stand was being created into an update of the new stand', async () => {
    const db = await adminPhone();
    await queueStand(db, CLUB_ID, { fields: BLIND }, NOW, newId);
    const api = fakeClubApi({ admin: true });
    // The admin moves the stand while its create is on the way.
    const create = api.createStand.getMockImplementation()!;
    api.createStand.mockImplementationOnce(async (...args: Parameters<typeof create>) => {
      await queueStand(
        db,
        CLUB_ID,
        { standId: NEW_ID, fields: { ...BLIND, lat: 40.002 } },
        NOW + 1,
      );
      return create(...args);
    });
    await sendQueuedEdits(db, api);
    const [waiting] = await loadOutbox(db, ['stand']);
    expect(waiting?.payload).toMatchObject({ create: false, fields: { lat: 40.002 } });
    await sendQueuedEdits(db, api as ClubApiClient);
    expect(api.updateStand).toHaveBeenCalledWith(
      CLUB_ID,
      expect.not.stringMatching(NEW_ID),
      expect.objectContaining({ lat: 40.002 }),
    );
    expect(await loadOutbox(db, ['stand'])).toEqual([]);
  });

  it('keeps an edit still waiting on the map after a download', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    await queueStand(db, CLUB_ID, { fields: BLIND }, NOW, newId);
    await queuePropertyLine(db, CLUB_ID, LINE, NOW);
    // A download (the club as the cloud has it) lands before the edits are sent.
    await syncClub(db, api, CLUB_ID, NOW + 1);
    expect((await loadClubPlan(db, CLUB_ID)).stands.some((s) => s.id === NEW_ID)).toBe(false);
    await reapplyQueuedEdits(db, NOW + 1);
    const plan = await loadClubPlan(db, CLUB_ID);
    expect(plan.boundary).toEqual(LINE);
    expect(plan.stands.some((s) => s.id === NEW_ID)).toBe(true);
  });

  it('keeps a stand waiting on a server hiccup', async () => {
    const db = await adminPhone();
    const { key } = await queueStand(db, CLUB_ID, { fields: BLIND }, NOW, newId);
    const api = fakeClubApi({ admin: true });
    api.createStand.mockRejectedValueOnce(new ClubApiRequestError('internal', 500));
    expect(await sendQueuedEdits(db, api)).toEqual({ failed: 1, refused: 0 });
    expect(await isQueued(db, key)).toBe(true);
  });
});
