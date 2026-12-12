import { isNetworkError, loadFailedMessage } from '@huntclub/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { NoClubAccessError, NoClubError } from '../api/types';
import { useSignedInUser } from '../signedInUser';
import {
  forgetCached,
  onInvalidate,
  queryKey,
  readCached,
  writeCached,
  type CachedValue,
  type QueryId,
} from './queryCache';

export type AsyncState<T> =
  | { status: 'loading' }
  /**
   * `stale`: the last good value, shown because a reload failed (e.g. offline). `loadedAt`: when
   * the value came from the club service (ms), earlier than now while a cached one shows.
   * `refreshing`: a load is under way behind the value shown (a cached or earlier value), so
   * what shows may still change: the page marks it aria-busy (`Loadable`). `problem`: why the
   * reload behind a stale value failed, when it was not for lack of a connection.
   */
  | {
      status: 'ready';
      value: T;
      stale?: boolean;
      problem?: string;
      loadedAt?: number;
      refreshing?: true;
    }
  | { status: 'error'; message: string }
  /** The person runs no club yet: not an error, the page asks them to create one. */
  | { status: 'noClub' }
  /** The club API refused the selected club (403) and the account has no other: not an error. */
  | { status: 'noAccess' };

/**
 * The state plus `reload()`, which runs `load()` again (Try again, Check again), and `change()`,
 * which applies a change that went through to what is shown (and cached) at once, then reloads:
 * until the reload answers, the page shows the change, never what was cached before it.
 */
export type AsyncResult<T> = AsyncState<T> & {
  reload: () => void;
  change: (apply: (value: T) => T) => void;
};

export interface AsyncOptions {
  /**
   * What loads, as a sentence names it ("the roster", "your club"): a failure says so, and why
   * (loadFailedMessage).
   */
  what?: string;
  /** Keep showing the last loaded value (marked stale) when a reload fails like this. */
  keepLastOn?: (error: unknown) => boolean;
  /**
   * The query's name in the admin's cache (`queryCache`), including whatever else it depends on
   * (a season): the page opens on what it last loaded for the signed-in account, at once, and
   * loads afresh behind it (stale-while-revalidate), and again whenever a change invalidates it
   * (invalidateQueries). Without a signed-in account, not cached.
   */
  cache?: QueryId;
  /**
   * The cached value is the account's, not one club's (the club switcher's list): kept across a
   * switch. Otherwise each club keeps its own (clubCacheScope).
   */
  accountWide?: boolean;
}

/** The club service could not be reached: keep what was loaded rather than an error. */
export const isOffline = isNetworkError;

/**
 * True while what a query shows may still change: its first load, or a load behind a cached or
 * earlier value. Whatever shows the query's data marks itself aria-busy while this holds.
 */
export const isLoading = (state: AsyncState<unknown>): boolean =>
  state.status === 'loading' || (state.status === 'ready' && state.refreshing === true);

const ready = <T>(
  kept: CachedValue<T>,
  flags: { stale?: true; problem?: string; refreshing?: true } = {},
): AsyncState<T> => ({
  status: 'ready',
  value: kept.value,
  loadedAt: kept.at,
  ...flags,
});

/**
 * Loads `load()` once per `deps` change or reload(); ignores results that arrive after unmount.
 * With `cache`, what was last loaded shows at once (from the cache) while it loads again.
 */
export function useAsync<T>(
  load: () => Promise<T>,
  deps: readonly unknown[],
  options: AsyncOptions = {},
): AsyncResult<T> {
  const userId = useSignedInUser()?.userId;
  const key = options.cache && userId ? queryKey(userId, options.cache, options.accountWide) : null;
  const cached = () => (key ? readCached<T>(key) : undefined);
  const last = useRef<CachedValue<T> | null>(null);
  const [state, setState] = useState<AsyncState<T>>(() => {
    last.current = cached() ?? null;
    return last.current ? ready(last.current, { refreshing: true }) : { status: 'loading' };
  });
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const change = useCallback(
    (apply: (value: T) => T) => {
      if (last.current) {
        const value = apply(last.current.value);
        last.current = key ? writeCached(key, value) : { value, at: Date.now() };
      }
      reload();
    },
    [key, reload],
  );
  // A change elsewhere touched this query (the API's MUTATION_TOUCHES): load it again.
  const query = options.cache;
  useEffect(() => (query ? onInvalidate(query, reload) : undefined), [query, reload]);
  // Re-runs only when a dependency changes or on reload() (the deps array is the caller's contract).
  useEffect(() => {
    let live = true;
    // What this query last loaded, else the last value: on screen while it loads rather than
    // "Loading", marked as refreshing until the load answers.
    last.current = cached() ?? last.current;
    setState(last.current ? ready(last.current, { refreshing: true }) : { status: 'loading' });
    load().then(
      (value) => {
        if (!live) return;
        last.current = key ? writeCached(key, value) : { value, at: Date.now() };
        setState(ready(last.current));
      },
      (error: unknown) => {
        if (!live) return;
        if (error instanceof NoClubError) {
          if (key) forgetCached(key);
          setState({ status: 'noClub' });
        } else if (error instanceof NoClubAccessError) {
          if (key) forgetCached(key);
          setState({ status: 'noAccess' });
        } else if (last.current && options.keepLastOn?.(error)) {
          const problem = isOffline(error)
            ? {}
            : { problem: loadFailedMessage(options.what ?? 'this', error) };
          setState(ready(last.current, { stale: true, ...problem }));
        } else {
          setState({ status: 'error', message: loadFailedMessage(options.what ?? 'this', error) });
        }
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller's deps say when to load again; load, options and cached are new each render
  }, [...deps, key, attempt]);
  return { ...state, reload, change };
}
