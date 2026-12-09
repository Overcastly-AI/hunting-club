import { SECOND_MS } from '@huntclub/core';

// Types only: the app's scripts bundle the map's data code for plain node (no React Native).
import type { AwayState } from '../notifications/away';

/** The map redraws from the radio at most this often: a busy mesh hears several packets a second. */
export const MAP_UPDATE_INTERVAL_MS = SECOND_MS;

/** Always on screen: for feeders with no app around them (tests, the screenshot tools). */
const ON_SCREEN: AwayState = { isAway: () => false, onChange: () => () => undefined };

export type PaceOptions = {
  /** Whether the app is on screen: the app passes `appAway` (its AppState); default always. */
  away?: AwayState;
  /** At most one run per this long, ms; 0 runs every request at once. */
  intervalMs?: number;
};

export type Paced = {
  /** Something changed: run now, or once the interval is up or the app is back on screen. */
  request(): void;
  stop(): void;
};

/**
 * Paces a redraw: the first request runs at once, the ones after it in the same interval run as
 * one at its end, and none runs while the app is away (background, phone locked); a request made
 * meanwhile runs as soon as it is back. For drawing only: safety (Ask for a Hand, overdue,
 * notifications) listens to the radio directly and is never paced.
 */
export function pace(
  run: () => void,
  { away = ON_SCREEN, intervalMs = MAP_UPDATE_INTERVAL_MS }: PaceOptions = {},
): Paced {
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    pending = false;
    run();
    if (intervalMs <= 0) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (pending && !away.isAway()) flush();
    }, intervalMs);
  };
  const offAway = away.onChange((isAway) => {
    if (!isAway && pending && timer === undefined) flush();
  });
  return {
    request() {
      pending = true;
      if (timer === undefined && !away.isAway()) flush();
    },
    stop() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending = false;
      offAway();
    },
  };
}
