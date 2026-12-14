// P05 on the public site (launch order B3): a link someone shared. Pasted into iMessage, Facebook
// or Slack it previews as the page's own card (title, description, a 1200 x 630 image at an
// absolute URL), and an invite's preview never carries its key; opened, it is counted with its
// allow-listed tag (`?ref=share`) and nothing else of its query; /join stays a bare count, and its
// links on to the site say which kind of invite sent the visitor. Nothing to click.
//
// The count only runs on the site's own domain, so the test opens the build under that name: the
// browser asks the dev host, and the test answers from the local build (page.route), with the
// site-forms endpoint stubbed (nothing reaches AWS). And axe in both themes, at both widths.
import { APP_NAME } from '@huntclub/shared/app';
import { PAGE_VIEW_PATH } from '@huntclub/shared/siteAnalytics';
import { expect, test, type Page } from '@playwright/test';
import { SITE_FORMS_URL } from '../../site/src/endpoints';
import {
  canonicalUrl,
  JOIN_PAGE,
  OG_IMAGE,
  ogImagePath,
  PAGE_PATHS,
  ROUTES,
  SITE_ORIGIN,
} from '../../site/src/routes';
import { axeViolations } from '../axe';
import { inviteFragment } from '../invites';
import { jobTitle } from '../fixtures';
import { originOf } from '../servers';

/** Serves the local build under the dev host, and keeps the page views the page sends. */
async function onDevHost(page: Page): Promise<unknown[]> {
  await page.route(`${SITE_ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: `${originOf('site')}${url.pathname}${url.search}` });
    await route.fulfill({ response });
  });
  const views: unknown[] = [];
  await page.route(`${SITE_FORMS_URL}${PAGE_VIEW_PATH}`, async (route) => {
    views.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  return views;
}

/** A head tag's content: `og:…` by property, anything else by name. */
const tag = (page: Page, key: string) =>
  page
    .locator(key.startsWith('og:') ? `meta[property="${key}"]` : `meta[name="${key}"]`)
    .getAttribute('content');

/** A PNG's width and height, from its IHDR chunk. */
const pngSize = (png: Buffer) => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });

test.describe(jobTitle('P05'), () => {
  test('a link shared from the app previews as the home page card and is counted with its tag', async ({
    page,
    request,
  }) => {
    const views = await onDevHost(page);
    await page.goto(`${SITE_ORIGIN}/?ref=share`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect.poll(() => views).toEqual([{ path: '/', share: 'share' }]);

    const home = ROUTES.find((r) => r.path === PAGE_PATHS.home)!;
    expect(await tag(page, 'og:title')).toBe(home.title);
    expect(await tag(page, 'og:site_name')).toBe(APP_NAME);
    expect(await tag(page, 'og:description')).toBe(home.description);
    // The preview is the page itself: the tag is not part of it.
    expect(await tag(page, 'og:url')).toBe(canonicalUrl('/'));
    expect(await tag(page, 'og:image')).toBe(canonicalUrl(ogImagePath('/')));
    expect(await tag(page, 'twitter:card')).toBe('summary_large_image');
    const card = await request.get(`${originOf('site')}${ogImagePath('/')}`);
    expect(card.ok()).toBe(true);
    expect(card.headers()['content-type']).toBe('image/png');
    expect(pngSize(await card.body())).toEqual({ width: OG_IMAGE.width, height: OG_IMAGE.height });
  });

  test('a tag that is not on the allow-list, and the rest of the query, are never sent', async ({
    page,
  }) => {
    const views = await onDevHost(page);
    await page.goto(`${SITE_ORIGIN}${PAGE_PATHS.pricing}?ref=newsletter&utm_source=x`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect.poll(() => views).toEqual([{ path: PAGE_PATHS.pricing }]);
  });
});

// An invite link: the one generic card, a bare count, and its link on to the site tagged.
test.describe(jobTitle('P05'), () => {
  for (const [kind, ref] of [
    ['party', 'party'],
    ['club', 'invite'],
  ] as const) {
    test(`a ${kind} invite previews as the one generic invite, is a bare count, and tags its link on to the site ${ref}`, async ({
      page,
      request,
    }) => {
      const views = await onDevHost(page);
      const fragment = inviteFragment(kind);
      await page.goto(`${SITE_ORIGIN}${JOIN_PAGE.path}${fragment}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect.poll(() => views).toEqual([{ path: JOIN_PAGE.path }]);

      // The preview: the generic invite card, and nothing of this invite anywhere in the head.
      expect(await tag(page, 'og:title')).toBe(JOIN_PAGE.ogHeadline);
      expect(await tag(page, 'og:url')).toBe(canonicalUrl(JOIN_PAGE.path));
      expect(await tag(page, 'og:image')).toBe(canonicalUrl(ogImagePath(JOIN_PAGE.path)));
      const head = await page.locator('head').innerHTML();
      expect(head).not.toContain(fragment.slice(1));
      for (const [, value] of new URLSearchParams(fragment.slice(1))) {
        expect(head).not.toContain(value);
      }
      const card = await request.get(`${originOf('site')}${ogImagePath(JOIN_PAGE.path)}`);
      expect(pngSize(await card.body())).toEqual({
        width: OG_IMAGE.width,
        height: OG_IMAGE.height,
      });

      // Its link on to the site says which kind of invite sent the visitor, and nothing else.
      const getApp = page.getByRole('link', { name: 'How to get the app' });
      const href = await getApp.getAttribute('href');
      expect(href).toBe(`${PAGE_PATHS.download}?ref=${ref}#beta`);
      await page.goto(`${SITE_ORIGIN}${href}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect
        .poll(() => views)
        .toEqual([{ path: JOIN_PAGE.path }, { path: PAGE_PATHS.download, share: ref }]);
    });
  }
});

test.describe(`${jobTitle('P05')}: axe`, () => {
  test.use({ bypassCSP: true });

  for (const colorScheme of ['light', 'dark'] as const) {
    for (const path of ['/?ref=share', `${JOIN_PAGE.path}${inviteFragment('party')}`]) {
      test(`${path.split('#')[0]} has no axe violations (${colorScheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        for (const img of await page.locator('main img').all()) await img.scrollIntoViewIfNeeded();
        expect(await axeViolations(page)).toEqual([]);
      });
    }
  }
});
