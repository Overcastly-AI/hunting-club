import type { SafetySnapshot } from '@huntclub/core';
import { CheckInMode } from '@huntclub/mesh';

import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { migrate } from '../migrate';
import { migrations } from '../migrations';
import { sqliteSafetyStore } from '../safetyStore';

const SNAPSHOT: SafetySnapshot = {
  checkIn: {
    placement: { mode: CheckInMode.Spot, pin: { lat: 46, lon: -94 }, name: 'Oak ridge' },
    messageId: 11,
    checkedInAt: 1,
    modeSince: 1,
    until: 5,
  },
  help: { id: 22, attempts: 3, startedAt: 2 },
  overdue: { alerted: ['7:9'], selfPrompt: { overdueAt: 9, alertAt: 10 } },
  board: {
    group: 'party',
    checkIns: [{ node: 7, mode: CheckInMode.Moving, checkInId: 33, since: 4 }],
  },
};

async function setUp() {
  const db = createTestDatabase();
  await migrate(db, migrations);
  return { db, store: sqliteSafetyStore(db) };
}

describe('sqliteSafetyStore', () => {
  it('has nothing until saved, then loads the latest save', async () => {
    const { store } = await setUp();
    expect(await store.load()).toBeNull();

    await store.save(SNAPSHOT);
    await store.save({ ...SNAPSHOT, help: null });
    expect(await store.load()).toEqual({ ...SNAPSHOT, help: null });
  });

  it('reads a row it cannot parse as nothing kept', async () => {
    const { db, store } = await setUp();
    await db.runAsync("INSERT INTO safety_state (id, data) VALUES (1, '{not json')");
    expect(await store.load()).toBeNull();
    await store.save(SNAPSHOT);
    expect(await store.load()).toEqual(SNAPSHOT);
  });
});
