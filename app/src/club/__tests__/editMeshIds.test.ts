// Mesh ids for places an admin makes offline (the shared rule, @huntclub/shared meshIds.ts).
import { derivedMeshId, isDerivedMeshId } from '@huntclub/shared';

import { adminPhone, CREEK, EDIT_NOW, NEW_ID, newId, PLOT } from '../../test-utils/clubEdits';
import { CLUB_ID, FIELD_BLIND, fakeClubApi, USER_ID } from '../../test-utils/fakeClubApi';
import { queueZone, queueStand, renumberingOf, sendQueuedEdits } from '../edits';
import { loadClubPlan, loadClubStands } from '../store';
import { syncClub } from '../sync';

const OTHER_PHONE = { ...FIELD_BLIND, name: 'Other Phone', meshId: derivedMeshId(NEW_ID) };
const meshIdOf = async (db: Awaited<ReturnType<typeof adminPhone>>, name: string) =>
  (await loadClubStands(db, CLUB_ID)).find((s) => s.name === name)?.meshId;

describe('mesh ids for places made offline (the shared rule, @huntclub/shared meshIds.ts)', () => {
  it('gives a new stand its derived id at once, for check-in over the mesh, and keeps it', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    // Check-in lists it before the cloud has it.
    expect(await meshIdOf(db, FIELD_BLIND.name)).toBe(derivedMeshId(NEW_ID));
    // Nothing to announce again.
    expect((await sendQueuedEdits(db, api, USER_ID, EDIT_NOW)).renumbered).toEqual([]);
    await syncClub(db, api, CLUB_ID, EDIT_NOW + 1);
    // The club kept the id the radio already used.
    expect(await meshIdOf(db, FIELD_BLIND.name)).toBe(derivedMeshId(NEW_ID));
  });

  it("gets the club's next counted id when another phone's place claimed it first", async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    await api.createStand(CLUB_ID, OTHER_PHONE); // the other phone synced first
    // Reported, so a check-in there is announced again under the new id.
    expect((await sendQueuedEdits(db, api, USER_ID, EDIT_NOW)).renumbered).toEqual([
      { clubId: CLUB_ID, kind: 'stand', from: derivedMeshId(NEW_ID), to: 3 },
    ]);
    await syncClub(db, api, CLUB_ID, EDIT_NOW + 1);
    expect(await meshIdOf(db, 'Other Phone')).toBe(derivedMeshId(NEW_ID));
    const mine = await meshIdOf(db, FIELD_BLIND.name);
    expect(mine).toBe(3);
    expect(isDerivedMeshId(mine!)).toBe(false);
  });

  it('reports a zone the club renumbered the same way, as the check-in needs it', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    await queueZone(db, CLUB_ID, { fields: PLOT }, EDIT_NOW, newId);
    await api.createZone(CLUB_ID, { ...PLOT, name: 'Other Phone', meshId: derivedMeshId(NEW_ID) });
    const { renumbered } = await sendQueuedEdits(db, api, USER_ID, EDIT_NOW);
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
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    expect(await meshIdOf(db, FIELD_BLIND.name)).toBeUndefined();
    // It is still on the editor's map, waiting for signal.
    expect((await loadClubPlan(db, CLUB_ID)).stands).toContainEqual({
      id: NEW_ID,
      ...FIELD_BLIND,
      synced: false,
    });
    // Never on the radio under the derived id (the other place has it): nothing to announce.
    expect((await sendQueuedEdits(db, api, USER_ID, EDIT_NOW)).renumbered).toEqual([]);
    await syncClub(db, api, CLUB_ID, EDIT_NOW + 1);
    expect(await meshIdOf(db, FIELD_BLIND.name)).toBe(3);
  });

  it("keeps a saved stand's counted id when it is moved", async () => {
    const db = await adminPhone();
    await queueStand(
      db,
      CLUB_ID,
      { standId: CREEK.id, fields: { ...FIELD_BLIND, name: CREEK.name } },
      EDIT_NOW,
    );
    expect(await meshIdOf(db, CREEK.name)).toBe(CREEK.meshId);
  });
});
