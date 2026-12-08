import { LocationManager, type GeolocationPosition } from '@maplibre/maplibre-react-native';
import type { LatLon, PhonePosition } from '@huntclub/mesh';
import { PermissionsAndroid, Platform } from 'react-native';

import { askPermission, inform, type PermissionCopy } from './askPermission';
import { PERMISSION_REASONS } from './reasons';

/**
 * The one place the app asks for location. Every feature that needs the
 * phone's GPS (center on me, check-in at a spot) calls `ensureLocationPermission`.
 *
 * Plain-language reason shown before the system prompt: the same words as the iOS
 * system prompt (PERMISSION_REASONS).
 */
export const LOCATION_PERMISSION_COPY: PermissionCopy = {
  askTitle: 'Show where you are?',
  askBody: PERMISSION_REASONS.location,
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
 * Whether location is already allowed, found without ever asking (no explanation, no system
 * prompt), so a screen can show you as it opens. Android: fine or coarse location is granted.
 * iOS has no way to read the permission that cannot ask, so it counts as allowed once the hunter
 * allowed it this session or the phone hands over a fix it already has (CLLocationManager's
 * cached fix, nil unless location is allowed; it never asks, so a lapsed "Allow Once" stays
 * unasked). False on any error.
 */
export async function isLocationAllowed(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      const P = PermissionsAndroid.PERMISSIONS;
      return (
        (await PermissionsAndroid.check(P.ACCESS_FINE_LOCATION)) ||
        (await PermissionsAndroid.check(P.ACCESS_COARSE_LOCATION))
      );
    }
    return grantedThisSession || isFix(await LocationManager.getCurrentPosition());
  } catch {
    return false;
  }
}

/**
 * Asks for location if needed, then finds the phone. Returns your position, or
 * null when location is not allowed ("Location is off", with Settings) or no GPS
 * fix came in time ("Still looking for GPS").
 */
export async function ensureLocationPermission(): Promise<LatLon | null> {
  const fix = await ensureLocationFix();
  return fix && toLatLon(fix);
}

/**
 * `ensureLocationPermission`'s fix as the phone gave it (with how far off it may be, for your
 * dot's accuracy ring): null when location is not allowed or no fix came in time, said as there.
 */
export async function ensureLocationFix(): Promise<GeolocationPosition | null> {
  if (!(await askLocationPermission())) return null;
  const position = await waitForFix();
  if (!position) {
    inform(LOCATION_NO_FIX_COPY.title, LOCATION_NO_FIX_COPY.body);
    return null;
  }
  return position;
}

/** How far off a fix may be, in metres (null when the phone does not say). */
export const fixAccuracy = (p: GeolocationPosition): number | null => {
  const accuracy = p.coords.accuracy;
  return typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null;
};

/**
 * The phone's current fix for sharing over the radio while checked in, found without ever
 * asking (no explanation, no system prompt): null when location is not allowed or the phone has
 * no fix. Never logged.
 */
export async function phoneFix(): Promise<PhonePosition | null> {
  try {
    if (!(await isLocationAllowed())) return null;
    const position = await LocationManager.getCurrentPosition();
    if (!isFix(position)) return null;
    const { altitude } = position.coords;
    return {
      ...toLatLon(position),
      ...(typeof altitude === 'number' ? { altitude } : {}),
      time: position.timestamp,
    };
  } catch {
    return null;
  }
}

/** For tests only. */
export function resetLocationPermissionForTests(): void {
  grantedThisSession = false;
}
