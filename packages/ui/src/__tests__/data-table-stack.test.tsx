// DataTable on a phone: each row stacked, the name over a muted line, the badge and the actions at
// the end. On a desktop: data-table.test.tsx.
import { META_SEPARATOR } from '@huntclub/design';
import { screen, within } from '@testing-library/react';
import { DATA_TABLE_STACK_MEDIA } from '../components/data-table';
import { renderStackedStands } from '../testing/dataTable';
import { renderKitSection } from '../testing/kit';
import { matchMediaOnly } from '../testing/media';

beforeEach(() => matchMediaOnly(DATA_TABLE_STACK_MEDIA));
afterEach(() => vi.unstubAllGlobals());

describe('DataTable', () => {
  it('stacks the rows on a phone: the name over a muted line, the badge and actions at the end', () => {
    renderKitSection('tables');
    const list = screen.getByRole('list', { name: 'Stands' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    // Hairlines between, 48 or taller (the hit row), the selected one on --muted.
    for (const row of rows) expect(row.className).toContain('min-h-hit');
    expect(rows[0]!.dataset.state).toBe('selected');
    expect(rows[0]!.querySelector('p')?.textContent).toBe('Ladder · North timber');
    expect(within(rows[0]!).getByRole('button', { name: /Big Oak Ladder/ })).toBeTruthy();
  });

  it("keeps a stacked row's layout under a page's row classes: menu on top, status by the line", () => {
    renderStackedStands();
    const rows = within(screen.getByRole('list', { name: 'Stands' })).getAllByRole('listitem');
    for (const row of rows) {
      // The page's classes are added to the row's own layout, never in place of it.
      expect(row.className).toContain('grid');
      expect(row.className).toContain('relative');
      // Top row: the name, then the menu at its right; second row: the line, then the status.
      const [name, end, second] = [...row.children];
      expect(name!.textContent).toMatch(/^(Creek blind|Big Oak)$/);
      expect(end!.querySelector('button')).toBeTruthy();
      expect(second!.className).toContain('col-span-2');
      expect(second!.lastElementChild!.textContent).toBe('Available');
    }
    const lines = rows.map((row) => row.querySelector('p')?.textContent);
    expect(lines).toEqual(['Ground blind', `Ladder stand${META_SEPARATOR}North 40`]);
  });
});
