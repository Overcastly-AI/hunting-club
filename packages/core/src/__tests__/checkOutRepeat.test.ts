// A check-out that did not get out (safety audit 2026-12-16): Try again sends the same CheckOut,
// and a false overdue alert about our ended check-in is answered with it.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { CORE_CONFIG } from '../config';
import { HOME, onAir, party } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { monitor } from '../testing/overdueFixtures';

fakeTimersFromT0();

/** Alice and Bob; Alice checked in at a spot. */
async function checkedIn() {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones;
  alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  await tick(5_000);
  return { alice: alice!, bob: bob!, air, checkIn: alice!.checkIns.current! };
}

describe('Try again after a check-out the radio did not send', () => {
  it('sends the same CheckOut again instead of saying "Not checked in"', async () => {
    const { alice, bob, air } = await checkedIn();
    alice.radio.ackMode = 'nak';
    const first = alice.checkIns.checkOut()!;
    await tick(5_000);
    expect(await first.result).toMatchObject({ status: 'failed' });
    expect(alice.checkIns.current).toBeNull();
    expect(alice.checkIns.outbox.unsent).toHaveLength(1);

    alice.radio.ackMode = 'auto';
    const again = alice.checkIns.checkOut()!;
    await tick(5_000);
    expect(await again.result).toMatchObject({ status: 'acked' });
    const [sent, resent] = onAir(air, AppMessageType.CheckOut);
    expect(resent).toEqual(sent);
    expect(bob.board.get(alice.client.myNodeNum)).toBeUndefined();

    // Gone out: nothing is kept, and there is nothing more to check out of.
    expect(alice.checkIns.outbox.unsent).toEqual([]);
    expect(() => alice.checkIns.checkOut()).toThrow('Not checked in');
  });
});

describe('an overdue alert about our own ended check-in', () => {
  const repeatMs = CORE_CONFIG.overdue.repeatCheckOutMs;

  /** Alice checked out; Bob's phone missed it and alerts about her check-in. */
  async function missedCheckOut() {
    const { alice, bob, air, checkIn } = await checkedIn();
    alice.checkIns.checkOut();
    await tick(5_000);
    const m = monitor(alice);
    let id = 500;
    const bobAlerts = async () => {
      bob.client.sendAppMessage({
        type: AppMessageType.OverdueAlert,
        id: id++,
        sender: bob.client.myNodeNum,
        subject: alice.client.myNodeNum,
        checkInId: checkIn.messageId,
      });
      await tick(5_000);
    };
    return { air, m, bobAlerts };
  }

  it('is answered with our last CheckOut, same message id', async () => {
    const { air, m, bobAlerts } = await missedCheckOut();
    await bobAlerts();
    const [sent, repeated] = onAir(air, AppMessageType.CheckOut);
    expect(repeated).toEqual(sent);
    m.stop();
  });

  it('is answered at most once per window', async () => {
    const { air, m, bobAlerts } = await missedCheckOut();
    await bobAlerts();
    await bobAlerts();
    await tick(repeatMs / 2);
    await bobAlerts();
    expect(onAir(air, AppMessageType.CheckOut)).toHaveLength(2);

    await tick(repeatMs);
    await bobAlerts();
    expect(onAir(air, AppMessageType.CheckOut)).toHaveLength(3);
    m.stop();
  });
});
