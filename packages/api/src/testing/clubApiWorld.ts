// The club API end to end on DynamoDB Local, shared by the clubApi*.db tests: two seeded clubs
// (Oak Ridge and Pine Hollow), a Cognito-style user pool, a fake Stripe and a map pack starter.
// Each test file calls `useClubApiWorld()` once, at the top, for its own world.
import { World } from '@huntclub/club-data/testing';
import { cognitoVerifier } from '../auth';
import { createClubApi, type ClubApiDeps } from '../clubApi';
import type { Handler } from '../http';
import { TEST_POOL, TestUserPool } from './jwt';
import { callApi } from './requests';
import { fakeStripeApi, TEST_CHECKOUT_CONFIG, TEST_STRIPE_PRICES } from './stripe';

export let w: World;
export let api: Handler;
export const pool = new TestUserPool();
export const startMapPackBuild = jest.fn(async (_build: unknown) => undefined);
let ids = 0;
export const fakeStripe = fakeStripeApi();
export const { createCheckoutSession, createPortalSession } = fakeStripe;
export const PORTAL_RETURN = TEST_CHECKOUT_CONFIG.portalReturnUrl;

export const makeApi = (
  prices: Record<string, Record<string, string>>,
  more: Partial<Pick<ClubApiDeps, 'fetch' | 'entitlementSigner'>> = {},
) =>
  createClubApi({
    ...more,
    data: w.data,
    verifier: cognitoVerifier(TEST_POOL, pool.jwks),
    stripe: async () => fakeStripe,
    startMapPackBuild,
    newId: () => `00000000-0000-4000-8000-${(++ids).toString(16).padStart(12, '0')}`,
    checkout: { ...TEST_CHECKOUT_CONFIG, prices },
  });

/** Seeds this file's world and API before its tests, and quiets the API's logs in each. */
export function useClubApiWorld(): void {
  beforeAll(async () => {
    w = await World.seedTwoClubs();
    api = makeApi(TEST_STRIPE_PRICES);
  });
  afterAll(() => w.destroy());
  beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => undefined));
}

export const pine = () => w.club('Pine Hollow');
export const oak = () => w.club('Oak Ridge');

/** One request as a seeded user (`as`), with a given token, or anonymous. */
export async function call(
  method: string,
  path: string,
  opts: { as?: string; body?: unknown; token?: string; rawBody?: string; via?: Handler } = {},
) {
  const token = opts.token ?? (opts.as ? pool.accessToken(w.user(opts.as)) : undefined);
  return callApi(opts.via ?? api, method, path, { ...opts, token });
}
