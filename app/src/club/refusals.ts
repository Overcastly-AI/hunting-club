/**
 * Queued club changes the club API refused: an admin's map edits (edits.ts: no admin role any
 * more, a shape or stand it will not take, a club that lapsed, a place gone from the club, a
 * conflict) and the hunter's renamed name (nameSync.ts: a membership no longer active, a club
 * that lapsed), and a harvest shared with the club (harvest/clubUpload.ts: a membership no longer
 * active, a stand or zone gone from the club). Sending again would be refused again, so the change is not retried, and a note
 * here tells the hunter what did not save and why until they dismiss it (the Club tab and the
 * club map editor show it). Local only; never a channel key or message body.
 */
import {
  ClubApiRequestError,
  DRAW_SUBJECTS,
  isFinalClubApiError,
  refusalWords,
  refusedTitle,
  STAND_NOUN,
} from '@huntclub/shared';

import type { SqlDatabase, SqlStatements } from '../db/types';
import type { OutboxKind } from './outboxKinds';

/** The map edits (edits.ts); the name has its own sender (nameSync.ts). */
export type EditKind = Exclude<OutboxKind, 'name'>;

/** What each kind of change is called in its messages ("Stand saved"). */
export const EDIT_NOUNS: Record<OutboxKind, string> = {
  propertyLine: 'property line',
  property: DRAW_SUBJECTS.property.noun,
  stand: STAND_NOUN,
  zone: DRAW_SUBJECTS.zone.noun,
  club: 'club details',
  name: 'name',
  harvest: 'harvest',
};

/**
 * The hunter's own changes, which stay on this phone when refused (their name, their harvest):
 * any active member may make them, so a refusal means the membership (refusalWords `own`).
 */
const OWN_KINDS: readonly OutboxKind[] = ['name', 'harvest'];

export type RefusedEdit = {
  /** The outbox key it was queued under; a name's per club (nameRefusalKey). */
  key: string;
  clubId: string;
  kind: OutboxKind;
  /** A delete (of a zone) rather than a save. */
  deleted: boolean;
  /** The stand's or zone's name, if it has one; the hunter's name for a rename. */
  name: string | null;
  /** The club API's error code, and its message (shown for `invalid` only). */
  code: ClubApiRequestError['code'];
  message: string;
  refusedAt: number;
};

/**
 * The club API itself said no, and sending again will not change that (isFinalClubApiError), as
 * opposed to no signal or a timeout, an expired sign-in, a rate limit, a server hiccup, or an
 * answer that is not the club API's (a captive portal's 403, a proxy's 407 or 408): those wait
 * queued.
 */
export const isRefusal = (error: unknown): error is ClubApiRequestError =>
  error instanceof ClubApiRequestError && isFinalClubApiError(error.code);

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
  db: SqlStatements,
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

/** The hunter read it. */
export async function dismissRefusedEdit(db: SqlDatabase, key: string): Promise<void> {
  await db.runAsync('DELETE FROM refused_club_edits WHERE key = ?', key);
}

/** A club ended on this phone: its notes go (it would only bring back a club already left). */
export async function dismissClubRefusals(db: SqlStatements, clubId: string): Promise<void> {
  await db.runAsync('DELETE FROM refused_club_edits WHERE club_id = ?', clubId);
}

/** A refused rename's note for one club: the name goes to every club, each may refuse it. */
export const nameRefusalKey = (nameKey: string, clubId: string) => `${nameKey}:${clubId}`;

/**
 * The note's words: what did not save ("Stand “Creek Ladder” not saved") and why, in the club
 * API's plain words (refusalWords, as the editors say a save error), then that a map edit was
 * not kept. A rename stays on this phone, so its note says only what and why; a harvest says it
 * is still in My harvests.
 */
export function refusalNotice(refusal: RefusedEdit): { title: string; body: string } {
  const noun = EDIT_NOUNS[refusal.kind];
  const own = OWN_KINDS.includes(refusal.kind);
  const why = refusalWords(refusal, noun, own);
  return {
    title: refusedTitle(noun, refusal.name, refusal.deleted),
    body:
      refusal.kind === 'harvest' ? `${why} ${STILL_ON_PHONE}` : own ? why : `${why} ${NOT_KEPT}`,
  };
}

/** A refused harvest upload: the harvest itself is still in My harvests. */
export const STILL_ON_PHONE = 'It is still in My harvests on this phone.';

/** The refused edit is discarded: the club map shows the club as it is. */
export const NOT_KEPT = 'Your change was not kept.';

/** The note's one button: OK, spoken with what it dismisses so voice control still finds "OK". */
export const REFUSAL_DISMISS = {
  label: 'OK',
  spoken: (title: string) => `OK, dismiss ${title}`,
} as const;
