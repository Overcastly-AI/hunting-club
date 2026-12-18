// Shared fixtures for the map chrome tests: a rect, a stand label's rect around its stand, a stand
// by its id, the label zoom and the spec's parts the tests read.
import { mapChrome } from '../../../src/mapChrome';
import type { Rect } from '../../../src/mapCoverage';

/** A rect from its corner and size. */
export const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});

/** A stand's label rect, laid out by `layout` around the stand at (`x`, `y`). */
export const standLabelRectAt = (
  layout: { offset: number; dy: number; width: number; height: number },
  at: { x: number; y: number },
): Rect => ({
  x: at.x + layout.offset,
  y: at.y + layout.dy - layout.height / 2,
  width: layout.width,
  height: layout.height,
});

/** The zoom from which every name shows. */
export const deep = mapChrome.labels.minZoom;

/** A 1000 px map at the label zoom with nothing on it: a test adds its stands, zones and hunters. */
export const deepMap = { stands: [], zones: [], mapWidth: 1000, zoom: deep };

export const { side } = mapChrome.sheet;

export const { backing } = mapChrome.scale;

export const { maxWidth, text } = mapChrome.labels;

export const { gap, zone } = mapChrome.labels;

/** A stand named by its id, at (`x`, `y`). */
export const at = (id: string, x: number, y: number) => ({ id, name: id, x, y });

/** A stand's 48 px tap target centred on (x, y). */
export const stand = (x: number, y: number) => rect(x - 24, y - 24, 48, 48);
