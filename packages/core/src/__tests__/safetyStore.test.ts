import { AppMessageType, CheckInMode, HelpAnswer } from '@huntclub/mesh';
import { collect, createClient, seededRandom, tick } from '@huntclub/mesh/testing';
import { MINUTE_MS } from '../config';
import { unixSeconds } from '../context';
import { HelpInbox } from '../helpInbox';
import { answerOf } from '../helpAnswers';
import { MemorySafetyStore } from '../safetyStore';
import { HOME, onAir, party } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { safety } from '../testing/safetyStoreFixtures';
import { DEADLINE, until } from '../testing/clock';

fakeTimersFromT0();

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

  // Bob answers a later retry: it stops, and is kept with who saw it until Alice ends it.
  bob!.receipts.start();
  await tick(5 * MINUTE_MS);
  expect(after.help.current!.status).toBe('acknowledged');
  await after.keeper.flushed();
  expect((await store.load())!.help).toMatchObject({
    id: asked.id,
    status: 'acknowledged',
    acknowledgedBy: [bob!.client.myNodeNum],
  });
  after.dispose();
});

it('an Ask for a Hand made before the radio linked is kept, survives a relaunch and goes on ready', async () => {
  const { phones, air } = await party({ size: 2 });
  const alice = phones[0]!;
  const store = new MemorySafetyStore();
  // Just relaunched with the radio off: services on a link with no node number yet.
  await alice.client.close();
  const offline = (seed: number) => {
    const client = createClient(alice.radio);
    return { ...alice, client, ctx: { client, random: seededRandom(seed) } };
  };
  const before = safety(offline(1), store);
  await before.keeper.restored;
  const asked = before.help.ask();
  await before.keeper.flushed();
  expect((await store.load())!.help).toMatchObject({ id: asked.id, attempts: 0 });
  before.dispose();

  // Relaunched again, still before the radio links: the same request, waiting.
  const relaunched = offline(2);
  const after = safety(relaunched, store);
  await after.keeper.restored;
  expect(after.help.current).toMatchObject({ id: asked.id, status: 'sending', attempts: 0 });
  await tick(MINUTE_MS);
  expect(onAir(air, AppMessageType.HelpRequest)).toEqual([]);

  await relaunched.client.connect();
  await tick(10_000);
  expect(onAir(air, AppMessageType.HelpRequest)).toEqual([
    expect.objectContaining({ id: asked.id, sender: relaunched.client.myNodeNum }),
  ]);
  expect(after.help.current!.status).toBe('acknowledged');
  after.dispose();
});

it('an Ask for a Hand already seen comes back with its answers, is not sent again, and can be ended', async () => {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones;
  const store = new MemorySafetyStore();
  const before = safety(alice!, store);
  const bobInbox = new HelpInbox(bob!.ctx, bob!.board);
  await before.keeper.restored;
  const asked = before.help.ask();
  await tick(10_000);
  bobInbox.answer(alice!.client.myNodeNum, asked.id, HelpAnswer.Coming);
  await tick(10_000);
  const seen = before.help.current!;
  expect(seen.responses).toHaveLength(1);
  await before.keeper.flushed();
  before.dispose();
  const copies = onAir(air, AppMessageType.HelpRequest).length;

  const after = safety(alice!, store);
  await after.keeper.restored;
  expect(after.help.current).toEqual(seen);
  await tick(10 * MINUTE_MS);
  expect(onAir(air, AppMessageType.HelpRequest)).toHaveLength(copies);
  // Bob changes his answer: the asker's phone, relaunched, still follows it.
  bobInbox.answer(alice!.client.myNodeNum, asked.id, HelpAnswer.CantCome);
  await tick(10_000);
  expect(answerOf(after.help.current!.responses, bob!.client.myNodeNum)).toBe(HelpAnswer.CantCome);
  after.help.cancel();
  await tick(10_000);
  expect(bobInbox.all[0]!.endedAt).toEqual(expect.any(Number));
  await after.keeper.flushed();
  expect((await store.load())!.help).toBeNull();
  after.dispose();
  bobInbox.dispose();
});

it('a hunter who checks out while the store is read is not put back on the board', async () => {
  const { phones } = await party({ size: 2 });
  const [alice, bob] = phones;
  const store = new MemorySafetyStore();
  const before = safety(alice!, store);
  await before.keeper.restored;
  bob!.checkIns.checkIn({ mode: CheckInMode.Moving });
  await tick(5_000);
  const heard = before.board.all;
  expect(heard).toHaveLength(1);
  await before.keeper.flushed();
  before.dispose();

  // A new radio link: the radio hands over the CheckOut it heard while the phone was away, before
  // the store has answered.
  const after = safety(alice!, store);
  bob!.checkIns.checkOut();
  await tick(5_000);
  await after.keeper.restored;
  expect(after.board.all).toEqual([]);
  await after.keeper.flushed();
  after.dispose();

  // The check-out is kept: even next to a stale copy of his check-in, Bob does not come back.
  const saved = (await store.load())!;
  expect(saved.board.checkOuts).toEqual([expect.objectContaining({ node: bob!.client.myNodeNum })]);
  const later = safety(
    alice!,
    new MemorySafetyStore({ ...saved, board: { ...saved.board, checkIns: heard } }),
  );
  await later.keeper.restored;
  expect(later.board.all).toEqual([]);
  later.dispose();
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

it('our check-out is kept: after a relaunch, a late alert about the ended check-in never stands for the next', async () => {
  const { phones } = await party();
  const [alice, , carol] = phones;
  carol!.receipts.stop();
  const store = new MemorySafetyStore();
  const before = safety(alice!, store);
  await before.keeper.restored;
  before.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  const ended = before.checkIns.current!.messageId;
  before.checkIns.checkOut();
  await before.keeper.flushed();
  before.dispose();

  // Relaunched, checked in again; then Carol's alert about the check-in that ended arrives.
  const after = safety(alice!, store);
  await after.keeper.restored;
  after.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  const prompts = collect(after.overdue, 'selfPrompt');
  carol!.client.sendAppMessage({
    type: AppMessageType.OverdueAlert,
    id: 0x1a7e,
    sender: carol!.client.myNodeNum,
    subject: alice!.client.myNodeNum,
    checkInId: ended,
    time: unixSeconds(Date.now()),
  });
  await tick(MINUTE_MS);
  await until(DEADLINE + MINUTE_MS);
  expect(prompts).toEqual([expect.objectContaining({ overdueAt: DEADLINE })]);
  after.dispose();
});
