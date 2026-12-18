// The words of drawing a shape on the map (draw.ts): what is being drawn, titles, the tools, the
// edit menu and the delete confirmation.

import type { Polygon } from '../fields';
import {
  SHARED_AREA_PROBLEMS,
  shapeProblem,
  ZONE_SHAPE_PROBLEMS,
  zoneShapeProblem,
  PROPERTY_LINE_PROBLEMS,
  propertyLineProblem,
} from '../map/propertyLine';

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
