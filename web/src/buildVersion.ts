import { BUILD_VERSION_URL } from '@huntclub/shared/app';

/*
 * A tab opened before a deploy keeps running the old bundle, and the old lazy
 * page chunks stay on the CDN, so in-app navigation can show an old page
 * until a reload. Each build writes its id to BUILD_VERSION_FILE (served
 * no-cache) and into the bundle. The page compares them on boot, every
 * BUILD_CHECK_MS and when the tab comes back into view (watchForNewerBuild),
 * never on each page; once a newer build is live, the next page opened
 * reloads into it.
 */

/** How often an open tab checks for a newer build: half an hour. */
export const BUILD_CHECK_MS = 30 * 60_000;

/** Name of the bundle constant the build-version Vite plugin defines. */
export const BUILD_ID_GLOBAL = '__HUNTCLUB_BUILD_ID__';

declare const __HUNTCLUB_BUILD_ID__: string | undefined;

/** This bundle's build id (undefined outside a Vite build). */
export function bundleBuildId(): string | undefined {
  return typeof __HUNTCLUB_BUILD_ID__ === 'string' ? __HUNTCLUB_BUILD_ID__ : undefined;
}

/**
 * True when the server has a different build from this bundle. Any failure
 * (offline, dev server without the file, bad JSON) counts as not stale.
 */
export async function newerBuildIsLive(
  current: string | undefined,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  if (!current) return false;
  try {
    const res = await fetchFn(BUILD_VERSION_URL, { cache: 'no-store' });
    if (!res.ok) return false;
    const body: unknown = await res.json();
    const id = (body as { buildId?: unknown } | null)?.buildId;
    return typeof id === 'string' && id !== current;
  } catch {
    return false;
  }
}

/**
 * Checks for a newer build now, every BUILD_CHECK_MS and whenever the tab comes back into view;
 * calls `onNewer` once one is live, and stops checking. Returns the function that stops it.
 */
export function watchForNewerBuild(
  onNewer: () => void,
  current: string | undefined = bundleBuildId(),
  fetchFn: typeof fetch = fetch,
): () => void {
  let stopped = false;
  const check = () =>
    void newerBuildIsLive(current, fetchFn).then((newer) => {
      if (!newer || stopped) return;
      stop();
      onNewer();
    });
  const onVisible = () => {
    if (!document.hidden) check();
  };
  const timer = setInterval(check, BUILD_CHECK_MS);
  document.addEventListener('visibilitychange', onVisible);
  function stop() {
    stopped = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  }
  check();
  return stop;
}
