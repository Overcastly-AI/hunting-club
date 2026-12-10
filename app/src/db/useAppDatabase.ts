import { useSQLiteContext } from 'expo-sqlite';

import type { SqlDatabase } from './types';

/**
 * The app database, as initDatabase (SQLiteProvider onInit) set it up: its statements and
 * transactions take turns, and a transaction's body is given its `tx` (takeDatabaseTurns, which
 * changed expo-sqlite's database in place, so its own type no longer says so).
 */
export function useAppDatabase(): SqlDatabase {
  return useSQLiteContext() as unknown as SqlDatabase;
}
