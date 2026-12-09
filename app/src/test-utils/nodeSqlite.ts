import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { initDatabase } from '../db';
import type { SqlDatabase, SqlValue } from '../db/types';

/**
 * An in-memory SQLite database (Node's built-in engine) behind the same
 * interface the app uses with expo-sqlite, so migrations run as real SQL in tests. Its
 * transactions behave as expo-sqlite's own (one connection, not exclusive: a BEGIN that fails
 * still rolls back), before initDatabase makes them take turns.
 */
export function createTestDatabase(): SqlDatabase & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  return {
    raw,
    async execAsync(source) {
      raw.exec(source);
    },
    async runAsync(source: string, ...params: SqlValue[]) {
      return raw.prepare(source).run(...(params as SQLInputValue[]));
    },
    async getAllAsync<T>(source: string, ...params: SqlValue[]) {
      return raw.prepare(source).all(...(params as SQLInputValue[])) as T[];
    },
    async getFirstAsync<T>(source: string, ...params: SqlValue[]) {
      const row = raw.prepare(source).get(...(params as SQLInputValue[]));
      return (row as T | undefined) ?? null;
    },
    async withTransactionAsync(task) {
      try {
        raw.exec('BEGIN');
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        try {
          raw.exec('ROLLBACK');
        } catch {
          // Already rolled back; keep the first error, as expo-sqlite does.
        }
        throw error;
      }
    },
  };
}

/** A test database opened as the app opens its own (initDatabase): every migration applied. */
export async function createMigratedTestDatabase(): Promise<ReturnType<typeof createTestDatabase>> {
  const db = createTestDatabase();
  await initDatabase(db);
  return db;
}
