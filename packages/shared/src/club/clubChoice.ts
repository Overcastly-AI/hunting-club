/**
 * Which club a signed-in client works with, and when the club API refuses it. Shared by
 * the web admin (its selected club) and the app (which of the phone's clubs it syncs), so
 * a club id from one account is never sent with another account's token.
 */
import type { MyClub } from '../api/api';
import { ClubApiRequestError } from '../api/apiClient';
import { CLUBS_PER_USER_MAX } from '../limits';

/** A club picked by one account, keyed to that account (Cognito sub). */
export interface ClubChoice {
  userId: string | undefined;
  clubId: string;
}

/** True when `clubId` is one of the clubs GET /me/clubs listed for this account. */
export const isMyClub = (mine: readonly MyClub[], clubId: string): boolean =>
  mine.some((m) => m.club.id === clubId);

/**
 * The one item of `items` to work with: the one chosen on this device (`chosenId`) while it is
 * still listed, else the first `prefer` picks, else the first; undefined with none. The web
 * admin's club, the app's current club on the Club tab and the club its radio hunts with.
 */
export function pickCurrent<T>(
  items: readonly T[],
  idOf: (item: T) => string,
  chosenId: string | null | undefined,
  prefer?: (item: T) => boolean,
): T | undefined {
  return (
    items.find((item) => idOf(item) === chosenId) ??
    (prefer ? items.find(prefer) : undefined) ??
    items[0]
  );
}

/**
 * The club this account works with: the stored choice if it is this account's and still one of
 * its clubs, otherwise the first that `prefer` picks (the web admin: one it administers),
 * otherwise its first club, otherwise null. Another account's choice, or a club the account
 * left, is dropped.
 */
export function chooseClub(
  mine: readonly MyClub[],
  userId: string | undefined,
  stored: ClubChoice | null,
  prefer?: (club: MyClub) => boolean,
): ClubChoice | null {
  const chosen = stored && stored.userId === userId ? stored.clubId : null;
  const club = pickCurrent(mine, (m) => m.club.id, chosen, prefer);
  return club ? { userId, clubId: club.club.id } : null;
}

/**
 * How many of `clubs` the account `userId` created (each club's `createdBy`): what counts against
 * CLUBS_PER_USER_MAX that this device can see. A club it created and later deleted still counts on
 * the club service, which says so with `club_limit` when the form is sent.
 */
export const clubsCreatedBy = (
  clubs: readonly { createdBy?: string | null | undefined }[],
  userId: string | undefined,
): number => (userId === undefined ? 0 : clubs.filter((club) => club.createdBy === userId).length);

/** True when the account already created CLUBS_PER_USER_MAX of the clubs it is in: no Create. */
export const atClubLimit = (
  clubs: readonly { createdBy?: string | null | undefined }[],
  userId: string | undefined,
): boolean => clubsCreatedBy(clubs, userId) >= CLUBS_PER_USER_MAX;

/** Which account a club saved on a device belongs to (from its last sync). */
export interface SavedClubOwner {
  /** The account whose membership the device last synced; null before the first sync. */
  memberUserId: string | null;
  /** Joined from an invite on this device, not redeemed yet (belongs to whoever signs in). */
  pendingInvite: boolean;
}

/**
 * The saved clubs to list for the signed-in account (`userId`, undefined when signed out):
 * its own and invites still waiting, all of them when signed out. Offline, from the saved
 * membership (sync keeps it to isMyClub). Others stay saved, only hidden, and show again
 * when their own account signs back in.
 */
export function clubsForAccount<T extends SavedClubOwner>(
  clubs: readonly T[],
  userId: string | undefined,
): T[] {
  if (userId === undefined) return [...clubs];
  return clubs.filter(
    (club) => club.pendingInvite || club.memberUserId === null || club.memberUserId === userId,
  );
}

/**
 * The club API refused this club to the signed-in account (403 `no_club_access`): not theirs, or
 * no longer. Other 403s keep the club chosen: `forbidden` (still a member, refused an admin's
 * rule) and `club_inactive` (a paid feature without a plan) are about what the member may do there.
 */
export const isNoClubAccess = (error: unknown): boolean =>
  error instanceof ClubApiRequestError && error.code === 'no_club_access';
