import {
  SHARED_SHAPE_KIND_KEYS,
  SHARED_SHAPE_LIMITS,
  SharedShapeKind,
  type LatLon,
  type SharedShapeData,
  type SharedShapeKindKey,
  type SharedShapeProblem,
} from '@huntclub/mesh';
import {
  formatAcres,
  mercatorXY,
  pluralize,
  PROPERTY_LINE_PROBLEMS,
  ringAcres,
} from '@huntclub/shared';

import { distanceMeters, formatDistance } from '../map/geo';

/**
 * The words for pins, lines and areas shared in a direct message, and what the chat and the map
 * make of one. The rule and the limits are the mesh package's (`sharedShapeProblem`,
 * SHARED_SHAPE_LIMITS); the crossing words are the club editors' own.
 */

/** Each kind's name, in a bubble, the composer and the map's overlay. */
export const SHAPE_KIND_NAMES: Readonly<Record<SharedShapeKindKey, string>> = {
  pin: 'Pin',
  line: 'Line',
  area: 'Area',
};

export const shapeKindName = (kind: SharedShapeKind) =>
  SHAPE_KIND_NAMES[SHARED_SHAPE_KIND_KEYS[kind]];

/** What a shape the shared rule refuses needs, in words. */
export const SHAPE_PROBLEMS: Readonly<Record<SharedShapeProblem, string>> = {
  tooFewPoints: 'Add more points: a line needs 2, an area 3 corners.',
  tooManyPoints: `A shape can have up to ${SHARED_SHAPE_LIMITS.maxPoints} points, so it fits one radio message.`,
  outOfRange: 'A point is off the map. Move it and try again.',
  crosses: PROPERTY_LINE_PROBLEMS.crosses,
  tooBig: 'Too big for one radio message. Keep it within about 4 miles across.',
  labelTooLong: `Keep the label to ${SHARED_SHAPE_LIMITS.labelMaxBytes} letters.`,
};

/** The attach menu in a direct thread, and the composer's titles. */
export const shapeCopy = {
  attach: 'Share on map',
  attachSpoken: (name: string) => `Share a pin, line or area with ${name}`,
  pinHere: 'Pin where I am',
  pinOnMap: 'Drop a pin on the map',
  line: 'Draw a line',
  area: 'Draw an area',
  noRadio:
    'Connect your radio to share a shape. It travels over the radio, no cell service needed.',
  noLocation: 'Your location is not known yet. Drop the pin on the map instead.',
  title: (kind: SharedShapeKind, name: string) => `${shapeKindName(kind)} for ${name}`,
  send: 'Send',
  cancel: 'Cancel',
  label: 'Label (optional)',
  pinHow: {
    unplaced:
      'Tap or press and hold the map where the pin goes, or move the map and use Put at the cross.',
    placed: 'Tap or press and hold to move the pin. Send puts it in your chat.',
  },
  lineHow:
    'Tap the map to add points, or move the map and use Add corner. Send puts it in your chat.',
  areaHow: {
    open: 'Tap the map to add corners, or move the map and use Add corner. Tap the first corner to close the area.',
    closed:
      'Drag a corner to move it, or select it, move the map and use Move corner to the cross. Send puts it in your chat.',
  },
  pinFirst: 'Put the pin on the map first.',
  closeFirst: 'Close the area first: tap the first corner, or Close shape.',
  pinStatus: (placed: boolean) => (placed ? 'Pin placed' : 'Place the pin'),
  useMyLocation: 'Use my location',
  linePoints: 'Line points',
  privateNote: 'Only you and the person you send it to see it. It is not added to the club map.',
  showOnMap: 'Show on map',
  overlay: (name: string) => `From chat with ${name}`,
  hide: 'Hide',
  hideSpoken: (name: string) => `Hide shapes from chat with ${name}`,
} as const;

/** "3 of 35 points": how many points a line or area has, against the most one message takes. */
export const pointsReadout = (count: number) =>
  `${count} of ${SHARED_SHAPE_LIMITS.maxPoints} points`;

/** A line's length along its points, in metres. */
export const lineMeters = (points: readonly LatLon[]) =>
  points.slice(1).reduce((sum, p, i) => sum + distanceMeters(points[i]!, p), 0);

/** One line about a shape: "Pin", "Line, 4 points, 0.6 mi", "Area, 5 corners, 12 acres". */
export function shapeSummary(shape: SharedShapeData): string {
  const name = shapeKindName(shape.shape);
  const n = shape.points.length;
  if (shape.shape === SharedShapeKind.Line)
    return `${name}, ${pluralize(n, 'point')}, ${formatDistance(lineMeters(shape.points))}`;
  if (shape.shape === SharedShapeKind.Area)
    return `${name}, ${pluralize(n, 'corner')}, ${formatAcres(ringAcres(shape.points.map((p) => [p.lon, p.lat])))}`;
  return name;
}

/**
 * Where a shape's points sit in a small preview `box` (Web Mercator, as the map draws them),
 * fitted inside `pad` and centred; a pin, or a shape with no width or height, sits in the middle.
 */
export function previewPoints(
  points: readonly LatLon[],
  box: { width: number; height: number; pad: number },
): { x: number; y: number }[] {
  const xy = points.map((p) => mercatorXY(p.lon, p.lat));
  const xs = xy.map(([x]) => x);
  const ys = xy.map(([, y]) => y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const room = { width: box.width - 2 * box.pad, height: box.height - 2 * box.pad };
  const scale = Math.min(
    maxX > minX ? room.width / (maxX - minX) : Infinity,
    maxY > minY ? room.height / (maxY - minY) : Infinity,
  );
  const k = Number.isFinite(scale) ? scale : 0;
  return xy.map(([x, y]) => ({
    x: box.width / 2 + (x - (minX + maxX) / 2) * k,
    y: box.height / 2 + (y - (minY + maxY) / 2) * k,
  }));
}
