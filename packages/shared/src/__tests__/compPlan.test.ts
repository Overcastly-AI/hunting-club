// A complimentary pilot plan's rules (product order item 9): the days a grant may end on, which
// the grant form offers, are exactly the ones the club API lets through.
import { DAY_MS } from '../time';
import {
  compPaidThrough,
  compPlanDays,
  compPlanRefusal,
  compSubscription,
  COMP_PLAN,
} from '../operator';

const CLUB = '00000000-0000-4000-8000-000000000001';
const NOW = Date.parse('2026-12-12T15:30:00.000Z');
const nextDay = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);

describe('compPlanDays', () => {
  it('offers today to the last day within the limit, and the club API takes both ends', () => {
    const { min, max } = compPlanDays(NOW);
    expect(min).toBe('2026-12-12');
    expect(compPlanRefusal(null, compPaidThrough(min), NOW)).toBeUndefined();
    expect(compPlanRefusal(null, compPaidThrough(max), NOW)).toBeUndefined();
    expect(compPlanRefusal(null, compPaidThrough(nextDay(min, -1)), NOW)?.code).toBe('invalid');
    expect(compPlanRefusal(null, compPaidThrough(nextDay(max, 1)), NOW)?.code).toBe('invalid');
  });

  it('holds at midnight UTC too', () => {
    const midnight = Date.parse('2026-12-12T00:00:00.000Z');
    const { max } = compPlanDays(midnight);
    expect(compPlanRefusal(null, compPaidThrough(max), midnight)).toBeUndefined();
    expect(Date.parse(compPaidThrough(max)) - midnight).toBeLessThanOrEqual(
      COMP_PLAN.maxDays * DAY_MS,
    );
  });
});

describe('compPlanRefusal', () => {
  const until = compPaidThrough('2027-03-31');
  it('never replaces a paying or trialing Stripe plan', () => {
    for (const status of ['active', 'trialing', 'past_due'] as const)
      expect(compPlanRefusal({ status }, until, NOW)?.code).toBe('conflict');
  });

  it('moves a pilot plan, and follows a lapsed Stripe plan', () => {
    expect(compPlanRefusal({ status: 'active', source: 'comp' }, until, NOW)).toBeUndefined();
    expect(compPlanRefusal({ status: 'canceled' }, until, NOW)).toBeUndefined();
  });

  it('makes the club plan, active, with no Stripe ids', () => {
    const at = new Date(NOW).toISOString();
    expect(compSubscription(CLUB, until, at, at)).toEqual({
      clubId: CLUB,
      planId: 'club_standard',
      status: 'active',
      paidThrough: until,
      source: 'comp',
      createdAt: at,
      updatedAt: at,
    });
  });
});
