// The safety store: a request heard again on a new radio link before the store answered.

import { AppMessageType, HelpAnswer } from '@huntclub/mesh';
import { createClient, seededRandom, tick } from '@huntclub/mesh/testing';
import { HOUR_MS, MINUTE_MS } from '../config';
import { HelpInbox } from '../helpInbox';
import { answerOf } from '../helpAnswers';
import { MemorySafetyStore } from '../safetyStore';
import { HOME, packetsOnAir, party } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { bobAsks, bobEnds, safety, slow } from '../testing/safetyStoreFixtures';

fakeTimersFromT0();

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

describe('a request heard again on a new radio link before the store answers', () => {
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
});

describe('a request heard again on a new radio link before the store answers', () => {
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
});

describe('a request heard again on a new radio link before the store answers', () => {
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
});

describe('a request heard again on a new radio link before the store answers', () => {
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
