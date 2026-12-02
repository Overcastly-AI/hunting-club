// My club's map chrome (docs/DESIGN.md "Map chrome"): the top pill, the icon stack and its
// Layers popover, auto-hide, the bottom sheet and the desktop panel. Coverage itself is measured
// on real layout by scripts/shoot.ts; jsdom lays nothing out.
import {
  mapChrome,
  MOBILE_TAB_BAR_HEIGHT,
  SHEET_TOGGLE,
  sheetPeek,
  SHORT_MEDIA,
  sizes,
} from '@huntclub/design';
import { globalCssFor } from '../theme/global';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { BASEMAP_STORAGE_KEY, storedBasemap } from '../map/basemap';
import { renderSignedIn } from '../testing/app';
import { atTime } from '../testing/clock';
import {
  ADD_MENU,
  ground,
  openLineEditor,
  translateOf,
  usePointerEvents,
} from '../testing/mapPointer';
import { DRAW_PADDING } from '../map/ClubMap';
import { PLACES_MENU_LABEL } from '../pages/MyClub';

usePointerEvents();

/** Every element laid out at a phone's map size (the map between the top bar and the tab bar). */
const phone = () =>
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 390,
    height: 724,
    left: 0,
    top: 0,
  } as DOMRect);

/** A phone on its side: only SHORT_MEDIA matches (not the desktop query). */
const onItsSide = () =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === SHORT_MEDIA,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );

const sheet = () => screen.getByRole('region', { name: 'Club panel' });
const detentOf = () =>
  ['peek', 'half', 'full'].find((d) => sheet().classList.contains(`map-sheet--${d}`));
const plan = () => ground().closest('.plan')!;

/** On a desktop (from the desktop breakpoint): the side panel, not the sheet. */
const desktop = () =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })),
  );

// At the sample property sunset on 2026-11-30 is 4:35 PM (22:35:55 UTC), and with the club's
// 30-minute grace a hunter is overdue at 5:05 PM.
/** Midday at the sample property: hours before the overdue time pins the chrome. */
const MIDDAY = '2026-11-30T18:00:00Z';
/** 4:39 PM at the sample property: inside the half hour before overdue, the chrome is pinned. */
const NEAR_OVERDUE = '2026-11-30T22:39:00Z';

describe('the top pill', () => {
  it.each([
    [
      'counts down in the last three hours before sunset',
      '2026-11-30T20:36:00Z',
      'Sunset in 2h',
      'Sunset in 2 hours',
    ],
    ['gives the sunset time before that', MIDDAY, 'Sunset 4:35 PM', 'Sunset 4:35 PM'],
  ])('%s: "%s" shows "%s"', async (_, iso, short, spoken) => {
    atTime(iso);
    await renderSignedIn();
    const next = plan().querySelector('.map-pill .map-pill__next')!;
    expect(next.querySelector('[aria-hidden="true"]')?.textContent ?? next.textContent).toBe(short);
    expect(next.querySelector('.visually-hidden')?.textContent ?? next.textContent).toBe(spoken);
  });

  it('shows only the next time (the app bar names the club) and drops the conditions card', async () => {
    atTime('2026-11-30T20:36:00Z');
    await renderSignedIn();
    // The club's name is the page's heading for screen readers, not on the pill.
    const heading = screen.getByRole('heading', { level: 1, name: 'Oak Ridge Hunt Club' });
    expect(heading.classList.contains('visually-hidden')).toBe(true);
    const pill = plan().querySelector('.map-pill')!;
    expect(pill.textContent).not.toContain('Oak Ridge Hunt Club');
    expect(pill.textContent).not.toMatch(/shooting|first light|last light/i);
    const toggle = within(pill as HTMLElement).getByRole('button', {
      name: /^Today at the property, /,
    });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(
      within(pill as HTMLElement).getByRole('list', { name: 'Conditions today' }),
    ).toBeTruthy();
    // Esc closes it and gives focus back.
    fireEvent.keyDown(toggle, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });
});

describe('the icon stack', () => {
  it('is icon buttons with names: Layers, the split zoom and Find me', async () => {
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition: vi.fn() } });
    await renderSignedIn();
    const stack = within(screen.getByRole('group', { name: 'Map controls' }));
    for (const name of ['Layers', 'Zoom in', 'Zoom out', 'Find me']) {
      const button = stack.getByRole('button', { name });
      expect(button.getAttribute('aria-label')).toBe(name);
      expect(button.textContent).toBe('');
    }
    // No labelled tray and no basemap buttons on the map itself.
    expect(stack.queryByRole('radio')).toBeNull();
    expect(stack.queryByRole('button', { name: 'Fit property' })).toBeNull();
  });

  it('opens Layers beside the stack with only the basemap, stands and areas, and Fit property', async () => {
    await renderSignedIn();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const panel = screen.getByRole('group', { name: 'Map layers' });
    const layers = within(panel);
    // To the left of the stack, so it never covers the stack or Find me.
    expect(panel.classList.contains('ui-popover__panel--left-start')).toBe(true);
    expect(
      layers.getAllByRole('radio').map((r) => r.getAttribute('aria-label') ?? r.textContent),
    ).toHaveLength(2);
    expect(layers.getByRole('radio', { name: 'Aerial' })).toBeTruthy();
    expect(layers.getAllByRole('switch')).toHaveLength(2);
    expect(layers.getAllByRole('button').map((b) => b.textContent)).toEqual(['Fit property']);
    expect(layers.queryByRole('link')).toBeNull();
    expect(panel.textContent).not.toMatch(/Map pack|property line/);
    const stands = () => screen.queryByRole('group', { name: 'Stands' });
    expect(stands()!.querySelectorAll('.plan__stand')).toHaveLength(3);
    fireEvent.click(layers.getByRole('switch', { name: 'Stands' }));
    expect(stands()!.querySelectorAll('.plan__stand')).toHaveLength(0);
    fireEvent.click(layers.getByRole('switch', { name: 'Areas' }));
    expect(ground().querySelectorAll('.plan__area')).toHaveLength(0);
  });

  it('closes Layers on a tap on the map and on Esc', async () => {
    await renderSignedIn();
    const open = () => fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const isOpen = () => screen.queryByRole('group', { name: 'Map layers' }) !== null;
    open();
    expect(isOpen()).toBe(true);
    fireEvent.pointerDown(ground(), { clientX: 300, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(ground(), { clientX: 300, clientY: 300, pointerId: 1 });
    expect(isOpen()).toBe(false);
    open();
    // Esc with focus on the map, not in the popover.
    fireEvent.keyDown(ground(), { key: 'Escape' });
    expect(isOpen()).toBe(false);
  });

  it('remembers Topo or Aerial in this browser across reloads', async () => {
    localStorage.removeItem(BASEMAP_STORAGE_KEY);
    const { unmount } = await renderSignedIn();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Topo' }));
    expect(localStorage.getItem(BASEMAP_STORAGE_KEY)).toBe('topo');
    unmount();
    await renderSignedIn();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    expect((screen.getByRole('radio', { name: 'Topo' }) as HTMLInputElement).checked).toBe(true);
    // The line is drawn stronger on Topo's light paper.
    expect(plan().classList.contains('plan--light')).toBe(true);
    expect(ground().querySelector('.plan__line-halo')).toBeTruthy();
    localStorage.removeItem(BASEMAP_STORAGE_KEY);
    // Storage that throws (private mode) falls back to Aerial.
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(storedBasemap('aerial')).toBe('aerial');
  });
});

describe('auto-hide', () => {
  afterEach(() => vi.useRealTimers());

  // Each test fixes the clock (the chrome is pinned near the overdue time, so the wall clock
  // would decide the result) and, once rendered, drives the idle timer with fake timers.
  it('brings the chrome back 1.5 s after the last move, however long the map kept moving', async () => {
    atTime(MIDDAY);
    await renderSignedIn();
    vi.useFakeTimers();
    const { idleMs } = mapChrome.autoHide;
    // A pan, a wheel zoom and another pan, each before the chrome came back.
    fireEvent.keyDown(ground(), { key: 'ArrowLeft' });
    act(() => vi.advanceTimersByTime(idleMs - 200));
    fireEvent.wheel(ground(), { deltaY: -100, clientX: 100, clientY: 100 });
    act(() => vi.advanceTimersByTime(idleMs - 200));
    fireEvent.keyDown(ground(), { key: 'ArrowUp' });
    expect(plan().classList.contains('plan--moving')).toBe(true);
    // Nothing but time since the last move: not back a millisecond early, back right on time.
    act(() => vi.advanceTimersByTime(idleMs - 1));
    expect(plan().classList.contains('plan--moving')).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(plan().classList.contains('plan--moving')).toBe(false);
  });

  it('fades the chrome while the map moves and brings it back after 1.5 s still, or on a tap', async () => {
    atTime(MIDDAY);
    await renderSignedIn();
    vi.useFakeTimers();
    fireEvent.keyDown(ground(), { key: 'ArrowLeft' });
    expect(plan().classList.contains('plan--moving')).toBe(true);
    // The pill, the stack and the footer line fade; the sheet is outside the map and never does.
    for (const piece of ['.map-pill', '.map-stack', '.plan__footer'])
      expect(plan().querySelector(piece)!.classList.contains('map-fade')).toBe(true);
    expect(sheet().closest('.plan')).toBeNull();
    act(() => vi.advanceTimersByTime(mapChrome.autoHide.idleMs - 1));
    expect(plan().classList.contains('plan--moving')).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(plan().classList.contains('plan--moving')).toBe(false);
    // A tap brings it back at once.
    fireEvent.keyDown(ground(), { key: '+' });
    expect(plan().classList.contains('plan--moving')).toBe(true);
    fireEvent.pointerDown(ground(), { clientX: 50, clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(ground(), { clientX: 50, clientY: 50, pointerId: 1 });
    expect(plan().classList.contains('plan--moving')).toBe(false);
  });

  it('keeps the chrome up in the half hour before a hunter is overdue', async () => {
    atTime(NEAR_OVERDUE);
    await renderSignedIn();
    vi.useFakeTimers();
    fireEvent.keyDown(ground(), { key: 'ArrowLeft' });
    expect(plan().classList.contains('plan--moving')).toBe(false);
  });
});

describe('the bottom sheet (phones and tablets)', () => {
  it('peeks with what the admin acts on, and a Needs you chip that opens the list', async () => {
    phone();
    // Sunset at the sample property is 4:35 PM; the club's grace is 30 minutes.
    atTime('2026-11-30T20:36:00Z');
    await renderSignedIn();
    const handle = within(sheet().querySelector('.map-sheet__handle') as HTMLElement);
    await waitFor(() => expect(handle.getByRole('button', { name: /needs? you$/ })).toBeTruthy());
    expect(handle.getByText('Overdue at 5:05 PM')).toBeTruthy();
    // The stand and area counts are in the body, not the peek.
    expect(handle.queryByText(/stands/)).toBeNull();
    expect(within(sheet()).getByText('640 acres, 3 stands, 2 areas')).toBeTruthy();
    const chip = handle.getByRole('button', { name: /needs? you$/ });
    const needs = await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
    expect(chip.textContent).toBe(
      `${needs.textContent!.match(/\d+$/)![0]} ${needs.textContent!.endsWith(' 1') ? 'needs' : 'need'} you`,
    );
    // Scrolled down the body (a banner or the editor above it): the chip brings Needs you to
    // the body's top, with its heading focused, at half.
    const body = sheet().querySelector('.map-sheet__body') as HTMLElement;
    // jsdom lays nothing out, so the body's scroll is kept here.
    let scrolled = 0;
    Object.defineProperty(body, 'scrollTop', { get: () => scrolled, set: (v) => (scrolled = v) });
    const placeAt = (el: Element, top: number) =>
      Object.defineProperty(el, 'getBoundingClientRect', { value: () => ({ top }) as DOMRect });
    placeAt(needs, 500);
    placeAt(body, 380);
    fireEvent.click(chip);
    expect(detentOf()).toBe('half');
    expect(document.activeElement).toBe(needs);
    expect(body.scrollTop).toBe(120);
  });

  it('keeps the map where it is when the sheet rises (no refit)', async () => {
    phone();
    await renderSignedIn();
    await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
    const zoom = () => ground().getAttribute('data-zoom');
    const at = zoom();
    const more = () => within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more });
    fireEvent.click(more());
    expect(detentOf()).toBe('half');
    expect(zoom()).toBe(at);
    fireEvent.click(more());
    fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.less }));
    expect(zoom()).toBe(at);
  });

  it('moves between peek, half and full; at full it covers the map with its own header', async () => {
    phone();
    await renderSignedIn();
    expect(detentOf()).toBe('peek');
    const more = within(sheet()).getByRole('button', { name: 'Show more' });
    fireEvent.click(more);
    expect(detentOf()).toBe('half');
    expect(plan().classList.contains('plan--covered')).toBe(false);
    fireEvent.click(more);
    expect(detentOf()).toBe('full');
    // The pill, the stack and the footer line hide. Only the grabber and Show less head the
    // sheet: the app bar already names the club, so the sheet never repeats it.
    expect(plan().classList.contains('plan--covered')).toBe(true);
    for (const piece of ['.map-pill', '.map-stack', '.plan__footer'])
      expect(plan().querySelector(piece)!.classList.contains('map-fade')).toBe(true);
    const handle = sheet().querySelector('.map-sheet__handle') as HTMLElement;
    const header = within(handle);
    expect(header.queryByRole('heading')).toBeNull();
    expect(handle.textContent).toBe('');
    expect(handle.querySelector('.map-sheet__grabber')).toBeTruthy();
    expect(header.queryByRole('button', { name: /needs? you$/ })).toBeNull();
    const less = within(sheet()).getByRole('button', { name: 'Show less' });
    fireEvent.keyDown(less, { key: 'ArrowDown' });
    expect(detentOf()).toBe('half');
    expect(plan().classList.contains('plan--covered')).toBe(false);
    fireEvent.keyDown(within(sheet()).getByRole('button', { name: 'Show more' }), {
      key: 'ArrowDown',
    });
    expect(detentOf()).toBe('peek');
  });

  it('Show less at full lowers the sheet to half, as in the app', async () => {
    phone();
    await renderSignedIn();
    const more = () => within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more });
    fireEvent.click(more());
    fireEvent.click(more());
    expect(detentOf()).toBe('full');
    fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.less }));
    expect(detentOf()).toBe('half');
    expect(plan().classList.contains('plan--covered')).toBe(false);
  });

  it('follows a drag of its handle zone and settles on a detent', async () => {
    phone();
    await renderSignedIn();
    const handle = sheet().querySelector('.map-sheet__handle')!;
    fireEvent.pointerDown(handle, { clientX: 200, clientY: 690, pointerId: 4 });
    fireEvent.pointerMove(handle, { clientX: 200, clientY: 500, pointerId: 4 });
    expect(sheet().classList.contains('map-sheet--dragging')).toBe(true);
    fireEvent.pointerMove(handle, { clientX: 200, clientY: 380, pointerId: 4 });
    fireEvent.pointerUp(handle, { clientX: 200, clientY: 380, pointerId: 4 });
    expect(sheet().classList.contains('map-sheet--dragging')).toBe(false);
    expect(detentOf()).toBe('half');
  });

  it.each(['mouse', 'touch'] as const)(
    'drags down from full with a %s, slowly or with a flick',
    async (pointerType) => {
      phone();
      await renderSignedIn();
      const handle = sheet().querySelector('.map-sheet__handle')!;
      const press = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', y: number, t: number) =>
        fireEvent[type](handle, {
          clientX: 200,
          clientY: y,
          pointerId: 7,
          pointerType,
          timeStamp: t,
        });
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      expect(detentOf()).toBe('full');
      // Full is 88% of 724 (637), its top at 87; a slow drag to 400 leaves 324 px: half (362).
      press('pointerDown', 100, 0);
      press('pointerMove', 250, 500);
      expect(sheet().classList.contains('map-sheet--dragging')).toBe(true);
      press('pointerMove', 400, 1000);
      press('pointerUp', 400, 1000);
      expect(detentOf()).toBe('half');
      // Back to full, then a quick flick down moves one detent.
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      expect(detentOf()).toBe('full');
      press('pointerDown', 100, 2000);
      press('pointerMove', 160, 2020);
      press('pointerUp', 160, 2020);
      expect(detentOf()).toBe('half');
    },
  );

  it('raised while placing a stand, opens at its top: the stand name and type first', async () => {
    phone();
    await renderSignedIn();
    const body = sheet().querySelector('.map-sheet__body') as HTMLElement;
    let scrolled = 0;
    Object.defineProperty(body, 'scrollTop', { get: () => scrolled, set: (v) => (scrolled = v) });
    fireEvent.click(await within(sheet()).findByRole('button', { name: ADD_MENU }));
    fireEvent.click(screen.getByRole('button', { name: 'Add stand' }));
    expect(detentOf()).toBe('peek');
    // Scrolled down the panel earlier (the list under the editor's fields).
    scrolled = 240;
    fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more }));
    expect(detentOf()).toBe('half');
    expect(scrolled).toBe(0);
    const fields = sheet().querySelector('.map-sheet__body .draw__fields')!;
    expect(within(fields as HTMLElement).getByText('Stand name')).toBeTruthy();
    expect(within(fields as HTMLElement).getByText('Type')).toBeTruthy();
  });

  it('rises when focus moves into it, so nothing focused is out of sight', async () => {
    phone();
    await renderSignedIn();
    expect(detentOf()).toBe('peek');
    // The "+" menu shows once the club's places have loaded (after the heading): wait for it.
    (await within(sheet()).findByRole('button', { name: ADD_MENU })).focus();
    await waitFor(() => expect(detentOf()).toBe('half'));
  });
});

describe('on a phone on its side (SHORT_MEDIA)', () => {
  /** The sheet's parent's map-chrome variable, in px (MapSheet sets them from sheetLayout). */
  const shifted = (name: string) => parseFloat(sheet().parentElement!.style.getPropertyValue(name));
  const sideWidth = mapChrome.sheet.side.width;

  it('is a side sheet: its footer line beside it, never lifted, the map open at full', async () => {
    onItsSide();
    try {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        width: 852,
        height: 289,
        left: 0,
        top: 0,
      } as DOMRect);
      await renderSignedIn();
      expect(detentOf()).toBe('peek');
      await waitFor(() => expect(shifted('--map-footer-shift')).toBe(sideWidth));
      expect(shifted('--map-footer-lift')).toBe(0);
      expect(shifted('--map-pill-shift')).toBe(0);
      expect(sheetPeek('web', true)).toBeLessThan(sheetPeek('web'));
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      expect(detentOf()).toBe('half');
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      expect(detentOf()).toBe('full');
      // Full stands beside the map, not over it: the chrome stays and the pill moves beside it.
      expect(plan().classList.contains('plan--covered')).toBe(false);
      await waitFor(() => expect(shifted('--map-pill-shift')).toBe(sideWidth));
      expect(plan().querySelector('.map-pill')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Layers' })).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('places a stand with the sheet at its peek: Put at the cross in reach, the map open', async () => {
    onItsSide();
    try {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        width: 734,
        height: 239,
        left: 0,
        top: 0,
      } as DOMRect);
      await renderSignedIn();
      fireEvent.click(await within(sheet()).findByRole('button', { name: ADD_MENU }));
      fireEvent.click(screen.getByRole('button', { name: 'Add stand' }));
      await waitFor(() => expect(detentOf()).toBe('peek'));
      const handle = sheet().querySelector('.map-sheet__handle') as HTMLElement;
      expect(within(handle).getByRole('button', { name: 'Put at the cross' })).toBeTruthy();
      // The cross: the middle of the open map, clear of the pill and the sheet's peek.
      const d = plan().querySelector('.draw__cross')!.getAttribute('d')!;
      const [, y] = /M[\d.-]+ ([\d.-]+) H/.exec(d)!.map(Number);
      const pillBottom = mapChrome.inset + mapChrome.pill.height;
      expect(y).toBeGreaterThan(pillBottom);
      expect(y).toBeLessThan(239 - sheetPeek('web', true));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('opens an editor with the property filling the open map beside the side sheet', async () => {
    onItsSide();
    try {
      const map = { width: 734, height: 239 };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        ...map,
        left: 0,
        top: 0,
      } as DOMRect);
      // jsdom has no layout: the map is its fallback size unless told (useElementSize).
      await renderSignedIn();
      await openLineEditor('Edit property line');
      const points = [...document.querySelectorAll('.draw__corner')].map(translateOf);
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      // Beside the sheet's column, top to bottom of the map, touching the padding up and down.
      const pad = DRAW_PADDING;
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(sideWidth + pad - 0.5);
      expect(Math.max(...xs)).toBeLessThanOrEqual(map.width - pad + 0.5);
      expect(Math.min(...ys)).toBeCloseTo(pad, 0);
      expect(Math.max(...ys)).toBeCloseTo(map.height - pad, 0);
      // No two corners' dots touch.
      for (const [i, a] of points.entries())
        for (const b of points.slice(i + 1))
          expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(2 * 12);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fits a saved area itself into the open map when its editor opens, never a speck', async () => {
    onItsSide();
    try {
      const map = { width: 814, height: 276 };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        ...map,
        left: 0,
        top: 0,
      } as DOMRect);
      await renderSignedIn();
      fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more }));
      fireEvent.click(await screen.findByRole('button', { name: 'Edit North 40' }));
      const points = [...document.querySelectorAll('.draw__corner')].map(translateOf);
      const ys = points.map((p) => p[1]);
      const xs = points.map((p) => p[0]);
      // The area fills the open map's height beside the sheet, corners well apart.
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(map.height - 2 * DRAW_PADDING - 2);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(sideWidth + DRAW_PADDING - 0.5);
      for (const [i, a] of points.entries())
        for (const b of points.slice(i + 1))
          expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(sizes.minTapTarget);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('opens with the property filling most of the open map beside the sheet', async () => {
    onItsSide();
    try {
      const map = { width: 734, height: 239 };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        ...map,
        left: 0,
        top: 0,
      } as DOMRect);
      await renderSignedIn();
      await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
      const d = ground().querySelector('.plan__line')!.getAttribute('d')!;
      const ys = [...d.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map((m) => Number(m[1]));
      // Two thirds of the map's height and more (it was 72 px tall in a 239 px map).
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan((map.height * 2) / 3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('styles the short peek and the short tab bar from the shared constants, keeping 48 px targets', () => {
    const css = globalCssFor('/font.woff2');
    // Every rule inside a SHORT_MEDIA block, up to the next media rule.
    const short = css
      .split(`@media ${SHORT_MEDIA} {`)
      .slice(1)
      .map((part) => part.split('@media')[0])
      .join('\n');
    expect(short).toContain(`--map-chrome-sheet-peek: ${sheetPeek('web', true)}px;`);
    expect(short).toContain(`--shell-tab-bar: ${MOBILE_TAB_BAR_HEIGHT.short}px;`);
    expect(short).toMatch(/\.map-sheet__handle \{[^}]*padding-top: 0/);
    // The side sheet: docked bottom left, the side width (never wider than the map).
    expect(short).toMatch(
      /\.map-sheet \{[^}]*right: auto;[^}]*width: min\(var\(--map-chrome-sheet-side-width\), 100%\)/,
    );
    expect(short).toMatch(/\.shell-nav__item \{[^}]*flex-direction: row/);
    // The peek is the 48 px handle zone, never less; the tab bar is one tap target tall.
    expect(sheetPeek('web', true)).toBe(mapChrome.sheet.handleZone);
    expect(MOBILE_TAB_BAR_HEIGHT.short).toBeGreaterThanOrEqual(sizes.minTapTarget);
  });
});

describe('on a desktop', () => {
  it('keeps the conditions in the side panel, always shown, and has no pill over the map', async () => {
    desktop();
    await renderSignedIn();
    const panel = within(screen.getByRole('complementary', { name: 'Club panel' }));
    expect(panel.getByRole('heading', { level: 2, name: 'Today' })).toBeTruthy();
    expect(panel.getByRole('list', { name: 'Conditions today' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Club panel' })).toBeNull();
    expect(plan().querySelector('.map-pill')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Today at the property/ })).toBeNull();
    // Editing still puts Done and Cancel in the pill.
    fireEvent.click(await panel.findByRole('button', { name: ADD_MENU }));
    fireEvent.click(screen.getByRole('button', { name: 'Add stand' }));
    expect(plan().querySelector('.map-pill--edit')).toBeTruthy();
  });

  it('keeps each explainer to one line: Out now with its link, the overdue alert with details', async () => {
    desktop();
    await renderSignedIn();
    const outNow = (await screen.findByRole('heading', { level: 2, name: 'Out now' })).closest(
      'section',
    )!;
    const line = outNow.querySelector('p')!;
    expect(line.classList.contains('side-section__one-line')).toBe(true);
    expect(within(line).getByRole('link', { name: 'Get the app' })).toBeTruthy();
    const overdue = screen.getByText(/^Overdue alert at sunset \+ \d+ min\.$/);
    expect(overdue.classList.contains('side-section__one-line')).toBe(true);
    const css = globalCssFor('/font.woff2');
    expect(css).toMatch(
      /\.side-section__one-line \{[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/,
    );
  });
});

describe('the panel (and the sheet body)', () => {
  it('heads Stands and areas with one row: the title and one "+" menu, the property line in it', async () => {
    desktop();
    await renderSignedIn();
    const title = await screen.findByRole('heading', { level: 2, name: 'Stands and areas' });
    const head = within(title.parentElement!);
    expect(
      head.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent),
    ).toEqual([ADD_MENU]);
    // "+ Add": its word shows, and starts its name.
    expect(head.getByRole('button', { name: ADD_MENU }).textContent).toBe(PLACES_MENU_LABEL);
    expect(ADD_MENU.startsWith(PLACES_MENU_LABEL)).toBe(true);
    fireEvent.click(head.getByRole('button', { name: ADD_MENU }));
    const menu = within(screen.getByRole('group', { name: ADD_MENU }));
    expect(menu.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Add stand',
      'Add area',
      'Edit property line',
    ]);
    // The club summary keeps Members, never the stand and area counts again.
    const summary = within(screen.getByRole('list', { name: 'Club summary' }));
    expect(summary.queryByText(/^(Stands|Areas)$/)).toBeNull();
    expect(summary.getByText('Members')).toBeTruthy();
    // A row per stand and area: its icon, its name and a chevron.
    const rows = within(screen.getByRole('list', { name: 'Stands and areas' })).getAllByRole(
      'button',
    );
    expect(rows.map((r) => r.textContent)).toEqual([
      'Creek Stand',
      'Big Oak Ladder',
      'Field Blind',
      'North 40',
      'Creek Bottom',
    ]);
    for (const row of rows) expect(row.querySelectorAll('svg')).toHaveLength(2);
    // A stand's row opens its details, as the map does.
    fireEvent.click(rows[1]!);
    expect(await screen.findByRole('dialog', { name: 'Big Oak Ladder' })).toBeTruthy();
  });

  it('folds the map key away under one line, off the map', async () => {
    desktop();
    await renderSignedIn();
    const key = (await screen.findByText('Map key')).closest('details')!;
    expect(key.open).toBe(false);
    expect(key.closest('.plan')).toBeNull();
    expect([...key.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'Property line',
      'Club area',
      'Stand',
      'Stand you opened',
    ]);
    expect(key.querySelector('.plan__line')).toBeTruthy();
    expect(key.querySelector('.plan__area')).toBeTruthy();
  });
});

describe('stands on the map', () => {
  it('are 32 px markers with a 48 px tap target', async () => {
    await renderSignedIn();
    const stands = screen.getByRole('group', { name: 'Stands' });
    for (const stand of stands.querySelectorAll('.plan__stand')) {
      expect(Number(stand.querySelector('.plan__stand-box')!.getAttribute('width'))).toBe(
        mapChrome.labels.marker,
      );
      expect(Number(stand.querySelector('.plan__stand-hit')!.getAttribute('width'))).toBe(48);
    }
  });
});
