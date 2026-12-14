// LocationShare and the radio (docs/SPEC.md "Location is shared only while checked in"): only a
// fresh phone fix goes out as live, and forgetting the radio takes sharing off it first (release).

import { CheckInMode, HUNT_POSITION_PRECISION } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { FRESHNESS_THRESHOLDS_MS, SECOND_MS } from '@huntclub/shared';
import { LOCATION_SHARE_INTERVAL_MS } from '../locationShare';
import { fakeTimersFromT0 } from '../testing/clock';
import { positionsFrom } from '../testing/clubFixtures';
import { club, precisions } from '../testing/privacyFixtures';

fakeTimersFromT0();

const NO_SHARING = Array<number>(8).fill(0);

/** Alice checked in on the move under Exact, her phone's fix taken `fixAgeMs` before each look. */
async function checkedIn(fixAgeMs = 0) {
  const { alice, bob, air } = await club({ policy: 'exact', fixAgeMs });
  alice.checkIns.checkIn({ mode: CheckInMode.Moving });
  await tick(2_000);
  expect(alice.checkIns.sharingLocation).toBe(true);
  return { alice, bob, air, sent: () => positionsFrom(air, alice.client.myNodeNum) };
}

describe('the phone’s fix while checked in', () => {
  it('an old cached fix is never shared as live, at check-in or any interval after', async () => {
    const { sent } = await checkedIn(FRESHNESS_THRESHOLDS_MS.fresh);
    await tick(3 * LOCATION_SHARE_INTERVAL_MS);
    expect(sent()).toBe(0);
  });

  it('a fix inside the freshness window goes out, dated by when it was taken', async () => {
    const age = FRESHNESS_THRESHOLDS_MS.fresh - 5 * SECOND_MS;
    const { alice, bob, sent } = await checkedIn(age);
    expect(sent()).toBeGreaterThan(0);
    const seen = bob.client.nodes.get(alice.client.myNodeNum)!;
    expect(seen.position?.latitudeI).toBeDefined();
    // Bob's phone dates it by the fix's own time (older than when he heard it), not as just now.
    expect(Date.now() - seen.positionAt!).toBeGreaterThanOrEqual(age);
  });
});

describe('release (the radio is being forgotten)', () => {
  it('takes sharing off every channel and keeps it off, still checked in', async () => {
    const { alice, sent } = await checkedIn();
    expect(precisions(alice.radio)).toContain(HUNT_POSITION_PRECISION);
    const reboots = alice.radio.reboots;

    await expect(alice.share.release()).resolves.toBe(true);
    expect(precisions(alice.radio)).toEqual(NO_SHARING);
    expect(alice.radio.reboots).toBe(reboots);
    expect(alice.checkIns.sharingLocation).toBe(true);

    // Nothing of ours turns it back on: no sharing write or phone fix, a reconnect included.
    const before = sent();
    alice.radio.dropLink();
    await tick(1_000);
    alice.radio.restoreLink();
    await tick(3 * LOCATION_SHARE_INTERVAL_MS);
    expect(alice.client.isReady).toBe(true);
    expect(precisions(alice.radio)).toEqual(NO_SHARING);
    expect(sent()).toBe(before);
  });

  it('checked out: nothing shares on the radio, so nothing is written', async () => {
    const { alice } = await club({ policy: 'exact' });
    const writes = alice.radio.adminLog.length;
    await expect(alice.share.release()).resolves.toBe(true);
    expect(alice.radio.adminLog).toHaveLength(writes);
  });

  it('a write the radio refuses: false, and sharing carries on as before', async () => {
    const { alice, sent } = await checkedIn();
    alice.radio.refuseAdmin = (m) => m.payloadVariant.case === 'setChannel';
    const released = alice.share.release();
    await tick(30 * SECOND_MS);
    await expect(released).resolves.toBe(false);
    alice.radio.refuseAdmin = undefined;
    const before = sent();
    await tick(LOCATION_SHARE_INTERVAL_MS);
    expect(sent()).toBeGreaterThan(before);
    expect(precisions(alice.radio)).toContain(HUNT_POSITION_PRECISION);
  });

  it('a radio that is not linked: false, nothing written', async () => {
    const { alice } = await checkedIn();
    alice.radio.dropLink();
    await tick(1_000);
    expect(alice.client.isReady).toBe(false);
    await expect(alice.share.release()).resolves.toBe(false);
  });
});
