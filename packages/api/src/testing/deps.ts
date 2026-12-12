import type { ClubData } from '@huntclub/club-data';
import { cognitoVerifier } from '../auth';
import type { CheckoutConfig, StripeApi } from '../billing';
import type { ClubApiDeps } from '../clubApi';
import { TEST_POOL, type TestUserPool } from './jwt';

/** Checkout with no Stripe prices (payments not set up). */
const NO_CHECKOUT: CheckoutConfig = {
  prices: {},
  successUrl: '',
  cancelUrl: '',
  portalReturnUrl: '',
};

/** The club API's dependencies for a test of routes that need no Stripe, map packs or user pool. */
export const plainDeps = (data: ClubData, pool: TestUserPool): ClubApiDeps => ({
  data,
  recordActivity: data.recordActivity,
  verifier: cognitoVerifier(TEST_POOL, pool.jwks),
  stripe: async () => ({}) as StripeApi,
  checkout: NO_CHECKOUT,
});

/** The user every token is, in tests with the stand-in verifier (unitDeps). */
export const UNIT_USER = '00000000-0000-4000-8000-0000000000aa';

/**
 * The club API's dependencies for a test with no database and no user pool: any bearer token is
 * UNIT_USER, and Stripe fails if used. `overrides` sets the ones a test needs.
 */
export const unitDeps = (data: ClubData, overrides: Partial<ClubApiDeps> = {}): ClubApiDeps => ({
  data,
  verifier: { verify: async () => UNIT_USER },
  stripe: async () => {
    throw new Error('not used');
  },
  checkout: NO_CHECKOUT,
  ...overrides,
});
