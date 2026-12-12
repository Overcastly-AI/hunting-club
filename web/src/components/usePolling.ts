import { useEffect, useRef } from 'react';

/**
 * Checking again for work the cloud does in the background (a map pack being built, up to
 * MAP_PACK_BUILD.timeoutSeconds): soon at first, then less often, never more than once a minute
 * apart. A tab coming back into focus checks at once.
 */
export const POLL = {
  firstMs: 5_000,
  maxMs: 60_000,
  /** Focus and visibilitychange arrive together on return: one check within this gap. */
  focusGapMs: 1_000,
} as const;

/** The wait before check number `attempt` (from 0): doubling from the first, up to the cap. */
export const pollDelay = (attempt: number) =>
  Math.min(POLL.firstMs * 2 ** Math.min(attempt, 30), POLL.maxMs);

/** The latest `fn`, for timers and listeners set up once. */
function useLatest<T>(fn: T) {
  const latest = useRef(fn);
  latest.current = fn;
  return latest;
}

/**
 * Calls `refresh` on the `pollDelay` schedule while `active`, starting over each time it turns
 * on. A hidden tab skips its checks (`useRefreshOnFocus` checks when it is back).
 */
export function usePollWhile(active: boolean, refresh: () => void) {
  const latest = useLatest(refresh);
  useEffect(() => {
    if (!active) return;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        if (!document.hidden) latest.current();
        attempt += 1;
        next();
      }, pollDelay(attempt));
    };
    next();
    return () => clearTimeout(timer);
  }, [active, latest]);
}

/** Calls `refresh` when the tab comes back into focus (once, though the browser says it twice). */
export function useRefreshOnFocus(refresh: () => void) {
  const latest = useLatest(refresh);
  useEffect(() => {
    let last = -Infinity;
    const onReturn = () => {
      if (document.hidden) return;
      const now = Date.now();
      if (now - last < POLL.focusGapMs) return;
      last = now;
      latest.current();
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [latest]);
}
