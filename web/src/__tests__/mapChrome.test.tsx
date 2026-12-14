// My club's map chrome (docs/DESIGN.md "Map chrome"): the top pill, the icon stack and auto-hide.
// Layers, the footer line, the sheets, the desktop panel and the night styles' surfaces have
// their own files (mapLayers*, mapFooter, mapSheet, mapSideSheet, mapPanel, mapNightSurfaces).
// Coverage itself is measured on real layout by scripts/shoot.ts; jsdom lays nothing out.
import { mapChrome, mapPictures, sizes } from '@huntclub/design';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { APP_LABELS, SEARCH_CONTROL } from '@huntclub/shared';
import { renderSignedIn } from '../testing/app';
import { atTime } from '../testing/clock';
import { ground, stubPointerEvents } from '../testing/mapPointer';
import { MIDDAY, NEAR_OVERDUE, plan, sheet } from '../testing/mapChrome';
import { slot } from '../map/slots';

stubPointerEvents();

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
    const next = plan().querySelector(slot('pillNext'))!;
    expect(next.querySelector('[aria-hidden="true"]')?.textContent ?? next.textContent).toBe(short);
    expect(next.querySelector('.sr-only')?.textContent ?? next.textContent).toBe(spoken);
  });

  it('shows only the next time (the app bar names the club) and drops the conditions card', async () => {
    atTime('2026-11-30T20:36:00Z');
    await renderSignedIn();
    // The club's name is the page's heading for screen readers, not on the pill.
    const heading = screen.getByRole('heading', { level: 1, name: 'Oak Ridge Hunt Club' });
    expect(heading.classList.contains('sr-only')).toBe(true);
    const pill = plan().querySelector(slot('pill'))!;
    expect(pill.textContent).not.toContain('Oak Ridge Hunt Club');
    expect(pill.textContent).not.toMatch(/shooting|first light|last light/i);
    // The pill is the card's trigger itself.
    const toggle = screen.getByRole('button', { name: /^Today at the property, / });
    expect(toggle).toBe(pill);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const card = document.querySelector(slot('conditions')) as HTMLElement;
    expect(within(card).getByRole('list', { name: 'Conditions today' })).toBeTruthy();
    // Esc closes it and gives focus back.
    fireEvent.keyDown(toggle, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await waitFor(() => expect(document.activeElement).toBe(toggle));
  });
});

describe('the icon stack', () => {
  it('is icon buttons with names: Layers, Search, the split zoom, Fit property and Find me', async () => {
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition: vi.fn() } });
    await renderSignedIn();
    const stack = within(screen.getByRole('group', { name: 'Map controls' }));
    const names = ['Layers', SEARCH_CONTROL, 'Zoom in', 'Zoom out', APP_LABELS.fitProperty];
    for (const name of [...names, 'Find me']) {
      const button = stack.getByRole('button', { name });
      expect(button.getAttribute('aria-label')).toBe(name);
      expect(button.textContent).toBe('');
    }
    // No labelled tray and no basemap buttons on the map itself.
    expect(stack.queryByRole('radio')).toBeNull();
  });

  // UI Director's re-review 2026-12-06: Fit property measured 36 and 40 px wide.
  it('draws every cell a full 48 px square, Fit property named by its tooltip like the rest', async () => {
    await renderSignedIn();
    expect(mapChrome.iconGroup.cell).toBe(sizes.minTapTarget);
    const stack = within(screen.getByRole('group', { name: 'Map controls' }));
    for (const button of stack.getAllByRole('button'))
      expect(button.getAttribute('class')!.split(' ')).toContain('size-(--map-chrome-icon-cell)');
    const fit = stack.getByRole('button', { name: APP_LABELS.fitProperty });
    fireEvent.keyDown(document.body, { key: 'Tab' });
    act(() => fit.focus());
    expect((await screen.findByRole('tooltip')).textContent).toBe(APP_LABELS.fitProperty);
  });
});

// UI review 2026-12-08: Find me moved the map but showed no position.
it('Find me drops your dot where you are, in a ring as wide as the fix may be off', async () => {
  const getCurrentPosition = vi.fn();
  vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
  await renderSignedIn();
  expect(document.querySelector(slot('you'))).toBeNull();
  const findMe = () =>
    within(screen.getByRole('group', { name: 'Map controls' })).getByRole('button', {
      name: 'Find me',
    });
  const fix = (accuracy: number) =>
    act(() => {
      getCurrentPosition.mock.calls.at(-1)![0]({
        coords: { longitude: -89.99, latitude: 40.0, accuracy },
      });
    });
  const ring = () => Number(document.querySelector(slot('youAccuracy'))!.getAttribute('r'));
  fireEvent.click(findMe());
  fix(30);
  const you = await waitFor(() => document.querySelector(slot('you'))!);
  expect(you.getAttribute('data-accuracy')).toBe('30');
  // Tokens only: the orange dot in the picture's white ring (apart from orange contours: UI
  // review 2026-12-09), the accuracy ring in the same orange, its edge over a casing in the
  // dot's ring colour, wider than the edge, so it reads over the contours (second pass).
  const { accuracy } = mapChrome.markers.you;
  const accuracyRing = you.querySelector(`${slot('youAccuracy')}`)!;
  expect(accuracyRing.getAttribute('class')).toMatch(/fill-primary stroke-primary/);
  expect(accuracyRing.getAttribute('stroke-width')).toBe(String(accuracy.width));
  const casing = you.querySelector(`${slot('youAccuracyCasing')}`)!;
  expect(casing.getAttribute('stroke')).toBe(mapPictures.dark.youRing);
  expect(casing.getAttribute('r')).toBe(accuracyRing.getAttribute('r'));
  expect(accuracy.casing).toBeGreaterThan(accuracy.width + 1);
  expect(accuracy.edge).toBe(1);
  expect(you.querySelector(slot('youDot'))!.getAttribute('stroke')).toBe(mapPictures.dark.youRing);
  expect(mapPictures.dark.youRing).toBe('#FFFFFF');
  const near = ring();
  fireEvent.click(findMe());
  fix(300);
  await waitFor(() => expect(ring()).toBeGreaterThan(near));
  // A sharp fix still shows its ring round the dot's halo.
  const { dot, halo } = mapChrome.markers.you;
  fireEvent.click(findMe());
  fix(0.1);
  await waitFor(() => expect(ring()).toBe(dot / 2 + halo));
});

/** Lets `ms` pass on the fake timers (the chrome's idle timer). */
const idle = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

// Each test fixes the clock (the chrome is pinned near the overdue time, so the wall clock
// would decide the result) and, once rendered, drives the idle timer with fake timers.
describe('auto-hide', () => {
  afterEach(() => vi.useRealTimers());

  it('brings the chrome back 1.5 s after the last move, however long the map kept moving', async () => {
    atTime(MIDDAY);
    await renderSignedIn();
    vi.useFakeTimers();
    const { idleMs } = mapChrome.autoHide;
    // A pan, a wheel zoom and another pan, each before the chrome came back.
    fireEvent.keyDown(ground(), { key: 'ArrowLeft' });
    idle(idleMs - 200);
    fireEvent.wheel(ground(), { deltaY: -100, clientX: 100, clientY: 100 });
    idle(idleMs - 200);
    fireEvent.keyDown(ground(), { key: 'ArrowUp' });
    expect(plan().hasAttribute('data-moving')).toBe(true);
    // Nothing but time since the last move: not back a millisecond early, back right on time.
    idle(idleMs - 1);
    expect(plan().hasAttribute('data-moving')).toBe(true);
    idle(1);
    expect(plan().hasAttribute('data-moving')).toBe(false);
  });

  it('fades the chrome while the map moves and brings it back after 1.5 s still, or on a tap', async () => {
    atTime(MIDDAY);
    await renderSignedIn();
    vi.useFakeTimers();
    fireEvent.keyDown(ground(), { key: 'ArrowLeft' });
    expect(plan().hasAttribute('data-moving')).toBe(true);
    // The pill, the stack and the footer line fade; the sheet is outside the map and never does.
    for (const piece of [slot('pill'), slot('controls'), slot('footer')])
      expect(
        plan().querySelector(piece)!.classList.contains('group-data-[moving]/map:opacity-0'),
      ).toBe(true);
    expect(sheet().closest(slot('map'))).toBeNull();
    idle(mapChrome.autoHide.idleMs - 1);
    expect(plan().hasAttribute('data-moving')).toBe(true);
    idle(1);
    expect(plan().hasAttribute('data-moving')).toBe(false);
    // A tap brings it back at once.
    fireEvent.keyDown(ground(), { key: '+' });
    expect(plan().hasAttribute('data-moving')).toBe(true);
    fireEvent.pointerDown(ground(), { clientX: 50, clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(ground(), { clientX: 50, clientY: 50, pointerId: 1 });
    expect(plan().hasAttribute('data-moving')).toBe(false);
  });
});

describe('auto-hide near the overdue time', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps the chrome up in the half hour before a hunter is overdue', async () => {
    atTime(NEAR_OVERDUE);
    await renderSignedIn();
    vi.useFakeTimers();
    fireEvent.keyDown(ground(), { key: 'ArrowLeft' });
    expect(plan().hasAttribute('data-moving')).toBe(false);
  });
});

describe('stands on the map', () => {
  it('are 32 px markers with a 48 px tap target', async () => {
    await renderSignedIn();
    const stands = ground();
    for (const stand of stands.querySelectorAll(slot('stand'))) {
      expect(Number(stand.querySelector(slot('standBox'))!.getAttribute('width'))).toBe(
        mapChrome.labels.marker,
      );
      expect(Number(stand.querySelector(slot('standHit'))!.getAttribute('width'))).toBe(48);
    }
  });
});
