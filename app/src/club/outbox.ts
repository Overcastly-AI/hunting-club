/**
 * The phone's outbox for club changes made offline: a renamed hunter's name (nameSync.ts, PR 103)
 * and a club admin's map edits (edits.ts). Each change is one row keyed by what it changes, so a
 * newer edit of the same thing replaces the one still waiting (last write wins, as in the
 * cloud). The club sync sends them once signed in and online; a sent row is removed only if no
 * newer edit replaced it meanwhile (its revision moved on). Free users never queue anything
 * here, and nothing in it is ever logged.
 *
 * Each change belongs to the account that made it (`ownerUserId`), and the sync sends only the
 * signed-in account's: one queued before a sign-out (or a sign-in that ran out) waits for its own
 * account to sign in again, never sent with another's token. It is kept rather than cleared at
 * sign-out because it is often the only copy of work done in the field (a harvest, an admin's
 * stands), and a session can end without the hunter choosing to (an expired sign-in). It goes when
 * its club ends on this phone or its account is deleted (dropFromOutbox).
 */
import type { SqlDatabase, SqlStatements } from '../db/types';
import type { OutboxKind } from './outboxKinds';

export type OutboxEntry<P = unknown> = {
  key: string;
  kind: OutboxKind;
  /** The club it goes to; null for one that goes to every club (the hunter's name). */
  clubId: string | null;
  /** The account that made it, the only one that sends it; null if not known (never sent). */
  ownerUserId: string | null;
  payload: P;
  /** Moves on with every edit of the same key. */
  revision: number;
  queuedAt: number;
};

type Row = {
  key: string;
  kind: OutboxKind;
  club_id: string | null;
  owner_user_id: string | null;
  payload: string;
  revision: number;
  queued_at: number;
};

const entryOf = <P>(row: Row): OutboxEntry<P> => ({
  key: row.key,
  kind: row.kind,
  clubId: row.club_id,
  ownerUserId: row.owner_user_id,
  payload: JSON.parse(row.payload) as P,
  revision: row.revision,
  queuedAt: row.queued_at,
});

const COLUMNS = 'key, kind, club_id, owner_user_id, payload, revision, queued_at';

/**
 * Queues a change, replacing any change to the same `key` still waiting (and taking its account).
 * Local only. Its account is `ownerUserId`, or else the account this phone synced its club as
 * (`groups.my_user_id`): the one whose role on this phone allowed the edit.
 */
export async function putInOutbox<P>(
  db: SqlStatements,
  change: {
    key: string;
    kind: OutboxKind;
    clubId: string | null;
    payload: P;
    ownerUserId?: string | undefined;
  },
  now: number,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO pending_club_sync (key, kind, club_id, owner_user_id, payload, queued_at)
     VALUES (?, ?, ?, COALESCE(?, (SELECT my_user_id FROM groups WHERE id = ?)), ?, ?)
     ON CONFLICT (key) DO UPDATE SET
       kind = excluded.kind, club_id = excluded.club_id, owner_user_id = excluded.owner_user_id,
       payload = excluded.payload, queued_at = excluded.queued_at, revision = revision + 1`,
    change.key,
    change.kind,
    change.clubId,
    change.ownerUserId ?? null,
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

/**
 * Every change waiting of these kinds, oldest first (the order they were made); with `ownerUserId`,
 * only that account's (what the sync sends and lays over a download).
 */
export async function loadOutbox(
  db: SqlDatabase,
  kinds: readonly OutboxKind[],
  ownerUserId?: string,
): Promise<OutboxEntry[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT ${COLUMNS} FROM pending_club_sync
     WHERE kind IN (${kinds.map(() => '?').join(', ')})
       AND (? IS NULL OR owner_user_id = ?)
     ORDER BY queued_at, key`,
    ...kinds,
    ownerUserId ?? null,
    ownerUserId ?? null,
  );
  return rows.map((row) => entryOf(row));
}

/**
 * Takes out the changes that will never be sent, and returns them: those to a club that ended on
 * this phone (left, deleted, or this account taken off it: its own account's, the one it was
 * synced as), or every one of an account that was deleted.
 */
export async function dropFromOutbox(
  tx: SqlStatements,
  which: { clubId: string } | { ownerUserId: string },
): Promise<OutboxEntry[]> {
  const where =
    'clubId' in which
      ? `club_id = ? AND (owner_user_id IS NULL OR owner_user_id IS
           (SELECT my_user_id FROM groups WHERE id = pending_club_sync.club_id))`
      : 'owner_user_id = ?';
  const param = 'clubId' in which ? which.clubId : which.ownerUserId;
  const rows = await tx.getAllAsync<Row>(
    `SELECT ${COLUMNS} FROM pending_club_sync WHERE ${where}`,
    param,
  );
  await tx.runAsync(`DELETE FROM pending_club_sync WHERE ${where}`, param);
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
