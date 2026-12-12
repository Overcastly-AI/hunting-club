// The metrics Lambda (product order item 6), with no database: its schedule writes the snapshots
// as the service, with the internal-accounts list; anything else is refused. The counting is
// club-data's (metricsSeed.ts, on the in-memory table and DynamoDB Local).
import { SERVICE } from '@huntclub/club-data';
import { createMetricsJob } from '../metrics';

const INTERNAL = new Set(['owner@example.com']);
const data = {
  writeMetricsSnapshots: jest.fn(async () => ({
    day: { from: '2026-12-12' },
    week: { from: '2026-12-06' },
  })),
};
const job = createMetricsJob({
  data: data as never,
  internalAccounts: () => Promise.resolve(INTERNAL),
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

describe('the metrics Lambda', () => {
  it('writes the snapshots on its schedule, as the service, leaving the internal list out', async () => {
    expect(await job({ source: 'aws.events', 'detail-type': 'Scheduled Event' })).toEqual({
      day: '2026-12-12',
      week: '2026-12-06',
    });
    expect(data.writeMetricsSnapshots).toHaveBeenCalledWith(SERVICE, INTERNAL);
  });

  it('refuses anything but its schedule', async () => {
    await expect(job({ source: 'aws.s3' })).rejects.toThrow('metrics: not the schedule');
    await expect(job(undefined)).rejects.toThrow();
    expect(data.writeMetricsSnapshots).not.toHaveBeenCalled();
  });
});
