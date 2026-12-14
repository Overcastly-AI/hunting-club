// A club admin's stand edits: saved on the phone at once, queued, sent with the club sync.
import { ClubApiRequestError, derivedMeshId } from '@huntclub/shared';

import {
  adminPhone,
  CREEK,
  EDIT_NOW,
  LINE,
  NEW_ID,
  newId,
  sentEdits,
} from '../../test-utils/clubEdits';
import { CLUB_ID, FIELD_BLIND, fakeClubApi, USER_ID } from '../../test-utils/fakeClubApi';
import {
  isQueued,
  queueProperty,
  queueStand,
  queueStandDelete,
  reapplyQueuedEdits,
  sendQueuedEdits,
} from '../edits';
import { loadOutbox } from '../outbox';
import { loadRefusedEdits } from '../refusals';
import { loadClubPlan, loadClubStands } from '../store';
import { syncClub } from '../sync';

describe('stands', () => {
  it('moves and renames a stand on the phone, then in the cloud', async () => {
    const db = await adminPhone();
    const moved = { ...FIELD_BLIND, name: 'Creek Ladder' };
    await queueStand(db, CLUB_ID, { standId: CREEK.id, fields: moved }, EDIT_NOW);
    expect((await loadClubPlan(db, CLUB_ID)).stands).toContainEqual({
      id: CREEK.id,
      ...moved,
      synced: true,
    });
    const api = fakeClubApi({ admin: true });
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.updateStand).toHaveBeenCalledWith(CLUB_ID, CREEK.id, moved);
    expect(api.createStand).not.toHaveBeenCalled();
  });
});

describe('stands', () => {
  it('adds a stand offline with its own id, then the cloud creates it once', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    const { standId, key } = await queueStand(
      db,
      CLUB_ID,
      { fields: FIELD_BLIND },
      EDIT_NOW,
      newId,
    );
    expect(standId).toBe(NEW_ID);
    expect((await loadClubPlan(db, CLUB_ID)).stands).toContainEqual({
      id: NEW_ID,
      ...FIELD_BLIND,
      synced: false,
    });
    // Renamed before it reached the cloud: still one stand to create, with the new name.
    await queueStand(
      db,
      CLUB_ID,
      { standId, fields: { ...FIELD_BLIND, name: 'Big Field' } },
      EDIT_NOW + 1,
    );
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.createStand).toHaveBeenCalledTimes(1);
    expect(api.createStand).toHaveBeenCalledWith(CLUB_ID, {
      ...FIELD_BLIND,
      name: 'Big Field',
      id: NEW_ID,
      meshId: derivedMeshId(NEW_ID),
    });
    expect(await isQueued(db, key)).toBe(false);

    // The sync then brings it back from the cloud, the same stand under the same id.
    await syncClub(db, api, CLUB_ID, EDIT_NOW + 2);
    const plan = await loadClubPlan(db, CLUB_ID);
    expect(plan.stands.filter((s) => s.name === 'Big Field')).toEqual([
      expect.objectContaining({ id: NEW_ID, synced: true }),
    ]);
  });
});

describe('stands', () => {
  it('creates the stand once when its create is sent again (a lost response, two syncs)', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    const { key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    // The club saves it, but the answer never reaches the phone: the create stays queued.
    const create = api.createStand.getMockImplementation()!;
    api.createStand.mockImplementationOnce(async (...args: Parameters<typeof create>) => {
      await create(...args);
      throw new ClubApiRequestError('network', 0);
    });
    expect(await sendQueuedEdits(db, api, USER_ID)).toMatchObject({ failed: 1, refused: 0 });
    expect(await isQueued(db, key)).toBe(true);
    // Two syncs at once send it again: the club answers with the stand it already has.
    await Promise.all([sendQueuedEdits(db, api, USER_ID), sendQueuedEdits(db, api, USER_ID)]);
    expect(api.createStand).toHaveBeenCalledTimes(3);
    expect(await isQueued(db, key)).toBe(false);
    expect((await api.listStands()).filter((s) => s.id === NEW_ID)).toHaveLength(1);
    expect(await api.listStands()).toHaveLength(3);
  });

  it('moves and deletes a new stand under its own id once the club created it', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    await sendQueuedEdits(db, api, USER_ID);
    // No download in between (it failed, or is still on the way): the stand keeps its id here.
    await queueStand(
      db,
      CLUB_ID,
      { standId: NEW_ID, fields: { ...FIELD_BLIND, lat: 40.002 } },
      EDIT_NOW + 1,
    );
    expect(await sendQueuedEdits(db, api, USER_ID)).toMatchObject({ failed: 0, refused: 0 });
    expect(api.updateStand).toHaveBeenCalledWith(
      CLUB_ID,
      NEW_ID,
      expect.objectContaining({ lat: 40.002 }),
    );
    await queueStandDelete(db, CLUB_ID, NEW_ID, EDIT_NOW + 2);
    expect(await sendQueuedEdits(db, api, USER_ID)).toMatchObject({ failed: 0, refused: 0 });
    expect(api.deleteStand).toHaveBeenCalledWith(CLUB_ID, NEW_ID);
    expect(await loadRefusedEdits(db)).toEqual([]);
  });
});

describe('stands', () => {
  it('turns a move made while the stand was being created into an update of the new stand', async () => {
    const db = await adminPhone();
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    const api = fakeClubApi({ admin: true });
    // The admin moves the stand while its create is on the way.
    const create = api.createStand.getMockImplementation()!;
    api.createStand.mockImplementationOnce(async (...args: Parameters<typeof create>) => {
      await queueStand(
        db,
        CLUB_ID,
        { standId: NEW_ID, fields: { ...FIELD_BLIND, lat: 40.002 } },
        EDIT_NOW + 1,
      );
      return create(...args);
    });
    await sendQueuedEdits(db, api, USER_ID);
    const [waiting] = await loadOutbox(db, ['stand']);
    expect(waiting?.payload).toMatchObject({ create: false, fields: { lat: 40.002 } });
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.updateStand).toHaveBeenCalledWith(
      CLUB_ID,
      NEW_ID,
      expect.objectContaining({ lat: 40.002 }),
    );
    expect(await loadOutbox(db, ['stand'])).toEqual([]);
  });

  it('keeps an edit still waiting on the map after a download', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    await queueProperty(
      db,
      CLUB_ID,
      { fields: { name: 'Home Farm', boundary: LINE } },
      EDIT_NOW,
      () => 'home',
    );
    // A download (the club as the cloud has it) lands before the edits are sent.
    await syncClub(db, api, CLUB_ID, EDIT_NOW + 1);
    expect((await loadClubPlan(db, CLUB_ID)).stands.some((s) => s.id === NEW_ID)).toBe(false);
    await reapplyQueuedEdits(db, USER_ID, EDIT_NOW + 1);
    const plan = await loadClubPlan(db, CLUB_ID);
    expect(plan.properties.map((p) => p.boundary)).toEqual([LINE]);
    expect(plan.stands.some((s) => s.id === NEW_ID)).toBe(true);
  });
});

describe('stands', () => {
  it('deletes a saved stand from the phone at once, and from the cloud with signal', async () => {
    const db = await adminPhone();
    const key = await queueStandDelete(db, CLUB_ID, CREEK.id, EDIT_NOW);
    const names = async () => (await loadClubStands(db, CLUB_ID)).map((s) => s.name);
    // Gone from what check-in and the Map tab read, before the cloud has it.
    expect(await names()).toEqual(['Ridge Ladder']);
    const api = fakeClubApi({ admin: true, onRoster: true });
    // A download before the delete is sent keeps it deleted on the phone.
    await syncClub(db, api, CLUB_ID, EDIT_NOW + 1);
    await reapplyQueuedEdits(db, USER_ID, EDIT_NOW + 1);
    expect(await names()).toEqual(['Ridge Ladder']);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.deleteStand).toHaveBeenCalledWith(CLUB_ID, CREEK.id);
    expect(await isQueued(db, key)).toBe(false);
  });

  it('never sends a stand created and deleted offline', async () => {
    const db = await adminPhone();
    const { standId, key } = await queueStand(
      db,
      CLUB_ID,
      { fields: FIELD_BLIND },
      EDIT_NOW,
      newId,
    );
    await queueStandDelete(db, CLUB_ID, standId, EDIT_NOW + 1);
    const api = fakeClubApi({ admin: true });
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.createStand).not.toHaveBeenCalled();
    expect(api.deleteStand).not.toHaveBeenCalled();
    expect(await isQueued(db, key)).toBe(false);
  });
});

describe('stands', () => {
  it('clears a deleted stand from check-ins and harvests there, as the club API does', async () => {
    const db = await adminPhone();
    await db.runAsync(
      `INSERT INTO check_ins (id, member_id, mode, stand_id, checked_in_at, updated_at)
       VALUES ('c1', 'm1', 'stand', ?, ?, ?)`,
      CREEK.id,
      EDIT_NOW,
      EDIT_NOW,
    );
    await db.runAsync(
      `INSERT INTO harvests (id, member_id, species, stand_id, harvested_at, updated_at)
       VALUES ('h1', 'm1', 'deer', ?, ?, ?)`,
      CREEK.id,
      EDIT_NOW,
      EDIT_NOW,
    );
    await queueStandDelete(db, CLUB_ID, CREEK.id, EDIT_NOW);
    expect(await db.getAllAsync('SELECT id, stand_id FROM check_ins')).toEqual([
      { id: 'c1', stand_id: null },
    ]);
    expect(await db.getAllAsync('SELECT id, stand_id FROM harvests')).toEqual([
      { id: 'h1', stand_id: null },
    ]);
  });

  it('keeps a stand waiting on a server hiccup', async () => {
    const db = await adminPhone();
    const { key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    const api = fakeClubApi({ admin: true });
    api.createStand.mockRejectedValueOnce(new ClubApiRequestError('internal', 500));
    expect(await sendQueuedEdits(db, api, USER_ID)).toEqual(sentEdits({ failed: 1 }));
    expect(await isQueued(db, key)).toBe(true);
  });
});
