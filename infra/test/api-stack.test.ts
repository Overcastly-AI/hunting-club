// The api stack: the Function URLs, the club table and user pool from config; the web client, the
// webhook's secret names and Stripe prices, and parameters by name with no Secrets Manager; and the
// secrets and config each Lambda may read.
import { Match } from 'aws-cdk-lib/assertions';
import {
  API_ENV,
  CLUB_DATA_CONFIG,
  CLUB_API_SECRETS,
  COMP_PLANS_SECRETS,
  MAP_PACK_BUILDER_SECRETS,
  type ConfigParameterKey,
  configParameterEnvVar,
  configParameterName,
  STRIPE_WEBHOOK_SECRETS,
  type SecretKey,
  secretParameterName,
  secretParameterEnvVar,
  userPoolClientIds,
} from '../config';
import { dev } from '../config/dev';
import { synthTemplates } from './helpers';
import { actionsOf, statements, t } from './api-template';

type SecretReader = 'ClubApi' | 'StripeWebhook' | 'MapPackBuilder' | 'CompPlans';

const SECRETS_BY_LAMBDA: [lambda: SecretReader, keys: readonly SecretKey[]][] = [
  ['ClubApi', CLUB_API_SECRETS],
  ['StripeWebhook', STRIPE_WEBHOOK_SECRETS],
  ['MapPackBuilder', MAP_PACK_BUILDER_SECRETS],
  ['CompPlans', COMP_PLANS_SECRETS],
];

/** Plain (not secret) parameters each Lambda reads besides its secrets. */
const CONFIG_BY_LAMBDA: Record<SecretReader, readonly ConfigParameterKey[]> = {
  ClubApi: CLUB_DATA_CONFIG,
  StripeWebhook: CLUB_DATA_CONFIG,
  MapPackBuilder: CLUB_DATA_CONFIG,
  CompPlans: CLUB_DATA_CONFIG,
};

describe('api stack', () => {
  it('exposes the club API, the webhook and the site forms through Function URLs, no API Gateway', () => {
    t.resourceCountIs('AWS::Lambda::Url', 3);
    t.hasResourceProperties('AWS::Lambda::Url', {
      AuthType: 'NONE',
      Cors: Match.objectLike({ AllowOrigins: [`https://${dev.domainName}`] }),
    });
    t.resourceCountIs('AWS::ApiGateway::RestApi', 0);
    t.resourceCountIs('AWS::ApiGatewayV2::Api', 0);
  });

  it('gives the club API the existing table and Cognito pool from config', () => {
    t.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: {
          [API_ENV.envName]: dev.name,
          [API_ENV.tableName]: dev.clubTableName,
          [API_ENV.userPoolId]: dev.cognito.userPoolId,
          [API_ENV.userPoolClientIds]: userPoolClientIds(dev).join(','),
          [API_ENV.webOrigin]: `https://${dev.domainName}`,
          [API_ENV.stripePrices]: JSON.stringify(dev.stripe.prices),
          [API_ENV.mapPackBuilder]: Match.anyValue(),
          [API_ENV.mapPackBucket]: { 'Fn::ImportValue': Match.stringLikeRegexp('SiteBucket') },
          [API_ENV.compPlans]: Match.anyValue(),
          ...Object.fromEntries(
            CLUB_DATA_CONFIG.map((key) => [
              configParameterEnvVar(key),
              configParameterName(dev.name, key),
            ]),
          ),
          ...Object.fromEntries(
            CLUB_API_SECRETS.map((key) => [
              secretParameterEnvVar(key),
              secretParameterName(dev.name, key),
            ]),
          ),
        },
      },
    });
  });
});

describe('api stack', () => {
  it('accepts the web client once it is configured', () => {
    const withWeb = synthTemplates({
      cognito: { ...dev.cognito, webClientId: 'webclient123' },
    }).api;
    withWeb.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: Match.objectLike({
          [API_ENV.userPoolClientIds]: `${dev.cognito.appClientId},webclient123`,
        }),
      },
    });
  });

  it('passes the webhook secret NAMES, never values, and the same Stripe prices as Checkout', () => {
    const variables: Record<string, unknown> = {
      [API_ENV.envName]: dev.name,
      [API_ENV.tableName]: dev.clubTableName,
      [API_ENV.stripePrices]: JSON.stringify(dev.stripe.prices),
    };
    for (const key of STRIPE_WEBHOOK_SECRETS) {
      variables[secretParameterEnvVar(key)] = secretParameterName(dev.name, key);
    }
    for (const key of CLUB_DATA_CONFIG) {
      variables[configParameterEnvVar(key)] = configParameterName(dev.name, key);
    }
    t.hasResourceProperties('AWS::Lambda::Function', { Environment: { Variables: variables } });
  });

  it('uses no Secrets Manager', () => {
    expect(
      statements().some((s) => actionsOf(s).some((a) => a.startsWith('secretsmanager:'))),
    ).toBe(false);
  });

  it('names parameters /hunt-club-mesh/<env>/<name>', () => {
    expect(secretParameterName('dev', 'stripeWebhookSecret')).toBe(
      '/hunt-club-mesh/dev/stripe-webhook-secret',
    );
    expect(secretParameterName('dev', 'entitlementSigningKey')).toBe(
      '/hunt-club-mesh/dev/entitlement-signing-key',
    );
    // The club API reads (and decrypts) the entitlement signing key from the same list.
    expect(CLUB_API_SECRETS).toContain('entitlementSigningKey');
  });
});

describe('api stack', () => {
  it.each(SECRETS_BY_LAMBDA)(
    'lets %s read exactly its own SSM parameters, no wildcard',
    (lambda, keys) => {
      const ssmStatements = statements(lambda).filter((s) =>
        actionsOf(s).some((a) => a.startsWith('ssm:')),
      );
      const config = CONFIG_BY_LAMBDA[lambda];
      expect(ssmStatements).toHaveLength(keys.length + config.length);
      for (const s of ssmStatements) {
        expect(actionsOf(s)).toContain('ssm:GetParameter');
        expect(actionsOf(s).every((a) => a.startsWith('ssm:') && !/Put|Delete/.test(a))).toBe(true);
      }
      const resources = JSON.stringify(ssmStatements.map((s) => s.Resource));
      for (const key of keys) {
        expect(resources).toContain(`:parameter${secretParameterName(dev.name, key)}"`);
      }
      for (const key of config) {
        expect(resources).toContain(`:parameter${configParameterName(dev.name, key)}"`);
      }
      expect(resources).not.toContain('parameter/*');
    },
  );

  it.each(SECRETS_BY_LAMBDA)(
    'lets %s decrypt only through SSM, only its own parameters',
    (lambda, keys) => {
      const kms = statements(lambda).filter((s) => actionsOf(s).includes('kms:Decrypt'));
      expect(kms).toHaveLength(1);
      expect(actionsOf(kms[0]!)).toEqual(['kms:Decrypt']);
      // SEC-013: kms:Decrypt on any key, but only when SSM calls KMS for this function.
      expect(kms[0]!.Condition).toMatchObject({
        StringEquals: { 'kms:ViaService': `ssm.${dev.region}.amazonaws.com` },
      });
      const condition = JSON.stringify(kms[0]!.Condition);
      for (const key of keys) {
        expect(condition).toContain(`parameter${secretParameterName(dev.name, key)}`);
      }
      expect(condition.match(/parameter\//g)).toHaveLength(keys.length);
    },
  );
});
