import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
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
  CONTOURS_PREFIX,
  OPENFREEMAP_TILEJSON,
  TILE_CACHE_SECONDS,
  TILE_MIRRORS,
  tileHostName,
  type TileCache,
} from '@huntclub/shared/tileHost';
import { API_ENV, contoursUploadRoleName, tileBucketName, type EnvConfig } from '../../config';
import { NodeLambda } from '../constructs/node-lambda';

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

/**
 * The tile host (owner decision D4): one CloudFront distribution at `tiles.<domain>` that mirrors
 * every upstream tile the style catalog reads (TILE_MIRRORS in @huntclub/shared, one behaviour
 * each, at the upstream's own path, so no function rewrites anything) and serves the tile bucket:
 * our copy of OpenFreeMap's TileJSON and the pre-built contours. Pay per use only: CloudFront,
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

    // Range reads of the contours from the web admin's origin (and any other: free users' maps
    // read it too) need CORS from S3 itself for a preflight.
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
    // upstream says (TTLs all equal), keyed by path only, or path and query for an export.
    const policies = new Map<string, cloudfront.CachePolicy>();
    const cachePolicy = (cache: TileCache, query: boolean) => {
      const key = `${cache}${query ? 'Query' : ''}`;
      let policy = policies.get(key);
      if (!policy) {
        const ttl = Duration.seconds(TILE_CACHE_SECONDS[cache]);
        policy = new cloudfront.CachePolicy(this, `Cache-${key}`, {
          comment: `${this.hostName} tiles, ${cache}${query ? ', by query' : ''}`,
          minTtl: ttl,
          defaultTtl: ttl,
          maxTtl: ttl,
          queryStringBehavior: query
            ? cloudfront.CacheQueryStringBehavior.all()
            : cloudfront.CacheQueryStringBehavior.none(),
          headerBehavior: cloudfront.CacheHeaderBehavior.none(),
          cookieBehavior: cloudfront.CacheCookieBehavior.none(),
          enableAcceptEncodingGzip: true,
          enableAcceptEncodingBrotli: true,
        });
        policies.set(key, policy);
      }
      return policy;
    };

    const responseHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, 'TileHeaders', {
      comment: `${this.hostName}: CORS for any origin, nosniff`,
      corsBehavior: {
        accessControlAllowCredentials: false,
        accessControlAllowHeaders: [...TILE_CORS.allowHeaders],
        accessControlAllowMethods: ['GET', 'HEAD', 'OPTIONS'],
        accessControlAllowOrigins: ['*'],
        accessControlExposeHeaders: [...TILE_CORS.exposeHeaders],
        accessControlMaxAge: Duration.days(1),
        originOverride: true,
      },
      securityHeadersBehavior: { contentTypeOptions: { override: true } },
    });

    const bucketOrigin = origins.S3BucketOrigin.withOriginAccessControl(this.bucket, {
      // LIST: a missing key is a 404, not a 403.
      originAccessLevels: [cloudfront.AccessLevel.READ, cloudfront.AccessLevel.LIST],
    });
    const behavior = (
      origin: cloudfront.IOrigin,
      cache: TileCache,
      query = false,
    ): cloudfront.BehaviorOptions => ({
      origin,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
      cachePolicy: cachePolicy(cache, query),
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
          m.query,
        ),
      ]),
    );

    this.distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: `${this.hostName} map tiles (mirrors and contours)`,
      domainNames: [this.hostName],
      certificate,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      // North America and Europe edges only: the cheapest price class.
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      // Nothing else is served: anything off the mirrors is the bucket's 404.
      defaultBehavior: behavior(bucketOrigin, 'hour'),
      additionalBehaviors: {
        [`/${OPENFREEMAP_TILEJSON.key}`]: behavior(bucketOrigin, 'hour'),
        // Range reads; a preflight goes to S3, which answers it from the bucket's CORS.
        [`/${CONTOURS_PREFIX}*`]: {
          ...behavior(bucketOrigin, 'year'),
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
          cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
          originRequestPolicy: cloudfront.OriginRequestPolicy.CORS_S3_ORIGIN,
        },
        ...mirrors,
      },
    });

    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(this.distribution));
    new route53.ARecord(this, 'AliasA', { zone, recordName: this.hostName, target });
    new route53.AaaaRecord(this, 'AliasAAAA', { zone, recordName: this.hostName, target });

    // Our copy of OpenFreeMap's TileJSON, every hour (and so within the hour of a first deploy).
    const tileJson = new NodeLambda(this, 'TileJsonMirror', {
      entry: 'tilejson-mirror',
      timeout: Duration.seconds(30),
      environment: {
        [API_ENV.tileBucket]: this.bucket.bucketName,
        [API_ENV.tileHost]: `https://${this.hostName}`,
      },
    });
    this.bucket.grantPut(tileJson.function, OPENFREEMAP_TILEJSON.key);
    new events.Rule(this, 'TileJsonSchedule', {
      description: "Copies OpenFreeMap's TileJSON to the tile host",
      schedule: events.Schedule.rate(TILEJSON_REFRESH),
      targets: [new eventTargets.LambdaFunction(tileJson.function, { retryAttempts: 2 })],
    });

    // The Contours workflow (.github/workflows/contours.yml) uploads a build with this role:
    // GitHub OIDC for this repo's environment only, writing only under contours/.
    const uploader = new iam.Role(this, 'ContoursUpload', {
      roleName: contoursUploadRoleName(config),
      description: 'GitHub Actions Contours workflow: uploads contour builds to the tile bucket',
      maxSessionDuration: Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(config.github.oidcProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': config.github.oidcSubject,
        },
      }),
    });
    // Read and delete too: shards are staged under contours/<version>/shards/ and joined.
    this.bucket.grantReadWrite(uploader, `${CONTOURS_PREFIX}*`);

    new CfnOutput(this, 'TileHost', { value: `https://${this.hostName}` });
    new CfnOutput(this, 'TileBucketName', { value: this.bucket.bucketName });
    new CfnOutput(this, 'ContoursUploadRoleArn', { value: uploader.roleArn });
  }
}
