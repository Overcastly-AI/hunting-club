/**
 * A hunter's position from the radio's node DB, and the one freshness rule for it (docs/SPEC.md
 * "Location privacy", rule 7): a position counts as where a hunter is now only if it was heard on
 * this outing, at or after their check-in and after their last check-out. The map's dot, the pin
 * on an alert about them (shownPosition, whoIs) and the pin in an OverdueAlert (overdue.ts) all
 * read it here, so a missed check-out or a radio still holding yesterday's fix never shows or
 * sends an old spot.
 */
import type { LatLon, NodeRecord } from '@huntclub/mesh';
import { SECOND_MS } from './config';

/** The fields of a node record a position is read from (MeshClient's NodeRecord fits). */
export type PositionedNode = Pick<NodeRecord, 'lastHeard' | 'positionAt'> & {
  position?: { latitudeI?: number; longitudeI?: number; time?: number };
};

/** The node's GPS position, dated or not; undefined with no fix. */
export function nodeFix(node: PositionedNode): LatLon | undefined {
  const p = node.position;
  if (p?.latitudeI === undefined || p.longitudeI === undefined) return undefined;
  if (p.latitudeI === 0 && p.longitudeI === 0) return undefined; // no GPS fix
  return { lat: p.latitudeI / 1e7, lon: p.longitudeI / 1e7 };
}

/**
 * The node's GPS position and when it was heard (ms); undefined with no fix or no time for it.
 * When this phone heard the position (its own clock: no skew, and set even when the sender's radio
 * has no clock and sends time 0), else the time in the position, else when the radio last heard
 * the node.
 */
export function nodePosition(node: PositionedNode): (LatLon & { heardAt: number }) | undefined {
  const fix = nodeFix(node);
  if (!fix) return undefined;
  const heardAt = node.positionAt ?? (node.position?.time || node.lastHeard || 0) * SECOND_MS;
  return heardAt ? { ...fix, heardAt } : undefined;
}

/** A hunter's current outing: when they checked in, and when this phone last heard them check out. */
export interface Outing {
  /** Their check-in time (ms): MemberCheckIn.since, or our own OpenCheckIn.checkedInAt. */
  since?: number;
  /** Their last check-out as heard here (ms): CheckInBoard.checkedOutAt. */
  checkedOutAt?: number;
}

/** Whether a position heard at `heardAt` is from this outing: at or after check-in, after check-out. */
export const heardThisOuting = (heardAt: number, { since, checkedOutAt }: Outing): boolean =>
  (since === undefined || heardAt >= since) &&
  (checkedOutAt === undefined || heardAt > checkedOutAt);

/** The node's position if it was heard on this outing (heardThisOuting); else undefined. */
export function outingPosition(
  node: PositionedNode | undefined,
  outing: Outing,
): (LatLon & { heardAt: number }) | undefined {
  const heard = node ? nodePosition(node) : undefined;
  return heard && heardThisOuting(heard.heardAt, outing) ? heard : undefined;
}
