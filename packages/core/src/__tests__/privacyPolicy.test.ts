// Location privacy when the club's policy changes, and an overdue zone-only hunter's alert.

import {
  AppMessageType,
  CheckInMode,
  HUNT_POSITION_PRECISION,
  LOCATION_SHARE_CODES,
} from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { POLICY_WIDENED_NOTICE } from '@huntclub/shared';
import { MINUTE_MS } from '../config';
import { OverdueMonitor } from '../overdue';
import { StandListWatch } from '../standList';
import { HOME, T0, fixedSun, onAir } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { CREEK_BOTTOM, NORTH_FARM, club, precisions } from '../testing/privacyFixtures';

fakeTimersFromT0();

describe('policy changes', () => {
  it('Exact → Zone only narrows at once; Zone only → Exact waits for the next check-in', async () => {
    const { alice, air } = await club({ policy: 'exact' });
    const sharing = collect(alice.checkIns, 'locationSharing');
    alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(2_000);
    expect(precisions(alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);

    alice.privacy.setPolicy('zone');
    await tick(2_000);
    expect(alice.checkIns.share).toBe('zone');
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    expect(onAir(air, AppMessageType.CheckIn).at(-1)).toMatchObject({
      share: LOCATION_SHARE_CODES.zone,
    });
    expect(sharing).toEqual([true, false]);

    // Back to Exact mid-hunt: still zone only, and the phone says so.
    const sent = onAir(air, AppMessageType.CheckIn).length;
    alice.privacy.setPolicy('exact');
    await tick(2_000);
    expect(alice.checkIns.share).toBe('zone');
    expect(alice.checkIns.policyWaiting).toBe(true);
    expect(POLICY_WIDENED_NOTICE).toMatch(/next check-in/);
    expect(onAir(air, AppMessageType.CheckIn)).toHaveLength(sent);
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    // A mode change is the same outing: still zone only.
    alice.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(2_000);
    expect(alice.checkIns.share).toBe('zone');

    // Next check-in: exact.
    alice.checkIns.checkOut();
    await tick(2_000);
    alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(2_000);
    expect(alice.checkIns.share).toBe('exact');
    expect(alice.checkIns.policyWaiting).toBe(false);
    expect(precisions(alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);
  });
});

describe('policy changes', () => {
  it('a check-in kept from before (relaunch) narrows when the club is Zone only now', async () => {
    const { alice } = await club({ policy: 'zone' });
    alice.checkIns.restore({
      placement: { mode: CheckInMode.Spot, pin: HOME },
      messageId: 99,
      checkedInAt: T0,
      modeSince: T0,
    });
    await tick(2_000);
    expect(alice.checkIns.share).toBe('zone');
    expect(alice.checkIns.sharingLocation).toBe(false);
  });

  it('StandListVersion carries the policy; Zone only from the version held, never an older one', async () => {
    const { alice, bob } = await club({ policy: 'exact' });
    const watchA = new StandListWatch(alice.ctx, 0);
    const watchB = new StandListWatch(bob.ctx, 0);
    const heard = collect(watchB, 'policy');
    watchA.announce(T0, 'zone');
    await tick(1_000);
    expect(heard).toEqual([expect.objectContaining({ policy: 'zone' })]);
    // Same version again saying Zone only (another admin's phone): narrowing is never late.
    watchA.announce(T0, 'zone');
    await tick(1_000);
    expect(heard).toHaveLength(2);
    // An older version saying Exact is not news.
    watchA.announce(T0 - MINUTE_MS, 'exact');
    await tick(1_000);
    expect(heard).toHaveLength(2);
    // Nor is a stale or replayed Zone only from before the version held.
    watchA.announce(T0 - MINUTE_MS, 'zone');
    await tick(1_000);
    expect(heard).toHaveLength(2);
    // A newer one is, either way.
    watchA.announce(T0 + MINUTE_MS, 'exact');
    await tick(1_000);
    expect(heard.map((e) => e.policy)).toEqual(['zone', 'zone', 'exact']);
    watchA.dispose();
    watchB.dispose();
  });
});

it('an overdue zone-only hunter: the alert names their last zone only, never a point', async () => {
  const { alice, bob, air } = await club();
  const monitor = (p: typeof alice) =>
    new OverdueMonitor(p.ctx, {
      checkIns: p.checkIns,
      board: p.board,
      sun: fixedSun(),
      config: { alertJitterMs: 0 },
    }).start();
  const monitors = [monitor(alice), monitor(bob)];
  alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  await tick(2_000);
  // Past sunset + grace + the self prompt: Alice's own phone alerts.
  await tick(12 * 60 * MINUTE_MS);
  const alerts = onAir(air, AppMessageType.OverdueAlert);
  expect(alerts.length).toBeGreaterThan(0);
  for (const a of alerts) {
    expect(a).not.toHaveProperty('pin');
    expect(a).toMatchObject({ propertyId: NORTH_FARM, zoneId: CREEK_BOTTOM });
  }
  monitors.forEach((m) => m.stop());
});
