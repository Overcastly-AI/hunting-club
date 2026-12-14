import type { ClubSession, Member, SignedInUser } from '@huntclub/shared';
import type { ClubApi } from './api/types';
import { clearQueryCache } from './components/queryCache';
import { createContext, useContext } from 'react';

/** Who is signed in to the admin (from the session's ID token); undefined if unknown. */
export const SignedInUserContext = createContext<SignedInUser | undefined>(undefined);

export const useSignedInUser = () => useContext(SignedInUserContext);

/** The signed-in user's own row among the club's `members`, once both are known. */
export function useMyMembership(members: readonly Member[] | undefined): Member | undefined {
  const user = useSignedInUser();
  return user ? members?.find((m) => m.userId === user.userId) : undefined;
}

/**
 * Forgets everything this browser kept for the account besides its tokens (its selected club,
 * the pages' cached data): the one place per-account state is cleared, on sign-out and when the
 * session expires, so the next account to sign in on this browser inherits nothing.
 */
export function forgetAccount(api: ClubApi | undefined): void {
  api?.forgetUser();
  clearQueryCache();
}

/** Signs out (revoking the refresh token) and forgets everything kept for that account. */
export function signOutAndForget(session: ClubSession, api: ClubApi | undefined): Promise<void> {
  forgetAccount(api);
  return session.signOut();
}
