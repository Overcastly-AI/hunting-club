import type { SqlDatabase } from './types';

/**
 * Makes the database's transactions take turns, on iOS and Android alike.
 *
 * expo-sqlite's `withTransactionAsync` is not exclusive: the app shares one connection, so a
 * transaction started while another is open (a chat text arriving during a club sync, a stand
 * edit during a refused-edit note) fails at its BEGIN, and its ROLLBACK then ends the OTHER one
 * part-way: what that one wrote so far is undone, the rest of its statements commit one by one,
 * and its own COMMIT fails. Here each transaction waits for the one before to finish (commit or
 * roll back) before it begins. Applied once, when the database opens (initDatabase).
 *
 * A transaction's task must never start another transaction: it would wait for itself.
 */
export function serializeTransactions<D extends SqlDatabase>(db: D): D {
  const run = db.withTransactionAsync.bind(db);
  let turn: Promise<void> = Promise.resolve();
  db.withTransactionAsync = (task) => {
    const mine = turn.then(() => run(task));
    // The next one waits for this one whatever its outcome; the caller still gets its error.
    turn = mine.catch(() => undefined);
    return mine;
  };
  return db;
}
