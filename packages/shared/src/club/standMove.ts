// Picking a stand up to move it (club admins only), on the web admin's club map and in the app's
// club map editor: hold a stand (a long press, or a right-click on a desktop) to pick it up, drag
// it and let go to drop it there, with Undo after; let go without moving (or right-click) for a
// small menu: Move, Edit, Delete. Move picks it up without holding, to drag, to tap the map
// where it goes, or to Put at the cross (as Move shape to the cross moves a shape, draw.ts).
// Pure, so both platforms share the thresholds, the steps and the words, tested in Node. Each
// platform turns its own touches, pointers and keys into these steps and saves a drop through
// its own stand-edit path (the app's queued edits, the web's club API).
import { TAP_SLOP } from '../map/draw';
import { PUT_AT_CROSS, STAND_NOUN } from './standDraft';

/** How long a press on a stand is held before it is picked up, ms (both platforms). */
export const STAND_HOLD_MS = 500;

/** How long Undo is offered after a stand is dropped somewhere new, ms (both platforms). */
export const UNDO_WINDOW_MS = 10_000;

type Point = readonly [x: number, y: number];

/**
 * One press on a stand: `pressing` until it is held long enough (`lifted`, picked up) or moves
 * TAP_SLOP first (`panning`: a pan of the map, never the stand's); a lifted stand that moves
 * TAP_SLOP is `dragging`. `at` is where the pointer is now; `start` where it went down.
 */
export interface StandPress {
  phase: 'pressing' | 'lifted' | 'dragging' | 'panning';
  start: Point;
  at: Point;
}

/** A press starts: held, unless the stand is already picked up (Move), when it drags at once. */
export const pressStart = (at: Point, lifted = false): StandPress => ({
  phase: lifted ? 'lifted' : 'pressing',
  start: at,
  at,
});

/** The press was held STAND_HOLD_MS without moving: the stand is picked up. */
export const pressHeld = (press: StandPress): StandPress =>
  press.phase === 'pressing' ? { ...press, phase: 'lifted' } : press;

/** The pointer moved to `to`. */
export function pressMoved(press: StandPress, to: Point): StandPress {
  const far = Math.hypot(to[0] - press.start[0], to[1] - press.start[1]) >= TAP_SLOP;
  const phase =
    press.phase === 'pressing' && far
      ? 'panning'
      : press.phase === 'lifted' && far
        ? 'dragging'
        : press.phase;
  return { ...press, phase, at: to };
}

/** The stand is picked up (held, and maybe dragging): drawn lifted, following the pointer. */
export const pressLifted = (press: StandPress | null) =>
  press?.phase === 'lifted' || press?.phase === 'dragging';

/**
 * What letting go does: a quick `tap` (the stand opens as it always has), `menu` (held and let
 * go without moving), `drop` (dragged: it goes where it was let go) or `none` (a pan).
 */
export type PressEnd = 'tap' | 'menu' | 'drop' | 'none';

export function pressEnd(press: StandPress): PressEnd {
  switch (press.phase) {
    case 'pressing':
      return 'tap';
    case 'lifted':
      return 'menu';
    case 'dragging':
      return 'drop';
    case 'panning':
      return 'none';
  }
}

/** Where a stand is on the ground. */
export interface StandSpot {
  lat: number;
  lon: number;
}

/**
 * A stand picked up: where it was (`from`) and where it is being carried (`at`). `via` is how:
 * a `hold` (let go without moving opens the menu) or the menu's `move` (it stays picked up until
 * it is put down, or Cancel).
 */
export interface StandLift {
  id: string;
  name: string;
  from: StandSpot;
  at: StandSpot;
  via: 'hold' | 'move';
}

/** A stand moved: what Undo puts back (`from`), and where it went (`to`). */
export interface StandMove {
  id: string;
  name: string;
  from: StandSpot;
  to: StandSpot;
}

const spotOf = (p: StandSpot): StandSpot => ({ lat: p.lat, lon: p.lon });

/** Picks a stand up where it is. */
export const liftStand = (
  stand: { id: string; name: string } & StandSpot,
  via: StandLift['via'],
): StandLift => ({ id: stand.id, name: stand.name, from: spotOf(stand), at: spotOf(stand), via });

/** Carries a picked-up stand to `at`. */
export const carryStand = (lift: StandLift, at: StandSpot): StandLift => ({
  ...lift,
  at: spotOf(at),
});

const samePlace = (a: StandSpot, b: StandSpot) => a.lat === b.lat && a.lon === b.lon;

/**
 * Putting a picked-up stand down: somewhere new is a `move` to save (with Undo); back where it
 * was, a held stand opens its `menu` and a Move keeps it picked up (`still`).
 */
export type StandDrop =
  | { kind: 'move'; move: StandMove }
  | { kind: 'menu'; id: string }
  | { kind: 'still'; lift: StandLift };

export function dropStand(lift: StandLift): StandDrop {
  if (!samePlace(lift.from, lift.at))
    return { kind: 'move', move: { id: lift.id, name: lift.name, from: lift.from, to: lift.at } };
  return lift.via === 'hold' ? { kind: 'menu', id: lift.id } : { kind: 'still', lift };
}

/** Undo: the same stand, back from where it went to where it was. */
export const undoMove = (move: StandMove): StandMove => ({
  ...move,
  from: move.to,
  to: move.from,
});

/**
 * The stands as drawn: the one picked up (or just dropped, until its save is shown) at `moved`'s
 * place, the rest where they are.
 */
export function standsShown<T extends { id: string } & StandSpot>(
  stands: readonly T[],
  moved: { id: string; at: StandSpot } | null,
): T[] {
  if (!moved) return [...stands];
  return stands.map((s) => (s.id === moved.id ? { ...s, ...spotOf(moved.at) } : s));
}

/** The menu a held stand opens (or a right-click), in this order, both platforms. */
export const STAND_MENU_ACTIONS = ['move', 'edit', 'delete'] as const;
export type StandMenuAction = (typeof STAND_MENU_ACTIONS)[number];

/** The words for picking a stand up, its menu and Undo (both platforms). */
export const STAND_MOVE = {
  /** The menu's items. */
  actions: { move: 'Move', edit: 'Edit', delete: 'Delete' } satisfies Record<
    StandMenuAction,
    string
  >,
  /** The menu's name: "Creek Stand: move, edit or delete". */
  menu: (name: string) => `${name}: move, edit or delete`,
  /** A stand's screen-reader action that opens the menu (a hold, for a finger). */
  menuAction: 'Move, edit or delete',
  /** While held: what to do next. */
  lifted: 'Drag it to the new spot and let go.',
  /** The editing pill while a stand is picked up with Move. */
  title: (name: string) => `Moving ${name}`,
  /** Move's next step, and its how-to. */
  step: 'Drag it, or tap the map where it goes',
  how: `Drag the stand and let go where it goes, tap the map there, or move the map and use ${PUT_AT_CROSS}.`,
  /** After a drop: "Creek Stand moved", with Undo. */
  moved: (name: string) => `${name.trim() || `The ${STAND_NOUN}`} moved`,
  undo: 'Undo',
  /** After Undo. */
  undone: (name: string) => `${name.trim() || `The ${STAND_NOUN}`} is back where it was`,
} as const;
