import type { ClubData } from '@huntclub/club-data';
import { cognitoVerifier } from '../auth';
import type { StripeApi } from '../billing';
import type { ClubApiDeps } from '../clubApi';
import { TEST_POOL, type TestUserPool } from './jwt';

/** The club API's dependencies for a test of routes that need no Stripe, map packs or user pool. */
export const plainDeps = (data: ClubData, pool: TestUserPool): ClubApiDeps => ({
  data,
  verifier: cognitoVerifier(TEST_POOL, pool.jwks),
  stripe: async () => ({}) as StripeApi,
  checkout: { prices: {}, successUrl: '', cancelUrl: '', portalReturnUrl: '' },
});
