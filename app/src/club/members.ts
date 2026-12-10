/**
 * The club roster on this phone (SQLite), saved by each club sync (sync.ts, from the club API's
 * roster, which any active member may read), so the Club tab lists members with no signal.
 * Names, roles and each member's radio (node number, when the club knows it, for their signal).
 */
import type { Member, MemberRole } from '@huntclub/shared';

import type { SqlDatabase, SqlStatements } from '../db/types';

/** A club member as the Club tab lists them. */
export type LocalMember = {
  userId: string;
  displayName: string;
  initials: string;
  role: MemberRole;
  /** Their radio's Meshtastic node number, once the club knows it. */
  nodeId?: number;
};

/** Replaces the club's saved roster (call inside the sync's transaction, with its `tx`). */
export async function saveClubMembers(
  db: SqlStatements,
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
  const rows = await db.getAllAsync<Omit<LocalMember, 'nodeId'> & { nodeId: number | null }>(
    `SELECT user_id AS userId, display_name AS displayName, initials, role, node_id AS nodeId
     FROM members WHERE group_id = ? ORDER BY display_name COLLATE NOCASE`,
    clubId,
  );
  return rows.map(({ nodeId, ...member }) => (nodeId === null ? member : { ...member, nodeId }));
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
