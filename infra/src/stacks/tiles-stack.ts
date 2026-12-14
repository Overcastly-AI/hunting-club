import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import type * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import { tileHostName } from '@huntclub/shared/tileHost';
import { httpsOrigin } from '@huntclub/shared/app';
import { tileBucketName, type EnvConfig } from '../../config';
import { TILE_CORS, tilesDistribution } from './tiles-distribution';
import { tileJsonMirror, tilesUploadRole } from './tiles-jobs';

export interface TilesStackProps extends StackProps {
  readonly config: EnvConfig;
}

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

    this.distribution = tilesDistribution(this, this.hostName, this.bucket, certificate);

    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(this.distribution));
    new route53.ARecord(this, 'AliasA', { zone, recordName: this.hostName, target });
    new route53.AaaaRecord(this, 'AliasAAAA', { zone, recordName: this.hostName, target });

    tileJsonMirror(this, this.bucket, this.hostName);
    const uploader = tilesUploadRole(this, config, this.bucket);

    new CfnOutput(this, 'TileHost', { value: httpsOrigin(this.hostName) });
    new CfnOutput(this, 'TileBucketName', { value: this.bucket.bucketName });
    new CfnOutput(this, 'TilesUploadRoleArn', { value: uploader.roleArn });
  }
}
