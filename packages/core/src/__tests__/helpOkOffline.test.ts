// "I'm OK" with the radio away (safety audit 2026-12-16): no Ask for a Hand ever leaves after it,
// or its HelpEnded goes out behind it. A copy counts once it left the phone (Retrier); one still
// on the phone is taken back (MeshClient.withdraw), and a HelpEnded is kept (SafetyOutbox).

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { MINUTE_MS } from '../config';
import { MemorySafetyStore } from '../safetyStore';
import { HOME, onAir, party, unlinked } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { safety } from '../testing/safetyStoreFixtures';

fakeTimersFromT0();

/** Alice checked in on a linked radio, Bob not answering (so her request keeps sending). */
async function checkedIn() {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones;
  bob!.receipts.stop();
  const store = new MemorySafetyStore();
  const services = safety(alice!, store);
  await services.keeper.restored;
  services.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  await tick(5_000);
  return { alice: alice!, air, store, services };
}

it('link down, Ask, "I\'m OK", link back: nothing of it goes on air', async () => {
  const { alice, air, services } = await checkedIn();
  alice.radio.dropLink();
  await tick(1_000);
  services.help.ask();
  await tick(MINUTE_MS);
  expect(services.help.current!.attempts).toBe(0);
  services.help.cancel();

  alice.radio.restoreLink();
  await tick(10 * MINUTE_MS);
  expect(onAir(air, AppMessageType.HelpRequest)).toEqual([]);
  expect(onAir(air, AppMessageType.HelpEnded)).toEqual([]);
  expect(alice.client.pendingCount).toBe(0);
  services.dispose();
});

it('one copy went, link drops, "I\'m OK", relaunch and relink: the HelpEnded goes out', async () => {
  const { alice, air, store, services } = await checkedIn();
  const asked = services.help.ask();
  await tick(5_000);
  expect(services.help.current!.attempts).toBe(1);
  expect(onAir(air, AppMessageType.HelpRequest)).toHaveLength(1);

  alice.radio.dropLink();
  await tick(1_000);
  services.help.cancel();
  await services.keeper.flushed();
  await alice.client.close();
  services.dispose();

  // Relaunched: new services on a client that links again.
  const again = unlinked(alice, 2);
  const later = safety(again, store);
  await later.keeper.restored;
  alice.radio.restoreLink();
  await again.client.connect();
  await tick(5_000);
  expect(onAir(air, AppMessageType.HelpEnded)).toEqual([
    expect.objectContaining({ sender: alice.client.myNodeNum, ackedId: asked.id }),
  ]);
  // No copy of the request after "I'm OK".
  expect(onAir(air, AppMessageType.HelpRequest)).toHaveLength(1);
  later.dispose();
});
