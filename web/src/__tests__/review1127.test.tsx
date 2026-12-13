// UI Director review, 2026-11-27, batch 2: the sign-in code step and backdrop, loading
// skeletons, empty states and wording.
import { MAP_STYLE_ATTRIBUTE, opacity, uiTextScale } from '@huntclub/design';
import {
  ClubSession,
  emailCodeRules,
  memoryTokenStore,
  signInCopy,
  STAND_STATUS_LABELS,
} from '@huntclub/shared';
import {
  CLUB_MAP_LAYER_CHOICES,
  CLUB_PACK_SOURCE,
  mapStyleIdOf,
  SECURE_KEYS,
} from '@huntclub/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { adminApi } from '../api/admin';
import { App } from '../App';
import { Loading, type LoadingLayout } from '../components/Loading';
import { SKELETON_DELAY_MS } from '../components/Loading';
import { CUSTOM_RANGE } from '../pages/harvestsCopy';
import { SAMPLE_PACK } from '@huntclub/shared/sample';
import { openAt, renderSignedIn } from '../testing/app';
import { rememberBillingShape } from '../billingShape';
import { BILLING_GRID, PAGE_GUTTER_X, SHELL_INSET } from '../shell/layout';
import { STEADY_ATTRIBUTE } from '../components/shapes';
import { ShellSkeleton } from '../shell/ShellSkeleton';
import { hasKeptSession } from '../tokenStore';
import { sheetFrame } from '../map/classes';
import { bleeds, pageHref, PAGES, TAB_PAGES } from '../shell/routes';
import {
  fakeClubClient,
  fakeCognitoAuth,
  fakeTokens,
  sampleData,
  testCode,
} from '../testing/fakeClubApi';
import { packArchive, packFetch } from '../testing/packArchive';
import { groundLoaded, isClubSource } from '../testing/fakeGround';
import { packSource } from '../map/packProtocol';
import { requestCode } from '../testing/shell';
import { ADMIN_NAV_LABEL } from '../shell/shellNav';
import { slot } from '../map/slots';

function renderSignInPage() {
  const auth = fakeCognitoAuth();
  const session = new ClubSession(auth, memoryTokenStore());
  openAt('');
  render(<App session={session} api={adminApi(fakeClubClient(sampleData()))} />);
  return { auth };
}

describe('sign-in code step', () => {
  it('labels the field by the code length, with the numeric keypad and one-time-code fill', async () => {
    renderSignInPage();
    const input = (await requestCode()) as HTMLInputElement;
    const { length } = emailCodeRules('signIn');
    expect(signInCopy.code('signIn')).toBe(`${length}-digit code`);
    expect(screen.getByLabelText(`${length}-digit code`)).toBe(input);
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.maxLength).toBe(length);
  });

  it('sends the code once when the last digit lands, even if Sign in is pressed too', async () => {
    const { auth } = renderSignInPage();
    const confirm = vi.spyOn(auth, 'confirmCode');
    const input = await requestCode();
    const code = testCode();
    fireEvent.change(input, { target: { value: code.slice(0, -1) } });
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: signInCopy.signingIn }));
    fireEvent.submit(input.closest('form')!);
    await screen.findByRole('navigation', { name: ADMIN_NAV_LABEL });
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});

describe('sign-in page (redesign spec 6.3)', () => {
  it("puts the sample property's aerial in the map beside the form, read like a club's pack and dimmed", async () => {
    const fetch = packFetch(SAMPLE_PACK, packArchive(SAMPLE_PACK));
    vi.stubGlobal('fetch', fetch);
    try {
      renderSignInPage();
      await screen.findByLabelText(signInCopy.email);
      // Only the pack on its ground, dimmed into it, the sample club over it: no tile host is
      // asked for anything.
      const { style } = await groundLoaded();
      expect(Object.keys(style.sources).filter((id) => !isClubSource(id))).toEqual([
        CLUB_PACK_SOURCE,
      ]);
      expect(style.sources[CLUB_PACK_SOURCE]).toEqual(packSource(SAMPLE_PACK));
      expect(style.layers.find((l) => l.id === CLUB_PACK_SOURCE)!.paint).toMatchObject({
        'raster-opacity': opacity.backdrop,
      });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(opacity.backdrop).toBe(0.45);
  });

  it('on a phone or tablet: the Card alone on the page, no map band, a 16 px email field', async () => {
    renderSignInPage();
    const email = await screen.findByLabelText(signInCopy.email);
    // The map's pane shows from the desktop width only.
    const pane = document.querySelector(slot('map'))!.parentElement!;
    expect(pane.className.split(' ')).toEqual(expect.arrayContaining(['hidden', 'lg:block']));
    // The Card on the page fill; on a desktop the same block sits plain in its column.
    const card = email.closest('[data-slot="card"]')!;
    expect(card.className.split(' ')).toEqual(
      expect.arrayContaining(['p-6', 'lg:border-0', 'lg:bg-transparent', 'lg:p-0']),
    );
    // iOS zooms into a field under 16 px: the email is the field style, 16 on touch.
    expect(email.className).toContain('text-field');
    expect(uiTextScale.field.size.touch).toBe(16);
  });

  it('draws the code as one field of tabular figures, filled from the email (one-time-code)', async () => {
    renderSignInPage();
    const code = (await requestCode()) as HTMLInputElement;
    expect(code.getAttribute('autocomplete')).toBe('one-time-code');
    expect(code.className).toContain('text-code');
    expect(uiTextScale.code.tabular).toBe(true);
    expect(screen.getByRole('heading', { level: 1, name: signInCopy.checkEmail })).toBeTruthy();
  });
});

/** A Skeleton placeholder shape. */
const SKELETON = '[data-slot="skeleton"]';

/** Whether `el` or a box around it has the page's side gutters (PAGE_GUTTER_X). */
const inPageGutters = (el: Element) => {
  const gutters = PAGE_GUTTER_X.split(' ');
  for (let box: Element | null = el; box; box = box.parentElement)
    if (gutters.every((c) => box.classList.contains(c))) return true;
  return false;
};

/** Stands and zones' placeholder tables (drawn once the delay is over), beside its map. */
const placesList = (el: Element) => el.querySelector('[data-shape="places-list"]');

/**
 * A paid club this device has seen, so Billing's placeholder draws its cards (with none it
 * draws none: billing.test.tsx).
 */
const rememberPaidClub = () =>
  rememberBillingShape('club', { plan: 'paid', notice: null, offer: null });

describe('loading', () => {
  afterEach(() => vi.useRealTimers());

  it.each<[LoadingLayout, string]>([
    ['table', '[data-shape="table"] [data-slot="skeleton"]'],
    ['stats', '[data-shape="tile"]'],
    ['club', '[data-shape="map"]'],
    ['panel', '[data-shape="needs-you"] [data-shape="row"]'],
    ['billing', '[data-shape="card"]'],
    ['page', '[data-shape="title"]'],
  ])(
    'shows nothing for 200 ms, then the %s skeleton, with a polite status throughout',
    (layout, shape) => {
      rememberPaidClub();
      vi.useFakeTimers();
      const { container } = render(<Loading layout={layout} />);
      const status = within(container).getByRole('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(container.querySelector(SKELETON)).toBeNull();
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS - 1);
      });
      expect(container.querySelector(SKELETON)).toBeNull();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(container.querySelector(shape)).toBeTruthy();
      // The shapes are hidden from screen readers, which hear the status once.
      for (const el of container.querySelectorAll(SKELETON))
        expect(el.closest('[aria-hidden="true"]')).toBeTruthy();
    },
  );

  // UI review 2026-12-09: My club's cold load went blank, a three-bar stub, grey, then an olive
  // map. Its placeholder is the view as it lands: the map in its stored style's own ground, the
  // sheet's peek with its header row, and the side panel's Needs you rows.
  it("draws My club's view as it lands: the style's ground, the sheet's header row and Needs you rows", () => {
    vi.useFakeTimers();
    const { container } = render(<Loading layout="club" />);
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    const map = container.querySelector<HTMLElement>('[data-shape="map"]')!;
    expect(map.classList).toContain('bg-(--map-style-ground)');
    expect(map.getAttribute(MAP_STYLE_ATTRIBUTE)).toBe(
      mapStyleIdOf(CLUB_MAP_LAYER_CHOICES, 'light'),
    );
    expect(map.querySelector(SKELETON)).toBeNull();
    const sheet = container.querySelector<HTMLElement>('[data-shape="sheet"]')!;
    for (const c of sheetFrame.split(' ')) expect(sheet.classList).toContain(c);
    expect(sheet.querySelector('[data-shape="sheet-head"] [data-shape="chip"]')).toBeTruthy();
    const panel = container.querySelector('[data-shape="panel"]')!;
    expect(panel.querySelectorAll('[data-shape="needs-you"] [data-shape="row"]')).toHaveLength(3);
  });

  it("draws a kept session's cold load in the shell's frame, the page's own placeholder inside", () => {
    vi.useFakeTimers();
    openAt(pageHref('club'));
    const { container } = render(<ShellSkeleton />);
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    const inset = container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')!;
    for (const c of SHELL_INSET.split(' ')) expect(inset.classList).toContain(c);
    expect(inset.querySelector('[data-slot="loading"]')!.getAttribute('data-layout')).toBe('club');
    // The tab bar's tabs and its More, in the tab bar's own row.
    expect(container.querySelectorAll(`.h-tab-bar > div`)).toHaveLength(TAB_PAGES.length + 1);
    // Each with its real word (UI review 2026-12-09, second pass).
    expect(container.querySelector(`.h-tab-bar`)!.textContent).toContain(PAGES[0].label);
  });

  it('knows a kept session synchronously, and reads blocked storage as none', () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null } as Storage;
    expect(hasKeptSession(() => storage)).toBe(false);
    kept.set(SECURE_KEYS.webClubRefreshToken, 'r');
    expect(hasKeptSession(() => storage)).toBe(true);
    expect(
      hasKeptSession(() => {
        throw new Error('blocked');
      }),
    ).toBe(false);
  });

  it("draws Billing's plan card beside its invoices, in the page's own grid", () => {
    rememberPaidClub();
    vi.useFakeTimers();
    const { container } = render(<Loading layout="billing" />);
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    // Under what needs attention (a paid club: none).
    const grid = container.querySelector<HTMLElement>('[data-shape="billing"] > :last-child')!;
    for (const c of BILLING_GRID.split(' ')) expect(grid.classList).toContain(c);
    expect(
      [...grid.querySelectorAll(`[${STEADY_ATTRIBUTE}]`)].map((card) =>
        card.getAttribute(STEADY_ATTRIBUTE),
      ),
    ).toEqual(['plan', 'invoices']);
  });

  it('draws skeleton table rows at the table row height, and keeps every skeleton still under reduced motion', () => {
    vi.useFakeTimers();
    const { container } = render(<Loading layout="table" />);
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    const rows = container.querySelectorAll('[data-shape="table"] > div');
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.classList.contains('h-table-row')).toBe(true);
    for (const el of container.querySelectorAll(SKELETON))
      expect(el.classList.contains('motion-reduce:animate-none')).toBe(true);
  });

  // UAT 2026-12-04: on a phone Stands and zones' placeholder ran edge to edge, then its page
  // came in 16 px from each side. Every placeholder but a map's sits in the page's gutters.
  it.each(PAGES.map((p) => p.path))(
    'keeps every placeholder on %s in the page gutters while it loads',
    async (path) => {
      rememberPaidClub();
      const client = fakeClubClient(sampleData());
      // Every call by its name (one type for them all: the client's own union is too wide).
      const calls = client as unknown as Record<string, () => Promise<never>>;
      for (const [name, value] of Object.entries(client))
        if (typeof value === 'function')
          vi.spyOn(calls, name).mockImplementation(() => new Promise<never>(() => undefined));
      const seen: HTMLElement[] = [];
      const outside: string[] = [];
      const check = () => {
        for (const el of document.querySelectorAll<HTMLElement>('[data-slot="loading"]')) {
          if (seen.includes(el)) continue;
          // A map runs edge to edge; Stands and zones' tables keep the gutters beside its map.
          if (el.dataset.layout === 'club' || el.dataset.layout === 'panel') {
            seen.push(el);
            continue;
          }
          const inner = el.dataset.layout === 'places' ? placesList(el) : el;
          if (!inner) continue; // its tables are not drawn yet: look again on the next change
          seen.push(el);
          if (!inPageGutters(inner)) outside.push(el.dataset.layout!);
        }
      };
      const observer = new MutationObserver(check);
      observer.observe(document.body, { childList: true, subtree: true });
      try {
        openAt(pageHref(path));
        const session = new ClubSession(fakeCognitoAuth(), memoryTokenStore(fakeTokens()));
        render(<App session={session} api={adminApi(client, session)} />);
        check();
        await waitFor(() => {
          check();
          expect(document.querySelector(`[data-slot="loading"] ${SKELETON}`)).toBeTruthy();
        });
      } finally {
        observer.disconnect();
      }
      expect(seen.length).toBeGreaterThan(0);
      expect(outside).toEqual([]);
    },
  );

  it('pads the placeholder that stands in for a page with nothing around it', () => {
    const { container } = render(<Loading padded />);
    expect(inPageGutters(container.querySelector('[data-slot="loading"]')!)).toBe(true);
    // A map page's code loading gets it; a page in the shell's column already has the gutters.
    expect(PAGES.filter(bleeds).map((p) => p.path)).toEqual(['club', 'stands']);
  });

  it('has no "Loading…" line left anywhere', async () => {
    const client = fakeClubClient(sampleData());
    const never = () => new Promise<never>(() => undefined);
    vi.spyOn(client, 'listMembers').mockImplementation(never);
    window.location.hash = '#/roster';
    const session = new ClubSession(fakeCognitoAuth(), memoryTokenStore(fakeTokens()));
    render(<App session={session} api={adminApi(client)} />);
    await screen.findByRole('heading', { level: 1, name: 'Members' });
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="loading"][data-layout="table"] [data-shape="table"]'),
      ).toBeTruthy(),
    );
    expect(screen.queryByText(/Loading…/)).toBeNull();
  });
});

describe('wording', () => {
  it('calls an open stand Available, on the stands list and the map', async () => {
    expect(STAND_STATUS_LABELS.open).toBe('Available');
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('heading', { level: 1, name: 'Stands and zones' });
    // The table's status column and the map both say it.
    const table = await screen.findByRole('table', { name: 'Stands' });
    expect(within(table).getAllByText('Available').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Big Oak Ladder, Available,/ })).toBeTruthy();
    expect(screen.queryByText('Open')).toBeNull();
  });

  it('gives the season dates the same field box as the other filters', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    fireEvent.change(await screen.findByLabelText('Season'), {
      target: { value: CUSTOM_RANGE.value },
    });
    const start = await screen.findByLabelText('Season starts');
    const season = screen.getByLabelText('Season');
    // The kit's field box: the same height and edge as the Season select beside it.
    expect(start.getAttribute('data-slot')).toBe('input');
    expect(season.getAttribute('data-slot')).toBe('native-select');
    for (const c of ['h-field', 'rounded-md']) {
      expect(start.classList.contains(c)).toBe(true);
      expect(season.classList.contains(c)).toBe(true);
    }
  });
});
