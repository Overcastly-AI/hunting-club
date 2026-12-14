// @vitest-environment jsdom
// The plans compared in one table, a tick and a word for every yes; and Contact's message form.
import { COMPARISON } from '../pages/Pricing';
import { domOf } from './fixtures';
import { PAGE_PATHS } from '../routes';
import { page, textOf } from './pages';

describe('page content', () => {
  it('compares the plans in one table, with a tick and a word for every yes', () => {
    const doc = domOf(page(PAGE_PATHS.pricing));
    const table = doc.querySelector('table')!;
    expect([...table.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual([
      'Feature',
      'Free',
      'Club',
    ]);
    const rows = COMPARISON.flatMap((g) => g.rows);
    const body = [...table.querySelectorAll('tbody tr')].filter((tr) => tr.querySelector('td'));
    expect(body).toHaveLength(rows.length);
    rows.forEach((row, i) => {
      const cells = [...body[i]!.querySelectorAll('td')];
      expect(body[i]!.querySelector('th')!.textContent).toBe(row.feature);
      [row.free, row.club].forEach((value, j) => {
        const cell = cells[j]!;
        const words: Record<string, string> = { yes: 'Yes', no: 'No' };
        expect(cell.textContent).toBe(words[value] ?? value);
        expect(cell.querySelector('.lucide-check') !== null).toBe(value === 'yes');
      });
    });
    expect([...table.querySelectorAll('th[scope="colgroup"]')].map((th) => th.textContent)).toEqual(
      COMPARISON.map((g) => g.group),
    );
    // Short words only: on a phone each plan column is 96 px.
    for (const row of rows) {
      for (const v of [row.free, row.club]) expect(v.length).toBeLessThanOrEqual(11);
    }
  });

  it('gives Contact a message form and the support email', () => {
    const contact = page(PAGE_PATHS.contact);
    expect(domOf(contact).querySelectorAll('main form[data-site-form="contact"]')).toHaveLength(1);
    expect(textOf(contact)).toMatch(/send us a message below/);
  });
});
