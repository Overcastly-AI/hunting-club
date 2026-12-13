// Keyboard behaviour of the kit's primitives, on the kit's own sections. jsdom has no default
// actions for keys (Space does not click a button there), so native controls are checked for
// being native, focusable and in tab order, and for reacting to the activation the key would
// cause; Radix widgets get real key events.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Button } from '../components/button';
import { Dialog, DialogContent, DialogTitle } from '../components/dialog';
import { fieldClasses } from '../components/input';
import { Popover, PopoverContent, PopoverTrigger } from '../components/popover';
import { Sheet, SheetContent, SheetTitle } from '../components/sheet';
import { focusOnArrival, INITIAL_FOCUS, QUIET_FOCUS, watchInput } from '../lib/focus';
import { renderKitSection, tabStops } from '../testing/kit';

describe('Button', () => {
  it('is a native button in tab order, so Enter and Space activate it', () => {
    const onClick = vi.fn();
    const { container } = render(<Button onClick={onClick}>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button.tagName).toBe('BUTTON');
    expect(tabStops(container)).toEqual([button]);
    act(() => button.focus());
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('submits its form only when it says type="submit"', () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button>Back</Button>
        <Button type="submit">Save</Button>
      </form>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('names an icon-only button and shows its tooltip on keyboard focus', async () => {
    renderKitSection('buttons');
    const button = screen.getByRole('button', { name: 'Add stand' });
    expect(button.textContent).toBe('');
    act(() => button.focus());
    expect((await screen.findByRole('tooltip')).textContent).toBe('Add stand');
  });
});

describe('Field, Input, Select, Textarea', () => {
  it('labels each control, describes it by its hint and its error, and keeps it in tab order', () => {
    const { container } = renderKitSection('form');
    const email = screen.getByRole('textbox', { name: 'Email' });
    expect(email.getAttribute('aria-describedby')).toBe(
      screen.getByText(/We email you an 8-digit code/).id,
    );
    const stand = screen.getByRole('textbox', { name: 'Stand name' });
    expect(stand.getAttribute('aria-invalid')).toBe('true');
    expect(stand.getAttribute('aria-describedby')).toBe(
      screen.getByText(/Give the stand a name/).closest('[id]')!.id,
    );
    const select = screen.getByRole('combobox', { name: 'Invite expires' });
    const notes = screen.getByRole('textbox', { name: 'Notes' });
    expect(tabStops(container).slice(0, 4)).toEqual([email, stand, select, notes]);
  });

  it('focuses a field in the focus colour, over its control edge', () => {
    expect(fieldClasses).toContain('border-input');
    expect(fieldClasses).toContain('focus-visible:ring-ring');
    renderKitSection('form');
    for (const control of [
      screen.getByRole('textbox', { name: 'Email' }),
      screen.getByRole('combobox', { name: 'Invite expires' }),
      screen.getByRole('textbox', { name: 'Notes' }),
    ]) {
      expect(control.className).toContain('focus-visible:ring-ring');
    }
  });
});

describe('Checkbox and Switch', () => {
  it('are native buttons (Space toggles) in tab order, the switch with role="switch"', () => {
    renderKitSection('form');
    const box = screen.getByRole('checkbox', { name: 'Show guests on the board' });
    const sw = screen.getByRole('switch', { name: 'Wind and your scent' });
    for (const control of [box, sw]) {
      expect(control.tagName).toBe('BUTTON');
      expect(control.tabIndex).toBe(0);
    }
    expect([box, sw].map((c) => c.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    fireEvent.click(box);
    fireEvent.click(sw);
    expect([box, sw].map((c) => c.getAttribute('aria-checked'))).toEqual(['true', 'false']);
  });
});

describe('Card', () => {
  it('adds no tab stops of its own: only the actions inside it', () => {
    const { container } = renderKitSection('cards');
    expect(tabStops(container)).toEqual([screen.getByRole('button', { name: 'Share link' })]);
  });
});

describe('DataTable', () => {
  it('sorts from a header button (a native button: Enter), updating aria-sort', () => {
    renderKitSection('tables');
    const header = screen.getByRole('columnheader', { name: /^Name/ });
    const sort = within(header).getByRole('button');
    expect(sort.tagName).toBe('BUTTON');
    expect(header.hasAttribute('aria-sort')).toBe(false);
    fireEvent.click(sort);
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(sort);
    expect(header.getAttribute('aria-sort')).toBe('descending');
    // An unsortable column has no button and no aria-sort.
    const status = screen.getByRole('columnheader', { name: 'Status' });
    expect(within(status).queryByRole('button')).toBeNull();
  });

  it('sits in a focusable scroll region named by its caption', () => {
    renderKitSection('tables');
    const region = screen.getByRole('region', { name: 'Stands' });
    expect(region.tabIndex).toBe(0);
    expect(within(region).getByRole('table', { name: 'Stands' })).toBeTruthy();
  });
});

describe('Tabs', () => {
  it('moves between tabs with the arrow keys, Home and End', async () => {
    renderKitSection('tabs');
    const [everyone, admins, guests] = screen.getAllByRole('tab');
    act(() => everyone!.focus());
    fireEvent.keyDown(everyone!, { key: 'ArrowRight' });
    await waitFor(() => expect(admins!.getAttribute('aria-selected')).toBe('true'));
    fireEvent.keyDown(admins!, { key: 'End' });
    await waitFor(() => expect(guests!.getAttribute('aria-selected')).toBe('true'));
    fireEvent.keyDown(guests!, { key: 'Home' });
    await waitFor(() => expect(everyone!.getAttribute('aria-selected')).toBe('true'));
    expect(document.activeElement).toBe(everyone);
  });
});

/** The kit's Segmented group's radios, which of them is checked, and the one Tab stop. */
const radios = () => {
  const group = screen.getByRole('radiogroup', { name: 'Public land opacity' });
  const options = within(group).getAllByRole('radio');
  return {
    group,
    options,
    checked: options.filter((o) => o.getAttribute('aria-checked') === 'true'),
    tabbable: tabStops(group),
  };
};

describe('Segmented', () => {
  it('is a named radio group with one Tab stop, the chosen option', () => {
    renderKitSection('segmented');
    const { options, checked, tabbable } = radios();
    expect(options.map((o) => o.textContent)).toEqual(['Low', 'Medium', 'Full']);
    expect(checked.map((o) => o.textContent)).toEqual(['Medium']);
    expect(tabbable).toEqual(checked);
    // Drawn active only on the chosen one (the track's look).
    expect(options.map((o) => o.getAttribute('data-state'))).toEqual([
      'inactive',
      'active',
      'inactive',
    ]);
  });

  it('moves the choice and focus with the arrows, Home and End, the Tab stop following', async () => {
    renderKitSection('segmented');
    const [low, medium, full] = radios().options;
    act(() => medium!.focus());
    const press = async (key: string, to: HTMLElement) => {
      fireEvent.keyDown(document.activeElement!, { key });
      await waitFor(() => expect(to.getAttribute('aria-checked')).toBe('true'));
      expect(document.activeElement).toBe(to);
      expect(radios().checked).toEqual([to]);
      expect(radios().tabbable).toEqual([to]);
    };
    await press('ArrowRight', full!);
    await press('ArrowRight', low!);
    await press('ArrowLeft', full!);
    await press('ArrowUp', medium!);
    await press('ArrowDown', full!);
    await press('Home', low!);
    await press('End', full!);
  });

  it('chooses an option on a click, focusing it', () => {
    renderKitSection('segmented');
    const [low] = radios().options;
    fireEvent.click(low!);
    expect(low!.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(low);
    expect(radios().tabbable).toEqual([low]);
  });
});

describe('Sheet and Popover opening on a radio group', () => {
  // Both focus their first control on open; in a radio group that must be the chosen radio (as
  // Tab reaches it), or WebKit rings an unchosen option on open (UAT 2026-12-04).
  const Choices = () => (
    <fieldset>
      <legend>Basemap</legend>
      {['Topo', 'Aerial'].map((label) => (
        <label key={label}>
          <input type="radio" name="basemap" defaultChecked={label === 'Aerial'} />
          {label}
        </label>
      ))}
    </fieldset>
  );

  it('focuses the chosen radio when a Sheet opens', () => {
    render(
      <Sheet open onOpenChange={() => {}}>
        <SheetContent side="bottom">
          <SheetTitle>Map layers</SheetTitle>
          <Choices />
        </SheetContent>
      </Sheet>,
    );
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Aerial' }));
  });

  it('focuses the chosen radio when a Popover opens', async () => {
    render(
      <Popover open>
        <PopoverTrigger>Layers</PopoverTrigger>
        <PopoverContent aria-label="Map layers">
          <Choices />
        </PopoverContent>
      </Popover>,
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Aerial' })),
    );
  });
});

describe('a modal with a marked heading', () => {
  // A tall sheet opens at its top: on its heading, not scrolled down to its first button.
  it('focuses the heading marked INITIAL_FOCUS, not its first control', () => {
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent showCloseButton={false}>
          <DialogTitle tabIndex={-1} {...{ [INITIAL_FOCUS]: '' }}>
            Pine Ridge Club
          </DialogTitle>
          <Button>Print</Button>
        </DialogContent>
      </Dialog>,
    );
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Pine Ridge Club' }));
  });
});

describe('focusOnArrival (a page heading on a route change)', () => {
  const heading = () => {
    const { container } = render(<h1 tabIndex={-1}>Members</h1>);
    return container.querySelector('h1')!;
  };

  it('focuses quietly (no ring) after a click or tap', () => {
    watchInput(document);
    const h1 = heading();
    fireEvent.pointerDown(document.body);
    act(() => focusOnArrival(h1));
    expect(document.activeElement).toBe(h1);
    expect(h1.hasAttribute(QUIET_FOCUS)).toBe(true);
    // A key press after it: the ring may show again.
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(h1.hasAttribute(QUIET_FOCUS)).toBe(false);
  });

  it('focuses with the ring after a key press', () => {
    watchInput(document);
    const h1 = heading();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    act(() => focusOnArrival(h1));
    expect(document.activeElement).toBe(h1);
    expect(h1.hasAttribute(QUIET_FOCUS)).toBe(false);
  });
});
