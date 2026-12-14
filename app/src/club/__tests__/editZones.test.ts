// A club admin's zone edits: saved on the phone at once, queued, sent with the club sync.
import { derivedMeshId } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';

import {
  adminPhone,
  EDIT_NOW,
  NEW_ID,
  newId,
  NORTH,
  PLOT,
  sentEdits,
} from '../../test-utils/clubEdits';
import { CLUB_ID, fakeClubApi, USER_ID } from '../../test-utils/fakeClubApi';
import {
  isQueued,
  queueZone,
  queueZoneDelete,
  reapplyQueuedEdits,
  sendQueuedEdits,
} from '../edits';
import { loadOutbox } from '../outbox';
import { loadClubZones, loadClubPlan } from '../store';
import { syncClub } from '../sync';

/** An admin's phone whose club has North 40, synced through `api`. */
const zonePhone = async (api = fakeClubApi({ admin: true, zones: [NORTH] })) => ({
  api,
  db: await adminPhone(api),
});
const planZones = async (db: Awaited<ReturnType<typeof adminPhone>>) =>
  (await loadClubPlan(db, CLUB_ID)).zones;

describe('zones', () => {
  it('keeps the club zones on the phone from the sync, for offline use', async () => {
    const { db } = await zonePhone();
    expect(await planZones(db)).toEqual([
      {
        id: NORTH.id,
        meshId: NORTH.meshId,
        name: 'North 40',
        boundary: NORTH.boundary,
        synced: true,
      },
    ]);
    // Check-in uses it by its mesh id.
    expect(await loadClubZones(db, CLUB_ID)).toEqual([
      { meshId: 101, name: 'North 40', boundary: NORTH.boundary },
    ]);
  });
});

describe('zones', () => {
  it('adds a zone offline with its own id, then the cloud creates it once', async () => {
    const { api, db } = await zonePhone();
    const { zoneId, key } = await queueZone(db, CLUB_ID, { fields: PLOT }, EDIT_NOW, newId);
    expect(zoneId).toBe(NEW_ID);
    expect(await planZones(db)).toContainEqual({
      id: NEW_ID,
      meshId: derivedMeshId(NEW_ID),
      ...PLOT,
      synced: false,
    });
    // On the radio at once, by its derived mesh id (the shared rule), before the cloud has it.
    expect(await loadClubZones(db, CLUB_ID)).toContainEqual({
      meshId: derivedMeshId(NEW_ID),
      ...PLOT,
    });

    expect(await sendQueuedEdits(db, fakeClubApi({ admin: true, offline: true }), USER_ID)).toEqual(
      sentEdits({ failed: 1 }),
    );
    expect(await isQueued(db, key)).toBe(true);

    await sendQueuedEdits(db, api, USER_ID);
    expect(api.createZone).toHaveBeenCalledTimes(1);
    expect(api.createZone).toHaveBeenCalledWith(CLUB_ID, {
      ...PLOT,
      id: NEW_ID,
      meshId: derivedMeshId(NEW_ID),
    });
    expect(await isQueued(db, key)).toBe(false);
    await syncClub(db, api, CLUB_ID, EDIT_NOW + 1);
    const zones = await planZones(db);
    expect(zones.filter((a) => a.name === 'Food Plot')).toEqual([
      expect.objectContaining({ id: NEW_ID, synced: true }),
    ]);
  });
});

describe('zones', () => {
  it('renames and redraws a zone created offline before it reaches the cloud: one create', async () => {
    const { api, db } = await zonePhone();
    const { zoneId } = await queueZone(db, CLUB_ID, { fields: PLOT }, EDIT_NOW, newId);
    const renamed = { name: 'Bean Field', boundary: SAMPLE_PROPERTY.zones.creek.boundary };
    await queueZone(db, CLUB_ID, { zoneId, fields: renamed }, EDIT_NOW + 1);
    expect(await loadOutbox(db, ['zone'])).toHaveLength(1);
    expect(await planZones(db)).toContainEqual({
      id: NEW_ID,
      meshId: derivedMeshId(NEW_ID),
      ...renamed,
      synced: false,
    });
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.createZone).toHaveBeenCalledTimes(1);
    expect(api.createZone).toHaveBeenCalledWith(CLUB_ID, {
      ...renamed,
      id: NEW_ID,
      meshId: derivedMeshId(NEW_ID),
    });
    expect(api.updateZone).not.toHaveBeenCalled();
  });

  it('renames and redraws a saved area on the phone, then in the cloud', async () => {
    const { api, db } = await zonePhone();
    const fields = { name: 'North Forty', boundary: PLOT.boundary };
    await queueZone(db, CLUB_ID, { zoneId: NORTH.id, fields }, EDIT_NOW);
    expect(await planZones(db)).toEqual([
      { id: NORTH.id, meshId: NORTH.meshId, ...fields, synced: true },
    ]);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.updateZone).toHaveBeenCalledWith(CLUB_ID, NORTH.id, fields);
    expect(api.createZone).not.toHaveBeenCalled();
  });

  it('deletes a saved area from the phone at once, and from the cloud with signal', async () => {
    const { api, db } = await zonePhone();
    const key = await queueZoneDelete(db, CLUB_ID, NORTH.id, EDIT_NOW);
    expect(await planZones(db)).toEqual([]);
    // A download before the delete is sent keeps it deleted on the phone.
    await syncClub(db, api, CLUB_ID, EDIT_NOW + 1);
    await reapplyQueuedEdits(db, USER_ID, EDIT_NOW + 1);
    expect(await planZones(db)).toEqual([]);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.deleteZone).toHaveBeenCalledWith(CLUB_ID, NORTH.id);
    expect(await isQueued(db, key)).toBe(false);
  });
});

describe('zones', () => {
  it("keeps a zone's property on the phone, and lets the club place it by where it lies", async () => {
    const { api, db } = await zonePhone();
    const propertyId = 'property-made-offline';
    await queueZone(db, CLUB_ID, { fields: { ...PLOT, propertyId } }, EDIT_NOW, newId);
    expect(await planZones(db)).toContainEqual(expect.objectContaining({ id: NEW_ID, propertyId }));
    await sendQueuedEdits(db, api, USER_ID);
    // The club API homes the zone itself, by where it lies.
    expect(api.createZone).toHaveBeenCalledWith(CLUB_ID, {
      ...PLOT,
      id: NEW_ID,
      meshId: derivedMeshId(NEW_ID),
    });
  });

  it('never sends a zone created and deleted offline', async () => {
    const { api, db } = await zonePhone();
    const { zoneId, key } = await queueZone(db, CLUB_ID, { fields: PLOT }, EDIT_NOW, newId);
    await queueZoneDelete(db, CLUB_ID, zoneId, EDIT_NOW + 1);
    expect(await planZones(db)).toEqual([
      {
        id: NORTH.id,
        meshId: NORTH.meshId,
        name: 'North 40',
        boundary: NORTH.boundary,
        synced: true,
      },
    ]);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.createZone).not.toHaveBeenCalled();
    expect(api.deleteZone).not.toHaveBeenCalled();
    expect(await isQueued(db, key)).toBe(false);
  });
});

describe('zones', () => {
  it('deletes the new zone in the cloud when it was deleted while its create was on the way', async () => {
    const { api, db } = await zonePhone();
    await queueZone(db, CLUB_ID, { fields: PLOT }, EDIT_NOW, newId);
    const create = api.createZone.getMockImplementation()!;
    api.createZone.mockImplementationOnce(async (...args: Parameters<typeof create>) => {
      await queueZoneDelete(db, CLUB_ID, NEW_ID, EDIT_NOW + 1);
      return create(...args);
    });
    await sendQueuedEdits(db, api, USER_ID);
    const [waiting] = await loadOutbox(db, ['zone']);
    expect(waiting?.payload).toMatchObject({ create: false, delete: true });
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.deleteZone).toHaveBeenCalledWith(CLUB_ID, NEW_ID);
    expect(await loadOutbox(db, ['zone'])).toEqual([]);
    expect(await api.listZones()).toEqual([NORTH]);
  });

  it('drops a zone edit the club API refuses (no longer an admin)', async () => {
    const { db } = await zonePhone();
    const key = await queueZoneDelete(db, CLUB_ID, NORTH.id, EDIT_NOW);
    expect(await sendQueuedEdits(db, fakeClubApi({ zones: [NORTH] }), USER_ID)).toEqual(
      sentEdits({ refused: 1 }),
    );
    expect(await isQueued(db, key)).toBe(false);
  });
});
