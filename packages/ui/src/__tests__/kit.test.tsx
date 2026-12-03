import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Button, buttonVariants } from '../components/button';
import { sheetVariants } from '../components/sheet';
import { META_SEPARATOR } from '@huntclub/design';
import { DATA_TABLE_STACK_MEDIA, DataTable, type DataTableColumn } from '../components/data-table';
import { RUNTIME_PRIMITIVES, UI_KIT_SECTIONS, UiKitSections } from '../kit/gallery';
import { kitOpener, renderKitSection } from '../testing/kit';
import { cn } from '../lib/utils';
import { matchMediaOnly } from '../testing/media';
import { axeViolations } from '../testing/axe';

describe('axe: every kit section', () => {
  it.each(UI_KIT_SECTIONS.map((s) => [s.title, s.id] as const))('%s', async (_title, id) => {
    const { container } = renderKitSection(id);
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each(['dialog', 'alert-dialog', 'sheet'] as const)('%s, open', async (id) => {
    render(<UiKitSections />);
    fireEvent.click(kitOpener(id));
    const open = document.querySelector(`[data-slot="${RUNTIME_PRIMITIVES[id]}"]`)!;
    expect(await axeViolations(open)).toEqual([]);
  });
});

describe('modal primitives on the native <dialog>', () => {
  it('opens a Dialog named by its title, closes it with Done and gives focus back', () => {
    render(<UiKitSections />);
    const trigger = kitOpener('dialog');
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Invite members' });
    expect(dialog).toHaveProperty('open', true);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(dialog).toHaveProperty('open', false);
    expect(document.activeElement).toBe(trigger);
  });

  it('closes a Dialog on Esc and on a click on the scrim', () => {
    render(<UiKitSections />);
    fireEvent.click(kitOpener('dialog'));
    const dialog = screen.getByRole('dialog', { name: 'Invite members' });
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(dialog).toHaveProperty('open', false);
    fireEvent.click(kitOpener('dialog'));
    fireEvent.click(dialog);
    expect(dialog).toHaveProperty('open', false);
  });

  it('keeps an AlertDialog open on a click on the scrim, and closes it on Cancel', () => {
    render(<UiKitSections />);
    fireEvent.click(kitOpener('alert-dialog'));
    const dialog = screen.getByRole('alertdialog', { name: 'Remove Dale from the club?' });
    fireEvent.click(dialog);
    expect(dialog).toHaveProperty('open', true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(dialog).toHaveProperty('open', false);
  });

  it('portals a popover opened inside a dialog into that dialog (the top layer)', () => {
    render(<UiKitSections />);
    fireEvent.click(kitOpener('dialog'));
    const dialog = screen.getByRole('dialog', { name: 'Invite members' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Who can use it?' }));
    const popover = document.querySelector('[data-slot="popover-content"]');
    expect(popover).not.toBeNull();
    expect(dialog.contains(popover)).toBe(true);
  });
});

describe('no <style> element from any primitive', () => {
  it('opens every runtime primitive without adding a <style>', async () => {
    render(<UiKitSections />);
    for (const id of Object.keys(RUNTIME_PRIMITIVES) as (keyof typeof RUNTIME_PRIMITIVES)[]) {
      const el = kitOpener(id);
      await act(async () => {
        fireEvent.pointerDown(el, { button: 0, pointerType: 'mouse' });
        fireEvent.click(el);
        fireEvent.focus(el);
      });
      expect(document.querySelectorAll('style')).toHaveLength(0);
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    }
  });
});

describe('Button', () => {
  it('draws to the spec: 36 default, 32 sm, 40 lg, 36 and 32 square icons (desktop sizes)', () => {
    expect(buttonVariants()).toContain('h-control ');
    expect(buttonVariants({ size: 'sm' })).toContain('h-control-sm');
    expect(buttonVariants({ size: 'lg' })).toContain('h-control-lg');
    expect(buttonVariants({ size: 'icon' })).toContain('size-control-icon');
    expect(buttonVariants({ size: 'icon-sm' })).toContain('size-control-icon-sm');
  });

  it('carries the touch hit area and the focus ring on every variant', () => {
    render(<Button variant="ghost">Done</Button>);
    const button = screen.getByRole('button', { name: 'Done' });
    expect(button.className).toMatch(/\bhit\b/);
    expect(button.className).toMatch(/\brelative\b/);
    expect(button.className).toContain('focus-visible:ring-2');
  });

  it('lets a later class win (tailwind-merge knows the theme sizes and type)', () => {
    expect(cn('h-control', 'h-control-sm')).toBe('h-control-sm');
    expect(cn('text-label', 'text-small')).toBe('text-small');
    expect(cn('text-label', 'text-muted-foreground')).toBe('text-label text-muted-foreground');
    expect(cn('relative', 'absolute')).toBe('absolute');
  });
});

describe('Sheet', () => {
  it('never runs past the dynamic viewport from any edge, so its content scrolls', () => {
    // UAT 12-03: the site's top menu was 373 px tall in a 343 px window (iPhone 15 on its side).
    // As SheetContent applies them (cn: the side's height wins over the base's max-h-none).
    const classes = (side: 'top' | 'bottom' | 'left' | 'right') => cn(sheetVariants({ side }));
    for (const side of ['top', 'bottom', 'left', 'right'] as const)
      expect(classes(side)).toMatch(/(^| )(max-h-dvh|max-h-\[88dvh\]|h-dvh)( |$)/);
    expect(classes('top')).toContain('max-h-dvh');
    expect(classes('top')).not.toContain('max-h-none');
  });
});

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

  it('stacks the rows on a phone: the name over a muted line, the badge and actions at the end', () => {
    matchMediaOnly(DATA_TABLE_STACK_MEDIA);
    try {
      renderKitSection('tables');
      const list = screen.getByRole('list', { name: 'Stands' });
      const rows = within(list).getAllByRole('listitem');
      expect(rows).toHaveLength(3);
      // Hairlines between, 48 or taller (the hit row), the selected one on --muted.
      for (const row of rows) expect(row.className).toContain('min-h-hit');
      expect(rows[0]!.dataset.state).toBe('selected');
      expect(rows[0]!.querySelector('p')?.textContent).toBe('Ladder · North timber');
      expect(within(rows[0]!).getByRole('button', { name: /Big Oak Ladder/ })).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps a stacked row's layout under a page's row classes: menu on top, status by the line", () => {
    matchMediaOnly(DATA_TABLE_STACK_MEDIA);
    try {
      type Row = { name: string; type: string; area: string };
      const columns: DataTableColumn<Row>[] = [
        { accessorKey: 'name', header: 'Name', meta: { stack: 'title' } },
        { accessorKey: 'type', header: 'Type' },
        { accessorKey: 'area', header: 'Area' },
        {
          id: 'status',
          header: 'Status',
          meta: { stack: 'badge' },
          cell: () => <span data-testid="status">Available</span>,
        },
        {
          id: 'actions',
          header: 'Actions',
          meta: { stack: 'end', fit: true },
          cell: ({ row }) => <button type="button">Actions for {row.original.name}</button>,
        },
      ];
      render(
        <DataTable
          caption="Stands"
          columns={columns}
          data={[
            { name: 'Creek blind', type: 'Ground blind', area: '' },
            { name: 'Big Oak', type: 'Ladder stand', area: 'North 40' },
          ]}
          rowProps={() => ({ className: 'relative data-hot:bg-accent' })}
        />,
      );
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
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('marks the selected row, never in orange', () => {
    renderKitSection('tables');
    const selected = document.querySelectorAll('[data-state="selected"]');
    expect(selected.length).toBe(2);
    for (const row of selected) expect(row.className).toContain('data-[state=selected]:bg-muted');
  });
});
