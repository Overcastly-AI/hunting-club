// One club's calls in the in-memory club service: what each part of it is given.
import { ClubApiRequestError, type ClubApiClient } from '../api/apiClient';
import type { Entitlement } from '../api/api';
import type { Member } from '../club/club';
import type { MemoryClubData } from './data';

/** A club API call answered at once: its answer, or a ClubApiRequestError thrown. */
export type Answered<K extends keyof ClubApiClient> = (
  ...args: Parameters<ClubApiClient[K]>
) => Awaited<ReturnType<ClubApiClient[K]>>;

/** Some of the club API's calls, each answered at once. */
export type AnsweredCalls<K extends keyof ClubApiClient> = { [Call in K]: Answered<Call> };

/** How the in-memory club service signs an entitlement (as is: unsigned). */
export type SignEntitlement = (entitlement: Entitlement, now: Date) => Entitlement;

/** One club's data, who is signed in, and the club service's own checks of them. */
export interface ClubContext {
  data: MemoryClubData;
  /** The signed-in account. */
  userId: string;
  signEntitlement: SignEntitlement;
}

/** The signed-in account's membership of the club, if on its roster. */
export const myMembership = ({ data, userId }: ClubContext): Member | undefined =>
  data.members.find((m) => m.userId === userId);

/**
 * As the club API: only the club's admins change it (and read its plan and invites); anyone else
 * is refused (403): `no_club_access` off its roster, `forbidden` a member who is not an admin.
 */
export function requireAdmin(context: ClubContext): void {
  const role = myMembership(context)?.role;
  if (!role) throw new ClubApiRequestError('no_club_access', 403);
  if (role !== 'admin') throw new ClubApiRequestError('forbidden', 403);
}

/** The club, or the club service's 404 once there is none (deleted, or not made yet). */
export function clubOrThrow({ data }: ClubContext) {
  if (!data.club) throw new ClubApiRequestError('not_found', 404);
  return data.club;
}

/** The moment a record is saved or changed, as the club service stamps it. */
export const stamp = () => new Date().toISOString();
