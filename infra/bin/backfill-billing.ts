// `npm run backfill-billing -w @huntclub/infra -- --env dev --club <id> [--club <id>]`: fills the
// subscription lifecycle fields and billing events of clubs synced before them, from Stripe test
// mode (infra/README.md, "Billing backfill"). Safe to run twice. Uses the default AWS credentials
// (CloudShell's); reads the Stripe key and the product events' settings from SSM. Prints club ids
// and outcomes only, never a key.
import {
  backfillClubBilling,
  clubDataForTable,
  connectStripe,
  readSecureParameter,
} from '@huntclub/api';
import { configParameterName, getEnvConfig, secretParameterName } from '../config';
import { clubDataSettings } from '../lambda/clubDataSettings';
import { isTestModeKey, parseBackfillArgs } from '../src/backfill/billingArgs';

async function main() {
  const { env, clubIds } = parseBackfillArgs(process.argv.slice(2));
  const config = getEnvConfig(env);
  const apiKey = await readSecureParameter(secretParameterName(config.name, 'stripeApiKey'));
  if (!isTestModeKey(apiKey)) throw new Error('refusing to backfill: not a Stripe test-mode key');
  const settings = clubDataSettings(undefined, {
    secret: (key) => secretParameterName(config.name, key),
    config: (key) => configParameterName(config.name, key),
  });
  const deps = {
    data: clubDataForTable(config.clubTableName, settings),
    stripe: connectStripe(apiKey).api,
    prices: config.stripe.prices,
  };
  for (const clubId of clubIds) {
    console.log(`${clubId}: ${await backfillClubBilling(deps, clubId)}`);
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
