// The metrics snapshot on DynamoDB Local (the suite: metricsSuite.ts).
import { World } from '../testing/world';
import { metricsSuite } from './metricsSuite';

let w: World | undefined;
afterEach(() => w?.destroy());

describe('metrics snapshots (DynamoDB Local)', () => {
  metricsSuite(async () => {
    w = await World.create();
    return { client: w.raw, tableName: w.tableName };
  });
});
