// Job X01 (docs/JOBS.md): the product's former name shows nowhere a person or a crawler reads it,
// on the web admin and the public site. One check for both: the visible text, the title, every
// meta tag (description, Open Graph, Twitter), the JSON-LD, alt text, labels and tooltips.
import type { Page } from '@playwright/test';
import { APP_NAME, FORMER_APP_NAME } from '@huntclub/shared/app';
import { expect, jobTitle } from './fixtures';

export { expect, jobTitle };

/** Where on the page the former name was found (empty: nowhere). */
export async function formerNameOn(page: Page): Promise<string[]> {
  return page.evaluate((name) => {
    const re = new RegExp(name.split(' ').join('\\s*'), 'i');
    const found: string[] = [];
    const check = (where: string, value: string | null | undefined) => {
      if (value && re.test(value)) found.push(`${where}: ${value.slice(0, 120)}`);
    };
    check('title', document.title);
    check('text', document.body.innerText);
    for (const meta of document.querySelectorAll('meta[content]'))
      check(
        `meta ${meta.getAttribute('name') ?? meta.getAttribute('property')}`,
        meta.getAttribute('content'),
      );
    for (const script of document.querySelectorAll('script[type="application/ld+json"]'))
      check('JSON-LD', script.textContent);
    for (const attr of ['alt', 'aria-label', 'title', 'placeholder'])
      for (const el of document.querySelectorAll(`[${attr}]`))
        check(`${el.tagName.toLowerCase()}[${attr}]`, el.getAttribute(attr));
    return found;
  }, FORMER_APP_NAME);
}

/** The page carries the app's name in its title and the former name nowhere. */
export async function expectRenamed(page: Page): Promise<void> {
  await expect(page.locator('body')).toBeVisible();
  expect(await page.title()).toContain(APP_NAME);
  expect(await formerNameOn(page)).toEqual([]);
}
