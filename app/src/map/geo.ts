import type { LatLon } from '@huntclub/mesh';
import {
  distanceMeters,
  downwindBearing,
  EARTH_CIRCUMFERENCE_METRES,
  EARTH_RADIUS_METRES,
  FIND_ME_ZOOM,
  mapWorldSize,
  mercatorLonLat,
  mercatorXY,
  RADIANS_PER_DEGREE,
} from '@huntclub/shared';

import type { Bounds } from './tiles';

const FOOT_M = 0.3048;
export const MILE_M = 1609.344;

/** The world's width in screen points at a MapLibre zoom (512 px based, shared `mapWorldSize`). */
export const worldPoints = mapWorldSize;

/** Ground metres per screen point at a MapLibre (512 px based) zoom. */
export function metersPerPoint(lat: number, zoom: number): number {
  return (EARTH_CIRCUMFERENCE_METRES * Math.cos(lat * RADIANS_PER_DEGREE)) / worldPoints(zoom);
}

/** Scale bar lengths, shortest first. 500 ft is the spec's default at hunting zooms. */
const SCALE_STEPS = [
  { meters: 100 * FOOT_M, label: '100 ft' },
  { meters: 250 * FOOT_M, label: '250 ft' },
  { meters: 500 * FOOT_M, label: '500 ft' },
  { meters: 1000 * FOOT_M, label: '1000 ft' },
  { meters: 0.5 * MILE_M, label: '½ mi' },
  { meters: MILE_M, label: '1 mi' },
  { meters: 2 * MILE_M, label: '2 mi' },
  { meters: 5 * MILE_M, label: '5 mi' },
  { meters: 10 * MILE_M, label: '10 mi' },
  { meters: 25 * MILE_M, label: '25 mi' },
] as const;

export const SCALE_BAR_MAX_WIDTH = 140;

/** The longest scale step that fits within the max width. */
export function scaleBar(lat: number, zoom: number): { width: number; label: string } {
  const mpp = metersPerPoint(lat, zoom);
  let chosen: (typeof SCALE_STEPS)[number] = SCALE_STEPS[0];
  for (const step of SCALE_STEPS) {
    if (step.meters / mpp <= SCALE_BAR_MAX_WIDTH) chosen = step;
  }
  return { width: chosen.meters / mpp, label: chosen.label };
}

/** The point reached by going `distance` metres from `start` on a compass bearing. */
export function destination(start: LatLon, bearingDeg: number, distance: number): LatLon {
  const d = distance / EARTH_RADIUS_METRES;
  const theta = bearingDeg * RADIANS_PER_DEGREE;
  const phi1 = start.lat * RADIANS_PER_DEGREE;
  const lambda1 = start.lon * RADIANS_PER_DEGREE;
  const phi2 = Math.asin(
    Math.sin(phi1) * Math.cos(d) + Math.cos(phi1) * Math.sin(d) * Math.cos(theta),
  );
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(d) * Math.cos(phi1),
      Math.cos(d) - Math.sin(phi1) * Math.sin(phi2),
    );
  return {
    lat: phi2 / RADIANS_PER_DEGREE,
    lon: ((lambda2 / RADIANS_PER_DEGREE + 540) % 360) - 180,
  };
}

export const SCENT_CONE = { lengthMeters: 300, halfAngleDeg: 20, arcSteps: 8 } as const;

/** GeoJSON polygon ring ([lon, lat] pairs) for a scent cone from `origin` downwind. */
export function scentConeRing(origin: LatLon, windFromDeg: number): [number, number][] {
  const bearing = downwindBearing(windFromDeg);
  const { lengthMeters, halfAngleDeg, arcSteps } = SCENT_CONE;
  const ring: [number, number][] = [[origin.lon, origin.lat]];
  for (let i = 0; i <= arcSteps; i++) {
    const b = bearing - halfAngleDeg + (2 * halfAngleDeg * i) / arcSteps;
    const p = destination(origin, b, lengthMeters);
    ring.push([p.lon, p.lat]);
  }
  ring.push([origin.lon, origin.lat]);
  return ring;
}

/** Points on the ring round a fix's accuracy (closed by its first again). */
export const ACCURACY_RING_STEPS = 48;

/** The ring `radius` metres round `centre`, closed, for your dot's accuracy ring. */
export function accuracyRing(centre: LatLon, radius: number): [number, number][] {
  const ring: [number, number][] = [];
  for (let i = 0; i < ACCURACY_RING_STEPS; i++) {
    const p = destination(centre, (360 * i) / ACCURACY_RING_STEPS, radius);
    ring.push([p.lon, p.lat]);
  }
  return [...ring, ring[0]!];
}

/** Where to place the "Your scent" label: two-thirds of the way along the cone. */
export function scentLabelPosition(origin: LatLon, windFromDeg: number): LatLon {
  return destination(origin, downwindBearing(windFromDeg), (SCENT_CONE.lengthMeters * 2) / 3);
}

/** Great-circle distance in metres (shared, with the place search's ranking). */
export { distanceMeters };

/** Initial compass bearing from `a` to `b`, 0–360 degrees. */
export function bearingDeg(a: LatLon, b: LatLon): number {
  const phi1 = a.lat * RADIANS_PER_DEGREE;
  const phi2 = b.lat * RADIANS_PER_DEGREE;
  const dLambda = (b.lon - a.lon) * RADIANS_PER_DEGREE;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (((Math.atan2(y, x) / RADIANS_PER_DEGREE) % 360) + 360) % 360;
}

const COMPASS_WORDS = [
  'north',
  'northeast',
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
] as const;

/** Eight-point compass word for a bearing, e.g. 40° → "northeast". */
export function compassWord(bearing: number): (typeof COMPASS_WORDS)[number] {
  return COMPASS_WORDS[Math.round((((bearing % 360) + 360) % 360) / 45) % 8]!;
}

/** "300 ft" under 1000 ft (to the nearest 10, at least 10), else "0.4 mi". */
export function formatDistance(meters: number): string {
  const feet = meters / FOOT_M;
  return feet < 1000
    ? `${Math.max(10, Math.round(feet / 10) * 10)} ft`
    : `${(meters / MILE_M).toFixed(1)} mi`;
}

/** "0.4 mi northeast" or "300 ft south": how far and which way someone is from you. */
export function distanceAndDirection(from: LatLon, to: LatLon): string {
  return `${formatDistance(distanceMeters(from, to))} ${compassWord(bearingDeg(from, to))}`;
}

/** Zoom when centering on you: the shared Find me zoom, as the web's. */
export const CENTER_ON_ME_ZOOM = FIND_ME_ZOOM;

/** Smallest box the map frames around a single point (about 1 km across). */
export const MIN_BOUNDS_SPAN_DEG = 0.01;

/**
 * [west, south, east, north] around the points, at least MIN_BOUNDS_SPAN_DEG
 * wide and tall so one hunter doesn't zoom the map to the street. Undefined
 * for no points.
 */
export function boundsAround(points: readonly LatLon[]): Bounds | undefined {
  if (points.length === 0) return undefined;
  const lons = points.map((p) => p.lon);
  const lats = points.map((p) => p.lat);
  const pad = (min: number, max: number) => {
    const extra = Math.max(0, MIN_BOUNDS_SPAN_DEG - (max - min)) / 2;
    return [min - extra, max + extra] as const;
  };
  const [west, east] = pad(Math.min(...lons), Math.max(...lons));
  const [south, north] = pad(Math.min(...lats), Math.max(...lats));
  return [west, south, east, north];
}

/** [west, south, east, north] reaching `radius` metres north, south, east and west of `center`. */
export function boundsAroundPoint(center: LatLon, radius: number): Bounds {
  return boundsAround([0, 90, 180, 270].map((bearing) => destination(center, bearing, radius)))!;
}

/** Where the map's camera is: its centre, zoom (MapLibre's 512 px based) and bearing. */
export type CameraView = { center: LatLon; zoom: number; bearing: number };

/**
 * The middle of the whole map view, from the ground it shows (`bounds`, [west, south, east,
 * north]): the Mercator middle of the box, which is the view's middle at any bearing while the
 * map is flat. Null where the box can't say (missing, across the antimeridian, or tilted).
 */
export function viewMiddleOf(
  bounds: readonly number[] | undefined,
  pitch: number | undefined,
): LatLon | null {
  if (!bounds || bounds.length < 4 || (pitch ?? 0) !== 0) return null;
  const [west, south, east, north] = bounds as [number, number, number, number];
  if (![west, south, east, north].every(Number.isFinite) || east <= west || north <= south)
    return null;
  const [x0, y0] = mercatorXY(west, north);
  const [x1, y1] = mercatorXY(east, south);
  const [lon, lat] = mercatorLonLat((x0 + x1) / 2, (y0 + y1) / 2);
  return { lat, lon };
}

/**
 * The camera a MapLibre region event reports (`onRegionDidChange`), as a `CameraView` whose
 * centre is the middle of the whole map view (what screenPoint and groundPoint measure from).
 *
 * MapLibre keeps the padding of the last fit (fitBounds into the open map, clear of the header
 * and the sheet) on iOS and Android alike, and then reports its `center` as the middle of that
 * padded space, not of the view. So the centre is taken from the view's `bounds` (the whole
 * view, padding or not), falling back to `center` only where they can't say (owner, 2026-12-08:
 * a corner added at the cross was drawn off the cross).
 */
export function cameraViewOf(state: {
  center: readonly number[];
  zoom: number;
  bearing?: number;
  pitch?: number;
  bounds?: readonly number[];
}): CameraView {
  return {
    center: viewMiddleOf(state.bounds, state.pitch) ?? {
      lon: state.center[0]!,
      lat: state.center[1]!,
    },
    zoom: state.zoom,
    bearing: state.bearing ?? 0,
  };
}

/**
 * Where `point` is drawn on a map `size` points big showing `view` (Web Mercator, the map's
 * own projection), in points from the map's top left. Pure, so stand labels can be placed
 * without asking the native map.
 */
export function screenPoint(
  point: LatLon,
  view: CameraView,
  size: { width: number; height: number },
): { x: number; y: number } {
  const world = worldPoints(view.zoom);
  const [px, py] = mercatorXY(point.lon, point.lat);
  const [cx, cy] = mercatorXY(view.center.lon, view.center.lat);
  const dx = (px - cx) * world;
  const dy = (py - cy) * world;
  // The map turned `bearing` degrees clockwise turns the ground the other way on screen.
  const b = view.bearing * RADIANS_PER_DEGREE;
  return {
    x: size.width / 2 + dx * Math.cos(b) + dy * Math.sin(b),
    y: size.height / 2 - dx * Math.sin(b) + dy * Math.cos(b),
  };
}

/**
 * The ground under a screen point (the inverse of screenPoint): where a dragged corner or stand
 * lands, and what is under the cross. Pure, like screenPoint, so it needs no native map call.
 */
export function groundPoint(
  at: { x: number; y: number },
  view: CameraView,
  size: { width: number; height: number },
): LatLon {
  const world = worldPoints(view.zoom);
  const sx = at.x - size.width / 2;
  const sy = at.y - size.height / 2;
  const b = view.bearing * RADIANS_PER_DEGREE;
  const dx = sx * Math.cos(b) - sy * Math.sin(b);
  const dy = sx * Math.sin(b) + sy * Math.cos(b);
  const [cx, cy] = mercatorXY(view.center.lon, view.center.lat);
  const [lon, lat] = mercatorLonLat(cx + dx / world, cy + dy / world);
  return { lat, lon };
}
