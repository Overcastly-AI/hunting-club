/**
 * The public keys whose signed entitlements this app accepts: the club API's for this app's cloud
 * environment (@huntclub/shared/cloud). Its own module so tests can trust a test key instead
 * (jest.setup.ts); never a test key here.
 */
import { ENVIRONMENT } from './environment';

export const TRUSTED_ENTITLEMENT_KEYS: readonly string[] = ENVIRONMENT.entitlementKeys ?? [];
