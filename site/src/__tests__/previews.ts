// The link preview tests' pages: every page and /join rendered, and their Open Graph tags.
import { renderJoin, renderPage } from '../render';
import { JOIN_PAGE, ROUTES } from '../routes';
import { assets, domOf, JOIN_SCRIPT } from './fixtures';

/** Every page with a preview: each registered page, then the invite page. */
export const PAGES = [
  ...ROUTES.map((r) => ({
    path: r.path,
    title: r.title,
    ogTitle: r.title,
    description: r.description,
    html: renderPage(r.path, assets),
  })),
  {
    path: JOIN_PAGE.path,
    title: JOIN_PAGE.title,
    ogTitle: JOIN_PAGE.ogHeadline,
    description: JOIN_PAGE.description,
    html: renderJoin(assets, JOIN_SCRIPT),
  },
];

/** The page's preview tags: each `og:` property and `twitter:` name with its content. */
export function previewTags(html: string): Map<string, string[]> {
  const tags = new Map<string, string[]>();
  for (const meta of domOf(html).head.querySelectorAll('meta')) {
    const key = meta.getAttribute('property') ?? meta.getAttribute('name') ?? '';
    if (!/^(og|twitter):/.test(key)) continue;
    tags.set(key, [...(tags.get(key) ?? []), meta.getAttribute('content') ?? '']);
  }
  return tags;
}

/** One tag's one value (a tag given twice fails). */
export function one(tags: Map<string, string[]>, key: string): string {
  const values = tags.get(key) ?? [];
  expect(values, key).toHaveLength(1);
  return values[0]!;
}
