import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { SAFETY_SNAPSHOT } from '../../test-utils/safetyFixtures';
import { migrate } from '../migrate';
import { migrations } from '../migrations';
import { sqliteSafetyStore } from '../safetyStore';

async function setUp() {
  const db = createTestDatabase();
  await migrate(db, migrations);
  return { db, store: sqliteSafetyStore(db) };
}

describe('sqliteSafetyStore', () => {
  it('has nothing until saved, then loads the latest save', async () => {
    const { store } = await setUp();
    expect(await store.load()).toBeNull();

    await store.save(SAFETY_SNAPSHOT);
    await store.save({ ...SAFETY_SNAPSHOT, help: null });
    expect(await store.load()).toEqual({ ...SAFETY_SNAPSHOT, help: null });
  });

  it('reads a row it cannot parse as nothing kept', async () => {
    const { db, store } = await setUp();
    await db.runAsync("INSERT INTO safety_state (id, data) VALUES (1, '{not json')");
    expect(await store.load()).toBeNull();
    await store.save(SAFETY_SNAPSHOT);
    expect(await store.load()).toEqual(SAFETY_SNAPSHOT);
  });
});
