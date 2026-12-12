import type { LatLon, Unsubscribe } from '@huntclub/mesh';
import { roundLastKnown } from '@huntclub/shared';
import { useSyncExternalStore } from 'react';

/**
 * Where this phone last had a GPS fix, rounded to about a kilometre (shared `roundLastKnown`):
 * every map opens near the hunter (the shared `mapOpening`) before a new fix comes in, offline,
 * on iOS and Android. Fed by every fix the app gets (useYourLocation) and kept on the phone only
 * (`persistLastKnownPlace`); never sent over the mesh or to our backend, never logged.
 */
let place: LatLon | null = null;
const listeners = new Set<() => void>();

const same = (a: LatLon | null, b: LatLon | null) => a?.lat === b?.lat && a?.lon === b?.lon;

function set(next: LatLon | null): void {
  if (same(place, next)) return;
  place = next;
  for (const listener of [...listeners]) listener();
}

export const lastKnownPlace = {
  get: (): LatLon | null => place,
  subscribe: (listener: () => void): Unsubscribe => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** A fix came in: it becomes the phone's last place (rounded). */
export function recordFix(at: LatLon): void {
  set(roundLastKnown(at));
}

/** The phone's last place, kept current. */
export function useLastKnownPlace(): LatLon | null {
  return useSyncExternalStore(lastKnownPlace.subscribe, lastKnownPlace.get);
}

/** Where the last place is kept between app runs (SQLite's app_state in the app). */
export type LastKnownPlaceStorage = {
  load(): Promise<LatLon | null>;
  save(at: LatLon): Promise<void>;
};

/**
 * Loads the saved last place (unless a fix already came in this run), then saves each new one.
 * A failed read or write is dropped: the maps then open on their regional default.
 */
export function persistLastKnownPlace(storage: LastKnownPlaceStorage): Unsubscribe {
  let stopped = false;
  const save = () => {
    const at = place;
    if (at) void storage.save(at).catch(() => undefined);
  };
  const off = lastKnownPlace.subscribe(save);
  void storage
    .load()
    .then((saved) => {
      if (!stopped && saved && !place) set(saved);
    })
    .catch(() => undefined);
  return () => {
    stopped = true;
    off();
  };
}

/** For tests only. */
export function resetLastKnownPlaceForTests(): void {
  place = null;
  listeners.clear();
}
