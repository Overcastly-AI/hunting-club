import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as events from 'aws-cdk-lib/aws-events';
import * as eventTargets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import {
  CLUB_PARTITION_PREFIX,
  GSIS,
  gsi1Keys,
  METRICS_PREFIX,
  PARTITION_PREFIXES,
  PRODUCT_EVENT_PREFIXES,
  RATE_SALT_PREFIXES,
  SITE_ANALYTICS_PREFIXES,
  SITE_FORM_PREFIXES,
} from '@huntclub/club-data';
import { APP_NAME, httpsOrigin } from '@huntclub/shared/app';
import { MAP_PACK_BUILD, MAP_PACKS_PREFIX } from '@huntclub/shared/maps';
import {
  API_ENV,
  CLUB_DATA_CONFIG,
  CLUB_API_SECRETS,
  COMP_PLANS_SECRETS,
  MAP_PACK_BUILDER_SECRETS,
  METRICS_CONFIG,
  PUBLIC_FUNCTIONS,
  type PublicFunction,
  reservedConcurrency,
  STRIPE_WEBHOOK_SECRETS,
  userPoolClientIds,
  type EnvConfig,
} from '../../config';
import { FailureAlarms } from '../constructs/failure-alarms';
import { NodeLambda } from '../constructs/node-lambda';
import {
  allowPartitions,
  clubTableArn,
  configEnvironment,
  denyPartitions,
  grantConfigRead,
  grantPackFileRemoval,
  grantSecretReads,
  secretEnvironment,
  siteOriginFunctionUrl,
  tableEnvironment,
} from './api-helpers';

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

/**
 * What the club API may do in the user pool: delete an account's sign-in (DELETE /me), and read
 * an account's email and creation date for its product events (account_created, internal).
 */
export const CLUB_API_USER_POOL_ACTIONS = [
  'cognito-idp:AdminDeleteUser',
  'cognito-idp:AdminGetUser',
];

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
 * Item actions the comp-plans Lambda needs in billing partitions (club-data compPlans.ts): read
 * and write a club's billing item and its grant's end item (puts and deletes, in transactions),
 * and Query the end items' one partition (the sweep, never a Scan). No UpdateItem, no Batch.
 */
export const COMP_PLANS_TABLE_ACTIONS = [
  'dynamodb:GetItem',
  'dynamodb:Query',
  'dynamodb:PutItem',
  'dynamodb:DeleteItem',
  'dynamodb:ConditionCheckItem',
];

/** The comp-plans Lambda reads only the club item in a club's partition (its name; it exists). */
export const COMP_PLANS_CLUB_ACTIONS = ['dynamodb:GetItem'];
export const CLUB_LEADING_KEYS = [`${CLUB_PARTITION_PREFIX}*`];

/** How often the comp-plans Lambda ends the grants whose last day has passed. */
export const COMP_PLANS_SWEEP = Duration.hours(1);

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

/**
 * The product events the map-pack builder (map_pack_built) and the Stripe webhook (the billing
 * events) record, club-data productEvents.ts: a conditional PutItem, only in the events' day
 * partitions.
 */
export const PRODUCT_EVENT_DAY_ACTIONS = ['dynamodb:PutItem'];
export const PRODUCT_EVENT_DAY_LEADING_KEYS = [`${PRODUCT_EVENT_PREFIXES.day}*`];

/**
 * The metrics Lambda (product order item 6, club-data repository/metrics.ts): Query the product
 * events' day partitions; read a club's billing item (GetItem only, never a write); Query the
 * beta list's sign-ups on GSI1 (their one index partition); and read and write only its own
 * METRICS# partitions (snapshots, club facts, cursor). No Scan, Update, Delete or Batch anywhere.
 */
export const METRICS_EVENT_ACTIONS = ['dynamodb:Query'];
export const METRICS_BILLING_ACTIONS = ['dynamodb:GetItem'];
export const METRICS_WAITLIST_ACTIONS = ['dynamodb:Query'];
export const METRICS_WAITLIST_LEADING_KEYS = [gsi1Keys.siteFormsPartition('waitlist')];
export const METRICS_TABLE_ACTIONS = ['dynamodb:GetItem', 'dynamodb:Query', 'dynamodb:PutItem'];
export const METRICS_LEADING_KEYS = [`${METRICS_PREFIX}*`];

/**
 * When the metrics Lambda runs (UTC, daily): after the day it counts has ended, before the
 * coordinator's morning status email.
 */
export const METRICS_SCHEDULE = { minute: '17', hour: '6' } as const;

/** Partition keys of the visit counts: the site-forms Lambda adds to them, nothing else. */
export const SITE_ANALYTICS_LEADING_KEYS = Object.values(SITE_ANALYTICS_PREFIXES).map(
  (p) => `${p}*`,
);

/** What the stack's functions are built from: the config and the referenced data resources. */
interface ApiResources {
  readonly config: EnvConfig;
  readonly table: dynamodb.ITable;
  readonly userPool: cognito.IUserPool;
  readonly packBucket: s3.IBucket;
  /** Checkout picks a price by plan and interval; the webhook maps a price back to its plan. */
  readonly stripePrices: string;
}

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
  readonly compPlans: NodeLambda;
  readonly metrics: NodeLambda;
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

    const resources = this.referenceResources(props);

    this.alarms = new FailureAlarms(this, 'Alarms', {
      displayName: `${APP_NAME} ${config.name} alarms`,
      email: config.alarmEmail,
    });

    this.mapPackBuilder = this.buildMapPackBuilder(resources);
    this.compPlans = this.buildCompPlans(resources);
    this.metrics = this.buildMetrics(resources);
    this.clubApi = this.buildClubApi(resources);
    // Cognito can't authorize Function URLs directly: the handler verifies the JWT.
    this.clubApiUrl = siteOriginFunctionUrl(this.clubApi, config, {
      allowedMethods: [lambda.HttpMethod.ALL],
      allowedHeaders: ['authorization', 'content-type'],
    });

    this.stripeWebhook = this.buildStripeWebhook(resources);
    // Stripe cannot sign AWS SigV4 requests, so the URL is public; the handler verifies
    // Stripe's signature before doing anything (Milestone 9).
    this.stripeWebhookUrl = this.stripeWebhook.function.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
    });

    this.siteForms = this.buildSiteForms(resources);
    // Public (no sign-in): the handler caps, validates and rate-limits. Browsers may call it
    // from the site's own origin only.
    this.siteFormsUrl = siteOriginFunctionUrl(this.siteForms, config, {
      allowedMethods: [lambda.HttpMethod.POST],
      allowedHeaders: ['content-type'],
    });

    this.publicFunctions = {
      clubApi: this.clubApi,
      stripeWebhook: this.stripeWebhook,
      siteForms: this.siteForms,
    };
    this.watchAndOutput();
  }

  /** Referenced, not created: the table and user pool belong to config.dataStackName. */
  private referenceResources({ config, packBucket }: ApiStackProps): ApiResources {
    return {
      config,
      table: dynamodb.Table.fromTableAttributes(this, 'ClubTable', {
        tableArn: clubTableArn(this, config),
        grantIndexPermissions: true,
      }),
      userPool: cognito.UserPool.fromUserPoolId(this, 'Users', config.cognito.userPoolId),
      packBucket,
      stripePrices: JSON.stringify(config.stripe.prices),
    };
  }

  /** Alarms on the public functions, and their Function URLs as stack outputs. */
  private watchAndOutput(): void {
    for (const name of PUBLIC_FUNCTIONS) this.alarms.watch(this.publicFunctions[name], name);
    new CfnOutput(this, 'ClubApiUrl', { value: this.clubApiUrl.url });
    new CfnOutput(this, 'SiteFormsUrl', { value: this.siteFormsUrl.url });
    new CfnOutput(this, 'StripeWebhookUrl', { value: this.stripeWebhookUrl.url });
  }

  /** Map-pack builder (on demand: the club API invokes it asynchronously). */
  private buildMapPackBuilder({ config, table, packBucket }: ApiResources): NodeLambda {
    const builder = new NodeLambda(this, 'MapPackBuilder', {
      entry: 'map-pack-builder',
      // The shared tile cap is derived from this budget (MAP_PACK_LIMITS).
      timeout: Duration.seconds(MAP_PACK_BUILD.timeoutSeconds),
      memorySize: 1024,
      environment: {
        ...tableEnvironment(config, table),
        [API_ENV.mapPackBucket]: packBucket.bucketName,
        [API_ENV.webOrigin]: httpsOrigin(config.domainName),
        ...secretEnvironment(config, MAP_PACK_BUILDER_SECRETS),
        ...configEnvironment(config, CLUB_DATA_CONFIG),
      },
    });
    // No retries (a failed build is recorded on the pack; the admin can start another).
    // One build at a time account-wide is a lock item in the table (club-data), not
    // reserved concurrency, which new accounts' concurrency limit may refuse.
    builder.function.configureAsyncInvoke({
      retryAttempts: 0,
      maxEventAge: Duration.seconds(MAP_PACK_BUILD.lockSeconds),
    });
    packBucket.grantPut(builder.function, `${MAP_PACKS_PREFIX}*`);
    // A pack deleted while it built: the builder removes the files it uploaded (club-data
    // mapPacks.ts settle), so they are never left behind.
    grantPackFileRemoval(packBucket, builder.function);
    table.grant(builder.function, ...MAP_PACK_BUILDER_TABLE_ACTIONS);
    // map_pack_built (product events): the userHash key, the internal-accounts lists, and a
    // conditional put of the event in its day's partition.
    grantSecretReads(builder, config, MAP_PACK_BUILDER_SECRETS);
    for (const key of CLUB_DATA_CONFIG) grantConfigRead(builder, config, key);
    allowPartitions(builder, table, PRODUCT_EVENT_DAY_ACTIONS, PRODUCT_EVENT_DAY_LEADING_KEYS);
    return builder;
  }

  /**
   * Complimentary plans (product order item 9): an operator's grant, invoked by the club API, and
   * an hourly EventBridge rule that ends the grants whose last day has passed. No Function URL;
   * pay per use, no always-on compute.
   */
  private buildCompPlans({ config, table }: ApiResources): NodeLambda {
    const compPlans = new NodeLambda(this, 'CompPlans', {
      entry: 'comp-plans',
      environment: {
        ...tableEnvironment(config, table),
        ...secretEnvironment(config, COMP_PLANS_SECRETS),
        ...configEnvironment(config, CLUB_DATA_CONFIG),
      },
    });
    // The operator allow-list (it checks the operator again) and the events' key and lists.
    grantSecretReads(compPlans, config, COMP_PLANS_SECRETS);
    for (const key of CLUB_DATA_CONFIG) grantConfigRead(compPlans, config, key);
    allowPartitions(compPlans, table, COMP_PLANS_TABLE_ACTIONS, BILLING_LEADING_KEYS);
    allowPartitions(compPlans, table, COMP_PLANS_CLUB_ACTIONS, CLUB_LEADING_KEYS);
    allowPartitions(compPlans, table, PRODUCT_EVENT_DAY_ACTIONS, PRODUCT_EVENT_DAY_LEADING_KEYS);
    new events.Rule(this, 'CompPlansSchedule', {
      description: 'Ends complimentary club plans whose last day has passed',
      schedule: events.Schedule.rate(COMP_PLANS_SWEEP),
      targets: [new eventTargets.LambdaFunction(compPlans.function, { retryAttempts: 2 })],
    });
    return compPlans;
  }

  /**
   * The metrics snapshots (product order item 6): a daily EventBridge rule runs it; it counts the
   * last whole day and its week to date and writes the snapshots the club API answers operators
   * with. It sends nothing (the coordinator pastes the METRICS block). No Function URL; pay per
   * use, no always-on compute.
   */
  private buildMetrics({ config, table }: ApiResources): NodeLambda {
    const metrics = new NodeLambda(this, 'Metrics', {
      entry: 'metrics',
      // The first run folds every retained day of events (one Query each) into the club facts.
      timeout: Duration.minutes(1),
      environment: {
        ...tableEnvironment(config, table),
        ...configEnvironment(config, METRICS_CONFIG),
      },
    });
    for (const key of METRICS_CONFIG) grantConfigRead(metrics, config, key);
    allowPartitions(metrics, table, METRICS_EVENT_ACTIONS, PRODUCT_EVENT_DAY_LEADING_KEYS);
    allowPartitions(metrics, table, METRICS_BILLING_ACTIONS, BILLING_LEADING_KEYS);
    allowPartitions(
      metrics,
      table,
      METRICS_WAITLIST_ACTIONS,
      METRICS_WAITLIST_LEADING_KEYS,
      GSIS.gsi1.indexName,
    );
    allowPartitions(metrics, table, METRICS_TABLE_ACTIONS, METRICS_LEADING_KEYS);
    new events.Rule(this, 'MetricsSchedule', {
      description: 'Writes the daily and weekly metrics snapshots',
      schedule: events.Schedule.cron(METRICS_SCHEDULE),
      targets: [new eventTargets.LambdaFunction(metrics.function, { retryAttempts: 2 })],
    });
    return metrics;
  }

  /** Club API (its Function URL is added by the constructor). */
  private buildClubApi(resources: ApiResources): NodeLambda {
    const { config, table, userPool, packBucket } = resources;
    const clubApi = new NodeLambda(this, 'ClubApi', {
      entry: 'club-api',
      reservedConcurrentExecutions: reservedConcurrency(config, 'clubApi'),
      environment: {
        ...tableEnvironment(config, table),
        [API_ENV.userPoolId]: userPool.userPoolId,
        [API_ENV.userPoolClientIds]: userPoolClientIds(config).join(','),
        [API_ENV.webOrigin]: httpsOrigin(config.domainName),
        [API_ENV.stripePrices]: resources.stripePrices,
        [API_ENV.mapPackBuilder]: this.mapPackBuilder.function.functionName,
        [API_ENV.mapPackBucket]: packBucket.bucketName,
        [API_ENV.compPlans]: this.compPlans.function.functionName,
        ...configEnvironment(config, CLUB_DATA_CONFIG),
        ...secretEnvironment(config, CLUB_API_SECRETS),
      },
    });
    this.mapPackBuilder.function.grantInvoke(clubApi.function);
    // An operator's complimentary plan grant (the club API may not write billing items).
    this.compPlans.function.grantInvoke(clubApi.function);
    // Delete account (DELETE /me): the club API deletes the caller's own sign-in; and it reads an
    // account (its email, when it was made) for its product events. Nothing else in the pool, on
    // the referenced pool only (the data stack owns it).
    userPool.grant(clubApi.function, ...CLUB_API_USER_POOL_ACTIONS);
    // Deleting a pack, its property or its club removes its files.
    grantPackFileRemoval(packBucket, clubApi.function);
    grantSecretReads(clubApi, config, CLUB_API_SECRETS);
    // The operator allow-list (club-data isOperator) and the internal accounts (product events);
    // a missing parameter means nobody.
    for (const key of CLUB_DATA_CONFIG) grantConfigRead(clubApi, config, key);
    // Table and its indexes; permissions per club are enforced in the API (tested in M9).
    table.grant(clubApi.function, ...CLUB_API_TABLE_ACTIONS);
    // But never a billing write: IAM checks each item's partition key (dynamodb:LeadingKeys),
    // also for every item of a TransactWriteItems.
    denyPartitions(clubApi, table, CLUB_API_DENIED_BILLING_ACTIONS, BILLING_LEADING_KEYS);
    // The site's visit counts are read-only to the club API (the operator's report): only the
    // site-forms Lambda adds to them.
    denyPartitions(clubApi, table, CLUB_API_DENIED_BILLING_ACTIONS, SITE_ANALYTICS_LEADING_KEYS);
    // Nor may it read or write the rate-limit salts: a salt and a stored key would give back IPs.
    denyPartitions(clubApi, table, CLUB_API_TABLE_ACTIONS, RATE_SALT_LEADING_KEYS);
    return clubApi;
  }

  /** Stripe webhook (its Function URL is added by the constructor). */
  private buildStripeWebhook({ config, table, stripePrices }: ApiResources): NodeLambda {
    const webhook = new NodeLambda(this, 'StripeWebhook', {
      entry: 'stripe-webhook',
      reservedConcurrentExecutions: reservedConcurrency(config, 'stripeWebhook'),
      environment: {
        ...tableEnvironment(config, table),
        [API_ENV.stripePrices]: stripePrices,
        ...secretEnvironment(config, STRIPE_WEBHOOK_SECRETS),
        ...configEnvironment(config, CLUB_DATA_CONFIG),
      },
    });
    grantSecretReads(webhook, config, STRIPE_WEBHOOK_SECRETS);
    // The internal accounts (and operators) for its billing events' internal flag.
    for (const key of CLUB_DATA_CONFIG) grantConfigRead(webhook, config, key);
    // Only items whose partition key starts with a billing prefix (subscriptions, processed
    // Stripe events).
    allowPartitions(webhook, table, STRIPE_WEBHOOK_TABLE_ACTIONS, BILLING_LEADING_KEYS);
    // Its billing events (product order item 4), in the same transaction as the subscription.
    allowPartitions(webhook, table, PRODUCT_EVENT_DAY_ACTIONS, PRODUCT_EVENT_DAY_LEADING_KEYS);
    return webhook;
  }

  /** Site forms (launch order B1): the public site's beta list and contact form. */
  private buildSiteForms({ config, table }: ApiResources): NodeLambda {
    const siteForms = new NodeLambda(this, 'SiteForms', {
      entry: 'site-forms',
      reservedConcurrentExecutions: reservedConcurrency(config, 'siteForms'),
      environment: tableEnvironment(config, table),
    });
    // The shared club table, but only its site-form partitions.
    allowPartitions(siteForms, table, SITE_FORMS_TABLE_ACTIONS, SITE_FORM_LEADING_KEYS);
    // The site's visit counts (launch order B2, POST /pageview): only an ADD (UpdateItem), only
    // on the visit-count partitions.
    allowPartitions(siteForms, table, SITE_ANALYTICS_TABLE_ACTIONS, SITE_ANALYTICS_LEADING_KEYS);
    // The rate limits' daily salt (club-data rateKey.ts): read it, or make the day's.
    allowPartitions(siteForms, table, RATE_SALT_TABLE_ACTIONS, RATE_SALT_LEADING_KEYS);
    return siteForms;
  }
}
