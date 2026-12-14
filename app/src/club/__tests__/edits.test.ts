// A club admin's map edits in the app: saved on the phone at once, queued in the club outbox
// (as a rename is), sent with the club sync once online, and kept over a download until sent.
import {
  ClubApiRequestError,
  derivedMeshId,
  isDerivedMeshId,
  propertyLinePolygon,
} from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { TEST_SQUARE } from '@huntclub/shared/testing';

import { syncedClubPhone } from '../../test-utils/clubFixture';
import {
  zone,
  CLUB_ID,
  FIELD_BLIND,
  fakeClubApi,
  stand,
  USER_ID,
} from '../../test-utils/fakeClubApi';
import {
  isQueued,
  queueClubDetails,
  queueZone,
  queueZoneDelete,
  queueProperty,
  queuePropertyDelete,
  queueStand,
  queueStandDelete,
  reapplyQueuedEdits,
  renumberingOf,
  sendQueuedEdits,
} from '../edits';
import { loadOutbox, putInOutbox } from '../outbox';
import { dismissRefusedEdit, loadRefusedEdits, NOT_KEPT, refusalNotice } from '../refusals';
import { loadClubs, loadClubZones, loadClubPlan, loadClubStands } from '../store';
import { syncClub } from '../sync';

const NOW = Date.parse('2026-12-02T12:00:00Z');
const LINE = SAMPLE_PROPERTY.boundary;
const CREEK = stand(1, 'Creek Stand');
const NEW_ID = '00000000-0000-4000-8000-00000000beef';
const newId = () => NEW_ID;
const NORTH = zone(101, SAMPLE_PROPERTY.zones.north);
const PLOT = { name: 'Food Plot', boundary: propertyLinePolygon(TEST_SQUARE) };

/** An admin's phone that joined and synced CLUB_ID through `cloud` (the club's admin by default). */
const adminPhone = (cloud = fakeClubApi({ admin: true })) => syncedClubPhone(cloud, NOW);

describe('club details (Edit club, UI Director 2026-12-11)', () => {
  const DETAILS = { name: 'Oak Ridge North', region: 'EU_868', overdueGraceMinutes: 45 };

  it('saves offline on the phone at once and queues it; a download keeps it; sent with signal', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    const key = await queueClubDetails(db, CLUB_ID, DETAILS, NOW);
    expect(key).toBe(`club:${CLUB_ID}`);
    expect((await loadOutbox(db, ['club'])).map((row) => row.key)).toEqual([key]);
    const saved = { name: DETAILS.name, region: DETAILS.region, graceMinutes: 45 };
    expect((await loadClubs(db))[0]).toMatchObject(saved);
    // No signal: still queued, still on the phone.
    expect(
      await sendQueuedEdits(db, fakeClubApi({ admin: true, offline: true }), USER_ID, NOW),
    ).toMatchObject({ failed: 1 });
    expect(await isQueued(db, key)).toBe(true);
    // A download (the cloud still has the old name) keeps the edit on the phone until sent.
    await syncClub(db, api, CLUB_ID, NOW);
    await reapplyQueuedEdits(db, USER_ID, NOW);
    expect((await loadClubs(db))[0]).toMatchObject(saved);
    // Signal: sent once, out of the outbox, and the cloud has the new name.
    await sendQueuedEdits(db, api, USER_ID, NOW);
    expect(api.updateClub).toHaveBeenCalledWith(CLUB_ID, DETAILS);
    expect(await isQueued(db, key)).toBe(false);
    await syncClub(db, api, CLUB_ID, NOW);
    expect((await loadClubs(db))[0]).toMatchObject(saved);
  });

  it('drops club details the club API refuses (no longer an admin)', async () => {
    const db = await adminPhone();
    const key = await queueClubDetails(db, CLUB_ID, DETAILS, NOW);
    expect(await sendQueuedEdits(db, fakeClubApi(), USER_ID, NOW)).toMatchObject({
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
      NOW,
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
    await syncClub(db, api, CLUB_ID, NOW + 1);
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
    await queueProperty(db, CLUB_ID, { propertyId: saved!.id, fields }, NOW);
    await queueProperty(db, CLUB_ID, { propertyId: saved!.id, fields: HOME }, NOW + 1);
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
    await queuePropertyDelete(db, CLUB_ID, saved!.id, NOW);
    expect((await loadClubPlan(db, CLUB_ID)).properties).toEqual([]);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.deleteProperty).toHaveBeenCalledWith(CLUB_ID, saved!.id);
  });

  it('drops an edit the club API refuses (no longer an admin)', async () => {
    const db = await adminPhone();
    const { key } = await queueProperty(db, CLUB_ID, { fields: HOME }, NOW, newId);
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
      NOW,
    );
    await reapplyQueuedEdits(db, USER_ID, NOW);
    expect((await loadClubPlan(db, CLUB_ID)).properties[0]?.boundary).toEqual(square);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.updateClub).toHaveBeenCalledWith(CLUB_ID, { boundary: square });
    expect(await loadOutbox(db, ['propertyLine'])).toEqual([]);
  });
});

describe('stands', () => {
  it('moves and renames a stand on the phone, then in the cloud', async () => {
    const db = await adminPhone();
    const moved = { ...FIELD_BLIND, name: 'Creek Ladder' };
    await queueStand(db, CLUB_ID, { standId: CREEK.id, fields: moved }, NOW);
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
    const { standId, key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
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
      NOW + 1,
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
    await syncClub(db, api, CLUB_ID, NOW + 2);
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
    const { key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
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
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    await sendQueuedEdits(db, api, USER_ID);
    // No download in between (it failed, or is still on the way): the stand keeps its id here.
    await queueStand(
      db,
      CLUB_ID,
      { standId: NEW_ID, fields: { ...FIELD_BLIND, lat: 40.002 } },
      NOW + 1,
    );
    expect(await sendQueuedEdits(db, api, USER_ID)).toMatchObject({ failed: 0, refused: 0 });
    expect(api.updateStand).toHaveBeenCalledWith(
      CLUB_ID,
      NEW_ID,
      expect.objectContaining({ lat: 40.002 }),
    );
    await queueStandDelete(db, CLUB_ID, NEW_ID, NOW + 2);
    expect(await sendQueuedEdits(db, api, USER_ID)).toMatchObject({ failed: 0, refused: 0 });
    expect(api.deleteStand).toHaveBeenCalledWith(CLUB_ID, NEW_ID);
    expect(await loadRefusedEdits(db)).toEqual([]);
  });
});

describe('stands', () => {
  it('turns a move made while the stand was being created into an update of the new stand', async () => {
    const db = await adminPhone();
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    const api = fakeClubApi({ admin: true });
    // The admin moves the stand while its create is on the way.
    const create = api.createStand.getMockImplementation()!;
    api.createStand.mockImplementationOnce(async (...args: Parameters<typeof create>) => {
      await queueStand(
        db,
        CLUB_ID,
        { standId: NEW_ID, fields: { ...FIELD_BLIND, lat: 40.002 } },
        NOW + 1,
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
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    await queueProperty(
      db,
      CLUB_ID,
      { fields: { name: 'Home Farm', boundary: LINE } },
      NOW,
      () => 'home',
    );
    // A download (the club as the cloud has it) lands before the edits are sent.
    await syncClub(db, api, CLUB_ID, NOW + 1);
    expect((await loadClubPlan(db, CLUB_ID)).stands.some((s) => s.id === NEW_ID)).toBe(false);
    await reapplyQueuedEdits(db, USER_ID, NOW + 1);
    const plan = await loadClubPlan(db, CLUB_ID);
    expect(plan.properties.map((p) => p.boundary)).toEqual([LINE]);
    expect(plan.stands.some((s) => s.id === NEW_ID)).toBe(true);
  });
});

describe('stands', () => {
  it('deletes a saved stand from the phone at once, and from the cloud with signal', async () => {
    const db = await adminPhone();
    const key = await queueStandDelete(db, CLUB_ID, CREEK.id, NOW);
    const names = async () => (await loadClubStands(db, CLUB_ID)).map((s) => s.name);
    // Gone from what check-in and the Map tab read, before the cloud has it.
    expect(await names()).toEqual(['Ridge Ladder']);
    const api = fakeClubApi({ admin: true, onRoster: true });
    // A download before the delete is sent keeps it deleted on the phone.
    await syncClub(db, api, CLUB_ID, NOW + 1);
    await reapplyQueuedEdits(db, USER_ID, NOW + 1);
    expect(await names()).toEqual(['Ridge Ladder']);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.deleteStand).toHaveBeenCalledWith(CLUB_ID, CREEK.id);
    expect(await isQueued(db, key)).toBe(false);
  });

  it('never sends a stand created and deleted offline', async () => {
    const db = await adminPhone();
    const { standId, key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    await queueStandDelete(db, CLUB_ID, standId, NOW + 1);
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
      NOW,
      NOW,
    );
    await db.runAsync(
      `INSERT INTO harvests (id, member_id, species, stand_id, harvested_at, updated_at)
       VALUES ('h1', 'm1', 'deer', ?, ?, ?)`,
      CREEK.id,
      NOW,
      NOW,
    );
    await queueStandDelete(db, CLUB_ID, CREEK.id, NOW);
    expect(await db.getAllAsync('SELECT id, stand_id FROM check_ins')).toEqual([
      { id: 'c1', stand_id: null },
    ]);
    expect(await db.getAllAsync('SELECT id, stand_id FROM harvests')).toEqual([
      { id: 'h1', stand_id: null },
    ]);
  });

  it('keeps a stand waiting on a server hiccup', async () => {
    const db = await adminPhone();
    const { key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    const api = fakeClubApi({ admin: true });
    api.createStand.mockRejectedValueOnce(new ClubApiRequestError('internal', 500));
    expect(await sendQueuedEdits(db, api, USER_ID)).toEqual({
      failed: 1,
      mapChanged: 0,
      harvests: 0,
      refused: 0,
      renumbered: [],
      changed: [],
    });
    expect(await isQueued(db, key)).toBe(true);
  });
});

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
    const { zoneId, key } = await queueZone(db, CLUB_ID, { fields: PLOT }, NOW, newId);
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
      {
        failed: 1,
        mapChanged: 0,
        harvests: 0,
        refused: 0,
        renumbered: [],
        changed: [],
      },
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
    await syncClub(db, api, CLUB_ID, NOW + 1);
    const zones = await planZones(db);
    expect(zones.filter((a) => a.name === 'Food Plot')).toEqual([
      expect.objectContaining({ id: NEW_ID, synced: true }),
    ]);
  });
});

describe('zones', () => {
  it('renames and redraws a zone created offline before it reaches the cloud: one create', async () => {
    const { api, db } = await zonePhone();
    const { zoneId } = await queueZone(db, CLUB_ID, { fields: PLOT }, NOW, newId);
    const renamed = { name: 'Bean Field', boundary: SAMPLE_PROPERTY.zones.creek.boundary };
    await queueZone(db, CLUB_ID, { zoneId, fields: renamed }, NOW + 1);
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
    await queueZone(db, CLUB_ID, { zoneId: NORTH.id, fields }, NOW);
    expect(await planZones(db)).toEqual([
      { id: NORTH.id, meshId: NORTH.meshId, ...fields, synced: true },
    ]);
    await sendQueuedEdits(db, api, USER_ID);
    expect(api.updateZone).toHaveBeenCalledWith(CLUB_ID, NORTH.id, fields);
    expect(api.createZone).not.toHaveBeenCalled();
  });

  it('deletes a saved area from the phone at once, and from the cloud with signal', async () => {
    const { api, db } = await zonePhone();
    const key = await queueZoneDelete(db, CLUB_ID, NORTH.id, NOW);
    expect(await planZones(db)).toEqual([]);
    // A download before the delete is sent keeps it deleted on the phone.
    await syncClub(db, api, CLUB_ID, NOW + 1);
    await reapplyQueuedEdits(db, USER_ID, NOW + 1);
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
    await queueZone(db, CLUB_ID, { fields: { ...PLOT, propertyId } }, NOW, newId);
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
    const { zoneId, key } = await queueZone(db, CLUB_ID, { fields: PLOT }, NOW, newId);
    await queueZoneDelete(db, CLUB_ID, zoneId, NOW + 1);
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
    await queueZone(db, CLUB_ID, { fields: PLOT }, NOW, newId);
    const create = api.createZone.getMockImplementation()!;
    api.createZone.mockImplementationOnce(async (...args: Parameters<typeof create>) => {
      await queueZoneDelete(db, CLUB_ID, NEW_ID, NOW + 1);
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
    const key = await queueZoneDelete(db, CLUB_ID, NORTH.id, NOW);
    expect(await sendQueuedEdits(db, fakeClubApi({ zones: [NORTH] }), USER_ID)).toEqual({
      failed: 0,
      mapChanged: 0,
      harvests: 0,
      refused: 1,
      renumbered: [],
      changed: [],
    });
    expect(await isQueued(db, key)).toBe(false);
  });
});

const OTHER_PHONE = { ...FIELD_BLIND, name: 'Other Phone', meshId: derivedMeshId(NEW_ID) };
const meshIdOf = async (db: Awaited<ReturnType<typeof adminPhone>>, name: string) =>
  (await loadClubStands(db, CLUB_ID)).find((s) => s.name === name)?.meshId;

describe('mesh ids for places made offline (the shared rule, @huntclub/shared meshIds.ts)', () => {
  it('gives a new stand its derived id at once, for check-in over the mesh, and keeps it', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    // Check-in lists it before the cloud has it.
    expect(await meshIdOf(db, FIELD_BLIND.name)).toBe(derivedMeshId(NEW_ID));
    // Nothing to announce again.
    expect((await sendQueuedEdits(db, api, USER_ID, NOW)).renumbered).toEqual([]);
    await syncClub(db, api, CLUB_ID, NOW + 1);
    // The club kept the id the radio already used.
    expect(await meshIdOf(db, FIELD_BLIND.name)).toBe(derivedMeshId(NEW_ID));
  });

  it("gets the club's next counted id when another phone's place claimed it first", async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    await api.createStand(CLUB_ID, OTHER_PHONE); // the other phone synced first
    // Reported, so a check-in there is announced again under the new id.
    expect((await sendQueuedEdits(db, api, USER_ID, NOW)).renumbered).toEqual([
      { clubId: CLUB_ID, kind: 'stand', from: derivedMeshId(NEW_ID), to: 3 },
    ]);
    await syncClub(db, api, CLUB_ID, NOW + 1);
    expect(await meshIdOf(db, 'Other Phone')).toBe(derivedMeshId(NEW_ID));
    const mine = await meshIdOf(db, FIELD_BLIND.name);
    expect(mine).toBe(3);
    expect(isDerivedMeshId(mine!)).toBe(false);
  });

  it('reports a zone the club renumbered the same way, as the check-in needs it', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    await queueZone(db, CLUB_ID, { fields: PLOT }, NOW, newId);
    await api.createZone(CLUB_ID, { ...PLOT, name: 'Other Phone', meshId: derivedMeshId(NEW_ID) });
    const { renumbered } = await sendQueuedEdits(db, api, USER_ID, NOW);
    expect(renumbered).toEqual([
      { clubId: CLUB_ID, kind: 'zone', from: derivedMeshId(NEW_ID), to: expect.any(Number) },
    ]);
    const to = renumbered[0]!.to;
    expect(isDerivedMeshId(to)).toBe(false);
    expect(renumberingOf(CLUB_ID, renumbered)).toEqual({
      stands: new Map(),
      zones: new Map([[derivedMeshId(NEW_ID), to]]),
    });
    expect(renumberingOf('00000000-0000-4000-8000-0000000000aa', renumbered)).toBeUndefined();
  });
});

describe('mesh ids for places made offline (the shared rule, @huntclub/shared meshIds.ts)', () => {
  it('waits for the club to give one when a place here already has its id (never two)', async () => {
    const api = fakeClubApi({ admin: true });
    await api.createStand(CLUB_ID, OTHER_PHONE);
    const db = await adminPhone(api);
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    expect(await meshIdOf(db, FIELD_BLIND.name)).toBeUndefined();
    // It is still on the editor's map, waiting for signal.
    expect((await loadClubPlan(db, CLUB_ID)).stands).toContainEqual({
      id: NEW_ID,
      ...FIELD_BLIND,
      synced: false,
    });
    // Never on the radio under the derived id (the other place has it): nothing to announce.
    expect((await sendQueuedEdits(db, api, USER_ID, NOW)).renumbered).toEqual([]);
    await syncClub(db, api, CLUB_ID, NOW + 1);
    expect(await meshIdOf(db, FIELD_BLIND.name)).toBe(3);
  });

  it("keeps a saved stand's counted id when it is moved", async () => {
    const db = await adminPhone();
    await queueStand(
      db,
      CLUB_ID,
      { standId: CREEK.id, fields: { ...FIELD_BLIND, name: CREEK.name } },
      NOW,
    );
    expect(await meshIdOf(db, CREEK.name)).toBe(CREEK.meshId);
  });
});

const STAND_TITLE = 'Stand “Field Blind” not saved';

describe('edits the club API refuses', () => {
  it.each([
    [
      'no longer an admin',
      new ClubApiRequestError('forbidden', 403),
      'Only club admins can change the stand.',
    ],
    [
      'a stand it will not take',
      // The club API's own words are never shown: ours say what happened and what to do.
      new ClubApiRequestError('invalid', 400, 'Too far from the property line'),
      "The club service didn't accept the stand. Check it and try again.",
    ],
    [
      'a conflict',
      new ClubApiRequestError('conflict', 409),
      'It conflicts with what the club already has.',
    ],
    [
      'a club that lapsed',
      new ClubApiRequestError('club_inactive', 403),
      'Club features are paused until the club renews.',
    ],
    [
      'a stand gone from the club',
      new ClubApiRequestError('not_found', 404),
      'The stand is no longer on the club map.',
    ],
  ])('%s: discards it, never sends it again, and says what and why', async (_kind, error, why) => {
    const db = await adminPhone();
    const { key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    const api = fakeClubApi({ admin: true });
    api.createStand.mockRejectedValueOnce(error);
    expect(await sendQueuedEdits(db, api, USER_ID, NOW + 5)).toEqual({
      failed: 0,
      mapChanged: 0,
      harvests: 0,
      refused: 1,
      renumbered: [],
      changed: [],
    });
    expect(await isQueued(db, key)).toBe(false);

    const [refusal, ...more] = await loadRefusedEdits(db);
    expect(more).toEqual([]);
    expect(refusal).toMatchObject({
      key,
      clubId: CLUB_ID,
      kind: 'stand',
      deleted: false,
      name: FIELD_BLIND.name,
      code: error.code,
      refusedAt: NOW + 5,
    });
    expect(refusalNotice(refusal!)).toEqual({ title: STAND_TITLE, body: `${why} ${NOT_KEPT}` });

    // Not retried: the next sync sends nothing.
    expect(await sendQueuedEdits(db, api, USER_ID, NOW + 6)).toEqual({
      failed: 0,
      mapChanged: 0,
      harvests: 0,
      refused: 0,
      renumbered: [],
      changed: [],
    });
    expect(api.createStand).toHaveBeenCalledTimes(1);
  });
});

describe('edits the club API refuses', () => {
  it.each([
    ['no signal', new ClubApiRequestError('network', 0)],
    ['an expired sign-in', new ClubApiRequestError('not_authenticated', 401)],
    ['a rate limit', new ClubApiRequestError('internal', 429)],
    ['a server hiccup', new ClubApiRequestError('internal', 500)],
    ['a timeout', new ClubApiRequestError('network', 0, 'the club service did not answer in time')],
    // Answers that are not the club API's own (no error code it knows): never a refusal.
    ['a proxy timeout', new ClubApiRequestError('bad_response', 408)],
    ["a captive portal's sign-in page", new ClubApiRequestError('bad_response', 403)],
    ["a proxy's sign-in", new ClubApiRequestError('bad_response', 407)],
    ['a missing deployment setting', new ClubApiRequestError('not_configured', 503)],
  ])('%s: keeps it waiting, with no note', async (_kind, error) => {
    const db = await adminPhone();
    const { key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    const api = fakeClubApi({ admin: true });
    api.createStand.mockRejectedValueOnce(error);
    expect(await sendQueuedEdits(db, api, USER_ID, NOW)).toEqual({
      failed: 1,
      mapChanged: 0,
      harvests: 0,
      refused: 0,
      renumbered: [],
      changed: [],
    });
    expect(await isQueued(db, key)).toBe(true);
    expect(await loadRefusedEdits(db)).toEqual([]);
  });
});

describe('edits the club API refuses', () => {
  it('keeps an edit the club map moved under waiting, with no note, and says so', async () => {
    const db = await adminPhone();
    const { key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    const api = fakeClubApi({ admin: true });
    api.createStand.mockRejectedValueOnce(
      new ClubApiRequestError('map_changed', 409, 'the club map changed meanwhile; try again'),
    );
    expect(await sendQueuedEdits(db, api, USER_ID, NOW)).toMatchObject({
      failed: 1,
      mapChanged: 1,
      harvests: 0,
      refused: 0,
    });
    expect(await isQueued(db, key)).toBe(true);
    expect(await loadRefusedEdits(db)).toEqual([]);
    // Sent again, it goes.
    expect(await sendQueuedEdits(db, api, USER_ID, NOW + 1)).toMatchObject({
      failed: 0,
      refused: 0,
    });
    expect(await isQueued(db, key)).toBe(false);
  });

  it('drops a stand delete the club API refuses, names it, and the next download brings it back', async () => {
    const db = await adminPhone();
    const key = await queueStandDelete(db, CLUB_ID, CREEK.id, NOW);
    const member = fakeClubApi({ onRoster: true });
    expect(await sendQueuedEdits(db, member, USER_ID, NOW + 1)).toEqual({
      failed: 0,
      mapChanged: 0,
      harvests: 0,
      refused: 1,
      renumbered: [],
      changed: [],
    });
    expect(await isQueued(db, key)).toBe(false);
    expect((await loadRefusedEdits(db)).map(refusalNotice)).toEqual([
      {
        title: 'Stand “Creek Stand” not deleted',
        body: `Only club admins can change the stand. ${NOT_KEPT}`,
      },
    ]);
    // The next download shows the club as it is: the stand is back.
    await syncClub(db, member, CLUB_ID, NOW + 2);
    expect((await loadClubStands(db, CLUB_ID)).map((s) => s.name)).toContain('Creek Stand');
  });
});

describe('edits the club API refuses', () => {
  it('names a refused property, and a zone delete as not deleted', async () => {
    const db = await adminPhone(fakeClubApi({ admin: true, zones: [NORTH] }));
    await queueProperty(db, CLUB_ID, { fields: { name: 'Home Farm', boundary: LINE } }, NOW);
    await queueZoneDelete(db, CLUB_ID, NORTH.id, NOW + 1);
    const member = fakeClubApi({ zones: [NORTH] });
    expect(await sendQueuedEdits(db, member, USER_ID, NOW + 2)).toEqual({
      failed: 0,
      mapChanged: 0,
      harvests: 0,
      refused: 2,
      renumbered: [],
      changed: [],
    });
    expect((await loadRefusedEdits(db)).map(refusalNotice)).toEqual([
      {
        title: 'Property “Home Farm” not saved',
        body: `Only club admins can change the property. ${NOT_KEPT}`,
      },
      {
        title: 'Zone “North 40” not deleted',
        body: `Only club admins can change the zone. ${NOT_KEPT}`,
      },
    ]);
  });
});

describe('edits the club API refuses', () => {
  it('sends a newer edit made while the refused one was on the way, with no note', async () => {
    const db = await adminPhone();
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, newId);
    const api = fakeClubApi({ admin: true });
    api.createStand.mockImplementationOnce(async () => {
      await queueStand(
        db,
        CLUB_ID,
        { standId: NEW_ID, fields: { ...FIELD_BLIND, lat: 40.002 } },
        NOW,
      );
      throw new ClubApiRequestError('invalid', 400, 'Too far from the property line');
    });
    expect(await sendQueuedEdits(db, api, USER_ID, NOW)).toEqual({
      failed: 0,
      mapChanged: 0,
      harvests: 0,
      refused: 1,
      renumbered: [],
      changed: [],
    });
    expect(await loadRefusedEdits(db)).toEqual([]);
    await sendQueuedEdits(db, api, USER_ID, NOW + 1);
    expect(api.createStand).toHaveBeenLastCalledWith(
      CLUB_ID,
      expect.objectContaining({ lat: 40.002 }),
    );
    expect(await loadOutbox(db, ['stand'])).toEqual([]);
  });

  it('keeps the note until it is dismissed', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    const { key } = await queueProperty(
      db,
      CLUB_ID,
      { fields: { name: 'Home Farm', boundary: LINE } },
      NOW,
    );
    await sendQueuedEdits(db, fakeClubApi(), USER_ID, NOW);
    expect(await loadRefusedEdits(db)).toHaveLength(1);
    // A later sync (the club as it is) leaves it for the hunter to read.
    await syncClub(db, api, CLUB_ID, NOW + 1);
    expect(await loadRefusedEdits(db)).toHaveLength(1);
    await dismissRefusedEdit(db, key);
    expect(await loadRefusedEdits(db)).toEqual([]);
  });
});
