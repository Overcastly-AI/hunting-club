/**
 * Product events' production wiring (club-data productEvents.ts) for the club API and the map-pack
 * builder: the userHash key from its SSM SecureString, the internal-accounts list from its plain
 * SSM parameter, and the logger for a failed recording (the error's name only, never the event,
 * the key or a userHash). Both parameters are created outside CDK (infra/README.md); with no key
 * set, no events are recorded.
 */
import { cachedValue, type ProductEventsOptions, type UserProfile } from '@huntclub/club-data';
import { errorFields, log } from './log';
import { listFromParameter, readOptionalParameter, readOptionalSecureParameter } from './secrets';

/** The shortest userHash key taken (characters): a random 32-byte key in base64 is 44. */
export const USER_KEY_MIN_LENGTH = 32;

export interface ProductEventParameters {
  /** The userHash key's SecureString name; empty: no product events. */
  userKeyParam: string;
  /** The internal accounts' parameter name (subs, club ids, emails); empty: nobody. */
  internalAccountsParam: string;
  /** The user pool's account (the club API: account_created and its email's internal flag). */
  userProfile?: (userId: string) => Promise<UserProfile | null>;
}

export interface ParameterReaders {
  secure: (name: string) => Promise<string | undefined>;
  plain: (name: string) => Promise<string | undefined>;
}

const SSM_READERS: ParameterReaders = {
  secure: readOptionalSecureParameter,
  plain: readOptionalParameter,
};

/**
 * The internal-accounts list (subs, club ids, emails) from its plain SSM parameter (empty name:
 * nobody), cached per container: the product events' internal flag and the metrics job's.
 */
export const internalAccountsFromParameter = (
  parameterName: string,
  read: ParameterReaders['plain'] = readOptionalParameter,
) => listFromParameter(parameterName, 'internal_list_unread', read);

/**
 * The product events' options, or undefined where no key parameter is named. The key is read on
 * first use and cached per container; a missing (or too short) key means no events. A failed read
 * is not cached: recording logs it, and Delete account fails, to be sent again.
 */
export function productEventsFromParameters(
  params: ProductEventParameters,
  read: ParameterReaders = SSM_READERS,
): ProductEventsOptions | undefined {
  if (!params.userKeyParam) return undefined;
  const userKey = cachedValue(async () => {
    const value = await read.secure(params.userKeyParam);
    if (value === undefined) return undefined;
    if (value.length < USER_KEY_MIN_LENGTH) {
      log.error('event_user_key_too_short', { minLength: USER_KEY_MIN_LENGTH });
      return undefined;
    }
    return Buffer.from(value, 'utf8');
  });
  return {
    userKey,
    internalAccounts: internalAccountsFromParameter(params.internalAccountsParam, read.plain),
    ...(params.userProfile ? { userProfile: params.userProfile } : {}),
    onError: (error) => log.error('product_event_unrecorded', errorFields(error)),
  };
}
