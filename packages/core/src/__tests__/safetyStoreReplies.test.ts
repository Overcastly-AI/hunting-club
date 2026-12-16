// The safety store keeps our answer to an Ask for a Hand that has not got out yet.

import { AppMessageType, HelpAnswer } from '@huntclub/mesh';
import { tick, type FakeAir } from '@huntclub/mesh/testing';
import { HOUR_MS, MINUTE_MS } from '../config';
import { MemorySafetyStore } from '../safetyStore';
import { packetsOnAir, party, unlinked } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { bobAsks, bobEnds, safety } from '../testing/safetyStoreFixtures';

fakeTimersFromT0();

const replies = (air: FakeAir) => packetsOnAir(air, AppMessageType.HelpReply);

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
      // Bob asked the whole party on its channel: the answer goes back there.
      route: { channel: 0 },
    },
  ]);
  expect(kept[0]!.attempts).toBeGreaterThan(1);
  return { alice: alice!, bob: bob!, carol: carol!, air, store, before, first };
}

/** Every copy so far is one packet and one message: receivers keep the first, drop the rest. */
const oneAnswer = (air: FakeAir, packetId: number) => {
  expect(new Set(replies(air).map((c) => c.packetId))).toEqual(new Set([packetId]));
  expect(new Set(replies(air).map((c) => c.message.id)).size).toBe(1);
};

describe('our answer to an Ask for a Hand that has not got out yet', () => {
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
});

describe('our answer to an Ask for a Hand that has not got out yet', () => {
  it('after a new radio link, is sent again once the radio is ready', async () => {
    const { alice, air, store, before, first } = await answeredThenGone();
    // The link goes: what was waiting on the radio is cancelled, the answer stays kept.
    await alice.client.close();
    await tick(1_000);
    await before.keeper.flushed();
    before.dispose();
    expect((await store.load())!.helpInbox!.replying).toHaveLength(1);
    const copiesBefore = replies(air).length;

    const relinked = unlinked(alice);
    const { client } = relinked;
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
});

describe('our answer to an Ask for a Hand that has not got out yet', () => {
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
});

describe('our answer to an Ask for a Hand that has not got out yet', () => {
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
