import { migrate } from './migrate';
import { migrations } from './migrations';
import { serializeTransactions } from './transactions';
import type { SqlDatabase } from './types';

export { migrate, getSchemaVersion } from './migrate';
export { migrations } from './migrations';
export { serializeTransactions } from './transactions';
export type { Migration, SqlDatabase, SqlValue } from './types';

/** File name of the on-device database. */
export const DATABASE_NAME = 'huntclub.db';

/**
 * Prepares a freshly opened database: connection settings, transactions that take turns
 * (serializeTransactions), then migrations. Pass it to `<SQLiteProvider onInit={initDatabase}>`.
 */
export async function initDatabase(db: SqlDatabase): Promise<void> {
  serializeTransactions(db);
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrate(db, migrations);
}
