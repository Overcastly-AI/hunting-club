/**
 * Another hunter's Ask for a Hand through the radio's lifecycle: an app relaunch, "I'm OK, stop
 * asking", putting it away and another club. Two phones over one simulated mesh (FakeAir).
 */
import { MINUTE_MS } from '@huntclub/core';
import { T0, onAir } from '@huntclub/core/testing';
import { AppMessageType, CheckInMode, HUNTCLUB_PORT, tryDecodeAppMessage } from '@huntclub/mesh';
import type { FakeAir } from '@huntclub/mesh/testing';
import { act } from '@testing-library/react-native';

import { RADIO_A, RADIO_B } from '../../test-utils/radioFixtures';
import {
  PIN,
  SAFETY_UI,
  clubLoad,
  freshSqliteSafetyStore,
  phone,
  type RadioPhone,
  twoHunters,
  wait,
} from '../../test-utils/radioPhones';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());
/** Sam, at the Creek Stand, asks for a hand; our phone hears it and receipts it (he stops). */
async function samAsks(other: RadioPhone) {
  await act(async () => {
    other.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 1, pin: PIN });
  });
  await wait(1_000);
  await act(async () => {
    other.contexts.safety!.help.ask('Truck stuck');
  });
  await wait(5_000);
  expect(other.contexts.safety!.help.current!.status).toBe('acknowledged');
  return other.contexts.safety!.help.current!.id;
}

/**
 * The alerts on a phone as they arrived: which request, from whom, where and when (the name is
 * whatever the radio knows of the sender now).
 */
const asArrived = (p: RadioPhone) =>
  p.alerts.getSnapshot().map(({ key, node, heardAt, pin, place, note, seen }) => ({
    key,
    node,
    heardAt,
    pin,
    place,
    note,
    seen,
  }));

/** Our receipts for message `id`. */
const ourReceipts = (air: FakeAir, id: number) =>
  onAir(air, AppMessageType.Receipt).filter(
    (r) => r.sender === RADIO_A.nodeNum && r.ackedId === id,
  );

/** A relay repeats Sam's request `id`: a new radio link hears it as new. */
const heardAgain = (air: FakeAir, id: number) =>
  act(async () => {
    air.rebroadcast(
      air.log.findIndex((p) => {
        if (Number(p.data.portnum) !== HUNTCLUB_PORT) return false;
        const m = tryDecodeAppMessage(p.data.payload);
        return m?.type === AppMessageType.HelpRequest && m.id === id;
      }),
    );
  });

it("another hunter's Ask for a Hand comes back after a relaunch as it arrived, and is receipted once", async () => {
  const safetyStore = await freshSqliteSafetyStore();
  const { air, me, other } = await twoHunters({ safetyStore });
  const id = await samAsks(other);
  const shown = asArrived(me);
  expect(shown).toEqual([
    expect.objectContaining({
      key: `help:${RADIO_B.nodeNum}:${id}`,
      place: expect.objectContaining({ kind: 'stand' }),
      note: 'Truck stuck',
      seen: false,
    }),
  ]);
  expect(ourReceipts(air, id)).toHaveLength(1);

  // The OS kills the app before the hunter looks; opened again 20 minutes later.
  await me.view.unmount();
  await wait(20 * MINUTE_MS);
  const again = await phone(air, RADIO_A, 11, { ui: SAFETY_UI, safetyStore, radio: me.radio });
  await wait(2_000);
  expect(asArrived(again)).toEqual(shown);

  // Heard again (a relay, a retry) and Sam moves on: still the one alert, where and when he asked,
  // and no second receipt.
  await heardAgain(air, id);
  await act(async () => {
    other.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Moving, pin: PIN });
  });
  await wait(10 * MINUTE_MS);
  expect(again.contexts.safety!.board.get(RADIO_B.nodeNum)?.mode).toBe(CheckInMode.Moving);
  expect(asArrived(again)).toEqual(shown);
  expect(ourReceipts(air, id)).toHaveLength(1);
  await again.view.unmount();
  await other.view.unmount();
});

it('"I\'m OK, stop asking" goes on the air once: the pin goes, the request shows as ended until removed', async () => {
  const safetyStore = await freshSqliteSafetyStore();
  const { air, me, other } = await twoHunters({ safetyStore });
  const id = await samAsks(other);
  expect(asArrived(me)).toHaveLength(1);

  // Sam says he's OK: one HelpEnded on the air, and our phone takes his pin off.
  const onAirBefore = air.log.length;
  await act(async () => other.contexts.safety!.help.cancel());
  await wait(MINUTE_MS);
  const ended = air.log
    .slice(onAirBefore)
    .filter((p) => p.from === RADIO_B.nodeNum && Number(p.data.portnum) === HUNTCLUB_PORT)
    .map((p) => tryDecodeAppMessage(p.data.payload));
  expect(ended).toEqual([expect.objectContaining({ type: AppMessageType.HelpEnded, ackedId: id })]);
  expect(me.alerts.getSnapshot()).toEqual([]);
  expect(me.contexts.safety!.helpInbox.all).toEqual([
    expect.objectContaining({ id, endedAt: expect.any(Number) }),
  ]);
  await wait(2_000);
  await me.view.unmount();

  // Relaunched: still ended (no alert), until the hunter removes it; then gone for good.
  const again = await phone(air, RADIO_A, 11, { ui: SAFETY_UI, safetyStore, radio: me.radio });
  await wait(2_000);
  expect(again.alerts.getSnapshot()).toEqual([]);
  expect(again.contexts.safety!.helpInbox.all).toEqual([expect.objectContaining({ id })]);
  await act(async () => again.contexts.safety!.helpInbox.dismiss(RADIO_B.nodeNum, id));
  await wait(2_000);
  await again.view.unmount();

  const third = await phone(air, RADIO_A, 12, { ui: SAFETY_UI, safetyStore, radio: me.radio });
  await wait(2_000);
  expect(third.contexts.safety!.helpInbox.all).toEqual([]);
  await third.view.unmount();
  await other.view.unmount();
});

it('an Ask for a Hand we put away stays open after a relaunch without alerting again; removed, it never comes back', async () => {
  const safetyStore = await freshSqliteSafetyStore();
  const { air, me, other } = await twoHunters({ safetyStore });
  const id = await samAsks(other);
  const key = me.alerts.getSnapshot()[0]!.key;
  await act(async () => me.alerts.markSeen(key));
  await wait(2_000);
  await me.view.unmount();

  // Relaunched: still open (its pin, and an answer can be given or changed), not alerted again.
  const again = await phone(air, RADIO_A, 11, { ui: SAFETY_UI, safetyStore, radio: me.radio });
  await wait(2_000);
  expect(again.alerts.getSnapshot()).toEqual([expect.objectContaining({ key, seen: true })]);
  await act(async () => again.contexts.safety!.helpInbox.dismiss(RADIO_B.nodeNum, id));
  expect(again.alerts.getSnapshot()).toEqual([]);
  await heardAgain(air, id);
  await wait(MINUTE_MS);
  expect(again.alerts.getSnapshot()).toEqual([]);
  expect(ourReceipts(air, id)).toHaveLength(1);
  await again.view.unmount();
  await other.view.unmount();
});

it("another club's Ask for a Hand is not brought back into this club", async () => {
  const safetyStore = await freshSqliteSafetyStore();
  const { air, me, other } = await twoHunters({ safetyStore });
  await samAsks(other);
  expect(me.contexts.safety!.helpInbox.all).toHaveLength(1);

  // Another club (another account signed in): new services, without the old club's alerts.
  const otherClub = clubLoad({ clubId: '00000000-0000-4000-8000-0000000000b1' });
  await me.reload(otherClub);
  await wait(1_000);
  expect(me.contexts.safety!.helpInbox.all).toEqual([]);
  await wait(2_000);
  await me.view.unmount();

  // Relaunched in that club: nothing of the old club's comes back.
  const again = await phone(air, RADIO_A, 11, {
    ui: SAFETY_UI,
    safetyStore,
    radio: me.radio,
    club: otherClub,
  });
  await wait(2_000);
  expect(again.alerts.getSnapshot()).toEqual([]);
  await again.view.unmount();
  await other.view.unmount();
});
