/**
 * The metrics' counting (repository/metrics.ts; definitions in docs/METRICS.md): pure functions
 * of the events read, the club facts, each club's billing item and its bucket (live, test, or
 * internal and left out). The numbers counted in a period, and the state at the end of the last
 * day, which every period's snapshot shares.
 */
import {
  CLUB_PRICING,
  DAY_MS,
  dayEndMs,
  isCompPlan,
  METRICS,
  type MetricsSnapshot,
  type MetricsSplit,
  type MetricsSplitRatio,
  monthlyCents,
} from '@huntclub/shared';
import { isInternalEmail } from '@huntclub/shared/productEvents';
import { type ClubBilling, isOpenCompPlan } from './clubBilling';
import {
  type ClubFacts,
  countsForUser,
  type EventRow,
  latest,
  ms,
  type WaitlistSignup,
} from './metricsFacts';

export type Bucket = keyof MetricsSplit | 'internal';

/** What the counting reads: the end of the last day (ms) and everything the job gathered. */
export interface Counting {
  end: number;
  rows: readonly EventRow[];
  facts: ReadonlyMap<string, ClubFacts>;
  billing: ReadonlyMap<string, ClubBilling | undefined>;
  bucketOf: (clubId: string) => Bucket;
}

const WEEK_MS = 7 * DAY_MS;
const split = (): MetricsSplit => ({ live: 0, test: 0 });
const splitRatio = (): MetricsSplitRatio => ({
  live: { count: 0, of: 0 },
  test: { count: 0, of: 0 },
});
function add(s: MetricsSplit, bucket: Bucket, n = 1) {
  if (bucket !== 'internal') s[bucket] += n;
}
function addShare(s: MetricsSplitRatio, bucket: Bucket, counted: boolean) {
  if (bucket === 'internal') return;
  s[bucket].of += 1;
  if (counted) s[bucket].count += 1;
}

/** A half-open window [from, to) of instants, in ms. */
interface Window {
  from: number;
  to: number;
}
const within = (w: Window, iso: string | undefined) =>
  iso !== undefined && ms(iso) >= w.from && ms(iso) < w.to;
const lastDays = (end: number, days: number): Window => ({ from: end - days * DAY_MS, to: end });

/** Paid now: a Stripe plan that is paying (in grace too), never a pilot plan or a trial. */
const isPaid = (b: ClubBilling | undefined): b is ClubBilling =>
  b !== undefined && !isCompPlan(b) && (b.status === 'active' || b.status === 'past_due');
/** The definition's "subscription trialing or active" (a pilot plan is active). */
const isTrialingOrActive = (b: ClubBilling | undefined) =>
  b !== undefined && (b.status === 'trialing' || b.status === 'active');

/** The distinct accounts with a club_active_day in the window, per club (those that count). */
export function activeUsers(rows: readonly EventRow[], w: Window): Map<string, Set<string>> {
  const users = new Map<string, Set<string>>();
  for (const e of rows) {
    if (e.event !== 'club_active_day' || !e.clubId || !e.userHash || !countsForUser(e)) continue;
    if (within(w, e.ts)) users.set(e.clubId, (users.get(e.clubId) ?? new Set()).add(e.userHash));
  }
  return users;
}

/** The clubs active at the end over the last `days`: enough users, trialing or active. */
function activeClubs({ rows, end, billing }: Counting, days: number): Set<string> {
  return new Set(
    [...activeUsers(rows, lastDays(end, days))]
      .filter(([, users]) => users.size >= METRICS.activeMinUsers)
      .filter(([clubId]) => isTrialingOrActive(billing.get(clubId)))
      .map(([clubId]) => clubId),
  );
}

/** Paid clubs, MRR and pilot clubs at the end. */
function countPlans({ billing, bucketOf }: Counting) {
  const paidClubs = split();
  const pilotClubs = split();
  const mrr = { live: 0, test: 0 };
  for (const [clubId, b] of billing) {
    if (isPaid(b)) {
      add(paidClubs, bucketOf(clubId));
      add(mrr, bucketOf(clubId), monthlyCents(b.interval ?? CLUB_PRICING.defaultInterval));
    }
    if (isOpenCompPlan(b)) add(pilotClubs, bucketOf(clubId));
  }
  return {
    paidClubs,
    pilotClubs,
    mrrCents: { live: Math.round(mrr.live), test: Math.round(mrr.test) },
  };
}

/** Active clubs, and member and active-club retention week 4 (week 0 ended 4 weeks before). */
function countActive(c: Counting) {
  const { d7, d28 } = METRICS.activeWindowsDays;
  const active7 = activeClubs(c, d7);
  const activeClubs7d = split();
  const activeClubs28d = split();
  for (const clubId of active7) add(activeClubs7d, c.bucketOf(clubId));
  for (const clubId of activeClubs(c, d28)) add(activeClubs28d, c.bucketOf(clubId));

  const week0: Window = {
    from: c.end - (METRICS.retentionWeek + 1) * WEEK_MS,
    to: c.end - METRICS.retentionWeek * WEEK_MS,
  };
  const activeWeek4 = activeUsers(c.rows, lastDays(c.end, d7));
  const memberRetentionWeek4 = splitRatio();
  const joined = new Set<string>();
  for (const e of c.rows) {
    if (e.event !== 'member_joined' || !e.clubId || !e.userHash || !countsForUser(e)) continue;
    const pair = `${e.clubId}#${e.userHash}`;
    if (!within(week0, e.ts) || joined.has(pair)) continue;
    joined.add(pair);
    const back = activeWeek4.get(e.clubId)?.has(e.userHash) === true;
    addShare(memberRetentionWeek4, c.bucketOf(e.clubId), back);
  }
  const activeClubRetentionWeek4 = splitRatio();
  for (const f of c.facts.values()) {
    const first = f.firstActiveDay && `${f.firstActiveDay}T00:00:00.000Z`;
    if (first && within(week0, first)) {
      addShare(activeClubRetentionWeek4, c.bucketOf(f.clubId), active7.has(f.clubId));
    }
  }
  return { activeClubs7d, activeClubs28d, memberRetentionWeek4, activeClubRetentionWeek4 };
}

/** Paid club retention month N: of the clubs first paid in the 30 days N months back, paid now. */
function countPaidRetention({ end, facts, billing, bucketOf }: Counting, months: number) {
  const monthMs = METRICS.monthDays * DAY_MS;
  const cohort: Window = { from: end - (months + 1) * monthMs, to: end - months * monthMs };
  const share = splitRatio();
  for (const f of facts.values()) {
    if (within(cohort, f.paidAt))
      addShare(share, bucketOf(f.clubId), isPaid(billing.get(f.clubId)));
  }
  return share;
}

/** What every period's snapshot shares: the state at the end of the last day. */
export function countAtEnd(c: Counting) {
  const { month1, month3, month12 } = METRICS.paidRetentionMonths;
  return {
    ...countPlans(c),
    ...countActive(c),
    paidClubRetentionMonth1: countPaidRetention(c, month1),
    paidClubRetentionMonth3: countPaidRetention(c, month3),
    paidClubRetentionMonth12: countPaidRetention(c, month12),
  } satisfies Partial<MetricsSnapshot>;
}

/** Sign-ups, accounts, clubs made and trials started in the window (each club once). */
function countStarts(
  w: Window,
  { rows, bucketOf }: Counting,
  waitlist: readonly WaitlistSignup[],
  internal: ReadonlySet<string>,
) {
  const counted = {
    waitlistSignups: split(),
    accountSignups: split(),
    clubsCreated: split(),
    trialsStarted: split(),
  };
  for (const s of waitlist) {
    const bucket = isInternalEmail(s.email, internal) ? 'internal' : 'live';
    if (within(w, s.at)) add(counted.waitlistSignups, bucket);
  }
  const once = new Set<string>();
  for (const e of rows) {
    if (!within(w, e.ts)) continue;
    if (e.event === 'account_created')
      add(counted.accountSignups, e.internal ? 'internal' : 'live');
    const target = { club_created: counted.clubsCreated, trial_started: counted.trialsStarted }[
      e.event as 'club_created' | 'trial_started'
    ];
    if (!target || !e.clubId || once.has(`${e.event}#${e.clubId}`)) continue;
    once.add(`${e.event}#${e.clubId}`);
    add(target, bucketOf(e.clubId));
  }
  return counted;
}

/** Setup completed, pilot to paid and trial to paid in the window, from the facts. */
function countMilestones(w: Window, { facts, billing, bucketOf }: Counting) {
  const counted = { setupCompleteClubs: split(), trialToPaid: splitRatio(), pilotToPaid: split() };
  const graceMs = METRICS.trialPaidGraceDays * DAY_MS;
  for (const f of facts.values()) {
    const bucket = bucketOf(f.clubId);
    const setUp = [f.propertyAt, f.standAt, f.inviteJoinAt];
    const done = setUp.every((at) => at !== undefined) ? setUp.reduce(latest) : undefined;
    if (within(w, done)) add(counted.setupCompleteClubs, bucket);
    const b = billing.get(f.clubId);
    const pilotAt = f.compAt ?? b?.compGrantedAt;
    const paidAt = f.paidAt ?? b?.firstPaidAt;
    if (pilotAt && paidAt && within(w, paidAt) && ms(paidAt) > ms(pilotAt)) {
      add(counted.pilotToPaid, bucket);
    }
    // Judged at the trial's end plus the grace days, in the period holding that moment.
    if (f.trialAt === undefined || pilotAt !== undefined) continue;
    const trialEnd = b?.trialEndsAt
      ? ms(b.trialEndsAt)
      : ms(f.trialAt) + CLUB_PRICING.trialDays * DAY_MS;
    const judged = trialEnd + graceMs;
    if (judged < w.from || judged >= w.to) continue;
    addShare(counted.trialToPaid, bucket, paidAt !== undefined && ms(paidAt) <= judged);
  }
  return counted;
}

/** The numbers counted in the period (from its first day's start to its last day's end). */
export function countInPeriod(
  period: { from: string; to: string },
  c: Counting,
  waitlist: readonly WaitlistSignup[],
  internal: ReadonlySet<string>,
) {
  const w: Window = { from: ms(`${period.from}T00:00:00.000Z`), to: dayEndMs(period.to) };
  return { ...countStarts(w, c, waitlist, internal), ...countMilestones(w, c) };
}
