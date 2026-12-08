import { deletedTitle, EDIT_MENU, MOVE_SHAPE_HOW, savedTitle, STAND_MOVE } from '@huntclub/shared';

/**
 * What a change says once Done: it reached the club, or waits on this phone for signal. One the
 * club refused says so in its own note instead (club/refusals.ts).
 */
const outcomeLine = (title: string, outcome: 'sent' | 'queued') =>
  outcome === 'sent'
    ? `${title}.`
    : `${title} on this phone. It goes to the club when you have signal.`;

/**
 * The club map editor's own words (club admins only). The tools, the pill, the menu, the
 * problems and the stand's and area's words are shared with the web admin (@huntclub/shared:
 * draw.ts, standDraft.ts, areaDraft.ts).
 */
export const editCopy = {
  title: 'Club map',
  close: 'Close',
  entry: 'Edit club map',
  entryHint: 'Draw your properties, place stands and draw areas',
  adminsOnly: 'Only club admins can change the club map.',
  addProperty: EDIT_MENU.addProperty,
  addStand: EDIT_MENU.addStand,
  addArea: EDIT_MENU.addArea,
  restHow: 'Tap a stand, an area or a property name to change it.',
  /** The resting sheet's list of the club's properties, each opening in the property editor. */
  properties: 'Properties',
  /** The resting sheet's list of the club's areas, each opening in the area editor. */
  areas: 'Areas',
  moveToCross: 'Move corner to the cross',
  /** Its short name under its icon (part of the spoken one). */
  moveToCrossShort: 'Move corner',
  lineHow: {
    open: 'Tap the map to add corners, or move the map and use Add corner. Tap the first corner to close the shape.',
    closed: `Drag a corner to move it, or select it, move the map and use Move corner to the cross. ${MOVE_SHAPE_HOW} Done saves the shape.`,
  },
  standHow: {
    unplaced: 'Tap the map where the stand is, or move the map and use Put at the cross.',
    placed: 'Drag the stand, tap the map, or use Put at the cross to move it.',
  },
  standName: 'Stand name',
  standType: 'Type',
  saved: (noun: string, outcome: 'sent' | 'queued') => outcomeLine(savedTitle(noun), outcome),
  deleted: (noun: string, outcome: 'sent' | 'queued') => outcomeLine(deletedTitle(noun), outcome),
  /** A saved stand on the map: a tap opens it, a hold picks it up to move (StandHold). */
  standMarker: (name: string) => `${name}. Tap to change it, or hold to move it`,
  /** A stand dropped somewhere new, or put back with Undo (as `saved` says it). */
  moved: (name: string, outcome: 'sent' | 'queued') => outcomeLine(STAND_MOVE.moved(name), outcome),
  undone: (name: string, outcome: 'sent' | 'queued') =>
    outcomeLine(STAND_MOVE.undone(name), outcome),
  standHandle: (name: string) => `${name}: drag it to move it`,
  /** An area's name on the editor's map: a button that opens it. */
  areaName: (name: string) => `${name}, area. Tap to change it`,
  /** A property's name on the editor's map: a button that opens it. */
  propertyName: (name: string) => `${name}, property. Tap to change it`,
  cross: 'The cross: Add corner and Put at the cross put things here',
} as const;
