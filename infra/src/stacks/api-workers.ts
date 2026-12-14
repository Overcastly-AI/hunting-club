// The Api stack's background Lambdas (api-stack.ts): the map-pack builder, comp plans and
// metrics. None has a Function URL. Each adds exactly what the stack used to add inline, with the
// same ids in the stack's own scope.
import { Duration } from 'aws-cdk-lib';
import type * as cognito from 'aws-cdk-lib/aws-cognito';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as events from 'aws-cdk-lib/aws-events';
import * as eventTargets from 'aws-cdk-lib/aws-events-targets';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import { GSIS } from '@huntclub/club-data';
import { httpsOrigin } from '@huntclub/shared/app';
import { MAP_PACK_BUILD, MAP_PACKS_PREFIX } from '@huntclub/shared/maps';
import {
  API_ENV,
  CLUB_DATA_CONFIG,
  COMP_PLANS_SECRETS,
  MAP_PACK_BUILDER_SECRETS,
  METRICS_CONFIG,
  type EnvConfig,
} from '../../config';
import { NodeLambda } from '../constructs/node-lambda';
import {
  allowPartitions,
  configEnvironment,
  grantConfigRead,
  grantPackFileRemoval,
  grantSecretReads,
  secretEnvironment,
  tableEnvironment,
} from './api-helpers';
import {
  BILLING_LEADING_KEYS,
  CLUB_LEADING_KEYS,
  COMP_PLANS_CLUB_ACTIONS,
  COMP_PLANS_TABLE_ACTIONS,
  MAP_PACK_BUILDER_TABLE_ACTIONS,
  METRICS_BILLING_ACTIONS,
  METRICS_EVENT_ACTIONS,
  METRICS_LEADING_KEYS,
  METRICS_TABLE_ACTIONS,
  METRICS_WAITLIST_ACTIONS,
  METRICS_WAITLIST_LEADING_KEYS,
  PRODUCT_EVENT_DAY_ACTIONS,
  PRODUCT_EVENT_DAY_LEADING_KEYS,
} from './api-permissions';

/** How often the comp-plans Lambda ends the grants whose last day has passed. */
export const COMP_PLANS_SWEEP = Duration.hours(1);

/**
 * When the metrics Lambda runs (UTC, daily): after the day it counts has ended, before the
 * coordinator's morning status email.
 */
export const METRICS_SCHEDULE = { minute: '17', hour: '6' } as const;

/** What the stack's functions are built from: the config and the referenced data resources. */
export interface ApiResources {
  readonly config: EnvConfig;
  readonly table: dynamodb.ITable;
  readonly userPool: cognito.IUserPool;
  readonly packBucket: s3.IBucket;
  /** Checkout picks a price by plan and interval; the webhook maps a price back to its plan. */
  readonly stripePrices: string;
}

/** Map-pack builder (on demand: the club API invokes it asynchronously). */
export function buildMapPackBuilder(
  scope: Construct,
  { config, table, packBucket }: ApiResources,
): NodeLambda {
  const builder = new NodeLambda(scope, 'MapPackBuilder', {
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
export function buildCompPlans(scope: Construct, { config, table }: ApiResources): NodeLambda {
  const compPlans = new NodeLambda(scope, 'CompPlans', {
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
  new events.Rule(scope, 'CompPlansSchedule', {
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
export function buildMetrics(scope: Construct, { config, table }: ApiResources): NodeLambda {
  const metrics = new NodeLambda(scope, 'Metrics', {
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
  new events.Rule(scope, 'MetricsSchedule', {
    description: 'Writes the daily and weekly metrics snapshots',
    schedule: events.Schedule.cron(METRICS_SCHEDULE),
    targets: [new eventTargets.LambdaFunction(metrics.function, { retryAttempts: 2 })],
  });
  return metrics;
}
