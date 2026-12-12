// The hand count of the metrics seed (metricsSeed.ts; the table in docs/METRICS.md): the day
// 2026-12-12 and the week 2026-12-06 to 2026-12-12, counted by hand from the seed's actions.
import {
  type MetricsSnapshot,
  MetricsSnapshotSchema,
  type MetricsSplit,
  type MetricsSplitRatio,
} from '@huntclub/shared';
import { NOW } from './metricsSeed';

export const s = (live: number, test = 0): MetricsSplit => ({ live, test });
const r = (count: number, of: number, test: [number, number] = [0, 0]): MetricsSplitRatio => ({
  live: { count, of },
  test: { count: test[0], of: test[1] },
});

/** The state at the end of 12-12, the same in both snapshots (the hand count in docs/METRICS.md). */
const AT_END = {
  paidClubs: s(2), // Birch, Cedar (Alder is on a pilot plan)
  mrrCents: s(1833), // Birch 10000 / 12 + Cedar 1000
  pilotClubs: s(1), // Alder
  activeClubs7d: s(2, 1), // Birch, Cedar; test Dogwood (Alder: one member and an operator)
  activeClubs28d: s(3, 1), // and Alder (alder-1, alder-3)
  memberRetentionWeek4: r(1, 3), // joined 11-08 to 11-14: alder-3, cedar-2 (back), cedar-3
  activeClubRetentionWeek4: r(1, 1), // first active 11-08 to 11-14: Cedar, active now
  paidClubRetentionMonth1: r(0, 0),
  paidClubRetentionMonth3: r(0, 0),
  paidClubRetentionMonth12: r(0, 1), // Alder first paid 2025-12-02, on a pilot plan now
};

/** The hand count: the day 12-12 and the week 12-06 to 12-12. */
export const EXPECTED: Record<'day' | 'week', MetricsSnapshot> = {
  day: {
    period: 'day',
    from: '2026-12-12',
    to: '2026-12-12',
    computedAt: NOW.toISOString(),
    waitlistSignups: s(1), // hunter.two
    accountSignups: s(1), // hunter-2
    clubsCreated: s(0),
    setupCompleteClubs: s(1), // Birch (its first invite join, 12-12)
    trialsStarted: s(0),
    trialToPaid: r(0, 0),
    pilotToPaid: s(0),
    ...AT_END,
  },
  week: {
    period: 'week',
    from: '2026-12-06',
    to: '2026-12-12',
    computedAt: NOW.toISOString(),
    waitlistSignups: s(2), // hunter.one, hunter.two (not the listed or +uitest ones)
    accountSignups: s(2), // hunter-1 (12-06 00:00), hunter-2 (not dogwood-1, elm-1)
    clubsCreated: s(0, 1), // test Dogwood (Elm internal)
    setupCompleteClubs: s(1, 1), // Birch; test Dogwood (12-08)
    trialsStarted: s(0, 1), // test Dogwood
    trialToPaid: r(1, 1), // Birch (ended 12-04, judged 12-07, paid); Cedar left out (pilot)
    pilotToPaid: s(1), // Cedar, paid 12-06
    ...AT_END,
  },
};

/** A snapshot of nothing: every count 0, every share 0 of 0. */
export function emptySnapshot(period: 'day' | 'week', from: string, to: string): MetricsSnapshot {
  const zero = JSON.parse(
    JSON.stringify(EXPECTED[period], (_key, value: unknown) =>
      typeof value === 'number' ? 0 : value,
    ),
  ) as MetricsSnapshot;
  return MetricsSnapshotSchema.parse({ ...zero, from, to });
}
