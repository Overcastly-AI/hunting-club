/**
 * The one rule for a shape shared in a direct message (a SharedShape app message): what the
 * phone that draws it checks before sending, and what a phone that hears one checks before
 * showing it. The limits come from the wire layout (SHARED_SHAPE_LIMITS in codec/appPort.ts),
 * so every shape this rule accepts fits one LoRa packet. The geometry is the club editors'
 * (@huntclub/shared `ringCrossesItself`), never a copy.
 */
import { ringCrossesItself } from '@huntclub/shared';

import { SHARED_SHAPE_LIMITS, SHARED_SHAPE_PRECISION_DEG, type LatLon } from './codec/appPort';
import { SharedShapeKind } from './domain';
import { encodeUtf8 } from './runtime';

/** The fewest points each kind takes: one pin, a line's two ends, an area's three corners. */
export const SHARED_SHAPE_MIN_POINTS: Readonly<Record<SharedShapeKind, number>> = {
  [SharedShapeKind.Pin]: 1,
  [SharedShapeKind.Line]: 2,
  [SharedShapeKind.Area]: 3,
};

/** The most points each kind takes (a pin is one point). */
export const sharedShapeMaxPoints = (kind: SharedShapeKind): number =>
  kind === SharedShapeKind.Pin ? 1 : SHARED_SHAPE_LIMITS.maxPoints;

export type SharedShapeProblem =
  'tooFewPoints' | 'tooManyPoints' | 'outOfRange' | 'crosses' | 'tooBig' | 'labelTooLong';

/** A shape as it is drawn or heard, before or after the wire. */
export interface SharedShapeData {
  shape: SharedShapeKind;
  label?: string;
  points: readonly LatLon[];
}

const inRange = (p: LatLon) =>
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lon) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lon) <= 180;

/** How far apart the values are, in whole wire units (so a span is judged as it is sent). */
const span = (values: number[]) =>
  Math.round((Math.max(...values) - Math.min(...values)) / SHARED_SHAPE_PRECISION_DEG);

/** Why a shape cannot be sent or shown, or null when it can. */
export function sharedShapeProblem(shape: SharedShapeData): SharedShapeProblem | null {
  const { points } = shape;
  if (points.length < SHARED_SHAPE_MIN_POINTS[shape.shape]) return 'tooFewPoints';
  if (points.length > sharedShapeMaxPoints(shape.shape)) return 'tooManyPoints';
  if (!points.every(inRange)) return 'outOfRange';
  const { maxSpanDeg, labelMaxBytes } = SHARED_SHAPE_LIMITS;
  const maxSpan = Math.round(maxSpanDeg / SHARED_SHAPE_PRECISION_DEG);
  if (span(points.map((p) => p.lat)) > maxSpan || span(points.map((p) => p.lon)) > maxSpan)
    return 'tooBig';
  if (shape.shape === SharedShapeKind.Area && ringCrossesItself(points.map((p) => [p.lon, p.lat])))
    return 'crosses';
  if (encodeUtf8(shape.label ?? '').length > labelMaxBytes) return 'labelTooLong';
  return null;
}
