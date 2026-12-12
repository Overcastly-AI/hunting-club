import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import type * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';
import { ACCESS_LOG_EXPIRATION } from '../retention';

/**
 * Where a CloudFront distribution writes its standard access logs (IP address, time, path):
 * private, TLS-only, and every file deleted at ACCESS_LOG_EXPIRATION. Standard logging to S3 is
 * free; only the S3 storage bills (pennies). CloudFront delivers through an ACL, so the bucket
 * allows ACLs, with this account owning every log file it receives.
 */
export class AccessLogBucket extends Construct {
  readonly bucket: s3.Bucket;

  constructor(scope: Construct, id: string) {
    super(scope, id);
    this.bucket = new s3.Bucket(this, 'Bucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: false,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_PREFERRED,
      // Logs age out on their own; a deleted stack leaves the bucket to finish expiring them.
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [
        {
          expiration: ACCESS_LOG_EXPIRATION,
          abortIncompleteMultipartUploadAfter: Duration.days(1),
        },
      ],
    });
  }

  /** The distribution props that send its standard access logs to this bucket. */
  get distributionLogging(): Pick<cloudfront.DistributionProps, 'enableLogging' | 'logBucket'> {
    return { enableLogging: true, logBucket: this.bucket };
  }
}
