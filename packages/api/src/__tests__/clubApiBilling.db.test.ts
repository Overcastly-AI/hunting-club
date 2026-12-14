// Club API end to end on DynamoDB Local: subscriptions, the entitlement and Checkout.
import { SERVICE } from '@huntclub/club-data';
import {
  CHECKOUT_OPEN_MINUTES,
  CLUB_PRICING,
  MINUTE_MS,
  hasClubFeatures,
  verifyEntitlementToken,
} from '@huntclub/shared';
import { entitlementSigner, testEntitlementSigner } from '@huntclub/shared/entitlement-signer';
import { generateKeyPairSync } from 'node:crypto';
import { TEST_STRIPE_PRICES } from '../testing/stripe';
import {
  call,
  createCheckoutSession,
  makeApi,
  oak,
  pine,
  useClubApiWorld,
  w,
} from '../testing/clubApiWorld';

useClubApiWorld();

/** A club whose subscription ended: its admin (lou) may start Checkout again. */
let lapsed: string;

beforeAll(async () => {
  lapsed = await w.createClub('Lapsed Camp', 'lou', { status: 'canceled' });
});

describe('billing', () => {
  it('admins read the subscription status', async () => {
    expect((await call('GET', `/clubs/${oak()}/subscription`, { as: 'ada' })).body).toMatchObject({
      subscription: { status: 'active' },
    });
    expect((await call('GET', `/clubs/${oak()}/subscription`, { as: 'max' })).status).toBe(403);
  });

  it('a club with no subscription yet answers 200 { subscription: null }', async () => {
    const created = await call('POST', '/clubs', {
      as: 'nora',
      body: { club: { name: 'Fresh Club' }, admin: { displayName: 'Nora', initials: 'NO' } },
    });
    const res = await call('GET', `/clubs/${created.body.id}/subscription`, { as: 'nora' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ subscription: null, trialAvailable: true });
  });

  it('any member reads the entitlement; outsiders cannot', async () => {
    const res = await call('GET', `/clubs/${oak()}/entitlement`, { as: 'gus' });
    expect(res.body).toMatchObject({
      clubId: oak(),
      status: 'active',
      featuresUntil: expect.any(String),
    });
    expect((await call('GET', `/clubs/${oak()}/entitlement`, { as: 'nora' })).status).toBe(403);
  });
});

describe('billing', () => {
  it('signs the entitlement end to end: an SSM-style PEM key in the API, the phone verifies', async () => {
    // A throwaway key pair: the private key as SSM keeps it (PKCS#8 PEM), the public key as
    // cloud.ts lists it for phones (JWK x).
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    const trusted = [publicKey.export({ format: 'jwk' }).x!];
    // As the Lambda wires it (infra/lambda/club-api): the PEM read once, then entitlementSigner.
    const signing = makeApi(TEST_STRIPE_PRICES, {
      entitlementSigner: async () => entitlementSigner(pem),
    });
    const signed = await call('GET', `/clubs/${oak()}/entitlement`, { as: 'gus', via: signing });
    expect(signed.status).toBe(200);

    // The phone's own check (app/src/club/entitlement.ts): signature, club and key, then expiry.
    const claims = verifyEntitlementToken(signed.body.token, oak(), trusted);
    expect(claims).toMatchObject({ clubId: oak(), featuresUntil: signed.body.featuresUntil });
    expect(hasClubFeatures({ featuresUntil: Date.parse(claims!.featuresUntil) }, Date.now())).toBe(
      true,
    );
    expect(verifyEntitlementToken(signed.body.token, pine(), trusted)).toBeNull();
    expect(
      verifyEntitlementToken(signed.body.token, oak(), [testEntitlementSigner().publicKey]),
    ).toBeNull();

    // No key in SSM yet: the entitlement still answers (the sync goes on), unsigned and logged.
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const keyless = makeApi(TEST_STRIPE_PRICES, {
      entitlementSigner: () => Promise.reject(new Error('ParameterNotFound')),
    });
    const unsigned = await call('GET', `/clubs/${oak()}/entitlement`, { as: 'gus', via: keyless });
    expect(unsigned.status).toBe(200);
    expect(unsigned.body.token).toBeUndefined();
    expect(log.mock.calls.some(([line]) => String(line).includes('entitlement_unsigned'))).toBe(
      true,
    );
  });

  it('refuses a second Checkout while the club has a live subscription', async () => {
    createCheckoutSession.mockClear();
    expect(
      await call('POST', `/clubs/${oak()}/checkout`, {
        as: 'ada',
        body: { planId: 'club_standard' },
      }),
    ).toMatchObject({ status: 409, body: { error: { code: 'conflict' } } });
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });
});

describe('billing', () => {
  it.each([
    ['yearly by default', {}, TEST_STRIPE_PRICES.club_standard.year],
    ['monthly when chosen', { interval: 'month' }, TEST_STRIPE_PRICES.club_standard.month],
  ])(
    'starts Stripe Checkout (%s) again for a lapsed club, with no second trial (security audit)',
    async (_, choice, price) => {
      // Each case is a Checkout of its own: the one before it has closed (CHECKOUT_OPEN_MINUTES).
      w.clock.advance(CHECKOUT_OPEN_MINUTES * MINUTE_MS);
      createCheckoutSession.mockClear();
      const res = await call('POST', `/clubs/${lapsed}/checkout`, {
        as: 'lou',
        body: { planId: 'club_standard', source: 'pricing_cta', ...choice },
      });
      expect(res).toEqual({ status: 200, body: { url: 'https://checkout.stripe.test/s' } });
      const interval = 'interval' in choice ? choice.interval : 'year';
      const metadata = {
        club_id: lapsed,
        plan_id: 'club_standard',
        source: 'pricing_cta',
        interval,
      };
      expect(createCheckoutSession).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'subscription',
          line_items: [{ price, quantity: 1 }],
          client_reference_id: lapsed,
          // Subscribing again keeps the club on its Stripe customer.
          customer: `cus_${lapsed}`,
          metadata,
          subscription_data: { metadata },
        }),
      );
    },
  );

  it('refuses another Checkout while the last is open, and Billing reads when it started', async () => {
    createCheckoutSession.mockClear();
    const res = await call('POST', `/clubs/${lapsed}/checkout`, {
      as: 'lou',
      body: { planId: 'club_standard' },
    });
    expect(res).toMatchObject({ status: 409, body: { error: { code: 'checkout_open' } } });
    expect(createCheckoutSession).not.toHaveBeenCalled();
    const billing = await call('GET', `/clubs/${lapsed}/subscription`, { as: 'lou' });
    expect(billing.body).toMatchObject({ checkoutStartedAt: w.clock.now().toISOString() });
  });
});

describe('billing', () => {
  it("a lapsed club's Billing says there is no trial", async () => {
    const res = await call('GET', `/clubs/${lapsed}/subscription`, { as: 'lou' });
    expect(res.body).toMatchObject({ subscription: { status: 'canceled' }, trialAvailable: false });
  });

  it('starts Checkout without a customer for a club that never subscribed', async () => {
    const created = await call('POST', '/clubs', {
      as: 'nell',
      body: { club: { name: 'First Season' }, admin: { displayName: 'Nell', initials: 'NE' } },
    });
    createCheckoutSession.mockClear();
    const path = `/clubs/${created.body.id}/checkout`;
    expect(
      (await call('POST', path, { as: 'nell', body: { planId: 'club_standard' } })).status,
    ).toBe(200);
    expect(createCheckoutSession).toHaveBeenCalledWith(
      expect.not.objectContaining({ customer: expect.anything() }),
    );
    const metadata = {
      club_id: created.body.id,
      plan_id: 'club_standard',
      source: 'direct',
      interval: 'year',
    };
    expect(createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        subscription_data: { metadata, trial_period_days: CLUB_PRICING.trialDays },
      }),
    );
  });
});

describe('billing', () => {
  it("the same creator's next club starts Checkout without a trial (security audit)", async () => {
    const created = await call('POST', '/clubs', {
      as: 'nell',
      body: { club: { name: 'Second Season' }, admin: { displayName: 'Nell', initials: 'NE' } },
    });
    const id = created.body.id;
    expect((await call('GET', `/clubs/${id}/subscription`, { as: 'nell' })).body).toEqual({
      subscription: null,
      trialAvailable: false,
    });
    createCheckoutSession.mockClear();
    const path = `/clubs/${id}/checkout`;
    expect(
      (await call('POST', path, { as: 'nell', body: { planId: 'club_standard' } })).status,
    ).toBe(200);
    expect(createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        subscription_data: {
          metadata: { club_id: id, plan_id: 'club_standard', source: 'direct', interval: 'year' },
        },
      }),
    );
  });

  it('refuses checkout for members, unknown plans or intervals, and plans without a price', async () => {
    const path = `/clubs/${lapsed}/checkout`;
    await w.addMember('Lapsed Camp', 'lex');
    expect(
      (await call('POST', path, { as: 'lex', body: { planId: 'club_standard' } })).status,
    ).toBe(403);
    expect((await call('POST', path, { as: 'lou', body: { planId: 'no_such_plan' } })).status).toBe(
      400,
    );
    expect(
      (await call('POST', path, { as: 'lou', body: { planId: 'club_standard', interval: 'week' } }))
        .status,
    ).toBe(400);
    await w.data.putPlan(SERVICE, { id: 'unpriced', name: 'Unpriced', active: true });
    expect(await call('POST', path, { as: 'lou', body: { planId: 'unpriced' } })).toMatchObject({
      status: 503,
      body: { error: { code: 'not_configured' } },
    });
  });
});
