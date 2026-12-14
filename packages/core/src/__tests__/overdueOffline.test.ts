// Our own overdue deadline with no radio link, and a deadline that stays put.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, createClient, seededRandom, tick } from '@huntclub/mesh/testing';
import { OverdueMonitor } from '../overdue';
import { HOUR_MS, MINUTE_MS } from '../config';
import { HOME, fixedSun, onAir, party, type Phone } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { NOTICE, monitor, selfPromptMinutes } from '../testing/overdueFixtures';
import { DEADLINE, until } from '../testing/clock';

fakeTimersFromT0();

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

describe('our own deadline with no radio link (relaunched, radio off or out of range)', () => {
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
});

describe('our own deadline with no radio link (relaunched, radio off or out of range)', () => {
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
