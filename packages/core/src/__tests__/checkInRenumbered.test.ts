// A check-in at a club place whose derived mesh id was renumbered (claimed first elsewhere).

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, createClient, seededRandom, tick } from '@huntclub/mesh/testing';
import { CheckInController } from '../checkIn';
import type { Placement } from '../placement';
import { HOUR_MS } from '../config';
import { HOME, T0, onAir, party } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

fakeTimersFromT0();

const DERIVED = 0x8000_1234;

const COUNTED = 7;

const renumbered = { stands: new Map([[DERIVED, COUNTED]]), zones: new Map([[DERIVED, 8]]) };

describe('a club place renumbered (its derived mesh id claimed first elsewhere)', () => {
  it('re-announces our check-in at that stand once, under the new id, keeping its times', async () => {
    const { phones, air } = await party({ size: 2, clubModes: true });
    const [alice, bob] = phones;
    alice!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: DERIVED, pin: HOME });
    await tick(HOUR_MS);
    alice!.checkIns.extend();
    const before = alice!.checkIns.current!;

    expect(alice!.checkIns.renumber(renumbered)).not.toBeNull();
    // Already under the new id: nothing more to say.
    expect(alice!.checkIns.renumber(renumbered)).toBeNull();
    await tick(1000);

    const sent = onAir(air, AppMessageType.CheckIn);
    expect(sent).toHaveLength(3);
    expect(sent.at(-1)).toMatchObject({ standId: COUNTED, mode: CheckInMode.Stand });
    expect(alice!.checkIns.current).toMatchObject({
      placement: { mode: CheckInMode.Stand, standId: COUNTED, pin: HOME },
      checkedInAt: before.checkedInAt,
      modeSince: before.modeSince,
      until: before.until,
    });
    expect(bob!.board.get(alice!.client.myNodeNum)).toMatchObject({ standId: COUNTED });
    expect(onAir(air, AppMessageType.CheckOut)).toEqual([]);
  });

  it('re-announces a zone, and the zone named while on the move', async () => {
    const { phones, air } = await party({ size: 2, clubModes: true });
    const c = phones[0]!.checkIns;
    c.checkIn({ mode: CheckInMode.Moving, zoneId: DERIVED });
    c.renumber(renumbered);
    await tick(1000);
    expect(onAir(air, AppMessageType.CheckIn).at(-1)).toMatchObject({ zoneId: 8 });
    expect(c.current!.placement).toEqual({ mode: CheckInMode.Moving, zoneId: 8 });
  });
});

describe('a club place renumbered (its derived mesh id claimed first elsewhere)', () => {
  it('with no radio link yet, names the new id at once and announces it when the radio is ready', async () => {
    const { phones, air } = await party({ size: 2, clubModes: true });
    const [alice, bob] = phones;
    alice!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: DERIVED, pin: HOME });
    await tick(1000);
    const open = alice!.checkIns.current!;
    // Relaunched with the radio not linked yet; the check-in kept on the phone comes back, and a
    // club sync renumbers the stand (RadioServices.setClub, which runs while the app draws).
    await alice!.client.close();
    // Its own packet ids (a real phone's are random; the seeded default repeats the first link's).
    const client = createClient(alice!.radio, { random: seededRandom(2) });
    const c = new CheckInController({ client, random: seededRandom(1) }, { clubModes: true });
    c.restore(open);
    const changes = collect(c, 'change');

    expect(c.renumber(renumbered)).toBeNull();
    expect(c.current).toMatchObject({
      placement: { standId: COUNTED },
      checkedInAt: open.checkedInAt,
    });
    expect(changes).toHaveLength(1);
    await tick(1000);
    expect(onAir(air, AppMessageType.CheckIn)).toHaveLength(1);

    await client.connect();
    await tick(1000);
    const sent = onAir(air, AppMessageType.CheckIn);
    expect(sent).toHaveLength(2);
    expect(sent.at(-1)).toMatchObject({ standId: COUNTED, sender: alice!.radio.nodeNum });
    expect(bob!.board.get(alice!.radio.nodeNum)).toMatchObject({ standId: COUNTED });
    c.dispose();
  });
});

describe('a club place renumbered (its derived mesh id claimed first elsewhere)', () => {
  it('a renumbered check-in waiting for the radio is not sent once the services are gone', async () => {
    const { phones, air } = await party({ size: 2, clubModes: true });
    const [alice] = phones;
    const open = {
      placement: { mode: CheckInMode.Stand, standId: DERIVED } as Placement,
      messageId: 1,
      checkedInAt: T0,
      modeSince: T0,
    };
    await alice!.client.close();
    const client = createClient(alice!.radio);
    const c = new CheckInController({ client, random: seededRandom(1) }, { clubModes: true });
    c.restore(open);
    c.renumber(renumbered);
    c.dispose();
    await client.connect();
    await tick(1000);
    expect(onAir(air, AppMessageType.CheckIn)).toEqual([]);
  });

  it('sends nothing when the id did not change', async () => {
    const { phones, air } = await party({ size: 2, clubModes: true });
    const c = phones[0]!.checkIns;
    c.checkIn({ mode: CheckInMode.Stand, standId: COUNTED });
    expect(c.renumber({ stands: new Map([[COUNTED, COUNTED]]) })).toBeNull();
    await tick(1000);
    expect(onAir(air, AppMessageType.CheckIn)).toHaveLength(1);
  });

  it('sends nothing when checked in at another place, or not checked in', async () => {
    const { phones, air } = await party({ size: 2, clubModes: true });
    const c = phones[0]!.checkIns;
    expect(c.renumber(renumbered)).toBeNull();
    c.checkIn({ mode: CheckInMode.Stand, standId: 3 });
    expect(c.renumber(renumbered)).toBeNull();
    // A stand's renumbering never moves a zone check-in with the same number, or a spot.
    c.checkIn({ mode: CheckInMode.Zone, zoneId: COUNTED });
    expect(c.renumber({ stands: new Map([[COUNTED, 9]]) })).toBeNull();
    c.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    expect(c.renumber(renumbered)).toBeNull();
    await tick(1000);
    expect(onAir(air, AppMessageType.CheckIn)).toHaveLength(3);
    expect(c.current!.placement).toEqual({ mode: CheckInMode.Spot, pin: HOME });
  });
});
