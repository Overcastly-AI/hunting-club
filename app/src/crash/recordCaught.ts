import { recordError } from './errorLog';
import { reportCaughtError } from './sentry';

/**
 * Records an error the app caught and kept running after: the on-phone log, and Sentry when it is
 * on. Both scrub what they keep.
 */
export function recordCaught(error: unknown, componentStack?: string | null): void {
  recordError(error, { fatal: false, componentStack });
  reportCaughtError(error, componentStack);
}
