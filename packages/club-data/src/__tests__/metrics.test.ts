// The metrics snapshot on the in-memory table (the suite: metricsSuite.ts).
import { memoryTable } from '../testing/memoryTable';
import { metricsSuite } from './metricsSuite';

describe('metrics snapshots (in-memory table)', () => {
  metricsSuite(async () => ({ client: memoryTable().client, tableName: 'metrics' }));
});
