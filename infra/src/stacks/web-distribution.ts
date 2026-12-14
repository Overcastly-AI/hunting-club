// Construct-building helpers for the Web stack (web-stack.ts): its CloudFront distribution, the
// security headers it sends and the DNS records that point at it. Each one adds exactly what the
// stack used to add inline, with the same ids in the stack's own scope.
import { Duration } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import { JOIN_PATH } from '@huntclub/shared/app';
import type { EnvConfig } from '../../config';
import { AccessLogBucket } from '../constructs/access-log-bucket';
import { NOINDEX_HEADER, NOT_FOUND_OBJECT, webPageRewriteSource } from '../web-pages';
import {
  contentSecurityPolicy as webContentSecurityPolicy,
  PERMISSIONS_POLICY,
  REFERRER_POLICY,
  STRICT_TRANSPORT_SECURITY,
} from '../security-headers';

/**
 * Security headers (security-headers.ts, one source with the smoke check): HSTS, nosniff, no
 * framing, the Content-Security-Policy and Permissions-Policy, plus X-Robots-Tag where search
 * engines must stay out.
 */
function headersPolicy(
  scope: Construct,
  id: string,
  config: EnvConfig,
  referrerPolicy: cloudfront.HeadersReferrerPolicy,
): cloudfront.ResponseHeadersPolicy {
  return new cloudfront.ResponseHeadersPolicy(scope, id, {
    comment: `${config.domainName} security headers, referrer ${referrerPolicy}`,
    securityHeadersBehavior: {
      contentSecurityPolicy: {
        contentSecurityPolicy: webContentSecurityPolicy(config),
        override: true,
      },
      contentTypeOptions: { override: true },
      frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
      referrerPolicy: { referrerPolicy, override: true },
      strictTransportSecurity: STRICT_TRANSPORT_SECURITY,
      xssProtection: { protection: true, modeBlock: true, override: true },
    },
    customHeadersBehavior: {
      customHeaders: [
        { ...PERMISSIONS_POLICY, override: true },
        ...(config.searchIndexing ? [] : [{ ...NOINDEX_HEADER, override: true }]),
      ],
    },
  });
}

/** One cache behaviour over the bucket: every page passes the route registry's function. */
type WebBehavior = (headers: cloudfront.IResponseHeadersPolicy) => cloudfront.BehaviorOptions;

function webBehavior(scope: Construct, bucket: s3.IBucket): WebBehavior {
  // Pay-per-request (no always-on compute): the allowlist and redirects from the site's
  // route registry (see web-pages.ts).
  const webPages = new cloudfront.Function(scope, 'WebPageRewrite', {
    comment: 'Site pages, the admin under /app/, and redirects (from the route registry)',
    runtime: cloudfront.FunctionRuntime.JS_2_0,
    code: cloudfront.FunctionCode.fromInline(webPageRewriteSource()),
  });
  // LIST lets S3 answer a missing file with 404 instead of 403. Listing itself is
  // unreachable: `/` is the default root object and query strings are not forwarded.
  const origin = origins.S3BucketOrigin.withOriginAccessControl(bucket, {
    originAccessLevels: [cloudfront.AccessLevel.READ, cloudfront.AccessLevel.LIST],
  });
  return (responseHeadersPolicy) => ({
    origin,
    viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
    responseHeadersPolicy,
    functionAssociations: [
      { function: webPages, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
    ],
  });
}

/**
 * The distribution in front of the site bucket. /join sends no referrer at all: its URL holds an
 * invite (in the fragment, which browsers never send, but no page there should leak even its
 * path).
 */
export function webDistribution(
  scope: Construct,
  config: EnvConfig,
  bucket: s3.IBucket,
): cloudfront.Distribution {
  const behavior = webBehavior(scope, bucket);
  const headers = headersPolicy(scope, 'Headers', config, REFERRER_POLICY.site);
  const joinHeaders = headersPolicy(scope, 'JoinHeaders', config, REFERRER_POLICY.join);
  return new cloudfront.Distribution(scope, 'Distribution', {
    comment: `${config.domainName} public site and club admin`,
    ...new AccessLogBucket(scope, 'AccessLogs').distributionLogging,
    domainNames: [config.domainName],
    certificate: acm.Certificate.fromCertificateArn(scope, 'Certificate', config.certificateArn),
    defaultRootObject: 'index.html',
    minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
    httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
    // North America and Europe edges only: the cheapest price class.
    priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
    defaultBehavior: behavior(headers),
    // The invite page, and its trailing-slash form (which the function redirects).
    additionalBehaviors: Object.fromEntries(
      [JOIN_PATH, `${JOIN_PATH}/*`].map((pattern) => [pattern, behavior(joinHeaders)]),
    ),
    // A missing file (S3 404, or 403 if listing were ever denied) is the branded 404 page,
    // with a real 404 status: no soft 404s.
    errorResponses: [404, 403].map((httpStatus) => ({
      httpStatus,
      responseHttpStatus: 404,
      responsePagePath: NOT_FOUND_OBJECT,
      ttl: Duration.minutes(1),
    })),
  });
}

/** The environment's domain (A and AAAA) pointing at the distribution. */
export function webAliasRecords(
  scope: Construct,
  config: EnvConfig,
  distribution: cloudfront.IDistribution,
): void {
  const zone = route53.HostedZone.fromHostedZoneAttributes(scope, 'Zone', {
    hostedZoneId: config.hostedZoneId,
    zoneName: config.domainName,
  });
  const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
  new route53.ARecord(scope, 'AliasA', { zone, target });
  new route53.AaaaRecord(scope, 'AliasAAAA', { zone, target });
}
