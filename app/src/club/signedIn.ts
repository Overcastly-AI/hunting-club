import type { ClubSession } from '@huntclub/shared';

/**
 * The signed-in club account's id, or undefined when no one is signed in (a free hunter, or a
 * sign-in that ran out). Read from the phone's keystore only: never a call to the club service.
 */
export async function signedInUserId(
  session: Pick<ClubSession, 'isSignedIn' | 'user'>,
): Promise<string | undefined> {
  return (await session.isSignedIn()) ? (await session.user())?.userId : undefined;
}
