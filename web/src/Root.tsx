import { CHECKOUT_RETURN_PATHS } from '@huntclub/shared/app';
import { lazy, Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { isAdminPath, trimPath } from './adminPath';
import type { WebClubServices } from './cloud';
import { Loading } from './components/Loading';
import { endFirstPaint } from './components/firstPaint';
import { DEMO_PARAM, UI_KIT_HASH } from './kit/routes';
import { PublicShell } from './shell/PublicShell';
import { ShellSkeleton } from './shell/ShellSkeleton';
import { hasKeptSession } from './tokenStore';

// Each entry path loads only its own code: the Checkout pages don't pull in the admin,
// and the admin doesn't pull in the mesh codec until an invite is made.

/**
 * The admin once its code and the club clients (cloud.ts, loading beside the first render) have
 * both loaded: only the admin waits for the clients, behind its own placeholder, so their
 * response schemas (zod) never hold the first render.
 */
const adminOf = (services: Promise<WebClubServices>) =>
  lazy(() =>
    Promise.all([import('./App'), services]).then(([{ App }, clubServices]) => ({
      default: () => <App {...clubServices} />,
    })),
  );
const NotFound = lazy(() => import('./pages/NotFound').then((m) => ({ default: m.NotFound })));
const CheckoutReturn = lazy(() =>
  import('./pages/CheckoutReturn').then((m) => ({ default: m.CheckoutReturn })),
);

/**
 * The UI kit (/app/#/_kit/ui): every primitive in every state, for development and review.
 * Only `vite dev` and `npm run build:kit` (mode "kit") include it; a production build drops
 * this branch and never emits the kit's code.
 */
const KIT_ENABLED = import.meta.env.DEV || import.meta.env.MODE === 'kit';
const UiKit = KIT_ENABLED
  ? lazy(() => import('./kit/UiKit').then((m) => ({ default: m.UiKit })))
  : null;
const Demo = KIT_ENABLED
  ? lazy(() => import('./demo/Demo').then((m) => ({ default: m.Demo })))
  : null;

/**
 * The page's real paths (WEB_PAGE_PATHS) need no sign-in; ADMIN_PATH (/app/) is the club
 * admin, with hash routes. The public site owns every other path; one that still lands
 * here gets Page not found.
 */
export function Root(props: {
  /** The club clients, for the admin (adminOf). */
  services: Promise<WebClubServices>;
  location: Pick<Location, 'pathname' | 'href'> & { hash?: string };
}) {
  const { location, services } = props;
  const Admin = useMemo(() => adminOf(services), [services]);
  // React has drawn over index.html's first paint: its attributes come off <html>.
  useEffect(() => endFirstPaint(), []);
  const path = trimPath(location.pathname);
  if (UiKit && isAdminPath(path) && location.hash === UI_KIT_HASH)
    return (
      <Suspense fallback={<Loading padded />}>
        <UiKit />
      </Suspense>
    );
  const demo = new URL(location.href).searchParams.get(DEMO_PARAM);
  if (Demo && isAdminPath(path) && demo !== null)
    return (
      <Suspense fallback={<Loading padded />}>
        <Demo scenario={demo} />
      </Suspense>
    );
  if (path === CHECKOUT_RETURN_PATHS.success)
    return (
      <Page>
        <CheckoutReturn outcome="done" />
      </Page>
    );
  if (path === CHECKOUT_RETURN_PATHS.cancel)
    return (
      <Page>
        <CheckoutReturn outcome="cancel" />
      </Page>
    );
  if (!isAdminPath(path))
    return (
      <Page>
        <NotFound signedIn={false} />
      </Page>
    );
  // The app's code loading: a kept session gets the shell's frame and the page's placeholder.
  return (
    <Suspense fallback={hasKeptSession() ? <ShellSkeleton /> : <Loading padded />}>
      <Admin />
    </Suspense>
  );
}

function Page(props: { children: ReactNode }) {
  return (
    <Suspense fallback={<Loading padded />}>
      <PublicShell>{props.children}</PublicShell>
    </Suspense>
  );
}
