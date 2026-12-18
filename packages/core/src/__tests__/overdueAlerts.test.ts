// AlertSender (overdueAlerts.ts) on its own: the OverdueAlert on the air, and where hunters are.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { MINUTE_MS } from '../config';
import { HOME, onAir, party, type Phone } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { overdueParts } from '../testing/overdueFixtures';

fakeTimersFromT0();

const THERE = { lat: 45.5, lon: -93.5 };

async function bobAboutAlice() {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones as [Phone, Phone];
  return { alice, bob, air, subject: alice.client.myNodeNum };
}

describe('AlertSender', () => {
  it('sends one OverdueAlert per deadline, with the place given, and says it was recorded', async () => {
    const { bob, air, subject } = await bobAboutAlice();
    const { alerts, record, changes } = overdueParts(bob);
    alerts.send(subject, 42, 'k', THERE);
    alerts.send(subject, 42, 'k', THERE);
    await tick(5_000);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([
      expect.objectContaining({ sender: bob.client.myNodeNum, subject, checkInId: 42, pin: THERE }),
    ]);
    expect(record.alertedKeys).toEqual(['k']);
    expect(changes()).toBe(1);
  });

  it("with no place, says the member's stand or zone as their check-in names it, or nothing", async () => {
    const { alice, bob, air, subject } = await bobAboutAlice();
    const { alerts } = overdueParts(bob);
    alerts.send(subject, 1, 'unknown', undefined);
    alice.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(MINUTE_MS);
    alerts.send(subject, 2, 'moving', undefined);
    await tick(5_000);
    const [unknown, moving] = onAir(air, AppMessageType.OverdueAlert);
    expect(unknown).not.toHaveProperty('pin');
    expect(unknown).not.toHaveProperty('mode');
    expect(moving).toEqual(expect.objectContaining({ checkInId: 2, mode: CheckInMode.Moving }));
    expect(moving).not.toHaveProperty('pin');
  });

  it("locates a hunter by their own place only; reads others' sunset from ours when theirs is not known", async () => {
    const { bob, subject } = await bobAboutAlice();
    const me = bob.client.myNodeNum;
    const known = overdueParts(bob, { locationOf: (node) => (node === me ? HOME : undefined) });
    expect(known.alerts.locate(subject)).toBeUndefined();
    expect(known.alerts.sunPlace(subject)).toEqual(HOME);
    expect(known.alerts.sunPlace(me)).toEqual(HOME);
    const none = overdueParts(bob, { locationOf: () => undefined });
    expect(none.alerts.sunPlace(me)).toBeUndefined();
  });

  it('without locationOf, reads the radio’s node DB', async () => {
    const { bob, subject } = await bobAboutAlice();
    const { alerts } = overdueParts(bob, { locationOf: undefined });
    expect(alerts.locate(subject, { startedAt: Date.now() })).toBeUndefined();
  });
});
