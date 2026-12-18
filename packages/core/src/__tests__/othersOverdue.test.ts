// OthersOverdue (othersOverdue.ts) on its own: other members' deadlines.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { HOUR_MS, MINUTE_MS } from '../config';
import { keyOf } from '../overdueKeys';
import { onAir, party, unlinked, type Phone } from '../testing/party';
import { DEADLINE, fakeTimersFromT0, until } from '../testing/clock';
import { alertJitterMs, othersDelayMinutes, overdueParts } from '../testing/overdueFixtures';

fakeTimersFromT0();

const DUE = DEADLINE + othersDelayMinutes * MINUTE_MS;

/**
 * Alice checked in on the move; her radio died. Bob's watch on others; `relinked`: on a new radio
 * link of Bob's not linked yet (no node number until `bob.client.connect()`).
 */
async function aliceSilent({ relinked = false } = {}) {
  const { phones, air } = await party({ size: 2 });
  const [alice, linked] = phones as [Phone, Phone];
  alice.checkIns.checkIn({ mode: CheckInMode.Moving });
  await tick(MINUTE_MS);
  alice.radio.dropLink();
  if (relinked) await linked.client.close();
  const bob = relinked ? unlinked(linked) : linked;
  const parts = overdueParts(bob);
  const member = bob.board.get(alice.client.myNodeNum)!;
  const onAirAlerts = () => onAir(air, AppMessageType.OverdueAlert);
  return { alice, bob, member, onAirAlerts, key: keyOf(member.node, DEADLINE), ...parts };
}

describe('OthersOverdue', () => {
  it('raises a member past their deadline and the wait, once, and alerts after a random moment', async () => {
    const { others, member, emitted, onAirAlerts, record, key } = await aliceSilent();
    expect(others.deadlineFor(member)).toBe(DEADLINE);
    await until(DUE - 1);
    others.check(member, Date.now());
    expect(emitted).toEqual([]);
    await until(DUE);
    others.check(member, Date.now());
    others.check(member, Date.now());
    expect(emitted).toEqual([
      {
        event: 'overdue',
        payload: expect.objectContaining({ subject: member.node, overdueAt: DEADLINE }),
      },
    ]);
    await tick(alertJitterMs + 5_000);
    expect(onAirAlerts()).toEqual([expect.objectContaining({ subject: member.node })]);
    expect(record.alertedKeys).toEqual([key]);
  });

  it.each(['cancel', 'stop'] as const)(
    'sends nothing when the alert is waiting and we %s',
    async (how) => {
      const { others, member, onAirAlerts, key } = await aliceSilent();
      await until(DUE);
      others.check(member, Date.now());
      if (how === 'cancel') others.cancel(key);
      else others.stop();
      await tick(HOUR_MS);
      expect(onAirAlerts()).toEqual([]);
    },
  );

  it('sends nothing for a member who extended or checked out meanwhile', async () => {
    const { alice, others, member, onAirAlerts } = await aliceSilent();
    await until(DUE);
    others.check(member, Date.now());
    alice.radio.restoreLink();
    alice.checkIns.checkOut();
    await tick(alertJitterMs + 5_000);
    expect(onAirAlerts()).toEqual([]);
  });
});

describe('OthersOverdue with our radio not linked', () => {
  it('keeps an alert due until the radio is ready, once; forgotten, it never goes', async () => {
    const { bob, others, member, onAirAlerts, key } = await aliceSilent({ relinked: true });
    await until(DUE);
    others.check(member, Date.now());
    await tick(alertJitterMs + 5_000);
    expect(onAirAlerts()).toEqual([]);

    await bob.client.connect();
    others.forget((k) => k !== key);
    others.sendUnsent();
    await tick(5_000);
    expect(onAirAlerts()).toHaveLength(1);
    others.sendUnsent();
    await tick(5_000);
    expect(onAirAlerts()).toHaveLength(1);
  });

  it('forgets an alert waiting for the radio', async () => {
    const { bob, others, member, onAirAlerts } = await aliceSilent({ relinked: true });
    await until(DUE);
    others.check(member, Date.now());
    await tick(alertJitterMs + 5_000);
    others.forget(() => true);
    await bob.client.connect();
    others.sendUnsent();
    await tick(5_000);
    expect(onAirAlerts()).toEqual([]);
  });
});
