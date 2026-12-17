// Our ended Ask for a Hand still going round (a relay, or a phone that missed our HelpEnded):
// the same HelpEnded goes again, rate-limited as our CheckOut is (SafetyOutbox.repeat).

import { AppMessageType } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { CORE_CONFIG, MINUTE_MS } from '../config';
import { onAir, party } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { hearOwnRequestRelayed, requester } from '../testing/helpFixtures';

fakeTimersFromT0();

const repeatMs = CORE_CONFIG.helpEnded.repeatMs;

/** Alice asks with Bob not answering, so several copies go out (20 s, then 40 s apart). */
async function asking() {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones;
  bob!.receipts.stop();
  const help = requester(alice!);
  help.ask();
  await tick(2 * MINUTE_MS);
  expect(onAir(air, AppMessageType.HelpRequest).length).toBeGreaterThanOrEqual(3);
  return { alice: alice!, air, help };
}

/** Alice asked, then said "I'm OK": one HelpEnded went out. */
async function ended() {
  const asked = await asking();
  asked.help.cancel();
  await tick(5_000);
  expect(onAir(asked.air, AppMessageType.HelpEnded)).toHaveLength(1);
  return asked;
}

describe('a copy of our own ended Ask for a Hand, still being relayed', () => {
  it('sends our HelpEnded once more, same message id', async () => {
    const { alice, air, help } = await ended();
    await hearOwnRequestRelayed(air, alice, 0);
    const [sent, repeated, ...more] = onAir(air, AppMessageType.HelpEnded);
    expect(repeated).toEqual(sent);
    expect(more).toEqual([]);
    help.dispose();
  });

  it('is answered at most once per window', async () => {
    const { alice, air, help } = await ended();
    await hearOwnRequestRelayed(air, alice, 0);
    await tick(repeatMs / 2);
    await hearOwnRequestRelayed(air, alice, 1);
    expect(onAir(air, AppMessageType.HelpEnded)).toHaveLength(2);
    help.dispose();
  });

  it('is answered again after the window', async () => {
    const { alice, air, help } = await ended();
    await hearOwnRequestRelayed(air, alice, 0);
    await tick(repeatMs);
    await hearOwnRequestRelayed(air, alice, 1);
    const all = onAir(air, AppMessageType.HelpEnded);
    expect(all).toHaveLength(3);
    expect(new Set(all.map((m) => m.id)).size).toBe(1);
    help.dispose();
  });
});

describe('a copy of our own Ask for a Hand still open', () => {
  it('never sends a HelpEnded', async () => {
    const { alice, air, help } = await asking();
    await hearOwnRequestRelayed(air, alice, 0);
    await tick(repeatMs);
    await hearOwnRequestRelayed(air, alice, 1);
    expect(onAir(air, AppMessageType.HelpEnded)).toEqual([]);
    expect(help.current!.status).toBe('sending');
    help.dispose();
  });

  it('never ends it, even after an earlier request was ended', async () => {
    const { alice, air, help } = await ended();
    help.ask();
    await tick(2 * MINUTE_MS);
    await hearOwnRequestRelayed(air, alice, 0);
    expect(onAir(air, AppMessageType.HelpEnded)).toHaveLength(1);
    expect(help.current!.status).toBe('sending');
    help.dispose();
  });
});
