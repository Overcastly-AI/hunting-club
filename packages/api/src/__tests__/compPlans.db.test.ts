// Complimentary club plans (product order item 9) through the club API on DynamoDB Local: an
// operator's grant goes from the route to the comp-plans Lambda (run in process here, as the
// club API invokes it) and back; a club admin is refused (403) before the Lambda is asked; the
// club's admin then reads it on Billing, and members get it signed; the Lambda's schedule lapses it.
import { World } from '@huntclub/club-data/testing';
import {
  API_PATHS,
  compPaidThrough,
  DAY_MS,
  hasClubFeatures,
  verifyEntitlementToken,
} from '@huntclub/shared';
import { testEntitlementSigner } from '@huntclub/shared/entitlement-signer';
import { cognitoVerifier } from '../auth';
import { createClubApi, type ClubApiDeps } from '../clubApi';
import { compPlanGranter, createCompPlans, type CompPlanInvoke } from '../compPlans';
import { TEST_POOL, TestUserPool } from '../testing/jwt';
import { callApi } from '../testing/requests';
import { fakeStripeApi, TEST_CHECKOUT_CONFIG, TEST_STRIPE_PRICES } from '../testing/stripe';

let w: World;
let club: string;
const pool = new TestUserPool();
const signer = testEntitlementSigner();

/** The comp-plans Lambda, and what the club API asked of it. */
let lambda: ReturnType<typeof createCompPlans>;
const invoked = jest.fn(async (payload: CompPlanInvoke) => lambda(payload));

const api = (more: Partial<ClubApiDeps> = {}) =>
  createClubApi({
    data: w.data,
    verifier: cognitoVerifier(TEST_POOL, pool.jwks),
    stripe: async () => fakeStripeApi(),
    checkout: { ...TEST_CHECKOUT_CONFIG, prices: TEST_STRIPE_PRICES },
    entitlementSigner: async () => signer.sign,
    grantCompPlan: compPlanGranter(invoked),
    ...more,
  });

const call = (
  as: string,
  method: string,
  path: string,
  body?: unknown,
  more?: Partial<ClubApiDeps>,
) =>
  callApi(api(more), method, path, {
    token: pool.accessToken(w.user(as)),
    ...(body === undefined ? {} : { body }),
  });
const dayIn = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
const grant = (as: string, until: string, clubId = club) =>
  call(as, 'POST', API_PATHS.operatorCompPlans, { clubId, until });

beforeEach(async () => {
  w = await World.create();
  lambda = createCompPlans({ data: w.data });
  invoked.mockClear();
  w.makeOperator('owner');
  club = await w.provisionClub('Pilot Lodge', 'pam');
  await w.addMember('Pilot Lodge', 'mo');
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => w.destroy());

describe('POST /operator/comp-plans', () => {
  it('a club admin is refused (403), even for their own club, and the Lambda is never asked', async () => {
    const res = await grant('pam', dayIn(30));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('forbidden');
    expect(invoked).not.toHaveBeenCalled();
    expect((await call('pam', 'GET', API_PATHS.operatorCompPlans)).status).toBe(403);
    const sub = await call('pam', 'GET', `/clubs/${club}/subscription`);
    expect(sub.body.subscription).toBeNull();
  });

  it('an operator grants it through the comp-plans Lambda, and lists it', async () => {
    const until = dayIn(30);
    const res = await grant('owner', until);
    expect(res).toEqual({
      status: 200,
      body: { clubId: club, clubName: 'Pilot Lodge', paidThrough: compPaidThrough(until) },
    });
    expect(invoked).toHaveBeenCalledWith({
      grant: { userId: w.user('owner'), request: { clubId: club, until } },
    });
    const listed = await call('owner', 'GET', API_PATHS.operatorCompPlans);
    expect(listed.body).toEqual({ plans: [res.body] });
  });

  it("answers the Lambda's refusals with their own statuses", async () => {
    expect((await grant('owner', dayIn(-2))).status).toBe(400);
    const paying = await w.createClub('Paying Camp', 'pat');
    const conflict = await grant('owner', dayIn(30), paying);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('conflict');
  });

  it('answers not_configured where the Lambda is not wired', async () => {
    const res = await call(
      'owner',
      'POST',
      API_PATHS.operatorCompPlans,
      {
        clubId: club,
        until: dayIn(30),
      },
      { grantCompPlan: undefined },
    );
    expect(res.status).toBe(503);
  });
});

describe("the club's side", () => {
  it('Billing reads it, the portal has no customer, members get it signed, the schedule lapses it', async () => {
    const until = dayIn(5);
    await grant('owner', until);
    const billing = await call('pam', 'GET', `/clubs/${club}/subscription`);
    expect(billing.body.subscription).toMatchObject({
      source: 'comp',
      status: 'active',
      planId: 'club_standard',
      paidThrough: compPaidThrough(until),
    });
    expect((await call('pam', 'POST', `/clubs/${club}/billing-portal`)).status).toBe(404);

    const signed = await call('mo', 'GET', `/clubs/${club}/entitlement`);
    const claims = verifyEntitlementToken(signed.body.token, club, [signer.publicKey]);
    expect(claims).toMatchObject({ clubId: club, featuresUntil: signed.body.featuresUntil });
    expect(hasClubFeatures({ featuresUntil: claims!.featuresUntil }, Date.now())).toBe(true);

    // EventBridge's hourly run, after the last day: the normal lapse.
    w.clock.advance(6 * DAY_MS);
    expect(await lambda({ source: 'aws.events', 'detail-type': 'Scheduled Event' })).toEqual({
      ended: 1,
    });
    const lapsed = await call('mo', 'GET', `/clubs/${club}/entitlement`);
    expect(lapsed.body).toMatchObject({ status: 'canceled' });
    expect(lapsed.body.featuresUntil).toBeUndefined();
    expect(lapsed.body.token).toBeUndefined();
  });

  it('the Lambda refuses anything but a grant or its schedule', async () => {
    await expect(lambda({ grant: { userId: 'x' } })).rejects.toThrow();
    await expect(lambda({})).rejects.toThrow();
  });
});
