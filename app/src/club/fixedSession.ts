import type { ClubSession } from '@huntclub/shared';

/**
 * A club session that never changes: signed in as `userId` (or signed out), with no sign-in
 * service behind it, so asking for a code fails. For the dev-only screenshot mode (a signed-in
 * admin's Club tab) and the tests' fake session; the app itself uses ClubSession.
 */
export function fixedClubSession(signedIn: boolean, userId: string): ClubSession {
  const noService = (): Promise<never> => Promise.reject(new Error('No sign-in service here'));
  return {
    isSignedIn: () => Promise.resolve(signedIn),
    user: () => Promise.resolve(signedIn ? { userId } : undefined),
    accessToken: () => Promise.resolve(signedIn ? 'token' : undefined),
    refresh: () => Promise.resolve(signedIn),
    requestCode: noService,
    confirmCode: noService,
    signOut: () => Promise.resolve(undefined),
  } as unknown as ClubSession;
}
