// Pointer and map helpers for tests that tap, drag and read positions on the club map (jsdom
// lays nothing out: every map is its 960 by 640 fallback, at the page's top left).
import { fireEvent, screen } from '@testing-library/react';
import { slot } from '../map/slots';
import { PLACES_MENU } from '../pages/MyClub';
import { pressMenuTrigger } from './shell';

/**
 * jsdom's PointerEvent drops the mouse fields (clientX, button) a test gives it: a MouseEvent
 * with a pointerId stands in, as browsers' PointerEvent is.
 */
class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  constructor(
    type: string,
    init: MouseEventInit & { pointerId?: number; pointerType?: string; timeStamp?: number } = {},
  ) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? 'mouse';
    // A given time, so a test can make a slow drag or a flick.
    if (init.timeStamp !== undefined)
      Object.defineProperty(this, 'timeStamp', { value: init.timeStamp });
  }
}

/** Installs the stand-in PointerEvent around each test of the calling file. */
export function usePointerEvents() {
  beforeEach(() => vi.stubGlobal('PointerEvent', TestPointerEvent));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}

/** The fallback size every map has in tests. */
export const MAP_W = 960;
export const MAP_H = 640;

/** The ground of My club's map (the picture that takes taps and drags). */
export const ground = () => screen.getByRole('img', { name: /^Map of Oak Ridge Hunt Club/ });

/** A tap (press and release without moving) on the map's ground at (x, y). */
export function tap(x: number, y: number) {
  fireEvent.pointerDown(ground(), { clientX: x, clientY: y, pointerId: 1 });
  fireEvent.pointerUp(ground(), { clientX: x, clientY: y, pointerId: 1 });
}

/**
 * Drags an element on the map from where it is by (dx, dy), in two moves: with the mouse, or a
 * finger (`touch`, as on a phone).
 */
export function drag(
  el: Element,
  dx: number,
  dy: number,
  pointerType: 'mouse' | 'touch' = 'mouse',
) {
  const [x, y] = translateOf(el);
  const at = (f: number) => ({
    clientX: x + dx * f,
    clientY: y + dy * f,
    pointerId: 2,
    pointerType,
  });
  fireEvent.pointerDown(el, at(0));
  fireEvent.pointerMove(el, at(0.5));
  fireEvent.pointerMove(el, at(1));
  fireEvent.pointerUp(el, at(1));
}

/** A finger's tap (press and release without moving) on a map target, as on a phone. */
export function touchTap(el: Element) {
  const [x, y] = translateOf(el);
  const at = { clientX: x, clientY: y, pointerId: 3, pointerType: 'touch' };
  fireEvent.pointerDown(el, at);
  fireEvent.pointerUp(el, at);
}

/** Where a map marker or corner is: its group's translate(x y). */
export const translateOf = (el: Element) =>
  el
    .getAttribute('transform')!
    .match(/translate\(([-\d.]+) ([-\d.]+)\)/)!
    .slice(1)
    .map(Number) as [number, number];

/** Where the cross (Add corner, Put at the cross) is drawn: its middle, from its path. */
export function crossAt(): [number, number] {
  const d = document.querySelector(slot('drawCross'))!.getAttribute('d')!;
  // "M{left} {y} H{right} M{x} {top} V{bottom}"
  const [, y, x] = d.match(/^M[-\d.]+ ([-\d.]+) H[-\d.]+ M([-\d.]+)/)!;
  return [Number(x), Number(y)];
}

/** My club's "+" menu beside Stands and areas (admins). */
export const ADD_MENU = PLACES_MENU;

/** Opens My club's "+" menu (a Radix menu: it opens from the keyboard in jsdom, see pressMenuTrigger). */
export async function openAddMenu() {
  pressMenuTrigger(await screen.findByRole('button', { name: ADD_MENU }));
  return screen.findByRole('menu');
}

/** Starts adding a stand or an area from My club's "+" menu. */
export async function addToMap(what: 'stand' | 'area') {
  await openAddMenu();
  fireEvent.click(
    screen.getByRole('menuitem', { name: what === 'stand' ? 'Add stand' : 'Add area' }),
  );
}

/** Opens the property line editor from My club's "+" menu ("Draw" or "Edit property line"). */
export async function openLineEditor(label: 'Draw property line' | 'Edit property line') {
  await openAddMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: label }));
}
