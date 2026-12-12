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
import { configParameterName, secretParameterName } from '../config';
import { clubDataSettings } from '../lambda/clubDataSettings';
import { runBillingBackfill } from '../src/backfill/billingBackfill';

runBillingBackfill(process.argv.slice(2), {
  readSecret: readSecureParameter,
  connect: (config, apiKey) => {
    const settings = clubDataSettings(undefined, {
      secret: (key) => secretParameterName(config.name, key),
      config: (key) => configParameterName(config.name, key),
    });
    const deps = {
      data: clubDataForTable(config.clubTableName, settings),
      stripe: connectStripe(apiKey).api,
      prices: config.stripe.prices,
    };
    return (clubId) => backfillClubBilling(deps, clubId);
  },
  print: (line) => console.log(line),
}).catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
