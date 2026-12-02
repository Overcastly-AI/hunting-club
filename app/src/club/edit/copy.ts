import { savedTitle } from '@huntclub/shared';

/**
 * The club map editor's own words (club admins only). The tools, the pill, the problems and
 * the stand's words are shared with the web admin (@huntclub/shared: draw.ts, standDraft.ts).
 */
export const editCopy = {
  title: 'Club map',
  close: 'Close',
  entry: 'Edit club map',
  entryHint: 'Draw the property line and place stands',
  adminsOnly: 'Only club admins can change the club map.',
  drawLine: 'Draw property line',
  editLine: 'Edit property line',
  addStand: 'Add stand',
  restHow: 'Tap a stand to move or rename it.',
  moveToCross: 'Move corner to the cross',
  lineHow: {
    open: 'Tap the map to add corners, or move the map and use Add corner. Tap the first corner to close the shape.',
    closed:
      'Drag a corner to move it, or select it, move the map and use Move corner to the cross. Done saves the line.',
  },
  standHow: {
    unplaced: 'Tap the map where the stand is, or move the map and use Put at the cross.',
    placed: 'Drag the stand, tap the map, or use Put at the cross to move it.',
  },
  standName: 'Stand name',
  standType: 'Type',
  /** After Done: the edit reached the club, or waits on this phone for signal. */
  saved: (noun: string, outcome: 'sent' | 'queued') =>
    outcome === 'sent'
      ? `${savedTitle(noun)}.`
      : `${savedTitle(noun)} on this phone. It goes to the club when you have signal.`,
  corners: 'Property line corners',
  standMarker: (name: string) => `${name}. Tap to move or rename it`,
  standHandle: (name: string) => `${name}: drag it to move it`,
  cross: 'The cross: Add corner and Put at the cross put things here',
} as const;
