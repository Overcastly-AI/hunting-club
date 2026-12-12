import { conditionsReadout, nextTimeReadout } from '@huntclub/shared';

import type { useCheckInState } from '../checkin/CheckInRadio';
import { overdueTime } from '../checkin/overdueNote';
import { useConditions } from '../weather/useConditions';
import type { CameraView } from './geo';

/** Below this zoom the map centre is too vague for sunrise and sunset. */
const CONDITIONS_MIN_ZOOM = 8;

type CheckIn = ReturnType<typeof useCheckInState>;

/** While checked in: when the overdue alert goes out, if the phone knows. */
export const overdueAtOf = (
  { current, radio }: CheckIn,
  you: { lat: number; lon: number } | null,
) =>
  current
    ? overdueTime(
        current.checkedInAt,
        current.placement.pin ?? you ?? undefined,
        radio?.graceMinutes ?? 0,
        current.until,
      )
    : undefined;

/**
 * Sunrise, sunset, wind and temperature where you are (else the map's centre, close enough):
 * the pill's card, the scent cone and the one next time (the overdue time first while checked
 * in). Sunrise and sunset only, never shooting hours.
 */
export function useMapReadout(
  you: { lat: number; lon: number } | null,
  view: CameraView,
  overdueAt: number | undefined,
  checkedIn: boolean,
  now: number,
) {
  const conditionsPlace = you ?? (view.zoom >= CONDITIONS_MIN_ZOOM ? view.center : null);
  const weather = useConditions(conditionsPlace, now);
  const readout = conditionsReadout({ place: conditionsPlace, now, ...weather });
  const weatherUpdated =
    weather.updated && weather.updatedSpoken
      ? { short: weather.updated, spoken: weather.updatedSpoken }
      : null;
  const next = nextTimeReadout(readout, overdueAt, now, { overdueFirst: checkedIn });
  return { readout, weatherUpdated, next };
}
