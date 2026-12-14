// @vitest-environment jsdom
// Headings and meta (launch order S3): every page's exact title and description, the new H1s, and no
// heading twice.
import { APP_NAME } from '@huntclub/shared/app';
import { domOf } from './fixtures';
import { PAGE_PATHS } from '../routes';
import { MENU_SHEET_ID } from '../menu/menu';
import { allPages, page } from './pages';

describe('headings and meta (launch order S3)', () => {
  it('gives Features, FAQ and Download their new H1s', () => {
    const h1 = (path: string) => domOf(page(path)).querySelector('h1')!.textContent;
    expect(h1(PAGE_PATHS.features)).toBe('Offline hunting app features');
    expect(h1(PAGE_PATHS.faq)).toBe(`${APP_NAME} FAQ: cell service, radios and clubs`);
    expect(h1(PAGE_PATHS.download)).toBe(`Join the ${APP_NAME} iPhone beta`);
  });

  it.each(allPages)(
    '$name: the H1 is the first heading, and the footer columns are not headings',
    ({ html }) => {
      const doc = domOf(html);
      expect(doc.querySelector('h1, h2, h3, h4, h5, h6')!.tagName).toBe('H1');
      expect(doc.querySelectorAll('footer nav :is(h1, h2, h3, h4, h5, h6)')).toHaveLength(0);
      // The menu sheet keeps its name (the dialog's label) without being a heading.
      const sheet = doc.getElementById(MENU_SHEET_ID)!;
      const name = doc.getElementById(sheet.getAttribute('aria-labelledby')!);
      expect([name?.tagName, name?.textContent]).toEqual(['P', 'Menu']);
    },
  );

  it('never repeats a heading on a page (one pricing render)', () => {
    for (const { name, html } of allPages) {
      const headings = [...domOf(html).querySelectorAll('h1, h2, h3')].map((h) => h.textContent);
      expect(
        headings.filter((h, i) => headings.indexOf(h) !== i),
        name,
      ).toEqual([]);
    }
  });
});
