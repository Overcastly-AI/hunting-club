// Ask for a Hand while the radio is slow, refuses writes, is duty-cycle limited or not yet linked.

import { AppMessageType, CheckInMode, Protobufs, WRITE_RETRY } from '@huntclub/mesh';
import { collect, createClient, failNextWrites, seededRandom, tick } from '@huntclub/mesh/testing';
import { HelpRequester } from '../help';
import { helpRetryDelay } from '../retry';
import { HelpInbox } from '../helpInbox';
import { CORE_CONFIG } from '../config';
import { HOUR_MS, MINUTE_MS } from '../config';
import { HOME, onAir, party, type Phone } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { HERE, requester } from '../testing/helpFixtures';

fakeTimersFromT0();

describe('Ask for a Hand', () => {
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
    // Safety audit (2026-12-16): still on the phone, so not "Sent once".
    expect(help.current!.attempts).toBe(0);
    // Link back: the queued copy goes out (now counted) and the party answers.
    alice.radio.restoreLink();
    await tick(10_000);
    expect(help.current!.attempts).toBe(1);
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
});

describe('Ask for a Hand', () => {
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
});

describe('Ask for a Hand', () => {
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
});

describe('Ask for a Hand', () => {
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
});

describe('Ask for a Hand', () => {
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
});

describe('Ask for a Hand', () => {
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
