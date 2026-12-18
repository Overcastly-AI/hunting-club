import { NO_SUNSET_OVERDUE_HOURS, SUN, overdueAt, sunsetDeadline } from '@huntclub/core';
import type { LatLon } from '@huntclub/mesh';

import { formatClockTime } from '@huntclub/shared';
import { OVERDUE_ALERT_TEXT, type Audience } from '../domain/audience';

/**
 * When the overdue alert goes out for a check-in at `place` (sunset plus the grace time, from
 * core, or with no sunset there the no-sunset hours; or the extension, if later). Undefined while
 * the phone does not know where.
 */
export function overdueTime(
  checkedInAt: number,
  place: LatLon | undefined,
  graceMinutes: number,
  until?: number,
): number | undefined {
  return place ? overdueAt(checkedInAt, place, graceMinutes, SUN, until) : undefined;
}

/** The overdue rule in words: "sunset plus 30 minutes" (the check-in line, the Club tab's header). */
export const sunsetPlus = (graceMinutes: number) => `sunset plus ${graceMinutes} minutes`;

/** The overdue line, and the clock time in it (drawn in ink), when the phone knows it. */
export type OverdueNote = { text: string; time: string | null };

/**
 * The plain line above the slider: when an overdue alert would go out (core's sunsetDeadline),
 * "If you haven’t checked out by 5:08 PM, club members get an overdue alert. That is sunset plus
 * 30 minutes." Where the sun neither sets nor rises that day, the rule it really follows: "That is
 * 12 hours after you check in: the sun doesn’t set here today." Sunrise and sunset only: never
 * legal shooting hours.
 */
export function overdueNote(
  checkedInAt: number,
  place: LatLon | undefined,
  graceMinutes: number,
  audience: Audience,
): OverdueNote {
  const rulePlus = sunsetPlus(graceMinutes);
  if (!place) {
    return {
      text: `If you haven’t checked out by ${rulePlus}, ${OVERDUE_ALERT_TEXT[audience]}.`,
      time: null,
    };
  }
  const { at, basis } = sunsetDeadline(checkedInAt, place, graceMinutes, SUN);
  const time = formatClockTime(new Date(at));
  const rule =
    basis === 'sunset'
      ? rulePlus
      : `${NO_SUNSET_OVERDUE_HOURS} hours after you check in: the sun doesn’t set here today`;
  return {
    text: `If you haven’t checked out by ${time}, ${OVERDUE_ALERT_TEXT[audience]}. That is ${rule}.`,
    time,
  };
}
