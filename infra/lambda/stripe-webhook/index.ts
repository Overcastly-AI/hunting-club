// Stripe webhook Lambda (Function URL). Reads its two secrets from SSM once per
// container, and the product events' settings (its billing events); the handler itself lives in
// @huntclub/api. Never logs bodies or secrets.
import {
  clubDataForTable,
  connectStripe,
  createStripeWebhook,
  errorResponse,
  headerOf,
  lazyHandler,
  notConfiguredResponse,
  parseStripePrices,
  readSecureParameter,
  type FunctionUrlEvent,
} from '@huntclub/api';
import {
  API_ENV,
  STRIPE_WEBHOOK_SECRETS,
  type SecretKey,
  secretParameterEnvVar,
} from '../../config/types';
import { clubDataSettings } from '../clubDataSettings';

const REQUIRED_ENV = [
  API_ENV.envName,
  API_ENV.tableName,
  API_ENV.stripePrices,
  ...STRIPE_WEBHOOK_SECRETS.map(secretParameterEnvVar),
];

const param = (key: SecretKey) =>
  readSecureParameter(process.env[secretParameterEnvVar(key)] ?? '');

const run = lazyHandler(async () => {
  const [apiKey, webhookSecret] = await Promise.all([
    param('stripeApiKey'),
    param('stripeWebhookSecret'),
  ]);
  const stripe = connectStripe(apiKey);
  return createStripeWebhook({
    data: clubDataForTable(process.env[API_ENV.tableName] ?? '', clubDataSettings()),
    verify: stripe.verifier(webhookSecret),
    stripe: stripe.api,
    // The same Price config as Checkout: a subscription's plan comes from its price.
    prices: parseStripePrices(process.env[API_ENV.stripePrices] ?? ''),
  });
});

export const handler = async (event: FunctionUrlEvent) => {
  // Unsigned requests are refused before anything else: no secrets read, no table touched.
  if (!headerOf(event, 'stripe-signature')) return errorResponse('invalid', 'missing signature');
  const misconfigured = notConfiguredResponse(REQUIRED_ENV, (message) =>
    errorResponse('not_configured', message),
  );
  return misconfigured ?? run(event);
};
