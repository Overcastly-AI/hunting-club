// The prerendered pages the page tests read (every route, and the 404), and the text and classes
// they check.
import { renderJoin, renderNotFound, renderPage } from '../render';
import { JOIN_PAGE, PAGE_PATHS, ROUTES } from '../routes';
import { assets, domOf, JOIN_SCRIPT } from './fixtures';

/** Every registered page, rendered with the test assets. */
export const pages = ROUTES.map((r) => ({ route: r, html: renderPage(r.path, assets) }));

/** The 404 page. */
export const notFound = renderNotFound(assets);

/** Every HTML file the site builds: the registered pages, 404.html and the /join page. */
export const allPages = [
  ...pages.map((p) => ({ name: p.route.path, html: p.html })),
  { name: '404.html', html: notFound },
  { name: JOIN_PAGE.file, html: renderJoin(assets, JOIN_SCRIPT) },
];

/** A registered page's HTML, by its path. */
export const page = (path: string) => pages.find((p) => p.route.path === path)!.html;

/** The home page's HTML, and as a DOM. */
export const homeHtml = page('/');
export const homeDoc = domOf(homeHtml);

/** The clubs page as a DOM, and its main element. */
export const clubsDoc = domOf(page(PAGE_PATHS.clubs));
export const clubsMain = clubsDoc.querySelector('main')!;

/** How many times `pattern` (global) matches in `html`. */
export const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length;

/** Visible text only (no tags or inline data). */
export const textOf = (html: string) =>
  html
    .replace(/<(style|script)[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

/** The text a visitor reads (no hidden states, no closed menu). */
export const bodyText = (html: string) => {
  const doc = domOf(html);
  for (const el of doc.querySelectorAll('[hidden], dialog')) el.remove();
  return doc.body.textContent ?? '';
};

/** An element's classes. */
export const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/);
