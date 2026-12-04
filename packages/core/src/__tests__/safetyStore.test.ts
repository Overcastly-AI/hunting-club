import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { CheckInBoard, CheckInController } from '../checkIn';
import { CORE_CONFIG, MINUTE_MS } from '../config';
import { HelpRequester } from '../help';
import { OverdueMonitor } from '../overdue';
import { MemorySafetyStore, SafetyKeeper, type SafetyStore } from '../safetyStore';
import { HOME, T0, fixedSun, onAir, party, type Phone } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

/** fixedSun(): sunset 23:00 UTC; with the default grace our deadline is 23:30 UTC. */
const DEADLINE = Date.UTC(2026, 10, 26, 23) + CORE_CONFIG.overdue.graceMinutes * MINUTE_MS;
const until = (at: number) => tick(at - Date.now());

/**
 * One phone's safety services, as RadioServices builds them for each radio link or club, kept in
 * `store`. Building them again on the same phone is what a relaunch or a new link does.
 */
function safety(p: Phone, store: SafetyStore, group = 'party') {
  const checkIns = new CheckInController(p.ctx);
  const board = new CheckInBoard(p.ctx);
  const help = new HelpRequester(p.ctx, { getLocation: () => HOME, checkIns });
  const overdue = new OverdueMonitor(p.ctx, {
    checkIns,
    board,
    sun: fixedSun(),
    locationOf: () => HOME,
  }).start();
  const keeper = new SafetyKeeper({ store, checkIns, help, overdue, board, group });
  const dispose = () => {
    keeper.dispose();
    overdue.stop();
    help.dispose();
    board.dispose();
  };
  return { checkIns, board, help, overdue, keeper, dispose };
}

it('brings back our check-in and an Ask for a Hand, which keeps retrying until someone sees it', async () => {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones;
  bob!.receipts.stop(); // Bob's phone isn't answering yet.
  const store = new MemorySafetyStore();
  const before = safety(alice!, store);
  await before.keeper.restored;
  before.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  const asked = before.help.ask();
  await tick(MINUTE_MS);
  const open = before.checkIns.current;
  await before.keeper.flushed();
  before.dispose();
  const copiesBefore = onAir(air, AppMessageType.HelpRequest).length;
  const checkInsBefore = onAir(air, AppMessageType.CheckIn).length;

  const after = safety(alice!, store);
  await after.keeper.restored;
  expect(after.checkIns.current).toEqual(open);
  expect(after.help.current).toMatchObject({ id: asked.id, status: 'sending' });
  // Sent again at once, under the same id, still carrying our place; the check-in is not re-sent.
  await tick(1_000);
  const copies = onAir(air, AppMessageType.HelpRequest);
  expect(copies.length).toBe(copiesBefore + 1);
  expect(copies.at(-1)).toMatchObject({ id: asked.id, mode: CheckInMode.Spot });
  expect(onAir(air, AppMessageType.CheckIn)).toHaveLength(checkInsBefore);

  // Bob answers a later retry: it stops, and is not kept any more.
  bob!.receipts.start();
  await tick(5 * MINUTE_MS);
  expect(after.help.current!.status).toBe('acknowledged');
  await after.keeper.flushed();
  expect((await store.load())!.help).toBeNull();
  after.dispose();
});

it('a stopped Ask for a Hand or a check-out stays stopped', async () => {
  const { phones } = await party({ size: 2 });
  phones[1]!.receipts.stop();
  const store = new MemorySafetyStore();
  const before = safety(phones[0]!, store);
  await before.keeper.restored;
  before.checkIns.checkIn({ mode: CheckInMode.Moving });
  before.help.ask();
  before.help.cancel();
  before.checkIns.checkOut();
  await before.keeper.flushed();
  before.dispose();

  const after = safety(phones[0]!, store);
  await after.keeper.restored;
  expect(after.help.current).toBeNull();
  expect(after.checkIns.current).toBeNull();
  after.dispose();
});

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
