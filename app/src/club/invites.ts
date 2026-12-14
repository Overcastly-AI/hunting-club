/**
 * Redeeming a Club QR code's invite with the club API, and the club's refusals of one. A club
 * joined from a code waits on this (sync.ts), as does a code held for a club already here under
 * another radio key (keyChanges.ts).
 */
import {
  APP_FEATURE_LEVEL,
  ClubApiRequestError,
  REDEEM_INVITE_ERRORS,
  type ClubApiClient,
  type Member,
  type MemberJoin,
  type RedeemInviteError,
} from '@huntclub/shared';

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
 * Redeems a code's invite for the club the code names. The invite speaks only for its own club:
 * a code that names one club with another club's invite joins neither (InviteRefusedError, as an
 * unknown invite). Throws the API's error when offline or signed out.
 */
export async function redeemClubInvite(
  api: ClubApiClient,
  clubId: string,
  invite: MemberJoin & { token: string },
): Promise<Member> {
  const redeemed = await api
    // A club under Zone only admits only an app that knows the policy.
    .redeemInvite({ ...invite, appLevel: APP_FEATURE_LEVEL })
    .catch((error: unknown) => {
      const reason = inviteRefusalOf(error);
      throw reason ? new InviteRefusedError(reason) : error;
    });
  if (redeemed.clubId !== clubId) throw new InviteRefusedError('invite_not_found');
  return redeemed;
}
