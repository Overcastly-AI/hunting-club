// The admin's one cache of club data (components/queryCache.ts, through useAsync): a page opens
// on what it last loaded and loads again behind it (stale-while-revalidate), per account and club,
// in the tab's session storage; a change invalidates the queries it touches (api/invalidating.ts).
import type { ClubSession } from '@huntclub/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { adminApi } from '../api/admin';
import { writeClubChoice } from '../api/clubChoiceStore';
import { invalidating, MUTATION_TOUCHES } from '../api/invalidating';
import {
  invalidateQueries,
  onInvalidate,
  QUERIES,
  QUERY_CACHE_PREFIX,
  queryKey,
  readCached,
  writeCached,
} from '../components/queryCache';
import { isLoading, useAsync } from '../components/useAsync';
import { SignedInUserContext, signOutAndForget } from '../signedInUser';
import { fakeClubClient } from '../testing/fakeClubApi';

const ME = { userId: 'user-1', email: 'me@example.com' };
const signedIn =
  (user: typeof ME | undefined = ME) =>
  ({ children }: { children: ReactNode }) => (
    <SignedInUserContext.Provider value={user}>{children}</SignedInUserContext.Provider>
  );
/** A load the test answers itself. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('the cache of club data (useAsync cache, stale-while-revalidate): stale-while-revalidate', () => {
  it('shows what the query last loaded at once, then the fresh value', async () => {
    const first = renderHook(
      () => useAsync(() => Promise.resolve('Big Oak'), [], { cache: QUERIES.members }),
      {
        wrapper: signedIn(),
      },
    );
    await waitFor(() => expect(first.result.current.status).toBe('ready'));
    first.unmount();

    const fresh = deferred<string>();
    const again = renderHook(() => useAsync(() => fresh.promise, [], { cache: QUERIES.members }), {
      wrapper: signedIn(),
    });
    // Before the club service answers: the cached value, with the time it was loaded, still
    // loading behind it.
    expect(again.result.current).toMatchObject({ status: 'ready', value: 'Big Oak' });
    expect(isLoading(again.result.current)).toBe(true);
    const cachedAt = (again.result.current as { loadedAt: number }).loadedAt;
    expect(cachedAt).toBeLessThanOrEqual(Date.now());
    await act(async () => fresh.resolve('Big Oak Double'));
    expect(again.result.current).toMatchObject({ status: 'ready', value: 'Big Oak Double' });
    expect(isLoading(again.result.current)).toBe(false);
  });

  it('keeps it in the tab’s session storage, so a reload opens on it too', () => {
    writeCached(queryKey(ME.userId, QUERIES.members), ['Big Oak'], 1000);
    expect(
      JSON.parse(sessionStorage.getItem(`${QUERY_CACHE_PREFIX}${ME.userId}:members`)!),
    ).toEqual({
      value: ['Big Oak'],
      at: 1000,
    });
    // A value only in storage (a reloaded tab's memory is empty) is read back.
    sessionStorage.setItem(
      `${QUERY_CACHE_PREFIX}${ME.userId}:places`,
      JSON.stringify({ value: 'Creek Stand', at: 2000 }),
    );
    const { result } = renderHook(
      () => useAsync(() => new Promise(() => {}), [], { cache: QUERIES.places }),
      {
        wrapper: signedIn(),
      },
    );
    expect(result.current).toMatchObject({ status: 'ready', value: 'Creek Stand', loadedAt: 2000 });
  });
});

describe('the cache of club data (useAsync cache, stale-while-revalidate): per account and club', () => {
  it('never shows one account’s data to another, or to no one', () => {
    writeCached(queryKey(ME.userId, QUERIES.members), 'Big Oak');
    const other = renderHook(
      () => useAsync(() => new Promise(() => {}), [], { cache: QUERIES.members }),
      {
        wrapper: signedIn({ userId: 'user-2', email: 'pat@example.com' }),
      },
    );
    expect(other.result.current.status).toBe('loading');
    const nobody = renderHook(() =>
      useAsync(() => new Promise(() => {}), [], { cache: QUERIES.members }),
    );
    expect(nobody.result.current.status).toBe('loading');
  });

  it('is forgotten on sign-out', async () => {
    writeCached(queryKey(ME.userId, QUERIES.members), 'Big Oak');
    const session = { signOut: vi.fn(async () => {}) } as unknown as ClubSession;
    await signOutAndForget(session, undefined);
    expect(readCached(queryKey(ME.userId, QUERIES.members))).toBeUndefined();
    expect(sessionStorage.getItem(`${QUERY_CACHE_PREFIX}${ME.userId}:members`)).toBeNull();
  });

  it('keeps what loaded under the club it came from, after the load fell back to another', async () => {
    // The club chosen here refused this account, so the load answered for its own club.
    writeClubChoice({ userId: ME.userId, clubId: 'club-left' });
    const refusedKey = queryKey(ME.userId, QUERIES.members);
    const answer = deferred<string>();
    const { result } = renderHook(
      () => useAsync(() => answer.promise, [], { cache: QUERIES.members }),
      {
        wrapper: signedIn(),
      },
    );
    await act(async () => {
      writeClubChoice(null); // dropped while the load was under way (ClubChoice.onClub)
      answer.resolve('Cedar roster');
    });
    expect(result.current).toMatchObject({ value: 'Cedar roster' });
    expect(readCached(refusedKey)).toBeUndefined();
    expect(readCached(queryKey(ME.userId, QUERIES.members))?.value).toBe('Cedar roster');
  });
});

describe('the cache of club data (useAsync cache, stale-while-revalidate): invalidation', () => {
  it('is not used without a cache name: the page loads as before', () => {
    writeCached(queryKey(ME.userId, QUERIES.members), 'Big Oak');
    const { result } = renderHook(() => useAsync(() => new Promise(() => {}), []), {
      wrapper: signedIn(),
    });
    expect(result.current.status).toBe('loading');
  });

  it('loads a query on screen again when a change invalidates it, showing its value meanwhile', async () => {
    let loads = 0;
    const answers = [deferred<string>(), deferred<string>()];
    const { result } = renderHook(
      () => useAsync(() => answers[loads++]!.promise, [], { cache: QUERIES.members }),
      { wrapper: signedIn() },
    );
    await act(async () => answers[0]!.resolve('Pat'));
    expect(result.current).toMatchObject({ status: 'ready', value: 'Pat' });
    act(() => invalidateQueries([QUERIES.places])); // not this query
    expect(loads).toBe(1);
    act(() => invalidateQueries([QUERIES.members]));
    expect(loads).toBe(2);
    expect(result.current).toMatchObject({ status: 'ready', value: 'Pat' });
    expect(isLoading(result.current)).toBe(true);
    await act(async () => answers[1]!.resolve('Pat Lee'));
    expect(result.current).toMatchObject({ status: 'ready', value: 'Pat Lee' });
    expect(isLoading(result.current)).toBe(false);
  });

  it('invalidates every season of a query by its name, and nothing once it has closed', async () => {
    const load = vi.fn(() => Promise.resolve(['Doe']));
    const season = renderHook(() => useAsync(load, [], { cache: `${QUERIES.harvests}:2026` }), {
      wrapper: signedIn(),
    });
    await waitFor(() => expect(season.result.current.status).toBe('ready'));
    await act(async () => invalidateQueries([QUERIES.harvests]));
    expect(load).toHaveBeenCalledTimes(2);
    season.unmount();
    act(() => invalidateQueries([QUERIES.harvests]));
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('a change invalidates the queries it touches (invalidating, MUTATION_TOUCHES)', () => {
  const touched = () => {
    const heard: string[] = [];
    const off = Object.values(QUERIES).map((name) => onInvalidate(name, () => heard.push(name)));
    return { heard, off: () => off.forEach((stop) => stop()) };
  };

  it('after a change goes through: the queries the table names for it, once each', async () => {
    const api = invalidating(adminApi(fakeClubClient()));
    const { heard, off } = touched();
    await api.updateClub({ name: 'Big Oak Hunt Club' });
    expect(heard.sort()).toEqual([...MUTATION_TOUCHES.updateClub].sort());
    heard.length = 0;
    await api.listMembers(); // a read touches nothing
    expect(heard).toEqual([]);
    off();
  });

  it('not when the change is refused, and wrapping twice is wrapping once', async () => {
    const plain = adminApi(fakeClubClient());
    const api = invalidating(invalidating(plain));
    expect(invalidating(api)).toBe(api);
    const { heard, off } = touched();
    await expect(api.deleteStand('no-such-stand')).rejects.toThrow();
    expect(heard).toEqual([]);
    const [stand] = await api.listStands();
    await api.deleteStand(stand!.id);
    expect(heard.sort()).toEqual([...MUTATION_TOUCHES.deleteStand].sort());
    // A method reads as the same function each time (stable in a hook's dependencies).
    expect(api.listStands).toBe(api.listStands);
    expect(api.currentClubId()).toBe(plain.currentClubId());
    off();
  });

  it('names only changes the club API has, each touching a cached query', () => {
    for (const names of Object.values(MUTATION_TOUCHES))
      for (const name of names) expect(Object.values(QUERIES)).toContain(name);
  });
});
