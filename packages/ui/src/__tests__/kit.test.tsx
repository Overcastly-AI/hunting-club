import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Button, buttonVariants } from '../components/button';
import { sheetVariants } from '../components/sheet';
import { RUNTIME_PRIMITIVES, UI_KIT_SECTIONS, UiKitSections } from '../kit/gallery';
import { kitOpener, renderKitSection } from '../testing/kit';
import { cn } from '../lib/utils';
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
