// After a relaunch, a late copy of what our HelpEnded or CheckOut ended is still answered with
// the same message (#523): both are kept on the phone (SafetyKeeper), the HelpEnded only while
// its request is younger than one outing.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { CORE_CONFIG, MINUTE_MS } from '../config';
import { MemorySafetyStore } from '../safetyStore';
import { parseSafetySnapshot } from '../safetySnapshot';
import { fakeTimersFromT0 } from '../testing/clock';
import { hearOwnRequestRelayed } from '../testing/helpFixtures';
import { HOME, onAir, party, type Phone } from '../testing/party';
import { safety } from '../testing/safetyStoreFixtures';

fakeTimersFromT0();

const outingMs = CORE_CONFIG.checkIn.sameOutingMs;

/** Alice's phone, its services built again from what `store` kept: a relaunch. */
async function relaunched(alice: Phone, store: MemorySafetyStore) {
  const after = safety(alice, store);
  await after.keeper.restored;
  return after;
}

/** Alice asked (Bob not answering, so several copies went), said "I'm OK", then relaunched. */
async function endedThenRelaunched() {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones;
  bob!.receipts.stop();
  const store = new MemorySafetyStore();
  const before = await relaunched(alice!, store);
  before.help.ask();
  await tick(2 * MINUTE_MS);
  before.help.cancel();
  await tick(5_000);
  await before.keeper.flushed();
  before.dispose();
  expect(onAir(air, AppMessageType.HelpEnded)).toHaveLength(1);
  return { alice: alice!, air, store };
}

describe('our ended Ask for a Hand, after a relaunch', () => {
  it('a relayed copy of it sends our HelpEnded again, same message id', async () => {
    const { alice, air, store } = await endedThenRelaunched();
    const after = await relaunched(alice, store);
    await hearOwnRequestRelayed(air, alice, 0);
    const [sent, repeated, ...more] = onAir(air, AppMessageType.HelpEnded);
    expect(repeated).toEqual(sent);
    expect(more).toEqual([]);
    after.dispose();
  });

  it('once the request is older than one outing, a copy of it sends nothing and nothing is kept', async () => {
    const { alice, air, store } = await endedThenRelaunched();
    await tick(outingMs);
    const after = await relaunched(alice, store);
    await hearOwnRequestRelayed(air, alice, 0);
    expect(onAir(air, AppMessageType.HelpEnded)).toHaveLength(1);
    await after.keeper.flushed();
    expect((await store.load())?.helpEnded).toBeUndefined();
    after.dispose();
  });

  it('a snapshot from before it was kept loads, and a copy heard then sends nothing', async () => {
    const { alice, air, store } = await endedThenRelaunched();
    const kept = (await store.load())!;
    expect(kept.helpEnded?.message.type).toBe(AppMessageType.HelpEnded);
    const { helpEnded: _kept, ...older } = kept;
    const { helpEnded: _readBack, ...readBack } = parseSafetySnapshot(kept)!;
    expect(parseSafetySnapshot(older)).toEqual(readBack);
    const after = await relaunched(alice, new MemorySafetyStore(older));
    await hearOwnRequestRelayed(air, alice, 0);
    expect(onAir(air, AppMessageType.HelpEnded)).toHaveLength(1);
    after.dispose();
  });

  it('a kept HelpEnded that cannot be read is left out, and the rest comes back', async () => {
    const { store } = await endedThenRelaunched();
    const kept = (await store.load())!;
    const damaged = [
      { startedAt: 1 },
      { ...kept.helpEnded, startedAt: 'yesterday' },
      { ...kept.helpEnded, message: { ...kept.helpEnded!.message, type: AppMessageType.CheckOut } },
    ];
    for (const helpEnded of damaged) {
      expect(parseSafetySnapshot({ ...kept, helpEnded })).toEqual(
        parseSafetySnapshot({ ...kept, helpEnded: undefined }),
      );
    }
  });
});

describe('our CheckOut, after a relaunch', () => {
  it('an overdue alert about the ended check-in sends our CheckOut again, same message id', async () => {
    const { phones, air } = await party({ size: 2 });
    const [alice, bob] = phones;
    const store = new MemorySafetyStore();
    const before = await relaunched(alice!, store);
    before.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    const ended = before.checkIns.current!.messageId;
    before.checkIns.checkOut();
    await tick(5_000);
    await before.keeper.flushed();
    before.dispose();

    const after = await relaunched(alice!, store);
    bob!.client.sendAppMessage({
      type: AppMessageType.OverdueAlert,
      id: 0x0a1e,
      sender: bob!.client.myNodeNum,
      subject: alice!.client.myNodeNum,
      checkInId: ended,
    });
    await tick(5_000);
    const [sent, repeated, ...more] = onAir(air, AppMessageType.CheckOut);
    expect(repeated).toEqual(sent);
    expect(more).toEqual([]);
    after.dispose();
  });
});
