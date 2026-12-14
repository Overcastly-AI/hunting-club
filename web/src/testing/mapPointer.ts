// Pointer and map helpers for tests that tap, drag and read positions on the club map (jsdom
// lays nothing out: every map is its 960 by 640 fallback, at the page's top left).
import { EDIT_MENU } from '@huntclub/shared';
import { fireEvent, screen, within } from '@testing-library/react';
import { slot } from '../map/slots';
import { PLACES_MENU } from '../club/myClubCopy';
import { pressMenuTrigger } from './shell';

export { stubPointerEvents } from '@huntclub/ui/testing/pointer';

export { MAP_H, MAP_W } from './fakeGround';

/** The ground of My club's map (the map that takes taps, drags and the keys). */
export const ground = () =>
  screen.getByRole('application', { name: /^Map of Oak Ridge Hunt Club/ });

/**
 * The targets MapLibre pins on the (only) map: its stands and zones' names, by role and name (a
 * stand's name starts its own, a zone's ends ", zone").
 */
export const onMap = () => within(document.querySelector<HTMLElement>(slot('ground'))!);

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

/**
 * Where a map target is, in map px: its group's translate(x y), and on a marker MapLibre pins to
 * its place (a stand, a zone's name) where the marker is (its CSS translate).
 */
export function translateOf(el: Element): [number, number] {
  const [x, y] = el
    .getAttribute('transform')!
    .match(/translate\(([-\d.]+) ([-\d.]+)\)/)!
    .slice(1)
    .map(Number) as [number, number];
  const [mx, my] = markerAt(el);
  return [x + mx, y + my];
}

/** That a map target is at `at`, in map px (to the 1e-6 px MapLibre's projection rounds to). */
export function expectAt(el: Element, at: readonly [number, number]) {
  const [x, y] = translateOf(el);
  expect(x).toBeCloseTo(at[0], 6);
  expect(y).toBeCloseTo(at[1], 6);
}

/** Where the marker MapLibre pins `el` on is, in map px (its CSS translate; none: 0, 0). */
export function markerAt(el: Element): [number, number] {
  const marker = el.closest<HTMLElement>(slot('groundMarker'));
  if (!marker) return [0, 0];
  return marker.style.transform
    .match(/translate\(([-\d.e]+)px, ([-\d.e]+)px\)/)!
    .slice(1)
    .map(Number) as [number, number];
}

/** Where the cross (Add corner, Put at the cross) is drawn: its middle, from its path. */
export function crossAt(): [number, number] {
  const d = document.querySelector(slot('drawCross'))!.getAttribute('d')!;
  // "M{left} {y} H{right} M{x} {top} V{bottom}"
  const [, y, x] = d.match(/^M[-\d.]+ ([-\d.]+) H[-\d.]+ M([-\d.]+)/)!;
  return [Number(x), Number(y)];
}

/** My club's "+" menu beside Stands and zones (admins). */
export const ADD_MENU = PLACES_MENU;

/** Opens My club's "+" menu (a Radix menu: it opens from the keyboard in jsdom, see pressMenuTrigger). */
export async function openAddMenu() {
  pressMenuTrigger(await screen.findByRole('button', { name: ADD_MENU }));
  return screen.findByRole('menu');
}

/** Starts adding a stand, a zone or a property from My club's "+" menu. */
export async function addToMap(what: 'stand' | 'zone' | 'property') {
  await openAddMenu();
  const items = {
    stand: EDIT_MENU.addStand,
    zone: EDIT_MENU.addZone,
    property: EDIT_MENU.addProperty,
  } as const;
  fireEvent.click(screen.getByRole('menuitem', { name: items[what] }));
}

/**
 * The accessible name of a saved property's row in Stands and zones, as a Testing Library
 * matcher: "Edit" and the row's visible label ("Edit Home Farm · 320 acres", WCAG 2.5.3) for the
 * property named `name`.
 */
export const propertyRow =
  (name: string) =>
  (spoken: string, row: Element): boolean => {
    const shown = row.textContent ?? '';
    return shown.startsWith(`${name} `) && spoken === EDIT_MENU.edit(shown);
  };

/** Opens a saved property in its editor from its row in Stands and zones ("Edit Home Farm"). */
export async function openPropertyEditor(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: propertyRow(name) }));
}

/** Taps three corners of a triangle on the map's ground: a line that closes into a good shape. */
export function tapTriangle() {
  tap(330, 170);
  tap(630, 170);
  tap(630, 470);
}
