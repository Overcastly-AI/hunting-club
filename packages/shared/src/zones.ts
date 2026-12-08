// A club's zones (docs/SPEC.md "Properties, zones and location privacy"): named parts of a
// property ("Zone 3", "Creek bottom"), once called club areas. The one rule for a zone among its
// property and the property's other zones (`zoneProblem`: inside its property, no overlaps,
// gaps allowed), used by the club API (which refuses what breaks it, in these words) and by the
// web and app editors (which say why first); the one rule for where a point is (`placeAt`), used
// by stand placement, the phone's check-in and the club API; and the editors' snapping onto a
// neighbouring zone or the property line. Pure, so it runs everywhere, offline.
import type { DrawAction } from './draw';
import { polygonRings } from './maps';
import {
  METRES_PER_DEGREE,
  pointOnShape,
  ringCorners,
  shapeProblem,
  shapesOverlap,
  shapeWithin,
  type ShapeProblem,
  ZONE_SHAPE_PROBLEMS,
} from './propertyLine';

type Shape = { type: string; coordinates: unknown };
type LonLat = [lon: number, lat: number];

/** A property as the zone rules read it. `I` is its id: a UUID, or a mesh id on the radio. */
export interface ZoneGroundProperty<I = string> {
  id: I;
  /** Absent for one made on a phone that has not synced it yet: it sorts after every other. */
  meshId?: number | undefined;
  name: string;
  boundary: Shape;
  active?: boolean;
}

/** A zone as the zone rules read it: its property, when it has one yet. */
export interface ZoneGroundZone<I = string> {
  id: I;
  /** Absent for one made on a phone that has not synced it yet: it sorts after every other. */
  meshId?: number | undefined;
  name: string;
  boundary: Shape;
  propertyId?: I | undefined;
  active?: boolean;
}

/** What a zone can get wrong among its property and the property's other zones. */
export type ZoneProblem =
  | ShapeProblem
  /** A corner outside the property line, or a side crossing it (on the line is inside). */
  | 'outsideProperty'
  /** It shares ground with another zone of the property (touching sides are fine). */
  | 'overlapsZone'
  /** There is no property line around it yet. */
  | 'noProperty';

/** A problem, with the name of the property or zone it is about (when it is about one). */
export type ZoneFinding = { problem: ZoneProblem; name?: string };

/** What the editors say, the club API's refusal message and the "Fix this zone" line. */
export const ZONE_PROBLEMS: Record<ZoneProblem, (name?: string) => string> = {
  ...(Object.fromEntries(
    Object.entries(ZONE_SHAPE_PROBLEMS).map(([problem, words]) => [problem, () => words]),
  ) as Record<ShapeProblem, () => string>),
  outsideProperty: (name) =>
    `This zone goes outside ${name ? `the ${name} property line` : 'the property line'}. Keep every corner inside the line (on it is fine).`,
  overlapsZone: (name) =>
    `This zone overlaps ${name ? `“${name}”` : 'another zone'}. Zones may touch along a side but never share ground: move the corners off it.`,
  noProperty: () =>
    'This zone is not on a property yet. Draw the property line around it, then save the zone.',
};

/** A finding in words. */
export const zoneProblemWords = (found: ZoneFinding) => ZONE_PROBLEMS[found.problem](found.name);

/** What the admin's zone list says above a zone that breaks the rule (saved before it). */
export const FIX_THIS_ZONE = 'Fix this zone';

/** The note under a flagged zone in both editors' zone lists: Fix this zone, then what is wrong. */
export const fixThisZoneNote = (found: ZoneFinding) =>
  `${FIX_THIS_ZONE}: ${zoneProblemWords(found)}`;

/**
 * Why a zone is refused among its property and the property's other active zones
 * (`otherZonesOfProperty`, without this one), or null when it is a good one: the shape rule
 * (corners, crossing sides), then inside its property (every corner inside the line or on it, no
 * side crossing it), then no shared ground with another zone. Touching sides, shared corners and
 * gaps are allowed. Compared at 1e-7 degree (the mesh's resolution).
 */
export function zoneProblem(
  zone: { boundary: Shape },
  property: { name?: string; boundary: Shape } | undefined,
  otherZonesOfProperty: readonly { name: string; boundary: Shape }[],
): ZoneFinding | null {
  const shape = shapeProblem(zone.boundary);
  if (shape) return { problem: shape };
  if (!property) return { problem: 'noProperty' };
  if (!shapeWithin(zone.boundary, property.boundary)) {
    return { problem: 'outsideProperty', ...(property.name ? { name: property.name } : {}) };
  }
  const overlapped = otherZonesOfProperty.find((other) =>
    shapesOverlap(zone.boundary, other.boundary),
  );
  if (overlapped) return { problem: 'overlapsZone', name: overlapped.name };
  return null;
}

const isActive = (place: { active?: boolean }) => place.active !== false;
/** Lower mesh id first; one with none yet (made offline, not synced) last. */
const meshOrder = (p: { meshId?: number | undefined }) => p.meshId ?? Number.MAX_SAFE_INTEGER;
const byMeshId = (a: { meshId?: number | undefined }, b: { meshId?: number | undefined }) =>
  meshOrder(a) - meshOrder(b);

/**
 * Where a point ([lon, lat]) is: the property it is on and the zone it is in, each absent when
 * none. The one rule for every phone and the club API: a point on a line counts as inside, and
 * where two places share it (a side two zones share) the lower mesh id wins, so every phone
 * agrees. Inactive places are left out.
 */
export function placeAt<I>(
  point: readonly [number, number],
  properties: readonly Omit<ZoneGroundProperty<I>, 'name'>[],
  zones: readonly Omit<ZoneGroundZone<I>, 'name'>[],
): { propertyId?: I; zoneId?: I } {
  const holding = <P extends { meshId?: number | undefined; boundary: Shape; active?: boolean }>(
    places: readonly P[],
  ) =>
    places
      .filter(isActive)
      .sort(byMeshId)
      .find((p) => pointOnShape(point, p.boundary) !== 'outside');
  const property = holding(properties);
  const zone = holding(zones);
  return {
    ...(property ? { propertyId: property.id } : {}),
    ...(zone ? { zoneId: zone.id } : {}),
  };
}

/**
 * A stand's zone: where it stands (`placeAt`), never stored, so it follows the zone's lines as
 * they are redrawn. The one rule for the club API (an old app's `areaId`) and both apps' lists.
 */
export const standZoneId = <I>(
  stand: { lat: number; lon: number },
  zones: readonly Omit<ZoneGroundZone<I>, 'name'>[],
): I | undefined => placeAt([stand.lon, stand.lat], [], zones).zoneId;

/**
 * The property a zone's shape belongs to: the active one holding most of its corners (`placeAt`
 * of each), the lower mesh id on a tie; undefined when no corner is on a property. How the club
 * API gives an area from before zones (or a zone sent by an app from before zones) its property,
 * and how the editors know which property a zone is drawn in.
 */
export function zoneHome<P extends Omit<ZoneGroundProperty<unknown>, 'name'>>(
  boundary: Shape,
  properties: readonly P[],
): P | undefined {
  const counts = new Map<P, number>();
  for (const ring of polygonRings(boundary).slice(0, 1)) {
    for (const corner of ringCorners(ring)) {
      const { propertyId } = placeAt(corner, properties, []);
      const home = properties.find((p) => isActive(p) && p.id === propertyId);
      if (home) counts.set(home, (counts.get(home) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort(([a, n], [b, m]) => m - n || byMeshId(a, b))[0]?.[0];
}

/**
 * The property a zone belongs to: the one it names, else the one it lies in (`zoneHome`): an
 * area from before zones that this phone has not had its property for yet.
 */
export const zonePropertyId = <I>(
  zone: { boundary: Shape; propertyId?: I | undefined },
  properties: readonly Omit<ZoneGroundProperty<I>, 'name'>[],
): I | undefined => zone.propertyId ?? zoneHome(zone.boundary, properties)?.id;

/**
 * A property's active zones (other than `exceptId`), by `zonePropertyId`: what `zoneProblem`
 * checks a zone against, and what a redrawn property line must keep inside it.
 */
export const zonesOfProperty = <I, Z extends ZoneGroundZone<I>>(
  zones: readonly Z[],
  properties: readonly Omit<ZoneGroundProperty<I>, 'name'>[],
  propertyId: I,
  exceptId?: I,
): Z[] =>
  zones.filter(
    (z) => isActive(z) && z.id !== exceptId && zonePropertyId(z, properties) === propertyId,
  );

/**
 * A zone among the club's ground: its property (the one it names, else the one it lies in,
 * `zoneHome`) and what the rule finds, null when it is a good one. Drawn off every property it
 * is `outsideProperty`, or `noProperty` when the club has no property line yet. The one check for
 * the club API's zone writes, both editors' Done and the zone list's "Fix this zone".
 */
export function zoneOnGround<I, P extends ZoneGroundProperty<I>>(
  zone: { id?: I; boundary: Shape; propertyId?: I | undefined },
  properties: readonly P[],
  zones: readonly ZoneGroundZone<I>[],
): { property: P | undefined; found: ZoneFinding | null } {
  const propertyId = zonePropertyId(zone, properties);
  const property = properties.find((p) => isActive(p) && p.id === propertyId);
  if (!property) {
    const shape = shapeProblem(zone.boundary);
    const problem = shape ?? (properties.some(isActive) ? 'outsideProperty' : 'noProperty');
    return { property, found: { problem } };
  }
  const neighbours = zonesOfProperty(zones, properties, property.id, zone.id);
  return { property, found: zoneProblem(zone, property, neighbours) };
}

/**
 * Each active zone that breaks the rule (saved before it, an area from before zones), by id,
 * with what is wrong: the admin's zone list shows "Fix this zone" with these words. Never
 * deleted or clipped; any edit of it must pass the rule. Overlapping zones are both flagged.
 */
export function zoneFindings<I>(
  properties: readonly ZoneGroundProperty<I>[],
  zones: readonly ZoneGroundZone<I>[],
): Map<I, ZoneFinding> {
  const found = new Map<I, ZoneFinding>();
  for (const zone of zones.filter(isActive)) {
    const problem = zoneOnGround(zone, properties, zones).found;
    if (problem) found.set(zone.id, problem);
  }
  return found;
}

/** The editors offer the next free "Zone N" as a new zone's name, which the admin may change. */
export function suggestedZoneName(zones: readonly { name: string }[]): string {
  const taken = new Set(zones.map((z) => z.name.trim().toLowerCase()));
  for (let n = zones.length + 1; ; n++) if (!taken.has(`zone ${n}`)) return `Zone ${n}`;
}

/** How near (in metres) a corner must be to a neighbour's side or the property line to snap onto it. */
export const ZONE_SNAP_METRES = 3;

/** A line a zone's corner may snap onto, and the side of it the corner must stay on. */
export interface SnapTarget {
  boundary: Shape;
  /** `inside` for the property line (a zone stays in it); `outside` for a neighbouring zone. */
  keep: 'inside' | 'outside';
}

/** Steps of 1e-7 degree: the grid every shape rule compares at. */
const GRID = 1e7;

/**
 * A corner as the zone editors place it: onto the nearest corner of a neighbouring zone or the
 * property line within `ZONE_SNAP_METRES`, else onto the nearest point of one of their sides,
 * so neighbouring zones meet without slivers or overlaps. A point on a side is put on the
 * 1e-7 degree grid on the side it must keep (`SnapTarget.keep`), so the rules read it as on the
 * line or a hair off it, never across. Unchanged when nothing is that near.
 */
export function snapCorner(
  at: LonLat,
  targets: readonly SnapTarget[],
  metres = ZONE_SNAP_METRES,
): LonLat {
  const kx = METRES_PER_DEGREE * Math.cos((at[1] * Math.PI) / 180);
  const ky = METRES_PER_DEGREE;
  const dist = (a: readonly number[], b: readonly number[]) =>
    Math.hypot((a[0]! - b[0]!) * kx, (a[1]! - b[1]!) * ky);
  let corner: { at: LonLat; d: number } | null = null;
  let side: { at: LonLat; d: number; target: SnapTarget } | null = null;
  for (const target of targets) {
    for (const ring of polygonRings(target.boundary)) {
      const corners = ringCorners(ring);
      for (let i = 0; i < corners.length; i++) {
        const a = corners[i]!;
        const b = corners[(i + 1) % corners.length]!;
        const d = dist(at, a);
        if (d <= metres && (!corner || d < corner.d)) corner = { at: [a[0], a[1]], d };
        // The nearest point of side ab, in metres on the ground.
        const [abx, aby] = [(b[0] - a[0]) * kx, (b[1] - a[1]) * ky];
        const [apx, apy] = [(at[0] - a[0]) * kx, (at[1] - a[1]) * ky];
        const len = abx * abx + aby * aby;
        const t = len === 0 ? 0 : Math.max(0, Math.min(1, (apx * abx + apy * aby) / len));
        const p: LonLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const ds = dist(at, p);
        if (ds <= metres && (!side || ds < side.d)) side = { at: p, d: ds, target };
      }
    }
  }
  if (corner) return corner.at;
  if (!side) return at;
  const { at: p, target } = side;
  // The grid points around it, nearest first, the first on the side it must keep.
  const [lon, lat] = [p[0] * GRID, p[1] * GRID];
  const options: LonLat[] = [Math.floor, Math.ceil]
    .flatMap((x) => [Math.floor, Math.ceil].map((y): LonLat => [x(lon) / GRID, y(lat) / GRID]))
    .sort((a, b) => dist(a, p) - dist(b, p));
  const away = target.keep === 'inside' ? 'outside' : 'inside';
  return options.find((o) => pointOnShape(o, target.boundary) !== away) ?? p;
}

/**
 * What a zone's corners snap onto in the editors: every active property line (kept inside) and
 * every other active zone (kept outside). Properties never share ground, so a corner near a line
 * is near its own property's.
 */
export const zoneSnapTargets = (
  properties: readonly { boundary: Shape; active?: boolean }[],
  zones: readonly { id: unknown; boundary: Shape; active?: boolean }[],
  editingId?: unknown,
): SnapTarget[] => [
  ...properties.filter(isActive).map((p) => ({ boundary: p.boundary, keep: 'inside' as const })),
  ...zones
    .filter((z) => isActive(z) && z.id !== editingId)
    .map((z) => ({ boundary: z.boundary, keep: 'outside' as const })),
];

/**
 * A zone editor's drawing step with its corner snapped (`snapCorner`): a corner added or moved
 * (a tap, a drag, Add corner or Move corner to the cross). Every other step is unchanged. Both
 * editors pass their steps through it while a zone is drawn.
 */
export function snapDrawAction(action: DrawAction, targets: readonly SnapTarget[]): DrawAction {
  if (action.type === 'add') return { ...action, at: snapCorner(action.at, targets) };
  if (action.type === 'move') return { ...action, to: snapCorner(action.to, targets) };
  return action;
}
