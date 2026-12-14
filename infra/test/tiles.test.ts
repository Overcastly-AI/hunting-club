// The tile host (tiles-stack.ts): one CloudFront host, a behaviour per mirror at the upstream's
// own path, our bucket for the TileJSON copy and our archives, no functions at the edge.
import { Match } from 'aws-cdk-lib/assertions';
import {
  HOSTED_ARCHIVES,
  OPENFREEMAP_TILEJSON,
  TILE_CACHE_SECONDS,
  TILE_MIRRORS,
  tileHostName,
} from '@huntclub/shared/tileHost';
import { tileUploadRoleName, tileBucketName } from '../config';
import { dev } from '../config/dev';
import { TILE_CORS } from '../src/stacks/tiles-distribution';
import { TILEJSON_TIMEOUT } from '../src/stacks/tiles-jobs';
import { synthTemplates } from './helpers';

const t = synthTemplates().tiles;
const host = tileHostName(dev.domainName);

type Behavior = {
  PathPattern: string;
  TargetOriginId: string;
  CachePolicyId: { Ref: string };
  AllowedMethods: string[];
  FunctionAssociations?: unknown;
  LambdaFunctionAssociations?: unknown;
};
type Origin = { Id: string; DomainName: unknown; S3OriginConfig?: unknown };

const config = Object.values(t.findResources('AWS::CloudFront::Distribution'))[0]!.Properties
  .DistributionConfig as {
  Aliases: string[];
  CacheBehaviors: Behavior[];
  DefaultCacheBehavior: Behavior;
  Origins: Origin[];
  PriceClass: string;
};
const behavior = (path: string) => config.CacheBehaviors.find((b) => b.PathPattern === path)!;
const originOf = (b: Behavior) => config.Origins.find((o) => o.Id === b.TargetOriginId)!;
const ttlOf = (b: Behavior) =>
  t.findResources('AWS::CloudFront::CachePolicy')[b.CachePolicyId.Ref]!.Properties
    .CachePolicyConfig as {
    MinTTL: number;
    DefaultTTL: number;
    MaxTTL: number;
    ParametersInCacheKeyAndForwardedToOrigin: {
      QueryStringsConfig: { QueryStringBehavior: string };
    };
  };
const isBucket = (o: Origin) => o.S3OriginConfig !== undefined;

describe('tile host', () => {
  it('is one distribution at tiles.<domain>, in the cheapest price class, with its own certificate', () => {
    t.resourceCountIs('AWS::CloudFront::Distribution', 1);
    expect(config.Aliases).toEqual([host]);
    expect(config.PriceClass).toBe('PriceClass_100');
    t.hasResourceProperties('AWS::CertificateManager::Certificate', {
      DomainName: host,
      ValidationMethod: 'DNS',
    });
    t.hasResourceProperties('AWS::Route53::RecordSet', { Name: `${host}.`, Type: 'A' });
    t.hasResourceProperties('AWS::Route53::RecordSet', { Name: `${host}.`, Type: 'AAAA' });
  });

  it.each(TILE_MIRRORS.map((m) => [m.id, m] as const))(
    'mirrors %s at its upstream path, cached for its lifetime',
    (_, mirror) => {
      const b = behavior(`${mirror.prefix}*`);
      expect(originOf(b).DomainName).toBe(new URL(mirror.upstream).host);
      const policy = ttlOf(b);
      const ttl = TILE_CACHE_SECONDS[mirror.cache];
      expect([policy.MinTTL, policy.DefaultTTL, policy.MaxTTL]).toEqual([ttl, ttl, ttl]);
      expect(policy.ParametersInCacheKeyAndForwardedToOrigin.QueryStringsConfig).toEqual({
        QueryStringBehavior: 'none',
      });
      expect(b.AllowedMethods).toEqual(['GET', 'HEAD']);
    },
  );
});

describe('tile host', () => {
  it('serves our TileJSON copy and our archives (contours, public land) from the bucket', () => {
    const tileJson = behavior(`/${OPENFREEMAP_TILEJSON.key}`);
    expect(isBucket(originOf(tileJson))).toBe(true);
    expect(ttlOf(tileJson).DefaultTTL).toBe(TILE_CACHE_SECONDS.hour);
    expect(HOSTED_ARCHIVES.map((a) => a.prefix)).toEqual(['contours/', 'public-land/']);
    for (const archive of HOSTED_ARCHIVES) {
      const b = behavior(`/${archive.prefix}*`);
      expect(isBucket(originOf(b))).toBe(true);
      expect(ttlOf(b).DefaultTTL).toBe(TILE_CACHE_SECONDS.year);
      expect(b.AllowedMethods).toEqual(['GET', 'HEAD', 'OPTIONS']);
    }
    t.hasResourceProperties('AWS::S3::Bucket', {
      BucketName: tileBucketName(dev),
      CorsConfiguration: {
        CorsRules: [
          Match.objectLike({
            AllowedOrigins: ['*'],
            AllowedHeaders: [...TILE_CORS.allowHeaders],
            ExposedHeaders: [...TILE_CORS.exposeHeaders],
          }),
        ],
      },
    });
  });
});

describe('tile host', () => {
  it('never lists the bucket: private, read through CloudFront with s3:GetObject only', () => {
    t.hasResourceProperties('AWS::S3::Bucket', {
      BucketName: tileBucketName(dev),
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
    // No S3 website endpoint (it would list nothing, but it would serve the bucket publicly).
    for (const bucket of Object.values(t.findResources('AWS::S3::Bucket')))
      expect(bucket.Properties.WebsiteConfiguration).toBeUndefined();
    // The tile bucket's policy (the access log bucket has its own: TLS only, no allows).
    const policies = Object.values(t.findResources('AWS::S3::BucketPolicy')).filter((p) =>
      (p.Properties.Bucket as { Ref: string }).Ref.startsWith('TileBucket'),
    );
    expect(policies).toHaveLength(1);
    type Statement = { Effect: string; Action: string | string[]; Principal?: unknown };
    const statements = (policies[0]!.Properties.PolicyDocument as { Statement: Statement[] })
      .Statement;
    const actions = (s: Statement) => [s.Action].flat();
    const allows = statements.filter((s) => s.Effect === 'Allow');
    // Nobody is allowed to list: "/" on the tile host would be S3's ListObjects.
    expect(allows.filter((s) => actions(s).some((a) => /^s3:(List|\*)/.test(a)))).toEqual([]);
    // The distribution reads objects and nothing else, and nothing is public.
    expect(allows.map((s) => [actions(s), s.Principal])).toEqual([
      [['s3:GetObject'], { Service: 'cloudfront.amazonaws.com' }],
    ]);
    // The root goes to the bucket (no default root object), so without ListBucket it is a 403.
    expect(isBucket(originOf(config.DefaultCacheBehavior))).toBe(true);
    expect((config as { DefaultRootObject?: string }).DefaultRootObject).toBeUndefined();
  });
});

describe('tile host', () => {
  it('runs nothing at the edge: no CloudFront Functions, no Lambda@Edge', () => {
    t.resourceCountIs('AWS::CloudFront::Function', 0);
    for (const b of [config.DefaultCacheBehavior, ...config.CacheBehaviors]) {
      expect(b.FunctionAssociations).toBeUndefined();
      expect(b.LambdaFunctionAssociations).toBeUndefined();
    }
  });

  it('answers any origin with CORS for range reads', () => {
    t.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
      ResponseHeadersPolicyConfig: Match.objectLike({
        CorsConfig: Match.objectLike({
          AccessControlAllowOrigins: { Items: ['*'] },
          AccessControlExposeHeaders: { Items: [...TILE_CORS.exposeHeaders] },
        }),
      }),
    });
  });

  it('tells browsers to use HTTPS only (HSTS, a year), like the web', () => {
    t.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
      ResponseHeadersPolicyConfig: Match.objectLike({
        SecurityHeadersConfig: Match.objectLike({
          ContentTypeOptions: { Override: true },
          StrictTransportSecurity: { AccessControlMaxAgeSec: 31536000, Override: true },
        }),
      }),
    });
  });
});

describe('tile host', () => {
  it('refreshes the TileJSON copy every hour, allowed to write only that key', () => {
    t.hasResourceProperties('AWS::Events::Rule', { ScheduleExpression: 'rate(1 hour)' });
    t.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(['s3:PutObject']),
            Resource: {
              'Fn::Join': ['', [Match.anyValue(), `/${OPENFREEMAP_TILEJSON.key}`]],
            },
          }),
        ]),
      },
    });
  });

  it('copies the TileJSON during each deploy that changes the mirror Lambda, with that Lambda', () => {
    const fns = t.findResources('AWS::Lambda::Function');
    const [mirror] = Object.entries(fns).find(([, fn]) =>
      JSON.stringify(fn.Properties.Environment ?? {}).includes('TILE_HOST'),
    )!;
    // No second (CDK provider) Lambda: the mirror answers the deploy itself.
    expect(Object.keys(fns)).toEqual([mirror]);
    const [version] = Object.keys(t.findResources('AWS::Lambda::Version'));
    t.hasResource('Custom::TileJsonCopy', {
      Properties: {
        ServiceToken: { 'Fn::GetAtt': [mirror, 'Arn'] },
        ServiceTimeout: String(TILEJSON_TIMEOUT.toSeconds()),
        Version: { 'Fn::GetAtt': [version, 'Version'] },
      },
    });
    expect(fns[mirror]!.Properties.Timeout).toBe(TILEJSON_TIMEOUT.toSeconds());
  });
});

describe('tile host', () => {
  it("lets only this repo's dev environment upload our archives, only under their prefixes", () => {
    t.hasResourceProperties('AWS::IAM::Role', {
      RoleName: tileUploadRoleName(dev),
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Action: 'sts:AssumeRoleWithWebIdentity',
            Principal: { Federated: dev.github.oidcProviderArn },
            Condition: {
              StringEquals: {
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                'token.actions.githubusercontent.com:sub': dev.github.oidcSubject,
              },
            },
          }),
        ],
      },
    });
    for (const archive of HOSTED_ARCHIVES)
      t.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: {
          Statement: Match.arrayWith([
            Match.objectLike({
              Action: Match.arrayWith(['s3:DeleteObject*', 's3:PutObject']),
              Resource: Match.arrayWith([
                { 'Fn::Join': ['', [Match.anyValue(), `/${archive.prefix}*`]] },
              ]),
            }),
          ]),
        },
      });
  });
});
