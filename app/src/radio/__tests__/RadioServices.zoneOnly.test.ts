// RadioServices under Zone only (Location privacy): what a zone-only check-in sends and shows.
import { CORE_CONFIG, HOUR_MS, MINUTE_MS } from '@huntclub/core';
import { HOME, onAir, party } from '@huntclub/core/testing';
import { AppMessageType, CheckInMode, LOCATION_SHARE_CODES, PORT } from '@huntclub/mesh';
import type { Polygon } from '@huntclub/shared';
import { tick } from '@huntclub/mesh/testing';

import { EMPTY_DRAFT, harvestFromDraft } from '../../harvest/form';
import { shareHarvest } from '../../harvest/HarvestRadio';
import { insertHarvest, listHarvests } from '../../harvest/harvests';
import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import {
  clubChannelOf,
  radioServicesHooks,
  testClub,
  testServices,
  trackServices,
} from '../../test-utils/radioServices';
import { RadioServices } from '../RadioServices';
import { DEFAULT_SERVICES_OPTIONS, type RadioClub } from '../radioServicesOptions';

radioServicesHooks();

/** A square around `c`, `d` degrees each way. */
const square = (c: { lat: number; lon: number }, d: number): Polygon => ({
  type: 'Polygon',
  coordinates: [
    [
      [c.lon - d, c.lat - d],
      [c.lon + d, c.lat - d],
      [c.lon + d, c.lat + d],
      [c.lon - d, c.lat + d],
      [c.lon - d, c.lat - d],
    ],
  ],
});
const EAST = { lat: HOME.lat, lon: HOME.lon + 0.02 };
const zoneClub = (over: Partial<RadioClub> = {}) =>
  testClub({
    locationPolicy: 'zone',
    properties: [{ meshId: 2, name: 'North Farm', boundary: square(HOME, 0.05) }],
    zones: [
      { meshId: 7, name: 'Creek Bottom', boundary: square(HOME, 0.005) },
      { meshId: 8, name: 'Ridge', boundary: square(EAST, 0.005) },
    ],
    ...over,
  });
let here: { lat: number; lon: number } = { ...HOME };
const phoneFix = async () => ({ ...here, time: Date.now() });
/** Walks to the Ridge and stays until the phone has said so. */
async function walkToRidge(s: RadioServices) {
  here = { ...EAST };
  await tick(CORE_CONFIG.zonePresence.dwellMs + 3 * CORE_CONFIG.zonePresence.fixEveryMs);
  expect(s.checkIns.current?.where).toEqual({ propertyId: 2, zoneId: 8 });
}

/** The hooks every 'Zone only (Location privacy)' group runs. */
function zoneOnlyHooks() {
  beforeEach(() => {
    here = { ...HOME };
  });
}

describe('Zone only (Location privacy)', () => {
  zoneOnlyHooks();

  it('a check-in says the property and zone from where we are, never the point', async () => {
    const { s, air } = await testServices(zoneClub(), { phoneFix });
    await clubChannelOf(s);
    s.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME, name: 'Big oak' });
    await tick(5_000);
    const [sent] = onAir(air, AppMessageType.CheckIn);
    expect(sent).toMatchObject({
      mode: CheckInMode.Spot,
      propertyId: 2,
      zoneId: 7,
      share: LOCATION_SHARE_CODES.zone,
    });
    expect(sent).not.toHaveProperty('pin');
    expect(sent).not.toHaveProperty('name');
    expect(s.checkIns.sharingLocation).toBe(false);
    await tick(10 * MINUTE_MS);
    expect(air.log.filter((p) => Number(p.data.portnum) === PORT.position)).toEqual([]);
  });

  it('on the move, the phone says a new zone once it has held for the dwell', async () => {
    const { s, air } = await testServices(zoneClub(), { phoneFix });
    await clubChannelOf(s);
    s.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(5_000);
    await walkToRidge(s);
    expect(onAir(air, AppMessageType.ZonePresence)).toEqual([
      expect.objectContaining({ propertyId: 2, zoneId: 8 }),
    ]);
  });
});

/** The harvest logged in these cases. */
const draft = { ...EMPTY_DRAFT, species: 'Deer', sex: 'male' as const };
/** Logs a harvest from the open check-in, as the Log a harvest sheet saves it. */
async function logHarvest(s: RadioServices, keepWhere = true) {
  const db = await createMigratedTestDatabase();
  const now = Date.now();
  const radio = keepWhere ? s.harvestRadio : undefined;
  await insertHarvest(db, harvestFromDraft(draft, s.checkIns.current, now, radio), now);
  return db;
}
/** Shares it from My harvests (nobody else is on the club channel here: we read the air). */
async function shareFromMyHarvests(s: RadioServices, db: Awaited<ReturnType<typeof logHarvest>>) {
  const [harvest] = await listHarvests(db);
  void shareHarvest(s.harvestRadio, db, harvest!, 'club');
  await tick(5_000);
}

describe('Zone only (Location privacy)', () => {
  zoneOnlyHooks();

  describe('a harvest shared later from My harvests (its zone is kept when logged)', () => {
    it('logged on the move in Creek Bottom, shared from the Ridge: sends Creek Bottom', async () => {
      const { s, air } = await testServices(zoneClub(), { phoneFix });
      await clubChannelOf(s);
      s.checkIns.checkIn({ mode: CheckInMode.Moving });
      await tick(2 * CORE_CONFIG.zonePresence.fixEveryMs);
      const db = await logHarvest(s);
      expect((await listHarvests(db))[0]?.where).toEqual({ propertyId: 2, zoneId: 7 });

      await walkToRidge(s);
      await shareFromMyHarvests(s, db);
      const [sent] = onAir(air, AppMessageType.HarvestShare);
      expect(sent).toMatchObject({
        mode: CheckInMode.Moving,
        propertyId: 2,
        zoneId: 7,
        share: LOCATION_SHARE_CODES.zone,
      });
      expect(sent).not.toHaveProperty('pin');
    });

    it('logged on the move before the phone has a fix: nothing kept, never "off every property"', async () => {
      const { s } = await testServices(zoneClub());
      await clubChannelOf(s);
      s.checkIns.checkIn({ mode: CheckInMode.Moving });
      const db = await logHarvest(s);
      expect((await listHarvests(db))[0]).not.toHaveProperty('where');
    });
  });
});

describe('Zone only (Location privacy)', () => {
  zoneOnlyHooks();

  describe('a harvest shared later from My harvests (its zone is kept when logged)', () => {
    it('logged at a stand: the stand’s zone, not where the phone is', async () => {
      const ridgeStand = { meshId: 5, name: 'Ridge Stand', position: EAST };
      const { s } = await testServices(zoneClub({ stands: [ridgeStand] }), { phoneFix });
      await clubChannelOf(s);
      s.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 5 });
      await tick(5_000);
      const db = await logHarvest(s);
      expect((await listHarvests(db))[0]?.where).toEqual({ propertyId: 2, zoneId: 8 });
    });

    it('a harvest logged before its zone was kept (migration 28) falls back to the zone now', async () => {
      const { s, air } = await testServices(zoneClub(), { phoneFix });
      await clubChannelOf(s);
      s.checkIns.checkIn({ mode: CheckInMode.Moving });
      await tick(2 * CORE_CONFIG.zonePresence.fixEveryMs);
      const db = await logHarvest(s, false);
      expect((await listHarvests(db))[0]).not.toHaveProperty('where');

      await walkToRidge(s);
      await shareFromMyHarvests(s, db);
      expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({
        propertyId: 2,
        zoneId: 8,
      });
    });

    it('under Exact nothing changes: the pin, no zone and no share field', async () => {
      const { s, air } = await testServices(zoneClub({ locationPolicy: 'exact' }), { phoneFix });
      await clubChannelOf(s);
      s.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME, name: 'Big oak' });
      await tick(5_000);
      const db = await logHarvest(s);
      here = { ...EAST };
      await shareFromMyHarvests(s, db);
      const [sent] = onAir(air, AppMessageType.HarvestShare);
      expect(sent).toMatchObject({ mode: CheckInMode.Spot, pin: { lat: HOME.lat, lon: HOME.lon } });
      for (const field of ['share', 'propertyId', 'zoneId']) expect(sent).not.toHaveProperty(field);
    });
  });
});

describe('a harvest logged away from the check-in pin (harvest audit)', () => {
  zoneOnlyHooks();

  // On the move its zone is the one the fix is in (the Ridge); a zone picked stays Creek Bottom.
  it.each([
    ['On the move', { mode: CheckInMode.Moving, pin: HOME } as const, 'On the move in Ridge', 8],
    ['In a zone', { mode: CheckInMode.Zone, zoneId: 7, pin: HOME } as const, 'Creek Bottom', 7],
  ])(
    '%s: its pin is the fresh fix where it was taken, named with the club’s names',
    async (_, placement, label, zoneMeshId) => {
      const { s } = await testServices(zoneClub(), { phoneFix });
      await clubChannelOf(s);
      s.checkIns.checkIn(placement);
      here = { ...EAST };
      await tick(2 * CORE_CONFIG.zonePresence.fixEveryMs);
      const [logged] = await listHarvests(await logHarvest(s));
      expect(logged).toMatchObject({ pin: EAST, placeLabel: label, zoneMeshId });
    },
  );
});

describe('Zone only (Location privacy)', () => {
  zoneOnlyHooks();

  it('Ask for a Hand goes at once with the freshest pin we have and its age; later copies carry a fresh fix', async () => {
    const { s, radio, client, air } = await testServices(zoneClub(), { phoneFix });
    await clubChannelOf(s);
    // The radio's own record says HOME (an earlier outing that shared exact)...
    radio.gps = { ...HOME };
    radio.channels[0]!.settings!.moduleSettings!.positionPrecision = 32;
    expect(radio.broadcastOwnPosition()).toBe(true);
    radio.channels[0]!.settings!.moduleSettings!.positionPrecision = 0;
    radio.gps = undefined;
    await tick(1_000);
    expect(client.nodes.get(client.myNodeNum)?.position).toBeDefined();
    // ...and the hunter walked to the Ridge since, under Zone only (precision 0: no update).
    here = { ...EAST };
    await tick(10 * MINUTE_MS);
    s.help.ask();
    // No wait: the first copy is on the air at once, with the old pin and how old it is.
    await tick(1_000);
    const [first] = onAir(air, AppMessageType.HelpRequest);
    expect(first?.pin?.lat).toBeCloseTo(HOME.lat, 5);
    expect(first?.pin?.lon).toBeCloseTo(HOME.lon, 5);
    expect(first?.pinAge).toBeGreaterThanOrEqual(10 * 60);
    // The next copy carries the phone's fresh fix.
    await tick(CORE_CONFIG.help.initialMs * 1.5);
    const later = onAir(air, AppMessageType.HelpRequest)[1];
    expect(later?.id).toBe(first?.id);
    expect(later?.pin?.lat).toBeCloseTo(EAST.lat, 5);
    expect(later?.pin?.lon).toBeCloseTo(EAST.lon, 5);
    expect(later?.pinAge ?? 0).toBeLessThan(60);
  });
});

describe('Zone only (Location privacy)', () => {
  zoneOnlyHooks();

  it('Ask for a Hand from a radio with no fix: seen at once, then one more copy with the phone’s fix', async () => {
    const { phones, air } = await party({ size: 2, radio: { gpsPresent: false } });
    const s = new RadioServices(phones[0]!.client, { ...DEFAULT_SERVICES_OPTIONS, phoneFix });
    trackServices(s);
    here = { ...EAST };
    const { id } = s.help.ask();
    await tick(5_000);
    // Never waited for a fix: the first copy went with none, and Bob saw it.
    const [first, late] = onAir(air, AppMessageType.HelpRequest);
    expect(first).not.toHaveProperty('pin');
    expect(s.help.current?.status).toBe('acknowledged');
    // The phone found where we are: the same request once more, carrying it.
    expect(late).toMatchObject({ id });
    expect(late?.pin?.lat).toBeCloseTo(EAST.lat, 5);
    expect(late?.pin?.lon).toBeCloseTo(EAST.lon, 5);
    expect(late?.pinAge ?? 0).toBeLessThan(60);
    await tick(HOUR_MS);
    expect(onAir(air, AppMessageType.HelpRequest)).toHaveLength(2);
  });

  it('the club changing its policy reaches the check-in in place (setClub)', async () => {
    const exact = zoneClub({ locationPolicy: 'exact' });
    const { s } = await testServices(exact, { phoneFix });
    s.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    expect(s.checkIns.share).toBe('exact');
    s.setClub({ club: { ...exact, locationPolicy: 'zone' } });
    expect(s.checkIns.share).toBe('zone');
    s.setClub({ club: { ...exact, locationPolicy: 'zone', showExact: true } });
    expect(s.checkIns.share).toBe('exact');
    expect(s.privacy.current).toMatchObject({ policy: 'zone', showExact: true });
  });
});
