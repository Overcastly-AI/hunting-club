// Shared fixtures for the hunter label tests: a hunter's marker circle and its drawn rect.
import { mapChrome, type Rect } from '../../../src/mapChrome';

export const { size } = mapChrome.markers.hunter;

/** A hunter's circle as drawn. */
export const circle = (h: { x: number; y: number }): Rect => ({
  x: h.x - size / 2,
  y: h.y - size / 2,
  width: size,
  height: size,
});

export const drawn = (h: { id: string; x: number; y: number }) => ({ id: h.id, rect: circle(h) });
