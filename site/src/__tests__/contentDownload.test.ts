// @vitest-environment jsdom
// The beta, said plainly: what it means on Download with no store links, and iPhone only on every
// page.
import { APP_NAME } from '@huntclub/shared/app';
import { BETA_POINTS, IPHONE_ONLY_LINE } from '../pages/Download';
import { domOf } from './fixtures';
import { PAGE_PATHS, ROUTES } from '../routes';
import { CTAS } from '../links';
import { STRUCTURED_DATA } from '../structuredData';
import { allPages, page, textOf } from './pages';

describe('page content', () => {
  it('says plainly on Download what beta means and offers the beta list, with no store links', () => {
    const html = page(PAGE_PATHS.download);
    const download = textOf(html);
    expect(download).toContain('It is not in the App Store yet');
    expect(download).toContain('What beta means');
    for (const point of BETA_POINTS) expect(download).toContain(point);
    expect(download).not.toContain('Ask on the contact page');
    const dom = domOf(html);
    // The whole form in the page, so no short one in the footer.
    expect(dom.querySelectorAll('main form[data-site-form="waitlist"]')).toHaveLength(1);
    expect(dom.querySelector('footer form')).toBeNull();
    expect(dom.querySelector('main button[type="submit"]')!.getAttribute('data-variant')).toBe(
      'default',
    );
    expect(
      dom.querySelector('main a[href*="apps.apple.com"], main a[href*="play.google"]'),
    ).toBeNull();
    expect(download).toMatch(/Meshtastic radio with GPS/);
  });

  it('says iPhone only: no Android on any page, in any title, meta or JSON-LD, and links the beta', () => {
    // Every built page whole: visible text, hidden states, head, meta, Open Graph and JSON-LD.
    for (const { name, html } of allPages) {
      expect(html.match(/android/i)?.[0], name).toBeUndefined();
    }
    for (const route of ROUTES) {
      expect(`${route.title} ${route.description}`).not.toMatch(/android/i);
    }
    expect(JSON.stringify(Object.values(STRUCTURED_DATA))).not.toMatch(/android/i);
    const download = domOf(page(PAGE_PATHS.download));
    const lede = [...download.querySelectorAll('main p')].find((p) =>
      p.textContent.startsWith(IPHONE_ONLY_LINE),
    )!;
    expect(lede.textContent).toBe(`${IPHONE_ONLY_LINE} ${CTAS.beta.label}.`);
    expect(IPHONE_ONLY_LINE).toBe(`${APP_NAME} is iPhone-only for now.`);
    expect(lede.querySelector('a')!.getAttribute('href')).toBe(CTAS.beta.href);
  });
});
