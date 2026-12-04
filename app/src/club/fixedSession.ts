import type { ClubSession } from '@huntclub/shared';

/**
 * A club session that never changes: signed in as `userId` (or signed out), with no sign-in
 * service behind it, so asking for a code fails. For the dev-only screenshot mode (a signed-in
 * admin's Club tab) and the tests' fake session; the app itself uses ClubSession.
 */
export function fixedClubSession(signedIn: boolean, userId: string): ClubSession {
  const noService = async (): Promise<never> => {
    throw new Error('No sign-in service here');
  };
  return {
    isSignedIn: async () => signedIn,
    user: async () => (signedIn ? { userId } : undefined),
    accessToken: async () => (signedIn ? 'token' : undefined),
    refresh: async () => signedIn,
    requestCode: noService,
    confirmCode: noService,
    signOut: async () => undefined,
  } as unknown as ClubSession;
}
