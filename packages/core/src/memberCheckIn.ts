/**
 * Another member's check-in and check-out as heard over the mesh (CheckInBoard keeps them), and
 * the rules read from them: whether a check-out ended something, whether a position may be drawn.
 */
import { AppMessageType, type CheckInMode, type CheckOut, type LatLon } from '@huntclub/mesh';
import type { LocationPolicy } from '@huntclub/shared';
import type { Heard } from './heardIn';

/** Someone else's open check-in, as heard over the mesh. */
export interface MemberCheckIn {
  node: number;
  mode: CheckInMode;
  standId?: number;
  zoneId?: number;
  pin?: LatLon;
  /** Message id of their latest CheckIn. */
  checkInId: number;
  /** When they checked in (ms): their timestamp if sent, else when we heard it. */
  since: number;
  /** They extended: expect them out until this time (ms). */
  until?: number;
  /** Their latest CheckIn's own time (Unix seconds), when it had one. */
  sentAt?: number;
  /** When this phone heard their latest CheckIn (ms, this phone's clock). */
  heardAt?: number;
  /**
   * When this phone first heard this outing's CheckIn (ms, this phone's clock), kept across mode
   * changes: where its positions start (position.ts). Absent in one kept before it was.
   */
  outingHeardAt?: number;
  /** What they share (their latest CheckIn's `share`); absent from an older app: exact. */
  share?: LocationPolicy;
  /** Sharing zone only: the property they are on (mesh id); absent off every property. */
  propertyId?: number;
  /** Sharing zone only: when this phone last heard their zone (CheckIn or ZonePresence, ms). */
  zoneHeardAt?: number;
  /** Sharing zone only: their latest zone's own time (Unix seconds): a later one wins. */
  zoneSentAt?: number;
  /**
   * They went from zone only back to exact at this time (ms, this phone's clock): a position
   * heard before it is from while they shared zone only and is never drawn.
   */
  positionsFrom?: number;
  /** The party their latest CheckIn was heard in (heardIn.ts); absent in one kept before it was. */
  party?: string;
}

/** A check-in as something heard (heardIn.ts): one kept without its hearing time, by `since`. */
export const checkInHeard = (entry: MemberCheckIn): Heard => ({
  ...entry,
  heardAt: entry.heardAt ?? entry.since,
});

/**
 * Whether the map may draw `entry`'s position heard at `heardAt`: never while they share zone only
 * (unless their Ask for a Hand is open: `helpOpen`), nor one heard while they did.
 */
export function positionShown(
  entry: Pick<MemberCheckIn, 'share' | 'positionsFrom'>,
  heardAt: number,
  helpOpen = false,
): boolean {
  if (helpOpen) return true;
  if (entry.share === 'zone') return false;
  return entry.positionsFrom === undefined || heardAt >= entry.positionsFrom;
}

/** Another member's latest check-out, as heard over the mesh. */
export interface MemberCheckOut {
  node: number;
  /** The check-in it ended (the CheckOut's `checkInId`), when it said. */
  checkInId?: number;
  /** The CheckOut's own time (Unix seconds), when it had one. */
  sentAt?: number;
  /** When this phone heard it (ms, this phone's clock). */
  heardAt: number;
  /** The party it was heard in (heardIn.ts); absent in one kept before it was. */
  party?: string;
}

/**
 * Our own CheckOut: the check-in it ended and its time (Unix seconds), both always sent, and its
 * message id (sent again under it: CheckInController.repeatCheckOut; absent in one kept before it
 * was).
 */
export type OwnCheckOut = Required<Pick<MemberCheckOut, 'checkInId' | 'sentAt'>> & { id?: number };

/** The CheckOut message for our check-out `out` (the safety outbox sends it from our node). */
export const checkOutMessage = (out: Required<OwnCheckOut>): Omit<CheckOut, 'sender'> => ({
  type: AppMessageType.CheckOut,
  id: out.id,
  time: out.sentAt,
  checkInId: out.checkInId,
});

/**
 * Whether check-out `out` ended something of that hunter's (a check-in, or an Ask for a Hand made
 * during it) from check-in `checkInId`, sent at `time` (Unix seconds): the check-in it ended, or
 * sent at or before it. Neither known: not ended (a late, older check-out never ends a newer one).
 */
export function endedByCheckOut(
  out: Pick<MemberCheckOut, 'checkInId' | 'sentAt'>,
  checkInId: number | undefined,
  time: number | undefined,
): boolean {
  if (checkInId !== undefined && out.checkInId === checkInId) return true;
  return out.sentAt !== undefined && time !== undefined && time <= out.sentAt;
}
