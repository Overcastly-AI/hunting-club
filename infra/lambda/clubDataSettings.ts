// What the Lambdas that run club data read from SSM (env vars carry the parameter NAMES, set by
// api-stack.ts): the operator allow-list, and the product events' userHash key and internal
// accounts. Built once per container, so each is read once and cached.
import {
  operatorSubsFromParameter,
  productEventsFromParameters,
  type ProductEventParameters,
} from '@huntclub/api';
import type { ClubDataOptions } from '@huntclub/club-data';
import {
  type ConfigParameterKey,
  configParameterEnvVar,
  type SecretKey,
  secretParameterEnvVar,
} from '../config/types';

/** Where the parameters' names come from. */
export interface ParameterNames {
  secret: (key: SecretKey) => string;
  config: (key: ConfigParameterKey) => string;
}

const env = (name: string) => process.env[name] ?? '';

/** A Lambda's: from the env vars api-stack.ts sets. */
const FROM_ENV: ParameterNames = {
  secret: (key) => env(secretParameterEnvVar(key)),
  config: (key) => env(configParameterEnvVar(key)),
};

/**
 * The operator list and the product events; `userProfile` where the Lambda may read accounts.
 * `names`: a script's own (the billing backfill), else the Lambda's env vars.
 */
export function clubDataSettings(
  userProfile?: ProductEventParameters['userProfile'],
  names: ParameterNames = FROM_ENV,
): Pick<ClubDataOptions, 'operators' | 'events'> {
  const events = productEventsFromParameters({
    userKeyParam: names.secret('eventUserKey'),
    internalAccountsParam: names.config('internalAccounts'),
    ...(userProfile ? { userProfile } : {}),
  });
  return {
    operators: operatorSubsFromParameter(names.config('operatorSubs')),
    ...(events ? { events } : {}),
  };
}
