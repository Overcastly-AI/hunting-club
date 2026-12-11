import {
  API_PATHS,
  CLUB_API_ERRORS,
  DATE_PROBLEMS,
  DAY_MS,
  GEOCODE,
  GUEST_PASS_DAYS_MAX,
  isFinalClubApiError,
  memberAccessUpdateSchemaAt,
  ONE_OUTLINE,
  PropertyUpdateSchema,
  TEXT_PROBLEMS,
} from '@huntclub/shared';
import { NOT_ONE_LINE_NAMES, NOT_ONE_OUTLINE_SHAPES } from '@huntclub/shared/testing';
import type Stripe from 'stripe';
import { CLUB_STANDARD_PLAN_ID, type ClubData, validate } from '@huntclub/club-data';
import { createClubApi } from '../clubApi';
import { urlEvent } from '../testing/requests';
import { planForPrice, STRIPE_METADATA, subscriptionState } from '../billing';
import { ERROR_STATUS } from '../errors';
import { geocodeAddress, type GeocodeFetch } from '../geocode';
import { matchRoute, PARAM_SCHEMAS, type Route } from '../router';
import { TEST_STRIPE_PRICES, testSubscriptionItem } from '../testing/stripe';

describe('router', () => {
  const routes: Route<null>[] = [
    { method: 'GET', path: '/clubs/:clubId', handle: async () => 'club' },
    { method: 'GET', path: '/plans', handle: async () => 'plans' },
  ];
  const id = '00000000-0000-4000-8000-000000000001';

  it('matches paths and extracts UUID params (trailing slash allowed)', () => {
    expect(matchRoute(routes, 'GET', `/clubs/${id}/`)).toMatchObject({ params: { clubId: id } });
  });

  it('never matches a non-UUID param (no key injection into the table)', () => {
    expect(matchRoute(routes, 'GET', '/clubs/x#MEMBER#y').route).toBeUndefined();
  });

  it('tells a wrong method from an unknown path', () => {
    expect(matchRoute(routes, 'POST', '/plans')).toEqual({ methodNotAllowed: true });
    expect(matchRoute(routes, 'GET', '/nope')).toEqual({ methodNotAllowed: false });
  });

  it('checks each param by its own schema: a Cognito sub without UUID variant bits is a userId', () => {
    const member: Route<null>[] = [
      { method: 'PATCH', path: API_PATHS.member, handle: async () => 'member' },
    ];
    const sub = '64d824c8-a0d1-70a9-fdfc-1f8138e91b49';
    expect(matchRoute(member, 'PATCH', `/clubs/${id}/members/${sub}`)).toMatchObject({
      params: { clubId: id, userId: sub },
    });
    // The club id is still a UUID, and a userId is still 8-4-4-4-12 hex.
    expect(matchRoute(member, 'PATCH', `/clubs/${sub}/members/${sub}`).route).toBeUndefined();
    expect(matchRoute(member, 'PATCH', `/clubs/${id}/members/x#y`).route).toBeUndefined();
  });

  it('has a schema for every param the API paths name', () => {
    const names = Object.values(API_PATHS).flatMap((p) =>
      [...p.matchAll(/:(\w+)/g)].map((m) => m[1]!),
    );
    expect(names.filter((name) => !(name in PARAM_SCHEMAS))).toEqual([]);
  });
});

describe('errors', () => {
  it('every API error code has a 4xx/5xx status', () => {
    for (const code of CLUB_API_ERRORS) expect(ERROR_STATUS[code]).toBeGreaterThanOrEqual(400);
  });

  it("is final for the client exactly when it is the caller's 4xx, but a sign-in or a re-read", () => {
    // Sent again later these can pass: a refreshed sign-in, or the club map, roster or harvest as
    // it is now. Every other 409 (a seat limit, Zone only waiting for apps, mesh ids used up, a
    // duplicate) is the same answer however often it is sent.
    const retryable = new Set(['not_authenticated', 'map_changed', 'changed']);
    for (const code of CLUB_API_ERRORS) {
      const status = ERROR_STATUS[code];
      expect([code, isFinalClubApiError(code)]).toEqual([
        code,
        status < 500 && !retryable.has(code),
      ]);
    }
    // Anything that is not the club API's own answer is never final.
    for (const code of ['network', 'bad_response', 'teapot']) {
      expect(isFinalClubApiError(code)).toBe(false);
    }
  });
});

describe('subscriptionState', () => {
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

  it('records whether it is set to end, not renew', () => {
    expect(state({})).toMatchObject({ cancelAtPeriodEnd: false });
    expect(state({ cancel_at_period_end: true })).toMatchObject({ cancelAtPeriodEnd: true });
    expect(state({ cancel_at: 200 })).toMatchObject({ cancelAtPeriodEnd: true });
  });

  it('ignores subscriptions without our club metadata', () => {
    expect(state({ metadata: {} })).toBe('not_ours');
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

describe('geocodeAddress', () => {
  afterEach(() => jest.useRealTimers());

  it('gives up on the Census after GEOCODE.upstreamTimeoutMs, as upstream', async () => {
    jest.useFakeTimers();
    let aborted = false;
    const slow: GeocodeFetch = (_url, init) =>
      new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => {
          aborted = true;
          reject(new Error('aborted'));
        });
      });
    const answer = geocodeAddress(slow, '1 Main St');
    const settled = expect(answer).rejects.toMatchObject({ code: 'upstream' });
    jest.advanceTimersByTime(GEOCODE.upstreamTimeoutMs - 1);
    expect(aborted).toBe(false);
    jest.advanceTimersByTime(1);
    await settled;
    expect(aborted).toBe(true);
  });

  it("keeps nothing of an answer that is not the Census's shape", async () => {
    const odd: GeocodeFetch = async () => ({ ok: true, json: async () => ({ result: 'x' }) });
    expect(await geocodeAddress(odd, '1 Main St')).toEqual([]);
  });
});

describe('club API request validation (before any club data is read)', () => {
  const api = createClubApi({
    // Never reached: every request below is refused first.
    data: {} as ClubData,
    verifier: { verify: async () => '00000000-0000-4000-8000-0000000000aa' },
    stripe: async () => {
      throw new Error('not used');
    },
    checkout: { prices: {}, successUrl: '', cancelUrl: '', portalReturnUrl: '' },
  });
  const post = async (rawBody: string) => {
    const res = await api(
      urlEvent('POST', API_PATHS.clubs, { rawBody, headers: { authorization: 'Bearer t' } }),
    );
    return { status: res.statusCode, body: JSON.parse(res.body) as { error: unknown } };
  };
  const club = { club: { name: 'Oak Ridge' }, admin: { displayName: 'Ada', initials: 'AD' } };
  let log: jest.SpyInstance;
  beforeEach(() => {
    log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => log.mockRestore());

  it('refuses a body that is not JSON with 400 invalid, not 500', async () => {
    expect(await post('{nope')).toEqual({
      status: 400,
      body: { error: { code: 'invalid', message: 'body is not JSON' } },
    });
  });

  it('names the field it refuses, and never echoes an unknown one', async () => {
    const sent = '<script>alert(1)</script>';
    const extra = await post(JSON.stringify({ ...club, [sent]: true }));
    expect(extra).toEqual({
      status: 400,
      body: { error: { code: 'invalid', message: 'unknown field' } },
    });
    const long = await post(JSON.stringify({ ...club, club: { name: 'x'.repeat(81) } }));
    expect(long).toMatchObject({ status: 400, body: { error: { code: 'invalid' } } });
    // The log line has the route and status only, never the body.
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/script|Oak Ridge/);
    expect(JSON.stringify(long.body)).toMatch(/"message":"club\.name: /);
  });

  it('refuses a club name with a line break or control character in the rule’s words', async () => {
    for (const name of NOT_ONE_LINE_NAMES) {
      expect(await post(JSON.stringify({ ...club, club: { name } }))).toEqual({
        status: 400,
        body: { error: { code: 'invalid', message: TEXT_PROBLEMS.singleLine } },
      });
    }
  });
});

describe('club data refusals of shapes and guest passes (400, in the rule’s words)', () => {
  const now = new Date('2026-12-11T12:00:00.000Z');
  const id = '00000000-0000-4000-8000-000000000001';
  // club-data's own validate with the shared input schemas, as its repository runs them.
  const data = {
    updateProperty: async (_a: unknown, _c: string, _p: string, input: unknown) =>
      validate(PropertyUpdateSchema, input),
    setMemberAccess: async (_a: unknown, _c: string, _u: string, input: unknown) =>
      validate(memberAccessUpdateSchemaAt(now), input),
  } as unknown as ClubData;
  const api = createClubApi({
    data,
    verifier: { verify: async () => '00000000-0000-4000-8000-0000000000aa' },
    stripe: async () => {
      throw new Error('not used');
    },
    checkout: { prices: {}, successUrl: '', cancelUrl: '', portalReturnUrl: '' },
  });
  const send = async (method: 'PATCH' | 'PUT', path: string, body: unknown) => {
    const res = await api(
      urlEvent(method, path, {
        rawBody: JSON.stringify(body),
        headers: { authorization: 'Bearer t' },
      }),
    );
    return { status: res.statusCode, body: JSON.parse(res.body) as unknown };
  };
  const refused = (message: string) => ({
    status: 400,
    body: { error: { code: 'invalid', message } },
  });
  let log: jest.SpyInstance;
  beforeEach(() => {
    log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => log.mockRestore());

  it('refuses a hole or a second part, never echoing or logging the coordinates', async () => {
    const path = API_PATHS.property.replace(':clubId', id).replace(':id', id);
    for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
      expect(await send('PATCH', path, { boundary })).toEqual(refused(ONE_OUTLINE.problem));
    }
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/-90\.00/);
  });

  it('refuses a guest pass ending more than a year ahead', async () => {
    const path = API_PATHS.memberAccess.replace(':clubId', id).replace(':userId', id);
    const expiresAt = new Date(now.getTime() + (GUEST_PASS_DAYS_MAX + 1) * DAY_MS).toISOString();
    expect(await send('PUT', path, { role: 'guest', expiresAt })).toEqual(
      refused(DATE_PROBLEMS.guestPassTooLong),
    );
  });
});
