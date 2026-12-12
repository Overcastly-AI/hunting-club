// The billing backfill's command line (bin/backfill-billing.ts; infra/README.md "Billing
// backfill"): the environment and the clubs, each by id.
import { parseArgs } from 'node:util';
import { idSchema } from '@huntclub/shared';
import { type EnvConfig, getEnvConfig, secretParameterName } from '../../config';

export function parseBackfillArgs(argv: string[]): { env: string; clubIds: string[] } {
  const { values } = parseArgs({
    args: argv,
    options: { env: { type: 'string' }, club: { type: 'string', multiple: true } },
    strict: true,
  });
  if (!values.env) throw new Error('--env is required (e.g. --env dev)');
  const clubIds = values.club ?? [];
  if (clubIds.length === 0) throw new Error('at least one --club <club id> is required');
  const bad = clubIds.filter((id) => !idSchema.safeParse(id).success);
  if (bad.length > 0) throw new Error(`not a club id: ${bad.join(', ')}`);
  return { env: values.env, clubIds: [...new Set(clubIds)] };
}

/** Stripe test-mode secret or restricted keys only: the backfill is for the dev test clubs. */
export const isTestModeKey = (apiKey: string) => /^(sk|rk)_test_/.test(apiKey);

/** What the backfill touches outside this file: SSM, the club table and Stripe, and the output. */
export interface BackfillIo {
  readSecret: (name: string) => Promise<string>;
  /** The backfill of one club, over the environment's table and Stripe with this key. */
  connect: (config: EnvConfig, stripeApiKey: string) => (clubId: string) => Promise<string>;
  print: (line: string) => void;
}

/**
 * Runs the backfill for the clubs on the command line: reads the environment's Stripe key from
 * SSM, refuses any but a test-mode one, and prints each club's outcome (never a key).
 */
export async function runBillingBackfill(argv: string[], io: BackfillIo): Promise<void> {
  const { env, clubIds } = parseBackfillArgs(argv);
  const config = getEnvConfig(env);
  const apiKey = await io.readSecret(secretParameterName(config.name, 'stripeApiKey'));
  if (!isTestModeKey(apiKey)) throw new Error('refusing to backfill: not a Stripe test-mode key');
  const backfill = io.connect(config, apiKey);
  for (const clubId of clubIds) io.print(`${clubId}: ${await backfill(clubId)}`);
}
