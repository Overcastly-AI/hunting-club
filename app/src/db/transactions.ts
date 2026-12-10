import { takeTurns, type TakeTurns } from '@huntclub/shared';

import type { SqlDatabase, SqlStatements, SqlValue } from './types';

/**
 * Makes everything run on the app database take turns, on iOS and Android alike: each
 * transaction, and each plain statement (a write or a read) outside one.
 *
 * The app shares one expo-sqlite connection, and a transaction on it is not exclusive: whatever
 * runs on that connection while one is open runs inside it. A second transaction then fails at its
 * BEGIN, and its ROLLBACK ends the first part-way; a plain write (a safety-state save during a club
 * sync) joins the open transaction, and is lost if that one rolls back. Here a transaction waits
 * for whatever ran before it, and whatever comes after waits for it to commit or roll back.
 *
 * A transaction's body runs its statements through the `tx` it is given, which does not wait (the
 * transaction already has its turn). It has no withTransactionAsync: a transaction never starts
 * another. A body must never use the database itself: that would wait for the body's own
 * transaction to finish (lint forbids `db` inside a withTransactionAsync body: eslint.config.js).
 * `tx` refuses statements once its transaction has ended, so a body that left one running never
 * writes into the next transaction.
 *
 * Applied once, in place, when the database opens (initDatabase): every useAppDatabase() user gets
 * the same database.
 */
export function takeDatabaseTurns<D extends SqlStatements>(db: D): D & SqlDatabase {
  const own: SqlStatements = {
    execAsync: db.execAsync.bind(db),
    runAsync: db.runAsync.bind(db),
    getFirstAsync: db.getFirstAsync.bind(db),
    getAllAsync: db.getAllAsync.bind(db),
  };
  const inTurn = takeTurns();
  const withTransactionAsync: SqlDatabase['withTransactionAsync'] = (task) =>
    inTurn(() => transaction(own, task));
  return Object.assign(db, statementsThrough(own, inTurn), { withTransactionAsync });
}

/** One transaction on the connection's own statements, its body given a `tx` (see above). */
async function transaction(
  own: SqlStatements,
  task: (tx: SqlStatements) => Promise<void>,
): Promise<void> {
  let open = true;
  const tx = statementsThrough(own, async (run) => {
    if (!open) throw new Error('This transaction has ended: run the statement in another one.');
    return run();
  });
  try {
    await own.execAsync('BEGIN');
    await task(tx);
    await own.execAsync('COMMIT');
  } catch (error) {
    try {
      await own.execAsync('ROLLBACK');
    } catch {
      // Already rolled back (an interrupted write); keep the first error, as expo-sqlite does.
    }
    throw error;
  } finally {
    open = false;
  }
}

/** The statements of `db`, each run through `through`. */
function statementsThrough(db: SqlStatements, through: TakeTurns): SqlStatements {
  return {
    execAsync: (source) => through(() => db.execAsync(source)),
    runAsync: (source, ...params) => through(() => db.runAsync(source, ...params)),
    getFirstAsync: <T>(source: string, ...params: SqlValue[]) =>
      through(() => db.getFirstAsync<T>(source, ...params)),
    getAllAsync: <T>(source: string, ...params: SqlValue[]) =>
      through(() => db.getAllAsync<T>(source, ...params)),
  };
}
