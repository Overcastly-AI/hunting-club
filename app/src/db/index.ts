import { migrate } from './migrate';
import { migrations } from './migrations';
import { takeDatabaseTurns } from './transactions';
import type { SqlDatabase, SqlStatements } from './types';

export { migrate, getSchemaVersion } from './migrate';
export { migrations } from './migrations';
export { takeDatabaseTurns } from './transactions';
export type { Migration, SqlDatabase, SqlStatements, SqlValue } from './types';

/** File name of the on-device database. */
export const DATABASE_NAME = 'huntclub.db';

/**
 * Prepares a freshly opened database: connection settings, transactions and statements that
 * take turns (takeDatabaseTurns), then migrations. Pass it to `<SQLiteProvider onInit={initDatabase}>`.
 */
export async function initDatabase(db: SqlStatements): Promise<void> {
  await openAppDatabase(db);
}

/** initDatabase, returning the database set up. */
export async function openAppDatabase(opened: SqlStatements): Promise<SqlDatabase> {
  const db = takeDatabaseTurns(opened);
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrate(db, migrations);
  return db;
}
