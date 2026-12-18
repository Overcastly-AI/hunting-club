import { ENTITLEMENT_GRACE_DAYS } from '../entitlement';
import type { MapPack } from '../club/club';
import { NEEDS_YOU_WINDOW_DAYS, needsYou } from '../needsYou';
import { DAY_MS } from '../time';

import {
  BOUNDARY,
  NOW,
  iso,
  kinds,
  packBase,
  readyPack,
  settled,
  subscription,
} from '../testing/needsYouFixtures';

const failedPack = (id: string, over: Partial<MapPack> = {}) =>
  ({ ...packBase, id, status: 'failed', reason: 'Tiles timed out', ...over }) as MapPack;

describe('needsYou', () => {
  it('is empty when nothing needs the admin', () => {
    expect(needsYou(settled())).toEqual([]);
  });

  it('adds nothing for data the page has not loaded', () => {
    expect(needsYou({ club: { boundary: BOUNDARY }, now: NOW })).toEqual([]);
  });

  it('asks for the property line when the club has none, pointing to the app', () => {
    const [item] = needsYou(settled({ club: {}, mapPacks: undefined }));
    expect(item).toEqual({
      id: 'noPropertyLine',
      kind: 'noPropertyLine',
      title: 'Draw your property line',
      detail: 'Draw it on the club map. Members see it in the app, and map packs need it.',
      action: 'drawPropertyLine',
    });
  });
});

describe('needsYou', () => {
  describe('billing', () => {
    it('asks to start the trial when the club never checked out', () => {
      expect(needsYou(settled({ subscription: null }))[0]).toMatchObject({
        kind: 'noSubscription',
        title: 'Start the free trial',
        action: 'billing',
      });
    });

    it('flags a payment that is past due with when club features close', () => {
      const paidThrough = NOW - 2 * DAY_MS;
      const [item] = needsYou(
        settled({
          subscription: subscription({ status: 'past_due', paidThrough: iso(paidThrough) }),
        }),
      );
      expect(item).toEqual({
        id: 'paymentProblem',
        kind: 'paymentProblem',
        title: 'Payment overdue',
        detail: `Club features close in ${ENTITLEMENT_GRACE_DAYS - 2} days unless it goes through.`,
        action: 'billing',
      });
    });

    it('drops the closing date once the grace period is over, or with no paid-through date', () => {
      const long = subscription({ status: 'unpaid', paidThrough: iso(NOW - 60 * DAY_MS) });
      const [unpaid] = needsYou(settled({ subscription: long }));
      expect(unpaid).toMatchObject({ kind: 'paymentProblem', title: 'Unpaid' });
      expect(unpaid).not.toHaveProperty('detail');
      const { paidThrough: _, ...noDate } = subscription({ status: 'incomplete' });
      expect(needsYou(settled({ subscription: noDate }))[0]).toMatchObject({
        title: 'Payment not finished',
      });
    });
  });
});

describe('needsYou', () => {
  describe('billing', () => {
    it('says when the subscription has ended or is paused', () => {
      expect(kinds(settled({ subscription: subscription({ status: 'canceled' }) }))).toEqual([
        'subscriptionEnded',
      ]);
      expect(
        kinds(settled({ subscription: subscription({ status: 'incomplete_expired' }) })),
      ).toEqual(['subscriptionEnded']);
      expect(kinds(settled({ subscription: subscription({ status: 'paused' }) }))).toEqual([
        'subscriptionPaused',
      ]);
    });

    it('warns when the trial ends within the window, not before', () => {
      const window = NEEDS_YOU_WINDOW_DAYS.trialEnding * DAY_MS;
      const ending = subscription({ status: 'trialing', paidThrough: iso(NOW + 2 * DAY_MS) });
      expect(needsYou(settled({ subscription: ending }))[0]).toMatchObject({
        kind: 'trialEnding',
        title: 'The free trial ends in 2 days',
      });
      const edge = subscription({ status: 'trialing', paidThrough: iso(NOW + window) });
      expect(kinds(settled({ subscription: edge }))).toEqual(['trialEnding']);
      const early = subscription({ status: 'trialing', paidThrough: iso(NOW + window + 1) });
      expect(kinds(settled({ subscription: early }))).toEqual([]);
    });

    it('says a subscription set not to renew will end', () => {
      const ending = subscription({ cancelAtPeriodEnd: true, paidThrough: iso(NOW + 9 * DAY_MS) });
      expect(needsYou(settled({ subscription: ending }))[0]).toMatchObject({
        kind: 'subscriptionEnding',
        title: 'The subscription ends in 9 days',
      });
    });

    it('ignores a paid-through date in the past or unreadable on an active plan', () => {
      for (const paidThrough of [iso(NOW - DAY_MS), 'not a date']) {
        expect(kinds(settled({ subscription: subscription({ paidThrough }) }))).toEqual([]);
      }
    });
  });
});

describe('needsYou', () => {
  describe('map packs', () => {
    it('asks for a pack once there is a property line and none is built or building', () => {
      expect(kinds(settled({ mapPacks: [] }))).toEqual(['noMapPack']);
      expect(kinds(settled({ mapPacks: [failedPack('f1')] }))).toEqual(['noMapPack']);
      const building = { ...packBase, id: 'b1', status: 'building', expiresAt: iso(NOW) };
      expect(kinds(settled({ mapPacks: [building as MapPack] }))).toEqual([]);
    });

    it("flags a basemap whose newest build failed, with the builder's reason", () => {
      const later = { createdAt: iso(NOW - DAY_MS) };
      const items = needsYou(
        settled({
          mapPacks: [readyPack('p1'), failedPack('f1', { source: 'usgs-imagery', ...later })],
        }),
      );
      expect(items).toEqual([
        {
          id: 'mapPackFailed:f1',
          kind: 'mapPackFailed',
          title: 'A map pack did not build',
          detail: 'Tiles timed out',
          action: 'mapPacks',
        },
      ]);
    });

    it('forgets a failure once a later build of the same basemap is ready', () => {
      const mapPacks = [failedPack('f1'), readyPack('p2', { createdAt: iso(NOW - DAY_MS) })];
      expect(kinds(settled({ mapPacks }))).toEqual([]);
    });
  });
});
