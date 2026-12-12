/**
 * The metrics Lambda (product order item 6): once a day EventBridge runs it, and it writes the
 * metrics snapshots of the last whole UTC day and its week to date (club-data
 * writeMetricsSnapshots) from the product events, with the internal-accounts list left out. It
 * sends nothing: the coordinator pastes the METRICS block from GET /operator/metrics into the
 * daily status email (docs/METRICS.md). Nothing here logs an id, a userHash or an email.
 */
import { type CachedList, type ClubData, SERVICE } from '@huntclub/club-data';
import { log } from './log';
import { isScheduledEvent } from './schedule';

export interface MetricsJobDeps {
  data: Pick<ClubData, 'writeMetricsSnapshots'>;
  /** The internal-accounts list (internalAccountsFromParameter). */
  internalAccounts: CachedList;
}

/** The metrics Lambda: the schedule writes the snapshots; anything else is refused (thrown). */
export function createMetricsJob(deps: MetricsJobDeps) {
  return async (event: unknown): Promise<{ day: string; week: string }> => {
    if (!isScheduledEvent(event)) throw new Error('metrics: not the schedule');
    const { day, week } = await deps.data.writeMetricsSnapshots(
      SERVICE,
      await deps.internalAccounts(),
    );
    const written = { day: day.from, week: week.from };
    log.info('metrics', { action: 'snapshot', ...written });
    return written;
  };
}
