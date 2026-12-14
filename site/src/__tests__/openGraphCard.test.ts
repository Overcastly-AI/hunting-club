// @vitest-environment jsdom
// The preview of each page points at the page itself and shows its own 1200 x 630 card. The tags:
// openGraph.test.ts.
import { SHARE_REF_PARAM } from '@huntclub/shared/shareLinks';
import { canonicalUrl, OG_CARDS, OG_IMAGE, ogImagePath, SITE_ORIGIN } from '../routes';
import { one, PAGES, previewTags } from './previews';

describe.each(PAGES)('the preview of $path', (page) => {
  const tags = previewTags(page.html);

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
