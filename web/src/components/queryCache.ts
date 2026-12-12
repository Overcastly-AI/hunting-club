// What the admin pages last loaded, so a page opens on it at once and refreshes behind it
// (stale-while-revalidate, `useAsync`'s `cache`): in memory for this visit, and in this tab's
// session storage so a reload opens on it too. Session storage, not local: it goes with the tab,
// so a club's roster and harvests are not kept on the computer after it closes. Each entry is
// keyed to the signed-in account, and sign-out forgets them all (signOutAndForget). Every
// storage call is guarded: without storage the cache lasts for this visit only.

import { clubCacheScope } from '../api/clubChoiceStore';

/** Where entries are kept in session storage: this prefix, then the account and the query. */
export const QUERY_CACHE_PREFIX = 'hcm-query:';

/** A value as it was loaded, and when (ms since the epoch). */
export interface CachedValue<T> {
  value: T;
  at: number;
}

const memory = new Map<string, CachedValue<unknown>>();

function storage(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

function attempt<T>(fn: (s: Storage) => T): T | undefined {
  try {
    const s = storage();
    return s ? fn(s) : undefined;
  } catch {
    // Blocked, full, or a value from an older build that no longer parses: as if not kept.
    return undefined;
  }
}

/** Marks a key's club (`@<club id>:`) or the account as a whole (`*:`): never a query's first character. */
const CLUB_MARK = '@';
const ACCOUNT_MARK = '*:';

/**
 * The cache key of `query` for the account `userId`: for the club it has chosen in the switcher
 * (clubCacheScope), so each club keeps its own and a switch never shows another club's; for the
 * account's first club until it chooses one; or for the whole account (`accountWide`).
 */
export const queryKey = (userId: string, query: string, accountWide = false) => {
  if (accountWide) return `${userId}:${ACCOUNT_MARK}${query}`;
  const club = clubCacheScope(userId);
  return club ? `${userId}:${CLUB_MARK}${club}:${query}` : `${userId}:${query}`;
};

/**
 * The account chooses a club for the first time: what its first club's pages kept (keyed to no
 * club) is kept for that club, `clubId`, too, so switching back to it shows it, offline as well.
 */
export function keepForClub(userId: string, clubId: string): void {
  const account = `${userId}:`;
  const unscoped = (key: string) =>
    key.startsWith(account) &&
    !key.startsWith(`${account}${CLUB_MARK}`) &&
    !key.startsWith(`${account}${ACCOUNT_MARK}`);
  const scoped = (key: string) => `${account}${CLUB_MARK}${clubId}:${key.slice(account.length)}`;
  for (const [key, entry] of [...memory]) if (unscoped(key)) memory.set(scoped(key), entry);
  attempt((s) => {
    const keys = Array.from({ length: s.length }, (_, i) => s.key(i))
      .filter((key): key is string => key?.startsWith(QUERY_CACHE_PREFIX) ?? false)
      .map((key) => key.slice(QUERY_CACHE_PREFIX.length))
      .filter(unscoped);
    for (const key of keys) {
      const value = s.getItem(QUERY_CACHE_PREFIX + key);
      if (value !== null) s.setItem(QUERY_CACHE_PREFIX + scoped(key), value);
    }
  });
}

/** What `key` last loaded, if it is kept. */
export function readCached<T>(key: string): CachedValue<T> | undefined {
  const kept = memory.get(key) as CachedValue<T> | undefined;
  if (kept) return kept;
  const stored = attempt((s) => s.getItem(QUERY_CACHE_PREFIX + key));
  if (!stored) return undefined;
  const parsed = attempt(() => JSON.parse(stored) as CachedValue<T>);
  if (!parsed || typeof parsed.at !== 'number' || !('value' in parsed)) return undefined;
  memory.set(key, parsed);
  return parsed;
}

/** Keeps what `key` loaded. */
export function writeCached<T>(key: string, value: T, at = Date.now()): CachedValue<T> {
  const entry = { value, at };
  memory.set(key, entry);
  attempt((s) => s.setItem(QUERY_CACHE_PREFIX + key, JSON.stringify(entry)));
  return entry;
}

/** Drops `key` (the club is gone or refused). */
export function forgetCached(key: string): void {
  memory.delete(key);
  attempt((s) => s.removeItem(QUERY_CACHE_PREFIX + key));
}

/** Forgets everything kept, for every account (on sign-out). */
export function clearQueryCache(): void {
  memory.clear();
  attempt((s) => {
    const keys = Array.from({ length: s.length }, (_, i) => s.key(i)).filter(
      (key): key is string => key?.startsWith(QUERY_CACHE_PREFIX) ?? false,
    );
    for (const key of keys) s.removeItem(key);
  });
}
