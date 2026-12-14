// A club admin's map edits in the app: saved on the phone at once, queued in the club outbox
// (as a rename is), sent with the club sync once online, and kept over a download until sent.
// Club details and properties here; stands, zones, mesh ids and refusals in their own files.
import { derivedMeshId, propertyLinePolygon } from '@huntclub/shared';
import { TEST_SQUARE } from '@huntclub/shared/testing';

import { adminPhone, EDIT_NOW, LINE, NEW_ID, newId } from '../../test-utils/clubEdits';
import { CLUB_ID, fakeClubApi, USER_ID } from '../../test-utils/fakeClubApi';
import {
  isQueued,
  queueClubDetails,
  queueProperty,
  queuePropertyDelete,
  reapplyQueuedEdits,
  sendQueuedEdits,
} from '../edits';
import { loadOutbox, putInOutbox } from '../outbox';
import { loadClubs, loadClubPlan } from '../store';
import { syncClub } from '../sync';

describe('club details (Edit club, UI Director 2026-12-11)', () => {
  const DETAILS = { name: 'Oak Ridge North', region: 'EU_868', overdueGraceMinutes: 45 };

  it('saves offline on the phone at once and queues it; a download keeps it; sent with signal', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    const key = await queueClubDetails(db, CLUB_ID, DETAILS, EDIT_NOW);
    expect(key).toBe(`club:${CLUB_ID}`);
    expect((await loadOutbox(db, ['club'])).map((row) => row.key)).toEqual([key]);
    const saved = { name: DETAILS.name, region: DETAILS.region, graceMinutes: 45 };
    expect((await loadClubs(db))[0]).toMatchObject(saved);
    // No signal: still queued, still on the phone.
    expect(
      await sendQueuedEdits(db, fakeClubApi({ admin: true, offline: true }), USER_ID, EDIT_NOW),
    ).toMatchObject({ failed: 1 });
    expect(await isQueued(db, key)).toBe(true);
    // A download (the cloud still has the old name) keeps the edit on the phone until sent.
    await syncClub(db, api, CLUB_ID, EDIT_NOW);
    await reapplyQueuedEdits(db, USER_ID, EDIT_NOW);
    expect((await loadClubs(db))[0]).toMatchObject(saved);
    // Signal: sent once, out of the outbox, and the cloud has the new name.
    await sendQueuedEdits(db, api, USER_ID, EDIT_NOW);
    expect(api.updateClub).toHaveBeenCalledWith(CLUB_ID, DETAILS);
    expect(await isQueued(db, key)).toBe(false);
    await syncClub(db, api, CLUB_ID, EDIT_NOW);
    expect((await loadClubs(db))[0]).toMatchObject(saved);
  });

  it('drops club details the club API refuses (no longer an admin)', async () => {
    const db = await adminPhone();
    const key = await queueClubDetails(db, CLUB_ID, DETAILS, EDIT_NOW);
    expect(await sendQueuedEdits(db, fakeClubApi(), USER_ID, EDIT_NOW)).toMatchObject({
      failed: 0,
      refused: 1,
    });
    expect(await isQueued(db, key)).toBe(false);
  });
});

const HOME = { name: 'Home Farm', boundary: LINE };

describe('properties', () => {
  it('adds a property offline with its own id, then the cloud creates it once', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    const { propertyId, key } = await queueProperty(
      db,
      CLUB_ID,
      { fields: { ...HOME, acreage: 320 } },
      EDIT_NOW,
      newId,
    );
    expect(propertyId).toBe(NEW_ID);
    expect((await loadClubPlan(db, CLUB_ID)).properties).toEqual([
      { id: NEW_ID, meshId: derivedMeshId(NEW_ID), ...HOME, acreage: 320, synced: false },
    ]);

    const offline = fakeClubApi({ admin: true, offline: true });
    expect(await sendQueuedEdits(db, offline, USER_ID)).toMatchObject({ failed: 1, refused: 0 });
    expect(await isQueued(db, key)).toBe(true);

    await sendQueuedEdits(db, api, USER_ID);
    expect(api.createProperty).toHaveBeenCalledTimes(1);
    expect(api.createProperty).toHaveBeenCalledWith(CLUB_ID, {
      ...HOME,
      acreage: 320,
      id: NEW_ID,
      meshId: derivedMeshId(NEW_ID),
    });
    expect(await isQueued(db, key)).toBe(false);
    // The sync brings it back from the cloud, under the id it had here.
    await syncClub(db, api, CLUB_ID, EDIT_NOW + 1);
    expect((await loadClubPlan(db, CLUB_ID)).properties).toEqual([
      expect.objectContaining({ id: NEW_ID, ...HOME, acreage: 320, synced: true }),
    ]);
  });
});

describe('properties', () => {
  it("renames and redraws a saved one, a blank acreage going back to the line's", async () => {
    const api = fakeClubApi({ admin: true, boundary: LINE });
    const db = await adminPhone(api);
    const [saved] = (await loadClubPlan(db, CLUB_ID)).properties;
    const fields = { name: 'Back Forty', boundary: propertyLinePolygon(TEST_SQUARE) };
    await queueProperty(db, CLUB_ID, { propertyId: saved!.id, fields }, EDIT_NOW);
    await queueProperty(db, CLUB_ID, { propertyId: saved!.id, fields: HOME }, EDIT_NOW + 1);
    expect(await loadOutbox(db, ['property'])).toHaveLength(1);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.updateProperty).toHaveBeenCalledTimes(1);
    expect(api.updateProperty).toHaveBeenCalledWith(CLUB_ID, saved!.id, {
      ...HOME,
      acreage: null,
    });
    expect(api.createProperty).not.toHaveBeenCalled();
  });

  it('deletes a property from the phone at once, and from the cloud with signal', async () => {
    const api = fakeClubApi({ admin: true, boundary: LINE });
    const db = await adminPhone(api);
    const [saved] = (await loadClubPlan(db, CLUB_ID)).properties;
    await queuePropertyDelete(db, CLUB_ID, saved!.id, EDIT_NOW);
    expect((await loadClubPlan(db, CLUB_ID)).properties).toEqual([]);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.deleteProperty).toHaveBeenCalledWith(CLUB_ID, saved!.id);
  });

  it('drops an edit the club API refuses (no longer an admin)', async () => {
    const db = await adminPhone();
    const { key } = await queueProperty(db, CLUB_ID, { fields: HOME }, EDIT_NOW, newId);
    expect(await sendQueuedEdits(db, fakeClubApi(), USER_ID)).toMatchObject({
      failed: 0,
      refused: 1,
    });
    expect(await isQueued(db, key)).toBe(false);
  });
});

describe('properties', () => {
  it('still sends a line an app from before properties queued, to the first property', async () => {
    const api = fakeClubApi({ admin: true, boundary: LINE });
    const db = await adminPhone(api);
    const square = propertyLinePolygon(TEST_SQUARE);
    await putInOutbox(
      db,
      {
        key: `line:${CLUB_ID}`,
        kind: 'propertyLine',
        clubId: CLUB_ID,
        payload: { boundary: square },
      },
      EDIT_NOW,
    );
    await reapplyQueuedEdits(db, USER_ID, EDIT_NOW);
    expect((await loadClubPlan(db, CLUB_ID)).properties[0]?.boundary).toEqual(square);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.updateClub).toHaveBeenCalledWith(CLUB_ID, { boundary: square });
    expect(await loadOutbox(db, ['propertyLine'])).toEqual([]);
  });
});
