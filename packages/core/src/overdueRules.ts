/**
 * The overdue rules (docs/SPEC.md "Safety"; OverdueMonitor, overdue.ts): when a check-in becomes
 * overdue (sunset plus the grace time, or the hunter's extension; never legal shooting hours), the
 * monitor's events, options and what it keeps, and the keys it remembers alerts by.
 */
import type { LatLon, MeshClient } from '@huntclub/mesh';
import type { SunApi } from '@huntclub/shared';
import type { CheckInController } from './checkIn';
import type { CheckInBoard } from './checkInBoard';
import { DAY_MS, MINUTE_MS, type CoreConfig } from './config';
import type { OpenCheckIn } from './openCheckIn';
import { nodeFix, outingPosition, type Outing } from './position';

/**
 * When a check-in becomes overdue: the first sunset + grace after the
 * check-in time at the given place, or the hunter's extension (`until`) if
 * later. Undefined when neither is known (no sunset in polar day/night and
 * no extension).
 */
export function overdueAt(
  checkedInAt: number,
  place: LatLon,
  graceMinutes: number,
  sun: SunApi,
  until?: number,
): number | undefined {
  let deadline: number | undefined;
  for (let dayOffset = 0; dayOffset <= 1 && deadline === undefined; dayOffset++) {
    const day = sun.localCalendarDay(new Date(checkedInAt + dayOffset * DAY_MS));
    const times = sun.sunTimes(day, place.lat, place.lon);
    if (times.kind !== 'normal') break;
    const at = times.sunset.getTime() + graceMinutes * MINUTE_MS;
    // Checked in after this evening's deadline (a night hunt): use tomorrow's.
    if (at > checkedInAt) deadline = at;
  }
  if (until === undefined) return deadline;
  return deadline === undefined ? until : Math.max(deadline, until);
}

export interface OverdueEvent {
  /** Node number of the hunter who is overdue. */
  subject: number;
  /** True when it is us. */
  self: boolean;
  checkInId: number;
  overdueAt: number;
  /** Our own detection, or an OverdueAlert heard from someone else. */
  source: 'detected' | 'heard';
}

export interface SelfPromptEvent {
  /** Our deadline (ms). */
  overdueAt: number;
  /** When the alert goes out if we don't answer (ms). */
  alertAt: number;
}

/**
 * What the monitor keeps on the phone (core's SafetyKeeper), so a relaunch or a new radio link
 * neither alerts twice nor gives an unanswered "Still out?" more time.
 */
export interface OverdueState {
  /** "subject:deadline" some phone already sent an OverdueAlert for (most recent last). */
  alerted: string[];
  /** Our "Still out?" prompt, while it is up. */
  selfPrompt: SelfPromptEvent | null;
}

export interface OverdueEvents {
  /** Someone (or we) is overdue and the party has been or is being alerted. */
  overdue: OverdueEvent;
  /** Our deadline passed: ask "Still out? Extend / Check out". */
  selfPrompt: SelfPromptEvent;
  /** We answered the prompt in time. */
  selfPromptCleared: { reason: 'extended' | 'checkedOut' };
  /** What `state` returns changed (an alert sent or heard, the prompt up or answered). */
  state: OverdueState;
}

export interface OverdueOptions {
  checkIns: CheckInController;
  board: CheckInBoard;
  /** Defaults to the on-device calculation; tests pass fixed times. */
  sun?: SunApi;
  /** Overrides of CORE_CONFIG.overdue (for example the club's grace minutes). */
  config?: Partial<CoreConfig['overdue']>;
  /**
   * Best known location of a node (its own, never another's), for its sunset and the pin in its
   * OverdueAlert. Defaults to the node DB.
   */
  locationOf?: (node: number) => LatLon | undefined;
  /**
   * Where the phone itself last found us (its GPS), for our own sunset when neither the check-in
   * nor the radio says where we are (the radio not linked yet). Only for the deadline; never sent.
   */
  selfPlace?: () => LatLon | undefined;
}

export interface SelfPrompt {
  /** Which deadline it is (selfKeyOf). */
  key: string;
  overdueAt: number;
  alertAt: number;
  /** Until alertAt; undefined once it passed (the alert waits for the radio). */
  timer: unknown;
}

export const keyOf = (subject: number, deadline: number) => `${subject >>> 0}:${deadline}`;
/** Whom a keyOf key is about. */
export const subjectOfKey = (key: string) => Number(key.slice(0, key.indexOf(':')));

/**
 * Which of our own deadlines this is, without the radio's node number: the check-in (its time,
 * kept across mode changes and new radio links) and its extension.
 */
export const selfKeyOf = (mine: OpenCheckIn) => `self:${mine.checkedInAt}:${mine.until ?? 0}`;

/** A key about our own deadline: selfKeyOf's, or an earlier version's keyOf(our node, …). */
export const isSelfKey = (key: string, me: number) =>
  key.startsWith('self:') || (me !== 0 && key.startsWith(`${me >>> 0}:`));

/**
 * The prompt is still for this deadline: the same check-in and extension, moved by less than a
 * minute (a fix from elsewhere puts sunset seconds away; a grace change or extension moves more).
 */
export const sameDeadline = (p: Pick<SelfPrompt, 'key' | 'overdueAt'>, key: string, due?: number) =>
  p.key === key && due !== undefined && Math.abs(due - p.overdueAt) < MINUTE_MS;

/**
 * Last known position of a node from the radio's node DB. With `outing`, only one heard on that
 * outing (position.ts, the rule the map uses); without, any fix (for sunset: the same ground).
 */
export function nodeLocation(
  client: Pick<MeshClient, 'nodes'>,
  node: number,
  outing?: Outing,
): LatLon | undefined {
  const record = client.nodes.get(node);
  if (!record) return undefined;
  if (!outing) return nodeFix(record);
  const at = outingPosition(record, outing);
  return at && { lat: at.lat, lon: at.lon };
}
