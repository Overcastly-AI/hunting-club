// Stripe behind the StripeApi interface (billing.ts): the SDK adapter, which subscription a
// thin event is about, the price config, and a subscription's state for club-data. No network:
// the Stripe SDK and API are stand-ins. Checkout and the portal: checkout.test.ts; the webhook
// and routes on top: stripeWebhook.test.ts, billingRoutes.test.ts and the DynamoDB Local suites.
import { CLUB_STANDARD_PLAN_ID } from '@huntclub/club-data';
import type Stripe from 'stripe';
import {
  eventTarget,
  HANDLED_EVENT_TYPES,
  parseStripePrices,
  planForPrice,
  STRIPE_METADATA,
  type StripeApi,
  stripeApi,
  subscriptionState,
} from '../billing';
import { fakeStripeApi, TEST_STRIPE_PRICES, testSubscriptionItem } from '../testing/stripe';

describe('stripeApi (the Stripe SDK behind StripeApi)', () => {
  // Only the SDK methods the adapter calls, each answering what it was asked.
  const echo = (resource: string) => jest.fn(async (arg: unknown) => ({ resource, arg }));
  const sdk = {
    subscriptions: { retrieve: echo('subscription') },
    checkout: { sessions: { retrieve: echo('checkout'), create: echo('checkout') } },
    invoices: {
      retrieve: echo('invoice'),
      list: jest.fn((params: unknown) => ({
        autoPagingToArray: async (opts: unknown) => [{ resource: 'invoices', params, opts }],
      })),
    },
    billingPortal: { sessions: { create: echo('portal') } },
  };
  const api = stripeApi(sdk as unknown as Stripe);

  it('reads subscriptions, Checkout Sessions and invoices by id', async () => {
    expect(await api.retrieveSubscription('sub_1')).toEqual({
      resource: 'subscription',
      arg: 'sub_1',
    });
    expect(await api.retrieveCheckoutSession('cs_1')).toEqual({
      resource: 'checkout',
      arg: 'cs_1',
    });
    expect(await api.retrieveInvoice('in_1')).toEqual({ resource: 'invoice', arg: 'in_1' });
  });

  it("lists a subscription's paid invoices, every page", async () => {
    expect(await api.listPaidInvoices('sub_1')).toEqual([
      {
        resource: 'invoices',
        params: { subscription: 'sub_1', status: 'paid', limit: 100 },
        opts: { limit: 1000 },
      },
    ]);
  });

  it('creates Checkout and portal sessions with the params as given', async () => {
    const checkout = { mode: 'subscription' } as const;
    const portal = { customer: 'cus_1', return_url: 'https://web.test/app/#/billing' };
    expect(await api.createCheckoutSession(checkout)).toEqual({
      resource: 'checkout',
      arg: checkout,
    });
    expect(await api.createPortalSession(portal)).toEqual({ resource: 'portal', arg: portal });
    expect(sdk.checkout.sessions.create).toHaveBeenCalledTimes(1);
    expect(sdk.billingPortal.sessions.create).toHaveBeenCalledTimes(1);
  });
});

const related = (id?: string) => ({ ...(id ? { id } : {}), type: 'subscription' });
const eventFor = (type: string, id?: string) => ({ type, related_object: related(id) });
/** The subscription an event leads to (eventTarget's id). */
const subscriptionIdForEvent = async (
  stripe: StripeApi,
  event: Parameters<typeof eventTarget>[1],
) => (await eventTarget(stripe, event))?.subscriptionId;
let api: ReturnType<typeof fakeStripeApi>;
beforeEach(() => {
  api = fakeStripeApi();
});

describe('subscriptionIdForEvent: subscription events and the ones it ignores', () => {
  it.each([
    'v1.customer.subscription.created',
    'v1.customer.subscription.updated',
    'v1.customer.subscription.deleted',
    'v1.customer.subscription.paused',
    'v1.customer.subscription.resumed',
  ])('%s is about its own object, with no Stripe call', async (type) => {
    expect(await subscriptionIdForEvent(api, eventFor(type, 'sub_1'))).toBe('sub_1');
    expect(api.retrieveCheckoutSession).not.toHaveBeenCalled();
    expect(api.retrieveInvoice).not.toHaveBeenCalled();
  });

  it('ignores types it does not handle, and events with no related object id', async () => {
    expect(await subscriptionIdForEvent(api, eventFor('v1.customer.created', 'cus_1'))).toBe(
      undefined,
    );
    expect(
      await subscriptionIdForEvent(api, eventFor('v1.invoice.paid', undefined)),
    ).toBeUndefined();
    expect(
      await subscriptionIdForEvent(api, { type: 'v1.invoice.paid', related_object: null }),
    ).toBeUndefined();
    expect(api.retrieveInvoice).not.toHaveBeenCalled();
  });

  it('handles exactly the events the webhook endpoint subscribes to', () => {
    expect([...HANDLED_EVENT_TYPES].sort()).toEqual([
      'v1.checkout.session.completed',
      'v1.customer.subscription.created',
      'v1.customer.subscription.deleted',
      'v1.customer.subscription.paused',
      'v1.customer.subscription.resumed',
      'v1.customer.subscription.updated',
      'v1.invoice.paid',
      'v1.invoice.payment_failed',
    ]);
  });
});

describe('subscriptionIdForEvent: Checkout Sessions and invoices lead to their subscription', () => {
  it('follows a completed Checkout Session to its subscription, as an id or expanded', async () => {
    expect(
      await subscriptionIdForEvent(api, eventFor('v1.checkout.session.completed', 'cs_1')),
    ).toBe('sub_for_cs_1');
    api.retrieveCheckoutSession.mockResolvedValueOnce({
      subscription: { id: 'sub_expanded' },
    } as Stripe.Checkout.Session);
    expect(
      await subscriptionIdForEvent(api, eventFor('v1.checkout.session.completed', 'cs_2')),
    ).toBe('sub_expanded');
  });

  it('ignores a Checkout Session with no subscription (a one-off payment)', async () => {
    api.retrieveCheckoutSession.mockResolvedValueOnce({
      subscription: null,
    } as Stripe.Checkout.Session);
    expect(
      await subscriptionIdForEvent(api, eventFor('v1.checkout.session.completed', 'cs_1')),
    ).toBeUndefined();
  });

  it.each(['v1.invoice.paid', 'v1.invoice.payment_failed'])(
    '%s follows the invoice to its subscription; an invoice for none is ignored',
    async (type) => {
      expect(await subscriptionIdForEvent(api, eventFor(type, 'in_1'))).toBe('sub_for_in_1');
      expect(api.retrieveInvoice).toHaveBeenCalledWith('in_1');
      api.retrieveInvoice.mockResolvedValueOnce({ parent: null } as Stripe.Invoice);
      expect(await subscriptionIdForEvent(api, eventFor(type, 'in_2'))).toBeUndefined();
    },
  );
});

describe('parseStripePrices (the STRIPE_PRICES env var)', () => {
  it('reads the price ids per plan and interval', () => {
    expect(parseStripePrices(JSON.stringify(TEST_STRIPE_PRICES))).toEqual(TEST_STRIPE_PRICES);
    expect(parseStripePrices('{}')).toEqual({});
  });

  it.each([
    ['not JSON', '{nope'],
    ['an unknown interval', JSON.stringify({ [CLUB_STANDARD_PLAN_ID]: { week: 'price_1' } })],
    ['an empty price id', JSON.stringify({ [CLUB_STANDARD_PLAN_ID]: { year: '' } })],
  ])('refuses %s, so a misconfigured Lambda fails at start', (_name, json) => {
    expect(() => parseStripePrices(json)).toThrow();
  });
});

const { year, month } = TEST_STRIPE_PRICES[CLUB_STANDARD_PLAN_ID];
const base = {
  id: 'sub_1',
  customer: { id: 'cus_1' },
  status: 'active',
  trial_end: null,
  metadata: { [STRIPE_METADATA.clubId]: 'club', [STRIPE_METADATA.planId]: 'club_standard' },
  items: { data: [testSubscriptionItem(year, 100), testSubscriptionItem(year, 200)] },
};
const state = (o: object) =>
  subscriptionState({ ...base, ...o } as unknown as Stripe.Subscription, TEST_STRIPE_PRICES);

describe('subscriptionState: plan, interval and paid-through', () => {
  it('uses the latest item period end as paid-through', () => {
    expect(state({})).toMatchObject({
      stripeCustomerId: 'cus_1',
      paidThrough: new Date(200_000).toISOString(),
    });
  });

  it('uses the trial end while trialing', () => {
    expect(state({ status: 'trialing', trial_end: 300 })).toMatchObject({
      paidThrough: new Date(300_000).toISOString(),
    });
  });

  it('takes the plan and interval from the price, not metadata (a portal plan change)', () => {
    expect(state({})).toMatchObject({ planId: CLUB_STANDARD_PLAN_ID, interval: 'year' });
    const switched = { data: [testSubscriptionItem(month, 200)] };
    const stale = { [STRIPE_METADATA.clubId]: 'club', [STRIPE_METADATA.planId]: 'old_plan' };
    expect(state({ items: switched, metadata: stale })).toMatchObject({
      planId: CLUB_STANDARD_PLAN_ID,
      interval: 'month',
    });
    // Metadata without a plan (the club id is all the webhook reads).
    expect(state({ metadata: { [STRIPE_METADATA.clubId]: 'club' } })).toMatchObject({
      planId: CLUB_STANDARD_PLAN_ID,
    });
  });

  it('grants no plan for a price in no plan config', () => {
    expect(state({ items: { data: [testSubscriptionItem('price_unknown', 200)] } })).toBe(
      'unknown_price',
    );
    expect(state({ items: { data: [{ current_period_end: 200 }] } })).toBe('unknown_price');
    expect(state({ items: { data: [] } })).toBe('unknown_price');
    expect(subscriptionState(base as unknown as Stripe.Subscription, {})).toBe('unknown_price');
  });
});

describe('subscriptionState: renewal, test mode and whose it is', () => {
  it('records whether it is set to end, not renew', () => {
    expect(state({})).toMatchObject({ cancelAtPeriodEnd: false });
    expect(state({ cancel_at_period_end: true })).toMatchObject({ cancelAtPeriodEnd: true });
    expect(state({ cancel_at: 200 })).toMatchObject({ cancelAtPeriodEnd: true });
  });

  it("keeps Stripe's livemode, which marks a test-mode club internal", () => {
    expect(state({ livemode: false })).toMatchObject({ livemode: false });
    expect(state({ livemode: true })).toMatchObject({ livemode: true });
  });

  it('ignores subscriptions without our club metadata', () => {
    expect(state({ metadata: {} })).toBe('not_ours');
  });
});

describe('subscriptionState: lifecycle fields (product order item 4)', () => {
  it("keeps Stripe's trial and cancel times, and a reason it knows", () => {
    expect(
      state({
        trial_start: 100,
        trial_end: 300,
        canceled_at: 250,
        cancellation_details: { reason: 'cancellation_requested' },
      }),
    ).toMatchObject({
      trialStartedAt: new Date(100_000).toISOString(),
      trialEndsAt: new Date(300_000).toISOString(),
      canceledAt: new Date(250_000).toISOString(),
      cancelReason: 'cancellation_requested',
    });
  });

  it('leaves out what Stripe has none of, and a reason it does not know', () => {
    const none = state({
      trial_start: null,
      canceled_at: null,
      cancellation_details: { reason: 'a_new_reason' },
    });
    expect(none).toMatchObject({ trialStartedAt: undefined, canceledAt: undefined });
    expect(none).toMatchObject({ cancelReason: undefined, trialEndsAt: undefined });
  });
});

describe('planForPrice', () => {
  it('maps each configured price back to its plan and interval', () => {
    for (const [planId, byInterval] of Object.entries(TEST_STRIPE_PRICES)) {
      for (const [interval, priceId] of Object.entries(byInterval)) {
        expect(planForPrice(TEST_STRIPE_PRICES, priceId)).toEqual({ planId, interval });
      }
    }
    expect(planForPrice(TEST_STRIPE_PRICES, 'price_unknown')).toBeUndefined();
    expect(planForPrice(TEST_STRIPE_PRICES, undefined)).toBeUndefined();
  });
});
