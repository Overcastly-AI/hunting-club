import { GetParameterCommand, ParameterNotFound, SSMClient } from '@aws-sdk/client-ssm';
import { cachedOperatorSubs, NO_OPERATORS, type OperatorSubs } from '@huntclub/club-data';
import { logLine } from './http';

const ssm = new SSMClient({});

/** Reads a SecureString from SSM Parameter Store (decrypted). Never log the value. */
export async function readSecureParameter(name: string): Promise<string> {
  const out = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  const value = out.Parameter?.Value;
  if (!value) throw new Error(`SSM parameter ${name} is empty`);
  return value;
}

/** A plain String or StringList parameter's value, or undefined when it does not exist. */
export async function readOptionalParameter(name: string): Promise<string | undefined> {
  try {
    const out = await ssm.send(new GetParameterCommand({ Name: name }));
    return out.Parameter?.Value;
  } catch (error) {
    if (error instanceof ParameterNotFound) return undefined;
    throw error;
  }
}

/**
 * The operator allow-list from its SSM parameter (`parameterName` empty: nobody), cached per
 * container (club-data cachedOperatorSubs). A failed read logs the error's name only, never the
 * list, and leaves nobody an operator until the next read.
 */
export function operatorSubsFromParameter(
  parameterName: string,
  read: (name: string) => Promise<string | undefined> = readOptionalParameter,
): OperatorSubs {
  if (!parameterName) return NO_OPERATORS;
  return cachedOperatorSubs(() => read(parameterName), {
    onError: (error) =>
      logLine({
        level: 'error',
        msg: 'operator_list_unread',
        error: error instanceof Error ? error.name : 'unknown',
      }),
  });
}
