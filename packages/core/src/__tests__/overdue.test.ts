import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, createClient, seededRandom, tick } from '@huntclub/mesh/testing';
import { CheckInBoard } from '../checkInBoard';
import { CORE_CONFIG } from '../config';
import { OverdueMonitor } from '../overdue';
import { nodeLocation, overdueAt, type OverdueOptions } from '../overdueRules';
import { HOUR_MS, MINUTE_MS, SECOND_MS } from '../config';
import { HOME, T0, fixedSun, onAir, party, type Phone } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

const { graceMinutes, selfPromptMinutes, othersDelayMinutes, extendMinutes, alertJitterMs } =
  CORE_CONFIG.overdue;
/** fixedSun(): sunset 23:00 UTC, so with 30 min grace the deadline is 23:30 UTC. */
const SUNSET = Date.UTC(2026, 10, 26, 23);
const DEADLINE = SUNSET + graceMinutes * MINUTE_MS;
/** Our check loop runs every minute, so a deadline is noticed within a minute. */
const NOTICE = CORE_CONFIG.overdue.checkIntervalMs;

function monitor(p: Phone, opts: Partial<OverdueOptions> = {}) {
  return new OverdueMonitor(p.ctx, {
    checkIns: p.checkIns,
    board: p.board,
    sun: fixedSun(),
    locationOf: () => HOME,
    ...opts,
  }).start();
}

/** Advance fake time to an absolute moment. */
const until = (at: number) => tick(at - Date.now());

describe('overdueAt', () => {
  const sun = fixedSun();

  it('is sunset plus the grace time on the day of the check-in', () => {
    expect(overdueAt(T0, HOME, 30, sun)).toBe(DEADLINE);
    expect(overdueAt(T0, HOME, 0, sun)).toBe(SUNSET);
    expect(overdueAt(T0, HOME, 90, sun)).toBe(SUNSET + 90 * MINUTE_MS);
  });

  it("uses the next day's sunset for a check-in after tonight's deadline", () => {
    expect(overdueAt(DEADLINE + MINUTE_MS, HOME, 30, sun)).toBe(DEADLINE + 24 * HOUR_MS);
  });

  it('an extension moves the deadline later, never earlier', () => {
    expect(overdueAt(T0, HOME, 30, sun, DEADLINE + HOUR_MS)).toBe(DEADLINE + HOUR_MS);
    expect(overdueAt(T0, HOME, 30, sun, T0 + HOUR_MS)).toBe(DEADLINE);
  });

  it('is undefined when the sun does not set or rise, unless extended', () => {
    expect(overdueAt(T0, HOME, 30, fixedSun(23, 'polarDay'))).toBeUndefined();
    expect(overdueAt(T0, HOME, 30, fixedSun(23, 'polarNight'))).toBeUndefined();
    expect(overdueAt(T0, HOME, 30, fixedSun(23, 'polarDay'), T0 + HOUR_MS)).toBe(T0 + HOUR_MS);
  });

  it('passes the place to the sun calculation', () => {
    const calls: [number, number][] = [];
    const spy = {
      ...sun,
      sunTimes: (d: Parameters<typeof sun.sunTimes>[0], lat: number, lon: number) => {
        calls.push([lat, lon]);
        return sun.sunTimes(d, lat, lon);
      },
    };
    overdueAt(T0, { lat: 45.5, lon: -93.1 }, 30, spy);
    expect(calls).toEqual([[45.5, -93.1]]);
  });
});

describe('our own deadline: prompt first', () => {
  it('prompts at the deadline and sends nothing while waiting for an answer', async () => {
    const { phones, air } = await party();
    const m = monitor(phones[0]!);
    const prompts = collect(m, 'selfPrompt');
    phones[0]!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await until(DEADLINE - MINUTE_MS);
    expect(prompts).toEqual([]);
    await until(DEADLINE + NOTICE);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]!.overdueAt).toBe(DEADLINE);
    expect(prompts[0]!.alertAt - DEADLINE).toBeLessThanOrEqual(
      selfPromptMinutes * MINUTE_MS + NOTICE,
    );
    await tick(selfPromptMinutes * MINUTE_MS - NOTICE - MINUTE_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);
  });

  it('says which prompt is ahead, with its alert time, until the deadline', async () => {
    const { phones } = await party();
    const m = monitor(phones[0]!);
    expect(m.upcomingSelfPrompt).toBeNull();
    phones[0]!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    expect(m.upcomingSelfPrompt).toEqual({
      overdueAt: DEADLINE,
      alertAt: DEADLINE + selfPromptMinutes * MINUTE_MS,
    });
    const prompts = collect(m, 'selfPrompt');
    await until(DEADLINE + NOTICE);
    expect(prompts[0]!.overdueAt).toBe(m.selfPrompt!.overdueAt);
    expect(m.upcomingSelfPrompt).toBeNull();
  });

  it('responds by checking out: no alert, ever', async () => {
    const { phones, air } = await party();
    const ms = phones.map((p) => monitor(p));
    const cleared = collect(ms[0]!, 'selfPromptCleared');
    const overdue = ms.map((m) => collect(m, 'overdue'));
    phones[0]!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await until(DEADLINE + 3 * MINUTE_MS);
    phones[0]!.checkIns.checkOut();
    await tick(3 * HOUR_MS);
    expect(cleared).toEqual([{ reason: 'checkedOut' }]);
    expect(overdue.flat()).toEqual([]);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);
  });

  it('extends: new deadline for everyone, then prompts again at it', async () => {
    const { phones, air } = await party();
    const [alice, bob, carol] = phones;
    const ms = phones.map((p) => monitor(p));
    const prompts = collect(ms[0]!, 'selfPrompt');
    const cleared = collect(ms[0]!, 'selfPromptCleared');
    const others = [collect(ms[1]!, 'overdue'), collect(ms[2]!, 'overdue')];
    alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await until(DEADLINE + 3 * MINUTE_MS);
    expect(prompts).toHaveLength(1);

    ms[0]!.extend(); // "Still out? Extend 30 min"
    const extendedTo = Date.now() + extendMinutes * MINUTE_MS;
    await tick(1000);
    expect(cleared).toEqual([{ reason: 'extended' }]);
    expect(ms[0]!.selfDeadline).toBe(extendedTo);
    for (const p of [bob!, carol!]) {
      expect(p.board.get(alice!.client.myNodeNum)!.until).toBe(
        Math.floor(extendedTo / 1000) * 1000,
      );
    }

    // Past the old deadline + the others' wait: nobody alerts.
    await until(DEADLINE + othersDelayMinutes * MINUTE_MS + alertJitterMs + 2 * MINUTE_MS);
    expect(others.flat()).toEqual([]);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);

    // At the new deadline Alice is asked again.
    await until(extendedTo + NOTICE);
    expect(prompts).toHaveLength(2);
    expect(prompts[1]!.overdueAt).toBe(extendedTo);
  });

  it('silent: the alert goes out after the prompt time, once, and the party hears it', async () => {
    const { phones, air } = await party();
    const [alice] = phones;
    const ms = phones.map((p) => monitor(p));
    const events = ms.map((m) => collect(m, 'overdue'));
    alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });

    await until(DEADLINE + selfPromptMinutes * MINUTE_MS - MINUTE_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);
    await until(DEADLINE + selfPromptMinutes * MINUTE_MS + NOTICE + MINUTE_MS);

    const alerts = onAir(air, AppMessageType.OverdueAlert);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      sender: alice!.client.myNodeNum,
      subject: alice!.client.myNodeNum,
      checkInId: alice!.checkIns.current!.messageId,
      mode: CheckInMode.Spot,
      pin: { lat: HOME.lat, lon: HOME.lon },
    });
    expect(events[0]).toEqual([
      expect.objectContaining({ subject: alice!.client.myNodeNum, self: true, source: 'detected' }),
    ]);
    for (const e of [events[1]!, events[2]!]) {
      expect(e).toEqual([
        expect.objectContaining({ subject: alice!.client.myNodeNum, source: 'heard' }),
      ]);
    }
    await tick(2 * HOUR_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
  });

  describe('checked out after our alert went out, then in again the same evening', () => {
    /**
     * Alice's alert goes out; she checks out and, twenty minutes later, in again (a night hunt:
     * her new deadline is tomorrow's). Then an OverdueAlert about her reaches her phone (`late`:
     * Carol's phone, out of range of her alert and check-out, or a slow relay); none if omitted.
     */
    async function outAndInAgain(
      late?: (ended: { checkInId: number; outAt: number; now: number }) => object,
    ) {
      const { phones, air } = await party();
      const [alice, , carol] = phones;
      const m = monitor(alice!);
      alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
      await until(DEADLINE + selfPromptMinutes * MINUTE_MS + NOTICE + MINUTE_MS);
      expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
      const checkInId = alice!.checkIns.current!.messageId;
      alice!.checkIns.checkOut();
      await tick(MINUTE_MS);
      const [out] = onAir(air, AppMessageType.CheckOut);
      await tick(20 * MINUTE_MS);
      alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
      await tick(MINUTE_MS);
      if (late) {
        carol!.client.sendAppMessage({
          type: AppMessageType.OverdueAlert,
          id: 0x1a7e,
          sender: carol!.client.myNodeNum,
          subject: alice!.client.myNodeNum,
          ...late({ checkInId, outAt: out!.time!, now: Math.floor(Date.now() / SECOND_MS) }),
        });
        await tick(MINUTE_MS);
      }
      const prompts = collect(m, 'selfPrompt');
      const tomorrow = DEADLINE + 24 * HOUR_MS;
      await until(tomorrow + selfPromptMinutes * MINUTE_MS + NOTICE + MINUTE_MS);
      return { alice: alice!, air, prompts, tomorrow };
    }

    it.each([
      ['no other alert heard', undefined],
      [
        'a late alert about the check-in that ended',
        ({ checkInId, now }) => ({ checkInId, time: now }),
      ],
      [
        'a late alert sent before the check-out',
        ({ outAt }) => ({ checkInId: 0x5eed, time: outAt - 30 }),
      ],
    ] as [string, Parameters<typeof outAndInAgain>[0]][])(
      'the new check-in gets its own prompt and alert: %s',
      async (_name, late) => {
        const { alice, air, prompts, tomorrow } = await outAndInAgain(late);
        expect(prompts).toEqual([expect.objectContaining({ overdueAt: tomorrow })]);
        const ours = onAir(air, AppMessageType.OverdueAlert).filter(
          (a) => a.sender === alice.client.myNodeNum,
        );
        expect(ours).toHaveLength(2);
        expect(ours[1]).toMatchObject({ checkInId: alice.checkIns.current!.messageId });
      },
    );

    it('an alert about the new check-in is still ours: no prompt for it again', async () => {
      const { prompts } = await outAndInAgain(({ now }) => ({ checkInId: 0x5eed, time: now }));
      expect(prompts).toEqual([]);
    });
  });
});

describe('our own deadline with no radio link (relaunched, radio off or out of range)', () => {
  /** Alice checked in; her app relaunched with the radio not linked: no node number yet. */
  async function relaunchedOffline(placement: Parameters<Phone['checkIns']['checkIn']>[0]) {
    const { phones, air } = await party({ size: 2 });
    const alice = phones[0]!;
    alice.checkIns.checkIn(placement);
    await tick(MINUTE_MS);
    await alice.client.close();
    const client = createClient(alice.radio);
    const ctx = { client, random: seededRandom(1) };
    return { alice, air, client, ctx };
  }

  it('"Still out?" comes up at the deadline; the alert waits for the radio, then goes once', async () => {
    const { alice, air, client, ctx } = await relaunchedOffline({
      mode: CheckInMode.Spot,
      pin: HOME,
    });
    const m = new OverdueMonitor(ctx, {
      checkIns: alice.checkIns,
      board: alice.board,
      sun: fixedSun(),
      locationOf: () => HOME,
    }).start();
    const prompts = collect(m, 'selfPrompt');
    await until(DEADLINE + NOTICE);
    expect(prompts).toEqual([{ overdueAt: DEADLINE, alertAt: expect.any(Number) as number }]);

    // Unanswered past its alert time: nothing can go yet, and the prompt stays up (and kept).
    await until(DEADLINE + selfPromptMinutes * MINUTE_MS + 2 * NOTICE);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);
    expect(m.selfPrompt).toMatchObject({ overdueAt: DEADLINE });
    expect(m.state.selfPrompt).toMatchObject({ overdueAt: DEADLINE });
    expect(prompts).toHaveLength(1);

    await client.connect();
    await tick(MINUTE_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([
      expect.objectContaining({ sender: client.myNodeNum, subject: client.myNodeNum }),
    ]);
    expect(m.selfPrompt).toBeNull();
    await tick(2 * HOUR_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
    expect(prompts).toHaveLength(1);
    m.stop();
  });

  it('answered before the radio links: no alert, ever', async () => {
    const { alice, air, client, ctx } = await relaunchedOffline({
      mode: CheckInMode.Spot,
      pin: HOME,
    });
    const m = new OverdueMonitor(ctx, {
      checkIns: alice.checkIns,
      board: alice.board,
      sun: fixedSun(),
      locationOf: () => HOME,
    }).start();
    await until(DEADLINE + selfPromptMinutes * MINUTE_MS + 2 * NOTICE);
    expect(m.selfPrompt).not.toBeNull();
    alice.checkIns.checkOut();
    expect(m.selfPrompt).toBeNull();
    await client.connect();
    await tick(HOUR_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);
    m.stop();
  });

  it("on the move with no pin: our sunset from the phone's own fix, without the radio", async () => {
    const { alice, ctx } = await relaunchedOffline({ mode: CheckInMode.Moving });
    const m = new OverdueMonitor(ctx, {
      checkIns: alice.checkIns,
      board: alice.board,
      sun: fixedSun(),
      locationOf: () => undefined,
      selfPlace: () => HOME,
    }).start();
    const prompts = collect(m, 'selfPrompt');
    expect(m.selfDeadline).toBe(DEADLINE);
    await until(DEADLINE + NOTICE);
    expect(prompts).toHaveLength(1);
    m.stop();
  });
});

describe('our deadline stays put', () => {
  it('a fix from elsewhere (seconds of sunset away) never clears or repeats the prompt', async () => {
    const { phones, air } = await party({ size: 2 });
    const alice = phones[0]!;
    let place: { lat: number; lon: number } = { ...HOME };
    // A sun whose sunset follows the place by a few seconds, as the real one does.
    const sun = fixedSun();
    const drifting = {
      ...sun,
      sunTimes: (d: Parameters<typeof sun.sunTimes>[0], lat: number, lon: number) => {
        const t = sun.sunTimes(d, lat, lon);
        return t.kind === 'normal'
          ? { ...t, sunset: new Date(t.sunset.getTime() + Math.round(lon * 1000)) }
          : t;
      },
    };
    const m = monitor(alice, { sun: drifting, locationOf: () => place });
    const prompts = collect(m, 'selfPrompt');
    const cleared = collect(m, 'selfPromptCleared');
    alice.checkIns.checkIn({ mode: CheckInMode.Moving });
    await until(DEADLINE + 2 * HOUR_MS);
    place = { lat: HOME.lat, lon: HOME.lon + 0.01 };
    await until(DEADLINE + 2 * HOUR_MS + NOTICE);
    expect(prompts).toHaveLength(1);
    expect(cleared).toEqual([]);
    expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
    m.stop();
  });
});

describe("others' deadlines", () => {
  it("when the hunter's phone is silent, one of the others alerts after the wait", async () => {
    const { phones, air } = await party();
    const [alice, bob, carol] = phones;
    alice!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(MINUTE_MS);
    alice!.radio.dropLink(); // battery died
    const ms = [bob!, carol!].map((p) => monitor(p));
    const events = ms.map((m) => collect(m, 'overdue'));

    await until(DEADLINE + othersDelayMinutes * MINUTE_MS - MINUTE_MS);
    expect(events.flat()).toEqual([]);
    await until(DEADLINE + othersDelayMinutes * MINUTE_MS + NOTICE + alertJitterMs + MINUTE_MS);

    const alerts = onAir(air, AppMessageType.OverdueAlert);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.subject).toBe(alice!.client.myNodeNum);
    expect([bob!.client.myNodeNum, carol!.client.myNodeNum]).toContain(alerts[0]!.sender);
    for (const e of events) {
      expect(e).toEqual([
        expect.objectContaining({ subject: alice!.client.myNodeNum, source: 'detected' }),
      ]);
    }
    await tick(HOUR_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
  });

  it('no alert when the hunter checks out before the deadline', async () => {
    const { phones, air } = await party();
    phones.forEach((p) => monitor(p));
    phones[0]!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await until(DEADLINE - 10 * MINUTE_MS);
    phones[0]!.checkIns.checkOut();
    await tick(2 * HOUR_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);
  });

  describe('a late OverdueAlert for a hunter who has checked out since raises nothing', () => {
    /** Alice checks in, then out; Carol's alert about Alice reaches Bob after that. */
    async function lateAlert(alert: (ended: { checkInId: number; outAt: number }) => object) {
      const { phones, air } = await party();
      const [alice, bob, carol] = phones;
      const events = collect(monitor(bob!), 'overdue');
      alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
      await tick(MINUTE_MS);
      const checkInId = alice!.checkIns.current!.messageId;
      alice!.checkIns.checkOut();
      await tick(MINUTE_MS);
      const [out] = onAir(air, AppMessageType.CheckOut);
      carol!.client.sendAppMessage({
        type: AppMessageType.OverdueAlert,
        id: 0x0a1e47,
        sender: carol!.client.myNodeNum,
        subject: alice!.client.myNodeNum,
        ...alert({ checkInId, outAt: out!.time! }),
      });
      await tick(MINUTE_MS);
      return events;
    }

    it.each([
      ['about the check-in that ended', ({ checkInId, outAt }) => ({ checkInId, time: outAt + 5 })],
      ['sent before the check-out', ({ outAt }) => ({ checkInId: 0x5eed, time: outAt - 30 })],
      ['sent the same second as the check-out', ({ outAt }) => ({ time: outAt })],
    ] as [string, Parameters<typeof lateAlert>[0]][])('%s', async (_name, alert) => {
      expect(await lateAlert(alert)).toEqual([]);
    });

    it('an alert about a later check-in is still news', async () => {
      const events = await lateAlert(({ outAt }) => ({ checkInId: 0x5eed, time: outAt + 5 }));
      expect(events).toEqual([expect.objectContaining({ source: 'heard', checkInId: 0x5eed })]);
    });
  });

  it('a mode change does not reset the deadline', async () => {
    const { phones } = await party({ size: 2 });
    const m = monitor(phones[0]!);
    const prompts = collect(m, 'selfPrompt');
    phones[0]!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await until(DEADLINE - 5 * MINUTE_MS);
    phones[0]!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await until(DEADLINE + 2 * MINUTE_MS);
    expect(prompts).toEqual([expect.objectContaining({ overdueAt: DEADLINE })]);
  });

  describe("a sender's clock that is off ours (offline audit)", () => {
    /** Alice's CheckIn, sent with her phone's clock `skewMs` off ours, then her radio dies. */
    async function skewedCheckIn(skewMs: number) {
      const { phones } = await party();
      const [alice, bob] = phones;
      const events = collect(monitor(bob!), 'overdue');
      alice!.client.sendAppMessage({
        type: AppMessageType.CheckIn,
        id: 0x5c1e,
        sender: alice!.client.myNodeNum,
        time: Math.floor((Date.now() + skewMs) / SECOND_MS),
        mode: CheckInMode.Moving,
      });
      await tick(MINUTE_MS);
      alice!.radio.dropLink();
      return events;
    }
    const ALERTED = DEADLINE + othersDelayMinutes * MINUTE_MS + NOTICE + alertJitterMs + MINUTE_MS;

    it('hours ahead: still overdue at tonight’s sunset, not tomorrow’s', async () => {
      // Her clock says 23:45, past tonight's deadline: read as hers, the deadline is tomorrow.
      const events = await skewedCheckIn(DEADLINE + 15 * MINUTE_MS - T0);
      await until(ALERTED);
      expect(events).toEqual([expect.objectContaining({ overdueAt: DEADLINE })]);
    });

    it('days behind: no alert at once, only at tonight’s sunset', async () => {
      const events = await skewedCheckIn(-3 * 24 * HOUR_MS);
      await until(DEADLINE - MINUTE_MS);
      expect(events).toEqual([]);
      await until(ALERTED);
      expect(events).toEqual([expect.objectContaining({ overdueAt: DEADLINE })]);
    });

    it('a few minutes off: her own check-in time is kept', async () => {
      const { phones } = await party();
      const [alice, bob] = phones;
      const sent = Date.now() - 2 * MINUTE_MS;
      alice!.client.sendAppMessage({
        type: AppMessageType.CheckIn,
        id: 0x5c1f,
        sender: alice!.client.myNodeNum,
        time: sent / SECOND_MS,
        mode: CheckInMode.Moving,
      });
      await tick(MINUTE_MS);
      expect(bob!.board.get(alice!.client.myNodeNum)?.since).toBe(sent);
    });
  });

  it('with no radio link yet, the alert waits for the radio instead of failing (build 9 audit)', async () => {
    const { phones, air } = await party();
    const [alice, bob] = phones;
    alice!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(MINUTE_MS);
    const heard = bob!.board.all;
    alice!.radio.dropLink();
    // Bob's app is relaunched with his radio off: a new client with no node number yet, and the
    // board as his phone kept it.
    await bob!.client.close();
    const client = createClient(bob!.radio);
    const ctx = { client, random: seededRandom(1) };
    const board = new CheckInBoard(ctx);
    board.restore(heard);
    const m = new OverdueMonitor(ctx, {
      checkIns: bob!.checkIns,
      board,
      sun: fixedSun(),
      locationOf: () => HOME,
    }).start();
    const events = collect(m, 'overdue');

    // The alert's moment passes (a throw here, in a timer, would close the app).
    await until(DEADLINE + othersDelayMinutes * MINUTE_MS + NOTICE + alertJitterMs + MINUTE_MS);
    expect(events).toEqual([expect.objectContaining({ subject: alice!.client.myNodeNum })]);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);

    // The radio comes on: the alert goes, once.
    await client.connect();
    await tick(MINUTE_MS);
    const alerts = onAir(air, AppMessageType.OverdueAlert);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      subject: alice!.client.myNodeNum,
      sender: bob!.radio.nodeNum,
    });
    await tick(HOUR_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
    m.stop();
  });
});

describe('configuration and location', () => {
  it("honours the club's grace time", async () => {
    const { phones } = await party({ size: 2 });
    const m = monitor(phones[0]!, { config: { graceMinutes: 60 } });
    const prompts = collect(m, 'selfPrompt');
    phones[0]!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await until(SUNSET + 59 * MINUTE_MS);
    expect(prompts).toEqual([]);
    await until(SUNSET + 61 * MINUTE_MS);
    expect(prompts).toHaveLength(1);
    m.stop();
  });

  it('takes a new grace time while running: the deadline moves, an open prompt is cleared', async () => {
    const { phones } = await party({ size: 2 });
    const m = monitor(phones[0]!);
    const prompts = collect(m, 'selfPrompt');
    const cleared = collect(m, 'selfPromptCleared');
    phones[0]!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await until(DEADLINE + NOTICE);
    expect(prompts).toHaveLength(1);

    // The admin gives the club an hour: no longer overdue, so the prompt goes.
    m.setGraceMinutes(60);
    expect(cleared).toEqual([{ reason: 'extended' }]);
    expect(m.selfDeadline).toBe(SUNSET + 60 * MINUTE_MS);
    m.setGraceMinutes(60); // the same time again changes nothing
    await until(SUNSET + 60 * MINUTE_MS + NOTICE);
    expect(prompts).toHaveLength(2);
    expect(prompts[1]!.overdueAt).toBe(SUNSET + 60 * MINUTE_MS);
    m.stop();
  });

  it('cannot compute a deadline without a location', async () => {
    const { phones } = await party({ size: 2 });
    const m = monitor(phones[0]!, { locationOf: () => undefined });
    const prompts = collect(m, 'selfPrompt');
    phones[0]!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(24 * HOUR_MS);
    expect(prompts).toEqual([]);
    expect(m.selfDeadline).toBeUndefined();
  });

  it('defaults to node DB positions for location', async () => {
    const { phones } = await party({ size: 2 });
    const alice = phones[0]!;
    expect(nodeLocation(alice.client, alice.client.myNodeNum)).toBeUndefined();
    alice.radio.injectFromRadio({
      payloadVariant: {
        case: 'nodeInfo',
        value: {
          num: alice.client.myNodeNum,
          position: { latitudeI: 460000000, longitudeI: -940000000 },
        },
      },
    });
    await tick();
    expect(nodeLocation(alice.client, alice.client.myNodeNum)).toEqual({ lat: 46, lon: -94 });
    const m = new OverdueMonitor(alice.ctx, {
      checkIns: alice.checkIns,
      board: alice.board,
      sun: fixedSun(),
    }).start();
    alice.checkIns.checkIn({ mode: CheckInMode.Moving });
    expect(m.selfDeadline).toBe(DEADLINE);
    m.stop();
  });
});

/** Alice's radio's position, as Bob's node DB may hold it. */
const HER_FIX = { latitudeI: 465000000, longitudeI: -945000000 };

describe("the alert's location: the overdue hunter's, never the sender's (privacy audit)", () => {
  /**
   * Bob's radio knows only his own position, and Alice's when `herFixAt` (ms) says when it was
   * taken; Alice's phone goes silent before her deadline.
   */
  async function aliceSilent(
    checkIn: Parameters<Phone['checkIns']['checkIn']>[0],
    herFixAt?: number,
  ) {
    const { phones, air } = await party({ size: 2, clubModes: true });
    const [alice, bob] = phones as [Phone, Phone];
    bob.radio.injectFromRadio({
      payloadVariant: {
        case: 'nodeInfo',
        value: {
          num: bob.client.myNodeNum,
          position: { latitudeI: 461234567, longitudeI: -941234567 },
        },
      },
    });
    alice.checkIns.checkIn(checkIn);
    await tick(MINUTE_MS);
    if (herFixAt !== undefined) {
      bob.radio.injectFromRadio({
        payloadVariant: {
          case: 'nodeInfo',
          value: {
            num: alice.client.myNodeNum,
            position: { ...HER_FIX, time: Math.floor(herFixAt / SECOND_MS) },
          },
        },
      });
      await tick();
    }
    alice.radio.dropLink();
    const m = new OverdueMonitor(bob.ctx, {
      checkIns: bob.checkIns,
      board: bob.board,
      sun: fixedSun(),
    }).start();
    await until(DEADLINE + othersDelayMinutes * MINUTE_MS + NOTICE + alertJitterMs + MINUTE_MS);
    m.stop();
    const alerts = onAir(air, AppMessageType.OverdueAlert);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      subject: alice.client.myNodeNum,
      sender: bob.client.myNodeNum,
    });
    return alerts[0]!;
  }

  it("on the move with no position for her: no pin at all, not Bob's own", async () => {
    const alert = await aliceSilent({ mode: CheckInMode.Moving });
    expect(alert.pin).toBeUndefined();
    expect(alert.mode).toBe(CheckInMode.Moving);
  });

  it("at a stand with no position for her: her stand, not Bob's position", async () => {
    const alert = await aliceSilent({ mode: CheckInMode.Stand, standId: 7 });
    expect(alert.pin).toBeUndefined();
    expect(alert).toMatchObject({ mode: CheckInMode.Stand, standId: 7 });
  });

  it('her position from this outing goes out as her pin', async () => {
    const alert = await aliceSilent({ mode: CheckInMode.Moving }, T0 + MINUTE_MS);
    expect(alert.pin).toEqual({ lat: 46.5, lon: -94.5 });
  });

  it('on the move, her position from before this check-in (a missed check-out) never goes out', async () => {
    const alert = await aliceSilent({ mode: CheckInMode.Moving }, T0 - 24 * HOUR_MS);
    expect(alert.pin).toBeUndefined();
  });

  it('at a stand, her position from before this check-in gives way to her stand', async () => {
    const alert = await aliceSilent({ mode: CheckInMode.Stand, standId: 7 }, T0 - HOUR_MS);
    expect(alert.pin).toBeUndefined();
    expect(alert).toMatchObject({ mode: CheckInMode.Stand, standId: 7 });
  });

  it("at a spot: her spot's pin", async () => {
    const spot = { lat: 45.5, lon: -93.5 };
    const alert = await aliceSilent({ mode: CheckInMode.Spot, pin: spot });
    expect(alert.pin).toEqual(spot);
  });
});
