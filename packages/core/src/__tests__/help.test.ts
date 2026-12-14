import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { HelpRequester } from '../help';
import { helpRetryDelay } from '../retry';
import { HelpInbox } from '../helpInbox';
import { CORE_CONFIG } from '../config';
import { HOUR_MS, MINUTE_MS } from '../config';
import { HOME, onAir, party, type Phone } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { HERE, requester } from '../testing/helpFixtures';

fakeTimersFromT0();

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
});

describe('Ask for a Hand', () => {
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
});

describe('Ask for a Hand', () => {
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
});

describe('Ask for a Hand', () => {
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
});
