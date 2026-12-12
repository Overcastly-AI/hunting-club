// Stripe Checkout and the customer portal (billing.ts createCheckout, createBillingPortal), over
// a stand-in Stripe API: what the club subscribes to, the trial, the customer, and the renewal
// disclosure and Terms consent shown before payment (M4).
import { CLUB_STANDARD_PLAN_ID } from '@huntclub/club-data';
import { CLUB_PRICING, checkoutSubmitMessage, legalUrl } from '@huntclub/shared';
import type Stripe from 'stripe';
import { createBillingPortal, createCheckout, STRIPE_METADATA, type StripeApi } from '../billing';
import {
  fakeStripeApi,
  TEST_CHECKOUT_CONFIG,
  TEST_CHECKOUT_SESSION,
  TEST_STRIPE_PRICES,
} from '../testing/stripe';

describe('createBillingPortal', () => {
  it("opens the portal for the club's customer, returning to Billing", async () => {
    const api = fakeStripeApi();
    expect(
      await createBillingPortal(api, {
        customerId: 'cus_1',
        returnUrl: TEST_CHECKOUT_CONFIG.portalReturnUrl,
      }),
    ).toBe('https://billing.stripe.test/p');
    expect(api.createPortalSession).toHaveBeenCalledWith({
      customer: 'cus_1',
      return_url: TEST_CHECKOUT_CONFIG.portalReturnUrl,
    });
  });
});

/** A yearly Checkout for club-1. */
const checkout = (api: StripeApi, more: { trial: boolean; customerId?: string }) =>
  createCheckout(api, {
    clubId: 'club-1',
    planId: CLUB_STANDARD_PLAN_ID,
    priceId: TEST_STRIPE_PRICES[CLUB_STANDARD_PLAN_ID].year,
    config: TEST_CHECKOUT_CONFIG,
    interval: 'year',
    source: 'pricing_cta',
    ...more,
  });

describe('createCheckout', () => {
  it('subscribes the club on its price, with the club, source and interval on the session and subscription', async () => {
    const api = fakeStripeApi();
    expect(await checkout(api, { trial: false })).toEqual({
      ...TEST_CHECKOUT_SESSION,
      livemode: false,
    });
    // Never an email or a user id.
    const metadata = {
      [STRIPE_METADATA.clubId]: 'club-1',
      [STRIPE_METADATA.planId]: CLUB_STANDARD_PLAN_ID,
      [STRIPE_METADATA.source]: 'pricing_cta',
      [STRIPE_METADATA.interval]: 'year',
    };
    const params = api.createCheckoutSession.mock.calls[0]![0];
    expect(params.metadata).toEqual(metadata);
    expect(params.subscription_data?.metadata).toEqual(metadata);
    expect(params).toMatchObject({
      mode: 'subscription',
      line_items: [{ price: TEST_STRIPE_PRICES[CLUB_STANDARD_PLAN_ID].year, quantity: 1 }],
      client_reference_id: 'club-1',
      metadata,
      subscription_data: { metadata },
      success_url: TEST_CHECKOUT_CONFIG.successUrl,
      cancel_url: TEST_CHECKOUT_CONFIG.cancelUrl,
    });
    // A first subscription: Stripe makes the customer, and no trial was claimed.
    expect(params).not.toHaveProperty('customer');
    expect(params.subscription_data).not.toHaveProperty('trial_period_days');
  });

  it("starts the claimed trial, and keeps a returning club's Stripe customer", async () => {
    const api = fakeStripeApi();
    await checkout(api, { trial: true, customerId: 'cus_1' });
    expect(api.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: 'cus_1',
        subscription_data: expect.objectContaining({
          trial_period_days: CLUB_PRICING.trialDays,
        }) as unknown,
      }),
    );
  });

  it('fails when Stripe returns a session without a url (nothing to redirect to)', async () => {
    const api = fakeStripeApi();
    api.createCheckoutSession.mockResolvedValueOnce({ url: null } as Stripe.Checkout.Session);
    await expect(checkout(api, { trial: false })).rejects.toThrow(/without a url/);
  });
});

describe('createCheckout (M4: renewal disclosure and Terms consent before payment)', () => {
  it.each([
    ['year', true],
    ['month', false],
  ] as const)(
    'a %s plan, trial %s: requires the Terms and says renewal and refunds',
    async (interval, trial) => {
      const createCheckoutSession = jest.fn(async () => ({
        url: 'https://checkout.stripe.test/s',
      }));
      const api = { createCheckoutSession } as unknown as StripeApi;
      await createCheckout(api, {
        clubId: 'club-1',
        planId: CLUB_STANDARD_PLAN_ID,
        priceId: TEST_STRIPE_PRICES.club_standard[interval],
        config: TEST_CHECKOUT_CONFIG,
        trial,
        interval,
        source: 'direct',
      });
      expect(createCheckoutSession).toHaveBeenCalledWith(
        expect.objectContaining({
          consent_collection: { terms_of_service: 'required' },
          custom_text: {
            submit: { message: checkoutSubmitMessage(interval, trial) },
            terms_of_service_acceptance: {
              message: `I agree to the [Terms](${legalUrl('terms')}) and [Privacy Policy](${legalUrl('privacy')}).`,
            },
          },
        }),
      );
      // Stripe's limit for custom text.
      expect(checkoutSubmitMessage(interval, trial).length).toBeLessThanOrEqual(1200);
    },
  );
});
