import { testEntitlementSigner } from '@huntclub/shared/entitlement-signer';

/**
 * The key that signs entitlements in tests (fakeClubApi, as the club API signs them), trusted in
 * place of the cloud environment's keys (jest.setup.ts). Never in the app.
 */
export const TEST_ENTITLEMENT = testEntitlementSigner();
