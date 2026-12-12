// The billing backfill (billingBackfill.ts) on DynamoDB Local, over a fake Stripe in test mode:
// clubs synced before the lifecycle fields get them and their past billing events, once, however
// often it runs; a later renewal then counts as one.
import { SERVICE } from '@huntclub/club-data';
import { World } from '@huntclub/club-data/testing';
import { SERVICE_EVENT_NAMES } from '@huntclub/shared/productEvents';
import type Stripe from 'stripe';
import { STRIPE_METADATA } from '../billing';
import { backfillClubBilling, backfillEventId } from '../billingBackfill';
import {
  fakeStripeApi,
  TEST_STRIPE_PRICES,
  testInvoice,
  testItems,
  testSubscription,
} from '../testing/stripe';

const seconds = (iso: string) => Date.parse(iso) / 1000;
const TRIAL_START = '2026-10-01T08:00:00.000Z';
const FIRST_PAID = '2026-10-15T08:00:00.000Z';
const RENEWED = '2026-11-15T08:00:00.000Z';
const DAYS = [TRIAL_START, FIRST_PAID, RENEWED].map((t) => t.slice(0, 10));

let w: World;
const subscriptions = new Map<string, Stripe.Subscription>();
const invoices = new Map<string, Stripe.Invoice>();
const stripe = fakeStripeApi(subscriptions, invoices);
const backfill = (clubId: string) =>
  backfillClubBilling({ data: w.data, stripe, prices: TEST_STRIPE_PRICES }, clubId);

/** The club's billing events (every day the history touches). */
async function billingEvents(clubId: string) {
  const rows = (await Promise.all(DAYS.map((day) => w.eventsOn(day)))).flat();
  return rows
    .filter((row) => row.clubId === clubId && SERVICE_EVENT_NAMES.includes(row.event))
    .map((row) => row.event as string)
    .sort();
}

/** A club synced before the lifecycle fields, and its Stripe test-mode history. */
async function legacyClub(name: string) {
  const clubId = await w.createClub(name, `${name}-admin`);
  const id = `sub_${clubId}`;
  subscriptions.set(
    id,
    testSubscription(id, clubId, {
      livemode: false,
      trial_start: seconds(TRIAL_START),
      trial_end: seconds(FIRST_PAID),
    }),
  );
  const paidAt = (iso: string) => ({ status_transitions: { paid_at: seconds(iso) } });
  invoices.set(`in_trial_${clubId}`, testInvoice(`in_trial_${clubId}`, id, { amount_paid: 0 }));
  // Listed newest first, as Stripe lists them.
  invoices.set(`in_renew_${clubId}`, testInvoice(`in_renew_${clubId}`, id, paidAt(RENEWED)));
  invoices.set(`in_first_${clubId}`, testInvoice(`in_first_${clubId}`, id, paidAt(FIRST_PAID)));
  return clubId;
}

beforeEach(async () => {
  w = await World.create();
});
afterEach(() => w.destroy());

it('fills the two test clubs’ fields and past events, and is safe to run twice', async () => {
  const clubs = [await legacyClub('oak'), await legacyClub('pine')];
  for (const clubId of clubs) expect(await backfill(clubId)).toBe('applied');
  for (const clubId of clubs) expect(await backfill(clubId)).toBe('duplicate');
  for (const clubId of clubs) {
    expect(await w.data.getSubscription(SERVICE, clubId)).toMatchObject({
      trialStartedAt: TRIAL_START,
      trialEndsAt: FIRST_PAID,
      firstPaidAt: FIRST_PAID,
      livemode: false,
    });
    // The first payment is the activation; the backfill never counts a renewal.
    expect(await billingEvents(clubId)).toEqual(['subscription_activated', 'trial_started']);
    expect(await w.data.getStripeEvent(SERVICE, backfillEventId(`sub_${clubId}`))).toBeDefined();
  }
});

it('a webhook event after the backfill adds nothing it already counted', async () => {
  const clubId = await legacyClub('oak');
  await backfill(clubId);
  const id = `sub_${clubId}`;
  await w.data.applyStripeEvent(SERVICE, {
    ...w.stripeSync(clubId),
    trialStartedAt: TRIAL_START,
    payment: {
      invoiceId: `in_renew_${clubId}`,
      outcome: 'paid',
      at: RENEWED,
      renewal: true,
      attempt: 1,
    },
    stripeSubscriptionId: id,
  });
  expect(await billingEvents(clubId)).toEqual([
    'subscription_activated',
    'subscription_renewed',
    'trial_started',
  ]);
});

it('leaves alone a club with no subscription, and one whose Stripe subscription is not ours', async () => {
  const fresh = await w.provisionClub('fresh', 'fay');
  expect(await backfill(fresh)).toBe('no_subscription');
  const clubId = await w.createClub('odd', 'otto');
  const id = `sub_${clubId}`;
  subscriptions.set(id, testSubscription(id, clubId, { items: testItems('price_unknown') }));
  expect(await backfill(clubId)).toBe('unknown_price');
  subscriptions.set(
    id,
    testSubscription(id, clubId, { metadata: { [STRIPE_METADATA.planId]: 'x' } }),
  );
  expect(await backfill(clubId)).toBe('not_ours');
  expect(await billingEvents(clubId)).toEqual([]);
});

it('a subscription never paid with money: its trial only', async () => {
  const clubId = await w.createClub('trial', 'tia');
  const id = `sub_${clubId}`;
  subscriptions.set(
    id,
    testSubscription(id, clubId, { status: 'trialing', trial_start: seconds(TRIAL_START) }),
  );
  expect(await backfill(clubId)).toBe('applied');
  expect(await billingEvents(clubId)).toEqual(['trial_started']);
  expect((await w.data.getSubscription(SERVICE, clubId))?.firstPaidAt).toBeUndefined();
});

it('makes a valid event id from any subscription id', () => {
  expect(backfillEventId('sub_1AbC')).toBe('evt_backfill_sub_1AbC');
  expect(backfillEventId('sub-1.x')).toBe('evt_backfill_sub_1_x');
});
