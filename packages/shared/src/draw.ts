// Drawing a shape on the club map (the property line, a zone), on the web admin and in the app:
// the corners, whether the shape is closed, the selected corner and the undo history, plus the
// words both say about it. Pure, so it is tested without a browser or a phone; each editor turns
// taps, drags and keys into these actions. Whether a line may be saved is the shared rule
// (propertyLineProblem, zoneShapeProblem), never a copy of it.
import type { Polygon } from './fields';
import { polygonRings, type Ring } from './maps';
import {
  SHARED_AREA_PROBLEMS,
  shapeProblem,
  ZONE_SHAPE_PROBLEMS,
  zoneShapeProblem,
  PROPERTY_LINE_LIMITS,
  PROPERTY_LINE_PROBLEMS,
  propertyLinePolygon,
  propertyLineProblem,
  ringCorners,
  type PropertyLineProblem,
} from './propertyLine';

type LonLat = [lon: number, lat: number];

/**
 * A press that moves less than this many px is a tap, not a drag (a corner, a stand, the map),
 * on the web and in the app alike.
 */
export const TAP_SLOP = 4;

interface Shape {
  corners: Ring;
  /** The last side (back to the first corner) is drawn: the line is a property, ready to save. */
  closed: boolean;
}

/**
 * How a drawing is limited, when it is not a club shape (a shape shared in a direct message):
 * the most corners it takes (`maxPoints`, else the property line's), and `open` for a line that
 * never closes (a track, a drag route).
 */
export interface DrawOptions {
  maxPoints?: number;
  open?: boolean;
}

export interface DrawState extends Shape {
  /** The corner that moves (arrow keys, a drag) and that Remove corner takes away. */
  selected: number | null;
  /** Earlier shapes, newest last (Undo). */
  history: Shape[];
  /** Its limits, when they are not a club shape's. */
  options?: DrawOptions;
}

/** The most corners this drawing takes. */
export const drawMaxPoints = (state: DrawState) =>
  state.options?.maxPoints ?? PROPERTY_LINE_LIMITS.maxPoints;

export type DrawAction =
  /** A tap on the map, or Add corner: a new corner after the last (only while the shape is open). */
  | { type: 'add'; at: LonLat }
  /** A corner moved to `to`. `record` keeps the shape before it for Undo (once per drag). */
  | { type: 'move'; index: number; to: LonLat; record: boolean }
  | { type: 'select'; index: number | null }
  | { type: 'remove'; index: number }
  /**
   * The whole shape moved, its middle (shapeCentre) to `to`, every side keeping its length on the
   * ground (moveShape). `record` keeps the shape before it for Undo (once per drag).
   */
  | { type: 'moveShape'; to: LonLat; record: boolean }
  /** Start over: every corner taken away, to draw the shape again (one Undo brings it back). */
  | { type: 'clear' }
  | { type: 'close' }
  | { type: 'undo' };

/**
 * Where drawing starts: the club's line, closed, to edit (its first ring: the editors draw one
 * polygon), or nothing yet.
 */
export function startDrawing(
  boundary?: { coordinates: unknown },
  options?: DrawOptions,
): DrawState {
  const corners = boundary ? ringCorners(polygonRings(boundary)[0] ?? []) : [];
  return {
    corners,
    closed: !options?.open && corners.length >= PROPERTY_LINE_LIMITS.minPoints,
    selected: null,
    history: [],
    ...(options ? { options } : {}),
  };
}

const shape = (state: DrawState): Shape => ({ corners: state.corners, closed: state.closed });
const record = (state: DrawState): Shape[] => [...state.history, shape(state)];

/** Moves one corner (and selects it); a drag records only its last move. */
function moveCorner(state: DrawState, action: Extract<DrawAction, { type: 'move' }>): DrawState {
  if (!state.corners[action.index]) return state;
  const corners = state.corners.map((c, i): LonLat => (i === action.index ? action.to : c));
  return {
    ...state,
    corners,
    selected: action.index,
    history: action.record ? record(state) : state.history,
  };
}

/** Removes one corner; nothing is selected after. */
function removeCorner(state: DrawState, index: number): DrawState {
  if (!state.corners[index]) return state;
  const corners = state.corners.filter((_, i) => i !== index);
  return {
    ...state,
    corners,
    // Below the fewest corners a property can have, the shape opens again.
    closed: state.closed && corners.length >= PROPERTY_LINE_LIMITS.minPoints,
    selected: null,
    history: record(state),
  };
}

export function drawReducer(state: DrawState, action: DrawAction): DrawState {
  switch (action.type) {
    case 'add':
      if (state.closed || state.corners.length >= drawMaxPoints(state)) return state;
      return {
        ...state,
        corners: [...state.corners, action.at],
        closed: false,
        selected: state.corners.length,
        history: record(state),
      };
    case 'move':
      return moveCorner(state, action);
    case 'select':
      return { ...state, selected: action.index };
    case 'remove':
      return removeCorner(state, action.index);
    case 'moveShape': {
      if (!state.corners.length) return state;
      return {
        ...state,
        corners: moveShape(state.corners, action.to),
        history: action.record ? record(state) : state.history,
      };
    }
    case 'clear':
      if (!state.corners.length) return state;
      return { ...state, corners: [], closed: false, selected: null, history: record(state) };
    case 'close':
      if (!canClose(state)) return state;
      return { ...state, closed: true, history: record(state) };
    case 'undo': {
      const previous = state.history[state.history.length - 1];
      if (!previous) return state;
      return { ...state, ...previous, selected: null, history: state.history.slice(0, -1) };
    }
  }
}

/** The middle of a shape's corners (of the box around them), or null with none. */
export function shapeCentre(corners: Ring): LonLat | null {
  if (!corners.length) return null;
  const lons = corners.map(([lon]) => lon);
  const lats = corners.map(([, lat]) => lat);
  return [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2];
}

const cosLat = (lat: number) => Math.cos((lat * Math.PI) / 180);

/**
 * The corners moved so their middle (shapeCentre) is at `to`, each one the same distance east
 * and north of it on the ground as before: a property moved a state away keeps its acres (a
 * degree of longitude is shorter further north).
 */
export function moveShape(corners: Ring, to: LonLat): Ring {
  const from = shapeCentre(corners);
  if (!from) return corners;
  const east = cosLat(from[1]) / cosLat(to[1]);
  return corners.map(([lon, lat]): LonLat => [
    to[0] + (lon - from[0]) * east,
    to[1] + lat - from[1],
  ]);
}

/** The whole shape can be moved (Move to the cross, its handle): it has a corner. */
export const canMoveShape = (state: DrawState) => state.corners.length > 0;

/**
 * The whole shape's handle is shown: once it is closed. While it is open, a tap on the map adds a
 * corner and Move to the cross moves what is drawn so far.
 */
export const showsShapeHandle = (state: DrawState) => state.closed;

/** The handle's group on the map, spoken: "The whole zone". */
export const shapeHandleLayer = (subject: Pick<DrawSubject, 'noun'>) => `The whole ${subject.noun}`;

/** The handle's spoken name: "Move the whole zone: drag it, or use the arrow keys". */
export const shapeHandleLabel = (subject: Pick<DrawSubject, 'noun'>) =>
  `Move the whole ${subject.noun}: drag it, or use the arrow keys`;

/** The shape can be closed: it is open and has enough corners. */
export const canClose = (state: DrawState) =>
  !state.options?.open && !state.closed && state.corners.length >= PROPERTY_LINE_LIMITS.minPoints;

/** A tap on this corner closes the shape: the first corner, once the shape can be closed. */
export const closesShape = (state: DrawState, index: number) => index === 0 && canClose(state);

/**
 * The shape as Done leaves it (UI Director, A07): an open shape of three or more corners is
 * closed by Done itself, with no Close shape step first. Fewer corners stay as they are.
 */
export const closedForDone = (state: DrawState): DrawState =>
  !state.closed && canClose(state) ? drawReducer(state, { type: 'close' }) : state;

/**
 * What a tap (not a drag) on a corner does: the first corner closes a shape that can close;
 * any other tap selects the corner.
 */
export const cornerTap = (state: DrawState, index: number): DrawAction =>
  closesShape(state, index) ? { type: 'close' } : { type: 'select', index };

/** A corner's spoken name: "Corner 2 of 5", and whether a tap on it closes the shape. */
export const cornerLabel = (state: DrawState, index: number) =>
  `Corner ${index + 1} of ${state.corners.length}${closesShape(state, index) ? ', closes the shape' : ''}`;

/** The line as it is saved: a closed GeoJSON Polygon. */
export const drawnPolygon = (state: DrawState): Polygon => propertyLinePolygon(state.corners);

/**
 * Why the drawn shape cannot be saved yet, or null when it can: open, else the shared `rule`
 * (the property line's by default; a zone's is zoneShapeProblem).
 */
export function drawProblem<P extends string = PropertyLineProblem>(
  state: DrawState,
  rule: (polygon: Polygon) => P | null = propertyLineProblem as (polygon: Polygon) => P | null,
): P | 'tooFewPoints' | 'open' | null {
  if (!state.closed)
    return state.corners.length < PROPERTY_LINE_LIMITS.minPoints ? 'tooFewPoints' : 'open';
  return rule(drawnPolygon(state));
}

/** What is being drawn: its name in words, and its shared rule and words. */
export interface DrawSubject {
  noun: string;
  /** The corners' group name, spoken (the editors' corner layer). */
  corners: string;
  rule: (polygon: Polygon) => string | null;
  problems: Readonly<Record<string, string>>;
}

export const DRAW_SUBJECTS = {
  /** A property: its line (the club's other properties are checked on Done: checkProperty). */
  property: {
    noun: 'property',
    corners: 'Property line corners',
    rule: propertyLineProblem,
    problems: PROPERTY_LINE_PROBLEMS,
  },
  /** A zone: its shape (its property and neighbours are checked on Done: checkZone). */
  zone: {
    noun: 'zone',
    corners: 'Zone corners',
    rule: zoneShapeProblem,
    problems: ZONE_SHAPE_PROBLEMS,
  },
  /** An area shared in a direct message (a chat shape, never a club zone): the shape rule. */
  area: {
    noun: 'area',
    corners: 'Area corners',
    rule: shapeProblem,
    problems: SHARED_AREA_PROBLEMS,
  },
} as const satisfies Record<string, DrawSubject>;

/** What an open shape still needs before it can be saved. */
export const DRAW_OPEN = 'Close the shape to save it: tap the first corner, or Close shape.';

/** What a drawn shape still needs, in words: closing, else its subject's problem. */
export const drawStillNeeded = (subject: DrawSubject, problem: string) =>
  problem === 'open' ? DRAW_OPEN : (subject.problems[problem] ?? problem);

/** The editing pill's one line: "Drawing property". */
export const drawTitle = (subject: DrawSubject) => `Drawing ${subject.noun}`;

/** The editing pill's buttons (docs/DESIGN.md "Map chrome" 7), the same on the web and in the app. */
export const EDIT_PILL = { done: 'Done', cancel: 'Cancel', saving: 'Saving…' } as const;

const capitalized = (noun: string) => `${noun.charAt(0).toUpperCase()}${noun.slice(1)}`;

/** What a save says once it went through: "Stand saved", "Property line saved". */
export const savedTitle = (noun: string) => `${capitalized(noun)} saved`;

/** What a delete says once it went through: "Zone deleted". */
export const deletedTitle = (noun: string) => `${capitalized(noun)} deleted`;

/**
 * What a change the club API refused says: "Stand “Creek Ladder” not saved", "Zone “North 40”
 * not deleted", "Property line not saved".
 */
export const refusedTitle = (noun: string, name: string | null, deleted = false) =>
  `${capitalized(noun)}${name ? ` “${name}”` : ''} not ${deleted ? 'deleted' : 'saved'}`;

/** The draw tools' names, the same on the web and in the app. */
export const DRAW_TOOLS = {
  add: 'Add corner',
  undo: 'Undo',
  remove: 'Remove corner',
  close: 'Close shape',
  /** The whole shape, its middle to the cross: pan to the new place (another farm), then this. */
  moveShape: 'Move shape to the cross',
  /** Every corner taken away, to draw the shape again somewhere else (Undo brings it back). */
  clear: 'Start over',
} as const;

/**
 * Each draw tool's short name, drawn under its icon in the app's draw bar (owner, 2026-12-08:
 * the icons alone were not understood): its whole name where it fits two short lines, else the
 * start of its spoken name (DRAW_TOOLS).
 */
export const DRAW_TOOL_SHORT = {
  add: DRAW_TOOLS.add,
  undo: DRAW_TOOLS.undo,
  remove: DRAW_TOOLS.remove,
  close: DRAW_TOOLS.close,
  moveShape: 'Move shape',
} as const satisfies Partial<Record<keyof typeof DRAW_TOOLS, string>>;

/** How the whole shape moves, in the editors' how-to (both platforms say it the same way). */
export const MOVE_SHAPE_HOW = `To move the whole shape, drag its middle handle, or pan the map to the new place and use ${DRAW_TOOLS.moveShape}.`;

/**
 * What an admin can start on the club map (docs/DESIGN.md "Map chrome" 7: the web's "+" menu
 * and the app editor's resting sheet): add a stand, a zone or a property (its name and line).
 */
export const EDIT_MENU = {
  /** The menu's button: its visible word, and its full name (spoken, the tooltip). */
  open: { label: 'Add', name: 'Add or edit on the map' },
  addStand: 'Add stand',
  addZone: 'Add zone',
  addProperty: 'Add property',
  /** A saved place's row, which opens it in its editor: "Edit North 40". */
  edit: (name: string) => `Edit ${name}`,
} as const;

/**
 * Deleting a stand or a zone: a Delete button, then a confirm step that names what goes, the
 * same on the web and in the app.
 */
export const DELETE_CONFIRM = {
  /** "Delete zone": the first button, and the one that confirms. */
  action: (noun: string) => `Delete ${noun}`,
  /** "Delete North 40? This cannot be undone." */
  question: (noun: string, name: string) =>
    `Delete ${name.trim() || `this ${noun}`}? This cannot be undone.`,
  keep: 'Keep it',
} as const;
