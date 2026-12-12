import { randomUUID } from 'node:crypto';
import { CLUB_STANDARD_PLAN_ID } from '@huntclub/club-data';
import type { StripePrices } from '@huntclub/shared';
import Stripe from 'stripe';
import type { ClubData } from '@huntclub/club-data';
import { type CheckoutConfig, STRIPE_METADATA, type StripeApi } from '../billing';
import { connectStripe } from '../clients';
import { createStripeWebhook } from '../stripeWebhook';
import { urlEvent } from './requests';

/** Stripe Price ids per plan and interval for tests (Checkout and the webhook share them). */
export const TEST_STRIPE_PRICES = {
  [CLUB_STANDARD_PLAN_ID]: { year: 'price_test_year', month: 'price_test_month' },
} as const satisfies StripePrices;

/** A subscription item on a test price (the webhook takes the plan from it). */
export const testSubscriptionItem = (priceId: string, currentPeriodEnd: number) => ({
  current_period_end: currentPeriodEnd,
  price: { id: priceId },
});

/** The period end of test subscriptions (seconds, as Stripe sends it). */
export const TEST_PERIOD_END = Math.floor(Date.parse('2027-08-01T00:00:00Z') / 1000);

/** A subscription's items: one item on `priceId`. */
export const testItems = (priceId: string, periodEnd = TEST_PERIOD_END) => ({
  data: [testSubscriptionItem(priceId, periodEnd)],
});

/**
 * An active yearly club subscription as Stripe returns it, for club `clubId` (customer
 * `cus_<clubId>`). Loose overrides: tests set items as plain objects (testItems), not Stripe's
 * full list type.
 */
export function testSubscription(
  id: string,
  clubId: string,
  overrides: Record<string, unknown> = {},
): Stripe.Subscription {
  return {
    id,
    customer: `cus_${clubId}`,
    status: 'active',
    trial_end: null,
    metadata: { [STRIPE_METADATA.clubId]: clubId, [STRIPE_METADATA.planId]: CLUB_STANDARD_PLAN_ID },
    items: testItems(TEST_STRIPE_PRICES[CLUB_STANDARD_PLAN_ID].year),
    ...overrides,
  } as unknown as Stripe.Subscription;
}

/**
 * A Stripe invoice `id` of subscription `subscriptionId` as Stripe returns it: paid by default
 * (money taken, a new period), with `overrides` (e.g. amount_paid 0 for a trial's invoice).
 */
export function testInvoice(
  id: string,
  subscriptionId: string,
  overrides: Record<string, unknown> = {},
): Stripe.Invoice {
  return {
    id,
    status: 'paid',
    amount_paid: 6000,
    attempt_count: 1,
    billing_reason: 'subscription_cycle',
    created: TEST_PERIOD_END - 400 * 86_400,
    status_transitions: { paid_at: TEST_PERIOD_END - 365 * 86_400 },
    parent: { subscription_details: { subscription: subscriptionId } },
    ...overrides,
  } as unknown as Stripe.Invoice;
}

/** The Checkout Session test Checkouts make (test mode). */
export const TEST_CHECKOUT_SESSION = { id: 'cs_test_1', url: 'https://checkout.stripe.test/s' };

/**
 * A Stripe API with no network: subscriptions come from `subscriptions` (a missing one fails,
 * as Stripe being down would); invoices from `invoices`, else invoice `<id>` (like a Checkout
 * Session `<id>`) belongs to `sub_for_<id>`.
 */
export function fakeStripeApi(
  subscriptions = new Map<string, Stripe.Subscription>(),
  invoices = new Map<string, Stripe.Invoice>(),
) {
  const invoice = (id: string) => invoices.get(id) ?? testInvoice(id, `sub_for_${id}`);
  return {
    retrieveSubscription: jest.fn(async (id: string) => {
      const sub = subscriptions.get(id);
      if (!sub) throw new Error('Stripe unavailable');
      return sub;
    }),
    retrieveCheckoutSession: jest.fn(
      async (id: string) =>
        ({ id, subscription: `sub_for_${id}` }) as unknown as Stripe.Checkout.Session,
    ),
    retrieveInvoice: jest.fn(async (id: string) => invoice(id)),
    listPaidInvoices: jest.fn(async (subscriptionId: string) =>
      [...invoices.values()].filter(
        (i) =>
          i.status === 'paid' && i.parent?.subscription_details?.subscription === subscriptionId,
      ),
    ),
    createCheckoutSession: jest.fn(
      async (_params: Stripe.Checkout.SessionCreateParams) =>
        ({ ...TEST_CHECKOUT_SESSION, livemode: false }) as Stripe.Checkout.Session,
    ),
    createPortalSession: jest.fn(
      async (_params: Stripe.BillingPortal.SessionCreateParams) =>
        ({ url: 'https://billing.stripe.test/p' }) as Stripe.BillingPortal.Session,
    ),
  } satisfies StripeApi;
}

/** The webhook endpoint secret test deliveries are signed with. */
export const TEST_WEBHOOK_SECRET = 'whsec_test_secret';
const signer = new Stripe('sk_test_dummy');

/**
 * A thin event as Stripe would POST it to the webhook, signed by Stripe's own code (no network)
 * with the endpoint secret.
 */
export function webhookDelivery(
  type: string,
  objectId: string,
  opts: { id?: string; secret?: string } = {},
) {
  const payload = JSON.stringify({
    id: opts.id ?? `evt_test_${randomUUID().replaceAll('-', '')}`,
    object: 'v2.core.event',
    type,
    created: new Date().toISOString(),
    livemode: false,
    related_object: { id: objectId, type: 'subscription', url: `/v1/x/${objectId}` },
  });
  const signature = signer.webhooks.generateTestHeaderString({
    payload,
    secret: opts.secret ?? TEST_WEBHOOK_SECRET,
  });
  return urlEvent('POST', '/', { rawBody: payload, headers: { 'stripe-signature': signature } });
}

/** Checkout's config in tests: the test prices and the web app's return URLs. */
export const TEST_CHECKOUT_CONFIG: CheckoutConfig = {
  prices: TEST_STRIPE_PRICES,
  successUrl: 'https://web.test/checkout/done',
  cancelUrl: 'https://web.test/checkout/cancel',
  portalReturnUrl: 'https://web.test/app/#/billing',
};

/**
 * The webhook over `data` and a stand-in Stripe, verifying with Stripe's own code: the handler,
 * and `send`, which answers a delivery's status and parsed body.
 */
export function testWebhook(data: ClubData, stripe: StripeApi) {
  const handler = createStripeWebhook({
    data,
    verify: connectStripe('sk_test_dummy').verifier(TEST_WEBHOOK_SECRET),
    stripe,
    prices: TEST_STRIPE_PRICES,
  });
  const send = async (event: ReturnType<typeof webhookDelivery>) => {
    const res = await handler(event);
    return { status: res.statusCode, body: JSON.parse(res.body) as Record<string, unknown> };
  };
  return { handler, send };
}
