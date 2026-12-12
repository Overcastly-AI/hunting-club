import { ACCOUNT_DELETION, ADMIN_PATH, type SignedInUser } from '@huntclub/shared';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { bundleBuildId, newerBuildIsLive } from './buildVersion';
import { invalidating } from './api/invalidating';
import type { WebClubServices } from './cloud';
import { Loading } from './components/Loading';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { cn } from '@huntclub/ui/lib/utils';
import { TriangleAlert } from 'lucide-react';
import { ToastProvider } from './components/Toasts';
import { PAGE_COLUMN } from './shell/layout';
import { SignIn } from './pages/SignIn';
import { NOT_FOUND_TITLE, NotFound } from './pages/NotFound';
import { Shell } from './shell/Shell';
import { ShellSkeleton } from './shell/ShellSkeleton';
import { hasKeptSession } from './tokenStore';
import { bleeds, currentPath, HOME_PATH, PAGES, type PagePath } from './shell/routes';
import { ADMIN_TITLE, useDocumentTitle } from './title';
import { SignedInUserContext, signOutAndForget } from './signedInUser';

const SIGN_IN_TITLE = 'Sign in';

/** Shown when part of the club cloud is not set up yet. */
const NOT_READY = 'The club service is not available yet. Check back soon.';

/** Shown on the sign-in screen when a kept session could not be refreshed. */
export const SESSION_EXPIRED = 'Your session expired. Sign in again.';

/**
 * - restoring: a refresh token was kept (browser storage); refreshing it first.
 * - signedOut: show sign-in (with `expired` only when a kept session had expired and was
 *   refused on load; a fresh visitor and a deliberate sign-out never see it; `deleted` right
 *   after Delete account, which says it is done).
 * - signedIn: `email` is undefined when the token does not say who it is.
 */
type Auth =
  | { kind: 'restoring' }
  | { kind: 'signedOut'; expired: boolean; deleted?: boolean }
  | { kind: 'signedIn'; user: SignedInUser | undefined };

/** What the sign-in screen says first: the account was just deleted, or a kept session expired. */
function signInNotice(auth: Auth): string | undefined {
  if (auth.kind !== 'signedOut') return undefined;
  if (auth.deleted) return ACCOUNT_DELETION.done;
  return auth.expired ? SESSION_EXPIRED : undefined;
}

export function App(props: WebClubServices) {
  const { session } = props;
  // Every change made through it invalidates the cached queries it touches (MUTATION_TOUCHES).
  const api = useMemo(() => props.api && invalidating(props.api), [props.api]);
  const [auth, setAuth] = useState<Auth>({ kind: 'restoring' });
  // The route asked for (deep link or reload). Sign-in never changes it, so the admin
  // lands on that page once signed in.
  const [path, setPath] = useState<PagePath | null>(currentPath);

  useEffect(() => {
    const onHash = () => {
      setPath(currentPath());
      // Reload into the new build (same hash route) so an old tab never shows an old page.
      void newerBuildIsLive(bundleBuildId()).then((stale) => stale && window.location.reload());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!session) return;
    let live = true;
    void (async () => {
      // A fresh visitor (nothing kept) gets plain sign-in, whatever route they asked for.
      let next: Auth = { kind: 'signedOut', expired: false };
      if (await session.isSignedIn()) {
        // "Expired" only when the kept session really expired: the refresh was refused and the
        // session forgot it. A refresh that failed for another reason (no connection) keeps it.
        next = (await session.refresh())
          ? { kind: 'signedIn', user: await session.user() }
          : { kind: 'signedOut', expired: !(await session.isSignedIn()) };
      }
      // Only the first answer counts: a sign-in or sign-out meanwhile wins.
      if (live) setAuth((current) => (current.kind === 'restoring' ? next : current));
    })();
    return () => {
      live = false;
    };
  }, [session]);

  const notReady = !session || (auth.kind === 'signedIn' && !api);
  const page = PAGES.find((p) => p.path === path);
  useDocumentTitle(
    ...(notReady || auth.kind === 'restoring'
      ? []
      : auth.kind === 'signedIn'
        ? [page?.label ?? NOT_FOUND_TITLE, ADMIN_TITLE]
        : [SIGN_IN_TITLE]),
  );

  if (notReady) {
    return (
      <main className={cn(PAGE_COLUMN, 'pt-6')}>
        <Alert variant="warning">
          <TriangleAlert aria-hidden />
          <AlertDescription>{NOT_READY}</AlertDescription>
        </Alert>
      </main>
    );
  }

  if (auth.kind === 'restoring') {
    // A kept session will most likely land in the shell: its frame, with the page's placeholder.
    return hasKeptSession() ? (
      <ShellSkeleton />
    ) : (
      <main className={PAGE_COLUMN}>
        <Loading />
      </main>
    );
  }

  if (auth.kind === 'signedOut' || !api) {
    return (
      <main id="main">
        <SignIn
          session={session}
          notice={signInNotice(auth)}
          onSignedIn={() => void session.user().then((user) => setAuth({ kind: 'signedIn', user }))}
        />
      </main>
    );
  }

  // Back to /app/ with no hash (the next sign-in starts on the first page), then revoke the
  // refresh token and forget everything kept for this account (signOutAndForget). Never
  // "session expired": this was asked for.
  const signOut = (deleted = false) => {
    window.history.replaceState(null, '', ADMIN_PATH);
    setPath(HOME_PATH);
    setAuth({ kind: 'signedOut', expired: false, deleted });
    void signOutAndForget(session, api);
  };

  return (
    // Toasts outlive the view that raised them (an editor closes once its save went through).
    <ToastProvider>
      {/* Around the shell too: its club block reads the same account's cached data. */}
      <SignedInUserContext.Provider value={auth.user}>
        <Shell
          api={api}
          user={auth.user}
          path={page ? page.path : null}
          onSignOut={() => signOut()}
          // The account is gone: the same sign-out (its refresh token can no longer be revoked,
          // which is no error), and the sign-in screen says it is done.
          onAccountDeleted={() => signOut(true)}
        >
          {/* Keyed by page: each page mounts fresh, and its heading takes focus. */}
          {/* A page's code loading: its own placeholder, header and all (a map page's edge to
              edge; another with no column around it takes one). */}
          <Suspense
            key={page?.path ?? ''}
            fallback={<Loading layout={page?.skeleton} heading padded={bleeds(page)} />}
          >
            {page ? page.render(api) : <NotFound signedIn />}
          </Suspense>
        </Shell>
      </SignedInUserContext.Provider>
    </ToastProvider>
  );
}
