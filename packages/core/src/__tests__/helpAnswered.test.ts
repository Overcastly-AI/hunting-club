// Answers to an Ask for a Hand: the inbox that hears it, and the replies that go back.

import {
  AppMessageType,
  CheckInMode,
  HelpAnswer,
  isWithinBudget,
  encodeAppMessage,
} from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { HelpInbox } from '../helpInbox';
import { answerOf } from '../helpAnswers';
import { HOUR_MS, MINUTE_MS } from '../config';
import { onAir, packetsOnAir, party, type Phone } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { requester } from '../testing/helpFixtures';

fakeTimersFromT0();

/** Alice asks; Bob and Carol each have the inbox their app shows the request from. */
async function asked() {
  const { phones, air } = await party();
  const [alice, bob, carol] = phones;
  const help = requester(alice!);
  const inboxes = [bob!, carol!].map((p) => new HelpInbox(p.ctx, p.board));
  const request = help.ask();
  await tick(10_000);
  const ref = [alice!.client.myNodeNum, request.id] as const;
  return { phones, air, help, inboxes, ref, alice: alice!, bob: bob!, carol: carol! };
}

const at = (ms: number) => Math.floor(ms / 1000);

/** Alice's request (id 9, sent now) as Bob's inbox heard it; she never sends a HelpEnded. */
async function requestThenCheckOut() {
  const { phones } = await party({ size: 2 });
  const [alice, bob] = phones as [Phone, Phone];
  const inbox = new HelpInbox(bob.ctx, bob.board);
  const sender = alice.client.myNodeNum;
  const sentAt = at(Date.now());
  alice.client.sendAppMessage({
    type: AppMessageType.HelpRequest,
    id: 9,
    sender,
    time: sentAt,
  });
  await tick(5_000);
  expect(inbox.all).toEqual([expect.objectContaining({ id: 9, sentAt })]);
  const checkOut = (id: number, time?: number, checkInId?: number) =>
    alice.client.sendAppMessage({
      type: AppMessageType.CheckOut,
      id,
      sender,
      ...(time !== undefined ? { time } : {}),
      ...(checkInId !== undefined ? { checkInId } : {}),
    });
  return { alice, inbox, sentAt, checkOut };
}

/** Bob's radio can't get his answer out (no neighbour heard it relayed) until `getsThrough()`. */
async function answerNotGettingOut() {
  const setup = await asked();
  setup.bob.radio.ackMode = 'nak';
  const getsThrough = () => (setup.bob.radio.ackMode = 'auto');
  return { ...setup, getsThrough };
}

const replyPackets = (air: Parameters<typeof onAir>[0]) =>
  packetsOnAir(air, AppMessageType.HelpReply);

describe('answers to an Ask for a Hand', () => {
  it('after the alert is put away, a hunter can still answer and change it; the latest wins everywhere', async () => {
    const { help, inboxes, ref, bob, air } = await asked();
    const [atBob, atCarol] = inboxes;
    atBob!.markSeen(...ref);
    expect(atBob!.all).toEqual([expect.objectContaining({ id: ref[1], seen: true })]);

    atBob!.answer(...ref, HelpAnswer.Coming);
    await tick(5_000);
    expect(answerOf(help.current!.responses, bob.client.myNodeNum)).toBe(HelpAnswer.Coming);
    expect(answerOf(atCarol!.all[0]!.responses, bob.client.myNodeNum)).toBe(HelpAnswer.Coming);

    // A minute later Bob can't make it after all.
    await tick(MINUTE_MS);
    atBob!.answer(...ref, HelpAnswer.CantCome);
    await tick(5_000);
    expect(help.current!.responses).toEqual([
      expect.objectContaining({ member: bob.client.myNodeNum, answer: HelpAnswer.CantCome }),
    ]);
    for (const inbox of inboxes) {
      expect(answerOf(inbox.all[0]!.responses, bob.client.myNodeNum)).toBe(HelpAnswer.CantCome);
    }
    // Small: an answer is two ids, the asker and one number.
    const replies = onAir(air, AppMessageType.HelpReply);
    expect(replies).toHaveLength(2);
    for (const reply of replies) {
      expect(isWithinBudget(AppMessageType.HelpReply, encodeAppMessage(reply))).toBe(true);
    }
  });

  it('a repeat of an earlier answer (a relay, a radio replaying its queue) never undoes a later one', async () => {
    const { help, inboxes, ref, bob, air } = await asked();
    inboxes[0]!.answer(...ref, HelpAnswer.Coming);
    await tick(MINUTE_MS);
    inboxes[0]!.answer(...ref, HelpAnswer.CantCome);
    await tick(5_000);
    const [coming] = onAir(air, AppMessageType.HelpReply);
    const changes = collect(help, 'change');
    // The first answer again, same message id: de-duplicated.
    bob.client.sendAppMessage(coming!);
    // A copy of it the phones never heard (new id), still with its older time: dropped.
    bob.client.sendAppMessage({ ...coming!, id: (coming!.id ^ 0xffff) >>> 0 });
    await tick(5_000);
    expect(changes).toEqual([]);
    expect(answerOf(help.current!.responses, bob.client.myNodeNum)).toBe(HelpAnswer.CantCome);
    expect(answerOf(inboxes[1]!.all[0]!.responses, bob.client.myNodeNum)).toBe(HelpAnswer.CantCome);
  });
});

describe('answers to an Ask for a Hand', () => {
  it('an answer counts as seen, even when its receipt was lost', async () => {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones;
    bob!.receipts.stop();
    const help = requester(alice!);
    const inbox = new HelpInbox(bob!.ctx, bob!.board);
    const { id } = help.ask();
    await tick(5_000);
    expect(help.current!.status).toBe('sending');
    inbox.answer(alice!.client.myNodeNum, id, HelpAnswer.Coming);
    await tick(5_000);
    expect(help.current).toMatchObject({
      status: 'acknowledged',
      acknowledgedBy: [bob!.client.myNodeNum],
    });
  });

  it('the asker ends it once answered ("I’m OK"): every phone marks it ended; the hunter closes it', async () => {
    const { help, inboxes, ref, air } = await asked();
    inboxes[0]!.answer(...ref, HelpAnswer.Coming);
    await tick(5_000);
    expect(help.current!.status).toBe('acknowledged');
    help.cancel();
    await tick(5_000);
    expect(help.current!.status).toBe('cancelled');
    const [ended] = onAir(air, AppMessageType.HelpEnded);
    expect(isWithinBudget(AppMessageType.HelpEnded, encodeAppMessage(ended!))).toBe(true);
    for (const inbox of inboxes) {
      expect(inbox.all).toEqual([
        expect.objectContaining({ id: ref[1], seen: true, endedAt: expect.any(Number) }),
      ]);
    }
    // Answering an ended request still works (nothing breaks); closing removes it.
    inboxes[1]!.dismiss(...ref);
    expect(inboxes[1]!.all).toEqual([]);
  });
});

describe('answers to an Ask for a Hand', () => {
  it('an end heard before the request keeps a late copy of the request closed', async () => {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones;
    const inbox = new HelpInbox(bob!.ctx, bob!.board);
    const me = alice!.client.myNodeNum;
    alice!.client.sendAppMessage({ type: AppMessageType.HelpEnded, id: 5, sender: me, ackedId: 9 });
    await tick(5_000);
    alice!.client.sendAppMessage({ type: AppMessageType.HelpRequest, id: 9, sender: me });
    await tick(5_000);
    expect(inbox.all).toEqual([]);
  });
});

describe('answers to an Ask for a Hand', () => {
  describe('the asker checking out ends their requests (their HelpEnded may be lost)', () => {
    it('a CheckOut sent after the request ends it once; a repeat changes nothing', async () => {
      const { inbox, sentAt, checkOut } = await requestThenCheckOut();
      const changes = collect(inbox, 'change');
      checkOut(20, sentAt + 60);
      await tick(5_000);
      expect(inbox.all).toEqual([
        expect.objectContaining({ id: 9, seen: true, endedAt: expect.any(Number) }),
      ]);
      const { endedAt } = inbox.all[0]!;
      expect(changes).toHaveLength(1);
      // The same CheckOut again (de-duplicated) and a relayed copy under a new id: still once.
      checkOut(20, sentAt + 60);
      checkOut(21, sentAt + 60);
      await tick(MINUTE_MS);
      expect(changes).toHaveLength(1);
      expect(inbox.all[0]!.endedAt).toBe(endedAt);
    });

    it('an older CheckOut heard late (an earlier outing) never ends a newer request', async () => {
      const { inbox, sentAt, checkOut } = await requestThenCheckOut();
      checkOut(20, sentAt - 60 * 60, 1234);
      await tick(5_000);
      expect(inbox.all).toEqual([expect.objectContaining({ id: 9 })]);
      expect(inbox.all[0]).not.toHaveProperty('endedAt');
    });

    it('a CheckOut of the check-in the request came from ends it, even with no times', async () => {
      const { phones } = await party({ size: 2 });
      const [alice, bob] = phones as [Phone, Phone];
      const inbox = new HelpInbox(bob.ctx, bob.board);
      alice.checkIns.checkIn({ mode: CheckInMode.Moving });
      await tick(5_000);
      const sender = alice.client.myNodeNum;
      alice.client.sendAppMessage({ type: AppMessageType.HelpRequest, id: 9, sender });
      await tick(5_000);
      expect(inbox.all[0]!.checkIn).toBeDefined();
      const checkInId = alice.checkIns.current!.messageId;
      alice.client.sendAppMessage({ type: AppMessageType.CheckOut, id: 20, sender, checkInId });
      await tick(5_000);
      expect(inbox.all).toEqual([expect.objectContaining({ id: 9, endedAt: expect.any(Number) })]);
    });
  });
});

describe('answers to an Ask for a Hand', () => {
  it('an answer that does not get out is sent again under the same packet id until the radio acks it', async () => {
    const { air, inboxes, ref, help, bob, getsThrough } = await answerNotGettingOut();
    const first = inboxes[0]!.answer(...ref, HelpAnswer.Coming)!;
    await tick(3 * MINUTE_MS);
    const copies = replyPackets(air);
    expect(copies.length).toBeGreaterThanOrEqual(3);
    // One packet and one message: receivers keep the first copy and drop the rest.
    expect(new Set(copies.map((c) => c.packetId))).toEqual(new Set([first.id]));
    expect(new Set(copies.map((c) => c.message.id)).size).toBe(1);
    expect(answerOf(help.current!.responses, bob.client.myNodeNum)).toBe(HelpAnswer.Coming);

    getsThrough();
    await tick(10 * MINUTE_MS);
    const whenAcked = replyPackets(air).length;
    await tick(2 * HOUR_MS);
    expect(replyPackets(air)).toHaveLength(whenAcked);
  });

  it('an answer that got out is not sent again', async () => {
    const { air, inboxes, ref } = await asked();
    inboxes[0]!.answer(...ref, HelpAnswer.Coming);
    await tick(HOUR_MS);
    expect(replyPackets(air)).toHaveLength(1);
  });

  it('a changed answer replaces the one still being sent; only the latest is retried', async () => {
    const { air, inboxes, ref, getsThrough } = await answerNotGettingOut();
    const coming = inboxes[0]!.answer(...ref, HelpAnswer.Coming)!;
    await tick(MINUTE_MS);
    const cant = inboxes[0]!.answer(...ref, HelpAnswer.CantCome)!;
    const comingCopies = replyPackets(air).filter((c) => c.packetId === coming.id).length;
    await tick(10 * MINUTE_MS);
    expect(replyPackets(air).filter((c) => c.packetId === coming.id)).toHaveLength(comingCopies);
    expect(replyPackets(air).filter((c) => c.packetId === cant.id).length).toBeGreaterThan(1);
    getsThrough();
  });
});

describe('answers to an Ask for a Hand', () => {
  it('stops sending an answer once the asker ends the request, or the hunter closes it', async () => {
    const ended = await answerNotGettingOut();
    ended.inboxes[0]!.answer(...ended.ref, HelpAnswer.Coming);
    ended.help.cancel();
    await tick(5 * MINUTE_MS);
    const afterEnd = replyPackets(ended.air).length;
    await tick(HOUR_MS);
    expect(replyPackets(ended.air)).toHaveLength(afterEnd);

    const closed = await answerNotGettingOut();
    closed.inboxes[0]!.answer(...closed.ref, HelpAnswer.Coming);
    closed.inboxes[0]!.dismiss(...closed.ref);
    await tick(HOUR_MS);
    expect(replyPackets(closed.air)).toHaveLength(1);
  });

  it('answers nothing it has not heard, and ignores answers to requests it has not heard', async () => {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones;
    const inbox = new HelpInbox(bob!.ctx, bob!.board);
    expect(inbox.answer(alice!.client.myNodeNum, 1, HelpAnswer.Coming)).toBeNull();
    alice!.client.sendAppMessage({
      type: AppMessageType.HelpReply,
      id: 3,
      sender: alice!.client.myNodeNum,
      subject: 0x7777,
      ackedId: 1,
      answer: HelpAnswer.Coming,
    });
    await tick(5_000);
    expect(inbox.all).toEqual([]);
  });
});
