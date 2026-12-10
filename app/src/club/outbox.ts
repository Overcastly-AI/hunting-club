/**
 * The phone's outbox for club changes made offline: a renamed hunter's name (nameSync.ts, PR 103)
 * and a club admin's map edits (edits.ts). Each change is one row keyed by what it changes, so a
 * newer edit of the same thing replaces the one still waiting (last write wins, as in the
 * cloud). The club sync sends them once signed in and online; a sent row is removed only if no
 * newer edit replaced it meanwhile (its revision moved on). Free users never queue anything
 * here, and nothing in it is ever logged.
 */
import type { SqlDatabase, SqlStatements } from '../db/types';
import type { OutboxKind } from './outboxKinds';

export type OutboxEntry<P = unknown> = {
  key: string;
  kind: OutboxKind;
  /** The club it goes to; null for one that goes to every club (the hunter's name). */
  clubId: string | null;
  payload: P;
  /** Moves on with every edit of the same key. */
  revision: number;
  queuedAt: number;
};

type Row = {
  key: string;
  kind: OutboxKind;
  club_id: string | null;
  payload: string;
  revision: number;
  queued_at: number;
};

const entryOf = <P>(row: Row): OutboxEntry<P> => ({
  key: row.key,
  kind: row.kind,
  clubId: row.club_id,
  payload: JSON.parse(row.payload) as P,
  revision: row.revision,
  queuedAt: row.queued_at,
});

const COLUMNS = 'key, kind, club_id, payload, revision, queued_at';

/** Queues a change, replacing any change to the same `key` still waiting. Local only. */
export async function putInOutbox<P>(
  db: SqlStatements,
  change: { key: string; kind: OutboxKind; clubId: string | null; payload: P },
  now: number,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO pending_club_sync (key, kind, club_id, payload, queued_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET
       kind = excluded.kind, club_id = excluded.club_id, payload = excluded.payload,
       queued_at = excluded.queued_at, revision = revision + 1`,
    change.key,
    change.kind,
    change.clubId,
    JSON.stringify(change.payload),
    now,
  );
}

/** The change waiting for `key`, if any. */
export async function loadOutboxEntry<P>(
  db: SqlStatements,
  key: string,
): Promise<OutboxEntry<P> | null> {
  const row = await db.getFirstAsync<Row>(
    `SELECT ${COLUMNS} FROM pending_club_sync WHERE key = ?`,
    key,
  );
  return row ? entryOf<P>(row) : null;
}

/** Every change waiting of these kinds, oldest first (the order they were made). */
export async function loadOutbox(
  db: SqlDatabase,
  kinds: readonly OutboxKind[],
): Promise<OutboxEntry[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT ${COLUMNS} FROM pending_club_sync
     WHERE kind IN (${kinds.map(() => '?').join(', ')}) ORDER BY queued_at, key`,
    ...kinds,
  );
  return rows.map((row) => entryOf(row));
}

/**
 * Removes a change once it reached the cloud, unless a newer edit of the same key replaced it
 * meanwhile. Returns whether it was removed (false: the newer edit still waits).
 */
export async function removeFromOutbox(
  db: SqlStatements,
  entry: Pick<OutboxEntry, 'key' | 'revision'>,
): Promise<boolean> {
  await db.runAsync(
    'DELETE FROM pending_club_sync WHERE key = ? AND revision = ?',
    entry.key,
    entry.revision,
  );
  return (await loadOutboxEntry(db, entry.key)) === null;
}

/**
 * Changes what a waiting change says without making it newer (its revision stays): a new place's
 * edit made while its create was on the way, now an edit of the place the cloud has.
 */
export async function replaceOutboxPayload<P>(
  db: SqlDatabase,
  key: string,
  payload: P,
): Promise<void> {
  await db.runAsync(
    'UPDATE pending_club_sync SET payload = ? WHERE key = ?',
    JSON.stringify(payload),
    key,
  );
}
