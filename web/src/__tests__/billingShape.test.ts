// Billing's remembered shape (UI review 2026-12-09, round 4): what it keeps, and that blocked or
// unreadable storage knows no shape (the placeholder then draws the first visit's).
import { DAY_MS, type Subscription } from '@huntclub/shared';
import {
  BILLING_FIRST_VISIT,
  billingShapeOf,
  parseBillingShape,
  rememberBillingShape,
  rememberedBillingShape,
} from '../billingShape';
import { subscriptionLabel } from '../billingStatus';
import { COMP_PLAN } from '../pages/billingCopy';
import { CLUB_SHAPE_CLUB, clubShapeKey } from '../clubShape';
import { sampleData } from '../testing/fakeClubApi';
import { iso } from '../testing/clock';

const PAID = { plan: 'paid', notice: null, offer: null } as const;
const sub = (change: Partial<Subscription>): Subscription => ({
  ...sampleData().subscription!,
  ...change,
});

/** Each kind of club: its subscription, whether a trial is offered, and the shape kept. */
const CLUBS = [
  ['paid', sub({ status: 'active' }), true, PAID],
  [
    'on its trial',
    sub({ status: 'trialing', paidThrough: iso(Date.now() + 10 * DAY_MS) }),
    true,
    { plan: 'trial', notice: null, offer: null },
  ],
  [
    'ending its trial',
    sub({ status: 'trialing', paidThrough: iso(Date.now() + 2 * DAY_MS) }),
    true,
    { plan: 'trial', notice: 'trialEnding', offer: null },
  ],
  [
    'set not to renew',
    sub({ cancelAtPeriodEnd: true }),
    true,
    { plan: 'paid', notice: 'renewalOff', offer: null },
  ],
  [
    'past due',
    sub({ status: 'past_due', paidThrough: iso(Date.now() - 2 * DAY_MS) }),
    true,
    { plan: 'pastDue', notice: 'pastDue', offer: null },
  ],
  [
    'past its grace period',
    sub({ status: 'past_due', paidThrough: iso(Date.now() - 30 * DAY_MS) }),
    true,
    { plan: 'pastDue', notice: 'featuresOff', offer: null },
  ],
  [
    'canceled, its trial used',
    sub({ status: 'canceled' }),
    false,
    { plan: 'lapsed', notice: 'lapsed', offer: 'paid' },
  ],
  ['with none yet', null, true, { plan: 'none', notice: null, offer: 'trial' }],
  [
    'on a pilot plan',
    sub({ source: 'comp', paidThrough: iso(Date.now() + 30 * DAY_MS) }),
    true,
    { plan: 'comp', notice: null, offer: null },
  ],
  [
    'past its pilot plan',
    sub({ source: 'comp', status: 'canceled' }),
    true,
    { plan: 'lapsed', notice: 'lapsed', offer: 'trial' },
  ],
] as const;

describe("Billing's shape: by subscription", () => {
  it.each(CLUBS)('a club %s', (_, subscription, trial, shape) => {
    expect(billingShapeOf(subscription, trial)).toEqual(shape);
  });
});

describe("Billing's shape", () => {
  it('sums a pilot plan up as Complimentary while it runs, then by its status', () => {
    expect(subscriptionLabel(sub({ source: 'comp' }))).toBe(COMP_PLAN.label);
    expect(subscriptionLabel(sub({ source: 'comp', status: 'canceled' }))).toBe('Canceled');
    expect(subscriptionLabel(sub({}))).toBe('Active');
  });

  it("draws a first visit as a kept paid plan's shape", () => {
    expect(BILLING_FIRST_VISIT).toEqual(billingShapeOf(sub({ status: 'active' }), true));
  });

  it("keeps the shape under the club's id and reads the club opened last", () => {
    rememberBillingShape('a', { plan: 'trial', notice: 'trialEnding', offer: null });
    rememberBillingShape('b', { plan: 'none', notice: null, offer: 'trial' });
    expect(localStorage.getItem(CLUB_SHAPE_CLUB)).toBe('b');
    expect(rememberedBillingShape()).toEqual({ plan: 'none', notice: null, offer: 'trial' });
    expect(
      parseBillingShape(JSON.parse(localStorage.getItem(clubShapeKey('billing', 'a'))!)),
    ).toEqual({
      plan: 'trial',
      notice: 'trialEnding',
      offer: null,
    });
  });

  it('knows no shape for anything unreadable, never guessing one', () => {
    for (const value of [null, undefined, '', 'paid', { plan: 'gold' }])
      expect(parseBillingShape(value)).toBeNull();
    expect(rememberedBillingShape()).toBeNull();
    localStorage.setItem(CLUB_SHAPE_CLUB, 'a');
    localStorage.setItem(clubShapeKey('billing', 'a'), '{not json');
    expect(rememberedBillingShape()).toBeNull();
  });

  it('knows no shape and keeps nothing where storage throws', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    expect(rememberedBillingShape()).toBeNull();
    expect(() => rememberBillingShape('a', PAID)).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});
