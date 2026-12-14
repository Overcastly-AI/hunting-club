/**
 * A hunter's position from the radio's node DB, and the one freshness rule for it (docs/SPEC.md
 * "Location privacy", rule 7): a position counts as where a hunter is now only if it was heard on
 * this outing, at or after their check-in and after their last check-out, each on this phone's
 * clock (Outing). The map's dot, the pin
 * on an alert about them (shownPosition, whoIs) and the pin in an OverdueAlert (overdue.ts) all
 * read it here, so a missed check-out or a radio still holding yesterday's fix never shows or
 * sends an old spot.
 */
import type { LatLon, NodeRecord } from '@huntclub/mesh';
import type { MemberCheckIn } from './memberCheckIn';
import { SECOND_MS, SENDER_CLOCK_SKEW_MS } from './config';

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
 * When this phone heard the position, or the older time in it (NodeRecord.positionAt: this
 * phone's clock, and set even when the sender's radio has no clock and sends time 0), else the
 * time in the position, else when the radio last heard the node.
 */
export function nodePosition(node: PositionedNode): (LatLon & { heardAt: number }) | undefined {
  const fix = nodeFix(node);
  if (!fix) return undefined;
  const heardAt = node.positionAt ?? (node.position?.time || node.lastHeard || 0) * SECOND_MS;
  return heardAt ? { ...fix, heardAt } : undefined;
}

/**
 * A hunter's current outing, for dating their positions. A position's `heardAt` is this phone's
 * clock, so each bound is compared on this phone's clock where it can be: the sender's own time
 * (`since`) is only a fallback, less SENDER_CLOCK_SKEW_MS for their clock being off ours.
 */
export interface Outing {
  /**
   * When the outing started on this phone's clock: when it first heard their CheckIn
   * (MemberCheckIn.outingHeardAt), or our own OpenCheckIn.checkedInAt.
   */
  startedAt?: number;
  /** Their check-in time on their clock (MemberCheckIn.since): used when `startedAt` is unknown. */
  since?: number;
  /** When this phone heard their last check-out (CheckInBoard.checkedOutAt: this phone's clock). */
  checkedOutAt?: number;
}

/**
 * A time another phone sent (`sentAt`, ms on its clock) as this phone's clock, given when this
 * phone heard it (`heardAt`): the sent time while it is within SENDER_CLOCK_SKEW_MS of that, else
 * the heard time (their clock is wrong: hours ahead would move a deadline to tomorrow, days behind
 * would make it long past).
 */
export function onOurClock(sentAt: number, heardAt: number): number {
  return Math.abs(sentAt - heardAt) > SENDER_CLOCK_SKEW_MS ? heardAt : sentAt;
}

/** Where `outing` starts on this phone's clock (see Outing); undefined: no start bound. */
function outingStart({ startedAt, since }: Outing): number | undefined {
  if (startedAt !== undefined) return startedAt;
  return since === undefined ? undefined : since - SENDER_CLOCK_SKEW_MS;
}

/** Whether a position heard at `heardAt` is from this outing: at or after check-in, after check-out. */
export function heardThisOuting(heardAt: number, outing: Outing): boolean {
  const start = outingStart(outing);
  const { checkedOutAt } = outing;
  return (
    (start === undefined || heardAt >= start) &&
    (checkedOutAt === undefined || heardAt > checkedOutAt)
  );
}

/** The outing of another member checked in as `checkIn` (none: not checked in), for outingPosition. */
export function memberOuting(
  checkIn: Pick<MemberCheckIn, 'since' | 'outingHeardAt'> | undefined,
  checkedOutAt: number | undefined,
): Outing {
  return {
    ...(checkIn?.outingHeardAt !== undefined ? { startedAt: checkIn.outingHeardAt } : {}),
    ...(checkIn ? { since: checkIn.since } : {}),
    ...(checkedOutAt !== undefined ? { checkedOutAt } : {}),
  };
}

/** The node's position if it was heard on this outing (heardThisOuting); else undefined. */
export function outingPosition(
  node: PositionedNode | undefined,
  outing: Outing,
): (LatLon & { heardAt: number }) | undefined {
  const heard = node ? nodePosition(node) : undefined;
  return heard && heardThisOuting(heard.heardAt, outing) ? heard : undefined;
}
