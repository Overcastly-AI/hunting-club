// The zone editors' snapping (docs/SPEC.md "Properties, zones and location privacy"): a corner
// drawn near a neighbouring zone or the property line goes onto it, so neighbouring zones meet
// without slivers or overlaps. What to snap onto is zones.ts `zoneSnapTargets`. Pure, so it runs
// everywhere, offline.
import type { DrawAction } from '../map/draw';
import { polygonRings, type Ring } from '../tiles/maps';
import { METRES_PER_DEGREE, pointOnShape, ringCorners } from '../map/propertyLine';
import type { ZoneGroundProperty } from './zones';

type LonLat = Ring[number];

/** How near (in metres) a corner must be to a neighbour's side or the property line to snap onto it. */
export const ZONE_SNAP_METRES = 3;

/** A line a zone's corner may snap onto, and the side of it the corner must stay on. */
export interface SnapTarget {
  boundary: ZoneGroundProperty['boundary'];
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
 * A zone editor's drawing step with its corner snapped (`snapCorner`): a corner added or moved
 * (a tap, a drag, Add corner or Move corner to the cross). Every other step is unchanged. Both
 * editors pass their steps through it while a zone is drawn.
 */
export function snapDrawAction(action: DrawAction, targets: readonly SnapTarget[]): DrawAction {
  if (action.type === 'add') return { ...action, at: snapCorner(action.at, targets) };
  if (action.type === 'move') return { ...action, to: snapCorner(action.to, targets) };
  return action;
}
