// The weekly metrics snapshot (product order item 6; definitions in docs/METRICS.md): one source
// for its numbers' shape, the windows they are counted over, and the plain-text METRICS block the
// coordinator pastes into the daily status email. club-data repository/metrics.ts computes and
// stores the snapshots; the club API's GET /operator/metrics answers them with this block.
//
// A snapshot holds counts, cents and calendar days only: never an id, a userHash, an email or a
// name, so nothing in it can identify a person (its schema is strict).
import { z } from 'zod';
import { timestampSchema } from './fields';
import { weekStart } from './harvestReport';
import { type BillingInterval, CLUB_PRICING, formatUsd } from './pricing';
import { utcDay } from './site/siteAnalytics';
import { DAY_MS } from './time';

/** The windows and thresholds of the definitions (docs/METRICS.md). */
export const METRICS = {
  /** A trial's outcome is judged this long after it ends (Stripe's retries of the first charge). */
  trialPaidGraceDays: 3,
  /** Distinct users with a club_active_day an active club needs in its window. */
  activeMinUsers: 2,
  /** The active-club windows, in days. */
  activeWindowsDays: { d7: 7, d28: 28 },
  /** Member and active-club retention: week 0 is this many weeks before the week counted. */
  retentionWeek: 4,
  /** Paid club retention: months after the month a club first paid (a month is 30 days). */
  paidRetentionMonths: { month1: 1, month3: 3, month12: 12 },
  monthDays: 30,
} as const;

/** What a club's plan brings in a month, in cents: the yearly price over twelve. */
export const monthlyCents = (interval: BillingInterval): number =>
  interval === 'year'
    ? CLUB_PRICING.intervals.year.amountCents / 12
    : CLUB_PRICING.intervals.month.amountCents;

const daySchema = z.iso.date();
const countSchema = z.number().int().nonnegative();

/** A number split live vs test (Stripe test mode); internal accounts and clubs are left out. */
export const MetricsSplitSchema = z.strictObject({ live: countSchema, test: countSchema });
export type MetricsSplit = z.infer<typeof MetricsSplitSchema>;

/** A share: `count` of `of` (0 of 0 when there is no one to count). */
export const MetricsRatioSchema = z.strictObject({ count: countSchema, of: countSchema });
export type MetricsRatio = z.infer<typeof MetricsRatioSchema>;

export const MetricsSplitRatioSchema = z.strictObject({
  live: MetricsRatioSchema,
  test: MetricsRatioSchema,
});
export type MetricsSplitRatio = z.infer<typeof MetricsSplitRatioSchema>;

export const METRICS_PERIODS = ['day', 'week'] as const;
export type MetricsPeriod = (typeof METRICS_PERIODS)[number];

/**
 * One snapshot: a UTC day, or a week (Sunday start, as the harvest report's) to date. The first
 * group counts what happened in the period; the rest is the state at its end (`to`'s end).
 */
export const MetricsSnapshotSchema = z.strictObject({
  period: z.enum(METRICS_PERIODS),
  /** First and last UTC day counted (a week to date ends on the day the job counted). */
  from: daySchema,
  to: daySchema,
  computedAt: timestampSchema,
  // In the period.
  waitlistSignups: MetricsSplitSchema,
  accountSignups: MetricsSplitSchema,
  clubsCreated: MetricsSplitSchema,
  setupCompleteClubs: MetricsSplitSchema,
  trialsStarted: MetricsSplitSchema,
  trialToPaid: MetricsSplitRatioSchema,
  pilotToPaid: MetricsSplitSchema,
  // At the period's end.
  paidClubs: MetricsSplitSchema,
  mrrCents: MetricsSplitSchema,
  pilotClubs: MetricsSplitSchema,
  activeClubs7d: MetricsSplitSchema,
  activeClubs28d: MetricsSplitSchema,
  memberRetentionWeek4: MetricsSplitRatioSchema,
  activeClubRetentionWeek4: MetricsSplitRatioSchema,
  paidClubRetentionMonth1: MetricsSplitRatioSchema,
  paidClubRetentionMonth3: MetricsSplitRatioSchema,
  paidClubRetentionMonth12: MetricsSplitRatioSchema,
});
export type MetricsSnapshot = z.infer<typeof MetricsSnapshotSchema>;
export type MetricName = Exclude<keyof MetricsSnapshot, 'period' | 'from' | 'to' | 'computedAt'>;

/** GET /operator/metrics: the latest day and week snapshots (null before the first), and the block. */
export const MetricsReportSchema = z.object({
  day: MetricsSnapshotSchema.nullable(),
  week: MetricsSnapshotSchema.nullable(),
  /** The METRICS block of both, for the daily status email (formatMetricsReport). */
  text: z.string(),
});
export type MetricsReport = z.infer<typeof MetricsReportSchema>;

/** The UTC instant a calendar day ends (the next day's midnight), in ms. */
export const dayEndMs = (day: string) => Date.parse(`${day}T00:00:00.000Z`) + DAY_MS;

/** The day before `at`'s UTC day: the last whole day the daily job counts. */
export const lastWholeDay = (at: Date) => utcDay(new Date(at.getTime() - DAY_MS));

/** The two snapshots' days for the job's last whole day: that day, and its week to date. */
export const metricsPeriods = (
  day: string,
): Record<MetricsPeriod, { from: string; to: string }> => ({
  day: { from: day, to: day },
  week: { from: weekStart(day), to: day },
});

/** Each number's words in the METRICS block, in its order. */
export const METRIC_LABELS: Record<MetricName, string> = {
  waitlistSignups: 'Waitlist signups',
  accountSignups: 'Account signups',
  clubsCreated: 'Clubs created',
  setupCompleteClubs: 'Setup-complete clubs',
  trialsStarted: 'Trials started',
  trialToPaid: 'Trial to paid',
  pilotToPaid: 'Pilot to paid',
  paidClubs: 'Paid clubs',
  mrrCents: 'MRR',
  pilotClubs: 'Pilot clubs',
  activeClubs7d: 'Active clubs (7 days)',
  activeClubs28d: 'Active clubs (28 days)',
  memberRetentionWeek4: 'Member retention week 4',
  activeClubRetentionWeek4: 'Active club retention week 4',
  paidClubRetentionMonth1: 'Paid club retention month 1',
  paidClubRetentionMonth3: 'Paid club retention month 3',
  paidClubRetentionMonth12: 'Paid club retention month 12',
};

const percent = ({ count, of }: MetricsRatio) =>
  `${of === 0 ? 0 : Math.round((count / of) * 100)}% (${count} of ${of})`;

/** One value as the block shows it: a count, dollars, or a share. */
function valueText(name: MetricName, value: number | MetricsRatio): string {
  if (typeof value !== 'number') return percent(value);
  return name === 'mrrCents' ? formatUsd(value) : String(value);
}

/**
 * The METRICS block of one snapshot, plain text: a heading with its days, then one line per
 * number, live first and test after it.
 */
export function formatMetricsBlock(snapshot: MetricsSnapshot): string {
  const days =
    snapshot.period === 'day' ? snapshot.from : `week ${snapshot.from} to ${snapshot.to}`;
  const names = Object.keys(METRIC_LABELS) as MetricName[];
  const width = Math.max(...names.map((name) => METRIC_LABELS[name].length));
  const lines = names.map((name) => {
    const { live, test } = snapshot[name];
    const label = `${METRIC_LABELS[name]}:`.padEnd(width + 2);
    return `${label}${valueText(name, live)}  (test ${valueText(name, test)})`;
  });
  return [`METRICS ${days} (UTC; live, internal left out)`, ...lines].join('\n');
}

/** The block for the status email: the week to date, then the day; a line when there is none. */
export function formatMetricsReport(snapshots: Pick<MetricsReport, 'day' | 'week'>): string {
  const blocks = [snapshots.week, snapshots.day].filter((s) => s !== null).map(formatMetricsBlock);
  return blocks.length > 0 ? blocks.join('\n\n') : 'METRICS: no snapshot yet';
}
