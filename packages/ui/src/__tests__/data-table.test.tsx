// DataTable on a desktop: the kit's stands table, filtered, sorted and with its selected row.
// On a phone: data-table-stack.test.tsx.
import { fireEvent, screen } from '@testing-library/react';
import { renderKitSection } from '../testing/kit';

describe('DataTable', () => {
  it('filters by the stand name and sorts by a header', () => {
    renderKitSection('tables');
    const names = () =>
      screen
        .getAllByRole('row')
        .slice(4)
        .map((row) => row.querySelector('td')?.textContent);
    expect(names()).toEqual(['Big Oak Ladder', 'Creek Bottom', 'Cutover Box']);
    fireEvent.click(screen.getByRole('button', { name: /^Name/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Name/ }));
    expect(names()).toEqual(['Cutover Box', 'Creek Bottom', 'Big Oak Ladder']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter stands' }), {
      target: { value: 'creek' },
    });
    expect(names()).toEqual(['Creek Bottom']);
  });

  it('marks the selected row, never in orange', () => {
    renderKitSection('tables');
    const selected = document.querySelectorAll('[data-state="selected"]');
    expect(selected.length).toBe(2);
    for (const row of selected) expect(row.className).toContain('data-[state=selected]:bg-muted');
  });
});
