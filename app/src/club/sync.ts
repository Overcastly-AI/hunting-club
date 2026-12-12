/**
 * Joining a club and keeping its local copy fresh.
 *
 * Joining works offline: scanning a Club QR code saves the club and its radio key
 * right away (the mesh works at once). The invite is redeemed later, the first time the
 * phone is online and signed in; then the club's name, properties, stands, zones, roster and entitlement
 * are downloaded and kept for offline use. Signing in also brings the account's clubs
 * that aren't on this phone yet (e.g. the admin who set the club up on the web), and a
 * club admin's radio key comes from the club API.
 */
import { decodeJoinUrl } from '@huntclub/mesh';
import {
  APP_FEATURE_LEVEL,
  ClubApiRequestError,
  isMyClub,
  REDEEM_INVITE_ERRORS,
  type ClubApiClient,
  type Member,
  type MemberJoin,
  type MyClub,
  type RedeemInviteError,
} from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';
import { type MapPackSync, syncClubMapPacks } from './mapPacks';
import type { SecureStorage } from '../storage/secure';
import {
  loadClubs,
  loadPendingInvite,
  markClubLeft,
  updateAdminClubKeys,
  saveClubJoinLink,
  saveJoinedClub,
  saveRadioClubId,
} from './store';
import { saveClubSnapshot } from './clubSnapshot';

export class NotAClubLinkError extends Error {
  constructor() {
    super('This QR code is for a hunting party, not a club.');
    this.name = 'NotAClubLinkError';
  }
}

/**
 * Why the club would not add this phone's account with its invite. Retrying the same invite
 * cannot help (a new Club QR code, or the club's plan, is needed), so the app says so instead of
 * quietly trying again. Not signing in is not one: the session handles that.
 */
export type InviteRefusal = Exclude<RedeemInviteError, 'not_authenticated'>;

export class InviteRefusedError extends Error {
  constructor(readonly reason: InviteRefusal) {
    super(`invite refused: ${reason}`);
    this.name = 'InviteRefusedError';
  }
}

/** The club API's refusal of an invite, or null for anything else (offline, a server error). */
export function inviteRefusalOf(error: unknown): InviteRefusal | null {
  if (!(error instanceof ClubApiRequestError) || error.code === 'not_authenticated') return null;
  return (REDEEM_INVITE_ERRORS as readonly string[]).includes(error.code)
    ? (error.code as InviteRefusal)
    : null;
}

/**
 * Saves the club from a Club QR code / invite link, next to any other club's, and makes it the
 * club the radio hunts with (the one joined last; by id, never by name). Returns the club id.
 */
export async function joinClubFromLink(
  db: SqlDatabase,
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  url: string,
  profile: MemberJoin,
  now: number,
  /** The signed-in account, if any (saveJoinedClub). */
  userId?: string,
): Promise<string> {
  const link = decodeJoinUrl(url);
  if (link.target.kind !== 'club') throw new NotAClubLinkError();
  // The link holds the club channel key: keystore only, never SQLite or logs.
  await saveClubJoinLink(secrets, link.target.clubId, url);
  await saveJoinedClub(db, {
    clubId: link.target.clubId,
    clubName: link.target.clubName,
    policy: link.target.policy,
    inviteToken: link.target.inviteToken,
    displayName: profile.displayName,
    initials: profile.initials,
    userId,
    now,
  });
  await saveRadioClubId(db, link.target.clubId);
  return link.target.clubId;
}

/**
 * Redeems a pending invite (if any), then downloads the club. Needs a signed-in
 * session and internet; throws the API's error otherwise (local data is untouched), and
 * InviteRefusedError when the club refuses the invite itself.
 */
export async function syncClub(
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  now: number,
): Promise<void> {
  const pending = await loadPendingInvite(db, clubId);
  const redeemed = pending
    ? await api
        .redeemInvite({
          token: pending.token,
          displayName: pending.displayName,
          initials: pending.initials,
          // A club under Zone only admits only an app that knows the policy.
          appLevel: APP_FEATURE_LEVEL,
        })
        .catch((error: unknown) => {
          const reason = inviteRefusalOf(error);
          throw reason ? new InviteRefusedError(reason) : error;
        })
    : undefined;
  const [mine, properties, stands, zones, members, entitlement] = await Promise.all([
    api.listMyClubs(),
    api.listProperties(clubId),
    api.listStands(clubId),
    api.listZones(clubId),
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
      properties,
      stands,
      zones,
      members,
      entitlement,
    },
    now,
  );
  await reportAppLevel(api, redeemed ?? found.membership);
}

/**
 * Downloads the map packs of clubs just synced (syncClubMapPacks), one club after another. Never
 * part of the club sync: a large file on weak signal never holds up the club's data, an edit or
 * joining. A failed download keeps the pack already on the phone and is tried again next time.
 */
export async function syncMapPacks(
  db: SqlDatabase,
  api: ClubApiClient,
  mapPacks: MapPackSync,
  clubIds: readonly string[],
  now: number,
): Promise<void> {
  for (const clubId of clubIds) {
    await syncClubMapPacks(db, api, mapPacks.files, mapPacks.env, clubId, now).catch(
      () => undefined,
    );
  }
}

/**
 * Tells the club what this app knows (Member.appLevel), when its roster has an older level: the
 * admin can choose Zone only once every member's app knows the location policy. A failure is
 * tried again at the next sync.
 */
async function reportAppLevel(api: ClubApiClient, membership: Member): Promise<void> {
  if ((membership.appLevel ?? 0) >= APP_FEATURE_LEVEL) return;
  await api
    .updateMemberProfile(membership.clubId, membership.userId, { appLevel: APP_FEATURE_LEVEL })
    .catch(() => undefined);
}

/**
 * What a sync of every club did: the clubs it downloaded (whose map packs go next: syncMapPacks),
 * the ones it could not reach, and invites refused.
 */
export type SyncResult = {
  synced: string[];
  failed: { clubId: string; error: unknown }[];
  /** Clubs whose invite the club refused (the club stays on the radio, waiting for a new code). */
  refused: { clubId: string; reason: InviteRefusal }[];
};

/**
 * Syncs every club the signed-in account belongs to (GET /me/clubs), saving the ones not on
 * this phone yet, and every club here with an invite waiting; one club failing doesn't stop
 * the others. A club another account synced on this phone (or one this account left) stays
 * saved for the radio, but its id is never sent with this account's token (it would only
 * answer 403). A club this account synced here that the list no longer has (taken off the
 * roster) keeps its radio, but not its role, features or roster (markClubLeft). Then the
 * admin's radio keys (syncAdminClubKeys).
 */
export async function syncAllClubs(
  db: SqlDatabase,
  api: ClubApiClient,
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  now: number,
  /** The signed-in account: whose clubs here the list speaks for. */
  userId?: string,
): Promise<SyncResult> {
  const synced: SyncResult['synced'] = [];
  const failed: SyncResult['failed'] = [];
  const refused: SyncResult['refused'] = [];
  const clubs = await loadClubs(db);
  let mine: readonly MyClub[];
  try {
    mine = await api.listMyClubs();
  } catch (error) {
    return { synced, failed: clubs.map((club) => ({ clubId: club.id, error })), refused };
  }
  const left = clubs
    .filter(
      (club) =>
        userId !== undefined &&
        club.memberUserId === userId &&
        club.role !== null &&
        !club.pendingInvite &&
        !isMyClub(mine, club.id),
    )
    .map((club) => club.id);
  for (const clubId of left) await markClubLeft(db, clubId);
  const here = new Set(clubs.map((club) => club.id));
  const toSync = [
    ...clubs.filter((club) => club.pendingInvite || isMyClub(mine, club.id)).map((c) => c.id),
    ...mine.map((m) => m.club.id).filter((clubId) => !here.has(clubId)),
  ];
  for (const clubId of toSync) {
    await syncClub(db, api, clubId, now).then(
      () => synced.push(clubId),
      (error: unknown) =>
        error instanceof InviteRefusedError
          ? refused.push({ clubId, reason: error.reason })
          : failed.push({ clubId, error }),
    );
  }
  await syncAdminClubKeys(api, secrets, mine, left);
  return { synced, failed, refused };
}

/**
 * Keeps the radio key of each club the account is an admin of (the club API gives it to
 * admins only), so an admin who set the club up on the web gets its channels without a QR
 * code, and follows a key reset. A saved key goes only when the club has confirmed the account
 * is off its roster (`left`): a role reported as member never wipes it, so the radio never
 * loses its club channel to a role change (and a party can never take that channel's place).
 * Other accounts' clubs are left alone. A failed read keeps the saved key: the radio never
 * depends on signal. Never logs a key.
 */
async function syncAdminClubKeys(
  api: ClubApiClient,
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  mine: readonly MyClub[],
  left: readonly string[],
): Promise<void> {
  // The network first, then one update of the saved keys: a Club QR scanned meanwhile is kept.
  const fresh = await Promise.all(
    mine.map(async ({ club, membership }) => {
      if (membership.role !== 'admin') return undefined;
      const secret = await api.getClubSecret(club.id).catch(() => undefined);
      return secret && { clubId: club.id, channelKey: secret.channelKey };
    }),
  );
  await updateAdminClubKeys(secrets, (keys) => {
    for (const clubId of left) delete keys[clubId];
    for (const secret of fresh) if (secret) keys[secret.clubId] = secret.channelKey;
  });
}
