// What the Lambdas that run club data read from SSM (env vars carry the parameter NAMES, set by
// api-stack.ts): the operator allow-list, and the product events' userHash key and internal
// accounts. Built once per container, so each is read once and cached.
import {
  operatorSubsFromParameter,
  productEventsFromParameters,
  type ProductEventParameters,
} from '@huntclub/api';
import type { ClubDataOptions } from '@huntclub/club-data';
import { configParameterEnvVar, secretParameterEnvVar } from '../config/types';

const env = (name: string) => process.env[name] ?? '';

/** The operator list and the product events; `userProfile` where the Lambda may read accounts. */
export function clubDataSettings(
  userProfile?: ProductEventParameters['userProfile'],
): Pick<ClubDataOptions, 'operators' | 'events'> {
  const events = productEventsFromParameters({
    userKeyParam: env(secretParameterEnvVar('eventUserKey')),
    internalAccountsParam: env(configParameterEnvVar('internalAccounts')),
    ...(userProfile ? { userProfile } : {}),
  });
  return {
    operators: operatorSubsFromParameter(env(configParameterEnvVar('operatorSubs'))),
    ...(events ? { events } : {}),
  };
}
