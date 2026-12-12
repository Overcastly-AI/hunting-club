// The Stripe webhook handler's contract, with no database: what it verifies, what it hands
// club-data (a stand-in here), what it answers Stripe (retry or not) and what it logs. The
// DynamoDB Local suite (stripeWebhook.db.test.ts) checks the club's state end to end.
import { ClubDataError, type ClubData, SERVICE } from '@huntclub/club-data';
import type Stripe from 'stripe';
import { connectStripe } from '../clients';
import { createStripeWebhook } from '../stripeWebhook';
import { loggedEvents, spiedLines } from '../testing/logs';
import { urlEvent } from '../testing/requests';
import {
  fakeStripeApi,
  TEST_PERIOD_END,
  TEST_STRIPE_PRICES,
  TEST_WEBHOOK_SECRET,
  testItems,
  testSubscription,
  webhookDelivery,
} from '../testing/stripe';

const CLUB = '00000000-0000-4000-8000-000000000001';
const SUB = 'sub_oak';
const UPDATED = 'v1.customer.subscription.updated';

let subscriptions: Map<string, Stripe.Subscription>;
let stripe: ReturnType<typeof fakeStripeApi>;
let applyStripeEvent: jest.Mock;
let verify: jest.Mock;
let log: jest.SpyInstance;

const webhook = () =>
  createStripeWebhook({
    data: { applyStripeEvent } as unknown as ClubData,
    verify,
    stripe,
    prices: TEST_STRIPE_PRICES,
  });

async function send(event: ReturnType<typeof webhookDelivery>) {
  const res = await webhook()(event);
  return { status: res.statusCode, body: JSON.parse(res.body) as Record<string, unknown> };
}
/** Every line the handler logged, parsed (each one JSON line with a time; the time dropped). */
const logged = () => loggedEvents(spiedLines(log));

beforeEach(() => {
  subscriptions = new Map([[SUB, testSubscription(SUB, CLUB)]]);
  stripe = fakeStripeApi(subscriptions);
  applyStripeEvent = jest.fn(async () => 'applied');
  verify = jest.fn(connectStripe('sk_test_dummy').verifier(TEST_WEBHOOK_SECRET));
  log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => log.mockRestore());

describe('before any work', () => {
  it('only accepts POST, without verifying anything', async () => {
    const res = await webhook()(urlEvent('GET', '/'));
    expect(res.statusCode).toBe(405);
    expect(verify).not.toHaveBeenCalled();
  });

  it('refuses a delivery with no signature header (400), never reaching Stripe or club-data', async () => {
    const signed = webhookDelivery(UPDATED, SUB);
    const res = await send({ ...signed, headers: {} });
    expect(res.status).toBe(400);
    expect(verify).toHaveBeenCalledWith(expect.any(Buffer), '');
    expect(stripe.retrieveSubscription).not.toHaveBeenCalled();
    expect(applyStripeEvent).not.toHaveBeenCalled();
    expect(logged()).toEqual([{ level: 'info', msg: 'stripe-webhook', outcome: 'bad_signature' }]);
  });

  it('verifies the exact bytes Stripe signed, also when the Function URL base64-encodes them', async () => {
    const signed = webhookDelivery(UPDATED, SUB);
    const encoded = {
      ...signed,
      body: Buffer.from(signed.body!, 'utf8').toString('base64'),
      isBase64Encoded: true,
    };
    expect(await send(encoded)).toEqual({
      status: 200,
      body: { received: true, outcome: 'applied' },
    });
  });
});

/** Deliveries it acknowledges without writing: why, the event type and object, the subscription's overrides, and the answer's extras. */
const IGNORED: [string, string, string, Record<string, unknown>, Record<string, string>][] = [
  ['an event type it does not handle', 'v1.customer.created', 'cus_1', {}, {}],
  ['a subscription that is not a club', UPDATED, 'sub_other', { metadata: {} }, {}],
  [
    'a price in no plan',
    UPDATED,
    'sub_other',
    { items: testItems('price_unknown') },
    { reason: 'unknown_price' },
  ],
];

describe('what reaches club-data', () => {
  it("hands it the event id and the subscription's current state, as the service", async () => {
    const res = await send(webhookDelivery(UPDATED, SUB, { id: 'evt_1' }));
    expect(res.body).toEqual({ received: true, outcome: 'applied' });
    expect(stripe.retrieveSubscription).toHaveBeenCalledWith(SUB);
    expect(applyStripeEvent).toHaveBeenCalledWith(SERVICE, {
      eventId: 'evt_1',
      clubId: CLUB,
      planId: 'club_standard',
      interval: 'year',
      stripeCustomerId: `cus_${CLUB}`,
      stripeSubscriptionId: SUB,
      status: 'active',
      paidThrough: new Date(TEST_PERIOD_END * 1000).toISOString(),
      cancelAtPeriodEnd: false,
      livemode: undefined,
    });
  });

  it("answers with club-data's outcome (a redelivery is a duplicate, not an error)", async () => {
    applyStripeEvent.mockResolvedValueOnce('duplicate');
    expect((await send(webhookDelivery(UPDATED, SUB))).body).toEqual({
      received: true,
      outcome: 'duplicate',
    });
  });

  it.each(IGNORED)(
    'acknowledges %s (200 ignored) and writes nothing',
    async (_name, type, objectId, overrides, extra) => {
      subscriptions.set('sub_other', testSubscription('sub_other', CLUB, overrides));
      expect(await send(webhookDelivery(type, objectId))).toEqual({
        status: 200,
        body: { received: true, outcome: 'ignored', ...extra },
      });
      expect(applyStripeEvent).not.toHaveBeenCalled();
    },
  );
});

describe('what reaches club-data: the lifecycle (product order item 4)', () => {
  it('hands it the payment an invoice event reports, with the lifecycle fields', async () => {
    subscriptions.set(
      `sub_for_in_1`,
      testSubscription('sub_for_in_1', CLUB, { trial_start: 100, trial_end: 200 }),
    );
    await send(webhookDelivery('v1.invoice.paid', 'in_1', { id: 'evt_paid' }));
    expect(applyStripeEvent).toHaveBeenCalledWith(
      SERVICE,
      expect.objectContaining({
        eventId: 'evt_paid',
        stripeSubscriptionId: 'sub_for_in_1',
        trialStartedAt: new Date(100_000).toISOString(),
        trialEndsAt: new Date(200_000).toISOString(),
        payment: expect.objectContaining({ invoiceId: 'in_1', outcome: 'paid', renewal: true }),
      }),
    );
  });
});

describe('retry or not (Stripe retries any non-2xx for up to 3 days)', () => {
  it('acknowledges a refusal retrying cannot fix (200 rejected, with its code)', async () => {
    applyStripeEvent.mockRejectedValueOnce(new ClubDataError('conflict', 'another club'));
    expect((await send(webhookDelivery(UPDATED, SUB))).body).toEqual({
      received: true,
      outcome: 'rejected',
      code: 'conflict',
    });
    expect(logged().at(-1)).toMatchObject({ outcome: 'rejected', code: 'conflict' });
  });

  it('answers 500 when Stripe fails, logging only the error name', async () => {
    const outage = Object.assign(new Error('connect ETIMEDOUT'), { name: 'StripeConnectionError' });
    stripe.retrieveSubscription.mockRejectedValueOnce(outage);
    expect((await send(webhookDelivery(UPDATED, SUB))).status).toBe(500);
    expect(applyStripeEvent).not.toHaveBeenCalled();
    expect(logged().at(-1)).toMatchObject({ outcome: 'retry', error: 'StripeConnectionError' });
    expect(JSON.stringify(logged())).not.toContain('ETIMEDOUT');
  });

  it('answers 500 when the table fails, even with something thrown that is not an Error', async () => {
    applyStripeEvent.mockRejectedValueOnce('throttled');
    expect((await send(webhookDelivery(UPDATED, SUB))).status).toBe(500);
    expect(logged().at(-1)).toMatchObject({ outcome: 'retry', error: 'unknown' });
  });
});

it('never logs the body, the signature or anything from the subscription', async () => {
  const delivery = webhookDelivery(UPDATED, SUB, { id: 'evt_private' });
  await send(delivery);
  await send({ ...delivery, headers: {} });
  const lines = JSON.stringify(logged());
  expect(lines).toContain('evt_private');
  for (const secret of [
    delivery.headers!['stripe-signature']!,
    TEST_WEBHOOK_SECRET,
    `cus_${CLUB}`,
    CLUB,
    SUB,
  ]) {
    expect(lines).not.toContain(secret);
  }
});
