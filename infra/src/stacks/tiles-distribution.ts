// Construct-building helpers for the Tiles stack (tiles-stack.ts): its cache policies, response
// headers and the CloudFront distribution with a behaviour per mirror and per hosted archive.
// Each one adds exactly what the stack used to add inline, with the same ids in the stack's own
// scope.
import { Duration } from 'aws-cdk-lib';
import type * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import {
  HOSTED_ARCHIVES,
  OPENFREEMAP_TILEJSON,
  TILE_CACHE_SECONDS,
  TILE_MIRRORS,
  type TileCache,
} from '@huntclub/shared/tileHost';
import { AccessLogBucket } from '../constructs/access-log-bucket';
import { STRICT_TRANSPORT_SECURITY } from '../security-headers';

/** Headers a range read of a PMTiles archive sends and reads back across origins. */
export const TILE_CORS = {
  allowHeaders: ['Range', 'If-Match', 'If-None-Match'],
  exposeHeaders: ['ETag', 'Content-Range', 'Content-Length', 'Accept-Ranges'],
} as const;

/**
 * One cache policy per lifetime: the edge keeps a tile at least that long whatever the upstream
 * says (TTLs all equal), keyed by path only. Each is made the first time a behaviour asks for it.
 */
function cachePolicies(
  scope: Construct,
  hostName: string,
): (cache: TileCache) => cloudfront.CachePolicy {
  const policies = new Map<string, cloudfront.CachePolicy>();
  return (cache) => {
    let policy = policies.get(cache);
    if (!policy) {
      const ttl = Duration.seconds(TILE_CACHE_SECONDS[cache]);
      policy = new cloudfront.CachePolicy(scope, `Cache-${cache}`, {
        comment: `${hostName} tiles, ${cache}`,
        minTtl: ttl,
        defaultTtl: ttl,
        maxTtl: ttl,
        queryStringBehavior: cloudfront.CacheQueryStringBehavior.none(),
        headerBehavior: cloudfront.CacheHeaderBehavior.none(),
        cookieBehavior: cloudfront.CacheCookieBehavior.none(),
        enableAcceptEncodingGzip: true,
        enableAcceptEncodingBrotli: true,
      });
      policies.set(cache, policy);
    }
    return policy;
  };
}

function tileHeaders(scope: Construct, hostName: string): cloudfront.ResponseHeadersPolicy {
  return new cloudfront.ResponseHeadersPolicy(scope, 'TileHeaders', {
    comment: `${hostName}: CORS for any origin, nosniff, HSTS`,
    corsBehavior: {
      accessControlAllowCredentials: false,
      accessControlAllowHeaders: [...TILE_CORS.allowHeaders],
      accessControlAllowMethods: ['GET', 'HEAD', 'OPTIONS'],
      accessControlAllowOrigins: ['*'],
      accessControlExposeHeaders: [...TILE_CORS.exposeHeaders],
      accessControlMaxAge: Duration.days(1),
      originOverride: true,
    },
    securityHeadersBehavior: {
      contentTypeOptions: { override: true },
      strictTransportSecurity: STRICT_TRANSPORT_SECURITY,
    },
  });
}

type TileBehavior = (origin: cloudfront.IOrigin, cache: TileCache) => cloudfront.BehaviorOptions;

function tileBehavior(scope: Construct, hostName: string): TileBehavior {
  const cachePolicy = cachePolicies(scope, hostName);
  const responseHeadersPolicy = tileHeaders(scope, hostName);
  return (origin, cache) => ({
    origin,
    viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
    cachePolicy: cachePolicy(cache),
    responseHeadersPolicy,
    compress: true,
  });
}

/** One behaviour per upstream mirror, at the upstream's own path (no function rewrites it). */
function mirrorBehaviors(behavior: TileBehavior): Record<string, cloudfront.BehaviorOptions> {
  return Object.fromEntries(
    TILE_MIRRORS.map((m) => [
      `${m.prefix}*`,
      behavior(
        new origins.HttpOrigin(new URL(m.upstream).host, {
          protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
          originSslProtocols: [cloudfront.OriginSslPolicy.TLS_V1_2],
        }),
        m.cache,
      ),
    ]),
  );
}

/**
 * Our archives, by range (versioned keys: a year); a preflight goes to S3, which answers it from
 * the bucket's CORS.
 */
function archiveBehaviors(
  behavior: TileBehavior,
  bucketOrigin: cloudfront.IOrigin,
): Record<string, cloudfront.BehaviorOptions> {
  return Object.fromEntries(
    HOSTED_ARCHIVES.map((archive) => [
      `/${archive.prefix}*`,
      {
        ...behavior(bucketOrigin, 'year'),
        allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
        cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
        originRequestPolicy: cloudfront.OriginRequestPolicy.CORS_S3_ORIGIN,
      },
    ]),
  );
}

/** The tile host's distribution: the mirrors and the tile bucket, at `hostName`. */
export function tilesDistribution(
  scope: Construct,
  hostName: string,
  bucket: s3.IBucket,
  certificate: acm.ICertificate,
): cloudfront.Distribution {
  const behavior = tileBehavior(scope, hostName);
  // Read only (s3:GetObject), never LIST: with s3:ListBucket a request for "/" is S3's
  // ListObjects and answers with the bucket's name, owner and keys (UAT 2026-12-11). Without it
  // the root and any missing key are S3's 403, which is fine for a tile host.
  const bucketOrigin = origins.S3BucketOrigin.withOriginAccessControl(bucket, {
    originAccessLevels: [cloudfront.AccessLevel.READ],
  });
  const mirrors = mirrorBehaviors(behavior);
  return new cloudfront.Distribution(scope, 'Distribution', {
    comment: `${hostName} map tiles (mirrors, contours and public land)`,
    ...new AccessLogBucket(scope, 'AccessLogs').distributionLogging,
    domainNames: [hostName],
    certificate,
    minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
    httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
    // North America and Europe edges only: the cheapest price class.
    priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
    // Nothing else is served: anything off the mirrors and our keys is the bucket's 403.
    defaultBehavior: behavior(bucketOrigin, 'hour'),
    additionalBehaviors: {
      [`/${OPENFREEMAP_TILEJSON.key}`]: behavior(bucketOrigin, 'hour'),
      ...archiveBehaviors(behavior, bucketOrigin),
      ...mirrors,
    },
  });
}
