// The web stack's files and headers: the sample map pack and the 404 page; the security headers with
// the CSP from its one source; /join's headers and robots.txt; and no synth without a build, with the
// universal-link files once the app IDs are known.
import { join } from 'node:path';
import { APPLE_TEAM_ID, JOIN_PATH } from '@huntclub/shared/app';
import { contentSecurityPolicy, PERMISSIONS_POLICY } from '../src/security-headers';
import { App } from 'aws-cdk-lib';
import { Match } from 'aws-cdk-lib/assertions';
import { MAP_PACK_OBJECT } from '@huntclub/shared/maps';
import { SAMPLE_PACK_ID, SAMPLE_PACK_OWNER } from '@huntclub/shared/sample';
import { existsSync, readdirSync } from 'node:fs';
import { mapPackKey } from '@huntclub/shared';
import { samplePackPath } from '../src/paths';
import { dev } from '../config/dev';
import { buildApp } from '../src/app';
import { NOINDEX_HEADER, NOT_FOUND_OBJECT, ROBOTS_FILE, robotsTxt } from '../src/web-pages';
import { synthTemplates, WEB_DIST_FIXTURE } from './helpers';
import { deployments, t } from './web-template';

const wellKnown = (tpl = t) =>
  deployments(tpl).filter((d) => String(d.DistributionPaths ?? '').includes('.well-known'));

describe('web stack', () => {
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
});

describe('web stack', () => {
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
});

describe('web stack', () => {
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
});

describe('web stack', () => {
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
