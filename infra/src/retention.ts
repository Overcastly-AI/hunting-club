import { Duration } from 'aws-cdk-lib';
import * as logs from 'aws-cdk-lib/aws-logs';

/**
 * Policy ceiling for every log this project keeps (Legal: the Privacy Policy says server and
 * access logs are kept at most 90 days, packages/shared/src/copy/legalPrivacy.ts). Nothing may keep
 * logs longer; the cost guard (test/guards.ts) fails any log group over it.
 */
export const LOG_RETENTION_CEILING_DAYS = 90;

/** Every log group (Lambdas, deploys): 14 days (owner rule), well under the ceiling. */
export const LOG_RETENTION = logs.RetentionDays.TWO_WEEKS;

/** CloudFront access logs (site and tile host) expire from their bucket at the ceiling. */
export const ACCESS_LOG_EXPIRATION = Duration.days(LOG_RETENTION_CEILING_DAYS);
