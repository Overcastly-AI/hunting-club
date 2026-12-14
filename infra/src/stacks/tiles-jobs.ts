// The Tiles stack's jobs (tiles-stack.ts): the hourly copy of OpenFreeMap's TileJSON and the role
// the archive build workflows upload with. Each adds exactly what the stack used to add inline,
// with the same ids in the stack's own scope.
import { CustomResource, Duration } from 'aws-cdk-lib';
import * as events from 'aws-cdk-lib/aws-events';
import * as eventTargets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import { HOSTED_ARCHIVES, OPENFREEMAP_TILEJSON } from '@huntclub/shared/tileHost';
import { httpsOrigin } from '@huntclub/shared/app';
import { API_ENV, tileUploadRoleName, type EnvConfig } from '../../config';
import { NodeLambda } from '../constructs/node-lambda';

/** How often our copy of OpenFreeMap's TileJSON is refreshed (it names a weekly build). */
export const TILEJSON_REFRESH = Duration.hours(1);

/** How long one copy of the TileJSON may take (the Lambda's timeout, and the deploy's wait). */
export const TILEJSON_TIMEOUT = Duration.seconds(30);

/** Our copy of OpenFreeMap's TileJSON: written during the deploy, then every hour. */
export function tileJsonMirror(scope: Construct, bucket: s3.IBucket, hostName: string): void {
  const tileJson = new NodeLambda(scope, 'TileJsonMirror', {
    entry: 'tilejson-mirror',
    timeout: TILEJSON_TIMEOUT,
    environment: {
      [API_ENV.tileBucket]: bucket.bucketName,
      [API_ENV.tileHost]: httpsOrigin(hostName),
    },
  });
  bucket.grantPut(tileJson.function, OPENFREEMAP_TILEJSON.key);
  new events.Rule(scope, 'TileJsonSchedule', {
    description: "Copies OpenFreeMap's TileJSON to the tile host",
    schedule: events.Schedule.rate(TILEJSON_REFRESH),
    targets: [new eventTargets.LambdaFunction(tileJson.function, { retryAttempts: 2 })],
  });
  // The schedule's first run is an hour after the rule is created, so each deploy that changes
  // the Lambda (its code, or its bucket and host) also runs it once and waits: a custom resource
  // the same Lambda answers (no second Lambda). A failed copy fails the deploy; in between, the
  // copy stays in the retained bucket and the schedule keeps it current.
  new CustomResource(scope, 'TileJsonOnDeploy', {
    resourceType: 'Custom::TileJsonCopy',
    serviceToken: tileJson.function.functionArn,
    serviceTimeout: TILEJSON_TIMEOUT,
    properties: { Version: tileJson.function.currentVersion.version },
  });
}

/**
 * The archive build workflows (.github/workflows/contours.yml, public-land.yml) upload a build
 * with this role: GitHub OIDC for this repo's environment only, writing only under the hosted
 * archives' prefixes.
 */
export function tilesUploadRole(scope: Construct, config: EnvConfig, bucket: s3.IBucket): iam.Role {
  const uploader = new iam.Role(scope, 'TilesUpload', {
    roleName: tileUploadRoleName(config),
    description: 'GitHub Actions archive builds (contours, public land): upload to the tile bucket',
    maxSessionDuration: Duration.hours(1),
    assumedBy: new iam.WebIdentityPrincipal(config.github.oidcProviderArn, {
      StringEquals: {
        'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
        'token.actions.githubusercontent.com:sub': config.github.oidcSubject,
      },
    }),
  });
  // Read and delete too: contour shards are staged under contours/<version>/shards/ and joined.
  for (const archive of HOSTED_ARCHIVES) bucket.grantReadWrite(uploader, `${archive.prefix}*`);
  return uploader;
}
