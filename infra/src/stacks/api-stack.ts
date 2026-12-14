import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import { APP_NAME, httpsOrigin } from '@huntclub/shared/app';
import {
  API_ENV,
  CLUB_DATA_CONFIG,
  CLUB_API_SECRETS,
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
import {
  BILLING_LEADING_KEYS,
  CLUB_API_DENIED_BILLING_ACTIONS,
  CLUB_API_TABLE_ACTIONS,
  CLUB_API_USER_POOL_ACTIONS,
  PRODUCT_EVENT_DAY_ACTIONS,
  PRODUCT_EVENT_DAY_LEADING_KEYS,
  RATE_SALT_LEADING_KEYS,
  RATE_SALT_TABLE_ACTIONS,
  SITE_ANALYTICS_LEADING_KEYS,
  SITE_ANALYTICS_TABLE_ACTIONS,
  SITE_FORM_LEADING_KEYS,
  SITE_FORMS_TABLE_ACTIONS,
  STRIPE_WEBHOOK_TABLE_ACTIONS,
} from './api-permissions';
import {
  type ApiResources,
  buildCompPlans,
  buildMapPackBuilder,
  buildMetrics,
} from './api-workers';

export interface ApiStackProps extends StackProps {
  readonly config: EnvConfig;
  /** The web stack's bucket: map packs go under packs/ and are served by its CloudFront. */
  readonly packBucket: s3.IBucket;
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

    this.mapPackBuilder = buildMapPackBuilder(this, resources);
    this.compPlans = buildCompPlans(this, resources);
    this.metrics = buildMetrics(this, resources);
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
