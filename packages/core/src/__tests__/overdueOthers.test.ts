// Others' overdue deadlines, as this phone hears them.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, createClient, seededRandom, tick } from '@huntclub/mesh/testing';
import { CheckInBoard } from '../checkInBoard';
import { OverdueMonitor } from '../overdue';
import { HOUR_MS, MINUTE_MS, SECOND_MS } from '../config';
import { HOME, T0, fixedSun, onAir, party } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { NOTICE, alertJitterMs, monitor, othersDelayMinutes } from '../testing/overdueFixtures';
import { DEADLINE, until } from '../testing/clock';

fakeTimersFromT0();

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
});

describe("others' deadlines", () => {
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
});

describe("others' deadlines", () => {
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
});

describe("others' deadlines", () => {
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
