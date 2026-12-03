// The admin's own components on the kit (the kit's parts are tested in packages/ui): toasts,
// the page header, the busy button and the theme choice, by keyboard and screen reader.
import { THEME_ATTRIBUTE, THEME_LABEL, THEME_STORAGE_KEY } from '@huntclub/design';
import { Button } from '@huntclub/ui/components/button';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BusyButton } from '../components/BusyButton';
import { PageHeader } from '../components/PageHeader';
import { ToastProvider, useToast } from '../components/Toasts';
import { ThemeChoice } from '../shell/Account';

/** Every element a Tab press can reach, in DOM order (tabIndex 0 or more, not disabled). */
const tabStops = (root: HTMLElement) =>
  [
    ...root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
  ].filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled);

describe('Toasts', () => {
  function Trigger(props: { tone: 'success' | 'danger' }) {
    const toast = useToast();
    return (
      <Button onClick={() => toast({ tone: props.tone, title: `A ${props.tone} toast` })}>
        Show
      </Button>
    );
  }
  const show = (tone: 'success' | 'danger') => {
    render(
      <ToastProvider>
        <Trigger tone={tone} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
  };

  it('a danger toast is an alert; Esc dismisses it', async () => {
    show('danger');
    expect((await screen.findByRole('alert')).textContent).toBe('A danger toast');
    fireEvent.keyDown(screen.getByRole('alert').closest('li')!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a success toast is announced through a status region and closes from its button', async () => {
    show('success');
    await waitFor(() =>
      expect(
        screen.getAllByRole('status').some((s) => s.textContent?.includes('A success toast')),
      ).toBe(true),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByText('A success toast')).toBeNull());
  });
});

describe('PageHeader', () => {
  it('has one h1 that takes focus programmatically only, a back link, and its actions', async () => {
    const { container } = render(
      <main>
        <PageHeader
          title="Roster"
          back={{ href: '#/club', label: 'My club' }}
          actions={<Button>Invite members</Button>}
        />
      </main>,
    );
    const h1 = screen.getByRole('heading', { level: 1, name: 'Roster' });
    expect(h1.tabIndex).toBe(-1);
    expect(tabStops(container)).toEqual([
      screen.getByRole('link', { name: 'My club' }),
      screen.getByRole('button', { name: 'Invite members' }),
    ]);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('BusyButton', () => {
  it('stays focusable while busy, says what it is doing, and ignores clicks', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <BusyButton busy={false} busyLabel="Saving…" onClick={onClick}>
        Save
      </BusyButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <BusyButton busy busyLabel="Saving…" onClick={onClick}>
        Save
      </BusyButton>,
    );
    const busy = screen.getByRole('button', { name: 'Saving…' });
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(busy.getAttribute('aria-disabled')).toBe('true');
    expect(busy.tabIndex).toBe(0);
    fireEvent.click(busy);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(busy.querySelector('[data-slot="spinner"]')).toBeTruthy();
  });
});

describe('ThemeChoice', () => {
  afterEach(() => {
    localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.removeAttribute(THEME_ATTRIBUTE);
  });

  it('is a radio group; choosing applies and keeps the theme', async () => {
    const { container } = render(<ThemeChoice />);
    const group = screen.getByRole('radiogroup', { name: THEME_LABEL });
    expect(within(group).getByRole('radio', { name: 'System' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(within(group).getByRole('radio', { name: 'Light' }));
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    fireEvent.click(within(group).getByRole('radio', { name: 'System' }));
    expect(document.documentElement.hasAttribute(THEME_ATTRIBUTE)).toBe(false);
    expect(await axeViolations(container)).toEqual([]);
  });
});
