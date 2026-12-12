// Club API Lambda (Function URL). Configuration comes from the env vars the ApiStack
// sets (API_ENV); the handler itself lives in @huntclub/api.
import {
  clubDataForTable,
  cognitoUsers,
  cognitoVerifier,
  connectStripe,
  createClubApi,
  errorResponse,
  lazyHandler,
  mapPackFileStore,
  mapPackStarter,
  missingEnv,
  operatorSubsFromParameter,
  parseStripePrices,
  readSecureParameter,
  type FunctionUrlEvent,
} from '@huntclub/api';
import { type EntitlementSigner, entitlementSigner } from '@huntclub/shared/entitlement-signer';
import { promised } from '@huntclub/shared';
import { ADMIN_PATH, CHECKOUT_RETURN_PATHS } from '@huntclub/shared/app';
import { API_ENV, CLUB_API_SECRETS, secretParameterEnvVar } from '../../config/types';

const STRIPE_KEY_PARAM = secretParameterEnvVar('stripeApiKey');
const ENTITLEMENT_KEY_PARAM = secretParameterEnvVar('entitlementSigningKey');
const REQUIRED_ENV = [
  API_ENV.envName,
  API_ENV.tableName,
  API_ENV.userPoolId,
  API_ENV.userPoolClientIds,
  API_ENV.webOrigin,
  API_ENV.stripePrices,
  API_ENV.mapPackBuilder,
  API_ENV.mapPackBucket,
  ...CLUB_API_SECRETS.map(secretParameterEnvVar),
];

const env = (name: string) => process.env[name] ?? '';

const run = lazyHandler(() =>
  promised(() => {
    const webOrigin = env(API_ENV.webOrigin);
    let stripe: ReturnType<typeof connectStripe> | undefined;
    let signer: Promise<EntitlementSigner> | undefined;
    return createClubApi({
      // Deleting a pack, its property or its club removes its files under packs/.
      // The operator allow-list is read from SSM on first use and cached per container.
      data: clubDataForTable(env(API_ENV.tableName), {
        packFiles: mapPackFileStore(env(API_ENV.mapPackBucket)),
        operators: operatorSubsFromParameter(env(API_ENV.operatorSubsParam)),
      }),
      verifier: cognitoVerifier({
        userPoolId: env(API_ENV.userPoolId),
        clientIds: env(API_ENV.userPoolClientIds).split(','),
      }),
      // Delete account: the sign-in goes after the account's club data (AdminDeleteUser only).
      users: cognitoUsers(env(API_ENV.userPoolId)),
      // The Stripe key is read only when an admin starts Checkout.
      stripe: async () =>
        (stripe ??= connectStripe(await readSecureParameter(env(STRIPE_KEY_PARAM)))).api,
      checkout: {
        prices: parseStripePrices(env(API_ENV.stripePrices)),
        successUrl: `${webOrigin}${CHECKOUT_RETURN_PATHS.success}`,
        cancelUrl: `${webOrigin}${CHECKOUT_RETURN_PATHS.cancel}`,
        portalReturnUrl: `${webOrigin}${ADMIN_PATH}#/billing`,
      },
      startMapPackBuild: mapPackStarter(env(API_ENV.mapPackBuilder)),
      // Read once per container; a failed read (no key yet) is tried again next time.
      entitlementSigner: () =>
        (signer ??= readSecureParameter(env(ENTITLEMENT_KEY_PARAM))
          .then(entitlementSigner)
          .catch((error: unknown) => {
            signer = undefined;
            throw error;
          })),
    });
  }),
);

export const handler = async (event: FunctionUrlEvent) => {
  const missing = missingEnv(REQUIRED_ENV);
  if (missing.length > 0) return errorResponse('not_configured', `missing ${missing.join(', ')}`);
  return run(event);
};
