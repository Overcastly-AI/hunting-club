// The billing routes (routes/billing.ts) over a stand-in club-data, no database: the order of
// their checks (a refused Checkout never claims the trial or reads the Stripe key), what they
// hand Stripe, and when an entitlement is signed. Who may call them is club-data's authz; the
// DynamoDB Local suite (clubApi.db.test.ts) runs the same routes end to end.
import {
  CLUB_STANDARD_PLAN_ID,
  type ClubData,
  ClubDataError,
  userActor,
} from '@huntclub/club-data';
import {
  API_PATHS,
  apiPath,
  CHECKOUT_OPEN_MINUTES,
  CLUB_PRICING,
  type Entitlement,
  type StripePrices,
  type Subscription,
} from '@huntclub/shared';
import type { EntitlementSigner } from '@huntclub/shared/entitlement-signer';
import { createClubApi, type ClubApiDeps } from '../clubApi';
import { UNIT_USER, unitDeps } from '../testing/deps';
import { loggedEvents, spiedLines } from '../testing/logs';
import { callApi } from '../testing/requests';
import {
  fakeStripeApi,
  TEST_CHECKOUT_CONFIG,
  TEST_CHECKOUT_SESSION,
  TEST_STRIPE_PRICES,
} from '../testing/stripe';

const CLUB = '00000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-12-01T12:00:00.000Z');
const OPEN_UNTIL = '2027-01-01T00:00:00.000Z';
const path = (template: (typeof API_PATHS)[keyof typeof API_PATHS]) =>
  apiPath(template, { clubId: CLUB });

function subscription(status: Subscription['status']): Subscription {
  return {
    clubId: CLUB,
    stripeCustomerId: 'cus_old',
    stripeSubscriptionId: 'sub_old',
    planId: CLUB_STANDARD_PLAN_ID,
    status,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  };
}

let data: {
  getBillableClub: jest.Mock;
  getSubscription: jest.Mock<Promise<Subscription | null>>;
  listPlans: jest.Mock;
  claimTrial: jest.Mock<Promise<boolean>>;
  trialAvailable: jest.Mock;
  getEntitlement: jest.Mock<Promise<Entitlement>>;
  recordCheckoutStarted: jest.Mock;
  claimCheckout: jest.Mock<Promise<string>>;
  releaseCheckout: jest.Mock;
  checkoutStartedAt: jest.Mock<Promise<string | undefined>>;
};
let stripe: ReturnType<typeof fakeStripeApi>;
let stripeKeyRead: jest.Mock;
let log: jest.SpyInstance;

beforeEach(() => {
  data = {
    getBillableClub: jest.fn(async (_actor: unknown, clubId: string) => ({ id: clubId })),
    getSubscription: jest.fn(async () => null),
    listPlans: jest.fn(async () => [{ id: CLUB_STANDARD_PLAN_ID, name: 'Club', active: true }]),
    claimTrial: jest.fn(async () => true),
    trialAvailable: jest.fn(async () => true),
    getEntitlement: jest.fn(async () => ({ clubId: CLUB })),
    recordCheckoutStarted: jest.fn(async () => undefined),
    claimCheckout: jest.fn(async () => NOW.toISOString()),
    releaseCheckout: jest.fn(async () => undefined),
    checkoutStartedAt: jest.fn(async () => undefined),
  };
  stripe = fakeStripeApi();
  stripeKeyRead = jest.fn(async () => stripe);
  log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const call = (method: string, url: string, more: Partial<ClubApiDeps> = {}, body?: unknown) =>
  callApi(
    createClubApi(
      unitDeps(data as unknown as ClubData, {
        stripe: stripeKeyRead,
        checkout: TEST_CHECKOUT_CONFIG,
        ...more,
      }),
    ),
    method,
    url,
    { token: 't', ...(body === undefined ? {} : { body }) },
  );
const checkout = (body: unknown, more: Partial<ClubApiDeps> = {}) =>
  call('POST', path(API_PATHS.checkout), more, body);

describe('POST checkout', () => {
  const yearOnly: StripePrices = { [CLUB_STANDARD_PLAN_ID]: { year: 'price_y' } };

  /** Why, the answer's status and code, the club's current subscription, and the request. */
  const REFUSED: [string, number, string, Subscription | null, Record<string, string>][] = [
    ['the club has a live subscription', 409, 'conflict', subscription('active'), {}],
    ['the club is trialing', 409, 'conflict', subscription('trialing'), {}],
    ['the plan is unknown', 400, 'invalid', null, { planId: 'no_such_plan' }],
    ['the interval has no Stripe price', 503, 'not_configured', null, { interval: 'month' }],
  ];
  it.each(REFUSED)(
    'refuses when %s, without claiming the trial or reading the Stripe key',
    async (_why, status, code, current, request) => {
      data.getSubscription.mockResolvedValue(current);
      const res = await checkout(
        { planId: CLUB_STANDARD_PLAN_ID, interval: 'year', ...request },
        { checkout: { ...TEST_CHECKOUT_CONFIG, prices: yearOnly } },
      );
      expect(res).toMatchObject({ status, body: { error: { code } } });
      expect(data.claimCheckout).not.toHaveBeenCalled();
      expect(data.claimTrial).not.toHaveBeenCalled();
      expect(stripeKeyRead).not.toHaveBeenCalled();
    },
  );

  it('claims the trial as Checkout starts, for this caller and club, and hands Stripe the answer', async () => {
    const res = await checkout({ planId: CLUB_STANDARD_PLAN_ID, interval: 'month' });
    expect(res).toEqual({ status: 200, body: { url: 'https://checkout.stripe.test/s' } });
    expect(data.claimTrial).toHaveBeenCalledWith(userActor(UNIT_USER), CLUB);
    const params = stripe.createCheckoutSession.mock.calls[0]![0];
    expect(params.line_items).toEqual([
      { price: TEST_STRIPE_PRICES[CLUB_STANDARD_PLAN_ID].month, quantity: 1 },
    ]);
    expect(params.subscription_data?.trial_period_days).toBe(CLUB_PRICING.trialDays);
    expect(params).not.toHaveProperty('customer');
  });

  it('a lapsed club with its trial used subscribes again as the same Stripe customer, no trial', async () => {
    data.getSubscription.mockResolvedValue(subscription('canceled'));
    data.claimTrial.mockResolvedValue(false);
    await checkout({ planId: CLUB_STANDARD_PLAN_ID });
    const params = stripe.createCheckoutSession.mock.calls[0]![0];
    expect(params.customer).toBe('cus_old');
    expect(params.subscription_data).not.toHaveProperty('trial_period_days');
  });
});

describe('POST checkout: one open per club, so none is paid twice', () => {
  it('refuses while another Checkout for the club is open, before the trial or the Stripe key', async () => {
    data.claimCheckout.mockRejectedValue(new ClubDataError('checkout_open'));
    const res = await checkout({ planId: CLUB_STANDARD_PLAN_ID, interval: 'year' });
    expect(res).toMatchObject({ status: 409, body: { error: { code: 'checkout_open' } } });
    expect(data.claimCheckout).toHaveBeenCalledWith(userActor(UNIT_USER), CLUB);
    expect(data.claimTrial).not.toHaveBeenCalled();
    expect(stripeKeyRead).not.toHaveBeenCalled();
  });

  it('takes its claim back when Stripe makes no Checkout, so the admin can try again at once', async () => {
    stripe.createCheckoutSession.mockRejectedValue(new Error('stripe down'));
    const res = await checkout({ planId: CLUB_STANDARD_PLAN_ID });
    expect(res.status).toBe(500);
    expect(data.releaseCheckout).toHaveBeenCalledWith(
      userActor(UNIT_USER),
      CLUB,
      NOW.toISOString(),
    );
    expect(data.recordCheckoutStarted).not.toHaveBeenCalled();
  });
});

describe('POST checkout: where it was started from (product order item 3)', () => {
  it.each([
    ['pricing_cta', 'pricing_cta'],
    [undefined, 'direct'],
    ['x'.repeat(41), 'direct'],
    ['Pricing CTA', 'direct'],
    [42, 'direct'],
  ])('tags it with source %p as %p: on Stripe, and on checkout_started', async (src, source) => {
    await checkout({ planId: CLUB_STANDARD_PLAN_ID, interval: 'month', source: src });
    const params = stripe.createCheckoutSession.mock.calls[0]![0];
    expect(params.metadata).toMatchObject({ source, interval: 'month' });
    expect(data.recordCheckoutStarted).toHaveBeenCalledWith(userActor(UNIT_USER), CLUB, {
      sessionId: TEST_CHECKOUT_SESSION.id,
      source,
      interval: 'month',
      livemode: false,
    });
  });
});

describe('GET subscription: a Checkout still open', () => {
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const body = async () => (await call('GET', path(API_PATHS.subscription))).body;

  it('says when it started while it is open, and nothing of one that closed', async () => {
    const started = at(1);
    data.checkoutStartedAt.mockResolvedValue(started);
    expect(await body()).toMatchObject({ checkoutStartedAt: started });
    data.checkoutStartedAt.mockResolvedValue(at(CHECKOUT_OPEN_MINUTES + 1));
    expect(await body()).not.toHaveProperty('checkoutStartedAt');
  });
});

describe('GET subscription', () => {
  it('answers the subscription (null before the first Checkout) and whether a trial is left', async () => {
    data.trialAvailable.mockResolvedValue(false);
    expect(await call('GET', path(API_PATHS.subscription))).toEqual({
      status: 200,
      body: { subscription: null, trialAvailable: false },
    });
  });
});

describe('GET entitlement', () => {
  const open: Entitlement = { clubId: CLUB, status: 'active', featuresUntil: OPEN_UNTIL };
  const sign = jest.fn<Entitlement, Parameters<EntitlementSigner>>((e) => ({
    ...e,
    token: 'signed',
  }));
  beforeEach(() => sign.mockClear());

  it('signs an open entitlement at the API clock, or now when it has none', async () => {
    data.getEntitlement.mockResolvedValue(open);
    const signer = async () => sign;
    const res = await call('GET', path(API_PATHS.entitlement), {
      entitlementSigner: signer,
      now: () => NOW,
    });
    expect(res.body).toEqual({ ...open, token: 'signed' });
    expect(sign).toHaveBeenCalledWith(open, NOW);

    await call('GET', path(API_PATHS.entitlement), { entitlementSigner: signer });
    const at = sign.mock.calls[1]![1];
    expect(Math.abs(at.getTime() - Date.now())).toBeLessThan(60_000);
  });

  it('never signs a closed entitlement (nothing for a phone to open)', async () => {
    const signer = jest.fn(async () => sign);
    const res = await call('GET', path(API_PATHS.entitlement), { entitlementSigner: signer });
    expect(res.body).toEqual({ clubId: CLUB });
    expect(signer).not.toHaveBeenCalled();
  });

  it.each([
    ['an error', new Error('ParameterNotFound'), 'Error'],
    ['something that is not an Error', 'no key', 'unknown'],
  ])(
    'answers unsigned when the key read fails with %s, logging only its name',
    async (_what, failure, name) => {
      data.getEntitlement.mockResolvedValue(open);
      const res = await call('GET', path(API_PATHS.entitlement), {
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the case under test: a rejection that is not an Error
        entitlementSigner: () => Promise.reject(failure),
      });
      expect(res).toEqual({ status: 200, body: open });
      expect(loggedEvents(spiedLines(log))).toContainEqual({
        level: 'error',
        msg: 'entitlement_unsigned',
        error: name,
      });
    },
  );
});

describe('POST billing-portal', () => {
  const portal = (more: Partial<ClubApiDeps> = {}) =>
    call('POST', path(API_PATHS.billingPortal), more);

  it("opens Stripe's portal for the club's customer, back to Billing", async () => {
    data.getSubscription.mockResolvedValue(subscription('active'));
    expect(await portal()).toEqual({ status: 200, body: { url: 'https://billing.stripe.test/p' } });
    expect(stripe.createPortalSession).toHaveBeenCalledWith({
      customer: 'cus_old',
      return_url: TEST_CHECKOUT_CONFIG.portalReturnUrl,
    });
  });

  it('answers not_configured while payments are not set up, before reading anything else', async () => {
    const res = await portal({ checkout: { ...TEST_CHECKOUT_CONFIG, prices: {} } });
    expect(res).toMatchObject({ status: 503, body: { error: { code: 'not_configured' } } });
    expect(data.getSubscription).not.toHaveBeenCalled();
    expect(stripeKeyRead).not.toHaveBeenCalled();
  });

  it('needs a subscription (404), and never reads the Stripe key without one', async () => {
    expect(await portal()).toMatchObject({ status: 404, body: { error: { code: 'not_found' } } });
    expect(stripeKeyRead).not.toHaveBeenCalled();
  });

  it("checks the caller's billing rights first (club-data's refusal stands)", async () => {
    data.getBillableClub.mockRejectedValue(new ClubDataError('forbidden'));
    expect(await portal()).toMatchObject({ status: 403 });
    expect(data.getSubscription).not.toHaveBeenCalled();
  });
});
