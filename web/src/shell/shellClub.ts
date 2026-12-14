import type { Club, Member, MyClub, Subscription } from '@huntclub/shared';
import { useEffect, useRef } from 'react';
import type { ClubApi } from '../api/types';
import { QUERIES } from '../components/queryCache';
import { isOffline, useAsync, type AsyncResult } from '../components/useAsync';

/**
 * What the shell shows about the club: its name, status pill and the Billing warning dot, and
 * the signed-in person's own name and initials in it (the account menu).
 */
export interface ShellClub {
  club: Club | null;
  subscription: Subscription | null;
  me: Member | null;
}

/** What `read` answers; what was shown before (`shown`) when it fails. */
const orShown = <T>(read: Promise<T>, shown: T): Promise<T> => read.catch(() => shown);

/**
 * Loads the club and its subscription for the shell (null club: none yet). The shell still names
 * the club when the subscription or membership cannot be read: they stay as last shown for that
 * club (never hiding a billing warning over a failed reload), or none (a member's: AdminOnlyError).
 */
export function useShellClub(api: ClubApi): AsyncResult<ShellClub> {
  const shown = useRef<ShellClub | null>(null);
  const result = useAsync<ShellClub>(
    async () => {
      const club = await api.getClub();
      if (!club) return { club: null, subscription: null, me: null };
      const before = shown.current?.club?.id === club.id ? shown.current : null;
      const [subscription, me] = await Promise.all([
        orShown(api.getSubscription(), before?.subscription ?? null),
        orShown(api.getMyMembership(), before?.me ?? null),
      ]);
      return { club, subscription, me };
    },
    [api],
    { keepLastOn: isOffline, cache: QUERIES.shell, what: 'your club' },
  );
  const value = result.status === 'ready' ? result.value : null;
  useEffect(() => {
    if (value) shown.current = value;
  }, [value]);
  return result;
}

/**
 * Every club the account is in, with its role (the club switcher's list): kept for the account,
 * not per club, so it shows at once after a switch and, offline, the last list.
 */
export function useMyClubs(api: ClubApi): AsyncResult<readonly MyClub[]> {
  return useAsync(() => api.listMyClubs(), [api], {
    keepLastOn: isOffline,
    cache: QUERIES.myClubs,
    accountWide: true,
    what: 'your clubs',
  });
}
