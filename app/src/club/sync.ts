/**
 * Joining a club and keeping its local copy fresh.
 *
 * Joining works offline: scanning a Club QR code saves the club and its radio key
 * right away (the mesh works at once). The invite is redeemed later, the first time the
 * phone is online and signed in; then the club's name, stands, areas, roster and entitlement
 * are downloaded and kept for offline use. Signing in also brings the account's clubs
 * that aren't on this phone yet (e.g. the admin who set the club up on the web), and a
 * club admin's radio key comes from the club API.
 */
import { decodeJoinUrl } from '@huntclub/mesh';
import { isMyClub, type ClubApiClient, type MemberJoin, type MyClub } from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';
import { type MapPackSync, syncClubMapPacks } from './mapPacks';
import { SECURE_KEYS, type SecureStorage } from '../storage/secure';
import {
  loadAdminClubKeys,
  loadClubs,
  loadPendingInvite,
  saveAdminClubKeys,
  saveClubSnapshot,
  saveJoinedClub,
} from './store';

export class NotAClubLinkError extends Error {
  constructor() {
    super('This QR code is for a hunting party, not a club.');
    this.name = 'NotAClubLinkError';
  }
}

/** Saves the club from a Club QR code / invite link. Returns the club id. */
export async function joinClubFromLink(
  db: SqlDatabase,
  secrets: Pick<SecureStorage, 'set'>,
  url: string,
  profile: MemberJoin,
  now: number,
): Promise<string> {
  const link = decodeJoinUrl(url);
  if (link.target.kind !== 'club') throw new NotAClubLinkError();
  // The link holds the club channel key: keystore only, never SQLite or logs.
  await secrets.set(SECURE_KEYS.clubJoinLink, url);
  await saveJoinedClub(db, {
    clubId: link.target.clubId,
    clubName: link.target.clubName,
    inviteToken: link.target.inviteToken,
    displayName: profile.displayName,
    initials: profile.initials,
    now,
  });
  return link.target.clubId;
}

/**
 * Redeems a pending invite (if any), then downloads the club. Needs a signed-in
 * session and internet; throws the API's error otherwise (local data is untouched).
 */
export async function syncClub(
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  now: number,
  mapPacks?: MapPackSync,
): Promise<void> {
  const pending = await loadPendingInvite(db, clubId);
  const redeemed = pending
    ? await api.redeemInvite({
        token: pending.token,
        displayName: pending.displayName,
        initials: pending.initials,
      })
    : undefined;
  const [mine, stands, areas, members, entitlement] = await Promise.all([
    api.listMyClubs(),
    api.listStands(clubId),
    api.listAreas(clubId),
    api.listMembers(clubId),
    api.getEntitlement(clubId),
  ]);
  const found = mine.find((m) => m.club.id === clubId);
  if (!found) throw new Error('not a member of this club');
  await saveClubSnapshot(
    db,
    {
      club: found.club,
      membership: redeemed ?? found.membership,
      stands,
      areas,
      members,
      entitlement,
    },
    now,
  );
  // The club's map packs are a bonus: a failed download never fails the club sync.
  if (mapPacks) {
    await syncClubMapPacks(db, api, mapPacks.files, mapPacks.env, clubId, now).catch(
      () => undefined,
    );
  }
}

/**
 * Syncs every club the signed-in account belongs to (GET /me/clubs), saving the ones not on
 * this phone yet, and every club here with an invite waiting; one club failing doesn't stop
 * the others. A club another account synced on this phone (or one this account left) stays
 * saved for the radio, but its id is never sent with this account's token (it would only
 * answer 403). Then the admin's radio keys (syncAdminClubKeys).
 */
export async function syncAllClubs(
  db: SqlDatabase,
  api: ClubApiClient,
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  now: number,
  mapPacks?: MapPackSync,
): Promise<{ failed: { clubId: string; error: unknown }[] }> {
  const failed: { clubId: string; error: unknown }[] = [];
  const clubs = await loadClubs(db);
  let mine: readonly MyClub[];
  try {
    mine = await api.listMyClubs();
  } catch (error) {
    return { failed: clubs.map((club) => ({ clubId: club.id, error })) };
  }
  const here = new Set(clubs.map((club) => club.id));
  const toSync = [
    ...clubs.filter((club) => club.pendingInvite || isMyClub(mine, club.id)).map((c) => c.id),
    ...mine.map((m) => m.club.id).filter((clubId) => !here.has(clubId)),
  ];
  for (const clubId of toSync) {
    await syncClub(db, api, clubId, now, mapPacks).catch((error: unknown) =>
      failed.push({ clubId, error }),
    );
  }
  await syncAdminClubKeys(api, secrets, mine);
  return { failed };
}

/**
 * Keeps the radio key of each club the account is an admin of (the club API gives it to
 * admins only), so an admin who set the club up on the web gets its channels without a QR
 * code, and follows a key reset. A club the account is no longer an admin of loses its saved
 * key; other accounts' clubs are left alone. A failed read keeps the saved key: the radio
 * never depends on signal. Never logs a key.
 */
async function syncAdminClubKeys(
  api: ClubApiClient,
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  mine: readonly MyClub[],
): Promise<void> {
  const keys = await loadAdminClubKeys(secrets);
  await Promise.all(
    mine.map(async ({ club, membership }) => {
      if (membership.role !== 'admin') {
        delete keys[club.id];
        return;
      }
      const secret = await api.getClubSecret(club.id).catch(() => undefined);
      if (secret) keys[club.id] = secret.channelKey;
    }),
  );
  await saveAdminClubKeys(secrets, keys);
}
