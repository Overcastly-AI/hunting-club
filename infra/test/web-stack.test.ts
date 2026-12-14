// The web stack: the private bucket and CloudFront over HTTPS; routing (a missing file a 404, page
// paths to index.html, the alias records); and the site and admin deployments, assets cached for a
// year and pages never.
import { OG_IMAGE } from '@huntclub/site/routes';
import { Match } from 'aws-cdk-lib/assertions';
import { MAP_PACKS_PREFIX } from '@huntclub/shared/maps';
import { dev } from '../config/dev';
import { ADMIN_PREFIX, ROBOTS_FILE, webPageRewriteSource } from '../src/web-pages';
import { deployments, t } from './web-template';

/** The web stack's bucket deployment whose logical id starts with `id`. */
const byId = (id: string) =>
  Object.entries(t.findResources('Custom::CDKBucketDeployment')).find(([key]) =>
    key.startsWith(id),
  )![1].Properties;

describe('web stack', () => {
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
});

describe('web stack', () => {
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
});

describe('web stack', () => {
  it('deploys the site at the root and the admin under /app/: assets for a year, pages never cached', () => {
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
});
