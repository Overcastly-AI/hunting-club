/**
 * Safety state through the radio's other lifecycle events: the Bluetooth link dropping and coming
 * back, re-pairing the radio, the app relaunched (the OS killed it), another club, signing out and
 * forgetting the radio. Our check-in, an Ask for a Hand still unseen and "Still out?" are never
 * dropped (core SafetyKeeper; SQLite in the app). Two phones over one simulated mesh (FakeAir),
 * each with the app's whole radio stack.
 */
import { CORE_CONFIG, type SelfPromptEvent } from '@huntclub/core';
import { T0, onAir } from '@huntclub/core/testing';
import { AppMessageType, CheckInMode } from '@huntclub/mesh';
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
