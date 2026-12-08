/**
 * Queued club changes the club API refused: an admin's map edits (edits.ts: no admin role any
 * more, a shape or stand it will not take, a club that lapsed, a place gone from the club, a
 * conflict) and the hunter's renamed name (nameSync.ts: a membership no longer active, a club
 * that lapsed). Sending again would be refused again, so the change is not retried, and a note
 * here tells the hunter what did not save and why until they dismiss it (the Club tab and the
 * club map editor show it). Local only; never a channel key or message body.
 */
import {
  ClubApiRequestError,
  DRAW_SUBJECTS,
  refusalWords,
  refusedTitle,
  STAND_NOUN,
} from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';
import type { OutboxKind } from './outboxKinds';

/** The map edits (edits.ts); the name has its own sender (nameSync.ts). */
export type EditKind = Exclude<OutboxKind, 'name'>;

/** What each kind of change is called in its messages ("Stand saved"). */
export const EDIT_NOUNS: Record<OutboxKind, string> = {
  propertyLine: 'property line',
  property: DRAW_SUBJECTS.property.noun,
  stand: STAND_NOUN,
  area: DRAW_SUBJECTS.area.noun,
  name: 'name',
};

export type RefusedEdit = {
  /** The outbox key it was queued under; a name's per club (nameRefusalKey). */
  key: string;
  clubId: string;
  kind: OutboxKind;
  /** A delete (of an area) rather than a save. */
  deleted: boolean;
  /** The stand's or area's name, if it has one; the hunter's name for a rename. */
  name: string | null;
  /** The club API's error code, and its message (shown for `invalid` only). */
  code: ClubApiRequestError['code'];
  message: string;
  refusedAt: number;
};

/**
 * The club API said no, and sending again will not change that, as opposed to no signal, an
 * expired sign-in (401), being rate-limited (429) or a server hiccup (5xx): those wait queued.
 */
export const isRefusal = (error: unknown): error is ClubApiRequestError =>
  error instanceof ClubApiRequestError &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 401 &&
  error.status !== 429;

type Row = {
  key: string;
  club_id: string;
  kind: OutboxKind;
  deleted: number;
  name: string | null;
  code: RefusedEdit['code'];
  message: string;
  refused_at: number;
};

/** Notes the refusal, replacing an older one of the same edit. */
export async function recordRefusal(
  db: SqlDatabase,
  edit: Pick<RefusedEdit, 'key' | 'clubId' | 'kind' | 'deleted' | 'name'>,
  error: ClubApiRequestError,
  now: number,
): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO refused_club_edits
       (key, club_id, kind, deleted, name, code, message, refused_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    edit.key,
    edit.clubId,
    edit.kind,
    edit.deleted ? 1 : 0,
    edit.name,
    error.code,
    error.message,
    now,
  );
}

/** Every refusal not dismissed yet, in the order they came. */
export async function loadRefusedEdits(db: SqlDatabase): Promise<RefusedEdit[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT key, club_id, kind, deleted, name, code, message, refused_at
     FROM refused_club_edits ORDER BY refused_at, rowid`,
  );
  return rows.map((r) => ({
    key: r.key,
    clubId: r.club_id,
    kind: r.kind,
    deleted: r.deleted === 1,
    name: r.name,
    code: r.code,
    message: r.message,
    refusedAt: r.refused_at,
  }));
}

/** The edit queued under `key` was refused at or after `since`. */
export async function isRefusedSince(db: SqlDatabase, key: string, since: number) {
  const row = await db.getFirstAsync<{ key: string }>(
    'SELECT key FROM refused_club_edits WHERE key = ? AND refused_at >= ?',
    key,
    since,
  );
  return row !== null;
}

/** The hunter read it. */
export async function dismissRefusedEdit(db: SqlDatabase, key: string): Promise<void> {
  await db.runAsync('DELETE FROM refused_club_edits WHERE key = ?', key);
}

/** A refused rename's note for one club: the name goes to every club, each may refuse it. */
export const nameRefusalKey = (nameKey: string, clubId: string) => `${nameKey}:${clubId}`;

/**
 * The note's words: what did not save ("Stand “Creek Ladder” not saved") and why, in the club
 * API's plain words (refusalWords, as the editors say a save error), then that a map edit was
 * not kept. A rename stays on this phone, so its note says only what and why.
 */
export function refusalNotice(refusal: RefusedEdit): { title: string; body: string } {
  const noun = EDIT_NOUNS[refusal.kind];
  const own = refusal.kind === 'name';
  const why = refusalWords(refusal, noun, own);
  return {
    title: refusedTitle(noun, refusal.name, refusal.deleted),
    body: own ? why : `${why} ${NOT_KEPT}`,
  };
}

/** The refused edit is discarded: the club map shows the club as it is. */
export const NOT_KEPT = 'Your change was not kept.';

/** The note's one button: OK, spoken with what it dismisses so voice control still finds "OK". */
export const REFUSAL_DISMISS = {
  label: 'OK',
  spoken: (title: string) => `OK, dismiss ${title}`,
} as const;
