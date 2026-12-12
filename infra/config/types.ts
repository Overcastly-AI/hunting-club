import type { StripePrices } from '@huntclub/shared';
/** Project-wide constants used by every environment. */
export const PROJECT = 'hunt-club-mesh';

/**
 * Secrets each Lambda may read. Values live only in SSM Parameter Store as SecureString
 * parameters (standard tier, free; encrypted with the default aws/ssm key).
 */
export type SecretKey =
  'stripeWebhookSecret' | 'stripeApiKey' | 'entitlementSigningKey' | 'eventUserKey';

const SECRET_SLUGS: Record<SecretKey, string> = {
  stripeWebhookSecret: 'stripe-webhook-secret',
  stripeApiKey: 'stripe-api-key',
  /** Ed25519 private key (PKCS#8 PEM) that signs club entitlements; its public key is in cloud.ts. */
  entitlementSigningKey: 'entitlement-signing-key',
  /**
   * The key of the product events' userHash (HMAC-SHA256 of an account's Cognito sub; club-data
   * productEvents.ts): at least 32 characters, e.g. `openssl rand -base64 32`. Unset: no events.
   */
  eventUserKey: 'event-user-key',
};

/**
 * Secrets the Stripe webhook Lambda may read (docs/research/stripe-and-auth.md §4), and the
 * product events' key: its billing events are recorded only where the key is set.
 */
export const STRIPE_WEBHOOK_SECRETS: readonly SecretKey[] = [
  'stripeWebhookSecret',
  'stripeApiKey',
  'eventUserKey',
];

/**
 * Secrets the club API may read: the Stripe key, only for creating Checkout Sessions, the key
 * that signs entitlements, and the product events' userHash key.
 */
export const CLUB_API_SECRETS: readonly SecretKey[] = [
  'stripeApiKey',
  'entitlementSigningKey',
  'eventUserKey',
];

/** Secrets the map-pack builder may read: the userHash key (its map_pack_built event). */
export const MAP_PACK_BUILDER_SECRETS: readonly SecretKey[] = ['eventUserKey'];

/** The comp-plans Lambda: its events' key (comp_granted, comp_ended need it set to be recorded). */
export const COMP_PLANS_SECRETS: readonly SecretKey[] = ['eventUserKey'];

/** Env var that carries a parameter's NAME (never its value), e.g. STRIPE_WEBHOOK_SECRET_PARAM. */
const parameterEnvVar = (key: string) =>
  `${key.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}_PARAM`;

/** Env var that carries a secret's parameter NAME (never its value). */
export function secretParameterEnvVar(key: SecretKey): string {
  return parameterEnvVar(key);
}

/** Environment variable names the API Lambdas read; the stacks set them from here. */
export const API_ENV = {
  envName: 'ENV_NAME',
  tableName: 'TABLE_NAME',
  userPoolId: 'USER_POOL_ID',
  userPoolClientIds: 'USER_POOL_CLIENT_IDS',
  /** https origin of the web admin page (Checkout returns there). */
  webOrigin: 'WEB_ORIGIN',
  /** JSON object: plan id → Stripe Price id. */
  stripePrices: 'STRIPE_PRICES',
  /** Name of the comp-plans Lambda (the club API runs an operator's grant through it). */
  compPlans: 'COMP_PLANS_FUNCTION',
  /** Name of the map-pack builder Lambda (the club API starts it). */
  mapPackBuilder: 'MAP_PACK_BUILDER_FUNCTION',
  /** Bucket the map-pack builder writes packs/ into (the web stack's bucket). */
  mapPackBucket: 'MAP_PACK_BUCKET',
  /** The tile bucket (TileJSON copy, our archives) and the tile host's https origin. */
  tileBucket: 'TILE_BUCKET',
  tileHost: 'TILE_HOST',
} as const;

/**
 * The tile host's bucket: our copy of OpenFreeMap's TileJSON and our pre-built archives (the
 * contours, public land: HOSTED_ARCHIVES), tiles-stack.ts.
 */
export const tileBucketName = (config: Pick<EnvConfig, 'name' | 'account'>): string =>
  `${PROJECT}-tiles-${config.name}-${config.account}`;

/**
 * The role the archive build workflows (Contours, Public land) assume (GitHub OIDC) to upload a
 * build: it may only write under the hosted archives' prefixes in the tile bucket.
 */
export const tileUploadRoleName = (config: Pick<EnvConfig, 'name'>): string =>
  `${PROJECT}-tiles-upload-${config.name}`;

/** Every SSM parameter of an environment: `/hunt-club-mesh/<env>/<slug>` (owner decision 2026-11-26). */
const parameterPath = (env: string, slug: string) => `/${PROJECT}/${env}/${slug}`;

/** SSM parameter name for a secret: `/hunt-club-mesh/<env>/<name>`. */
export function secretParameterName(env: string, key: SecretKey): string {
  return parameterPath(env, SECRET_SLUGS[key]);
}

/**
 * Plain (not secret) settings a Lambda reads from SSM Parameter Store: String or StringList
 * parameters created outside CDK (values stay out of the repo; infra/README.md says how).
 * - operatorSubs: the Cognito subs of the operator (product owner) accounts, club-data
 *   isOperator. Missing or empty: nobody is an operator.
 * - internalAccounts: the internal and test accounts left out of product metrics (club-data
 *   productEvents.ts): Cognito subs, club ids and emails, comma separated. Missing or empty:
 *   nobody is internal but the +uitest and +huntclubuat addresses (INTERNAL_EMAIL_TAGS).
 */
export type ConfigParameterKey = 'operatorSubs' | 'internalAccounts';

const CONFIG_PARAMETER_SLUGS: Record<ConfigParameterKey, string> = {
  operatorSubs: 'operator-subs',
  internalAccounts: 'internal-accounts',
};

/**
 * Plain settings every Lambda with club data reads (the club API, the map-pack builder and the
 * Stripe webhook): the operator allow-list (an operator is internal too, and so is a club one
 * made) and the internal accounts.
 */
export const CLUB_DATA_CONFIG: readonly ConfigParameterKey[] = ['operatorSubs', 'internalAccounts'];

/**
 * The metrics Lambda (product order item 6) reads only the internal accounts, to leave them out:
 * no secret, and no operator list (an operator's own events are already marked internal).
 */
export const METRICS_CONFIG: readonly ConfigParameterKey[] = ['internalAccounts'];

/** Env var that carries a plain setting's parameter NAME, e.g. OPERATOR_SUBS_PARAM. */
export function configParameterEnvVar(key: ConfigParameterKey): string {
  return parameterEnvVar(key);
}

/** SSM parameter name for a plain setting, e.g. `/hunt-club-mesh/dev/operator-subs`. */
export function configParameterName(env: string, key: ConfigParameterKey): string {
  return parameterPath(env, CONFIG_PARAMETER_SLUGS[key]);
}

/** The Lambdas behind public (authType NONE) Function URLs, api-stack.ts. */
export const PUBLIC_FUNCTIONS = ['clubApi', 'stripeWebhook', 'siteForms'] as const;
export type PublicFunction = (typeof PUBLIC_FUNCTIONS)[number];

/**
 * Lambda refuses a reservation that leaves less than this much of the account's concurrency
 * unreserved (the deploy fails), so reservations must fit under accountLimit minus this.
 */
export const UNRESERVED_CONCURRENCY_MINIMUM = 100;

/** The security review's caps (SEC-007): enough for club traffic, small enough to bound a flood. */
export const SUGGESTED_RESERVED_CONCURRENCY: Readonly<Record<PublicFunction, number>> = {
  clubApi: 50,
  stripeWebhook: 10,
  siteForms: 5,
};

/** Everything that differs between environments. One file per environment in this folder. */
export interface EnvConfig {
  /** Short environment name, used in stack names, tags and secret names. */
  readonly name: string;
  readonly account: string;
  readonly region: string;
  /** Web admin page and universal-link domain (served by CloudFront). */
  readonly domainName: string;
  /** Whether search engines may index the web page (robots.txt). Only production should. */
  readonly searchIndexing: boolean;
  /** Route 53 hosted zone that holds `domainName`. */
  readonly hostedZoneId: string;
  /** ACM certificate in us-east-1 covering `domainName` (CloudFront requires us-east-1). */
  readonly certificateArn: string;
  /**
   * The club table and Cognito user pool. They are owned by a CloudFormation stack built
   * outside this repo (`dataStackName`); CDK only references them by these identifiers.
   */
  readonly dataStackName: string;
  /** Name of the club table; its ARN is derived from the env's account and region. */
  readonly clubTableName: string;
  /** Stripe (test mode in dev). */
  readonly stripe: {
    /**
     * Stripe Price id per plan id (club-data PLACEHOLDER_PLANS) and billing interval;
     * Checkout answers 503 without one.
     */
    readonly prices: StripePrices;
  };
  readonly cognito: {
    readonly userPoolId: string;
    /** Expo app client (USER_AUTH). */
    readonly appClientId: string;
    /** Web admin page client; set once it exists. */
    readonly webClientId?: string;
  };
  /**
   * GitHub OIDC: the account's provider for token.actions.githubusercontent.com (created by the
   * owner's operator) and the token subject of this repo's environment, which the Contours
   * workflow's upload role trusts (the same subject as the deploy role's).
   */
  readonly github: {
    readonly oidcProviderArn: string;
    readonly oidcSubject: string;
  };
  /**
   * Universal / app link verification. Files are only published once these are known:
   * Apple needs the developer Team ID; Android needs the signing certificates' SHA-256
   * fingerprints (from `eas credentials` / Play App Signing).
   */
  readonly appLinks: {
    readonly appleTeamId?: string;
    readonly androidSha256CertFingerprints: readonly string[];
  };
  /**
   * Reserved concurrency for the public Function URL Lambdas (SEC-007): caps what a flood can
   * cost and keeps it from starving the account's other functions. Set it only with the account's
   * confirmed concurrency limit (`aws lambda get-account-settings`: ConcurrentExecutions). A new
   * account's limit can be 10, where any reservation fails the deploy, so while it is unknown this
   * stays unset and the functions share the account's pool (the failure alarms still apply).
   */
  readonly lambdaConcurrency?: {
    readonly accountLimit: number;
    readonly reserved: Readonly<Record<PublicFunction, number>>;
  };
  /** Email that the alarms' SNS topic sends to; unset, the topic has no subscriber in code. */
  readonly alarmEmail?: string;
}

/**
 * A public Function URL Lambda's reserved concurrency, or undefined while the environment sets
 * none. Throws at synth (never at deploy) when the reservations would not fit the account.
 */
export function reservedConcurrency(
  config: Pick<EnvConfig, 'name' | 'lambdaConcurrency'>,
  fn: PublicFunction,
): number | undefined {
  const concurrency = config.lambdaConcurrency;
  if (!concurrency) return undefined;
  const total = PUBLIC_FUNCTIONS.reduce((sum, name) => sum + concurrency.reserved[name], 0);
  if (concurrency.accountLimit - total < UNRESERVED_CONCURRENCY_MINIMUM) {
    throw new Error(
      `${config.name}: reserving ${total} of ${concurrency.accountLimit} concurrent executions ` +
        `leaves under ${UNRESERVED_CONCURRENCY_MINIMUM} unreserved; Lambda would refuse the deploy`,
    );
  }
  return concurrency.reserved[fn];
}

/** Cognito client IDs the club API accepts, in a fixed order (app, then web once configured). */
export function userPoolClientIds(config: { readonly cognito: EnvConfig['cognito'] }): string[] {
  return [config.cognito.appClientId, config.cognito.webClientId].filter((id): id is string =>
    Boolean(id),
  );
}
