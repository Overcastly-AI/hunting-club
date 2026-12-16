// The safety store brings back overdue prompts, heard check-ins and others' Ask for a Hand.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { MINUTE_MS } from '../config';
import { MemorySafetyStore } from '../safetyStore';
import { HOME, onAir, party } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { bobAsks, receiptsFrom, safety } from '../testing/safetyStoreFixtures';
import { DEADLINE, until } from '../testing/clock';

fakeTimersFromT0();

it('"Still out?" comes back with its alert time, and an alert already sent is not sent twice', async () => {
  const { phones, air } = await party({ size: 2 });
  const store = new MemorySafetyStore();
  const before = safety(phones[0]!, store);
  await before.keeper.restored;
  before.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  const prompts = collect(before.overdue, 'selfPrompt');
  await until(DEADLINE + MINUTE_MS);
  expect(prompts).toHaveLength(1);
  const { alertAt } = prompts[0]!;
  await tick(4 * MINUTE_MS);
  await before.keeper.flushed();
  before.dispose();

  // Relaunched 4 minutes into the prompt: it is up again with the same alert time.
  const after = safety(phones[0]!, store);
  const again = collect(after.overdue, 'selfPrompt');
  await after.keeper.restored;
  expect(again).toEqual([{ overdueAt: prompts[0]!.overdueAt, alertAt }]);
  await until(alertAt - 1_000);
  expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(0);
  await until(alertAt + 1_000);
  expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
  await after.keeper.flushed();
  after.dispose();

  // Relaunched again after the alert went: no prompt, no second alert.
  const later = safety(phones[0]!, store);
  const none = collect(later.overdue, 'selfPrompt');
  await later.keeper.restored;
  await tick(30 * MINUTE_MS);
  expect(none).toEqual([]);
  expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
  later.dispose();
});

it("brings back the board's heard check-ins in the same group only", async () => {
  const { phones } = await party({ size: 2 });
  const [alice, bob] = phones;
  const store = new MemorySafetyStore();
  const before = safety(alice!, store, 'club-a');
  await before.keeper.restored;
  bob!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  await tick(5_000);
  const heard = before.board.all;
  expect(heard.map((m) => m.node)).toEqual([bob!.client.myNodeNum]);
  await before.keeper.flushed();
  before.dispose();

  const same = safety(alice!, store, 'club-a');
  await same.keeper.restored;
  expect(same.board.all).toEqual(heard);
  await same.keeper.flushed();
  same.dispose();

  // Another group (another club, or none): other people, so nothing of theirs comes back.
  const other = safety(alice!, store, 'party');
  await other.keeper.restored;
  expect(other.board.all).toEqual([]);
  other.dispose();
});

it('what the new services started before the store answered wins', async () => {
  const { phones } = await party({ size: 2 });
  phones[1]!.receipts.stop();
  const store = new MemorySafetyStore();
  const before = safety(phones[0]!, store);
  await before.keeper.restored;
  before.checkIns.checkIn({ mode: CheckInMode.Moving });
  const old = before.help.ask();
  await before.keeper.flushed();
  before.dispose();

  const after = safety(phones[0]!, store);
  const placement = { mode: CheckInMode.Spot, pin: HOME } as const;
  after.checkIns.checkIn(placement);
  const fresh = after.help.ask();
  await after.keeper.restored;
  expect(fresh.id).not.toBe(old.id);
  expect(after.help.current!.id).toBe(fresh.id);
  expect(after.checkIns.current!.placement).toEqual(placement);
  after.dispose();
});

it("brings back others' Ask for a Hand not yet closed, as it first arrived, receipting its retries as before", async () => {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones;
  const store = new MemorySafetyStore();
  const before = safety(alice!, store, 'club-a');
  await before.keeper.restored;
  bob!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  await tick(5_000);
  bobAsks(bob!, 77);
  await tick(5_000);
  const heard = before.helpInbox.all;
  expect(heard).toEqual([
    expect.objectContaining({
      id: 77,
      sender: bob!.client.myNodeNum,
      pin: HOME,
      note: 'Truck stuck',
      checkIn: expect.objectContaining({ mode: CheckInMode.Spot }),
    }),
  ]);
  expect(receiptsFrom(air, alice!, 77)).toHaveLength(1);
  await before.keeper.flushed();
  before.dispose();

  // Relaunched later: the same request, at the time it first arrived; Bob's retry is not a second
  // alert. A retry heard right away gets no second receipt; one after the repeat window does
  // (safety audit 2026-12-16: receipts go without an ack, so Bob may never have had the first).
  await tick(30 * MINUTE_MS);
  const after = safety(alice!, store, 'club-a');
  const changes = collect(after.helpInbox, 'change');
  await after.keeper.restored;
  expect(after.helpInbox.all).toEqual(heard);
  bobAsks(bob!, 77);
  await tick(5 * MINUTE_MS);
  expect(receiptsFrom(air, alice!, 77)).toHaveLength(1);
  bobAsks(bob!, 77);
  await tick(5 * MINUTE_MS);
  // Still the one request as it first arrived; only its pin's time follows Bob's latest copy.
  expect(after.helpInbox.all).toEqual([{ ...heard[0], pinAt: expect.any(Number) }]);
  expect(after.helpInbox.all[0]!.pinAt).toBeGreaterThan(heard[0]!.pinAt!);
  expect(changes.every((all) => all.length === 1)).toBe(true);
  expect(receiptsFrom(air, alice!, 77)).toHaveLength(2);

  // A new request from Bob is a new alert, receipted as usual.
  bobAsks(bob!, 78);
  await tick(5_000);
  expect(after.helpInbox.all.map((h) => h.id)).toEqual([77, 78]);
  expect(receiptsFrom(air, alice!, 78)).toHaveLength(1);
  after.dispose();
});
