/**
 * The metrics snapshots (product order item 6; the definitions, word for word, and how each number
 * is counted are in docs/METRICS.md). Once a day the metrics Lambda (service) counts the last whole
 * UTC day and its week to date and writes one snapshot item per period (`METRICS#DAY`,
 * `METRICS#WEEK`); operators read the latest of each (GET /operator/metrics). Queries and
 * GetItems only, never a Scan:
 *
 * - The product events of the last 35 days (metricsFacts.ts; every day since the cursor on a first
 *   run or after a gap), folded into the club facts.
 * - Each billing item of a club that ever trialed, paid or had a pilot plan, or that has two
 *   active users (GetItem): paid now, its interval, a pilot plan now, trialing or active.
 * - The beta list's sign-ups in the week.
 *
 * Live vs test: a club whose Stripe subscription or any event is test mode (livemode false) is
 * test. Internal, left out: an account or club on the internal-accounts list, an internal account's
 * own events, a club made by one, a listed or +uitest beta-list address. Nothing in a snapshot can
 * identify a person: counts, cents and days only (a strict schema).
 */
import {
  DAY_MS,
  dayEndMs,
  formatMetricsReport,
  lastWholeDay,
  METRICS,
  METRICS_PERIODS,
  metricsPeriods,
  type MetricsPeriod,
  type MetricsReport,
  type MetricsSnapshot,
  MetricsSnapshotSchema,
} from '@huntclub/shared';
import { pool } from '@huntclub/shared/promised';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { z } from 'zod';
import type { Actor } from '../actor';
import { authorizeOperator } from '../authz';
import { type Ctx, get, type Item, replace } from '../db';
import { ATTR, keys } from '../items';
import { type ClubBilling, readClubBilling } from './clubBilling';
import { authorizeService, fromItem } from './common';
import { activeUsers, type Bucket, countAtEnd, countInPeriod, type Counting } from './metricsCount';
import {
  type ClubFacts,
  daysEnding,
  foldEvents,
  ms,
  READ_CONCURRENCY,
  readEvents,
  readFacts,
  readWaitlist,
  RETENTION_DAYS,
  writeFacts,
} from './metricsFacts';

const CursorSchema = z.object({ foldedThrough: z.iso.date() });

/** The days to read: the windows' 35, or every day since the cursor (none: the retention). */
async function daysToRead(ctx: Ctx, day: string): Promise<string[]> {
  const cursor = await get(ctx, keys.metricsCursor);
  const windows = (METRICS.retentionWeek + 1) * 7;
  const sinceCursor = cursor
    ? (dayEndMs(day) - ms(`${CursorSchema.parse(cursor).foldedThrough}T00:00:00.000Z`)) / DAY_MS
    : RETENTION_DAYS;
  return daysEnding(day, Math.min(Math.max(windows, sinceCursor), RETENTION_DAYS));
}

/** The billing items worth reading: clubs that trialed, paid or had a pilot plan, or are busy. */
async function readBilling(
  ctx: Ctx,
  facts: ReadonlyMap<string, ClubFacts>,
  busy: Iterable<string>,
): Promise<Map<string, ClubBilling | undefined>> {
  const clubs = new Set([
    ...[...facts.values()].filter((f) => f.trialAt || f.paidAt || f.compAt).map((f) => f.clubId),
    ...busy,
  ]);
  return new Map(
    await pool(clubs, READ_CONCURRENCY, async (clubId) => {
      const { billing } = await readClubBilling(ctx, clubId);
      return [clubId, billing] as const;
    }),
  );
}

/**
 * Service only (the metrics Lambda, daily): counts the last whole UTC day and its week to date
 * and writes both snapshots (the week's is rewritten each day until it is whole), the club facts
 * that changed, and the cursor. `internal`: the internal-accounts list (subs, club ids, emails).
 */
export async function writeMetricsSnapshots(
  ctx: Ctx,
  actor: Actor,
  internal: ReadonlySet<string>,
): Promise<Record<MetricsPeriod, MetricsSnapshot>> {
  authorizeService(actor, 'writeMetrics');
  const day = lastWholeDay(ctx.now());
  const end = dayEndMs(day);
  const periods = metricsPeriods(day);
  const [rows, facts, waitlist] = await Promise.all([
    daysToRead(ctx, day).then((days) => readEvents(ctx, days)),
    readFacts(ctx),
    readWaitlist(ctx, periods.week.from, day),
  ]);
  const changed = foldEvents(facts, rows);
  const busy = [
    ...activeUsers(rows, { from: end - METRICS.activeWindowsDays.d28 * DAY_MS, to: end }),
  ]
    .filter(([, users]) => users.size >= METRICS.activeMinUsers)
    .map(([clubId]) => clubId);
  const billing = await readBilling(ctx, facts, busy);
  const bucketOf = (clubId: string): Bucket => {
    const f = facts.get(clubId);
    if (f?.test || billing.get(clubId)?.livemode === false) return 'test';
    return f?.internal || internal.has(clubId) ? 'internal' : 'live';
  };
  const counting: Counting = { end, rows, facts, billing, bucketOf };
  const atEnd = countAtEnd(counting);
  const snapshot = (period: MetricsPeriod) =>
    MetricsSnapshotSchema.parse({
      period,
      ...periods[period],
      computedAt: ctx.nowIso(),
      ...countInPeriod(periods[period], counting, waitlist, internal),
      ...atEnd,
    });
  const snapshots = { day: snapshot('day'), week: snapshot('week') };

  for (const clubId of changed) await writeFacts(ctx, facts.get(clubId)!);
  for (const period of METRICS_PERIODS) {
    const s = snapshots[period];
    await replace(ctx, { ...keys.metricsSnapshot(period, s.from), ...s });
  }
  await replace(ctx, { ...keys.metricsCursor, foldedThrough: day });
  return snapshots;
}

/** A stored snapshot, without its keys. */
const StoredSnapshotSchema = z.object(MetricsSnapshotSchema.shape);

/** The newest snapshot of the period (one Query, newest first, one item), or null. */
async function latestSnapshot(ctx: Ctx, period: MetricsPeriod): Promise<MetricsSnapshot | null> {
  const out = await ctx.doc.send(
    new QueryCommand({
      TableName: ctx.table,
      KeyConditionExpression: '#pk = :pk',
      ExpressionAttributeNames: { '#pk': ATTR.PK },
      ExpressionAttributeValues: { ':pk': keys.metricsSnapshots(period) },
      ScanIndexForward: false,
      Limit: 1,
    }),
  );
  const item: Item | undefined = out.Items?.[0];
  return item ? fromItem(StoredSnapshotSchema, item) : null;
}

/** Operators: the latest day and week snapshots and their METRICS block (the status email's). */
export async function getMetrics(ctx: Ctx, actor: Actor): Promise<MetricsReport> {
  await authorizeOperator(actor, ctx.operators);
  const [day, week] = await Promise.all([latestSnapshot(ctx, 'day'), latestSnapshot(ctx, 'week')]);
  return { day, week, text: formatMetricsReport({ day, week }) };
}
