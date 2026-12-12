// The billing backfill's command line (bin/backfill-billing.ts; infra/README.md "Billing
// backfill"): the environment and the clubs, each by id.
import { parseArgs } from 'node:util';
import { idSchema } from '@huntclub/shared';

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
