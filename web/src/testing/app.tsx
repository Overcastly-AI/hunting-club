// Rendering the admin in tests: signed in already (a kept session restores), on a given page.
import { ClubSession, memoryTokenStore, type ClubApiClient } from '@huntclub/shared';
import { render, screen, waitFor } from '@testing-library/react';
import { BUILD_VERSION_URL } from '@huntclub/shared/app';
import { adminApi } from '../api/admin';
import { forgetClubReads } from '../api/clubReads';
import { App } from '../App';
import type { WebClubServices } from '../cloud';
import { fakeClubClient, fakeCognitoAuth, fakeTokens, sampleData } from './fakeClubApi';
import { ADMIN_NAV_LABEL } from '../shell/shellNav';
import { signIn } from './shell';

/** Follows a hash link, as the browser does (its event says where from and to). */
export function go(hash: string) {
  const oldURL = window.location.href;
  window.location.hash = hash;
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: window.location.href }));
}

/**
 * Opens the page at `hash`, as a fresh tab does: the URL is replaced with no hashchange, so no
 * event from the route the last test left fires into the app this test renders.
 */
export function openAt(hash: string) {
  history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
}

/**
 * Time passes past CLUB_READS_KEPT_MS: what the club service answered is no longer kept, so the
 * next page asks it again (a test that changes the club's data meanwhile, as another admin would).
 */
export const afterKeptReads = forgetClubReads;

/** What the page itself fetched: every URL but the admin's build check on boot (/app/version.json). */
export const pageFetches = (urls: readonly string[]) =>
  urls.filter((url) => url !== BUILD_VERSION_URL);

/** What a page marks while it is still loading: its placeholder, or content loading again behind. */
export const BUSY = '[aria-busy="true"]';

/**
 * Resolves once the page's heading shows. It takes focus when it mounts: wait for it before
 * opening a menu, or the heading's focus closes the menu.
 */
export const pageShown = () => screen.findByRole('heading', { level: 1 });

/** Resolves once nothing on the page is still loading (nothing is aria-busy). */
export const settled = () => waitFor(() => expect(document.querySelector(BUSY)).toBeNull());

/**
 * The admin over `data`, already signed in, opened at `hash`; resolves once the page shows and
 * has loaded what it lists (nothing on it is aria-busy: My club's stands, zones and properties,
 * a page's Loading, content loading again behind a cached value). Pass `client` to watch its calls from the first one.
 */
export async function renderSignedIn(
  data = sampleData(),
  hash = '',
  client = fakeClubClient(data),
) {
  openAt(hash);
  const auth = fakeCognitoAuth();
  const session = new ClubSession(auth, memoryTokenStore(fakeTokens()));
  const view = render(<App session={session} api={adminApi(client, session)} />);
  await screen.findByRole('navigation', { name: ADMIN_NAV_LABEL });
  await pageShown();
  await settled();
  return { ...view, auth, session, client };
}

/**
 * What `get` finds, once it shows loaded: nothing around it is aria-busy, so it is the club
 * service's answer, not a cached or earlier value a load is about to replace.
 */
export function findLoaded<E extends Element>(get: () => E): Promise<E> {
  return waitFor(() => {
    const found = get();
    expect(found.closest(BUSY)).toBeNull();
    return found;
  });
}

/** Signed-out services over a fake club client, so a test can make one call fail. */
export function servicesFor(client: ClubApiClient): WebClubServices {
  return {
    session: new ClubSession(fakeCognitoAuth(), memoryTokenStore()),
    api: adminApi(client),
  };
}

/** The admin signed out (no kept session), over `data` or the given services, at the app's root. */
export function renderApp(
  data = sampleData(),
  services: WebClubServices = servicesFor(fakeClubClient(data)),
) {
  openAt('');
  return render(<App {...services} />);
}

/** The admin over `data` (or `services`), signed in from the sign-in screen, then gone to `hash`. */
export async function signInAt(hash: string, data = sampleData(), services?: WebClubServices) {
  const view = renderApp(data, services);
  await signIn();
  go(hash);
  return view;
}
