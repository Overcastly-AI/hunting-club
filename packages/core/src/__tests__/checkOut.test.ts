// Check-out: the hunter comes off every phone, for good.

import { AppMessageType, CheckInMode, LOCATION_SHARE_CODES } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import type { Placement } from '../placement';
import { CheckInBoard } from '../checkInBoard';
import { MINUTE_MS } from '../config';
import { HOME, onAir, party } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

fakeTimersFromT0();

// Stands are optional: a club stand, a spot, and on the move with no stand or pin.
const placements: [string, Placement][] = [
  ['at a club stand', { mode: CheckInMode.Stand, standId: 7, pin: HOME }],
  ['at a spot', { mode: CheckInMode.Spot, pin: HOME }],
  ['on the move', { mode: CheckInMode.Moving }],
];

describe('check-out takes the hunter off every phone, for good', () => {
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
});

describe('check-out takes the hunter off every phone, for good', () => {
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
});

describe('check-out takes the hunter off every phone, for good', () => {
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
});

describe('check-out takes the hunter off every phone, for good', () => {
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
