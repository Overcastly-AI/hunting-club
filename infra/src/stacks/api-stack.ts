import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import type { Construct } from 'constructs';
import {
  PARTITION_PREFIXES,
  RATE_SALT_PREFIXES,
  SITE_ANALYTICS_PREFIXES,
  SITE_FORM_PREFIXES,
} from '@huntclub/club-data';
import { APP_NAME, httpsOrigin } from '@huntclub/shared/app';
import { MAP_PACK_BUILD, MAP_PACKS_PREFIX } from '@huntclub/shared/maps';
import {
  API_ENV,
  CLUB_API_CONFIG,
  CLUB_API_SECRETS,
  type ConfigParameterKey,
  configParameterName,
  PUBLIC_FUNCTIONS,
  type PublicFunction,
  reservedConcurrency,
  STRIPE_WEBHOOK_SECRETS,
  type SecretKey,
  secretParameterName,
  secretParameterEnvVar,
  userPoolClientIds,
  type EnvConfig,
} from '../../config';
import { FailureAlarms } from '../constructs/failure-alarms';
import { NodeLambda } from '../constructs/node-lambda';

export interface ApiStackProps extends StackProps {
  readonly config: EnvConfig;
  /** The web stack's bucket: map packs go under packs/ and are served by its CloudFront. */
  readonly packBucket: s3.IBucket;
}

/** Item actions the map-pack builder needs to settle a pack and release the club's lock. */
export const MAP_PACK_BUILDER_TABLE_ACTIONS = [
  'dynamodb:GetItem',
  'dynamodb:UpdateItem',
  'dynamodb:DeleteItem',
];

/**
 * Lets a function list and delete map pack files, under packs/ only, as the builder writes them
 * (club-data packFiles.ts scopes each removal to one pack's or one club's prefix).
 */
function grantPackFileRemoval(bucket: s3.IBucket, fn: lambda.IFunction): void {
  bucket.grantDelete(fn, `${MAP_PACKS_PREFIX}*`);
  fn.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['s3:ListBucket'],
      resources: [bucket.bucketArn],
      conditions: { StringLike: { 's3:prefix': [`${MAP_PACKS_PREFIX}*`] } },
    }),
  );
}

/** ARN of the externally owned club table, in the stack's (explicit) account and region. */
export function clubTableArn(stack: Stack, config: EnvConfig): string {
  return stack.formatArn({
    service: 'dynamodb',
    resource: 'table',
    resourceName: config.clubTableName,
  });
}

/** Env vars carrying the secrets' parameter NAMES (never values). */
function secretEnvironment(config: EnvConfig, keys: readonly SecretKey[]): Record<string, string> {
  return Object.fromEntries(
    keys.map((key) => [secretParameterEnvVar(key), secretParameterName(config.name, key)]),
  );
}

/**
 * Least privilege: the function reads exactly these SecureString parameters (created
 * outside CDK, so values never touch the repo), and decrypts them only through SSM,
 * only for those parameters (SSM puts the parameter ARN in the KMS encryption context).
 */
function grantSecretReads(fn: NodeLambda, config: EnvConfig, keys: readonly SecretKey[]) {
  const stack = Stack.of(fn);
  const parameters = keys.map((key) =>
    ssm.StringParameter.fromSecureStringParameterAttributes(fn, `Secret-${key}`, {
      parameterName: secretParameterName(config.name, key),
    }),
  );
  for (const parameter of parameters) parameter.grantRead(fn.function);
  fn.function.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['kms:Decrypt'],
      resources: [stack.formatArn({ service: 'kms', resource: 'key', resourceName: '*' })],
      conditions: {
        StringEquals: {
          'kms:ViaService': `ssm.${stack.region}.amazonaws.com`,
          'kms:EncryptionContext:PARAMETER_ARN': parameters.map((p) => p.parameterArn),
        },
      },
    }),
  );
}

/**
 * Lets the function read exactly this plain parameter (ssm:GetParameter on its ARN only). It is
 * created outside CDK; no KMS grant, since a String or StringList is not encrypted.
 */
function grantConfigRead(fn: NodeLambda, config: EnvConfig, key: ConfigParameterKey) {
  const stack = Stack.of(fn);
  fn.function.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['ssm:GetParameter'],
      resources: [
        stack.formatArn({
          service: 'ssm',
          resource: 'parameter',
          // The ARN carries the name without its leading slash.
          resourceName: configParameterName(config.name, key).slice(1),
        }),
      ],
    }),
  );
}

/**
 * Data actions the club API needs (no Scan, no streams, no table management): club-data's
 * db.ts helpers (Get, Query, Put, Update, Delete, TransactWriteItems, whose items IAM checks
 * as Put/Update/Delete/ConditionCheck). No Batch*: no club API path uses them (deleteClub's
 * BatchWriteItem is service-only and no Lambda calls it).
 */
export const CLUB_API_TABLE_ACTIONS = [
  'dynamodb:GetItem',
  'dynamodb:Query',
  'dynamodb:PutItem',
  'dynamodb:UpdateItem',
  'dynamodb:DeleteItem',
  'dynamodb:ConditionCheckItem',
];

/** Partition keys of the billing items (subscriptions, processed Stripe events). */
export const BILLING_LEADING_KEYS = Object.values(PARTITION_PREFIXES).map((p) => `${p}*`);

/** What the club API may do in the user pool: delete an account's sign-in (DELETE /me). */
export const CLUB_API_USER_POOL_ACTIONS = ['cognito-idp:AdminDeleteUser'];

/**
 * Writes the club API may never make to billing partitions: only the Stripe webhook writes
 * them (club-data applyStripeEvent). The club API still reads them (GetItem) and checks them
 * in transactions (ConditionCheckItem: claimTrial, stillOpen).
 */
export const CLUB_API_DENIED_BILLING_ACTIONS = [
  'dynamodb:PutItem',
  'dynamodb:UpdateItem',
  'dynamodb:DeleteItem',
  'dynamodb:BatchWriteItem',
];

/** Item actions the Stripe webhook needs to record events and upsert subscriptions. */
export const STRIPE_WEBHOOK_TABLE_ACTIONS = [
  'dynamodb:GetItem',
  'dynamodb:PutItem',
  'dynamodb:UpdateItem',
  'dynamodb:ConditionCheckItem',
];

/**
 * Item actions the site forms need (club-data siteForms.ts): PutItem for a sign-up, a message and
 * a counted send, Query to count a caller's sends. No GetItem, no Update or Delete, no Scan.
 */
export const SITE_FORMS_TABLE_ACTIONS = ['dynamodb:PutItem', 'dynamodb:Query'];

/** Partition keys of the site forms' items: the only ones the site-forms Lambda may touch. */
export const SITE_FORM_LEADING_KEYS = Object.values(SITE_FORM_PREFIXES).map((p) => `${p}*`);

/**
 * Item actions the site's visit counts need (club-data siteAnalytics.ts): UpdateItem only, an ADD
 * to a day's counter and to a caller's rate-window count. No Put, Get, Query, Delete or Scan.
 */
export const SITE_ANALYTICS_TABLE_ACTIONS = ['dynamodb:UpdateItem'];

/**
 * Item actions on the daily rate-limit salt (club-data rateKey.ts): GetItem to read the day's,
 * PutItem to make it if it is not there yet (conditional). No Query, Update, Delete or Scan.
 */
export const RATE_SALT_TABLE_ACTIONS = ['dynamodb:GetItem', 'dynamodb:PutItem'];

/** Partition keys of the rate-limit salts: only the site-forms Lambda reads or makes them. */
export const RATE_SALT_LEADING_KEYS = Object.values(RATE_SALT_PREFIXES).map((p) => `${p}*`);

/** Partition keys of the visit counts: the site-forms Lambda adds to them, nothing else. */
export const SITE_ANALYTICS_LEADING_KEYS = Object.values(SITE_ANALYTICS_PREFIXES).map(
  (p) => `${p}*`,
);

/**
 * Pay-per-use HTTP endpoints: Lambda Function URLs, no API Gateway.
 * - Club API: every request must carry a Cognito access token (checked in the handler).
 * - Stripe webhook: public (Stripe signs requests); may touch only billing partitions.
 * - Site forms: public; may touch only the site-form partitions (SITE_FORM_PREFIXES), and add
 *   to the site's visit counts (SITE_ANALYTICS_PREFIXES).
 * Both handlers are stubs until Milestone 9 wires real logic.
 */
export class ApiStack extends Stack {
  readonly clubApi: NodeLambda;
  readonly mapPackBuilder: NodeLambda;
  readonly clubApiUrl: lambda.FunctionUrl;
  readonly stripeWebhook: NodeLambda;
  readonly stripeWebhookUrl: lambda.FunctionUrl;
  readonly siteForms: NodeLambda;
  readonly siteFormsUrl: lambda.FunctionUrl;
  /** The public functions' failure alarms and their topic (config.alarmEmail subscribes). */
  readonly alarms: FailureAlarms;
  /** The Lambdas behind public Function URLs, by name. */
  readonly publicFunctions: Readonly<Record<PublicFunction, NodeLambda>>;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);
    const { config } = props;

    // Referenced, not created: the table and user pool belong to config.dataStackName.
    const table = dynamodb.Table.fromTableAttributes(this, 'ClubTable', {
      tableArn: clubTableArn(this, config),
      grantIndexPermissions: true,
    });
    const userPool = cognito.UserPool.fromUserPoolId(this, 'Users', config.cognito.userPoolId);
    const clientIds = userPoolClientIds(config);
    // Checkout picks a price by plan and interval; the webhook maps a price back to its plan.
    const stripePrices = JSON.stringify(config.stripe.prices);

    this.alarms = new FailureAlarms(this, 'Alarms', {
      displayName: `${APP_NAME} ${config.name} alarms`,
      email: config.alarmEmail,
    });

    // ---- Map-pack builder (on demand: the club API invokes it asynchronously) -----------
    this.mapPackBuilder = new NodeLambda(this, 'MapPackBuilder', {
      entry: 'map-pack-builder',
      // The shared tile cap is derived from this budget (MAP_PACK_LIMITS).
      timeout: Duration.seconds(MAP_PACK_BUILD.timeoutSeconds),
      memorySize: 1024,
      environment: {
        [API_ENV.envName]: config.name,
        [API_ENV.tableName]: table.tableName,
        [API_ENV.mapPackBucket]: props.packBucket.bucketName,
        [API_ENV.webOrigin]: httpsOrigin(config.domainName),
      },
    });
    // No retries (a failed build is recorded on the pack; the admin can start another).
    // One build at a time account-wide is a lock item in the table (club-data), not
    // reserved concurrency, which new accounts' concurrency limit may refuse.
    this.mapPackBuilder.function.configureAsyncInvoke({
      retryAttempts: 0,
      maxEventAge: Duration.seconds(MAP_PACK_BUILD.lockSeconds),
    });
    props.packBucket.grantPut(this.mapPackBuilder.function, `${MAP_PACKS_PREFIX}*`);
    // A pack deleted while it built: the builder removes the files it uploaded (club-data
    // mapPacks.ts settle), so they are never left behind.
    grantPackFileRemoval(props.packBucket, this.mapPackBuilder.function);
    table.grant(this.mapPackBuilder.function, ...MAP_PACK_BUILDER_TABLE_ACTIONS);

    // ---- Club API ----------------------------------------------------------------
    this.clubApi = new NodeLambda(this, 'ClubApi', {
      entry: 'club-api',
      reservedConcurrentExecutions: reservedConcurrency(config, 'clubApi'),
      environment: {
        [API_ENV.envName]: config.name,
        [API_ENV.tableName]: table.tableName,
        [API_ENV.userPoolId]: userPool.userPoolId,
        [API_ENV.userPoolClientIds]: clientIds.join(','),
        [API_ENV.webOrigin]: httpsOrigin(config.domainName),
        [API_ENV.stripePrices]: stripePrices,
        [API_ENV.mapPackBuilder]: this.mapPackBuilder.function.functionName,
        [API_ENV.mapPackBucket]: props.packBucket.bucketName,
        [API_ENV.operatorSubsParam]: configParameterName(config.name, 'operatorSubs'),
        ...secretEnvironment(config, CLUB_API_SECRETS),
      },
    });
    this.mapPackBuilder.function.grantInvoke(this.clubApi.function);
    // Delete account (DELETE /me): the club API deletes the caller's own sign-in, and nothing
    // else in the pool (one action, on the referenced pool only; the data stack owns the pool).
    userPool.grant(this.clubApi.function, ...CLUB_API_USER_POOL_ACTIONS);
    // Deleting a pack, its property or its club removes its files.
    grantPackFileRemoval(props.packBucket, this.clubApi.function);
    grantSecretReads(this.clubApi, config, CLUB_API_SECRETS);
    // The operator allow-list (club-data isOperator); a missing parameter means nobody.
    for (const key of CLUB_API_CONFIG) grantConfigRead(this.clubApi, config, key);
    // Table and its indexes; permissions per club are enforced in the API (tested in M9).
    table.grant(this.clubApi.function, ...CLUB_API_TABLE_ACTIONS);
    // But never a billing write: IAM checks each item's partition key (dynamodb:LeadingKeys),
    // also for every item of a TransactWriteItems.
    this.clubApi.function.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.DENY,
        actions: CLUB_API_DENIED_BILLING_ACTIONS,
        resources: [table.tableArn],
        conditions: { 'ForAnyValue:StringLike': { 'dynamodb:LeadingKeys': BILLING_LEADING_KEYS } },
      }),
    );
    // The site's visit counts are read-only to the club API (the operator's report): only the
    // site-forms Lambda adds to them.
    this.clubApi.function.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.DENY,
        actions: CLUB_API_DENIED_BILLING_ACTIONS,
        resources: [table.tableArn],
        conditions: {
          'ForAnyValue:StringLike': { 'dynamodb:LeadingKeys': SITE_ANALYTICS_LEADING_KEYS },
        },
      }),
    );
    // Nor may it read or write the rate-limit salts: a salt and a stored key would give back IPs.
    this.clubApi.function.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.DENY,
        actions: CLUB_API_TABLE_ACTIONS,
        resources: [table.tableArn],
        conditions: {
          'ForAnyValue:StringLike': { 'dynamodb:LeadingKeys': RATE_SALT_LEADING_KEYS },
        },
      }),
    );
    // Cognito can't authorize Function URLs directly: the handler verifies the JWT.
    this.clubApiUrl = this.clubApi.function.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      cors: {
        allowedOrigins: [httpsOrigin(config.domainName)],
        allowedMethods: [lambda.HttpMethod.ALL],
        allowedHeaders: ['authorization', 'content-type'],
      },
    });

    // ---- Stripe webhook --------------------------------------------------------------
    this.stripeWebhook = new NodeLambda(this, 'StripeWebhook', {
      entry: 'stripe-webhook',
      reservedConcurrentExecutions: reservedConcurrency(config, 'stripeWebhook'),
      environment: {
        [API_ENV.envName]: config.name,
        [API_ENV.tableName]: table.tableName,
        [API_ENV.stripePrices]: stripePrices,
        ...secretEnvironment(config, STRIPE_WEBHOOK_SECRETS),
      },
    });
    grantSecretReads(this.stripeWebhook, config, STRIPE_WEBHOOK_SECRETS);

    // Only items whose partition key starts with a billing prefix (subscriptions, processed
    // Stripe events): IAM checks every item's partition key via dynamodb:LeadingKeys.
    this.stripeWebhook.function.addToRolePolicy(
      new iam.PolicyStatement({
        actions: STRIPE_WEBHOOK_TABLE_ACTIONS,
        resources: [table.tableArn],
        conditions: {
          'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': BILLING_LEADING_KEYS },
        },
      }),
    );

    // Stripe cannot sign AWS SigV4 requests, so the URL is public; the handler verifies
    // Stripe's signature before doing anything (Milestone 9).
    this.stripeWebhookUrl = this.stripeWebhook.function.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
    });

    // ---- Site forms (launch order B1): the public site's beta list and contact form ------
    this.siteForms = new NodeLambda(this, 'SiteForms', {
      entry: 'site-forms',
      reservedConcurrentExecutions: reservedConcurrency(config, 'siteForms'),
      environment: {
        [API_ENV.envName]: config.name,
        [API_ENV.tableName]: table.tableName,
      },
    });
    // The shared club table, but only its site-form partitions: IAM checks every item's
    // partition key (dynamodb:LeadingKeys), for a Query too.
    this.siteForms.function.addToRolePolicy(
      new iam.PolicyStatement({
        actions: SITE_FORMS_TABLE_ACTIONS,
        resources: [table.tableArn],
        conditions: {
          'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': SITE_FORM_LEADING_KEYS },
        },
      }),
    );
    // The site's visit counts (launch order B2, POST /pageview): only an ADD (UpdateItem), only
    // on the visit-count partitions.
    this.siteForms.function.addToRolePolicy(
      new iam.PolicyStatement({
        actions: SITE_ANALYTICS_TABLE_ACTIONS,
        resources: [table.tableArn],
        conditions: {
          'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': SITE_ANALYTICS_LEADING_KEYS },
        },
      }),
    );
    // The rate limits' daily salt (club-data rateKey.ts): read it, or make the day's.
    this.siteForms.function.addToRolePolicy(
      new iam.PolicyStatement({
        actions: RATE_SALT_TABLE_ACTIONS,
        resources: [table.tableArn],
        conditions: {
          'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': RATE_SALT_LEADING_KEYS },
        },
      }),
    );
    // Public (no sign-in): the handler caps, validates and rate-limits. Browsers may call it
    // from the site's own origin only.
    this.siteFormsUrl = this.siteForms.function.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      cors: {
        allowedOrigins: [httpsOrigin(config.domainName)],
        allowedMethods: [lambda.HttpMethod.POST],
        allowedHeaders: ['content-type'],
      },
    });

    this.publicFunctions = {
      clubApi: this.clubApi,
      stripeWebhook: this.stripeWebhook,
      siteForms: this.siteForms,
    };
    for (const name of PUBLIC_FUNCTIONS) this.alarms.watch(this.publicFunctions[name], name);

    new CfnOutput(this, 'ClubApiUrl', { value: this.clubApiUrl.url });
    new CfnOutput(this, 'SiteFormsUrl', { value: this.siteFormsUrl.url });
    new CfnOutput(this, 'StripeWebhookUrl', { value: this.stripeWebhookUrl.url });
  }
}
