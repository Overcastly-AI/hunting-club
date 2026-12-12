// The admin's own components on the kit (the kit's parts are tested in packages/ui): toasts,
// the page header, the busy button, fields, empty and loading states, the copy button and the
// theme choice, by keyboard and screen reader.
import { THEME_ATTRIBUTE, THEME_LABEL, THEME_STORAGE_KEY } from '@huntclub/design';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { Avatar, AvatarFallback } from '@huntclub/ui/components/avatar';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { Textarea } from '@huntclub/ui/components/textarea';
import { TooltipProvider } from '@huntclub/ui/components/tooltip';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { tabStops } from '@huntclub/ui/testing/kit';
import type { ClubSession } from '@huntclub/shared';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { BusyButton } from '../components/BusyButton';
import { CopyButton } from '../components/CopyButton';
import { EmptyState } from '../components/EmptyState';
import { LabelledField } from '../components/LabelledField';
import { Loadable } from '../components/Loadable';
import { QUERY_CACHE_PREFIX, queryKey, readCached, writeCached } from '../components/queryCache';
import { isLoading, useAsync } from '../components/useAsync';
import { BUSY } from '../testing/app';
import { SignedInUserContext, signOutAndForget } from '../signedInUser';
import {
  Loading,
  LOADING_LABEL,
  LOADING_LAYOUTS,
  RUN_GAP_MS,
  SKELETON_DELAY_MS,
} from '../components/Loading';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { ToastProvider, useToast } from '../components/Toasts';
import { ThemeChoice } from '../shell/Account';
import { PAGES } from '../shell/routes';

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
    // A fresh browser (nothing stored) is on System: the device's theme.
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

  it('keeps a stored Dark or Light over the System default', () => {
    for (const [stored, label] of [
      ['dark', 'Dark'],
      ['light', 'Light'],
    ] as const) {
      localStorage.setItem(THEME_STORAGE_KEY, stored);
      const { unmount } = render(<ThemeChoice />);
      const group = screen.getByRole('radiogroup', { name: THEME_LABEL });
      expect(within(group).getByRole('radio', { name: label }).getAttribute('aria-checked')).toBe(
        'true',
      );
      unmount();
    }
  });

  it('moves the choice with the arrow keys', async () => {
    render(<ThemeChoice />);
    const radios = within(screen.getByRole('radiogroup', { name: THEME_LABEL })).getAllByRole(
      'radio',
    );
    const checked = () => radios.findIndex((r) => r.getAttribute('aria-checked') === 'true');
    const from = checked();
    act(() => radios[from]!.focus());
    fireEvent.keyDown(radios[from]!, { key: 'ArrowDown' });
    await waitFor(() => expect(checked()).toBe(from + 1));
    expect(document.activeElement).toBe(radios[from + 1]);
    fireEvent.keyDown(radios[from + 1]!, { key: 'ArrowUp' });
    await waitFor(() => expect(checked()).toBe(from));
  });
});

describe('LabelledField with Input, Select and Textarea', () => {
  it('labels each control, describes it by its hint and its error, and keeps it in tab order', () => {
    const { container } = render(
      <>
        <LabelledField label="Email" hint="We email you a code.">
          {(a11y) => <Input {...a11y} />}
        </LabelledField>
        <LabelledField label="Season" hint="The dates harvests count in." error="Pick a season.">
          {(a11y) => (
            <NativeSelect {...a11y}>
              <NativeSelectOption value="a">2026-27 season</NativeSelectOption>
            </NativeSelect>
          )}
        </LabelledField>
        <LabelledField label="Notes">{(a11y) => <Textarea {...a11y} />}</LabelledField>
      </>,
    );
    const email = screen.getByRole('textbox', { name: 'Email' });
    expect(email.getAttribute('aria-describedby')).toBe(
      screen.getByText('We email you a code.').id,
    );
    expect(email.hasAttribute('aria-invalid')).toBe(false);
    const season = screen.getByRole('combobox', { name: 'Season' });
    expect(season.getAttribute('aria-invalid')).toBe('true');
    expect(season.getAttribute('aria-describedby')?.split(' ')).toEqual([
      screen.getByText('The dates harvests count in.').id,
      screen.getByText('Pick a season.').closest('[id]')!.id,
    ]);
    const notes = screen.getByRole('textbox', { name: 'Notes' });
    expect(notes.hasAttribute('aria-describedby')).toBe(false);
    expect(tabStops(container)).toEqual([email, season, notes]);
  });
});

describe('EmptyState, StatusBadge, Avatar, Alert', () => {
  it("add no tab stops except the empty state's one action", async () => {
    const { container } = render(
      <>
        <EmptyState icon={Users} title="Just you so far" action={<Button>Invite members</Button>}>
          Invite the members who hunt with you.
        </EmptyState>
        <StatusBadge status="pastDue" />
        <Avatar>
          <AvatarFallback>DM</AvatarFallback>
        </Avatar>
        <Alert variant="destructive">
          <AlertDescription>Payment failed.</AlertDescription>
        </Alert>
      </>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Just you so far' })).toBeTruthy();
    expect(tabStops(container)).toEqual([screen.getByRole('button', { name: 'Invite members' })]);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('EmptyState placement', () => {
  it('inside a Card or table (the default) is centred in its box', () => {
    render(<EmptyState icon={Users} title="No stands yet" />);
    const empty = document.querySelector<HTMLElement>('[data-slot="empty"]')!;
    expect(empty.dataset.placement).toBe('inset');
    expect(empty.className).toMatch(/\bjustify-center\b/);
    expect(empty.className).toMatch(/\btext-center\b/);
  });

  it('as a page sits at the top, left aligned, with its next steps in order', async () => {
    const { container } = render(
      <EmptyState
        icon={Users}
        title="No other members yet"
        placement="page"
        steps={['Their app joins the club.', 'They show up in this list.']}
      >
        Use Invite members above.
      </EmptyState>,
    );
    const empty = container.querySelector<HTMLElement>('[data-slot="empty"]')!;
    expect(empty.dataset.placement).toBe('page');
    expect(empty.className).toMatch(/\bitems-start\b/);
    expect(empty.className).toMatch(/\bjustify-start\b/);
    expect(empty.className).toMatch(/\btext-left\b/);
    expect(empty.className).not.toMatch(/\bjustify-center\b|\btext-center\b|\bflex-1\b/);
    const steps = within(empty).getByRole('list');
    expect(steps.tagName).toBe('OL');
    expect(
      within(steps)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Their app joins the club.', 'They show up in this list.']);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('the cache of club data (useAsync cache, stale-while-revalidate)', () => {
  const ME = { userId: 'user-1', email: 'me@example.com' };
  const signedIn =
    (user: typeof ME | undefined = ME) =>
    ({ children }: { children: ReactNode }) => (
      <SignedInUserContext.Provider value={user}>{children}</SignedInUserContext.Provider>
    );
  /** A load the test answers itself. */
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
  }

  it('shows what the query last loaded at once, then the fresh value', async () => {
    const first = renderHook(() => useAsync(() => Promise.resolve('Big Oak'), [], { cache: 'q' }), {
      wrapper: signedIn(),
    });
    await waitFor(() => expect(first.result.current.status).toBe('ready'));
    first.unmount();

    const fresh = deferred<string>();
    const again = renderHook(() => useAsync(() => fresh.promise, [], { cache: 'q' }), {
      wrapper: signedIn(),
    });
    // Before the club service answers: the cached value, with the time it was loaded, still
    // loading behind it.
    expect(again.result.current).toMatchObject({ status: 'ready', value: 'Big Oak' });
    expect(isLoading(again.result.current)).toBe(true);
    const cachedAt = (again.result.current as { loadedAt: number }).loadedAt;
    expect(cachedAt).toBeLessThanOrEqual(Date.now());
    await act(async () => fresh.resolve('Big Oak Double'));
    expect(again.result.current).toMatchObject({ status: 'ready', value: 'Big Oak Double' });
    expect(isLoading(again.result.current)).toBe(false);
  });

  it('keeps it in the tab’s session storage, so a reload opens on it too', () => {
    writeCached(queryKey(ME.userId, 'q'), ['Big Oak'], 1000);
    expect(JSON.parse(sessionStorage.getItem(`${QUERY_CACHE_PREFIX}${ME.userId}:q`)!)).toEqual({
      value: ['Big Oak'],
      at: 1000,
    });
    // A value only in storage (a reloaded tab's memory is empty) is read back.
    sessionStorage.setItem(
      `${QUERY_CACHE_PREFIX}${ME.userId}:kept`,
      JSON.stringify({ value: 'Creek Stand', at: 2000 }),
    );
    const { result } = renderHook(
      () => useAsync(() => new Promise(() => {}), [], { cache: 'kept' }),
      {
        wrapper: signedIn(),
      },
    );
    expect(result.current).toMatchObject({ status: 'ready', value: 'Creek Stand', loadedAt: 2000 });
  });

  it('never shows one account’s data to another, or to no one', () => {
    writeCached(queryKey(ME.userId, 'q'), 'Big Oak');
    const other = renderHook(() => useAsync(() => new Promise(() => {}), [], { cache: 'q' }), {
      wrapper: signedIn({ userId: 'user-2', email: 'pat@example.com' }),
    });
    expect(other.result.current.status).toBe('loading');
    const nobody = renderHook(() => useAsync(() => new Promise(() => {}), [], { cache: 'q' }));
    expect(nobody.result.current.status).toBe('loading');
  });

  it('is forgotten on sign-out', async () => {
    writeCached(queryKey(ME.userId, 'q'), 'Big Oak');
    const session = { signOut: vi.fn(async () => {}) } as unknown as ClubSession;
    await signOutAndForget(session, undefined);
    expect(readCached(queryKey(ME.userId, 'q'))).toBeUndefined();
    expect(sessionStorage.getItem(`${QUERY_CACHE_PREFIX}${ME.userId}:q`)).toBeNull();
  });

  it('is not used without a cache name: the page loads as before', () => {
    writeCached(queryKey(ME.userId, 'q'), 'Big Oak');
    const { result } = renderHook(() => useAsync(() => new Promise(() => {}), []), {
      wrapper: signedIn(),
    });
    expect(result.current.status).toBe('loading');
  });
});

describe('a table while it loads', () => {
  it('hides the rows and reads a status instead, then shows the table shape', async () => {
    vi.useFakeTimers();
    try {
      const { container } = render(
        <Loadable state={{ status: 'loading', reload: () => {} }} skeleton="table">
          {() => <table aria-label="Stands" />}
        </Loadable>,
      );
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.getByRole('status').textContent).toBe(LOADING_LABEL);
      expect(container.querySelector('[data-slot="loading"]')!.getAttribute('aria-busy')).toBe(
        'true',
      );
      expect(container.querySelector('[data-shape="table"]')).toBeNull();
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      expect(container.querySelector('[data-shape="table"]')).toBeTruthy();
      expect(screen.queryByRole('table')).toBeNull();
      expect(tabStops(container)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('loaded content while it loads again behind', () => {
  const view = (value: string, refreshing?: true) => (
    <Loadable state={{ status: 'ready', value, refreshing, reload: () => {} }}>
      {(name) => <p>{name}</p>}
    </Loadable>
  );

  it('shows it, marked aria-busy until the fresh value lands', () => {
    const { rerender } = render(view('Big Oak', true));
    expect(screen.getByText('Big Oak').closest(BUSY)).toBeTruthy();
    expect(screen.queryByText(LOADING_LABEL)).toBeNull();
    rerender(view('Big Oak Double'));
    expect(screen.getByText('Big Oak Double').closest('[aria-busy]')).toBeNull();
  });
});

describe('the loading placeholder on a phone', () => {
  // jsdom has no layout, so this guards the classes that let every shape fit 320 to 390 px.
  it.each(LOADING_LAYOUTS)('never holds the page wider than its column (%s)', (layout) => {
    vi.useFakeTimers();
    try {
      const { container } = render(<Loading layout={layout} />);
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      const root = container.querySelector<HTMLElement>('[data-slot="loading"]')!;
      // The placeholder's own boxes: a page's own frame in it (a Card, the header's place:
      // billingCards.tsx, PageHeaderShape) is the page's layout, measured in the browser at 375
      // and 390 (shoot.ts: no horizontal scroll, the same card tops loading and loaded).
      const own = (el: HTMLElement) =>
        el.closest(
          '[data-slot]:not([data-slot="loading"]):not([data-slot="skeleton"]), [data-shape="heading"]',
        ) === null;
      // An auto grid track grows to its content's min-content width; minmax(0, 1fr) does not.
      const grids = [root, ...root.querySelectorAll<HTMLElement>('.grid')].filter(own);
      for (const grid of grids)
        expect(
          grid.classList.contains('grid-cols-1') ||
            grid.classList.contains('grid-cols-[minmax(0,1fr)]'),
        ).toBe(true);
      // Flex rows and fixed-width shapes can shrink below their set width.
      for (const row of [...root.querySelectorAll<HTMLElement>('.flex')].filter(own))
        expect(row.classList).toContain('min-w-0');
      for (const shape of root.querySelectorAll<HTMLElement>('[data-slot="skeleton"]')) {
        const fixed = [...shape.classList].some((c) => /^w-\d+$/.test(c));
        if (fixed)
          expect(
            shape.classList.contains('min-w-0') || shape.classList.contains('max-w-full'),
          ).toBe(true);
      }
    } finally {
      vi.useRealTimers();
    }
  });
});

// UI review 2026-12-08: pages sat blank for about 1.5 s, each placeholder in the chain (app code,
// session, page code, data) waiting its own delay. The delay now counts once per run.
describe('a run of placeholders', () => {
  afterEach(() => vi.useRealTimers());

  it('draws the next placeholder at once when it follows a slow one, and waits again after a pause', () => {
    vi.useFakeTimers();
    const SHAPES = '[data-slot="skeleton"]';
    const first = render(<Loading layout="table" heading />);
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    expect(first.container.querySelector('[data-shape="heading"]')).toBeTruthy();
    first.unmount();
    // The page's data placeholder takes over straight from its code's: no blank frame between.
    const next = render(<Loading layout="table" />);
    expect(next.container.querySelector(SHAPES)).toBeTruthy();
    next.unmount();
    // A later load (a quick one that may never need them) starts its own delay.
    act(() => {
      vi.advanceTimersByTime(RUN_GAP_MS + 1);
    });
    const later = render(<Loading layout="table" />);
    expect(later.container.querySelector(SHAPES)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    expect(later.container.querySelector(SHAPES)).toBeTruthy();
  });

  it.each(PAGES)(
    'draws $path in its own layout, its header included, while its code loads',
    (page) => {
      vi.useFakeTimers();
      const { container } = render(<Loading layout={page.skeleton} heading />);
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      expect(container.querySelector('[data-slot="loading"]')!.getAttribute('data-layout')).toBe(
        page.skeleton,
      );
      // A map page's header is its map chrome; every other page shows its title's place.
      expect(Boolean(container.querySelector('[data-shape="heading"]'))).toBe(
        page.skeleton !== 'club',
      );
    },
  );
});

describe('CopyButton', () => {
  it('copies on activation and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(
      <TooltipProvider>
        <CopyButton text="https://example.com/join" label="Copy invite link" />
      </TooltipProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith('https://example.com/join');
    expect(screen.getByRole('status').textContent).toBe('Copied');
  });
});
