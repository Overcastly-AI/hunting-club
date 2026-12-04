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
 * Signs out and forgets everything kept for that account (its refresh token, its selected
 * club, the pages' cached data): the one place sign-out clears per-account state, so the next account to sign in on
 * this browser inherits nothing.
 */
export function signOutAndForget(session: ClubSession, api: ClubApi | undefined): Promise<void> {
  api?.forgetUser();
  clearQueryCache();
  return session.signOut();
}
