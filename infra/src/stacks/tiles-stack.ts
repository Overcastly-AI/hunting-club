import {
  CfnOutput,
  CustomResource,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as events from 'aws-cdk-lib/aws-events';
import * as eventTargets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import {
  HOSTED_ARCHIVES,
  OPENFREEMAP_TILEJSON,
  TILE_CACHE_SECONDS,
  TILE_MIRRORS,
  tileHostName,
  type TileCache,
} from '@huntclub/shared/tileHost';
import { httpsOrigin } from '@huntclub/shared/app';
import { API_ENV, tileBucketName, tileUploadRoleName, type EnvConfig } from '../../config';
import { AccessLogBucket } from '../constructs/access-log-bucket';
import { NodeLambda } from '../constructs/node-lambda';
import { STRICT_TRANSPORT_SECURITY } from '../security-headers';

export interface TilesStackProps extends StackProps {
  readonly config: EnvConfig;
}

/** Headers a range read of a PMTiles archive sends and reads back across origins. */
export const TILE_CORS = {
  allowHeaders: ['Range', 'If-Match', 'If-None-Match'],
  exposeHeaders: ['ETag', 'Content-Range', 'Content-Length', 'Accept-Ranges'],
} as const;

/** How often our copy of OpenFreeMap's TileJSON is refreshed (it names a weekly build). */
export const TILEJSON_REFRESH = Duration.hours(1);

/** How long one copy of the TileJSON may take (the Lambda's timeout, and the deploy's wait). */
export const TILEJSON_TIMEOUT = Duration.seconds(30);

/**
 * The tile host (owner decision D4): one CloudFront distribution at `tiles.<domain>` that mirrors
 * every upstream tile the style catalog reads (TILE_MIRRORS in @huntclub/shared, one behaviour
 * each, at the upstream's own path, so no function rewrites anything) and serves the tile bucket:
 * our copy of OpenFreeMap's TileJSON and our pre-built archives (HOSTED_ARCHIVES: the contours
 * and public land). Pay per use only: CloudFront,
 * S3, an hourly Lambda and no Lambda@Edge. Tiles only, cached long at the edge (TILE_CACHE_SECONDS).
 */
export class TilesStack extends Stack {
  readonly bucket: s3.Bucket;
  readonly distribution: cloudfront.Distribution;
  readonly hostName: string;

  constructor(scope: Construct, id: string, props: TilesStackProps) {
    super(scope, id, props);
    const { config } = props;
    this.hostName = tileHostName(config.domainName);

    // Range reads of our archives from the web admin's origin (and any other: free users' maps
    // read them too) need CORS from S3 itself for a preflight.
    this.bucket = new s3.Bucket(this, 'TileBucket', {
      bucketName: tileBucketName(config),
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: false,
      removalPolicy: RemovalPolicy.RETAIN,
      cors: [
        {
          allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.HEAD],
          allowedOrigins: ['*'],
          allowedHeaders: [...TILE_CORS.allowHeaders],
          exposedHeaders: [...TILE_CORS.exposeHeaders],
          maxAge: Duration.days(1).toSeconds(),
        },
      ],
      lifecycleRules: [{ abortIncompleteMultipartUploadAfter: Duration.days(1) }],
    });

    const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
      hostedZoneId: config.hostedZoneId,
      zoneName: config.domainName,
    });
    // In us-east-1 (the stack's region), as CloudFront requires; validated in our own zone.
    const certificate = new acm.Certificate(this, 'Certificate', {
      domainName: this.hostName,
      validation: acm.CertificateValidation.fromDns(zone),
    });

    // One cache policy per lifetime: the edge keeps a tile at least that long whatever the
    // upstream says (TTLs all equal), keyed by path only.
    const policies = new Map<string, cloudfront.CachePolicy>();
    const cachePolicy = (cache: TileCache) => {
      let policy = policies.get(cache);
      if (!policy) {
        const ttl = Duration.seconds(TILE_CACHE_SECONDS[cache]);
        policy = new cloudfront.CachePolicy(this, `Cache-${cache}`, {
          comment: `${this.hostName} tiles, ${cache}`,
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

    const responseHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, 'TileHeaders', {
      comment: `${this.hostName}: CORS for any origin, nosniff, HSTS`,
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

    // Read only (s3:GetObject), never LIST: with s3:ListBucket a request for "/" is S3's
    // ListObjects and answers with the bucket's name, owner and keys (UAT 2026-12-11). Without it
    // the root and any missing key are S3's 403, which is fine for a tile host.
    const bucketOrigin = origins.S3BucketOrigin.withOriginAccessControl(this.bucket, {
      originAccessLevels: [cloudfront.AccessLevel.READ],
    });
    const behavior = (
      origin: cloudfront.IOrigin,
      cache: TileCache,
    ): cloudfront.BehaviorOptions => ({
      origin,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
      cachePolicy: cachePolicy(cache),
      responseHeadersPolicy,
      compress: true,
    });
    const mirrors = Object.fromEntries(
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

    this.distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: `${this.hostName} map tiles (mirrors, contours and public land)`,
      ...new AccessLogBucket(this, 'AccessLogs').distributionLogging,
      domainNames: [this.hostName],
      certificate,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      // North America and Europe edges only: the cheapest price class.
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      // Nothing else is served: anything off the mirrors and our keys is the bucket's 403.
      defaultBehavior: behavior(bucketOrigin, 'hour'),
      additionalBehaviors: {
        [`/${OPENFREEMAP_TILEJSON.key}`]: behavior(bucketOrigin, 'hour'),
        // Our archives, by range (versioned keys: a year); a preflight goes to S3, which answers
        // it from the bucket's CORS.
        ...Object.fromEntries(
          HOSTED_ARCHIVES.map((archive) => [
            `/${archive.prefix}*`,
            {
              ...behavior(bucketOrigin, 'year'),
              allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
              cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
              originRequestPolicy: cloudfront.OriginRequestPolicy.CORS_S3_ORIGIN,
            },
          ]),
        ),
        ...mirrors,
      },
    });

    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(this.distribution));
    new route53.ARecord(this, 'AliasA', { zone, recordName: this.hostName, target });
    new route53.AaaaRecord(this, 'AliasAAAA', { zone, recordName: this.hostName, target });

    // Our copy of OpenFreeMap's TileJSON: written during the deploy, then every hour.
    const tileJson = new NodeLambda(this, 'TileJsonMirror', {
      entry: 'tilejson-mirror',
      timeout: TILEJSON_TIMEOUT,
      environment: {
        [API_ENV.tileBucket]: this.bucket.bucketName,
        [API_ENV.tileHost]: httpsOrigin(this.hostName),
      },
    });
    this.bucket.grantPut(tileJson.function, OPENFREEMAP_TILEJSON.key);
    new events.Rule(this, 'TileJsonSchedule', {
      description: "Copies OpenFreeMap's TileJSON to the tile host",
      schedule: events.Schedule.rate(TILEJSON_REFRESH),
      targets: [new eventTargets.LambdaFunction(tileJson.function, { retryAttempts: 2 })],
    });
    // The schedule's first run is an hour after the rule is created, so each deploy that changes
    // the Lambda (its code, or its bucket and host) also runs it once and waits: a custom resource
    // the same Lambda answers (no second Lambda). A failed copy fails the deploy; in between, the
    // copy stays in the retained bucket and the schedule keeps it current.
    new CustomResource(this, 'TileJsonOnDeploy', {
      resourceType: 'Custom::TileJsonCopy',
      serviceToken: tileJson.function.functionArn,
      serviceTimeout: TILEJSON_TIMEOUT,
      properties: { Version: tileJson.function.currentVersion.version },
    });

    // The archive build workflows (.github/workflows/contours.yml, public-land.yml) upload a
    // build with this role: GitHub OIDC for this repo's environment only, writing only under
    // the hosted archives' prefixes.
    const uploader = new iam.Role(this, 'TilesUpload', {
      roleName: tileUploadRoleName(config),
      description:
        'GitHub Actions archive builds (contours, public land): upload to the tile bucket',
      maxSessionDuration: Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(config.github.oidcProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': config.github.oidcSubject,
        },
      }),
    });
    // Read and delete too: contour shards are staged under contours/<version>/shards/ and joined.
    for (const archive of HOSTED_ARCHIVES)
      this.bucket.grantReadWrite(uploader, `${archive.prefix}*`);

    new CfnOutput(this, 'TileHost', { value: httpsOrigin(this.hostName) });
    new CfnOutput(this, 'TileBucketName', { value: this.bucket.bucketName });
    new CfnOutput(this, 'TilesUploadRoleArn', { value: uploader.roleArn });
  }
}
