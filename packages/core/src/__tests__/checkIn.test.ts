import { AppMessageType, CheckInMode, LOCATION_SHARE_CODES, type MeshClient } from '@huntclub/mesh';
import { collect, createClient, seededRandom, tick } from '@huntclub/mesh/testing';
import { CheckInController } from '../checkIn';
import type { Placement } from '../placement';
import { CheckInError } from '../openCheckIn';
import { CheckInBoard } from '../checkInBoard';
import { CORE_CONFIG } from '../config';
import { RADIO_NOT_CONNECTED } from '../context';
import { HOUR_MS, MINUTE_MS } from '../config';
import { HOME, T0, onAir, party } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

describe('check-in', () => {
  it('checks in at a spot; the party sees it; location is shared only while checked in', async () => {
    const { phones } = await party();
    const [alice, bob, carol] = phones;
    const sharing = collect(alice!.checkIns, 'locationSharing');
    expect(alice!.checkIns.sharingLocation).toBe(false);

    alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME, name: 'Big oak' });
    await tick(1000);

    expect(alice!.checkIns.sharingLocation).toBe(true);
    for (const p of [bob!, carol!]) {
      expect(p.board.get(alice!.client.myNodeNum)).toMatchObject({
        mode: CheckInMode.Spot,
        pin: { lat: HOME.lat, lon: HOME.lon },
        since: T0,
      });
    }

    alice!.checkIns.checkOut();
    await tick(1000);
    expect(alice!.checkIns.sharingLocation).toBe(false);
    expect(alice!.checkIns.current).toBeNull();
    expect(bob!.board.all).toEqual([]);
    expect(carol!.board.all).toEqual([]);
    expect(sharing).toEqual([true, false]);
  });

  it('switches mode without checking out and keeps the check-in time', async () => {
    const { phones, air } = await party();
    const [alice, bob] = phones;
    alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(30 * MINUTE_MS);
    const first = alice!.checkIns.current!;
    alice!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(1000);

    const now = alice!.checkIns.current!;
    expect(now.placement.mode).toBe(CheckInMode.Moving);
    expect(now.checkedInAt).toBe(T0);
    expect(now.modeSince).toBe(T0 + 30 * MINUTE_MS);
    expect(now.messageId).not.toBe(first.messageId);
    expect(bob!.board.get(alice!.client.myNodeNum)).toMatchObject({
      mode: CheckInMode.Moving,
      since: T0,
      checkInId: now.messageId,
    });
    // No CheckOut in between.
    expect(onAir(air, AppMessageType.CheckOut)).toHaveLength(0);
    expect(onAir(air, AppMessageType.CheckIn)).toHaveLength(2);

    alice!.checkIns.checkOut();
    await tick(1000);
    expect(onAir(air, AppMessageType.CheckOut)).toEqual([
      expect.objectContaining({ checkInId: now.messageId, sender: alice!.client.myNodeNum }),
    ]);
  });

  it('extend() keeps the check-in and mode and tells the party the new time', async () => {
    const { phones, air } = await party({ size: 2 });
    const [alice, bob] = phones;
    expect(() => alice!.checkIns.extend()).toThrow('Not checked in');
    alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(HOUR_MS);
    alice!.checkIns.extend();
    await tick(1000);
    const expected = T0 + HOUR_MS + CORE_CONFIG.overdue.extendMinutes * MINUTE_MS;
    expect(alice!.checkIns.current).toMatchObject({
      checkedInAt: T0,
      modeSince: T0,
      until: expected,
      placement: { mode: CheckInMode.Spot },
    });
    const last = onAir(air, AppMessageType.CheckIn).at(-1)!;
    expect(last.until).toBe(expected / 1000);
    expect(air.log.at(-1)!.data.payload.length).toBeLessThan(40);
    expect(bob!.board.get(alice!.client.myNodeNum)).toMatchObject({ since: T0, until: expected });
    expect(onAir(air, AppMessageType.CheckOut)).toEqual([]);
  });

  it('keeps CheckIn messages under the spec budget', async () => {
    const { phones, air } = await party({ size: 2, clubModes: true });
    phones[0]!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 12, pin: HOME });
    await tick(1000);
    expect(air.log.at(-1)!.data.payload.length).toBeLessThan(40);
  });

  it('allows stand and zone only for clubs', async () => {
    const { phones } = await party({ size: 2 });
    expect(() => phones[0]!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 4 })).toThrow(
      CheckInError,
    );
    expect(() => phones[0]!.checkIns.checkIn({ mode: CheckInMode.Zone, zoneId: 2 })).toThrow(
      CheckInError,
    );

    const club = new CheckInController({ client: phones[0]!.client }, { clubModes: true });
    club.checkIn({ mode: CheckInMode.Stand, standId: 4 });
    club.checkIn({ mode: CheckInMode.Zone, zoneId: 2 });
    await tick(1000);
    expect(phones[1]!.board.get(phones[0]!.client.myNodeNum)).toMatchObject({
      mode: CheckInMode.Zone,
      zoneId: 2,
    });
  });

  it('validates placements and state', async () => {
    const { phones } = await party({ size: 2, clubModes: true });
    const c = phones[0]!.checkIns;
    expect(() => c.checkOut()).toThrow('Not checked in');
    expect(() => c.checkIn({ mode: CheckInMode.Stand, standId: 0 })).toThrow('Pick a stand');
    expect(() => c.checkIn({ mode: CheckInMode.Zone, zoneId: 0 })).toThrow('Pick a zone');
    expect(() => c.checkIn({ mode: CheckInMode.Spot } as never)).toThrow('A spot needs a location');
  });

  it('refuses to check in before the radio is connected', async () => {
    await party({ size: 2 });
    const offline = { myNodeNum: 0 } as unknown as MeshClient;
    expect(() =>
      new CheckInController({ client: offline }).checkIn({ mode: CheckInMode.Moving }),
    ).toThrow(RADIO_NOT_CONNECTED);
  });

  it('a new check-in long after a missed check-out starts a new outing', async () => {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones;
    alice!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(1000);
    // Alice's CheckOut never reached Bob; the next morning she checks in again.
    const next = T0 + CORE_CONFIG.checkIn.sameOutingMs + HOUR_MS;
    jest.setSystemTime(next);
    alice!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(1000);
    expect(bob!.board.get(alice!.client.myNodeNum)!.since).toBe(next);
  });

  it('the party sends receipts for a check-in: delivered to 2 of 2', async () => {
    const { phones } = await party();
    const alice = phones[0]!;
    const deliveries = collect(alice.delivery, 'delivery');
    const h = alice.checkIns.checkIn({ mode: CheckInMode.Moving });
    alice.delivery.track(alice.checkIns.current!.messageId, 2);
    await expect(h.result).resolves.toMatchObject({ status: 'acked' });
    await tick(10_000);
    const state = alice.delivery.get(alice.checkIns.current!.messageId)!;
    expect(state.expected).toBe(2);
    expect(state.deliveredTo.sort()).toEqual(
      [phones[1]!.client.myNodeNum, phones[2]!.client.myNodeNum].sort(),
    );
    expect(deliveries).toHaveLength(2);
  });
});

describe('check-out takes the hunter off every phone, for good', () => {
  // Stands are optional: a club stand, a spot, and on the move with no stand or pin.
  const placements: [string, Placement][] = [
    ['at a club stand', { mode: CheckInMode.Stand, standId: 7, pin: HOME }],
    ['at a spot', { mode: CheckInMode.Spot, pin: HOME }],
    ['on the move', { mode: CheckInMode.Moving }],
  ];

  it.each(placements)(
    '%s: one CheckOut, and no copy of an earlier CheckIn puts them back',
    async (_name, placement) => {
      const { phones, air } = await party({ clubModes: true });
      const [alice, bob, carol] = phones;
      const me = alice!.client.myNodeNum;
      alice!.checkIns.checkIn(placement);
      await tick(MINUTE_MS);
      // Changed mode once on the way, then checked out.
      alice!.checkIns.checkIn({ mode: CheckInMode.Moving });
      await tick(MINUTE_MS);
      const [first] = onAir(air, AppMessageType.CheckIn);
      alice!.checkIns.checkOut();
      await tick(5_000);
      expect(onAir(air, AppMessageType.CheckOut)).toHaveLength(1);
      for (const p of [bob!, carol!]) {
        expect(p.board.get(me)).toBeUndefined();
        expect(p.board.checkedOutAt(me)).toEqual(expect.any(Number));
      }

      // A CheckIn sent before the check-out arrives after it (a slow relay this phone never heard
      // it from): it is older than the check-out, so nobody puts Alice back on the map.
      alice!.client.sendAppMessage({ ...first!, id: (first!.id ^ 0xffff) >>> 0 });
      await tick(5_000);
      for (const p of [bob!, carol!]) expect(p.board.all).toEqual([]);

      // Checking in again later is a new outing, heard as usual.
      await tick(MINUTE_MS);
      alice!.checkIns.checkIn(placement);
      await tick(5_000);
      for (const p of [bob!, carol!])
        expect(p.board.get(me)).toMatchObject({ mode: placement.mode });
    },
  );

  it('a board that never heard the check-in still remembers the check-out', async () => {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones;
    const me = alice!.client.myNodeNum;
    alice!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(5_000);
    const checkIn = alice!.checkIns.current!;
    // Bob's app was relaunched after the check-in: a new board, which hears only the check-out.
    const board = new CheckInBoard(bob!.ctx);
    alice!.checkIns.checkOut();
    await tick(5_000);
    expect(board.checkedOut).toEqual([
      expect.objectContaining({ node: me, checkInId: checkIn.messageId }),
    ]);
    expect(board.all).toEqual([]);
    board.dispose();
  });

  it('a late, older CheckIn never undoes a newer one: zone only stays zone only', async () => {
    const { phones, air } = await party({ size: 2 });
    const [alice, bob] = phones;
    const me = alice!.client.myNodeNum;
    alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(5_000);
    const [exact] = onAir(air, AppMessageType.CheckIn);
    // Then she shares zone only (a newer CheckIn: her zone, never a pin).
    alice!.client.sendAppMessage({
      type: AppMessageType.CheckIn,
      id: (exact!.id ^ 0xffff) >>> 0,
      sender: me,
      time: exact!.time! + 60,
      mode: CheckInMode.Moving,
      zoneId: 9,
      share: LOCATION_SHARE_CODES.zone,
    });
    await tick(5_000);
    // A slow relay's copy of the exact one arrives last (a new packet: not a repeat).
    alice!.client.sendAppMessage({ ...exact!, id: (exact!.id ^ 0xfff0) >>> 0 });
    await tick(5_000);
    const held = bob!.board.get(me)!;
    expect(held).toMatchObject({ mode: CheckInMode.Moving, zoneId: 9, share: 'zone' });
    expect(held).not.toHaveProperty('pin');
    // One from the same second still counts (a mode change within it).
    alice!.client.sendAppMessage({
      ...exact!,
      id: (exact!.id ^ 0xff00) >>> 0,
      time: exact!.time! + 60,
    });
    await tick(5_000);
    expect(bob!.board.get(me)).toMatchObject({ mode: CheckInMode.Spot, pin: HOME });
  });

  it('a late copy of an earlier outing’s CheckOut never ends a newer check-in', async () => {
    const { phones, air } = await party({ size: 2 });
    const [alice, bob] = phones;
    alice!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(MINUTE_MS);
    alice!.checkIns.checkOut();
    await tick(MINUTE_MS);
    const [old] = onAir(air, AppMessageType.CheckOut);
    alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(5_000);
    alice!.client.sendAppMessage({ ...old!, id: (old!.id ^ 0xffff) >>> 0 });
    await tick(5_000);
    expect(bob!.board.get(alice!.client.myNodeNum)).toMatchObject({ mode: CheckInMode.Spot });
  });
});

describe('a club place renumbered (its derived mesh id claimed first elsewhere)', () => {
  const DERIVED = 0x8000_1234;
  const COUNTED = 7;
  const renumbered = { stands: new Map([[DERIVED, COUNTED]]), zones: new Map([[DERIVED, 8]]) };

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
