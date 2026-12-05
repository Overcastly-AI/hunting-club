import { LocationManager, type GeolocationPosition } from '@maplibre/maplibre-react-native';
import type { LatLon } from '@huntclub/mesh';

import { askPermission, inform, type PermissionCopy } from './askPermission';

/**
 * The one place the app asks for location. Every feature that needs the
 * phone's GPS (center on me, check-in at a spot) calls `ensureLocationPermission`.
 *
 * Plain-language reason shown before the system prompt. The iOS system prompt
 * text is NSLocationWhenInUseUsageDescription in the app config.
 */
export const LOCATION_PERMISSION_COPY: PermissionCopy = {
  askTitle: 'Show where you are?',
  askBody:
    'Hunt Club uses your phone’s location to put you on the map and center the map on you. It stays on this phone. Your party or club only sees where you are while you are checked in.',
  deniedTitle: 'Location is off',
  deniedBody: 'To use your location, allow location for Hunt Club in your phone’s Settings.',
};

/**
 * Shown when location is allowed but the phone found no GPS fix in time
 * (indoors, heavy cover, or a cold GPS start with no internet). Nothing to fix in Settings.
 */
export const LOCATION_NO_FIX_COPY = {
  title: 'Still looking for GPS',
  body: 'Location is allowed, but your phone hasn’t found a GPS fix yet. Step out under open sky, away from buildings and heavy cover, then try again.',
} as const;

/**
 * How long to wait for a first GPS fix. Phones keep no fix until location
 * updates start, and a cold start with no internet (no assisted GPS) is slow.
 */
export const LOCATION_FIX_TIMEOUT_MS = 30_000;

/** True for a real position (iOS can send an empty update, e.g. a compass reading before any fix). */
export const isFix = (p: GeolocationPosition | null | undefined): p is GeolocationPosition =>
  p?.coords != null;

export const toLatLon = (p: GeolocationPosition): LatLon => ({
  lat: p.coords.latitude,
  lon: p.coords.longitude,
});

let grantedThisSession = false;

/**
 * Explains why, asks the system (Android: fine + coarse; iOS: when in use) and,
 * on refusal, offers to open Settings. Resolves true once location is allowed.
 */
export async function askLocationPermission(): Promise<boolean> {
  if (!grantedThisSession) {
    grantedThisSession = await askPermission({
      copy: LOCATION_PERMISSION_COPY,
      request: () => LocationManager.requestPermissions(),
    });
  }
  return grantedThisSession;
}

/**
 * The phone's position: the last fix if it has one, otherwise starts location
 * updates and waits for the first fix. Null if none arrives within `timeoutMs`.
 */
export function waitForFix(
  timeoutMs = LOCATION_FIX_TIMEOUT_MS,
): Promise<GeolocationPosition | null> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (position: GeolocationPosition | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      LocationManager.removeListener(onUpdate);
      resolve(position);
    };
    const onUpdate = (position: GeolocationPosition) => {
      if (isFix(position)) finish(position);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    // Listening starts the phone's location updates (iOS and Android only report a
    // last fix once something has started them).
    LocationManager.addListener(onUpdate);
    void LocationManager.getCurrentPosition().then((position) => {
      if (isFix(position)) finish(position);
    });
  });
}

/**
 * Asks for location if needed, then finds the phone. Returns your position, or
 * null when location is not allowed ("Location is off", with Settings) or no GPS
 * fix came in time ("Still looking for GPS").
 */
export async function ensureLocationPermission(): Promise<LatLon | null> {
  if (!(await askLocationPermission())) return null;
  const position = await waitForFix();
  if (!position) {
    inform(LOCATION_NO_FIX_COPY.title, LOCATION_NO_FIX_COPY.body);
    return null;
  }
  return toLatLon(position);
}

/** For tests only. */
export function resetLocationPermissionForTests(): void {
  grantedThisSession = false;
}
