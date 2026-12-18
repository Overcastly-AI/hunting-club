// What the Ask for a Hand inbox takes back from the phone (restore) and forgets (clear).

import { AppMessageType, HelpAnswer, randomUint32 } from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { KEPT_SAFETY_RECORDS, SECOND_MS } from '../config';
import { unixSeconds } from '../context';
import { HelpInbox } from '../helpInbox';
import type { HeardHelp } from '../heardHelp';
import { T0, packetsOnAir, party, type Phone } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { bobAsks, bobEnds } from '../testing/safetyStoreFixtures';

fakeTimersFromT0();

/** Alice's inbox, hearing Bob. */
async function aliceHearsBob() {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones as [Phone, Phone];
  const inbox = new HelpInbox(alice.ctx, alice.board);
  const sender = bob.client.myNodeNum;
  /** Bob asks with a fix `pinAgeS` seconds old. */
  const asksWithPin = async (id: number, pin: HeardHelp['pin'], pinAgeS: number) => {
    bob.client.sendAppMessage({
      type: AppMessageType.HelpRequest,
      id,
      sender,
      time: unixSeconds(Date.now()),
      pin,
      pinAge: pinAgeS,
    });
    await tick(5_000);
  };
  return { alice, bob, air, inbox, sender, asksWithPin };
}

/** A request of Bob's as kept on the phone before the relaunch. */
const kept = (sender: number, id: number, extra: Partial<HeardHelp> = {}): HeardHelp => ({
  id,
  sender,
  heardAt: T0 - 60 * SECOND_MS,
  note: 'kept',
  ...extra,
});

const PIN_KEPT = { lat: 46.1, lon: -94.1 };
const PIN_LIVE = { lat: 46.2, lon: -94.2 };
const otherAnswer = { member: 99, answer: HelpAnswer.CantCome, heardAt: T0 - SECOND_MS };

describe('the Ask for a Hand inbox, restored', () => {
  it('merges a kept request heard again here: the kept copy, the fresher pin, seen and every answer', async () => {
    const { alice, inbox, sender, asksWithPin } = await aliceHearsBob();
    await asksWithPin(7, PIN_LIVE, 0);
    const liveFix = unixSeconds(Date.now() - 5_000) * SECOND_MS;
    inbox.answer(sender, 7, HelpAnswer.Coming);
    const saved = kept(sender, 7, {
      pin: PIN_KEPT,
      pinAt: T0 - 3_600 * SECOND_MS,
      responses: [otherAnswer],
    });

    expect(inbox.restore({ open: [saved], closed: [] })).toEqual([{ sender, id: 7 }]);
    expect(inbox.all).toEqual([
      {
        ...saved,
        // What only the copy heard here has.
        sentAt: liveFix / SECOND_MS,
        pin: PIN_LIVE,
        pinAt: liveFix,
        seen: true,
        responses: [otherAnswer, expect.objectContaining({ member: alice.client.myNodeNum })],
        replyRoute: { channel: 0 },
      },
    ]);
  });
});

describe('the Ask for a Hand inbox, restored', () => {
  it('keeps the kept pin when it is fresher than the one heard here', async () => {
    const { inbox, sender, asksWithPin } = await aliceHearsBob();
    await asksWithPin(7, PIN_LIVE, 3_600);
    const saved = kept(sender, 7, { pin: PIN_KEPT, pinAt: Date.now() - 60 * SECOND_MS });
    inbox.restore({ open: [saved], closed: [] });
    expect(inbox.all).toEqual([
      expect.objectContaining({ pin: PIN_KEPT, pinAt: saved.pinAt, note: 'kept' }),
    ]);
    expect(inbox.all[0]!.seen).toBeUndefined();
  });
});

describe('the Ask for a Hand inbox, restored', () => {
  it('brings a request the asker ended here back ended, for the latest ends it remembers only', async () => {
    const { bob, inbox, sender } = await aliceHearsBob();
    const last = KEPT_SAFETY_RECORDS + 1;
    for (let id = 1; id <= last; id++) bobEnds(bob, id, 1_000 + id);
    await tick(60_000);
    const endedAt = Date.now();
    expect(inbox.all).toEqual([]);

    const taken = inbox.restore({ open: [kept(sender, 1), kept(sender, last)], closed: [] });
    // The first end was forgotten (bounded): that request stays closed, not brought back.
    expect(taken).toEqual([{ sender, id: last }]);
    expect(inbox.all).toEqual([
      expect.objectContaining({ id: last, seen: true, endedAt: expect.any(Number) }),
    ]);
    expect(inbox.all[0]!.endedAt).toBeLessThanOrEqual(endedAt);
  });
});

describe('the Ask for a Hand inbox, restored', () => {
  it('skips our own requests, and a request the hunter closed stays closed over one heard here', async () => {
    const { alice, bob, inbox, sender } = await aliceHearsBob();
    bobAsks(bob, 5);
    await tick(5_000);
    expect(inbox.all).toHaveLength(1);
    const changes = collect(inbox, 'change');

    const ours = kept(alice.client.myNodeNum, 6);
    expect(inbox.restore({ open: [ours], closed: [{ sender, id: 5 }] })).toEqual([
      { sender, id: 5 },
    ]);
    expect(inbox.all).toEqual([]);
    expect(inbox.state.closed).toEqual([{ sender, id: 5 }]);
    expect(changes).toEqual([[]]);

    // Nothing to take back: no change.
    expect(inbox.restore({ open: [ours], closed: [] })).toEqual([]);
    expect(changes).toHaveLength(1);
  });
});

describe('the Ask for a Hand inbox, restored', () => {
  it('does not resume a kept answer to a request answered again here, or ended', async () => {
    const { alice, air, inbox, sender, asksWithPin } = await aliceHearsBob();
    await asksWithPin(7, PIN_LIVE, 0);
    await asksWithPin(8, PIN_LIVE, 0);
    inbox.answer(sender, 7, HelpAnswer.Coming);
    const keptReply = (ackedId: number, packetId: number) => ({
      reply: {
        type: AppMessageType.HelpReply as const,
        id: randomUint32(alice.ctx.random),
        sender: alice.client.myNodeNum,
        subject: sender,
        ackedId,
        answer: HelpAnswer.CantCome,
      },
      packetId,
      attempts: 1,
    });
    inbox.restore({
      open: [kept(sender, 8, { endedAt: T0 })],
      closed: [],
      replying: [keptReply(7, 0x1234), keptReply(8, 0x5678)],
    });
    // Only our answer from here is being sent.
    expect(inbox.state.replying).toEqual([
      expect.objectContaining({ reply: expect.objectContaining({ ackedId: 7 }) }),
    ]);
    await tick(60_000);
    const packets = packetsOnAir(air, AppMessageType.HelpReply).map((p) => p.packetId);
    expect(packets).not.toContain(0x1234);
    expect(packets).not.toContain(0x5678);
  });
});

describe('the Ask for a Hand inbox, cleared', () => {
  it('forgets only the open requests picked, keeping those closed; then everything', async () => {
    const { bob, inbox, sender } = await aliceHearsBob();
    bobAsks(bob, 1);
    await tick(5_000);
    const second = Date.now();
    bobAsks(bob, 2);
    bobAsks(bob, 3);
    await tick(5_000);
    inbox.dismiss(sender, 3);
    const changes = collect(inbox, 'change');

    inbox.clear((heard) => heard.heardAt < second);
    expect(inbox.all.map((h) => h.id)).toEqual([2]);
    expect(inbox.state.closed).toEqual([{ sender, id: 3 }]);
    expect(changes).toHaveLength(1);

    // Nothing picked: no change.
    inbox.clear(() => false);
    expect(changes).toHaveLength(1);

    inbox.clear();
    expect(inbox.state).toEqual({ open: [], closed: [], replying: [] });
    expect(changes).toHaveLength(2);
    // Only closed ones left: still a change.
    inbox.restore({ open: [], closed: [{ sender, id: 4 }] });
    expect(changes).toHaveLength(3);
    inbox.clear();
    expect(inbox.state.closed).toEqual([]);
    expect(changes).toHaveLength(4);
    inbox.clear();
    expect(changes).toHaveLength(4);
  });
});
