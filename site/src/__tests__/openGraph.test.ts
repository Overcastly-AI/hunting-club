// @vitest-environment jsdom
// Link previews (launch order B3, the rename note's item 4): every page, /join included, carries
// the whole Open Graph set a pasted link needs in iMessage, Facebook and Slack (title,
// description, a 1200 x 630 card at an absolute https URL, the site name), names the app by its
// name, and the invite page's preview carries nothing from an invite: no key, no token, no club.
// The cards themselves are drawn and sized in og.test.ts.
import { APP_NAME, FORMER_APP_NAME } from '@huntclub/shared/app';
import { SHARE_REF_PARAM } from '@huntclub/shared/shareLinks';
import { renderJoin, renderPage } from '../render';
import {
  canonicalUrl,
  JOIN_PAGE,
  OG_CARDS,
  OG_IMAGE,
  OG_LOCALE,
  ogImagePath,
  ROUTES,
  SITE_ORIGIN,
} from '../routes';
import { assets, domOf } from './fixtures';

const JOIN_SCRIPT = '/assets/join-test.js';

/** Every page with a preview: each registered page, then the invite page. */
const PAGES = [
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
function previewTags(html: string): Map<string, string[]> {
  const tags = new Map<string, string[]>();
  for (const meta of domOf(html).head.querySelectorAll('meta')) {
    const key = meta.getAttribute('property') ?? meta.getAttribute('name') ?? '';
    if (!/^(og|twitter):/.test(key)) continue;
    tags.set(key, [...(tags.get(key) ?? []), meta.getAttribute('content') ?? '']);
  }
  return tags;
}

/** One tag's one value (a tag given twice fails). */
function one(tags: Map<string, string[]>, key: string): string {
  const values = tags.get(key) ?? [];
  expect(values, key).toHaveLength(1);
  return values[0]!;
}

describe.each(PAGES)('the preview of $path', (page) => {
  const tags = previewTags(page.html);

  it('has the whole Open Graph set, each tag once', () => {
    expect([...tags.keys()].sort()).toEqual(
      [
        'og:type',
        'og:site_name',
        'og:locale',
        'og:title',
        'og:description',
        'og:url',
        'og:image',
        'og:image:type',
        'og:image:width',
        'og:image:height',
        'og:image:alt',
        'twitter:card',
      ].sort(),
    );
    for (const key of tags.keys()) one(tags, key);
    expect(one(tags, 'og:type')).toBe('website');
    expect(one(tags, 'og:locale')).toBe(OG_LOCALE);
    expect(one(tags, 'twitter:card')).toBe('summary_large_image');
  });

  it('names the app by its name, never the former one', () => {
    expect(one(tags, 'og:site_name')).toBe(APP_NAME);
    expect(one(tags, 'og:title')).toBe(page.ogTitle);
    expect(one(tags, 'og:title')).toContain(APP_NAME);
    for (const [, values] of tags) for (const v of values) expect(v).not.toContain(FORMER_APP_NAME);
  });

  it("says the page's description", () => {
    expect(one(tags, 'og:description')).toBe(page.description);
    const meta = domOf(page.html).head.querySelector('meta[name="description"]');
    expect(meta?.getAttribute('content')).toBe(page.description);
  });

  it('points at the page itself, absolute and with no query or fragment (a shared ?ref= link previews as the page)', () => {
    const url = one(tags, 'og:url');
    expect(url).toBe(canonicalUrl(page.path));
    expect(url.startsWith(`${SITE_ORIGIN}/`)).toBe(true);
    expect(new URL(url).protocol).toBe('https:');
    expect(url).not.toMatch(/[?#]/);
    expect(url).not.toContain(`${SHARE_REF_PARAM}=`);
  });

  it('shows its own 1200 x 630 card, at an absolute https URL the build writes', () => {
    const image = one(tags, 'og:image');
    expect(image).toBe(canonicalUrl(ogImagePath(page.path)));
    expect(new URL(image).protocol).toBe('https:');
    expect(OG_CARDS.map((c) => ogImagePath(c.path))).toContain(new URL(image).pathname);
    expect(one(tags, 'og:image:type')).toBe('image/png');
    expect(one(tags, 'og:image:width')).toBe(String(OG_IMAGE.width));
    expect(one(tags, 'og:image:height')).toBe(String(OG_IMAGE.height));
    expect(one(tags, 'og:image:alt')).toBe(page.ogTitle);
  });
});

describe('the invite page preview', () => {
  const html = renderJoin(assets, JOIN_SCRIPT);
  const head = domOf(html).head;

  it('is one generic invite, the same for every club and party: "You\'re invited to hunt with <app>"', () => {
    expect(JOIN_PAGE.ogHeadline).toBe(`You're invited to hunt with ${APP_NAME}`);
    const card = OG_CARDS.find((c) => c.path === JOIN_PAGE.path)!;
    expect(card.headline).toBe(JOIN_PAGE.ogHeadline);
    expect(ogImagePath(JOIN_PAGE.path)).toBe(`/${OG_IMAGE.dir}/join.png`);
  });

  it('carries nothing from an invite: no fragment, no channel set, no token, no club or party id', () => {
    for (const el of head.querySelectorAll('meta, link')) {
      for (const attr of ['content', 'href']) {
        const value = el.getAttribute(attr) ?? '';
        // Theme colours are #hex; any address carries no fragment.
        if (/^(https?:|\/)/.test(value)) expect(value).not.toContain('#');
        expect(value).not.toMatch(/\b(cs|zcs|invite|party|club|name|policy)=/);
      }
    }
  });

  it('stays out of search results while still previewing when pasted', () => {
    expect(html).toContain('<meta name="robots" content="noindex"/>');
    expect(html).not.toContain('rel="canonical"');
    expect(html).toContain('<meta name="referrer" content="no-referrer"/>');
  });
});
