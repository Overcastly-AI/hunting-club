import { RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import type * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import type { EnvConfig } from '../../config';
import { deployWebFiles, type WebDistPaths } from './web-deployments';
import { webAliasRecords, webDistribution } from './web-distribution';

export interface WebStackProps extends StackProps, WebDistPaths {
  readonly config: EnvConfig;
}

/**
 * The public site (site/dist, at the root), the club admin (web/dist, under /app/) and the
 * universal-link files: one private S3 bucket behind CloudFront (origin access control,
 * HTTPS only) at the environment's domain.
 */
export class WebStack extends Stack {
  readonly bucket: s3.Bucket;
  readonly distribution: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);
    const { config } = props;

    this.bucket = new s3.Bucket(this, 'SiteBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: false,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    this.distribution = webDistribution(this, config, this.bucket);
    webAliasRecords(this, config, this.distribution);
    deployWebFiles(this, config, props, this);
  }
}
