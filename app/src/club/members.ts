/**
 * The club roster on this phone (SQLite), saved by each club sync (sync.ts, from the club API's
 * roster, which any active member may read), so the Club tab lists members with no signal.
 * Names and roles only.
 */
import type { Member, MemberRole } from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';

/** A club member as the Club tab lists them. */
export type LocalMember = {
  userId: string;
  displayName: string;
  initials: string;
  role: MemberRole;
};

/** Replaces the club's saved roster (call inside the sync's transaction). */
export async function saveClubMembers(
  db: SqlDatabase,
  clubId: string,
  members: readonly Member[],
): Promise<void> {
  await db.runAsync('DELETE FROM members WHERE group_id = ?', clubId);
  for (const m of members) {
    await db.runAsync(
      `INSERT INTO members (group_id, user_id, display_name, initials, role, node_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      clubId,
      m.userId,
      m.displayName,
      m.initials,
      m.role,
      m.nodeId ?? null,
      Date.parse(m.updatedAt),
    );
  }
}

/** The club's roster as last synced, by name (works offline; empty before the first sync). */
export async function loadClubMembers(db: SqlDatabase, clubId: string): Promise<LocalMember[]> {
  return db.getAllAsync<LocalMember>(
    `SELECT user_id AS userId, display_name AS displayName, initials, role
     FROM members WHERE group_id = ? ORDER BY display_name COLLATE NOCASE`,
    clubId,
  );
}

/** From this many members on, the Members screen offers a search field. */
export const MEMBER_SEARCH_FROM = 8;

/** The members whose name or initials contain every word typed (any case); all for no words. */
export function searchMembers(
  members: readonly LocalMember[],
  query: string,
): readonly LocalMember[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return members;
  return members.filter((m) => {
    const text = `${m.displayName} ${m.initials}`.toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
}
