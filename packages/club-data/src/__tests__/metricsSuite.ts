// The metrics snapshot's suite (product order item 6): the seed (metricsSeed.ts) against its hand
// count (metricsExpected.ts), empty weeks, the club facts' next run, privacy and access. One suite,
// run on the in-memory table (metrics.test.ts) and on DynamoDB Local (metrics.db.test.ts).
import { type DynamoDBDocumentClient, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { SERVICE, userActor } from '../actor';
import { createClubData } from '../index';
import { hashOf } from '../productEvents';
import { emptySnapshot, EXPECTED, s } from './metricsExpected';
import { CLUBS, INTERNAL, NOW, OPERATOR, SEED, SEED_KEY } from './metricsSeed';

/** A table to run the suite on, empty. */
export interface MetricsTable {
  client: DynamoDBDocumentClient;
  tableName: string;
}

/** The table under test, and how many Queries the club data has sent it. */
interface Under {
  table: MetricsTable;
  queries: number;
}

/** The club data at `now`, counting its Queries. */
const dataAt = (under: Under, now: Date) =>
  createClubData({
    client: {
      send: (command: unknown) => {
        if (command instanceof QueryCommand) under.queries += 1;
        return under.table.client.send(command as never);
      },
    } as unknown as DynamoDBDocumentClient,
    tableName: under.table.tableName,
    now: () => now,
    operators: () => Promise.resolve(new Set([OPERATOR])),
  });

async function seed({ table }: Under) {
  for (const item of SEED) {
    await table.client.send(new PutCommand({ TableName: table.tableName, Item: item }));
  }
}

function handCount(under: () => Under) {
  it('matches the hand count for the day and the week', async () => {
    await seed(under());
    expect(await dataAt(under(), NOW).writeMetricsSnapshots(SERVICE, INTERNAL)).toEqual(EXPECTED);
    const report = await dataAt(under(), NOW).getMetrics(userActor(OPERATOR));
    expect([report.day, report.week]).toEqual([EXPECTED.day, EXPECTED.week]);
    expect(report.text).toContain('METRICS week 2026-12-06 to 2026-12-12');
    expect(report.text).toContain('MRR:');
  });

  it('counts the same from the club facts on the next run, reading 35 days, not a year', async () => {
    await seed(under());
    const data = dataAt(under(), NOW);
    await data.writeMetricsSnapshots(SERVICE, INTERNAL);
    expect(under().queries).toBeGreaterThanOrEqual(400);
    under().queries = 0;
    expect(await data.writeMetricsSnapshots(SERVICE, INTERNAL)).toEqual(EXPECTED);
    expect(under().queries).toBeLessThanOrEqual(40);
  });
}

function emptyWeeks(under: () => Under) {
  it('answers 0 for an empty week, never an error', async () => {
    const written = await dataAt(under(), NOW).writeMetricsSnapshots(SERVICE, new Set());
    expect(written).toEqual({
      day: emptySnapshot('day', '2026-12-12', '2026-12-12'),
      week: emptySnapshot('week', '2026-12-06', '2026-12-12'),
    });
    // A week with nothing in it after a busy one: the period's counts are 0.
    await seed(under());
    const later = await dataAt(under(), new Date('2027-03-07T06:17:00.000Z')).writeMetricsSnapshots(
      SERVICE,
      INTERNAL,
    );
    expect([later.week.from, later.week.to]).toEqual(['2027-02-28', '2027-03-06']);
    expect(later.week.waitlistSignups).toEqual(s(0));
    expect(later.week.clubsCreated).toEqual(s(0));
    expect(later.week.activeClubs28d).toEqual(s(0));
  });
}

function privacyAndAccess(under: () => Under) {
  it('holds nothing that could identify a person', async () => {
    await seed(under());
    const { day, week } = await dataAt(under(), NOW).writeMetricsSnapshots(SERVICE, INTERNAL);
    const text = JSON.stringify([day, week]);
    for (const value of [...Object.values(CLUBS), 'alder-1', hashOf(SEED_KEY, 'alder-1'), '@']) {
      expect(text).not.toContain(value);
    }
  });

  it('lets only the service write and only operators read', async () => {
    const data = dataAt(under(), NOW);
    await expect(data.writeMetricsSnapshots(userActor(OPERATOR), new Set())).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(data.getMetrics(userActor('alder-1'))).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await data.getMetrics(userActor(OPERATOR))).toEqual({
      day: null,
      week: null,
      text: 'METRICS: no snapshot yet',
    });
  });
}

/** The suite: on `table()`, a fresh empty table each test. */
export function metricsSuite(table: () => Promise<MetricsTable>) {
  let current: Under;
  beforeEach(async () => {
    current = { table: await table(), queries: 0 };
  });
  const under = () => current;
  handCount(under);
  emptyWeeks(under);
  privacyAndAccess(under);
}
