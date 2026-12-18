// SelfOverdue (selfOverdue.ts) on its own: our own deadline, "Still out?", then our alert.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { MINUTE_MS } from '../config';
import { keyOf, selfKeyOf } from '../overdueKeys';
import { HOME, onAir, party, unlinked, type Phone } from '../testing/party';
import { DEADLINE, fakeTimersFromT0, until } from '../testing/clock';
import { overdueParts, selfPromptMinutes } from '../testing/overdueFixtures';

fakeTimersFromT0();

const ALERT_AT = DEADLINE + selfPromptMinutes * MINUTE_MS;

/** Alice checked in at a spot; her watch on her own deadline. */
async function aliceOut(
  placement: Parameters<Phone['checkIns']['checkIn']>[0] = {
    mode: CheckInMode.Spot,
    pin: HOME,
  },
) {
  const { phones, air } = await party({ size: 2 });
  const alice = phones[0]!;
  alice.checkIns.checkIn(placement);
  await tick(MINUTE_MS);
  const parts = overdueParts(alice);
  const check = () => parts.self.check(Date.now());
  const events = () => parts.emitted.map((e) => e.event);
  return { alice, air, check, events, ...parts };
}

describe('SelfOverdue', () => {
  it('prompts at the deadline, once, then alerts unanswered, once', async () => {
    const { alice, air, self, check, events, emitted, record, changes } = await aliceOut();
    expect(self.deadlineFor(alice.checkIns.current!)).toBe(DEADLINE);
    await until(DEADLINE - 1);
    check();
    expect(self.isUp).toBe(false);
    await until(DEADLINE);
    check();
    check();
    expect(self.current).toEqual({ overdueAt: DEADLINE, alertAt: ALERT_AT });
    expect(emitted).toEqual([
      { event: 'selfPrompt', payload: { overdueAt: DEADLINE, alertAt: ALERT_AT } },
    ]);
    expect(changes()).toBe(1);

    await until(ALERT_AT + 5_000);
    const me = alice.client.myNodeNum;
    expect(self.isUp).toBe(false);
    expect(events()).toEqual(['selfPrompt', 'overdue']);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([
      expect.objectContaining({ sender: me, subject: me, pin: HOME }),
    ]);
    const key = selfKeyOf(alice.checkIns.current!);
    expect(record.alertedKeys).toEqual([key, keyOf(me, DEADLINE)]);
    check();
    expect(events()).toEqual(['selfPrompt', 'overdue']);
  });

  it('clears the prompt when we extend, saying why; a prompt not up clears nothing', async () => {
    const out = await aliceOut();
    await until(DEADLINE);
    out.check();
    out.alice.checkIns.extend(30);
    out.check();
    out.alice.checkIns.checkOut();
    out.check();
    expect(out.emitted.slice(1)).toEqual([
      { event: 'selfPromptCleared', payload: { reason: 'extended' } },
    ]);
    out.self.clear('checkedOut');
    expect(out.emitted).toHaveLength(2);
  });
});

describe('SelfOverdue, answered or kept', () => {
  it('a prompt checked out of says so', async () => {
    const out = await aliceOut();
    await until(DEADLINE);
    out.check();
    out.alice.checkIns.checkOut();
    out.check();
    expect(out.emitted.at(-1)).toEqual({
      event: 'selfPromptCleared',
      payload: { reason: 'checkedOut' },
    });
  });

  it('a prompt kept from before a relaunch keeps its alert time; one already handled never comes up', async () => {
    const kept = await aliceOut();
    kept.self.restore({ overdueAt: DEADLINE, alertAt: DEADLINE + MINUTE_MS });
    await until(DEADLINE);
    kept.check();
    expect(kept.self.current).toEqual({ overdueAt: DEADLINE, alertAt: DEADLINE + MINUTE_MS });
    kept.self.restore({ overdueAt: 0, alertAt: 0 }); // one is up already: ignored
    // Stopping is not an answer: nothing said.
    kept.self.clear();
    expect(kept.events()).toEqual(['selfPrompt']);
  });
});

describe('SelfOverdue, deadlines handled before', () => {
  it.each(['self', 'node'] as const)('never prompts for one alerted (kept by %s)', async (by) => {
    const { alice, record, check, self } = await aliceOut();
    const me = alice.client.myNodeNum;
    record.markAlerted(by === 'self' ? selfKeyOf(alice.checkIns.current!) : keyOf(me, DEADLINE));
    await until(DEADLINE);
    check();
    expect(self.isUp).toBe(false);
  });
});

describe('SelfOverdue with our radio not linked', () => {
  it('prompts from the phone’s own fix; the alert waits for the radio', async () => {
    const { phones, air } = await party({ size: 2 });
    const linked = phones[0]!;
    linked.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(MINUTE_MS);
    await linked.client.close();
    const alice = unlinked(linked);
    const { self, emitted } = overdueParts(alice, {
      locationOf: () => undefined,
      selfPlace: () => HOME,
    });
    await until(DEADLINE);
    self.check(Date.now());
    expect(self.current).toEqual({ overdueAt: DEADLINE, alertAt: ALERT_AT });
    await until(ALERT_AT + MINUTE_MS);
    self.check(Date.now());
    expect(self.isUp).toBe(true);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);

    await alice.client.connect();
    self.check(Date.now());
    await tick(5_000);
    expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
    expect(emitted.map((e) => e.event)).toEqual(['selfPrompt', 'overdue']);
  });
});
