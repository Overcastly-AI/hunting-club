/**
 * The hunter's name reaching their clubs. Renaming works offline: the latest name is queued
 * in the club outbox (outbox.ts: one row, each edit replaces it) and sent with the club sync, to
 * every club listed for the signed-in account (clubsForAccount), once signed in and online. It is
 * queued only while signed in, as that account's: another account signed in later never sends it
 * (outbox.ts).
 * A club that refuses it gets a note for the hunter, as a refused map edit does (refusals.ts).
 * A free user with no account never gets here (nothing is queued without a sign-in, and the club
 * sync needs one). The name is never logged.
 */
import { clubsForAccount, type ClubApiClient, type MemberJoin } from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';
import { loadOutboxEntry, putInOutbox, removeFromOutbox } from './outbox';
import { dismissRefusedEdit, isRefusal, nameRefusalKey, recordRefusal } from './refusals';
import { loadClubs } from './store';

export type QueuedName = MemberJoin & { queuedAt: number };

/** The name's one row in the club outbox: each edit replaces it (and takes its account). */
const NAME_KEY = 'name';

/**
 * Queues `profile` for the clubs of `ownerUserId` (the signed-in account), replacing any name still
 * waiting. Local only.
 */
export async function queueNameSync(
  db: SqlDatabase,
  profile: MemberJoin,
  ownerUserId: string,
  now: number,
): Promise<void> {
  await putInOutbox(
    db,
    {
      key: NAME_KEY,
      kind: 'name',
      clubId: null,
      ownerUserId,
      payload: { displayName: profile.displayName, initials: profile.initials },
    },
    now,
  );
}

export async function loadQueuedName(db: SqlDatabase): Promise<QueuedName | null> {
  const entry = await loadOutboxEntry<MemberJoin>(db, NAME_KEY);
  return entry ? { ...entry.payload, queuedAt: entry.queuedAt } : null;
}

/**
 * Sends the queued name to each club listed for `userId`, if that account queued it (another
 * account's waits for it). A club that refuses it (its
 * membership no longer active, the club lapsed: refusals.ts isRefusal) is not asked again for
 * it, and a note says so until dismissed or the club takes a later name. The queue is cleared
 * only when every other club has the name and no invite is still waiting to be redeemed;
 * otherwise it stays for the next sync (a newer edit made meanwhile always stays). Returns how
 * many clubs failed.
 */
export async function sendQueuedName(
  db: SqlDatabase,
  api: ClubApiClient,
  userId: string,
  now: number = Date.now(),
): Promise<{ failed: number }> {
  const queued = await loadOutboxEntry<MemberJoin>(db, NAME_KEY);
  if (queued?.ownerUserId !== userId) return { failed: 0 };
  const clubs = clubsForAccount(await loadClubs(db), userId);
  let failed = 0;
  // An unredeemed invite has no roster entry to rename yet: keep the name for after it joins.
  let waiting = false;
  for (const club of clubs) {
    if (club.pendingInvite) {
      waiting = true;
      continue;
    }
    // Not on the club's roster (never synced here, or taken off it): no entry to rename.
    if (club.role === null) continue;
    const refusalKey = nameRefusalKey(NAME_KEY, club.id);
    try {
      await api.updateMemberProfile(club.id, userId, {
        displayName: queued.payload.displayName,
        initials: queued.payload.initials,
      });
      // The club has the hunter's name now: an older name's note no longer holds.
      await dismissRefusedEdit(db, refusalKey);
    } catch (error) {
      if (!isRefusal(error)) {
        failed += 1;
        continue;
      }
      const edit = { key: refusalKey, clubId: club.id, kind: 'name', deleted: false } as const;
      await recordRefusal(db, { ...edit, name: queued.payload.displayName }, error, now);
    }
  }
  if (failed === 0 && !waiting) await removeFromOutbox(db, queued);
  return { failed };
}
