import { AppMessageType, CheckInMode, HelpAnswer } from '@huntclub/mesh';
import { collect, createClient, seededRandom, tick } from '@huntclub/mesh/testing';
import { CheckInController } from '../checkIn';
import { CheckInBoard } from '../checkInBoard';
import { CORE_CONFIG, HOUR_MS, KEPT_SAFETY_RECORDS, MINUTE_MS } from '../config';
import { unixSeconds } from '../context';
import { HelpRequester } from '../help';
import { HelpInbox } from '../helpInbox';
import {
  NO_PARTY,
  heardInParty,
  heardOutsideParty,
  type HeardFilter,
  type PartyOfPacket,
} from '../heardIn';
import { answerOf } from '../helpAnswers';
import { OverdueMonitor } from '../overdue';
import { PartyService } from '../partyService';
import { ReceiptService } from '../receipts';
import { MemorySafetyStore, SafetyKeeper, type SafetyStore } from '../safetyStore';
import { parseSafetySnapshot, type SafetySnapshot } from '../safetySnapshot';
import {
  FailingPartyStore,
  HOME,
  T0,
  fixedSun,
  onAir,
  packetsOnAir,
  party,
  type Phone,
} from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

/** fixedSun(): sunset 23:00 UTC; with the default grace our deadline is 23:30 UTC. */
const DEADLINE = Date.UTC(2026, 10, 26, 23) + CORE_CONFIG.overdue.graceMinutes * MINUTE_MS;
const until = (at: number) => tick(at - Date.now());

/**
 * One phone's safety services, as RadioServices builds them for each radio link or club, kept in
 * `store`. Building them again on the same phone is what a relaunch or a new link does (its
 * receipts too: the phone's own stop). `partyOf` notes the party things are heard in; `stale` is
 * what of the kept state was heard in a party left before.
 */
function safety(
  p: Phone,
  store: SafetyStore,
  group = 'party',
  {
    partyOf,
    stale,
  }: { partyOf?: PartyOfPacket; stale?: HeardFilter | Promise<HeardFilter | undefined> } = {},
) {
  p.receipts.stop();
  const receipts = new ReceiptService(p.ctx, { jitterMs: 0 }).start();
  const checkIns = new CheckInController(p.ctx);
  const board = new CheckInBoard(p.ctx, partyOf);
  const helpInbox = new HelpInbox(p.ctx, board, {}, partyOf);
  const help = new HelpRequester(p.ctx, { getLocation: () => HOME, checkIns });
  const overdue = new OverdueMonitor(p.ctx, {
    checkIns,
    board,
    sun: fixedSun(),
    locationOf: () => HOME,
  }).start();
  const keeper = new SafetyKeeper({
    store,
    checkIns,
    help,
    overdue,
    board,
    helpInbox,
    receipts,
    group,
    ...(stale ? { stale: Promise.resolve(stale) } : {}),
  });
  const dispose = () => {
    keeper.dispose();
    overdue.stop();
    help.dispose();
    helpInbox.dispose();
    receipts.stop();
    board.dispose();
  };
  return { checkIns, board, help, helpInbox, overdue, keeper, dispose };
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

/** Bob's Ask for a Hand (one copy; a retry is the same id again). */
const bobAsks = (bob: Phone, id: number, note = 'Truck stuck') =>
  bob.client.sendAppMessage({
    type: AppMessageType.HelpRequest,
    id,
    sender: bob.client.myNodeNum,
    pin: HOME,
    note,
  });
/** Bob ends his Ask for a Hand `ackedId` ("I'm OK"). */
const bobEnds = (bob: Phone, ackedId: number, id = 78) =>
  bob.client.sendAppMessage({
    type: AppMessageType.HelpEnded,
    id,
    sender: bob.client.myNodeNum,
    ackedId,
  });
/** Receipts Alice's phone sent for message `id`. */
const receiptsFrom = (air: Air, alice: Phone, id: number) =>
  onAir(air, AppMessageType.Receipt).filter(
    (r) => r.sender === alice.client.myNodeNum && r.ackedId === id,
  );
type Air = Awaited<ReturnType<typeof party>>['air'];

it("brings back others' Ask for a Hand not yet closed, as it first arrived, with no second receipt", async () => {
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
  // alert and gets no second receipt (however long since the first).
  await tick(30 * MINUTE_MS);
  const after = safety(alice!, store, 'club-a');
  const changes = collect(after.helpInbox, 'change');
  await after.keeper.restored;
  expect(after.helpInbox.all).toEqual(heard);
  bobAsks(bob!, 77);
  await tick(5 * MINUTE_MS);
  bobAsks(bob!, 77);
  await tick(5 * MINUTE_MS);
  // Still the one request as it first arrived; only its pin's time follows Bob's latest copy.
  expect(after.helpInbox.all).toEqual([{ ...heard[0], pinAt: expect.any(Number) }]);
  expect(after.helpInbox.all[0]!.pinAt).toBeGreaterThan(heard[0]!.pinAt!);
  expect(changes.every((all) => all.length === 1)).toBe(true);
  expect(receiptsFrom(air, alice!, 77)).toHaveLength(1);

  // A new request from Bob is a new alert, receipted as usual.
  bobAsks(bob!, 78);
  await tick(5_000);
  expect(after.helpInbox.all.map((h) => h.id)).toEqual([77, 78]);
  expect(receiptsFrom(air, alice!, 78)).toHaveLength(1);
  after.dispose();
});

/** `store`, read only once `answer()` is called (a slow phone store). */
function slow(store: SafetyStore) {
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  const slowStore: SafetyStore = {
    load: async () => {
      await answered;
      return store.load();
    },
    save: (snapshot) => store.save(snapshot),
  };
  return { store: slowStore, answer };
}

describe('a request heard again on a new radio link before the store answers', () => {
  /**
   * Bob asks; Carol answers "Coming" and Alice's phone keeps both. Then Alice's radio link goes
   * and comes back (its de-duplication starts afresh), with her store slow to answer.
   */
  async function heardThenRelinked() {
    const { phones, air } = await party();
    const [alice, bob, carol] = phones;
    const store = new MemorySafetyStore();
    const before = safety(alice!, store);
    const carolInbox = new HelpInbox(carol!.ctx, carol!.board);
    await before.keeper.restored;
    bobAsks(bob!, 77);
    await tick(5_000);
    carolInbox.answer(bob!.client.myNodeNum, 77, HelpAnswer.Coming);
    await tick(5_000);
    const [saved] = before.helpInbox.all;
    expect(answerOf(saved!.responses, carol!.client.myNodeNum)).toBe(HelpAnswer.Coming);
    await alice!.client.close();
    await before.keeper.flushed();
    before.dispose();

    await tick(MINUTE_MS);
    const client = createClient(alice!.radio);
    const relinked = { ...alice!, client, ctx: { client, random: seededRandom(1) } };
    await client.connect();
    const gate = slow(store);
    const after = safety(relinked, gate.store);
    return {
      alice: relinked,
      bob: bob!,
      carol: carol!,
      carolInbox,
      air,
      store,
      saved: saved!,
      after,
      gate,
    };
  }

  it("keeps the saved answers and what was heard first, with the hunter's newer answer", async () => {
    const { alice, bob, carol, store, saved, after, gate } = await heardThenRelinked();
    // Bob's retry is heard on the new link, and Alice answers it, before the store answers.
    bobAsks(bob, 77);
    await tick(5_000);
    expect(after.helpInbox.all[0]!.responses).toBeUndefined();
    after.helpInbox.answer(bob.client.myNodeNum, 77, HelpAnswer.CantCome);
    await tick(5_000);

    gate.answer();
    await after.keeper.restored;
    const [help] = after.helpInbox.all;
    // As it first arrived, seen, with both Carol's saved answer and Alice's newer one.
    expect(help).toMatchObject({ id: 77, heardAt: saved.heardAt, pin: HOME, note: 'Truck stuck' });
    expect(help!.seen).toBe(true);
    expect(help!.endedAt).toBeUndefined();
    expect(answerOf(help!.responses, carol.client.myNodeNum)).toBe(HelpAnswer.Coming);
    expect(answerOf(help!.responses, alice.client.myNodeNum)).toBe(HelpAnswer.CantCome);
    expect(help!.responses).toHaveLength(2);

    // And kept that way for the next relaunch.
    await after.keeper.flushed();
    expect((await store.load())!.helpInbox!.open).toEqual([help]);
    after.dispose();
  });

  it('an answer heard live replaces the saved answer from the same person', async () => {
    const { carol, carolInbox, bob, after, gate } = await heardThenRelinked();
    bobAsks(bob, 77);
    await tick(5_000);
    carolInbox.answer(bob.client.myNodeNum, 77, HelpAnswer.CantCome);
    await tick(5_000);

    gate.answer();
    await after.keeper.restored;
    const [help] = after.helpInbox.all;
    expect(help!.responses).toEqual([
      expect.objectContaining({ member: carol.client.myNodeNum, answer: HelpAnswer.CantCome }),
    ]);
    // Not seen on either side: still alerted.
    expect(help!.seen).toBeUndefined();
    after.dispose();
  });

  it('ended in the saved copy stays ended, and our answer given meanwhile is no longer sent', async () => {
    const { alice, bob, air, store, after, gate } = await heardThenRelinked();
    // The phone kept it as ended (Bob said "I'm OK" while the old link was up).
    const snapshot = (await store.load())!;
    const endedAt = Date.now() - 30_000;
    Object.assign(snapshot.helpInbox!.open[0]!, { endedAt, seen: true });
    await store.save(snapshot);
    // A late retry is heard on the new link, and Alice answers it; her radio can't get it out.
    bobAsks(bob, 77);
    await tick(5_000);
    alice.radio.ackMode = 'nak';
    after.helpInbox.answer(bob.client.myNodeNum, 77, HelpAnswer.Coming);
    await tick(5_000);

    gate.answer();
    await after.keeper.restored;
    const [help] = after.helpInbox.all;
    expect(help!.endedAt).toBe(endedAt);
    expect(answerOf(help!.responses, alice.client.myNodeNum)).toBe(HelpAnswer.Coming);
    const copies = packetsOnAir(air, AppMessageType.HelpReply).length;
    await tick(HOUR_MS);
    expect(packetsOnAir(air, AppMessageType.HelpReply)).toHaveLength(copies);
    await after.keeper.flushed();
    expect((await store.load())!.helpInbox!.replying).toEqual([]);
    after.dispose();
  });

  it('ended on the new link stays ended', async () => {
    const { bob, after, gate } = await heardThenRelinked();
    bobAsks(bob, 77);
    await tick(5_000);
    bobEnds(bob, 77);
    await tick(5_000);
    const { endedAt } = after.helpInbox.all[0]!;
    expect(endedAt).toEqual(expect.any(Number));

    gate.answer();
    await after.keeper.restored;
    expect(after.helpInbox.all).toEqual([expect.objectContaining({ endedAt, seen: true })]);
    after.dispose();
  });

  it('ended on the new link before it is back, it comes back ended; one not kept stays closed', async () => {
    const { bob, carol, store, saved, after, gate } = await heardThenRelinked();
    // Bob says "I'm OK" before any retry is heard on the new link; and ends one never heard here.
    bobEnds(bob, 77);
    bobEnds(bob, 90, 91);
    await tick(5_000);
    const endedAt = Date.now() - 5_000;
    expect(after.helpInbox.all).toEqual([]);

    gate.answer();
    await after.keeper.restored;
    // As it first arrived, with Carol's answer, marked ended as if heard after it came back.
    const [help] = after.helpInbox.all;
    expect(after.helpInbox.all).toHaveLength(1);
    expect(help).toMatchObject({ id: 77, heardAt: saved.heardAt, endedAt, seen: true });
    expect(answerOf(help!.responses, carol.client.myNodeNum)).toBe(HelpAnswer.Coming);
    await after.keeper.flushed();
    const kept = (await store.load())!.helpInbox!;
    expect(kept.open).toEqual([help]);
    expect(kept.closed).toEqual([{ sender: bob.client.myNodeNum, id: 90 }]);

    // A late copy of the one never heard here stays closed.
    bobAsks(bob, 90);
    await tick(5 * MINUTE_MS);
    expect(after.helpInbox.all.map((h) => h.id)).toEqual([77]);
    // The hunter closes it as usual.
    after.helpInbox.dismiss(bob.client.myNodeNum, 77);
    expect(after.helpInbox.all).toEqual([]);
    after.dispose();
  });

  it('closed on the phone stays closed, though the asker ended it on the new link', async () => {
    const { bob, store, after, gate } = await heardThenRelinked();
    const snapshot = (await store.load())!;
    const ref = { sender: bob.client.myNodeNum, id: 77 };
    await store.save({
      ...snapshot,
      helpInbox: { ...snapshot.helpInbox!, closed: [ref] },
    });
    bobEnds(bob, 77);
    await tick(5_000);

    gate.answer();
    await after.keeper.restored;
    expect(after.helpInbox.all).toEqual([]);
    after.dispose();
  });

  it('a request heard live keeps its place, oldest first', async () => {
    const { bob, store, saved, after, gate } = await heardThenRelinked();
    // The phone also kept an earlier request from Bob.
    const snapshot = (await store.load())!;
    const earlier = { ...saved, id: 76, heardAt: saved.heardAt - MINUTE_MS };
    snapshot.helpInbox!.open.unshift(earlier);
    await store.save(snapshot);
    // A retry of the later one is heard on the new link first, then a new request.
    bobAsks(bob, 77);
    await tick(5_000);
    bobAsks(bob, 79);
    await tick(5_000);

    gate.answer();
    await after.keeper.restored;
    expect(after.helpInbox.all.map((h) => h.id)).toEqual([76, 77, 79]);
    after.dispose();
  });
});

describe('leaving the group (a free party)', () => {
  /**
   * Alice (kept in `store`), Bob and Carol check in; Carol checks out again and Bob asks for a
   * hand: everything Alice's phone keeps about the party.
   */
  async function heardInTheParty() {
    const { phones, air } = await party();
    const [alice, bob, carol] = phones;
    const store = new MemorySafetyStore();
    const kept = safety(alice!, store);
    await kept.keeper.restored;
    kept.checkIns.checkIn({ mode: CheckInMode.Moving });
    bob!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    carol!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(5_000);
    carol!.checkIns.checkOut();
    bobAsks(bob!, 77);
    await tick(5_000);
    expect(kept.board.all.map((m) => m.node)).toEqual([bob!.client.myNodeNum]);
    expect(kept.board.checkedOut.map((c) => c.node)).toEqual([carol!.client.myNodeNum]);
    expect(kept.helpInbox.all.map((h) => h.id)).toEqual([77]);
    return { alice: alice!, bob: bob!, carol: carol!, air, store, kept };
  }

  /** What the store holds of the party: nothing heard in it is left. */
  const nothingHeard = {
    board: { group: 'party', checkIns: [], checkOuts: [] },
    helpInbox: { group: 'party', open: [], closed: [], replying: [] },
  };

  it('forgets what was heard, here and in the store, and checks us out while the party hears it', async () => {
    const { alice, bob, store, kept } = await heardInTheParty();
    // Past Bob's deadline: Alice's phone alerted the party about him (and about her own).
    await until(DEADLINE + 14 * MINUTE_MS);
    const aboutBob = (key: string) => key.startsWith(`${bob.client.myNodeNum >>> 0}:`);
    const aboutUs = (key: string) => key.startsWith('self:');
    expect(kept.overdue.state.alerted.some(aboutBob)).toBe(true);
    expect(kept.overdue.state.alerted.some(aboutUs)).toBe(true);
    expect(bob.board.get(alice.client.myNodeNum)).toBeDefined();
    const asked = kept.help.ask();
    const sharing = collect(kept.checkIns, 'locationSharing');

    await kept.keeper.leaveGroup({ checkOut: true });
    expect(kept.checkIns.current).toBeNull();
    expect(sharing.at(-1)).toBe(false);
    expect(kept.board.all).toEqual([]);
    expect(kept.board.checkedOut).toEqual([]);
    expect(kept.helpInbox.state).toEqual({ open: [], closed: [], replying: [] });
    expect(kept.overdue.state.alerted.some(aboutBob)).toBe(false);
    expect(kept.overdue.state.alerted.some(aboutUs)).toBe(true);
    // Our Ask for a Hand ends, saying why: the hunter left the party.
    expect(kept.help.current).toMatchObject({
      id: asked.id,
      status: 'cancelled',
      endedBy: 'leftParty',
    });
    expect(await store.load()).toMatchObject({ checkIn: null, ...nothingHeard });
    // Our CheckOut went out on the party's channel: Bob's phone drops our pin.
    await tick(5_000);
    expect(bob.board.get(alice.client.myNodeNum)).toBeUndefined();
    kept.dispose();

    // Relaunched (or the next party joined): none of it comes back.
    const after = safety(alice, store);
    await after.keeper.restored;
    expect(after.checkIns.current).toBeNull();
    expect(after.board.all).toEqual([]);
    expect(after.helpInbox.all).toEqual([]);
    after.dispose();
  });

  it('an Ask for a Hand made while not checked in ends too, saying why, and stops trying', async () => {
    const { air, bob, carol, store, kept } = await heardInTheParty();
    kept.checkIns.checkOut();
    // Nobody sees it before we leave.
    bob.receipts.stop();
    carol.receipts.stop();
    const asked = kept.help.ask();
    await tick(MINUTE_MS);
    expect(kept.help.current).toMatchObject({ id: asked.id, status: 'sending' });

    await kept.keeper.leaveGroup({ checkOut: true });
    expect(kept.help.current).toMatchObject({
      id: asked.id,
      status: 'cancelled',
      endedBy: 'leftParty',
    });
    expect(await store.load()).toMatchObject({ help: null });
    const copies = () => onAir(air, AppMessageType.HelpRequest).filter((h) => h.id === asked.id);
    const sent = copies().length;
    await tick(HOUR_MS);
    expect(copies()).toHaveLength(sent);
    kept.dispose();
  });

  it('a join refused as full keeps our check-in: we were never in that party', async () => {
    const { store, kept } = await heardInTheParty();
    const open = kept.checkIns.current;
    const asked = kept.help.ask();

    await kept.keeper.leaveGroup({ checkOut: false });
    expect(kept.checkIns.current).toEqual(open);
    expect(kept.help.current).toMatchObject({ id: asked.id, status: 'sending' });
    expect(kept.board.all).toEqual([]);
    expect(kept.helpInbox.all).toEqual([]);
    expect(await store.load()).toMatchObject({ checkIn: open, ...nothingHeard });
    kept.dispose();
  });

  it('left before the kept state is back: what comes back is forgotten too', async () => {
    const { alice, store, kept } = await heardInTheParty();
    await kept.keeper.flushed();
    kept.dispose();

    const gate = slow(store);
    const after = safety(alice, gate.store);
    const left = after.keeper.leaveGroup({ checkOut: true });
    gate.answer();
    await left;
    expect(after.checkIns.current).toBeNull();
    expect(after.board.all).toEqual([]);
    expect(after.helpInbox.all).toEqual([]);
    expect(await store.load()).toMatchObject({ checkIn: null, ...nothingHeard });
    after.dispose();
  });
});

describe('a party left before this app run (killed while leaving, or by a build that kept it)', () => {
  /** Alice checked in and Bob checked in and asked for a hand, all heard in party A. */
  async function heardInPartyA() {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones;
    const store = new MemorySafetyStore();
    const before = safety(alice!, store, 'party', { partyOf: () => 'partyA' });
    await before.keeper.restored;
    before.checkIns.checkIn({ mode: CheckInMode.Moving });
    bob!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    bobAsks(bob!, 77);
    await tick(5_000);
    expect(before.board.all).toEqual([expect.objectContaining({ party: 'partyA' })]);
    expect(before.helpInbox.all).toEqual([expect.objectContaining({ id: 77, party: 'partyA' })]);
    const open = before.checkIns.current;
    await before.keeper.flushed();
    before.dispose();
    return { alice: alice!, store, open };
  }

  const inParty = (id: string, joinedAt = T0) =>
    heardOutsideParty({ id, joinedAt }, { wholeBoard: true });

  it('still in it: everything comes back', async () => {
    const { alice, store } = await heardInPartyA();
    const after = safety(alice, store, 'party', { stale: inParty('partyA') });
    await after.keeper.restored;
    expect(after.board.all).toHaveLength(1);
    expect(after.helpInbox.all).toHaveLength(1);
    after.dispose();
  });

  it('the saved party cannot be read: everything comes back, and every change is kept', async () => {
    const { alice, store, open } = await heardInPartyA();
    // As the app wires them (coreServices): the keeper waits on the saved party.
    const partyService = new PartyService(alice.ctx, { store: new FailingPartyStore('load') });
    const stale = partyService.restored.then((p) => heardOutsideParty(p, { wholeBoard: true }));
    const after = safety(alice, store, 'party', { stale });
    await partyService.restore();
    await after.keeper.restored;
    // Which party this phone is in is not known: nothing heard is dropped on a guess.
    expect(after.checkIns.current).toEqual(open);
    expect(after.board.all).toHaveLength(1);
    expect(after.helpInbox.all).toHaveLength(1);
    // Kept from here on: a check-out, then a new Ask for a Hand.
    after.checkIns.checkOut();
    const asked = after.help.ask();
    await after.keeper.flushed();
    expect(await store.load()).toMatchObject({ checkIn: null, help: { id: asked.id } });
    after.dispose();
    partyService.dispose();
  });

  it('in another party, or none: what was heard in it never comes back and goes from the store, once', async () => {
    for (const stale of [
      inParty('partyB', Date.now()),
      heardOutsideParty(null, { wholeBoard: true }),
    ]) {
      const { alice, store, open } = await heardInPartyA();
      const after = safety(alice, store, 'party', { stale });
      await after.keeper.restored;
      expect(after.board.all).toEqual([]);
      expect(after.helpInbox.all).toEqual([]);
      // Our own check-in is ours: it comes back.
      expect(after.checkIns.current).toEqual(open);
      await after.keeper.flushed();
      expect(await store.load()).toMatchObject({
        checkIn: open,
        board: { checkIns: [], checkOuts: [] },
        helpInbox: { open: [], replying: [] },
      });
      after.dispose();
      // Idempotent: the next start finds nothing more to forget.
      const next = safety(alice, store, 'party', { stale });
      await next.keeper.restored;
      expect(next.checkIns.current).toEqual(open);
      expect(next.board.all).toEqual([]);
      next.dispose();
    }
  });

  it('kept by a build that noted no party: what was heard before the current party was joined goes', async () => {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones;
    const store = new MemorySafetyStore();
    const before = safety(alice!, store);
    await before.keeper.restored;
    bob!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    bobAsks(bob!, 77);
    await tick(5_000);
    expect(before.board.all[0]!.party).toBeUndefined();
    await before.keeper.flushed();
    before.dispose();

    // Joined before it was heard: the current party's, so it stays.
    const same = safety(alice!, store, 'party', { stale: inParty('partyA', T0) });
    await same.keeper.restored;
    expect(same.board.all).toHaveLength(1);
    expect(same.helpInbox.all).toHaveLength(1);
    await same.keeper.flushed();
    same.dispose();
    // Joined since: it was another party's.
    const after = safety(alice!, store, 'party', { stale: inParty('partyB', Date.now()) });
    await after.keeper.restored;
    expect(after.board.all).toEqual([]);
    expect(after.helpInbox.all).toEqual([]);
    after.dispose();
  });
});

it('inside a club, leaving a party forgets only what was heard on its channel; the club’s stays', async () => {
  const { phones } = await party();
  const [alice, bob, carol] = phones;
  // Bob is in the party but not the club (heard on the party's channel); Carol is in the club.
  let heardIn = 'partyA';
  const store = new MemorySafetyStore();
  const kept = safety(alice!, store, 'club-a', { partyOf: () => heardIn });
  await kept.keeper.restored;
  kept.checkIns.checkIn({ mode: CheckInMode.Moving });
  bob!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  bobAsks(bob!, 77);
  await tick(5_000);
  heardIn = NO_PARTY;
  carol!.checkIns.checkIn({ mode: CheckInMode.Moving });
  bobAsks(carol!, 88);
  await until(DEADLINE + 14 * MINUTE_MS);
  const about = (p: Phone) => (key: string) => key.startsWith(`${p.client.myNodeNum >>> 0}:`);
  expect(kept.overdue.state.alerted.some(about(bob!))).toBe(true);
  expect(kept.overdue.state.alerted.some(about(carol!))).toBe(true);
  const open = kept.checkIns.current;
  const asked = kept.help.ask();

  await kept.keeper.leaveGroup({ checkOut: false, heard: heardInParty('partyA') });
  const carolNode = carol!.client.myNodeNum;
  expect(kept.board.all.map((m) => m.node)).toEqual([carolNode]);
  expect(kept.helpInbox.all.map((h) => [h.sender, h.id])).toEqual([[carolNode, 88]]);
  expect(kept.overdue.state.alerted.some(about(bob!))).toBe(false);
  expect(kept.overdue.state.alerted.some(about(carol!))).toBe(true);
  // Our check-in and Ask for a Hand went to the whole club: they stay.
  expect(kept.checkIns.current).toEqual(open);
  expect(kept.help.current).toMatchObject({ id: asked.id, status: 'sending' });
  expect(await store.load()).toMatchObject({
    board: { checkIns: [expect.objectContaining({ node: carolNode })] },
    helpInbox: { open: [expect.objectContaining({ id: 88 })] },
  });
  kept.dispose();
});

it("a closed Ask for a Hand stays closed, and another group's are not brought back", async () => {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones;
  const store = new MemorySafetyStore();
  const before = safety(alice!, store, 'club-a');
  await before.keeper.restored;
  bobAsks(bob!, 77);
  bobAsks(bob!, 78);
  await tick(5_000);
  before.helpInbox.dismiss(bob!.client.myNodeNum, 77);
  expect(before.helpInbox.all.map((h) => h.id)).toEqual([78]);
  await before.keeper.flushed();
  before.dispose();

  const after = safety(alice!, store, 'club-a');
  await after.keeper.restored;
  expect(after.helpInbox.all.map((h) => h.id)).toEqual([78]);
  // Heard again: still closed, no receipt.
  bobAsks(bob!, 77);
  await tick(5 * MINUTE_MS);
  expect(after.helpInbox.all.map((h) => h.id)).toEqual([78]);
  expect(receiptsFrom(air, alice!, 77)).toHaveLength(1);
  await after.keeper.flushed();
  after.dispose();

  // Another club (or none): other people, so nothing of theirs comes back.
  const other = safety(alice!, store, 'party');
  await other.keeper.restored;
  expect(other.helpInbox.all).toEqual([]);
  other.dispose();
});

it('keeps the latest Ask for a Hand records, and reads a snapshot from before they were kept', async () => {
  const { phones } = await party({ size: 2 });
  const [alice, bob] = phones;
  const store = new MemorySafetyStore();
  const before = safety(alice!, store);
  await before.keeper.restored;
  // More than are kept, both open and closed: the latest of each are kept.
  const closed = KEPT_SAFETY_RECORDS + 2;
  const count = 2 * closed;
  for (let id = 1; id <= count; id++) bobAsks(bob!, id);
  await tick(MINUTE_MS);
  for (let id = 1; id <= closed; id++) before.helpInbox.dismiss(bob!.client.myNodeNum, id);
  expect(before.helpInbox.all).toHaveLength(count - closed);
  await before.keeper.flushed();
  const saved = (await store.load())!.helpInbox!;
  expect(saved.open.map((h) => h.id)).toEqual(
    before.helpInbox.all.slice(-KEPT_SAFETY_RECORDS).map((h) => h.id),
  );
  expect(saved.open.at(-1)!.id).toBe(count);
  expect(saved.closed).toHaveLength(KEPT_SAFETY_RECORDS);
  expect(saved.closed.at(-1)).toEqual({ sender: bob!.client.myNodeNum, id: closed });
  before.dispose();

  // Written before others' Ask for a Hand were kept: everything else still comes back.
  const { helpInbox: _dropped, ...older } = (await store.load())!;
  const after = safety(alice!, new MemorySafetyStore(older));
  await after.keeper.restored;
  expect(after.helpInbox.all).toEqual([]);
  after.dispose();
});

describe('our answer to an Ask for a Hand that has not got out yet', () => {
  const replies = (air: Air) => packetsOnAir(air, AppMessageType.HelpReply);

  /**
   * Bob asks; Alice answers "Coming" but her radio can't get it out (no neighbour heard it
   * relayed), then her services go (a relaunch or a new link) with the answer kept.
   */
  async function answeredThenGone() {
    const { phones, air } = await party();
    const [alice, bob, carol] = phones;
    const store = new MemorySafetyStore();
    const before = safety(alice!, store);
    await before.keeper.restored;
    bobAsks(bob!, 77);
    await tick(5_000);
    alice!.radio.ackMode = 'nak';
    const first = before.helpInbox.answer(bob!.client.myNodeNum, 77, HelpAnswer.Coming)!;
    await tick(3 * MINUTE_MS);
    await before.keeper.flushed();
    const kept = (await store.load())!.helpInbox!.replying!;
    expect(kept).toEqual([
      {
        reply: expect.objectContaining({ subject: bob!.client.myNodeNum, ackedId: 77 }),
        packetId: first.id,
        attempts: replies(air).length,
      },
    ]);
    expect(kept[0]!.attempts).toBeGreaterThan(1);
    return { alice: alice!, bob: bob!, carol: carol!, air, store, before, first };
  }

  /** Every copy so far is one packet and one message: receivers keep the first, drop the rest. */
  const oneAnswer = (air: Air, packetId: number) => {
    expect(new Set(replies(air).map((c) => c.packetId))).toEqual(new Set([packetId]));
    expect(new Set(replies(air).map((c) => c.message.id)).size).toBe(1);
  };

  it('is sent again after a relaunch, under the same packet, until the radio acks it', async () => {
    const { alice, air, store, before, first } = await answeredThenGone();
    before.dispose();
    const copiesBefore = replies(air).length;

    const after = safety(alice, store);
    await after.keeper.restored;
    await tick(1_000);
    expect(replies(air)).toHaveLength(copiesBefore + 1);
    // On the usual schedule, counting on from the copies already sent (not from the start).
    await tick(MINUTE_MS);
    expect(replies(air)).toHaveLength(copiesBefore + 1);
    await tick(10 * MINUTE_MS);
    expect(replies(air).length).toBeGreaterThan(copiesBefore + 1);
    oneAnswer(air, first.id);

    alice.radio.ackMode = 'auto';
    await tick(10 * MINUTE_MS);
    const whenOut = replies(air).length;
    await tick(2 * HOUR_MS);
    expect(replies(air)).toHaveLength(whenOut);
    await after.keeper.flushed();
    expect((await store.load())!.helpInbox!.replying).toEqual([]);
    after.dispose();
  });

  it('after a new radio link, is sent again once the radio is ready', async () => {
    const { alice, air, store, before, first } = await answeredThenGone();
    // The link goes: what was waiting on the radio is cancelled, the answer stays kept.
    await alice.client.close();
    await tick(1_000);
    await before.keeper.flushed();
    before.dispose();
    expect((await store.load())!.helpInbox!.replying).toHaveLength(1);
    const copiesBefore = replies(air).length;

    const client = createClient(alice.radio);
    const relinked = { ...alice, client, ctx: { client, random: seededRandom(1) } };
    const after = safety(relinked, store);
    await after.keeper.restored;
    await tick(1_000);
    expect(replies(air)).toHaveLength(copiesBefore);
    await client.connect();
    await tick(1_000);
    expect(replies(air)).toHaveLength(copiesBefore + 1);
    oneAnswer(air, first.id);
    after.dispose();
  });

  it('stops when the asker ends the request, and is not brought back for one ended or closed', async () => {
    const ended = await answeredThenGone();
    ended.before.dispose();
    const after = safety(ended.alice, ended.store);
    await after.keeper.restored;
    await tick(1_000);
    bobEnds(ended.bob, 77);
    await tick(5_000);
    const whenEnded = replies(ended.air).length;
    await tick(HOUR_MS);
    expect(replies(ended.air)).toHaveLength(whenEnded);
    await after.keeper.flushed();
    after.dispose();
    // Ended: kept as ended, its answer no longer sent.
    expect((await ended.store.load())!.helpInbox!.replying).toEqual([]);

    const closed = await answeredThenGone();
    const saved = (await closed.store.load())!;
    closed.before.dispose();
    const copies = replies(closed.air).length;
    // Closed on the phone (as written by a later run): its answer is not sent again.
    const { open, ...rest } = saved.helpInbox!;
    const closedRef = { sender: closed.bob.client.myNodeNum, id: 77 };
    const store = new MemorySafetyStore({
      ...saved,
      helpInbox: { ...rest, open: [], closed: [closedRef] },
    });
    expect(open).toHaveLength(1);
    const again = safety(closed.alice, store);
    await again.keeper.restored;
    await tick(HOUR_MS);
    expect(replies(closed.air)).toHaveLength(copies);
    again.dispose();
  });

  it('a changed answer after a relaunch takes over from the kept one', async () => {
    const { alice, bob, air, store, before, first } = await answeredThenGone();
    before.dispose();
    const after = safety(alice, store);
    await after.keeper.restored;
    await tick(1_000);
    const cant = after.helpInbox.answer(bob.client.myNodeNum, 77, HelpAnswer.CantCome)!;
    const comingCopies = replies(air).filter((c) => c.packetId === first.id).length;
    await tick(30 * MINUTE_MS);
    expect(replies(air).filter((c) => c.packetId === first.id)).toHaveLength(comingCopies);
    expect(replies(air).filter((c) => c.packetId === cant.id).length).toBeGreaterThan(1);
    await after.keeper.flushed();
    expect((await store.load())!.helpInbox!.replying).toEqual([
      expect.objectContaining({ packetId: cant.id }),
    ]);
    after.dispose();
  });

  it('is not sent from another radio (it would be someone else answering)', async () => {
    const { alice, carol, air, store, before } = await answeredThenGone();
    before.dispose();
    const copies = replies(air).length;
    // Carol's radio paired to Alice's phone, still in the same group: the request comes back.
    const after = safety({ ...alice, client: carol.client, ctx: carol.ctx }, store);
    await after.keeper.restored;
    expect(after.helpInbox.all.map((h) => h.id)).toEqual([77]);
    await tick(HOUR_MS);
    expect(replies(air)).toHaveLength(copies);
    await after.keeper.flushed();
    expect((await store.load())!.helpInbox!.replying).toEqual([]);
    after.dispose();
  });
});

describe('a kept snapshot read back (build 9 audit: whatever an older build or a damaged row left)', () => {
  /** A store holding `raw` as the phone's row held it (any JSON). */
  const rowStore = (raw: unknown): SafetyStore => ({
    load: async () => raw as SafetySnapshot,
    save: async () => undefined,
  });

  it('reads a snapshot from before check-outs, answers and unsent replies were kept', () => {
    // As builds 8 and earlier wrote it: no checkOuts, no help status or answers, no replying.
    const older = {
      checkIn: {
        placement: { mode: CheckInMode.Spot, pin: HOME },
        messageId: 5,
        checkedInAt: T0,
        modeSince: T0,
      },
      help: { id: 9, attempts: 2, startedAt: T0 },
      overdue: { alerted: ['1:2'], selfPrompt: null },
      board: {
        group: 'party',
        checkIns: [{ node: 7, mode: CheckInMode.Moving, checkInId: 3, since: T0 }],
      },
      helpInbox: { group: 'party', open: [{ id: 77, sender: 7, heardAt: T0 }], closed: [] },
    };
    expect(parseSafetySnapshot(older)).toEqual({
      ...older,
      board: { ...older.board, checkOuts: [] },
      helpInbox: { ...older.helpInbox, replying: [] },
    });
    // Written before others' Ask for a Hand were kept at all.
    const { helpInbox: _none, ...oldest } = older;
    expect(parseSafetySnapshot(oldest)).not.toHaveProperty('helpInbox');
  });

  it('reads a zone saved as an area before zones (areaId): a check-in open across the update stays', () => {
    const saved = {
      checkIn: {
        placement: { mode: CheckInMode.Zone, areaId: 9 },
        messageId: 5,
        checkedInAt: T0,
        modeSince: T0,
      },
      help: null,
      overdue: { alerted: [], selfPrompt: null },
      board: {
        group: 'club',
        checkIns: [{ node: 7, mode: CheckInMode.Zone, areaId: 4, checkInId: 3, since: T0 }],
      },
    };
    const parsed = parseSafetySnapshot(saved)!;
    expect(parsed.checkIn!.placement).toEqual({ mode: CheckInMode.Zone, zoneId: 9 });
    expect(parsed.board.checkIns).toEqual([
      { node: 7, mode: CheckInMode.Zone, zoneId: 4, checkInId: 3, since: T0 },
    ]);
  });

  it('leaves out what it cannot read and keeps the rest', () => {
    expect(parseSafetySnapshot(null)).toBeNull();
    expect(parseSafetySnapshot('{')).toBeNull();
    const parsed = parseSafetySnapshot({
      checkIn: { placement: { mode: 99 }, messageId: 1, checkedInAt: T0 },
      checkOut: { checkInId: 'x', sentAt: T0 },
      help: { id: 'x' },
      overdue: {},
      board: {
        group: 'party',
        checkIns: [null, { node: 7 }, { node: 8, mode: 1, checkInId: 2, since: T0 }],
      },
      helpInbox: {
        group: 'party',
        open: 'x',
        closed: [{ sender: 7, id: 1 }, 5],
        replying: [{ packetId: 1 }],
      },
    });
    expect(parsed).toEqual({
      checkIn: null,
      help: null,
      overdue: { alerted: [], selfPrompt: null },
      board: {
        group: 'party',
        checkIns: [{ node: 8, mode: 1, checkInId: 2, since: T0 }],
        checkOuts: [],
      },
      helpInbox: { group: 'party', open: [], closed: [{ sender: 7, id: 1 }], replying: [] },
    });
    // A damaged optional field reads as absent; a stand check-in with no stand is not a check-in.
    const damaged = parseSafetySnapshot({
      checkIn: { placement: { mode: CheckInMode.Stand }, messageId: 1, checkedInAt: T0 },
      help: { id: 1, attempts: 1, startedAt: T0, note: 5, responses: [{ member: 7 }, 'x'] },
      board: {
        group: 'party',
        checkIns: [{ node: 8, mode: 1, checkInId: 2, since: T0, pin: { lat: 'x' }, until: null }],
      },
      helpInbox: {
        group: 'party',
        open: [
          {
            id: 77,
            sender: 7,
            heardAt: T0,
            pin: 'here',
            responses: 'none',
            checkIn: { node: 7 },
            seen: 'yes',
          },
        ],
        closed: [],
        // A reply an older build kept that can't go on the air (no sender) is not sent again.
        replying: [
          { packetId: 1, attempts: 1, reply: { type: 9, id: 1, subject: 7, ackedId: 77 } },
        ],
      },
    })!;
    expect(damaged.checkIn).toBeNull();
    expect(damaged.help).toEqual({ id: 1, attempts: 1, startedAt: T0, responses: [] });
    expect(damaged.board.checkIns).toEqual([{ node: 8, mode: 1, checkInId: 2, since: T0 }]);
    expect(damaged.helpInbox!.open).toEqual([{ id: 77, sender: 7, heardAt: T0, responses: [] }]);
    expect(damaged.helpInbox!.replying).toEqual([]);
    // A check-in kept without its mode time starts the mode with the check-in.
    expect(
      parseSafetySnapshot({
        checkIn: { placement: { mode: CheckInMode.Moving }, messageId: 1, checkedInAt: T0 },
      })!.checkIn,
    ).toEqual({
      placement: { mode: CheckInMode.Moving },
      messageId: 1,
      checkedInAt: T0,
      modeSince: T0,
    });
  });

  it('a damaged row still brings back what it can, and the state is kept again from then on', async () => {
    const { phones } = await party({ size: 2 });
    const [alice] = phones;
    let written: SafetySnapshot | undefined;
    const store: SafetyStore = {
      ...rowStore({
        checkIn: {
          placement: { mode: CheckInMode.Moving },
          messageId: 1,
          checkedInAt: T0,
          modeSince: T0,
        },
        overdue: { alerted: 'not a list' },
        board: 'damaged',
      }),
      save: async (snapshot) => void (written = snapshot),
    };
    const after = safety(alice!, store);
    await after.keeper.restored;
    expect(after.checkIns.current).toMatchObject({ messageId: 1 });
    after.checkIns.checkOut();
    await after.keeper.flushed();
    expect(written!.checkIn).toBeNull();
    after.dispose();
  });
});
