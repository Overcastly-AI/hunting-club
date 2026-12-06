/**
 * Safety state through the radio's other lifecycle events: the Bluetooth link dropping and coming
 * back, re-pairing the radio, the app relaunched (the OS killed it), another club, signing out and
 * forgetting the radio. Our check-in, an Ask for a Hand still unseen, "Still out?" and others' Ask
 * for a Hand not yet closed are never dropped (core SafetyKeeper; SQLite in the app). Two phones over one simulated mesh (FakeAir),
 * each with the app's whole radio stack.
 */
import { CORE_CONFIG, type SelfPromptEvent } from '@huntclub/core';
import { T0, onAir } from '@huntclub/core/testing';
import {
  AppMessageType,
  CheckInMode,
  HUNTCLUB_PORT,
  tryDecodeAppMessage,
  type HelpRequest,
} from '@huntclub/mesh';
import { act } from '@testing-library/react-native';

import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { sqliteSafetyStore } from '../../db/safetyStore';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { FOUND_RADIO, RADIO_A, RADIO_B } from '../../test-utils/radioFixtures';
import {
  CLUB_DEADLINE,
  PIN,
  SAFETY_UI,
  clubLoad,
  phone,
  twoHunters,
  wait,
} from '../../test-utils/radioPhones';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

const MINUTE = 60_000;
const { selfPromptMinutes } = CORE_CONFIG.overdue;

type Air = Awaited<ReturnType<typeof twoHunters>>['air'];
/** Our Ask for a Hand copies on the air. */
const ourHelp = (air: Air) =>
  onAir(air, AppMessageType.HelpRequest).filter((m) => m.sender === RADIO_A.nodeNum);
const ourAlerts = (air: Air) =>
  onAir(air, AppMessageType.OverdueAlert).filter((m) => m.sender === RADIO_A.nodeNum);

/** We check in on the move and ask for a hand; nobody has seen it yet. */
async function outAndAsking(me: Awaited<ReturnType<typeof twoHunters>>['me']) {
  await act(async () => {
    me.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Moving, pin: PIN });
    me.contexts.safety!.help.ask();
  });
  await wait(1_000);
  return {
    asked: me.contexts.safety!.help.current!,
    open: me.contexts.checkIn!.checkIns.current!,
  };
}

type Phone = Awaited<ReturnType<typeof twoHunters>>['me'];

/** Sam, at the Creek Stand, asks for a hand; our phone hears it and receipts it (he stops). */
async function samAsks(other: Phone) {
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
const asArrived = (p: Phone) =>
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
const ourReceipts = (air: Air, id: number) =>
  onAir(air, AppMessageType.Receipt).filter(
    (r) => r.sender === RADIO_A.nodeNum && r.ackedId === id,
  );

/** A relay repeats Sam's request `id`: a new radio link hears it as new. */
const heardAgain = (air: Air, id: number) =>
  act(async () => {
    air.rebroadcast(
      air.log.findIndex((p) => {
        if (Number(p.data.portnum) !== HUNTCLUB_PORT) return false;
        const m = tryDecodeAppMessage(p.data.payload);
        return m?.type === AppMessageType.HelpRequest && (m as HelpRequest).id === id;
      }),
    );
  });

async function sqliteStore() {
  const db = createTestDatabase();
  await migrate(db, migrations);
  return sqliteSafetyStore(db);
}

it('a Bluetooth drop and reconnect keeps the services: the Ask for a Hand goes out again once back', async () => {
  const { air, me, other } = await twoHunters();
  const { asked, open } = await outAndAsking(me);
  const before = { ...me.contexts };

  // Out of range of the radio (or the radio rebooting) for five minutes.
  await act(async () => me.radio.dropLink());
  await wait(MINUTE);
  expect(me.contexts.radio!.link).toBe('disconnected');
  const sentWhileDown = ourHelp(air).length;
  await wait(4 * MINUTE);
  // Nothing can reach the air without the radio, and nothing piles up meanwhile.
  expect(ourHelp(air)).toHaveLength(sentWhileDown);
  expect(me.contexts.safety!.help.current).toMatchObject({ id: asked.id, status: 'sending' });

  await act(async () => me.radio.restoreLink());
  await wait(2_000);
  expect(me.contexts.radio!.link).toBe('ready');
  // The same services (the same radio link): nothing was rebuilt.
  expect(me.contexts.safety).toBe(before.safety);
  expect(me.contexts.checkIn!.checkIns).toBe(before.checkIn!.checkIns);
  expect(me.contexts.checkIn!.checkIns.current).toEqual(open);
  // The copy waiting for the radio goes out at once, under the same id, and retries carry on.
  expect(ourHelp(air).length).toBeGreaterThan(sentWhileDown);
  const copies = ourHelp(air).length;
  await wait(10 * MINUTE);
  expect(ourHelp(air).length).toBeGreaterThan(copies);
  expect(new Set(ourHelp(air).map((m) => m.id))).toEqual(new Set([asked.id]));
  expect(other.contexts.safety!.board.get(RADIO_A.nodeNum)?.mode).toBe(CheckInMode.Moving);
  await me.view.unmount();
  await other.view.unmount();
});

it('re-pairing the radio (a new radio link) carries the check-in and the Ask for a Hand on', async () => {
  const { air, me, other } = await twoHunters();
  const { asked, open } = await outAndAsking(me);
  const before = me.contexts.safety;

  // "Forget and re-pair" for a lost Bluetooth bond: the same radio, a new link and new services.
  await act(async () => me.contexts.radio!.pair(FOUND_RADIO));
  await wait(2_000);
  expect(me.contexts.safety).not.toBe(before);
  expect(me.contexts.checkIn!.checkIns.current).toEqual(open);
  expect(me.contexts.safety!.help.current).toMatchObject({ id: asked.id, status: 'sending' });
  // Sent again on the new link under the same id, and retried until someone sees it.
  expect(ourHelp(air).at(-1)!.id).toBe(asked.id);
  const copies = ourHelp(air).length;
  await wait(10 * MINUTE);
  expect(ourHelp(air).length).toBeGreaterThan(copies);
  expect(new Set(ourHelp(air).map((m) => m.id))).toEqual(new Set([asked.id]));
  await me.view.unmount();
  await other.view.unmount();
});

it('the app relaunched brings back the check-in, the Ask for a Hand, "Still out?" and the board', async () => {
  const safetyStore = await sqliteStore();
  const { air, me, other } = await twoHunters({ safetyStore });
  // Sam checks in at the Creek Stand; we check in at a spot and ask for a hand.
  await act(async () => {
    other.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 1, pin: PIN });
    me.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: PIN });
    me.contexts.safety!.help.ask();
  });
  const prompts: SelfPromptEvent[] = [];
  me.contexts.safety!.overdue.on('selfPrompt', (p) => prompts.push(p));
  await wait(CLUB_DEADLINE - Date.now() + MINUTE);
  const asked = me.contexts.safety!.help.current!;
  const open = me.contexts.checkIn!.checkIns.current!;
  expect(me.view.getByText('Still out?')).toBeTruthy();
  const { alertAt } = prompts[0]!;
  expect(alertAt).toBe(CLUB_DEADLINE + selfPromptMinutes * MINUTE);
  await wait(4 * MINUTE);

  // The OS kills the app; the hunter opens it again with the same radio.
  await me.view.unmount();
  const again = await phone(air, RADIO_A, 11, { ui: SAFETY_UI, safetyStore, radio: me.radio });
  await wait(2_000);
  expect(again.contexts.checkIn!.checkIns.current).toEqual(open);
  expect(again.contexts.safety!.help.current).toMatchObject({ id: asked.id, status: 'sending' });
  expect(ourHelp(air).at(-1)!.id).toBe(asked.id);
  expect(again.contexts.safety!.board.get(RADIO_B.nodeNum)?.standId).toBe(1);
  expect(again.view.getByText('Still out?')).toBeTruthy();

  // Unanswered, the alert goes at the time the first prompt set, not ten minutes from relaunch.
  expect(ourAlerts(air)).toHaveLength(0);
  await wait(alertAt - Date.now() - 2_000);
  expect(ourAlerts(air)).toHaveLength(0);
  await wait(4_000);
  expect(ourAlerts(air)).toHaveLength(1);

  // Opened once more after that: no second alert.
  await again.view.unmount();
  const third = await phone(air, RADIO_A, 12, { ui: SAFETY_UI, safetyStore, radio: me.radio });
  await wait(30 * MINUTE);
  expect(ourAlerts(air)).toHaveLength(1);
  expect(third.contexts.checkIn!.checkIns.current).toEqual(open);
  await third.view.unmount();
  await other.view.unmount();
});

it('another club, signing out and forgetting the radio never drop the Ask for a Hand or the check-in', async () => {
  const { air, me, other } = await twoHunters();
  await act(async () => {
    other.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Moving, pin: PIN });
  });
  const { asked, open } = await outAndAsking(me);
  expect(me.contexts.board!.board.all).toHaveLength(1);
  const before = me.contexts.safety;

  // Another club (another account signed in): new services; the hunter's own safety carries on,
  // the old club's heard check-ins do not.
  await me.reload(clubLoad({ clubId: '00000000-0000-4000-8000-0000000000b1' }));
  await wait(1_000);
  expect(me.contexts.safety).not.toBe(before);
  expect(me.contexts.safety!.help.current).toMatchObject({ id: asked.id, status: 'sending' });
  expect(me.contexts.checkIn!.checkIns.current).toEqual(open);
  expect(me.contexts.board!.board.all).toEqual([]);

  // Signed out: a free party with no account. Still asking, still checked in, party check-in works.
  await me.reload(null);
  await wait(1_000);
  expect(me.contexts.checkIn!.audience).toBe('party');
  expect(me.contexts.safety!.help.current).toMatchObject({ id: asked.id, status: 'sending' });
  expect(me.contexts.checkIn!.checkIns.current).toEqual(open);
  await act(async () => {
    me.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: PIN });
  });
  expect(me.contexts.checkIn!.checkIns.current!.placement.mode).toBe(CheckInMode.Spot);

  // The radio forgotten: no services. Paired again: the Ask for a Hand goes out again.
  await act(async () => me.contexts.radio!.forget());
  await wait(1_000);
  expect(me.contexts.safety).toBeNull();
  await act(async () => me.contexts.radio!.pair(FOUND_RADIO));
  await wait(2_000);
  expect(me.contexts.safety!.help.current).toMatchObject({ id: asked.id, status: 'sending' });
  expect(me.contexts.checkIn!.checkIns.current!.placement.mode).toBe(CheckInMode.Spot);
  expect(ourHelp(air).at(-1)!.id).toBe(asked.id);

  // "I'm OK, stop asking" is the one way it ends, and it stays ended.
  await act(async () => me.contexts.safety!.help.cancel());
  await me.reload(clubLoad());
  await wait(1_000);
  expect(me.contexts.safety!.help.current).toBeNull();
  await me.view.unmount();
  await other.view.unmount();
});

it("another hunter's Ask for a Hand comes back after a relaunch as it arrived, and is receipted once", async () => {
  const safetyStore = await sqliteStore();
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
  await wait(20 * MINUTE);
  const again = await phone(air, RADIO_A, 11, { ui: SAFETY_UI, safetyStore, radio: me.radio });
  await wait(2_000);
  expect(asArrived(again)).toEqual(shown);

  // Heard again (a relay, a retry) and Sam moves on: still the one alert, where and when he asked,
  // and no second receipt.
  await heardAgain(air, id);
  await act(async () => {
    other.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Moving, pin: PIN });
  });
  await wait(10 * MINUTE);
  expect(again.contexts.safety!.board.get(RADIO_B.nodeNum)?.mode).toBe(CheckInMode.Moving);
  expect(asArrived(again)).toEqual(shown);
  expect(ourReceipts(air, id)).toHaveLength(1);
  await again.view.unmount();
  await other.view.unmount();
});

it('"I\'m OK, stop asking" goes on the air once: the pin goes, the request shows as ended until removed', async () => {
  const safetyStore = await sqliteStore();
  const { air, me, other } = await twoHunters({ safetyStore });
  const id = await samAsks(other);
  expect(asArrived(me)).toHaveLength(1);

  // Sam says he's OK: one HelpEnded on the air, and our phone takes his pin off.
  const onAirBefore = air.log.length;
  await act(async () => other.contexts.safety!.help.cancel());
  await wait(MINUTE);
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
  const safetyStore = await sqliteStore();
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
  await wait(MINUTE);
  expect(again.alerts.getSnapshot()).toEqual([]);
  expect(ourReceipts(air, id)).toHaveLength(1);
  await again.view.unmount();
  await other.view.unmount();
});

it("another club's Ask for a Hand is not brought back into this club", async () => {
  const safetyStore = await sqliteStore();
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
