/**
 * Stripe, behind two narrow interfaces so handlers are testable without network:
 * - `StripeApi`: the four Stripe calls we make (production: `stripeApi(new Stripe(key))`).
 * - mapping from a Stripe subscription to `StripeEventApply` (club-data's input).
 * Research and event choices: docs/research/stripe-and-auth.md §2–§4.
 */
import type Stripe from 'stripe';
import type { ThinEvent } from './stripeWebhook';
import {
  BILLING_INTERVALS,
  type BillingInterval,
  CHECKOUT_AGREEMENT,
  checkoutSubmitMessage,
  CLUB_PRICING,
  sentenceMarkdown,
  STRIPE_CANCEL_REASONS,
  SubscriptionStatusSchema,
  type StripeEventApply,
  type StripePayment,
  type StripePrices,
  StripePricesSchema,
} from '@huntclub/shared';

/**
 * Metadata keys we put on Checkout Sessions and Subscriptions. The webhook reads back only
 * the club id: the plan comes from the subscription's price (planForPrice), because a plan
 * changed in the customer portal changes the price, never our metadata. `source` (where the
 * Checkout was started from, checkoutSource) and `interval` are for Stripe's own reports. Never
 * an email or a user id.
 */
export const STRIPE_METADATA = {
  clubId: 'club_id',
  planId: 'plan_id',
  source: 'source',
  interval: 'interval',
} as const;

export interface StripeApi {
  retrieveSubscription(id: string): Promise<Stripe.Subscription>;
  retrieveCheckoutSession(id: string): Promise<Stripe.Checkout.Session>;
  retrieveInvoice(id: string): Promise<Stripe.Invoice>;
  /** The subscription's paid invoices (the backfill's first payment). */
  listPaidInvoices(subscriptionId: string): Promise<Stripe.Invoice[]>;
  createCheckoutSession(
    params: Stripe.Checkout.SessionCreateParams,
  ): Promise<Stripe.Checkout.Session>;
  createPortalSession(
    params: Stripe.BillingPortal.SessionCreateParams,
  ): Promise<Stripe.BillingPortal.Session>;
}

export function stripeApi(stripe: Stripe): StripeApi {
  return {
    retrieveSubscription: (id) => stripe.subscriptions.retrieve(id),
    retrieveCheckoutSession: (id) => stripe.checkout.sessions.retrieve(id),
    retrieveInvoice: (id) => stripe.invoices.retrieve(id),
    listPaidInvoices: (subscription) =>
      stripe.invoices
        .list({ subscription, status: 'paid', limit: 100 })
        .autoPagingToArray({ limit: MAX_LISTED_INVOICES }),
    createCheckoutSession: (params) => stripe.checkout.sessions.create(params),
    createPortalSession: (params) => stripe.billingPortal.sessions.create(params),
  };
}

/** The most paid invoices the backfill reads for one subscription (a few in dev). */
const MAX_LISTED_INVOICES = 1000;

const idOf = (ref: string | { id: string } | null | undefined) =>
  ref == null ? undefined : typeof ref === 'string' ? ref : ref.id;

/** Stripe's seconds as an ISO timestamp; none for null or absent. */
const isoOf = (seconds: number | null | undefined) =>
  seconds == null ? undefined : new Date(seconds * 1000).toISOString();

/**
 * The payment an invoice event reports, or none: a paid invoice counts only when money was taken
 * (a trial's $0 invoice is no payment). `reportedAt`: when Stripe reported a failed try (the
 * invoice keeps no time for it).
 */
export function paymentOf(
  invoice: Stripe.Invoice,
  outcome: StripePayment['outcome'],
  reportedAt: string,
): StripePayment | undefined {
  if (outcome === 'paid' && !(invoice.amount_paid > 0)) return undefined;
  const at =
    outcome === 'paid'
      ? (isoOf(invoice.status_transitions?.paid_at) ?? isoOf(invoice.created) ?? reportedAt)
      : reportedAt;
  return {
    invoiceId: invoice.id,
    outcome,
    at,
    renewal: invoice.billing_reason === 'subscription_cycle',
    attempt: invoice.attempt_count ?? 0,
  };
}

/** What a thin event is about: its subscription, and the payment it reports, if any. */
export interface EventTarget {
  subscriptionId: string;
  payment?: StripePayment;
}
/** An event's target before we know it has a subscription. */
type Resolved = Omit<EventTarget, 'subscriptionId'> & { subscriptionId: string | undefined };

const ofSubscription = (id: string): Promise<Resolved> => Promise.resolve({ subscriptionId: id });
const ofInvoice =
  (outcome: StripePayment['outcome']) =>
  async (api: StripeApi, id: string, reportedAt: string): Promise<Resolved> => {
    const invoice = await api.retrieveInvoice(id);
    const payment = paymentOf(invoice, outcome, reportedAt);
    return {
      subscriptionId: idOf(invoice.parent?.subscription_details?.subscription),
      ...(payment ? { payment } : {}),
    };
  };

/** Thin event types we act on, and how each leads to a subscription id (and a payment). */
const SUBSCRIPTION_EVENTS: Record<
  string,
  (api: StripeApi, objectId: string, reportedAt: string) => Promise<Resolved>
> = {
  'v1.checkout.session.completed': async (api, id) => ({
    subscriptionId: idOf((await api.retrieveCheckoutSession(id)).subscription),
  }),
  'v1.customer.subscription.created': (_api, id) => ofSubscription(id),
  'v1.customer.subscription.updated': (_api, id) => ofSubscription(id),
  'v1.customer.subscription.deleted': (_api, id) => ofSubscription(id),
  'v1.customer.subscription.paused': (_api, id) => ofSubscription(id),
  'v1.customer.subscription.resumed': (_api, id) => ofSubscription(id),
  'v1.invoice.paid': ofInvoice('paid'),
  'v1.invoice.payment_failed': ofInvoice('failed'),
};
export const HANDLED_EVENT_TYPES = Object.keys(SUBSCRIPTION_EVENTS);

/** When Stripe made the event (ISO), or now where it says nothing usable. */
const reportedAtOf = (created: string | undefined) => {
  const at = created === undefined ? NaN : Date.parse(created);
  return new Date(Number.isNaN(at) ? Date.now() : at).toISOString();
};

/** The subscription a thin event is about (and its payment), or undefined for events we ignore. */
export async function eventTarget(
  api: StripeApi,
  event: Pick<ThinEvent, 'type' | 'related_object' | 'created'>,
): Promise<EventTarget | undefined> {
  const resolve = SUBSCRIPTION_EVENTS[event.type];
  const objectId = event.related_object?.id;
  if (!resolve || !objectId) return undefined;
  const { subscriptionId, ...rest } = await resolve(api, objectId, reportedAtOf(event.created));
  return subscriptionId ? { subscriptionId, ...rest } : undefined;
}

/** The club API's and webhook's Stripe Price config (STRIPE_PRICES env var, JSON). */
export const parseStripePrices = (json: string): StripePrices =>
  StripePricesSchema.parse(JSON.parse(json));

/** The plan and billing interval a Stripe Price id is configured for, or undefined. */
export function planForPrice(
  prices: StripePrices,
  priceId: string | undefined,
): { planId: string; interval: BillingInterval } | undefined {
  if (!priceId) return undefined;
  for (const [planId, byInterval] of Object.entries(prices)) {
    const interval = BILLING_INTERVALS.find((i) => byInterval[i] === priceId);
    if (interval) return { planId, interval };
  }
  return undefined;
}

/**
 * Why a subscription is not synced:
 * - `not_ours`: no club metadata (not a club subscription).
 * - `unknown_price`: its price is in no plan's config, so it grants no plan; the club keeps
 *   its previous state.
 */
export type SubscriptionSkip = 'not_ours' | 'unknown_price';

/** Stripe's cancellation reason, where it is one we know. */
const cancelReasonOf = (sub: Stripe.Subscription) => {
  const reason = sub.cancellation_details?.reason;
  return STRIPE_CANCEL_REASONS.find((known) => known === reason);
};

/**
 * The subscription's current state as club-data input (minus the event id and payment), or why
 * it is skipped. The plan and interval come from the price (CheckoutConfig.prices), not metadata.
 * "Paid through" is the latest item period end (since API 2025-03-31.basil), or the trial
 * end while trialing. The lifecycle times (trial, cancel) are Stripe's own.
 */
export function subscriptionState(
  sub: Stripe.Subscription,
  prices: StripePrices,
): Omit<StripeEventApply, 'eventId' | 'payment'> | SubscriptionSkip {
  const clubId = sub.metadata[STRIPE_METADATA.clubId];
  const customer = idOf(sub.customer);
  if (!clubId || !customer) return 'not_ours';
  const plan = planForPrice(prices, sub.items.data[0]?.price?.id);
  if (!plan) return 'unknown_price';
  const periodEnds = sub.items.data.map((item) => item.current_period_end);
  const paidThrough =
    sub.status === 'trialing' && sub.trial_end ? sub.trial_end : Math.max(0, ...periodEnds);
  return {
    clubId,
    planId: plan.planId,
    interval: plan.interval,
    stripeCustomerId: customer,
    stripeSubscriptionId: sub.id,
    status: SubscriptionStatusSchema.parse(sub.status),
    ...(paidThrough > 0 ? { paidThrough: new Date(paidThrough * 1000).toISOString() } : {}),
    // The portal cancels at period end with cancel_at (API 2025+) or the older flag.
    cancelAtPeriodEnd: sub.cancel_at_period_end === true || sub.cancel_at != null,
    // A test-mode subscription marks the club internal (left out of metrics).
    livemode: sub.livemode,
    trialStartedAt: isoOf(sub.trial_start),
    trialEndsAt: isoOf(sub.trial_end),
    canceledAt: isoOf(sub.canceled_at),
    cancelReason: cancelReasonOf(sub),
  };
}

export interface CheckoutConfig {
  /** Stripe Price id per plan and billing interval (test mode in dev). */
  prices: StripePrices;
  successUrl: string;
  cancelUrl: string;
  /** Where Stripe's customer portal sends the admin back to (the Billing page). */
  portalReturnUrl: string;
}

/** Stripe's customer portal for a club's Stripe customer (change plan, card, or cancel). */
export async function createBillingPortal(
  api: StripeApi,
  input: { customerId: string; returnUrl: string },
): Promise<string> {
  const session = await api.createPortalSession({
    customer: input.customerId,
    return_url: input.returnUrl,
  });
  return session.url;
}

/**
 * Hosted Checkout for a club's subscription, on either interval; the club id rides along as
 * metadata. It starts with the free trial (CLUB_PRICING.trialDays) only when `trial` says so:
 * the club API's claim (club-data claimTrial), once per club and per creating account. Before
 * payment Stripe shows the renewal and refund line above its button and requires the Terms
 * checkbox (M4; Stripe shows the checkbox once the Terms URL is set in the Dashboard's public
 * details).
 */
export async function createCheckout(
  api: StripeApi,
  input: {
    clubId: string;
    planId: string;
    priceId: string;
    config: CheckoutConfig;
    /** The club's existing Stripe customer, if it subscribed before. */
    customerId?: string;
    /** Whether this Checkout starts with the free trial (claimed for it). */
    trial: boolean;
    /** The billing interval of `priceId`: the renewal line names its price and cycle. */
    interval: BillingInterval;
    /** Where it was started from, as checkoutSource keeps it. */
    source: string;
  },
): Promise<{ url: string; id: string; livemode: boolean }> {
  const metadata = {
    [STRIPE_METADATA.clubId]: input.clubId,
    [STRIPE_METADATA.planId]: input.planId,
    [STRIPE_METADATA.source]: input.source,
    [STRIPE_METADATA.interval]: input.interval,
  };
  const session = await api.createCheckoutSession({
    mode: 'subscription',
    line_items: [{ price: input.priceId, quantity: 1 }],
    client_reference_id: input.clubId,
    ...(input.customerId ? { customer: input.customerId } : {}),
    metadata,
    subscription_data: {
      metadata,
      ...(input.trial ? { trial_period_days: CLUB_PRICING.trialDays } : {}),
    },
    success_url: input.config.successUrl,
    cancel_url: input.config.cancelUrl,
    consent_collection: { terms_of_service: 'required' },
    custom_text: {
      submit: { message: checkoutSubmitMessage(input.interval, input.trial) },
      terms_of_service_acceptance: { message: sentenceMarkdown(CHECKOUT_AGREEMENT) },
    },
  });
  if (!session.url) throw new Error('Stripe returned a Checkout Session without a url');
  return { url: session.url, id: session.id, livemode: session.livemode };
}
