import { join } from 'node:path';
import { APPLE_TEAM_ID, JOIN_PATH } from '@huntclub/shared/app';
import { OG_IMAGE } from '@huntclub/site/routes';
import { contentSecurityPolicy, PERMISSIONS_POLICY } from '../src/security-headers';
import { App } from 'aws-cdk-lib';
import { Match } from 'aws-cdk-lib/assertions';
import {
  GSIS,
  PARTITION_PREFIXES,
  PRODUCT_EVENT_PREFIXES,
  RATE_SALT_PREFIXES,
  SITE_ANALYTICS_PREFIXES,
  SITE_FORM_PREFIXES,
  TABLE_KEYS,
  TTL_ATTRIBUTE,
} from '@huntclub/club-data';
import { APP_ID, GEOCODE } from '@huntclub/shared';
import { MAP_PACK_BUILD, MAP_PACK_OBJECT, MAP_PACKS_PREFIX } from '@huntclub/shared/maps';
import { SAMPLE_PACK_ID, SAMPLE_PACK_OWNER } from '@huntclub/shared/sample';
import { existsSync, readdirSync } from 'node:fs';
import { mapPackKey } from '@huntclub/shared';
import { samplePackPath } from '../src/paths';
import {
  API_ENV,
  CLUB_DATA_CONFIG,
  CLUB_API_SECRETS,
  COMP_PLANS_SECRETS,
  MAP_PACK_BUILDER_SECRETS,
  type ConfigParameterKey,
  configParameterEnvVar,
  configParameterName,
  PROJECT,
  STRIPE_WEBHOOK_SECRETS,
  type SecretKey,
  secretParameterName,
  secretParameterEnvVar,
  userPoolClientIds,
} from '../config';
import { dev } from '../config/dev';
import {
  BILLING_LEADING_KEYS,
  CLUB_API_DENIED_BILLING_ACTIONS,
  CLUB_API_TABLE_ACTIONS,
  CLUB_API_USER_POOL_ACTIONS,
  MAP_PACK_BUILDER_TABLE_ACTIONS,
  PRODUCT_EVENT_DAY_ACTIONS,
  PRODUCT_EVENT_DAY_LEADING_KEYS,
  RATE_SALT_LEADING_KEYS,
  RATE_SALT_TABLE_ACTIONS,
  SITE_ANALYTICS_LEADING_KEYS,
  SITE_ANALYTICS_TABLE_ACTIONS,
  SITE_FORM_LEADING_KEYS,
  SITE_FORMS_TABLE_ACTIONS,
} from '../src/stacks/api-permissions';
import { buildApp } from '../src/app';
import {
  ADMIN_PREFIX,
  NOINDEX_HEADER,
  NOT_FOUND_OBJECT,
  ROBOTS_FILE,
  robotsTxt,
  webPageRewriteSource,
} from '../src/web-pages';
import { CDK_CONTEXT, synthTemplates, WEB_DIST_FIXTURE } from './helpers';

const templates = synthTemplates();
/** The club table ARN as CDK synthesizes it (partition token, explicit account/region). */
const clubTableArn = (suffix = '') => ({
  'Fn::Join': [
    '',
    [
      'arn:',
      { Ref: 'AWS::Partition' },
      `:dynamodb:${dev.region}:${dev.account}:table/${dev.clubTableName}${suffix}`,
    ],
  ],
});

describe('every stack', () => {
  it.each(Object.entries(templates))(
    '%s: Lambdas are Node 24 on arm64 with 14-day logs',
    (_, t) => {
      // Our Lambdas only: CDK's bucket-deployment helper is CDK-managed (Python); the
      // cost guard still checks its log retention.
      const ours = Object.entries(t.findResources('AWS::Lambda::Function')).filter(
        ([id]) => !id.startsWith('CustomCDKBucketDeployment'),
      );
      for (const [, fn] of ours) {
        expect(fn.Properties.Runtime).toBe('nodejs24.x');
        expect(fn.Properties.Architectures).toEqual(['arm64']);
      }
      for (const group of Object.values(t.findResources('AWS::Logs::LogGroup'))) {
        expect(group.Properties.RetentionInDays).toBe(14);
      }
    },
  );

  it.each(Object.entries(templates))('%s: taggable resources carry Project and Env', (_, t) => {
    const taggable = [
      'AWS::S3::Bucket',
      'AWS::CloudFront::Distribution',
      'AWS::Lambda::Function',
      'AWS::Logs::LogGroup',
      'AWS::IAM::Role',
    ];
    for (const type of taggable) {
      for (const resource of Object.values(t.findResources(type))) {
        expect(resource.Properties.Tags).toEqual(
          expect.arrayContaining([
            { Key: 'Project', Value: PROJECT },
            { Key: 'Env', Value: dev.name },
          ]),
        );
      }
    }
  });
});

describe('web stack', () => {
  const t = templates.web;

  it('keeps the bucket private and TLS-only', () => {
    t.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
    t.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Deny',
            Condition: { Bool: { 'aws:SecureTransport': 'false' } },
          }),
        ]),
      },
    });
  });

  it('serves the domain over HTTPS with the existing certificate and origin access control', () => {
    t.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
    t.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        Aliases: [dev.domainName],
        ViewerCertificate: Match.objectLike({
          AcmCertificateArn: dev.certificateArn,
          MinimumProtocolVersion: 'TLSv1.2_2021',
        }),
        DefaultCacheBehavior: Match.objectLike({ ViewerProtocolPolicy: 'redirect-to-https' }),
        PriceClass: 'PriceClass_100',
      }),
    });
  });

  it('lets CloudFront list the bucket, so a missing file is a 404, not a 403', () => {
    t.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Allow',
            Principal: { Service: 'cloudfront.amazonaws.com' },
            Action: Match.arrayWith(['s3:ListBucket']),
          }),
        ]),
      },
    });
  });

  it('serves index.html for page paths with a pay-per-request CloudFront Function', () => {
    t.resourceCountIs('AWS::CloudFront::Function', 1);
    t.hasResourceProperties('AWS::CloudFront::Function', {
      FunctionCode: webPageRewriteSource(),
      FunctionConfig: Match.objectLike({ Runtime: 'cloudfront-js-2.0' }),
    });
    t.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        DefaultCacheBehavior: Match.objectLike({
          FunctionAssociations: [Match.objectLike({ EventType: 'viewer-request' })],
        }),
      }),
    });
  });

  it('points A and AAAA alias records in the dev zone at CloudFront', () => {
    for (const type of ['A', 'AAAA']) {
      t.hasResourceProperties('AWS::Route53::RecordSet', {
        HostedZoneId: dev.hostedZoneId,
        Name: `${dev.domainName}.`,
        Type: type,
        AliasTarget: Match.objectLike({ HostedZoneId: Match.anyValue() }),
      });
    }
  });

  const deployments = (tpl = t) =>
    Object.values(tpl.findResources('Custom::CDKBucketDeployment')).map((r) => r.Properties);

  it('deploys the site at the root and the admin under /app/: assets for a year, pages never cached', () => {
    const byId = (id: string) =>
      Object.entries(t.findResources('Custom::CDKBucketDeployment')).find(([key]) =>
        key.startsWith(id),
      )![1].Properties;
    // The seven site and admin deployments, and dev's universal-link file (its Apple Team ID).
    expect(deployments()).toHaveLength(8);
    const year = { 'cache-control': 'public, max-age=31536000, immutable' };
    expect(byId('SiteAssets')).toMatchObject({
      Prune: false,
      Include: ['assets/*'],
      Exclude: ['*'],
      SystemMetadata: year,
    });
    expect(byId('SitePages')).toMatchObject({
      Prune: true,
      // The admin, map packs (written by the builder Lambda) and the other deployments'
      // files must never be pruned by a site deploy.
      Exclude: [
        'assets/*',
        `${OG_IMAGE.dir}/*`,
        `${ADMIN_PREFIX}*`,
        '.well-known/*',
        ROBOTS_FILE,
        `${MAP_PACKS_PREFIX}*`,
      ],
      SystemMetadata: { 'cache-control': 'no-cache' },
      DistributionPaths: ['/*'],
    });
    expect(byId('SiteOgImages')).toMatchObject({
      Prune: false,
      Include: [`${OG_IMAGE.dir}/*`],
      Exclude: ['*'],
      SystemMetadata: { 'cache-control': 'public, max-age=86400' },
      DistributionPaths: [`/${OG_IMAGE.dir}/*`],
    });
    expect(byId('AdminAssets')).toMatchObject({
      DestinationBucketKeyPrefix: ADMIN_PREFIX,
      Prune: false,
      Include: ['assets/*'],
      SystemMetadata: year,
    });
    expect(byId('AdminPages')).toMatchObject({
      DestinationBucketKeyPrefix: ADMIN_PREFIX,
      Prune: true,
      Exclude: ['assets/*'],
      SystemMetadata: { 'cache-control': 'no-cache' },
      DistributionPaths: [`/${ADMIN_PREFIX}*`],
    });
  });

  it('deploys the committed sample map pack to packs/sample/<id>.pmtiles, as the builder writes packs', () => {
    // The folder holds only the archive, at its bucket key (no manual upload).
    expect(readdirSync(samplePackPath(), { recursive: true }).map(String).sort()).toEqual([
      'packs',
      'packs/sample',
      mapPackKey(SAMPLE_PACK_OWNER, SAMPLE_PACK_ID),
    ]);
    expect(existsSync(join(samplePackPath(), mapPackKey(SAMPLE_PACK_OWNER, SAMPLE_PACK_ID)))).toBe(
      true,
    );
    const [pack] = Object.entries(t.findResources('Custom::CDKBucketDeployment')).filter(([key]) =>
      key.startsWith('SamplePack'),
    );
    expect(pack![1].Properties).toMatchObject({
      Prune: false,
      SystemMetadata: {
        'content-type': MAP_PACK_OBJECT.contentType,
        'cache-control': MAP_PACK_OBJECT.cacheControl,
      },
    });
    // Club packs and the sample share packs/: neither deploy may prune it.
    expect(pack![1].Properties.DestinationBucketKeyPrefix).toBeUndefined();
  });

  it('answers a missing path with the 404 page and a real 404 status', () => {
    t.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CustomErrorResponses: [404, 403].map((ErrorCode) => ({
          ErrorCode,
          ResponseCode: 404,
          ResponsePagePath: NOT_FOUND_OBJECT,
          ErrorCachingMinTTL: 60,
        })),
      }),
    });
  });

  it('sends the security headers, with the CSP from its one source, and keeps dev out of search', () => {
    const permissions = {
      Header: PERMISSIONS_POLICY.header,
      Value: PERMISSIONS_POLICY.value,
      Override: true,
    };
    const policies = Object.values(t.findResources('AWS::CloudFront::ResponseHeadersPolicy'));
    expect(policies).toHaveLength(2);
    for (const policy of policies) {
      const config = policy.Properties.ResponseHeadersPolicyConfig;
      expect(config.SecurityHeadersConfig).toMatchObject({
        ContentSecurityPolicy: {
          ContentSecurityPolicy: contentSecurityPolicy(dev),
          Override: true,
        },
        ContentTypeOptions: { Override: true },
        FrameOptions: { FrameOption: 'DENY', Override: true },
        StrictTransportSecurity: { AccessControlMaxAgeSec: 31536000, Override: true },
      });
      expect(config.CustomHeadersConfig.Items).toEqual([
        permissions,
        { Header: NOINDEX_HEADER.header, Value: NOINDEX_HEADER.value, Override: true },
      ]);
    }
    const indexable = synthTemplates({ searchIndexing: true }).web;
    for (const policy of Object.values(
      indexable.findResources('AWS::CloudFront::ResponseHeadersPolicy'),
    )) {
      expect(policy.Properties.ResponseHeadersPolicyConfig.CustomHeadersConfig.Items).toEqual([
        permissions,
      ]);
    }
  });

  it('sends no referrer from /join, with the same security headers and rewrite', () => {
    const policies = t.findResources('AWS::CloudFront::ResponseHeadersPolicy');
    const byReferrer = Object.fromEntries(
      Object.entries(policies).map(([id, r]) => [
        r.Properties.ResponseHeadersPolicyConfig.SecurityHeadersConfig.ReferrerPolicy
          .ReferrerPolicy,
        id,
      ]),
    );
    expect(Object.keys(byReferrer).sort()).toEqual([
      'no-referrer',
      'strict-origin-when-cross-origin',
    ]);
    const [dist] = Object.values(t.findResources('AWS::CloudFront::Distribution'));
    const config = dist!.Properties.DistributionConfig;
    const behaviors = config.CacheBehaviors as Record<string, unknown>[];
    expect(behaviors.map((b) => b.PathPattern)).toEqual([JOIN_PATH, `${JOIN_PATH}/*`]);
    for (const b of behaviors) {
      expect(b.ResponseHeadersPolicyId).toEqual({ Ref: byReferrer['no-referrer'] });
      expect(b.FunctionAssociations).toEqual(config.DefaultCacheBehavior.FunctionAssociations);
      expect(b.TargetOriginId).toBe(config.DefaultCacheBehavior.TargetOriginId);
    }
    expect(config.DefaultCacheBehavior.ResponseHeadersPolicyId).toEqual({
      Ref: byReferrer['strict-origin-when-cross-origin'],
    });
  });

  it('publishes robots.txt that keeps dev out of search engines', () => {
    expect(robotsTxt(dev)).toBe('User-agent: *\nDisallow: /\n');
    t.hasResourceProperties('Custom::CDKBucketDeployment', {
      SystemMetadata: Match.objectLike({ 'content-type': 'text/plain; charset=utf-8' }),
      Prune: false,
      DistributionPaths: [`/${ROBOTS_FILE}`],
    });
  });

  it('refuses to synthesize without a web or site build', () => {
    expect(() =>
      buildApp(dev, new App(), { webDistPath: join(__dirname, 'no-such-build') }),
    ).toThrow(/npm run build -w @huntclub\/web/);
    expect(() =>
      buildApp(dev, new App(), {
        webDistPath: WEB_DIST_FIXTURE,
        siteDistPath: join(__dirname, 'no-such-build'),
      }),
    ).toThrow(/npm run build -w @huntclub\/site/);
  });

  const wellKnown = (tpl = t) =>
    deployments(tpl).filter((d) => String(d.DistributionPaths ?? '').includes('.well-known'));

  it('publishes no universal-link files until the app IDs are known', () => {
    const unknown = synthTemplates({ appLinks: { androidSha256CertFingerprints: [] } }).web;
    expect(wellKnown(unknown)).toHaveLength(0);
  });

  it("publishes dev's iOS universal-link file, so a join link opens the app (owner bug 2026-12-05)", () => {
    expect(dev.appLinks.appleTeamId).toBe(APPLE_TEAM_ID);
    expect(wellKnown()).toHaveLength(1);
  });

  it('publishes .well-known files as JSON once the team ID and fingerprints are set', () => {
    const withLinks = synthTemplates({
      appLinks: { appleTeamId: 'ABCDE12345', androidSha256CertFingerprints: ['AA:BB'] },
    }).web;
    expect(deployments(withLinks)).toHaveLength(8);
    withLinks.hasResourceProperties('Custom::CDKBucketDeployment', {
      SystemMetadata: Match.objectLike({ 'content-type': 'application/json' }),
      Prune: false,
      DistributionPaths: ['/.well-known/*'],
    });
  });
});

it('keeps strong cross-stack references (the behaviour deployed so far)', () => {
  // Pinned in cdk.json: CDK's recommended default is moving to "weak", which would
  // change how the API stack reads the web bucket.
  expect(CDK_CONTEXT['@aws-cdk/core:defaultCrossStackReferences']).toBe('strong');
  templates.api.hasResourceProperties('AWS::Lambda::Function', {
    Environment: {
      Variables: Match.objectLike({
        [API_ENV.mapPackBucket]: { 'Fn::ImportValue': Match.stringLikeRegexp('SiteBucket') },
      }),
    },
  });
});

describe('club table keys (@huntclub/club-data)', () => {
  // The live table's key schema is immutable: these strings must never change.
  it('match the live table hunt-club-mesh-dev exactly', () => {
    expect(TABLE_KEYS).toEqual({ partitionKey: 'PK', sortKey: 'SK' });
    expect(GSIS).toEqual({
      gsi1: { indexName: 'GSI1', partitionKey: 'GSI1PK', sortKey: 'GSI1SK' },
    });
    expect(TTL_ATTRIBUTE).toBe('expiresAt');
  });
});

describe('api stack', () => {
  const t = templates.api;

  type Statement = {
    Effect: string;
    Action: string | string[];
    Resource: unknown;
    Condition?: unknown;
  };
  /** Policy statements, optionally only those attached to one Lambda's role (by logical id). */
  const statements = (
    lambda?: 'ClubApi' | 'StripeWebhook' | 'MapPackBuilder' | 'SiteForms' | 'CompPlans',
  ) =>
    Object.values(t.findResources('AWS::IAM::Policy'))
      .filter((p) => !lambda || JSON.stringify(p.Properties.Roles).includes(lambda))
      .flatMap((p) => p.Properties.PolicyDocument.Statement as Statement[]);
  const actionsOf = (s: { Action: string | string[] }) => [s.Action].flat();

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

  it('lets the club API read the operator allow-list with GetParameter only, creating no parameter', () => {
    const name = configParameterName(dev.name, 'operatorSubs');
    expect(name).toBe('/hunt-club-mesh/dev/operator-subs');
    const reads = statements('ClubApi').filter((s) => JSON.stringify(s.Resource).includes(name));
    expect(reads).toHaveLength(1);
    expect(actionsOf(reads[0]!)).toEqual(['ssm:GetParameter']);
    // Created outside CDK (its value stays out of the repo), so no stack makes one.
    for (const template of Object.values(templates)) {
      template.resourceCountIs('AWS::SSM::Parameter', 0);
    }
  });

  it('uses no Secrets Manager', () => {
    expect(
      statements().some((s) => actionsOf(s).some((a) => a.startsWith('secretsmanager:'))),
    ).toBe(false);
  });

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

  it('limits the webhook to billing partitions of the table, and PutItem of its billing events', () => {
    const conditioned = statements('StripeWebhook').filter(
      (s) => s.Condition !== undefined && actionsOf(s).some((a) => a.startsWith('dynamodb:')),
    );
    expect(conditioned).toHaveLength(2);
    const leading = (s: (typeof conditioned)[number]) =>
      JSON.stringify(s.Condition).includes(PRODUCT_EVENT_PREFIXES.day);
    const [events, billing] = [conditioned.filter(leading), conditioned.filter((s) => !leading(s))];
    expect(billing[0]?.Effect).toBe('Allow');
    expect(billing[0]?.Condition).toEqual({
      'ForAllValues:StringLike': {
        'dynamodb:LeadingKeys': Object.values(PARTITION_PREFIXES).map((p) => `${p}*`),
      },
    });
    expect(actionsOf(billing[0]!).every((a) => !/Scan|Query|Delete|Batch/.test(a))).toBe(true);
    expect(billing[0]!.Resource).toEqual(clubTableArn());
    expect(events[0]?.Effect).toBe('Allow');
    expect(actionsOf(events[0]!)).toEqual(PRODUCT_EVENT_DAY_ACTIONS);
    expect(events[0]?.Condition).toEqual({
      'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': PRODUCT_EVENT_DAY_LEADING_KEYS },
    });
    expect(events[0]!.Resource).toEqual(clubTableArn());
    // Nothing else may touch the table unconditioned.
    expect(
      statements('StripeWebhook').filter(
        (s) => s.Condition === undefined && actionsOf(s).some((a) => a.startsWith('dynamodb:')),
      ),
    ).toEqual([]);
  });

  it('gives the club API item and query access only: no Scan, no Batch, no streams, no table admin', () => {
    const clubApi = statements('ClubApi').filter(
      (s) => s.Condition === undefined && actionsOf(s).some((a) => a.startsWith('dynamodb:')),
    );
    expect(clubApi).toHaveLength(1);
    expect(clubApi[0]!.Effect).toBe('Allow');
    expect(actionsOf(clubApi[0]!).sort()).toEqual([...CLUB_API_TABLE_ACTIONS].sort());
    expect(actionsOf(clubApi[0]!).some((a) => /Scan|Batch|Stream|Table/.test(a))).toBe(false);
    expect(clubApi[0]!.Resource).toEqual([clubTableArn(), clubTableArn('/index/*')]);
  });

  describe('site forms', () => {
    const tableStatements = () =>
      statements('SiteForms').filter((s) => actionsOf(s).some((a) => a.startsWith('dynamodb:')));

    it('may only PutItem and Query, only the site-form partitions of the shared table: no Scan, no Get, no admin list yet', () => {
      const table = tableStatements().filter((s) =>
        JSON.stringify(s.Condition).includes(SITE_FORM_LEADING_KEYS[0]!),
      );
      expect(table).toHaveLength(1);
      expect(table[0]!.Effect).toBe('Allow');
      expect(actionsOf(table[0]!).sort()).toEqual([...SITE_FORMS_TABLE_ACTIONS].sort());
      expect(
        SITE_FORMS_TABLE_ACTIONS.every((a) =>
          ['dynamodb:PutItem', 'dynamodb:GetItem', 'dynamodb:Query'].includes(a),
        ),
      ).toBe(true);
      expect(
        actionsOf(table[0]!).some((a) => /Scan|Batch|Update|Delete|Stream|Table|\*/.test(a)),
      ).toBe(false);
      // The shared table (owned by the data stack), not its indexes, and no table of its own.
      expect(table[0]!.Resource).toEqual(clubTableArn());
      t.resourceCountIs('AWS::DynamoDB::Table', 0);
      expect(table[0]!.Condition).toEqual({
        'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': SITE_FORM_LEADING_KEYS },
      });
      expect(SITE_FORM_LEADING_KEYS).toEqual(Object.values(SITE_FORM_PREFIXES).map((p) => `${p}*`));
      // Nothing in the API stack may Scan the table (a read-only admin list is a follow-up).
      expect(statements().some((s) => actionsOf(s).some((a) => /Scan/.test(a)))).toBe(false);
    });

    it('may only add (UpdateItem) to the visit-count partitions, and has no other table statement', () => {
      const all = tableStatements();
      expect(all).toHaveLength(3);
      const counts = all.find((s) =>
        JSON.stringify(s.Condition).includes(SITE_ANALYTICS_LEADING_KEYS[0]!),
      )!;
      expect(counts.Effect).toBe('Allow');
      expect(actionsOf(counts)).toEqual(['dynamodb:UpdateItem']);
      expect(SITE_ANALYTICS_TABLE_ACTIONS).toEqual(['dynamodb:UpdateItem']);
      expect(counts.Resource).toEqual(clubTableArn());
      expect(counts.Condition).toEqual({
        'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': SITE_ANALYTICS_LEADING_KEYS },
      });
      expect(SITE_ANALYTICS_LEADING_KEYS).toEqual(
        Object.values(SITE_ANALYTICS_PREFIXES).map((p) => `${p}*`),
      );
      // Neither statement reaches the other's partitions.
      for (const key of SITE_ANALYTICS_LEADING_KEYS)
        expect(SITE_FORM_LEADING_KEYS).not.toContain(key);
    });

    it('may only read or make (GetItem, PutItem) the daily rate-limit salt', () => {
      const salts = tableStatements().find((s) =>
        JSON.stringify(s.Condition).includes(RATE_SALT_LEADING_KEYS[0]!),
      )!;
      expect(salts.Effect).toBe('Allow');
      expect(actionsOf(salts).sort()).toEqual(['dynamodb:GetItem', 'dynamodb:PutItem']);
      expect(RATE_SALT_TABLE_ACTIONS.sort()).toEqual(['dynamodb:GetItem', 'dynamodb:PutItem']);
      expect(salts.Resource).toEqual(clubTableArn());
      expect(salts.Condition).toEqual({
        'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': RATE_SALT_LEADING_KEYS },
      });
      for (const key of RATE_SALT_LEADING_KEYS) {
        expect([...SITE_FORM_LEADING_KEYS, ...SITE_ANALYTICS_LEADING_KEYS]).not.toContain(key);
      }
    });

    it('keeps its partitions apart from billing and club items', () => {
      for (const prefix of [
        ...Object.values(SITE_FORM_PREFIXES),
        ...Object.values(SITE_ANALYTICS_PREFIXES),
        ...Object.values(RATE_SALT_PREFIXES),
      ]) {
        expect(BILLING_LEADING_KEYS.some((k) => prefix.startsWith(k.slice(0, -1)))).toBe(false);
        expect(prefix.startsWith('CLUB#')).toBe(false);
      }
    });

    it('takes POST from the site origin only, with no sign-in, and reads no secrets', () => {
      t.hasResourceProperties('AWS::Lambda::Url', {
        AuthType: 'NONE',
        TargetFunctionArn: { 'Fn::GetAtt': [Match.stringLikeRegexp('^SiteForms'), 'Arn'] },
        Cors: {
          AllowOrigins: [`https://${dev.domainName}`],
          AllowMethods: ['POST'],
          AllowHeaders: ['content-type'],
        },
      });
      t.hasResourceProperties('AWS::Lambda::Function', {
        Environment: {
          Variables: { [API_ENV.envName]: dev.name, [API_ENV.tableName]: dev.clubTableName },
        },
      });
      expect(
        statements('SiteForms').some((s) =>
          actionsOf(s).some((a) => /^(ssm|kms|s3|lambda):/.test(a)),
        ),
      ).toBe(false);
    });
  });

  it('lets the club API delete and read an account in the referenced user pool, nothing else there', () => {
    const pool = statements().filter((s) => actionsOf(s).some((a) => a.startsWith('cognito-idp:')));
    expect(pool).toHaveLength(1);
    expect(pool[0]!.Effect).toBe('Allow');
    // DELETE /me deletes the sign-in; product events read an account's email and creation date.
    expect(CLUB_API_USER_POOL_ACTIONS).toEqual([
      'cognito-idp:AdminDeleteUser',
      'cognito-idp:AdminGetUser',
    ]);
    expect(actionsOf(pool[0]!).sort()).toEqual([...CLUB_API_USER_POOL_ACTIONS].sort());
    expect(JSON.stringify(pool[0]!.Resource)).toContain(`userpool/${dev.cognito.userPoolId}`);
    expect(statements('ClubApi')).toContainEqual(pool[0]);
    // Referenced, never created: the data stack owns the pool.
    t.resourceCountIs('AWS::Cognito::UserPool', 0);
  });

  /** The club API's conditioned table statements: its Denies (billing, visit counts, salts). */
  const clubApiDenies = () =>
    statements('ClubApi').filter(
      (s) => s.Condition !== undefined && actionsOf(s).some((a) => a.startsWith('dynamodb:')),
    );

  it('denies the club API every write to the visit counts (only the site-forms Lambda adds)', () => {
    const conditioned = clubApiDenies();
    expect(conditioned).toHaveLength(3);
    expect(conditioned.every((s) => s.Effect === 'Deny')).toBe(true);
    const deny = conditioned.find(
      (s) =>
        JSON.stringify(s.Condition) ===
        JSON.stringify({
          'ForAnyValue:StringLike': { 'dynamodb:LeadingKeys': SITE_ANALYTICS_LEADING_KEYS },
        }),
    )!;
    expect(deny.Effect).toBe('Deny');
    expect(deny.Resource).toEqual(clubTableArn());
    expect(actionsOf(deny).sort()).toEqual([...CLUB_API_DENIED_BILLING_ACTIONS].sort());
  });

  it('denies the club API every action on the rate-limit salts (only the site-forms Lambda uses them)', () => {
    const deny = clubApiDenies().find(
      (s) =>
        JSON.stringify(s.Condition) ===
        JSON.stringify({
          'ForAnyValue:StringLike': { 'dynamodb:LeadingKeys': RATE_SALT_LEADING_KEYS },
        }),
    )!;
    expect(deny.Effect).toBe('Deny');
    expect(deny.Resource).toEqual(clubTableArn());
    expect(actionsOf(deny).sort()).toEqual([...CLUB_API_TABLE_ACTIONS].sort());
    expect(RATE_SALT_LEADING_KEYS).toEqual(Object.values(RATE_SALT_PREFIXES).map((p) => `${p}*`));
  });

  it('denies the club API every write to billing partitions (only the webhook writes them)', () => {
    const deny = clubApiDenies().find((s) =>
      JSON.stringify(s.Condition).includes(BILLING_LEADING_KEYS[0]!),
    )!;
    expect(deny.Effect).toBe('Deny');
    expect(deny.Resource).toEqual(clubTableArn());
    expect(deny.Condition).toEqual({
      'ForAnyValue:StringLike': { 'dynamodb:LeadingKeys': BILLING_LEADING_KEYS },
    });
    expect(BILLING_LEADING_KEYS).toEqual(Object.values(PARTITION_PREFIXES).map((p) => `${p}*`));
    // Every write the club API is allowed is denied there; reads and checks stay allowed.
    const writes = CLUB_API_TABLE_ACTIONS.filter((a) => /Put|Update|Delete|Write/.test(a));
    expect(writes.every((a) => actionsOf(deny).includes(a))).toBe(true);
    expect(actionsOf(deny).sort()).toEqual([...CLUB_API_DENIED_BILLING_ACTIONS].sort());
    expect(actionsOf(deny)).not.toContain('dynamodb:GetItem');
    expect(actionsOf(deny)).not.toContain('dynamodb:ConditionCheckItem');
  });

  it('looks up street addresses in the club API Lambda itself: no new resource, room for the Census', () => {
    // The geocode route (web admin address search) is one more route on the same pay-per-use
    // Function URL: still six Lambdas (with the site forms', comp plans' and metrics') and three
    // URLs, no API Gateway, nothing always on.
    t.resourceCountIs('AWS::Lambda::Function', 6);
    t.resourceCountIs('AWS::Lambda::Url', 3);
    const [, fn] = Object.entries(t.findResources('AWS::Lambda::Function')).find(([id]) =>
      id.startsWith('ClubApi'),
    )!;
    // The route gives up on the Census well before the Lambda times out, so it answers 502.
    expect(fn.Properties.Timeout * 1000).toBeGreaterThan(GEOCODE.upstreamTimeoutMs + 2_000);
    expect(fn.Properties.ReservedConcurrentExecutions).toBeUndefined();
    // A GET with the bearer token from the admin's origin (CORS on the Function URL).
    t.hasResourceProperties('AWS::Lambda::Url', {
      Cors: Match.objectLike({
        AllowOrigins: [`https://${dev.domainName}`],
        AllowMethods: ['*'],
        AllowHeaders: Match.arrayWith(['authorization']),
      }),
    });
  });

  describe('map-pack builder', () => {
    const builder = () => {
      const fns = t.findResources('AWS::Lambda::Function', {
        Properties: { Timeout: MAP_PACK_BUILD.timeoutSeconds },
      });
      expect(Object.keys(fns)).toHaveLength(1);
      return Object.entries(fns)[0]!;
    };

    it('runs on demand only: no Function URL, no schedule, bounded by a timeout', () => {
      const [id, fn] = builder();
      expect(id).toMatch(/^MapPackBuilder/);
      expect(fn.Properties.Environment.Variables).toEqual({
        [API_ENV.envName]: dev.name,
        [API_ENV.tableName]: dev.clubTableName,
        // The web stack's bucket, so CloudFront serves packs from the site domain.
        [API_ENV.mapPackBucket]: { 'Fn::ImportValue': expect.stringContaining('SiteBucket') },
        [API_ENV.webOrigin]: `https://${dev.domainName}`,
        // map_pack_built: the NAMES of the userHash key and of the lists, never their values.
        [secretParameterEnvVar('eventUserKey')]: '/hunt-club-mesh/dev/event-user-key',
        [configParameterEnvVar('internalAccounts')]: '/hunt-club-mesh/dev/internal-accounts',
        [configParameterEnvVar('operatorSubs')]: '/hunt-club-mesh/dev/operator-subs',
      });
      expect(MAP_PACK_BUILDER_SECRETS).toEqual(['eventUserKey']);
      expect(CLUB_DATA_CONFIG).toEqual(['operatorSubs', 'internalAccounts']);
      const urlTargets = JSON.stringify(
        Object.values(t.findResources('AWS::Lambda::Url')).map(
          (u) => u.Properties.TargetFunctionArn,
        ),
      );
      expect(urlTargets).not.toContain(id);
      // The schedules are the comp plans' and the metrics' (compPlans.test.ts, metrics.test.ts),
      // never the builder's.
      const ruleTargets = JSON.stringify(t.findResources('AWS::Events::Rule'));
      expect(ruleTargets).not.toContain(id);
      // The shared tile cap (MAP_PACK_LIMITS) assumes exactly this timeout.
      expect(fn.Properties.Timeout).toBe(MAP_PACK_BUILD.timeoutSeconds);
      // Never retried; no reserved concurrency (a table lock serializes builds).
      expect(fn.Properties.ReservedConcurrentExecutions).toBeUndefined();
      t.hasResourceProperties('AWS::Lambda::EventInvokeConfig', {
        MaximumRetryAttempts: 0,
        MaximumEventAgeInSeconds: MAP_PACK_BUILD.lockSeconds,
      });
    });

    const s3Statements = (role: 'ClubApi' | 'MapPackBuilder') =>
      statements(role).filter((s) => actionsOf(s).some((a) => a.startsWith('s3:')));
    /** The role's pack file removal: delete and list, each only under packs/. */
    const expectPackFileRemoval = (s3: ReturnType<typeof s3Statements>) => {
      const deletes = s3.filter((s) => actionsOf(s).some((a) => a.startsWith('s3:DeleteObject')));
      const lists = s3.filter((s) => actionsOf(s).includes('s3:ListBucket'));
      expect([deletes.length, lists.length]).toEqual([1, 1]);
      expect(actionsOf(deletes[0]!).every((a) => /^s3:DeleteObject/.test(a))).toBe(true);
      expect(JSON.stringify(deletes[0]!.Resource)).toContain(`/${MAP_PACKS_PREFIX}*`);
      expect(actionsOf(lists[0]!)).toEqual(['s3:ListBucket']);
      expect(lists[0]!.Condition).toEqual({
        StringLike: { 's3:prefix': [`${MAP_PACKS_PREFIX}*`] },
      });
      return s3.filter((s) => !deletes.includes(s) && !lists.includes(s));
    };

    it('writes, lists and deletes only under packs/ (a pack deleted while it built)', () => {
      const writes = expectPackFileRemoval(s3Statements('MapPackBuilder'));
      expect(writes).toHaveLength(1);
      expect(actionsOf(writes[0]!).every((a) => /^s3:(PutObject|Abort)/.test(a))).toBe(true);
      expect(JSON.stringify(writes[0]!.Resource)).toContain(`/${MAP_PACKS_PREFIX}*`);
      // Never reads anything in the bucket.
      expect(
        s3Statements('MapPackBuilder')
          .flatMap(actionsOf)
          .some((a) => /Get/.test(a)),
      ).toBe(false);
    });

    it('lets the club API list and delete pack files only under packs/ (a deleted property’s)', () => {
      // Nothing else: never read, write or touch anything else in the bucket.
      expect(expectPackFileRemoval(s3Statements('ClubApi'))).toEqual([]);
    });

    it('records packs with item access only, and map_pack_built only in the events’ days', () => {
      const ddb = statements('MapPackBuilder').filter((s) =>
        actionsOf(s).some((a) => a.startsWith('dynamodb:')),
      );
      expect(ddb).toHaveLength(2);
      const [events, packs] = [ddb.filter((s) => s.Condition), ddb.filter((s) => !s.Condition)];
      expect(actionsOf(packs[0]!).sort()).toEqual([...MAP_PACK_BUILDER_TABLE_ACTIONS].sort());
      expect(actionsOf(events[0]!)).toEqual(PRODUCT_EVENT_DAY_ACTIONS);
      expect(PRODUCT_EVENT_DAY_ACTIONS).toEqual(['dynamodb:PutItem']);
      expect(events[0]!.Condition).toEqual({
        'ForAllValues:StringLike': {
          'dynamodb:LeadingKeys': [`${PRODUCT_EVENT_PREFIXES.day}*`],
        },
      });
      expect(PRODUCT_EVENT_DAY_LEADING_KEYS).toEqual(['EVENTS#*']);
    });

    it('can be started only by the club API, which knows its name', () => {
      const invokers = statements().filter(
        (s) =>
          actionsOf(s).includes('lambda:InvokeFunction') &&
          JSON.stringify(s.Resource).includes('MapPackBuilder'),
      );
      expect(invokers).toHaveLength(1);
      expect(statements('ClubApi')).toContainEqual(invokers[0]);
      expect(JSON.stringify(invokers[0]!.Resource)).toContain('MapPackBuilder');
    });
  });
});

it('uses the app identity from @huntclub/shared', () => {
  expect(APP_ID).toBe('com.overcastly.huntclub');
});
