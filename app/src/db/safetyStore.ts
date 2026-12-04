import type { SafetySnapshot, SafetyStore } from '@huntclub/core';

import type { SqlDatabase } from './types';

/**
 * core's SafetyStore on the phone: the safety state in SQLite (one row, JSON). It holds no channel
 * keys; a help note is something the hunter typed, so it is never logged. A row that can't be
 * read is treated as none (the hunter's next change writes a good one).
 */
export function sqliteSafetyStore(db: SqlDatabase): SafetyStore {
  return {
    async load() {
      const row = await db.getFirstAsync<{ data: string }>(
        'SELECT data FROM safety_state WHERE id = 1',
      );
      if (!row) return null;
      try {
        return JSON.parse(row.data) as SafetySnapshot;
      } catch {
        return null;
      }
    },
    async save(snapshot) {
      await db.runAsync(
        `INSERT INTO safety_state (id, data) VALUES (1, ?)
         ON CONFLICT (id) DO UPDATE SET data = excluded.data`,
        JSON.stringify(snapshot),
      );
    },
  };
}
