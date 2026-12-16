/**
 * The overdue rules (docs/SPEC.md "Safety"; OverdueMonitor, overdue.ts): when a check-in becomes
 * overdue (sunset plus the grace time, or the hunter's extension; never legal shooting hours), the
 * monitor's events, options and what it keeps (the keys it remembers alerts by: overdueKeys.ts).
 */
import type { LatLon, MeshClient } from '@huntclub/mesh';
import { nextCalendarDay, type SunApi } from '@huntclub/shared';
import type { CheckInController } from './checkIn';
import type { CheckInBoard } from './checkInBoard';
import { HOUR_MS, MINUTE_MS, type CoreConfig } from './config';
import { nodeFix, outingPosition, type Outing } from './position';

/**
 * With no sunset to count from (polar day or night at the place, coordinator decision
 * 2026-12-16), a check-in is overdue this many hours after it, so an alert still goes out.
 */
export const NO_SUNSET_OVERDUE_HOURS = 12;

/** What a deadline counts from: sunset plus the grace time, or the check-in (no sunset). */
export type OverdueBasis = 'sunset' | 'noSunset';

/**
 * A check-in's deadline before any extension: the first sunset + grace after the check-in time at
 * the place, today's or (a night hunt, checked in after tonight's) the next calendar day's; with
 * no sunset on the day it counts from, the check-in time plus NO_SUNSET_OVERDUE_HOURS.
 */
export function sunsetDeadline(
  checkedInAt: number,
  place: LatLon,
  graceMinutes: number,
  sun: SunApi,
): { at: number; basis: OverdueBasis } {
  const today = sun.localCalendarDay(new Date(checkedInAt));
  for (const day of [today, nextCalendarDay(today)]) {
    const times = sun.sunTimes(day, place.lat, place.lon);
    if (times.kind !== 'normal') break;
    const at = times.sunset.getTime() + graceMinutes * MINUTE_MS;
    if (at > checkedInAt) return { at, basis: 'sunset' };
  }
  return { at: checkedInAt + NO_SUNSET_OVERDUE_HOURS * HOUR_MS, basis: 'noSunset' };
}

/**
 * When a check-in becomes overdue: its deadline (sunsetDeadline), or the hunter's extension
 * (`until`) if later.
 */
export function overdueAt(
  checkedInAt: number,
  place: LatLon,
  graceMinutes: number,
  sun: SunApi,
  until?: number,
): number {
  const { at } = sunsetDeadline(checkedInAt, place, graceMinutes, sun);
  return until === undefined ? at : Math.max(at, until);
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
