// @vitest-environment jsdom
// Link previews (launch order B3, the rename note's item 4): every page, /join included, carries
// the whole Open Graph set a pasted link needs in iMessage, Facebook and Slack (title,
// description, a 1200 x 630 card at an absolute https URL, the site name), names the app by its
// name, and the invite page's preview carries nothing from an invite: no key, no token, no club.
// The cards themselves are drawn and sized in og.test.ts.
import { APP_NAME, FORMER_APP_NAME } from '@huntclub/shared/app';
import { renderJoin } from '../render';
import { JOIN_PAGE, OG_CARDS, OG_IMAGE, OG_LOCALE, ogImagePath } from '../routes';
import { assets, domOf, JOIN_SCRIPT } from './fixtures';
import { one, PAGES, previewTags } from './previews';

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
