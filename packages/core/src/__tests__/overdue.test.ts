import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { NO_SUNSET_OVERDUE_HOURS, overdueAt, sunsetDeadline } from '../overdueRules';
import { SUN, type CalendarDay } from '@huntclub/shared';
import { HOUR_MS, MINUTE_MS, SECOND_MS } from '../config';
import { HOME, T0, fixedSun, onAir, party } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import {
  NOTICE,
  alertJitterMs,
  extendMinutes,
  monitor,
  othersDelayMinutes,
  selfPromptMinutes,
} from '../testing/overdueFixtures';
import { DEADLINE, SUNSET, until } from '../testing/clock';

fakeTimersFromT0();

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

describe('overdueAt with no sunset, and across a clock change', () => {
  const sun = fixedSun();

  it('with no sunset (polar day or night), is the check-in plus the no-sunset hours', () => {
    const noSunset = T0 + NO_SUNSET_OVERDUE_HOURS * HOUR_MS;
    expect(overdueAt(T0, HOME, 30, fixedSun(23, 'polarDay'))).toBe(noSunset);
    expect(overdueAt(T0, HOME, 30, fixedSun(23, 'polarNight'))).toBe(noSunset);
    expect(overdueAt(T0, HOME, 30, fixedSun(23, 'polarDay'), noSunset + HOUR_MS)).toBe(
      noSunset + HOUR_MS,
    );
  });

  // Northern Norway (70 and 71 degrees north), with the real sun calculation: the midsummer
  // sun never sets there, the midwinter sun never rises.
  it.each([
    ['polar day at 70°N', 70, Date.UTC(2026, 5, 21, 10)],
    ['polar day at 71°N', 71, Date.UTC(2026, 5, 21, 10)],
    ['polar night at 70°N', 70, Date.UTC(2026, 11, 21, 10)],
    ['polar night at 71°N', 71, Date.UTC(2026, 11, 21, 10)],
  ])('alerts 12 hours after check-in in %s', (_, lat, checkedInAt) => {
    const place = { lat, lon: 25 };
    expect(sunsetDeadline(checkedInAt, place, 30, SUN)).toEqual({
      at: checkedInAt + 12 * HOUR_MS,
      basis: 'noSunset',
    });
    expect(overdueAt(checkedInAt, place, 30, SUN)).toBe(checkedInAt + 12 * HOUR_MS);
  });

  it("steps to the next calendar day's sunset on the spring-forward night", () => {
    // Central time (the shared fixture HOME, Minnesota): clocks go forward at 2 AM on Sunday
    // 8 March 2026, a 23-hour day. A night hunt checked in at 11:30 PM on Saturday is due at
    // Sunday's sunset, not Monday's (Saturday 11:30 PM plus 24 hours is already Monday).
    const centralDay = (d: Date): CalendarDay => {
      const [month, day, year] = d
        .toLocaleDateString('en-US', { timeZone: 'America/Chicago' })
        .split('/')
        .map(Number);
      return { year: year!, month: month!, day: day! };
    };
    const central = { ...sun, localCalendarDay: centralDay };
    const saturdayNight = Date.UTC(2026, 2, 8, 5, 30); // 11:30 PM CST, 7 March
    const sundaySunset = Date.UTC(2026, 2, 8, 23); // the fixture's sunset on 8 March
    expect(overdueAt(saturdayNight, HOME, 30, central)).toBe(sundaySunset + 30 * MINUTE_MS);
  });
});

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
});

describe('our own deadline: prompt first', () => {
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
});

describe('our own deadline: prompt first', () => {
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
});

describe('our own deadline: prompt first', () => {
  describe('checked out after our alert went out, then in again the same evening', () => {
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
