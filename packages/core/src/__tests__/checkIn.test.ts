import { AppMessageType, CheckInMode, type MeshClient } from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { CheckInController } from '../checkIn';
import { CheckInError } from '../openCheckIn';
import { CORE_CONFIG } from '../config';
import { RADIO_NOT_CONNECTED } from '../context';
import { HOUR_MS, MINUTE_MS } from '../config';
import { HOME, T0, onAir, party } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

fakeTimersFromT0();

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
});

describe('check-in', () => {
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
});

describe('check-in', () => {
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
});

describe('check-in', () => {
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
});

describe('check-in', () => {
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
