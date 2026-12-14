// The Web stack's file deployments (web-stack.ts): the public site, the club admin, the sample
// map pack, robots.txt and the universal-link files. Each adds exactly what the stack used to add
// inline, with the same ids in the stack's own scope.
import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import type * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as logs from 'aws-cdk-lib/aws-logs';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import type { Construct } from 'constructs';
import { MAP_PACK_OBJECT, MAP_PACKS_PREFIX } from '@huntclub/shared/maps';
import { OG_IMAGE } from '@huntclub/site/routes';
import type { EnvConfig } from '../../config';
import { LOG_RETENTION } from '../retention';
import { ADMIN_PREFIX, ROBOTS_FILE, robotsTxt, WELL_KNOWN_PREFIX } from '../web-pages';
import { wellKnownFiles } from '../well-known';

/** Vite puts fingerprinted files here; they never change, so they cache for a year. */
const HASHED_ASSETS = 'assets/*';
const WELL_KNOWN = `${WELL_KNOWN_PREFIX}*`;
/** The public site's Open Graph cards (stable URLs, rendered at build time). */
const OG_IMAGES = `${OG_IMAGE.dir}/*`;
/** Club map packs, written by the map-pack builder Lambda (never pruned by web deploys). */
const MAP_PACKS = `${MAP_PACKS_PREFIX}*`;

/** Where the built files come from (WebStackProps). */
export interface WebDistPaths {
  /** Built club admin (`npm run build -w @huntclub/web` → web/dist), served under /app/. */
  readonly webDistPath: string;
  /** Built public site (`npm run build -w @huntclub/site` → site/dist), served at the root. */
  readonly siteDistPath: string;
  /**
   * The sample map pack, committed in the repo (web/sample-pack: the folder holds the archive at
   * its bucket key, packs/sample/<id>.pmtiles). The sign-in page draws it from the same origin.
   */
  readonly samplePackPath: string;
}

/** What every deployment shares: the bucket, the distribution and one log group. */
interface DeployTarget {
  readonly scope: Construct;
  readonly bucket: s3.IBucket;
  readonly distribution: cloudfront.IDistribution;
  readonly logGroup: logs.ILogGroup;
}

const immutable = (): s3deploy.CacheControl[] => [
  s3deploy.CacheControl.setPublic(),
  s3deploy.CacheControl.maxAge(Duration.days(365)),
  s3deploy.CacheControl.immutable(),
];

/** The public site at the root: fingerprinted files cached for a year, pages never. */
function deploySite(target: DeployTarget, siteDistPath: string): void {
  const { scope, bucket: destinationBucket, distribution, logGroup } = target;
  const site = s3deploy.Source.asset(siteDistPath);
  new s3deploy.BucketDeployment(scope, 'SiteAssets', {
    destinationBucket,
    sources: [site],
    exclude: ['*'],
    include: [HASHED_ASSETS],
    cacheControl: immutable(),
    prune: false,
    logGroup,
  });
  new s3deploy.BucketDeployment(scope, 'SitePages', {
    destinationBucket,
    sources: [site],
    // Excluded keys are never pruned: hashed assets, Open Graph cards, the admin,
    // universal-link files, robots.txt and map packs stay.
    exclude: [HASHED_ASSETS, OG_IMAGES, `${ADMIN_PREFIX}*`, WELL_KNOWN, ROBOTS_FILE, MAP_PACKS],
    cacheControl: [s3deploy.CacheControl.noCache()],
    prune: true,
    distribution,
    distributionPaths: ['/*'],
    logGroup,
  });

  // Open Graph cards keep stable URLs (shared links point at them): cached for a day.
  new s3deploy.BucketDeployment(scope, 'SiteOgImages', {
    destinationBucket,
    sources: [site],
    exclude: ['*'],
    include: [OG_IMAGES],
    cacheControl: [
      s3deploy.CacheControl.setPublic(),
      s3deploy.CacheControl.maxAge(Duration.days(1)),
    ],
    prune: false,
    distribution,
    distributionPaths: [`/${OG_IMAGES}`],
    logGroup,
  });
}

/** The club admin under /app/: the same split, inside its own prefix. */
function deployAdmin(target: DeployTarget, webDistPath: string): void {
  const { scope, bucket: destinationBucket, distribution, logGroup } = target;
  const admin = s3deploy.Source.asset(webDistPath);
  new s3deploy.BucketDeployment(scope, 'AdminAssets', {
    destinationBucket,
    destinationKeyPrefix: ADMIN_PREFIX,
    sources: [admin],
    exclude: ['*'],
    include: [HASHED_ASSETS],
    cacheControl: immutable(),
    prune: false,
    logGroup,
  });
  new s3deploy.BucketDeployment(scope, 'AdminPages', {
    destinationBucket,
    destinationKeyPrefix: ADMIN_PREFIX,
    sources: [admin],
    exclude: [HASHED_ASSETS],
    cacheControl: [s3deploy.CacheControl.noCache()],
    // Prunes only under app/.
    prune: true,
    distribution,
    distributionPaths: [`/${ADMIN_PREFIX}*`],
    logGroup,
  });
}

/**
 * The sign-in backdrop's sample aerial, from the repo: no manual upload. Under packs/, so site
 * deploys never prune it; never pruned itself (club packs share the prefix). A new archive gets a
 * new id, so it caches for a year like every pack and needs no invalidation.
 */
function deploySamplePack(target: DeployTarget, samplePackPath: string): void {
  new s3deploy.BucketDeployment(target.scope, 'SamplePack', {
    destinationBucket: target.bucket,
    sources: [s3deploy.Source.asset(samplePackPath)],
    contentType: MAP_PACK_OBJECT.contentType,
    cacheControl: [s3deploy.CacheControl.fromString(MAP_PACK_OBJECT.cacheControl)],
    prune: false,
    logGroup: target.logGroup,
  });
}

/** robots.txt per environment (dev disallows crawling) and the universal-link files. */
function deployEnvironmentFiles(target: DeployTarget, config: EnvConfig): void {
  const { scope, bucket: destinationBucket, distribution, logGroup } = target;
  new s3deploy.BucketDeployment(scope, 'Robots', {
    destinationBucket,
    sources: [s3deploy.Source.data(ROBOTS_FILE, robotsTxt(config))],
    contentType: 'text/plain; charset=utf-8',
    cacheControl: [s3deploy.CacheControl.maxAge(Duration.hours(1))],
    prune: false,
    distribution,
    distributionPaths: [`/${ROBOTS_FILE}`],
    logGroup,
  });

  const files = wellKnownFiles(config.appLinks);
  if (files.length === 0) return;
  new s3deploy.BucketDeployment(scope, 'WellKnown', {
    destinationBucket,
    sources: files.map((f) => s3deploy.Source.jsonData(f.key, f.body)),
    // Both files must be served as JSON (the AASA file has no extension).
    contentType: 'application/json',
    cacheControl: [s3deploy.CacheControl.maxAge(Duration.hours(1))],
    // Leave the web page's own files alone.
    prune: false,
    distribution,
    distributionPaths: [`/${WELL_KNOWN}`],
    logGroup,
  });
}

/** Every file the Web stack deploys to its bucket. */
export function deployWebFiles(
  scope: Construct,
  config: EnvConfig,
  paths: WebDistPaths,
  site: { readonly bucket: s3.IBucket; readonly distribution: cloudfront.IDistribution },
): void {
  // One log group for every deployment: the deployment Lambda is a stack singleton.
  const logGroup = new logs.LogGroup(scope, 'DeployLogs', {
    retention: LOG_RETENTION,
    removalPolicy: RemovalPolicy.DESTROY,
  });
  const target: DeployTarget = { scope, ...site, logGroup };
  deploySite(target, paths.siteDistPath);
  deployAdmin(target, paths.webDistPath);
  deploySamplePack(target, paths.samplePackPath);
  deployEnvironmentFiles(target, config);
}
