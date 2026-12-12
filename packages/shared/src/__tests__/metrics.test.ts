import {
  formatMetricsBlock,
  formatMetricsReport,
  lastWholeDay,
  type MetricsSnapshot,
  MetricsSnapshotSchema,
  metricsPeriods,
  monthlyCents,
} from '../metrics';

const split = (live: number, test = 0) => ({ live, test });
const share = (count: number, of: number) => ({ live: { count, of }, test: { count: 0, of: 0 } });

const WEEK: MetricsSnapshot = {
  period: 'week',
  from: '2026-12-06',
  to: '2026-12-12',
  computedAt: '2026-12-13T06:17:00.000Z',
  waitlistSignups: split(2),
  accountSignups: split(2),
  clubsCreated: split(0, 1),
  setupCompleteClubs: split(1, 1),
  trialsStarted: split(0, 1),
  trialToPaid: share(1, 2),
  pilotToPaid: split(1),
  paidClubs: split(2),
  mrrCents: split(1833),
  pilotClubs: split(1),
  activeClubs7d: split(2, 1),
  activeClubs28d: split(3, 1),
  memberRetentionWeek4: share(1, 3),
  activeClubRetentionWeek4: share(1, 1),
  paidClubRetentionMonth1: share(0, 0),
  paidClubRetentionMonth3: share(0, 0),
  paidClubRetentionMonth12: share(0, 1),
};
const DAY: MetricsSnapshot = { ...WEEK, period: 'day', from: '2026-12-12' };

describe('the METRICS block', () => {
  it('renders a snapshot as plain text: live first, test after, shares and dollars', () => {
    expect(formatMetricsBlock(WEEK)).toBe(
      [
        'METRICS week 2026-12-06 to 2026-12-12 (UTC; live, internal left out)',
        'Waitlist signups:             2  (test 0)',
        'Account signups:              2  (test 0)',
        'Clubs created:                0  (test 1)',
        'Setup-complete clubs:         1  (test 1)',
        'Trials started:               0  (test 1)',
        'Trial to paid:                50% (1 of 2)  (test 0% (0 of 0))',
        'Pilot to paid:                1  (test 0)',
        'Paid clubs:                   2  (test 0)',
        'MRR:                          $18.33  (test $0)',
        'Pilot clubs:                  1  (test 0)',
        'Active clubs (7 days):        2  (test 1)',
        'Active clubs (28 days):       3  (test 1)',
        'Member retention week 4:      33% (1 of 3)  (test 0% (0 of 0))',
        'Active club retention week 4: 100% (1 of 1)  (test 0% (0 of 0))',
        'Paid club retention month 1:  0% (0 of 0)  (test 0% (0 of 0))',
        'Paid club retention month 3:  0% (0 of 0)  (test 0% (0 of 0))',
        'Paid club retention month 12: 0% (0 of 1)  (test 0% (0 of 0))',
      ].join('\n'),
    );
    expect(formatMetricsBlock(DAY).split('\n')[0]).toBe(
      'METRICS 2026-12-12 (UTC; live, internal left out)',
    );
  });

  it('puts the week before the day, and says so when there is no snapshot yet', () => {
    expect(formatMetricsReport({ week: WEEK, day: DAY })).toBe(
      `${formatMetricsBlock(WEEK)}\n\n${formatMetricsBlock(DAY)}`,
    );
    expect(formatMetricsReport({ week: null, day: null })).toBe('METRICS: no snapshot yet');
  });
});

describe('metrics snapshot', () => {
  it('holds counts and days only: any other field is refused', () => {
    expect(MetricsSnapshotSchema.parse(WEEK)).toEqual(WEEK);
    expect(MetricsSnapshotSchema.safeParse({ ...WEEK, clubId: 'x' }).success).toBe(false);
    expect(
      MetricsSnapshotSchema.safeParse({ ...WEEK, paidClubs: { ...WEEK.paidClubs, ids: [] } })
        .success,
    ).toBe(false);
  });

  it('counts the last whole UTC day and its week to date (Sunday start)', () => {
    expect(lastWholeDay(new Date('2026-12-13T06:17:00.000Z'))).toBe('2026-12-12');
    expect(metricsPeriods('2026-12-12')).toEqual({
      day: { from: '2026-12-12', to: '2026-12-12' },
      week: { from: '2026-12-06', to: '2026-12-12' },
    });
    expect(metricsPeriods('2026-12-13').week).toEqual({ from: '2026-12-13', to: '2026-12-13' });
  });

  it('counts a yearly plan as a twelfth of its price a month', () => {
    expect(monthlyCents('month')).toBe(1000);
    expect(monthlyCents('year')).toBeCloseTo(833.33, 2);
  });
});
