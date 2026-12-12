// The payment a Stripe invoice event reports (billing.ts eventTarget, paymentOf), for the
// subscription lifecycle (product order item 4): paid or failed, when, whether it renews, its try.
// No network: a stand-in Stripe API.
import { eventTarget, paymentOf } from '../billing';
import { fakeStripeApi, testInvoice } from '../testing/stripe';

const CREATED = '2026-12-12T10:00:00.000Z';
const eventFor = (type: string, id: string) => ({
  type,
  related_object: { id, type: 'invoice' },
});
const invoiceEvent = (type: string) => ({ ...eventFor(type, 'in_1'), created: CREATED });
let api: ReturnType<typeof fakeStripeApi>;
beforeEach(() => {
  api = fakeStripeApi();
});

describe('eventTarget: the payment an invoice event reports', () => {
  const PAID_AT = new Date(testInvoice('in_1', 'sub_1').status_transitions.paid_at! * 1000);

  it('a paid invoice: when it was paid, whether it renews, and its try', async () => {
    expect(await eventTarget(api, invoiceEvent('v1.invoice.paid'))).toEqual({
      subscriptionId: 'sub_for_in_1',
      payment: {
        invoiceId: 'in_1',
        outcome: 'paid',
        at: PAID_AT.toISOString(),
        renewal: true,
        attempt: 1,
      },
    });
  });

  it('a failed try: dated when Stripe reported it (the invoice keeps no time for it)', async () => {
    api.retrieveInvoice.mockResolvedValueOnce(
      testInvoice('in_1', 'sub_1', { status: 'open', attempt_count: 2 }),
    );
    expect((await eventTarget(api, invoiceEvent('v1.invoice.payment_failed')))?.payment).toEqual({
      invoiceId: 'in_1',
      outcome: 'failed',
      at: CREATED,
      renewal: true,
      attempt: 2,
    });
  });
});

describe('eventTarget and paymentOf: no payment, and the fallbacks', () => {
  it("no payment for a trial's $0 invoice, nor for a subscription event", async () => {
    api.retrieveInvoice.mockResolvedValueOnce(testInvoice('in_1', 'sub_1', { amount_paid: 0 }));
    expect(await eventTarget(api, invoiceEvent('v1.invoice.paid'))).toEqual({
      subscriptionId: 'sub_1',
    });
    expect(await eventTarget(api, eventFor('v1.customer.subscription.updated', 'sub_1'))).toEqual({
      subscriptionId: 'sub_1',
    });
  });

  it('a first invoice is no renewal; a missing paid time or report time falls back', () => {
    const first = testInvoice('in_1', 'sub_1', {
      billing_reason: 'subscription_create',
      status_transitions: { paid_at: null },
      attempt_count: undefined,
    });
    expect(paymentOf(first, 'paid', CREATED)).toMatchObject({
      renewal: false,
      attempt: 0,
      at: new Date(first.created * 1000).toISOString(),
    });
    const bare = testInvoice('in_1', 'sub_1', { status_transitions: null, created: null });
    expect(paymentOf(bare, 'paid', CREATED)?.at).toBe(CREATED);
  });

  it('dates a failed try now when the event carries no usable time', async () => {
    const before = Date.now();
    const target = await eventTarget(api, {
      ...eventFor('v1.invoice.payment_failed', 'in_1'),
      created: 'not a time',
    });
    expect(Date.parse(target!.payment!.at)).toBeGreaterThanOrEqual(before);
  });
});
