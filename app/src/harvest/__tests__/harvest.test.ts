import type { HarvestSharer, OpenCheckIn } from '@huntclub/core';
import { CheckInMode } from '@huntclub/mesh';
import { NOTES_MAX, SPECIES_MAX, TEXT_PROBLEMS } from '@huntclub/shared';
import { NOT_ONE_LINE_NAMES } from '@huntclub/shared/testing';

import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { createMigratedTestDatabase, createTestDatabase } from '../../test-utils/nodeSqlite';
import {
  EMPTY_DRAFT,
  draftProblem,
  harvestFromDraft,
  harvestToShare,
  shareChoices,
  shareTargets,
} from '../form';
import type { HarvestRadio } from '../HarvestRadio';
import {
  insertHarvest,
  keepShareMessageId,
  listHarvests,
  markShared,
  type NewHarvest,
} from '../harvests';

// Compile-time check: core's sharer is what RadioProvider will pass.
type Fits<T, U extends T> = U;
export type SharerFits = Fits<HarvestRadio['sharer'], HarvestSharer>;

const NOW = Date.UTC(2026, 10, 30, 12);
const PIN = { lat: 40.79, lon: -77.86 };
const atStand: OpenCheckIn = {
  placement: { mode: CheckInMode.Stand, standId: 7, pin: PIN },
  messageId: 1,
  checkedInAt: NOW - 3_600_000,
  modeSince: NOW - 3_600_000,
};

const deer: NewHarvest = {
  species: 'Deer',
  sex: 'male',
  pin: PIN,
  placeMode: CheckInMode.Stand,
  placeLabel: 'Club stand',
  standMeshId: 7,
  notes: '8 point',
  sharedWith: 'none',
  harvestedAt: NOW,
};

describe('harvest form', () => {
  it('needs a species within the shared limit and notes within the shared limit', () => {
    expect(draftProblem(EMPTY_DRAFT)).toBe('Pick or type a species');
    expect(draftProblem({ ...EMPTY_DRAFT, species: 'x'.repeat(SPECIES_MAX + 1) })).toMatch(
      /40 characters/,
    );
    expect(
      draftProblem({ ...EMPTY_DRAFT, species: 'Deer', notes: 'n'.repeat(NOTES_MAX + 1) }),
    ).toMatch(/notes/);
    expect(draftProblem({ ...EMPTY_DRAFT, species: ' Deer ' })).toBeNull();
    // The shared line rules, in their own words: a species on one line, notes with no control
    // character but their line breaks.
    for (const species of NOT_ONE_LINE_NAMES) {
      expect(draftProblem({ ...EMPTY_DRAFT, species })).toBe(TEXT_PROBLEMS.singleLine);
    }
    const notes = (text: string) => draftProblem({ ...EMPTY_DRAFT, species: 'Deer', notes: text });
    expect(notes('Big 8.\nBy the creek.\tDragged 200 yd.')).toBeNull();
    expect(notes('Big 8.\u0000')).toBe(TEXT_PROBLEMS.notes);
  });

  it('fills where from the check-in and saves private', () => {
    expect(
      harvestFromDraft(
        { ...EMPTY_DRAFT, species: ' Deer ', sex: 'male', notes: ' 8 point ', share: 'party' },
        atStand,
        NOW,
      ),
    ).toEqual(deer);
    expect(harvestFromDraft({ ...EMPTY_DRAFT, species: 'Turkey' }, null, NOW)).toEqual({
      species: 'Turkey',
      sex: 'unknown',
      sharedWith: 'none',
      harvestedAt: NOW,
    });
  });
});

describe('harvest form: where it was taken', () => {
  const FIX = { lat: 40.8, lon: -77.9 };
  const draft = { ...EMPTY_DRAFT, species: 'Deer' };
  const openAt = (placement: OpenCheckIn['placement']): OpenCheckIn => ({ ...atStand, placement });

  it('on the move or in a zone, takes the freshest fix, not the check-in pin', () => {
    const here = () => FIX;
    for (const placement of [
      { mode: CheckInMode.Moving, pin: PIN },
      { mode: CheckInMode.Zone, zoneId: 3, pin: PIN },
    ] as const) {
      expect(harvestFromDraft(draft, openAt(placement), NOW, { here }).pin).toEqual(FIX);
      // No fix yet: the check-in pin is the best there is.
      expect(
        harvestFromDraft(draft, openAt(placement), NOW, { here: () => undefined }).pin,
      ).toEqual(PIN);
    }
    // A stand or a spot is where it was taken.
    expect(harvestFromDraft(draft, atStand, NOW, { here }).pin).toEqual(PIN);
    const spot = openAt({ mode: CheckInMode.Spot, pin: PIN });
    expect(harvestFromDraft(draft, spot, NOW, { here }).pin).toEqual(PIN);
  });

  it('names the place with the club’s names', () => {
    const names = { stand: (id: number) => (id === 7 ? 'Creek Stand' : undefined) };
    expect(harvestFromDraft(draft, atStand, NOW, { names }).placeLabel).toBe('Creek Stand');
    const zone = openAt({ mode: CheckInMode.Zone, zoneId: 3 });
    const zoneNames = { zone: (id: number) => (id === 3 ? 'Creek Bottom' : undefined) };
    expect(harvestFromDraft(draft, zone, NOW, { names: zoneNames }).placeLabel).toBe(
      'Creek Bottom',
    );
  });
});

describe('harvest form', () => {
  it('offers Party only with a party, and Club to club members whatever the plan (mesh is free)', () => {
    const targets = (audience: 'party' | 'club', hasParty: boolean) =>
      shareTargets({ audience, hasParty });
    expect(targets('party', true)).toEqual(['party']);
    expect(targets('club', true)).toEqual(['party', 'club']);
    expect(targets('club', false)).toEqual(['club']);
    // Neither a party nor a club: nothing to share with, so it can only stay private.
    expect(targets('party', false)).toEqual([]);
    expect(shareChoices([])).toEqual(['none']);
    expect(shareChoices(['party', 'club'])).toEqual(['none', 'party', 'club']);
  });

  it('shares species, sex, where and the note', () => {
    expect(harvestToShare(deer)).toEqual({
      species: 'Deer',
      sex: 'male',
      note: '8 point',
      placement: { mode: CheckInMode.Stand, standId: 7, pin: PIN },
    });
  });
});

describe('harvest storage', () => {
  it('saves with a UUID made on the phone, lists newest first and marks shares', async () => {
    const db = await createMigratedTestDatabase();
    const first = await insertHarvest(db, deer, NOW);
    const second = await insertHarvest(
      db,
      { species: 'Turkey', sex: 'unknown', sharedWith: 'none', harvestedAt: NOW + 1 },
      NOW,
    );
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(second).not.toBe(first);

    await markShared(db, first, 'party', NOW + 5);
    const [turkey, saved] = await listHarvests(db);
    expect(turkey).toEqual({
      id: second,
      species: 'Turkey',
      sex: 'unknown',
      sharedWith: 'none',
      harvestedAt: NOW + 1,
    });
    expect(saved).toEqual({ ...deer, id: first, sharedWith: 'party', sharedAt: NOW + 5 });
  });
});

describe('migration 4: harvest places', () => {
  it('upgrades a version 3 database, keeps harvests private by default and checks the mode', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 3));
    db.raw
      .prepare(
        `INSERT INTO harvests (id, member_id, species, harvested_at, updated_at) VALUES ('old', 'self', 'Deer', 1, 1)`,
      )
      .run();
    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);
    expect(
      db.raw.prepare(`SELECT shared_with, place_mode FROM harvests WHERE id = 'old'`).get(),
    ).toEqual({
      shared_with: 'none',
      place_mode: null,
    });
    expect(() =>
      db.raw.prepare(`UPDATE harvests SET place_mode = 'driving' WHERE id = 'old'`).run(),
    ).toThrow(/CHECK/);
  });
});

describe('migration 28: harvest zone when logged', () => {
  it('keeps old harvests unkept (they fall back when shared) and stores the zone of new ones', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 27));
    db.raw
      .prepare(
        `INSERT INTO harvests (id, member_id, species, place_mode, zone_mesh_id, harvested_at, updated_at)
         VALUES ('old', 'self', 'Deer', 'moving', 3, 1, 1)`,
      )
      .run();
    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    const [old] = await listHarvests(db);
    expect(old).toMatchObject({ id: 'old', placeMode: CheckInMode.Moving, zoneMeshId: 3 });
    expect(old).not.toHaveProperty('where');
    expect(() =>
      db.raw.prepare(`UPDATE harvests SET where_logged = 2 WHERE id = 'old'`).run(),
    ).toThrow(/CHECK/);

    const onGround = await insertHarvest(db, { ...deer, where: { propertyId: 2, zoneId: 7 } }, NOW);
    const offGround = await insertHarvest(db, { ...deer, where: {}, harvestedAt: NOW - 1 }, NOW);
    const saved = await listHarvests(db);
    expect(saved.find((h) => h.id === onGround)?.where).toEqual({ propertyId: 2, zoneId: 7 });
    expect(saved.find((h) => h.id === offGround)?.where).toEqual({});
  });

  it('keeps the zone the sharer gives when logged, and a share carries it', () => {
    const where = { propertyId: 2, zoneId: 7 };
    const logged = harvestFromDraft(
      { ...EMPTY_DRAFT, species: 'Deer', sex: 'male', notes: '8 point' },
      atStand,
      NOW,
      { sharer: { whereToKeep: () => where } },
    );
    expect(logged).toEqual({ ...deer, where });
    expect(harvestToShare(logged).where).toEqual(where);
    // Not checked in: no place, so nothing to keep.
    expect(
      harvestFromDraft({ ...EMPTY_DRAFT, species: 'Deer' }, null, NOW, {
        sharer: { whereToKeep: () => undefined },
      }),
    ).not.toHaveProperty('where');
  });
});

describe('migration 38: harvest share message id', () => {
  it('upgrades old harvests with none, and keeps the first id a share went out under', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 37));
    db.raw
      .prepare(
        `INSERT INTO harvests (id, member_id, species, harvested_at, updated_at) VALUES ('old', 'self', 'Deer', 1, 1)`,
      )
      .run();
    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);
    expect((await listHarvests(db))[0]).not.toHaveProperty('shareMessageId');

    await keepShareMessageId(db, 'old', 0xdeadbeef);
    await keepShareMessageId(db, 'old', 7);
    expect((await listHarvests(db))[0]?.shareMessageId).toBe(0xdeadbeef);
  });
});
