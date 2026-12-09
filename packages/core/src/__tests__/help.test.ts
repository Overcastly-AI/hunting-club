import {
  AppMessageType,
  CheckInMode,
  HelpAnswer,
  Protobufs,
  isWithinBudget,
  encodeAppMessage,
  WRITE_RETRY,
  type MeshClient,
} from '@huntclub/mesh';
import { collect, createClient, failNextWrites, seededRandom, tick } from '@huntclub/mesh/testing';
import { HelpRequester } from '../help';
import { helpRetryDelay } from '../retry';
import { HelpInbox } from '../helpInbox';
import { answerOf } from '../helpAnswers';
import { CORE_CONFIG } from '../config';
import { HOUR_MS, MINUTE_MS } from '../config';
import { HOME, T0, onAir, packetsOnAir, party, type Phone } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

const HERE = { lat: 46.0123, lon: -94.0456 };

function requester(p: Phone, getLocation = () => HERE as typeof HERE | undefined) {
  return new HelpRequester(p.ctx, { getLocation, checkIns: p.checkIns });
}

describe('retry schedule', () => {
  it('doubles from 20 s up to a 5 min cap', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((a) => helpRetryDelay(a) / 1000)).toEqual([
      20, 40, 80, 160, 300, 300, 300,
    ]);
    expect(helpRetryDelay(0)).toBe(CORE_CONFIG.help.initialMs);
  });
});

describe('Ask for a Hand', () => {
  it('retries with the same message id until a receipt arrives, then stops', async () => {
    const { phones, air } = await party({ size: 2 });
    const [alice, bob] = phones;
    // Bob's phone isn't answering yet (app closed, say).
    bob!.receipts.stop();
    const help = requester(alice!);
    const states = collect(help, 'change');
    const first = help.ask();

    await tick(3 * MINUTE_MS);
    const sentSoFar = onAir(air, AppMessageType.HelpRequest);
    expect(sentSoFar.length).toBeGreaterThanOrEqual(3);
    expect(new Set(sentSoFar.map((m) => m.id))).toEqual(new Set([first.id]));
    // Each copy is a new Meshtastic packet.
    const packetIds = air.log.filter((p) => Number(p.data.portnum) === 314).map((p) => p.id);
    expect(new Set(packetIds).size).toBe(packetIds.length);
    expect(help.current!.status).toBe('sending');

    // Bob's app comes back and answers the next retry.
    bob!.receipts.start();
    await tick(5 * MINUTE_MS);
    expect(help.current).toMatchObject({
      status: 'acknowledged',
      acknowledgedBy: [bob!.client.myNodeNum],
    });
    const copiesWhenAcked = onAir(air, AppMessageType.HelpRequest).length;

    await tick(2 * HOUR_MS);
    expect(onAir(air, AppMessageType.HelpRequest)).toHaveLength(copiesWhenAcked);
    expect(states.at(-1)!.status).toBe('acknowledged');
  });

  it('is acknowledged quickly when the party is listening', async () => {
    const { phones } = await party();
    const help = requester(phones[0]!);
    help.ask();
    await tick(10_000);
    expect(help.current!.status).toBe('acknowledged');
    expect(help.current!.attempts).toBe(1);
    expect(help.current!.acknowledgedBy).toHaveLength(2);
  });

  it('never stops on its own: keeps retrying for hours, at most every 5 minutes', async () => {
    const { phones, air } = await party({ size: 2 });
    phones[1]!.receipts.stop();
    const help = requester(phones[0]!);
    help.ask();
    await tick(3 * HOUR_MS);
    const copies = onAir(air, AppMessageType.HelpRequest).length;
    expect(help.current!.status).toBe('sending');
    // 3 h at ≤ 6 min (5 min + 20% jitter) apart, after the first few short gaps.
    expect(copies).toBeGreaterThanOrEqual(30);
    expect(copies).toBeLessThan(50);
  });

  it('cancel() stops retries, tells everyone once; a later ask() starts a new request', async () => {
    const { phones, air } = await party({ size: 2 });
    phones[1]!.receipts.stop();
    const help = requester(phones[0]!);
    const a = help.ask();
    expect(help.ask().id).toBe(a.id); // idempotent while active
    await tick(MINUTE_MS);
    help.cancel();
    const n = onAir(air, AppMessageType.HelpRequest).length;
    await tick(HOUR_MS);
    expect(onAir(air, AppMessageType.HelpRequest)).toHaveLength(n);
    expect(help.current!.status).toBe('cancelled');
    expect(onAir(air, AppMessageType.HelpEnded)).toEqual([
      expect.objectContaining({ ackedId: a.id, sender: phones[0]!.client.myNodeNum }),
    ]);
    help.cancel(); // already ended: nothing more on the air
    expect(help.ask().id).not.toBe(a.id);
    await tick(MINUTE_MS);
    expect(onAir(air, AppMessageType.HelpEnded)).toHaveLength(1);
    help.dispose();
  });

  it('sends the current location (not just the stand), mode and note', async () => {
    const { phones, air } = await party({ size: 2, clubModes: true });
    const alice = phones[0]!;
    alice.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 7, pin: HOME });
    requester(alice).ask('Fell, ankle');
    await tick(5000);
    expect(onAir(air, AppMessageType.HelpRequest)[0]).toMatchObject({
      mode: CheckInMode.Stand,
      standId: 7,
      pin: { lat: HERE.lat, lon: HERE.lon },
      note: 'Fell, ankle',
    });
  });

  it('never waits to send: the first copy goes at once with the freshest pin we have and its age', async () => {
    const { phones, air } = await party({ size: 2 });
    const alice = phones[0]!;
    // Only an old fix (12 min), and the phone's GPS never answers.
    const old = { ...HERE, at: Date.now() - 12 * MINUTE_MS };
    const locate = jest.fn(() => new Promise<never>(() => {}));
    new HelpRequester(alice.ctx, { getLocation: () => old, locate }).ask();
    await tick(500);
    expect(onAir(air, AppMessageType.HelpRequest)).toEqual([
      expect.objectContaining({ pin: { lat: HERE.lat, lon: HERE.lon }, pinAge: 12 * 60 }),
    ]);
    // It asked for a fresh fix for the next copy, without waiting for it.
    expect(locate).toHaveBeenCalled();
  });

  it('a later copy with a fresher fix moves the pin on receivers: still one request, no new alert', async () => {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones as [Phone, Phone];
    bob.receipts.stop(); // Not answering: Alice keeps sending copies.
    const inbox = new HelpInbox(bob.ctx, bob.board);
    let fix: { lat: number; lon: number; at: number } = {
      ...HOME,
      at: Date.now() - 10 * MINUTE_MS,
    };
    const help = new HelpRequester(alice.ctx, { getLocation: () => fix });
    const { id } = help.ask();
    await tick(2_000);
    expect(inbox.all).toEqual([
      expect.objectContaining({ id, pin: { lat: HOME.lat, lon: HOME.lon } }),
    ]);
    const firstAt = inbox.all[0]!.pinAt!;
    expect(Date.now() - firstAt).toBeGreaterThanOrEqual(10 * MINUTE_MS);
    inbox.markSeen(alice.client.myNodeNum, id);

    // Alice's phone found where she is now: the next copy carries it.
    fix = { ...HERE, at: Date.now() };
    await tick(CORE_CONFIG.help.initialMs * 1.5);
    expect(inbox.all).toEqual([
      expect.objectContaining({ id, pin: { lat: HERE.lat, lon: HERE.lon }, seen: true }),
    ]);
    expect(inbox.all[0]!.pinAt!).toBeGreaterThan(firstAt);

    // A copy with an older fix (a slow relay) never moves it back.
    alice.client.sendAppMessage({
      type: AppMessageType.HelpRequest,
      id,
      sender: alice.client.myNodeNum,
      time: Math.floor(Date.now() / 1000),
      pin: HOME,
      pinAge: 3600,
    });
    await tick(2_000);
    expect(inbox.all).toEqual([expect.objectContaining({ pin: { lat: HERE.lat, lon: HERE.lon } })]);
    help.dispose();
    inbox.dispose();
  });

  it('falls back to the check-in pin when there is no GPS fix', async () => {
    const { phones, air } = await party({ size: 2 });
    const alice = phones[0]!;
    alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    requester(alice, () => undefined).ask();
    await tick(5000);
    expect(onAir(air, AppMessageType.HelpRequest)[0]!.pin).toEqual({
      lat: HOME.lat,
      lon: HOME.lon,
    });
  });

  it('does not pile copies into the radio queue while the radio is unreachable', async () => {
    const { phones } = await party({ size: 2 });
    const alice = phones[0]!;
    alice.radio.dropLink();
    const help = requester(alice);
    help.ask();
    await tick(HOUR_MS);
    expect(alice.client.pendingCount).toBe(1);
    expect(help.current!.attempts).toBe(1);
    // Link back: the queued copy goes out and the party answers.
    alice.radio.restoreLink();
    await tick(10_000);
    expect(help.current!.status).toBe('acknowledged');
  });

  it('a write the link fails (link still up, e.g. GATT 133) never stalls it: it goes out with no other traffic', async () => {
    const { phones } = await party({ size: 2 });
    const alice = phones[0]!;
    failNextWrites(alice.radio);
    const help = requester(alice);
    help.ask();
    await tick(10);
    expect(alice.client.pendingCount).toBe(1);
    // Well before the first retry copy is due: the queued copy itself goes out.
    await tick(WRITE_RETRY.initialMs + 10_000);
    expect(alice.client.pendingCount).toBe(0);
    expect(help.current!.attempts).toBe(1);
    expect(help.current!.status).toBe('acknowledged');
  });

  it('backs off harder when the radio reports a duty-cycle limit', async () => {
    const { phones } = await party({ size: 2 });
    const alice = phones[0]!;
    phones[1]!.receipts.stop();
    alice.radio.ackMode = 'none';
    const sendTimes: number[] = [];
    const orig = alice.client.sendAppMessage.bind(alice.client);
    alice.client.sendAppMessage = (m, o) => {
      sendTimes.push(Date.now());
      const h = orig(m, o);
      // The radio answers each copy with DUTY_CYCLE_LIMIT.
      void Promise.resolve().then(() =>
        alice.radio.injectRouting(h.id, Protobufs.Mesh.Routing_Error.DUTY_CYCLE_LIMIT),
      );
      return h;
    };
    const help = requester(alice);
    help.ask();
    await tick(30 * MINUTE_MS);
    const gaps = sendTimes.slice(1).map((t, i) => t - sendTimes[i]!);
    // Normal schedule would be ~20, 40, 80 s...; with the penalty each gap is
    // at least double the normal one (minus jitter).
    gaps.slice(0, 3).forEach((g, i) => expect(g).toBeGreaterThan(helpRetryDelay(i + 1) * 2 * 0.8));
  });

  it('before the radio links, never throws: kept at once, and the first copy goes on ready', async () => {
    const { phones, air } = await party({ size: 2 });
    const alice = phones[0]!;
    // Just relaunched, radio off or out of range: a link with no node number yet.
    await alice.client.close();
    const client = createClient(alice.radio);
    const help = new HelpRequester(
      { client, random: seededRandom(7) },
      { getLocation: () => HERE },
    );
    const states = collect(help, 'change');
    const asked = help.ask('Fell, ankle');
    expect(asked).toMatchObject({ status: 'sending', attempts: 0 });
    // Kept now (SafetyKeeper saves on 'change'), before anything can go out.
    expect(states).toEqual([expect.objectContaining({ id: asked.id, status: 'sending' })]);
    expect(help.saved).toMatchObject({ id: asked.id, attempts: 0, note: 'Fell, ankle' });
    // Asking again while it waits is the same request.
    expect(help.ask().id).toBe(asked.id);
    await tick(MINUTE_MS);
    expect(onAir(air, AppMessageType.HelpRequest)).toEqual([]);

    await client.connect();
    await tick(10_000);
    expect(onAir(air, AppMessageType.HelpRequest)[0]).toMatchObject({
      id: asked.id,
      sender: client.myNodeNum,
      pin: { lat: HERE.lat, lon: HERE.lon },
      note: 'Fell, ankle',
    });
    expect(help.current!.status).toBe('acknowledged');
    help.dispose();
  });

  it('ended before the radio links: nothing goes out, then or later', async () => {
    const { phones, air } = await party({ size: 2 });
    const alice = phones[0]!;
    await alice.client.close();
    const client = createClient(alice.radio);
    const help = new HelpRequester(
      { client, random: seededRandom(7) },
      { getLocation: () => HERE },
    );
    help.ask();
    help.cancel();
    await client.connect();
    await tick(MINUTE_MS);
    expect(onAir(air, AppMessageType.HelpRequest)).toEqual([]);
    expect(onAir(air, AppMessageType.HelpEnded)).toEqual([]);
    help.dispose();
  });

  it('seen before any copy carried a fix: one more copy with the fix the phone found since', async () => {
    const { phones, air } = await party({ size: 2 });
    const [alice, bob] = phones as [Phone, Phone];
    const inbox = new HelpInbox(bob.ctx, bob.board);
    // No fix at all when it goes (radio without GPS, phone not located yet).
    let fix: { lat: number; lon: number; at: number } | undefined;
    let found!: () => void;
    const locate = jest.fn(() => new Promise<void>((resolve) => (found = resolve)));
    const help = new HelpRequester(alice.ctx, { getLocation: () => fix, locate });
    const { id } = help.ask();
    await tick(5_000);
    expect(help.current!.status).toBe('acknowledged');
    expect(onAir(air, AppMessageType.HelpRequest)).toEqual([
      expect.not.objectContaining({ pin: expect.anything() }),
    ]);

    // The phone's GPS answers: the same request again, carrying where Alice is.
    fix = { ...HERE, at: Date.now() };
    found();
    await tick(5_000);
    const copies = onAir(air, AppMessageType.HelpRequest);
    expect(copies).toHaveLength(2);
    expect(copies[1]).toMatchObject({ id, pin: { lat: HERE.lat, lon: HERE.lon } });
    expect(inbox.all).toEqual([
      expect.objectContaining({ id, pin: { lat: HERE.lat, lon: HERE.lon } }),
    ]);

    // Only once: a copy carried a fix now.
    fix = { ...HOME, at: Date.now() };
    await tick(HOUR_MS);
    expect(onAir(air, AppMessageType.HelpRequest)).toHaveLength(2);
    help.dispose();
    inbox.dispose();
  });

  it('a copy the radio link refuses (it throws) never ends the retries', async () => {
    const { phones, air } = await party({ size: 2 });
    const alice = phones[0]!;
    const send = alice.client.sendAppMessage.bind(alice.client);
    let refuse = 1;
    jest.spyOn(alice.client, 'sendAppMessage').mockImplementation((m, o) => {
      if (refuse-- > 0) throw new Error('link dropped');
      return send(m, o);
    });
    const help = requester(alice);
    expect(() => help.ask()).not.toThrow();
    await tick(CORE_CONFIG.help.initialMs * 2);
    expect(onAir(air, AppMessageType.HelpRequest)).toHaveLength(1);
    expect(help.current!.status).toBe('acknowledged');
    help.dispose();
  });
});

describe('answers to an Ask for a Hand', () => {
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

  describe('the asker checking out ends their requests (their HelpEnded may be lost)', () => {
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

  /** Bob's radio can't get his answer out (no neighbour heard it relayed) until `getsThrough()`. */
  async function answerNotGettingOut() {
    const setup = await asked();
    setup.bob.radio.ackMode = 'nak';
    const getsThrough = () => (setup.bob.radio.ackMode = 'auto');
    return { ...setup, getsThrough };
  }
  const replyPackets = (air: Parameters<typeof onAir>[0]) =>
    packetsOnAir(air, AppMessageType.HelpReply);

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
