// Overdue configuration, and the alert's location (the overdue hunter's, never the sender's).

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { OverdueMonitor } from '../overdue';
import { nodeLocation } from '../overdueRules';
import { HOUR_MS, MINUTE_MS, SECOND_MS } from '../config';
import { T0, fixedSun, onAir, party, type Phone } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { NOTICE, alertJitterMs, monitor, othersDelayMinutes } from '../testing/overdueFixtures';
import { DEADLINE, SUNSET, until } from '../testing/clock';

fakeTimersFromT0();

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
});

describe('configuration and location', () => {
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

describe("the alert's location: the overdue hunter's, never the sender's (privacy audit)", () => {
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
