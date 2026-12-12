import { GetParameterCommand, ParameterNotFound, SSMClient } from '@aws-sdk/client-ssm';
import { type CachedList, cachedListParameter, NO_OPERATORS } from '@huntclub/club-data';
import { errorFields, log } from './log';

const ssm = new SSMClient({});

/** Reads a SecureString from SSM Parameter Store (decrypted). Never log the value. */
export async function readSecureParameter(name: string): Promise<string> {
  const out = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  const value = out.Parameter?.Value;
  if (!value) throw new Error(`SSM parameter ${name} is empty`);
  return value;
}

/** A parameter's value, or undefined when it does not exist. */
async function parameterIfSet(name: string, withDecryption: boolean): Promise<string | undefined> {
  try {
    const out = await ssm.send(
      new GetParameterCommand({ Name: name, WithDecryption: withDecryption }),
    );
    return out.Parameter?.Value;
  } catch (error) {
    if (error instanceof ParameterNotFound) return undefined;
    throw error;
  }
}

/** A plain String or StringList parameter's value, or undefined when it does not exist. */
export const readOptionalParameter = (name: string) => parameterIfSet(name, false);

/** A SecureString's value (decrypted), or undefined when it does not exist. Never log it. */
export const readOptionalSecureParameter = (name: string) => parameterIfSet(name, true);

/**
 * A list from its SSM parameter (`parameterName` empty: nobody on it), cached per container
 * (club-data cachedListParameter). A failed read logs `unreadEvent` with the error's name only,
 * never the list, and leaves the list empty until the next read.
 */
export function listFromParameter(
  parameterName: string,
  unreadEvent: string,
  read: (name: string) => Promise<string | undefined> = readOptionalParameter,
): CachedList {
  if (!parameterName) return NO_OPERATORS;
  return cachedListParameter(() => read(parameterName), {
    onError: (error) => log.error(unreadEvent, errorFields(error)),
  });
}

/** The operator allow-list from its SSM parameter (listFromParameter). */
export const operatorSubsFromParameter = (
  parameterName: string,
  read?: (name: string) => Promise<string | undefined>,
) => listFromParameter(parameterName, 'operator_list_unread', read);
