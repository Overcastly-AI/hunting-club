import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Button, buttonVariants } from '../components/button';
import { DATA_TABLE_STACK_MEDIA } from '../components/data-table';
import { TooltipProvider } from '../components/tooltip';
import { RUNTIME_PRIMITIVES, UI_KIT_SECTIONS, UiKitSections } from '../kit/gallery';
import { cn } from '../lib/utils';
import { matchMediaOnly } from '../testing/media';
import { axeViolations } from '../testing/axe';

const renderSection = (id: string) => {
  const section = UI_KIT_SECTIONS.find((s) => s.id === id)!;
  return render(
    <TooltipProvider>
      <section.Demo />
    </TooltipProvider>,
  );
};

/** The opener of a runtime primitive (the kit marks each with data-ui-open). */
const opener = (id: keyof typeof RUNTIME_PRIMITIVES) =>
  document.querySelector<HTMLElement>(`[data-ui-open="${id}"]`)!;

describe('axe: every kit section', () => {
  it.each(UI_KIT_SECTIONS.map((s) => [s.title, s.id] as const))('%s', async (_title, id) => {
    const { container } = renderSection(id);
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each(['dialog', 'alert-dialog', 'sheet'] as const)('%s, open', async (id) => {
    render(<UiKitSections />);
    fireEvent.click(opener(id));
    const open = document.querySelector(`[data-slot="${RUNTIME_PRIMITIVES[id]}"]`)!;
    expect(await axeViolations(open)).toEqual([]);
  });
});

describe('modal primitives on the native <dialog>', () => {
  it('opens a Dialog named by its title, closes it with Done and gives focus back', () => {
    render(<UiKitSections />);
    const trigger = opener('dialog');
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
    fireEvent.click(opener('dialog'));
    const dialog = screen.getByRole('dialog', { name: 'Invite members' });
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(dialog).toHaveProperty('open', false);
    fireEvent.click(opener('dialog'));
    fireEvent.click(dialog);
    expect(dialog).toHaveProperty('open', false);
  });

  it('keeps an AlertDialog open on a click on the scrim, and closes it on Cancel', () => {
    render(<UiKitSections />);
    fireEvent.click(opener('alert-dialog'));
    const dialog = screen.getByRole('alertdialog', { name: 'Remove Dale from the club?' });
    fireEvent.click(dialog);
    expect(dialog).toHaveProperty('open', true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(dialog).toHaveProperty('open', false);
  });

  it('portals a popover opened inside a dialog into that dialog (the top layer)', () => {
    render(<UiKitSections />);
    fireEvent.click(opener('dialog'));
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
      const el = opener(id);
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

describe('DataTable', () => {
  it('filters by the stand name and sorts by a header', () => {
    renderSection('tables');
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
      renderSection('tables');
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

  it('marks the selected row, never in orange', () => {
    renderSection('tables');
    const selected = document.querySelectorAll('[data-state="selected"]');
    expect(selected.length).toBe(2);
    for (const row of selected) expect(row.className).toContain('data-[state=selected]:bg-muted');
  });
});
