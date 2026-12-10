/**
 * The small slice of the expo-sqlite database API the app's data layer uses.
 * Keeping it narrow lets tests run the same code against an in-memory SQLite
 * engine in Node.
 */
export type SqlValue = string | number | null | Uint8Array;

/**
 * The statements code runs: on the app database (each takes its turn: transactions.ts) or, inside a
 * transaction's body, on the transaction it is given. Code that may run inside a transaction takes
 * this, never SqlDatabase, so it cannot start another transaction.
 */
export interface SqlStatements {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: SqlValue[]): Promise<unknown>;
  getFirstAsync<T>(source: string, ...params: SqlValue[]): Promise<T | null>;
  getAllAsync<T>(source: string, ...params: SqlValue[]): Promise<T[]>;
}

export interface SqlDatabase extends SqlStatements {
  /**
   * Runs `task` in one transaction. Its statements go through `tx`, never through the database
   * itself: the database's statements wait for this transaction to finish (transactions.ts).
   */
  withTransactionAsync(task: (tx: SqlStatements) => Promise<void>): Promise<void>;
}

export interface Migration {
  /** Becomes `PRAGMA user_version` once applied. Start at 1, no gaps. */
  version: number;
  name: string;
  sql: string;
}
