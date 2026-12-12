// A Stripe test-mode subscription's lifecycle through the webhook on DynamoDB Local (product order
// item 4): a trial, its $0 invoice, the first payment, a renewal, a failed try and the cancel each
// record exactly one billing event, and every delivery replayed (Stripe's at-least-once) adds
// nothing. The steps run in order on one club.
import { SERVICE } from '@huntclub/club-data';
import { World } from '@huntclub/club-data/testing';
import { SERVICE_EVENT_NAMES } from '@huntclub/shared/productEvents';
import type Stripe from 'stripe';
import { STRIPE_METADATA } from '../billing';
import {
  fakeStripeApi,
  testInvoice,
  testSubscription,
  testWebhook,
  webhookDelivery,
} from '../testing/stripe';

const seconds = (iso: string) => Date.parse(iso) / 1000;
const TRIAL_START = '2026-11-01T08:00:00.000Z';
const TRIAL_END = '2026-11-15T08:00:00.000Z';
const RENEWED = '2026-12-15T08:00:00.000Z';
const CANCELED = '2027-01-20T08:00:00.000Z';
/** A failed try is dated when Stripe sent the event: today. */
const TODAY = new Date().toISOString();
const DAYS = [TRIAL_START, TRIAL_END, RENEWED, CANCELED, TODAY].map((t) => t.slice(0, 10));
const SUB = 'sub_lifecycle';

let w: World;
let clubId: string;
let send: ReturnType<typeof testWebhook>['send'];
const subscriptions = new Map<string, Stripe.Subscription>();
const invoices = new Map<string, Stripe.Invoice>();

/** The club's billing events, by name (on every day the lifecycle touches). */
async function billingEvents() {
  const rows = (await Promise.all(DAYS.map((day) => w.eventsOn(day)))).flat();
  return rows
    .filter((row) => row.clubId === clubId && SERVICE_EVENT_NAMES.includes(row.event))
    .map((row) => row.event as string)
    .sort();
}

/** Delivers the event, then delivers it again; answers the first outcome. */
async function deliver(type: string, objectId: string) {
  const delivery = webhookDelivery(type, objectId);
  const first = (await send(delivery)).body.outcome;
  expect((await send(delivery)).body.outcome).toBe('duplicate');
  return first;
}

/** The subscription as Stripe has it now: trialing in test mode, unless told otherwise. */
const stripeHas = (overrides: Record<string, unknown> = {}) =>
  subscriptions.set(
    SUB,
    testSubscription(SUB, clubId, {
      metadata: { [STRIPE_METADATA.clubId]: clubId },
      status: 'trialing',
      livemode: false,
      trial_start: seconds(TRIAL_START),
      trial_end: seconds(TRIAL_END),
      ...overrides,
    }),
  );
/** An invoice of the subscription, paid at `paidAt` unless told otherwise. */
const invoice = (id: string, paidAt: string, more: Record<string, unknown> = {}) =>
  invoices.set(
    id,
    testInvoice(id, SUB, { status_transitions: { paid_at: seconds(paidAt) }, ...more }),
  );

beforeAll(async () => {
  w = await World.create();
  clubId = await w.provisionClub('Lifecycle Camp', 'lu');
  ({ send } = testWebhook(w.data, fakeStripeApi(subscriptions, invoices)));
});
afterAll(() => w.destroy());
beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => undefined));

it('the trial: trial_started once; its $0 invoice is no payment', async () => {
  stripeHas();
  expect(await deliver('v1.customer.subscription.created', SUB)).toBe('applied');
  invoice('in_trial', TRIAL_START, { amount_paid: 0, billing_reason: 'subscription_create' });
  await deliver('v1.invoice.paid', 'in_trial');
  expect(await billingEvents()).toEqual(['trial_started']);
});

it('the first payment, a renewal and a failed try: one event each', async () => {
  stripeHas({ status: 'active' });
  invoice('in_first', TRIAL_END);
  await deliver('v1.invoice.paid', 'in_first');
  invoice('in_renew', RENEWED);
  await deliver('v1.invoice.paid', 'in_renew');
  invoice('in_fail', RENEWED, { status: 'open', attempt_count: 1 });
  await deliver('v1.invoice.payment_failed', 'in_fail');
  expect(await billingEvents()).toEqual([
    'payment_failed',
    'subscription_activated',
    'subscription_renewed',
    'trial_started',
  ]);
});

it('the cancel: one event from two Stripe events, and every field kept', async () => {
  const reason = { reason: 'cancellation_requested' };
  stripeHas({ status: 'canceled', canceled_at: seconds(CANCELED), cancellation_details: reason });
  await deliver('v1.customer.subscription.updated', SUB);
  await deliver('v1.customer.subscription.deleted', SUB);
  expect((await billingEvents()).filter((e) => e === 'subscription_canceled')).toHaveLength(1);
  expect(await w.data.getSubscription(SERVICE, clubId)).toMatchObject({
    status: 'canceled',
    livemode: false,
    interval: 'year',
    trialStartedAt: TRIAL_START,
    trialEndsAt: TRIAL_END,
    firstPaidAt: TRIAL_END,
    canceledAt: CANCELED,
    cancelReason: 'cancellation_requested',
  });
});
