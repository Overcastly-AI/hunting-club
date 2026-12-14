// Loading states: a table while it loads, loaded content while it loads again behind, the
// placeholder on a phone, and a run of placeholders that waits its delay once.
import { tabStops } from '@huntclub/ui/testing/kit';
import { act, render, screen } from '@testing-library/react';
import { Loadable } from '../components/Loadable';
import { BUSY } from '../testing/app';
import {
  Loading,
  LOADING_LABEL,
  LOADING_LAYOUTS,
  RUN_GAP_MS,
  SKELETON_DELAY_MS,
} from '../components/Loading';
import { PAGES } from '../shell/routes';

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
