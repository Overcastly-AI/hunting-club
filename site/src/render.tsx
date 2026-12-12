import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { PAGE_CONTENT } from './pages';
import { Join } from './pages/Join';
import { NotFound } from './pages/NotFound';
import { JOIN_PAGE, NOT_FOUND_PAGE, ogImagePath, ROUTES, type SitePath } from './routes';
import { STRUCTURED_DATA } from './structuredData';
import type { PageAssets, PageMeta } from './Head';
import { Document } from './Shell';

const html = (meta: PageMeta, assets: PageAssets, content: ReactNode) =>
  `<!doctype html>${renderToStaticMarkup(
    <Document meta={meta} assets={assets}>
      {content}
    </Document>,
  )}`;

/** One registered page as a complete static HTML document. */
export function renderPage(path: SitePath, assets: PageAssets): string {
  const route = ROUTES.find((r) => r.path === path);
  if (!route) throw new Error(`No route ${path}`);
  // The home page forwards old admin bookmarks.
  const home = path === '/' ? { blockingScriptSrc: assets.forwardScriptUrl } : {};
  const meta: PageMeta = {
    ...route,
    ogImage: ogImagePath(path),
    ...(STRUCTURED_DATA[path] ? { structuredData: STRUCTURED_DATA[path] } : {}),
    ...home,
  };
  return html(meta, assets, PAGE_CONTENT[path]());
}

/** The branded 404 page (noindex, no canonical). */
export function renderNotFound(assets: PageAssets): string {
  return html(NOT_FOUND_PAGE, assets, <NotFound />);
}

/**
 * The /join invite page, with its self-hosted script: noindex with no canonical, no
 * referrer, and one generic preview ("You're invited to hunt with <app>", its card), the same for
 * every invite: social scrapers never see the fragment, and nothing of an invite is in the head.
 */
export function renderJoin(assets: PageAssets, scriptSrc: string): string {
  const { path, title, description, ogHeadline } = JOIN_PAGE;
  const meta = { path, title, description, scriptSrc, noindex: true, noReferrer: true };
  return html({ ...meta, ogTitle: ogHeadline, ogImage: ogImagePath(path) }, assets, <Join />);
}
