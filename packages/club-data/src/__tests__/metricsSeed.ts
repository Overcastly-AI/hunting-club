// The metrics snapshot's seed (product order item 6, docs/METRICS.md): three fake live clubs with
// known actions (Alder, Birch, Cedar), a Stripe test-mode club (Dogwood) and an internal one (Elm,
// on the internal-accounts list), written as the stored items their writers make (productEvents.ts,
// siteForms.ts, the billing item). Its hand count is metricsExpected.ts; metricsSuite.ts checks it.
//
// The job runs on Sunday 2026-12-13 at 06:17 UTC: its day is Saturday 2026-12-12 and its week
// Sunday 2026-12-06 to that day. Windows at the end of that day: 7 days from 12-06, 28 days from
// 11-15, retention week 0 is 11-08 to 11-14, paid month 1 / 3 / 12 cohorts first paid in
// [10-14, 11-13), [08-15, 09-14) and [2025-11-18, 2025-12-18).
import { CLUB_STANDARD_PLAN_ID } from '@huntclub/shared';
import {
  PRODUCT_EVENT_SCHEMAS,
  type ProductEventExtras,
  type ProductEventName,
} from '@huntclub/shared/productEvents';
import { utcDay } from '@huntclub/shared/siteAnalytics';
import { gsi1Keys, keys } from '../items';
import { hashOf } from '../productEvents';
import { keyHash } from '../siteForms';

/** The userHash key the seed's events were made with. */
export const SEED_KEY = new Uint8Array(32).fill(5);
export const NOW = new Date('2026-12-13T06:17:00.000Z');

export const CLUBS = {
  alder: '1a000000-0000-4000-8000-000000000001',
  birch: '1b000000-0000-4000-8000-000000000002',
  cedar: '1c000000-0000-4000-8000-000000000003',
  dogwood: '1d000000-0000-4000-8000-000000000004',
  elm: '1e000000-0000-4000-8000-000000000005',
} as const;
type Club = keyof typeof CLUBS;

/** The internal-accounts list: Elm, its creator's sub, and the owner's own (fake) address. */
export const INTERNAL = new Set([CLUBS.elm, 'elm-1', 'owner@example.com']);
/** An operator's sub (its one active day in Alder never counts). */
export const OPERATOR = 'operator-1';

interface Who {
  club?: Club;
  /** The account's sub; none: the service (a billing event). */
  user?: string;
  internal?: boolean;
  livemode?: boolean;
}

/** One event item as productEvents.ts stores it (its schema checks the fields). */
function event<E extends ProductEventName>(
  name: E,
  ts: string,
  who: Who,
  extras: ProductEventExtras<E>,
) {
  const clubId = who.club && CLUBS[who.club];
  const userHash = who.user === undefined ? undefined : hashOf(SEED_KEY, who.user);
  const record = PRODUCT_EVENT_SCHEMAS[name].parse({
    ts,
    event: name,
    ...(clubId ? { clubId } : {}),
    ...(userHash ? { userHash } : {}),
    internal: who.internal ?? false,
    ...(who.livemode === undefined ? {} : { livemode: who.livemode }),
    ...extras,
  });
  const scope = `${clubId ?? 'account'}#${ts}`;
  return {
    ...record,
    ...keys.productEvent(utcDay(new Date(ts)), name, scope, userHash ?? 'service'),
  };
}

const joined = (club: Club, user: string, ts: string, who: Who = {}) =>
  event('member_joined', ts, { club, user, ...who }, { via: 'invite', role: 'member' });
const active = (club: Club, user: string, ts: string, who: Who = {}) =>
  event('club_active_day', ts, { club, user, ...who }, {});
const first = (
  name: 'property_saved' | 'stand_created',
  club: Club,
  user: string,
  ts: string,
  who: Who = {},
) => event(name, ts, { club, user, ...who }, {});
const billing = (
  name: 'trial_started' | 'subscription_activated' | 'subscription_canceled',
  club: Club,
  ts: string,
  interval: 'year' | 'month',
  who: Who = {},
) => event(name, ts, { club, livemode: true, ...who }, { interval });

/** The club's billing item (repository/billing.ts ClubBilling), as the webhook or a grant left it. */
const billingItem = (club: Club, fields: Record<string, unknown>) => ({
  ...keys.subscription(CLUBS[club]),
  clubId: CLUBS[club],
  planId: CLUB_STANDARD_PLAN_ID,
  createdAt: '2025-11-18T12:10:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...fields,
});

const waitlist = (email: string, createdAt: string) => ({
  ...keys.waitlistSignup(keyHash(email)),
  ...gsi1Keys.siteFormEntry('waitlist', createdAt, keyHash(email)),
  email,
  consent: true,
  createdAt,
});

const PILOT_UNTIL = '2027-06-30T23:59:59.999Z';

/** Every stored item of the seed. */
export const SEED = [
  // Alder: live, paid yearly since 2025-12-02, then a pilot plan from 2026-11-02 (open).
  event('account_created', '2025-11-18T12:00:00.000Z', { user: 'alder-1' }, {}),
  event('club_created', '2025-11-18T12:05:00.000Z', { club: 'alder', user: 'alder-1' }, {}),
  billing('trial_started', 'alder', '2025-11-18T12:10:00.000Z', 'year'),
  active('alder', 'alder-1', '2025-11-18T12:20:00.000Z'),
  first('property_saved', 'alder', 'alder-1', '2025-11-19T09:00:00.000Z'),
  first('stand_created', 'alder', 'alder-1', '2025-11-19T09:30:00.000Z'),
  joined('alder', 'alder-2', '2025-11-20T09:00:00.000Z'),
  billing('subscription_activated', 'alder', '2025-12-02T12:15:00.000Z', 'year'),
  billing('subscription_canceled', 'alder', '2026-11-01T10:00:00.000Z', 'year'),
  event('comp_granted', '2026-11-02T10:00:00.000Z', { club: 'alder' }, { until: PILOT_UNTIL }),
  joined('alder', 'alder-3', '2026-11-12T09:00:00.000Z'),
  active('alder', 'alder-3', '2026-11-20T09:00:00.000Z'),
  active('alder', 'alder-1', '2026-12-12T08:00:00.000Z'),
  // An operator looking in: an internal account's day never counts as a member's.
  active('alder', OPERATOR, '2026-12-12T09:00:00.000Z', { internal: true }),
  billingItem('alder', {
    status: 'active',
    source: 'comp',
    paidThrough: PILOT_UNTIL,
    compGrantedAt: '2026-11-02T10:00:00.000Z',
    stripeCustomerId: 'cus_alder',
    stripeSubscriptionIds: ['sub_alder'],
  }),

  // Birch: live, trial from 11-20 paid on its last day (yearly), set up on 12-12.
  event('account_created', '2026-11-20T10:00:00.000Z', { user: 'birch-1' }, {}),
  event('club_created', '2026-11-20T10:05:00.000Z', { club: 'birch', user: 'birch-1' }, {}),
  billing('trial_started', 'birch', '2026-11-20T10:10:00.000Z', 'year'),
  active('birch', 'birch-1', '2026-11-20T10:30:00.000Z'),
  billing('subscription_activated', 'birch', '2026-12-04T10:20:00.000Z', 'year'),
  first('property_saved', 'birch', 'birch-1', '2026-12-08T15:00:00.000Z', { livemode: true }),
  first('stand_created', 'birch', 'birch-1', '2026-12-10T15:00:00.000Z', { livemode: true }),
  joined('birch', 'birch-2', '2026-12-12T08:00:00.000Z', { livemode: true }),
  active('birch', 'birch-1', '2026-12-12T08:30:00.000Z', { livemode: true }),
  active('birch', 'birch-2', '2026-12-12T08:40:00.000Z', { livemode: true }),
  billingItem('birch', {
    status: 'active',
    interval: 'year',
    livemode: true,
    stripeCustomerId: 'cus_birch',
    stripeSubscriptionId: 'sub_birch',
    trialStartedAt: '2026-11-20T10:10:00.000Z',
    trialEndsAt: '2026-12-04T10:10:00.000Z',
    firstPaidAt: '2026-12-04T10:20:00.000Z',
  }),

  // Cedar: live, made 11-09, a pilot plan 11-10 to 11-20, a trial from 11-22, paid 12-06.
  event('account_created', '2026-11-09T07:55:00.000Z', { user: 'cedar-1' }, {}),
  event('club_created', '2026-11-09T08:00:00.000Z', { club: 'cedar', user: 'cedar-1' }, {}),
  first('property_saved', 'cedar', 'cedar-1', '2026-11-09T08:10:00.000Z'),
  first('stand_created', 'cedar', 'cedar-1', '2026-11-09T08:20:00.000Z'),
  active('cedar', 'cedar-1', '2026-11-09T08:30:00.000Z'),
  joined('cedar', 'cedar-2', '2026-11-10T09:00:00.000Z'),
  event(
    'comp_granted',
    '2026-11-10T12:00:00.000Z',
    { club: 'cedar' },
    {
      until: '2026-11-20T23:59:59.999Z',
    },
  ),
  joined('cedar', 'cedar-3', '2026-11-11T09:00:00.000Z'),
  event(
    'comp_ended',
    '2026-11-20T23:59:59.999Z',
    { club: 'cedar' },
    {
      until: '2026-11-20T23:59:59.999Z',
    },
  ),
  billing('trial_started', 'cedar', '2026-11-22T09:00:00.000Z', 'month'),
  billing('subscription_activated', 'cedar', '2026-12-06T09:05:00.000Z', 'month'),
  active('cedar', 'cedar-1', '2026-12-11T10:00:00.000Z', { livemode: true }),
  active('cedar', 'cedar-2', '2026-12-11T11:00:00.000Z', { livemode: true }),
  billingItem('cedar', {
    status: 'active',
    interval: 'month',
    livemode: true,
    stripeCustomerId: 'cus_cedar',
    stripeSubscriptionId: 'sub_cedar',
    compGrantedAt: '2026-11-10T12:00:00.000Z',
    trialStartedAt: '2026-11-22T09:00:00.000Z',
    trialEndsAt: '2026-12-06T09:00:00.000Z',
    firstPaidAt: '2026-12-06T09:05:00.000Z',
  }),

  // Dogwood: Stripe test mode, made 12-07 by a +uitest account (so its events are internal).
  event('account_created', '2026-12-07T08:00:00.000Z', { user: 'dogwood-1', internal: true }, {}),
  event(
    'club_created',
    '2026-12-07T08:05:00.000Z',
    {
      club: 'dogwood',
      user: 'dogwood-1',
      internal: true,
    },
    {},
  ),
  billing('trial_started', 'dogwood', '2026-12-07T08:10:00.000Z', 'month', {
    internal: true,
    livemode: false,
  }),
  first('property_saved', 'dogwood', 'dogwood-1', '2026-12-07T09:00:00.000Z', {
    internal: true,
    livemode: false,
  }),
  first('stand_created', 'dogwood', 'dogwood-1', '2026-12-08T09:00:00.000Z', {
    internal: true,
    livemode: false,
  }),
  joined('dogwood', 'dogwood-2', '2026-12-08T10:00:00.000Z', { internal: true, livemode: false }),
  active('dogwood', 'dogwood-1', '2026-12-08T11:00:00.000Z', { internal: true, livemode: false }),
  active('dogwood', 'dogwood-2', '2026-12-08T12:00:00.000Z', { internal: true, livemode: false }),
  billingItem('dogwood', {
    status: 'trialing',
    interval: 'month',
    livemode: false,
    stripeCustomerId: 'cus_dogwood',
    stripeSubscriptionId: 'sub_dogwood',
    trialStartedAt: '2026-12-07T08:10:00.000Z',
    trialEndsAt: '2026-12-21T08:10:00.000Z',
  }),

  // Elm: on the internal-accounts list (the club and its creator): counted nowhere.
  event('account_created', '2026-12-08T08:00:00.000Z', { user: 'elm-1', internal: true }, {}),
  event(
    'club_created',
    '2026-12-08T08:05:00.000Z',
    { club: 'elm', user: 'elm-1', internal: true },
    {},
  ),
  billing('trial_started', 'elm', '2026-12-08T08:10:00.000Z', 'month', { internal: true }),
  active('elm', 'elm-1', '2026-12-09T08:00:00.000Z', { internal: true, livemode: true }),
  active('elm', 'elm-2', '2026-12-09T09:00:00.000Z', { internal: true, livemode: true }),
  billingItem('elm', {
    status: 'trialing',
    interval: 'month',
    livemode: true,
    stripeCustomerId: 'cus_elm',
    stripeSubscriptionId: 'sub_elm',
    trialEndsAt: '2026-12-22T08:10:00.000Z',
  }),

  // Accounts with no club yet (a hunter on the free app never has one: these signed in).
  event('account_created', '2026-12-06T00:00:00.000Z', { user: 'hunter-1' }, {}),
  event('account_created', '2026-12-12T05:00:00.000Z', { user: 'hunter-2' }, {}),

  // The beta list: two live sign-ups this week, one earlier, a +uitest one and a listed one.
  waitlist('early@example.com', '2026-12-01T12:00:00.000Z'),
  waitlist('hunter.one@example.com', '2026-12-07T12:00:00.000Z'),
  waitlist('owner@example.com', '2026-12-09T12:00:00.000Z'),
  waitlist('tester+uitest@example.com', '2026-12-10T12:00:00.000Z'),
  waitlist('hunter.two@example.com', '2026-12-12T18:00:00.000Z'),
];
