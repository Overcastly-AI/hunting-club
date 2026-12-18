import { APP_NAME } from '@huntclub/shared/app';
import { LocationManager, type GeolocationPosition } from '@maplibre/maplibre-react-native';
import type { LatLon, PhonePosition } from '@huntclub/mesh';
import { PermissionsAndroid, Platform } from 'react-native';

import {
  locationAccuracy,
  locationAuthorization,
  requestFullAccuracy,
} from '../../modules/phone-settings';
import { inform } from '../ui/dialogs';
import { askPermission, offerFix, type PermissionCopy } from './askPermission';
import { locationSwitchOff, openLocationSettings } from './locationSwitch';
import { PERMISSION_FIXES, PERMISSION_REASONS, PRECISE_LOCATION_PURPOSE_KEY } from './reasons';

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
  // The words Android's Location switch off shows too: iOS reads Location Services off as this.
  deniedTitle: PERMISSION_FIXES.locationSwitch.forGps.title,
  deniedBody: `To use your location, allow location for ${APP_NAME} in your phone’s Settings.`,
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

/**
 * A fix good enough to pin a check-in spot: no older than this, and no rougher. The one source
 * for both limits. A cached fix from an hour ago, or an approximate one (often a kilometre or
 * more), would send the party to the wrong place.
 */
export const PIN_FIX_LIMITS = { maxAgeMs: 2 * 60_000, maxAccuracyM: 50 } as const;

/** Below this a fix time is in seconds, not ms (year 1973 in ms). */
const SECONDS_BEFORE = 1e11;

/**
 * When the phone took the fix, ms since the epoch. MapLibre hands Android's in ms but iOS's in
 * seconds (MLRNLocation.m: timeIntervalSince1970), so both are read the same here.
 */
export function fixTime(p: GeolocationPosition): number {
  return p.timestamp < SECONDS_BEFORE ? p.timestamp * 1000 : p.timestamp;
}

/** Fresh and close enough to pin a spot (PIN_FIX_LIMITS); an unknown accuracy or time is not. */
export function isPinFix(
  p: GeolocationPosition | null | undefined,
  now: number,
): p is GeolocationPosition {
  if (!isFix(p)) return false;
  const { accuracy } = p.coords;
  const ageMs = Math.abs(now - fixTime(p));
  return (
    Number.isFinite(accuracy) &&
    accuracy >= 0 &&
    accuracy <= PIN_FIX_LIMITS.maxAccuracyM &&
    ageMs <= PIN_FIX_LIMITS.maxAgeMs
  );
}

export const toLatLon = (p: GeolocationPosition): LatLon => ({
  lat: p.coords.latitude,
  lon: p.coords.longitude,
});

/**
 * Only where the real permission can't be read (iOS without the phone-settings module): whether
 * the hunter allowed location this session. Never trusted where the phone can say, because an iOS
 * "Allow Once" lapses when the app leaves the screen for a while.
 */
let grantedThisSession = false;

/**
 * Whether location is allowed right now, read without asking: Android fine or coarse location;
 * iOS CLLocationManager's own status (a lapsed "Allow Once" reads not allowed). Null where it
 * can't be read (iOS without the phone-settings module).
 */
async function locationAllowedNow(): Promise<boolean | null> {
  if (Platform.OS === 'android') {
    const P = PermissionsAndroid.PERMISSIONS;
    return (
      (await PermissionsAndroid.check(P.ACCESS_FINE_LOCATION)) ||
      (await PermissionsAndroid.check(P.ACCESS_COARSE_LOCATION))
    );
  }
  const status = await locationAuthorization();
  return status === null ? null : status === 'granted';
}

/**
 * Explains why, asks the system (Android: fine + coarse; iOS: when in use) and,
 * on refusal, offers to open Settings. Resolves true once location is allowed. Already allowed
 * (read afresh each time): no explanation.
 */
export async function askLocationPermission(): Promise<boolean> {
  const now = await locationAllowedNow().catch(() => null);
  if (now === true || (now === null && grantedThisSession)) return true;
  grantedThisSession = await askPermission({
    copy: LOCATION_PERMISSION_COPY,
    request: () => LocationManager.requestPermissions(),
  });
  return grantedThisSession;
}

const preciseWords = PERMISSION_FIXES.precise;

/** The precise location explanation and Settings words for this phone. */
export const PRECISE_LOCATION_COPY: PermissionCopy = {
  askTitle: preciseWords.askTitle,
  deniedTitle: preciseWords.deniedTitle,
  ...preciseWords[Platform.OS === 'android' ? 'android' : 'ios'],
};

/**
 * Pinning a spot needs precise location. iOS with Precise Location off: the app explains, then
 * iOS's one-time full-accuracy prompt (until the app is next closed). Android with only
 * approximate location: the app explains that Approximate won't do, then asks for fine location
 * (Android 12+ offers the switch to Precise). A refusal offers Settings. Resolves true once
 * precise, or where the phone can't say (the fix's own accuracy is checked anyway).
 */
export async function ensurePreciseLocation(): Promise<boolean> {
  const copy = PRECISE_LOCATION_COPY;
  if (Platform.OS === 'android') {
    const FINE = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
    if (await PermissionsAndroid.check(FINE)) return true;
    return askPermission({
      copy,
      request: async () =>
        (await PermissionsAndroid.request(FINE)) === PermissionsAndroid.RESULTS.GRANTED,
    });
  }
  const accuracy = await locationAccuracy().catch(() => null);
  if (accuracy !== 'reduced') return true;
  return askPermission({
    copy,
    request: async () => (await requestFullAccuracy(PRECISE_LOCATION_PURPOSE_KEY)) === 'full',
  });
}

/**
 * The phone's position: the last fix if it will do (`accept`), otherwise starts location
 * updates and waits for the first that will. Null if none arrives within `timeoutMs`.
 */
export function waitForFix(
  timeoutMs = LOCATION_FIX_TIMEOUT_MS,
  accept: (p: GeolocationPosition | null | undefined) => p is GeolocationPosition = isFix,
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
      if (accept(position)) finish(position);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    // Listening starts the phone's location updates (iOS and Android only report a
    // last fix once something has started them).
    LocationManager.addListener(onUpdate);
    // A cached fix that cannot be read is none: the updates (or the timeout) still answer.
    void LocationManager.getCurrentPosition().then(
      (position) => {
        if (accept(position)) finish(position);
      },
      () => undefined,
    );
  });
}

/**
 * Whether location is already allowed, found without ever asking (no explanation, no system
 * prompt), so a screen can show you as it opens. Android: fine or coarse location is granted.
 * iOS: CLLocationManager's own status, so a lapsed "Allow Once" reads not allowed. Without the
 * phone-settings module iOS can only tell from this session's ask or a fix the phone hands over
 * (its cached fix, nil unless location is allowed; it never asks). False on any error.
 */
export async function isLocationAllowed(): Promise<boolean> {
  try {
    const now = await locationAllowedNow();
    if (now !== null) return now;
    return grantedThisSession || isFix(await LocationManager.getCurrentPosition());
  } catch {
    return false;
  }
}

/**
 * Asks for location if needed, then finds the phone. Returns your position, or
 * null when location is not allowed ("Location is off", with Settings), Android's Location switch
 * is off (with Location settings) or no GPS fix came in time ("Still looking for GPS"). `forPin` (a check-in spot): precise location is
 * asked for too, and only a fix within PIN_FIX_LIMITS will do (never an old cached or an
 * approximate one).
 */
export async function ensureLocationPermission(
  options: { forPin?: boolean } = {},
): Promise<LatLon | null> {
  const fix = await ensureLocationFix(options);
  return fix && toLatLon(fix);
}

/**
 * `ensureLocationPermission`'s fix as the phone gave it (with how far off it may be, for your
 * dot's accuracy ring): null when location is not allowed or no fix came in time, said as there.
 */
export async function ensureLocationFix({
  forPin = false,
}: { forPin?: boolean } = {}): Promise<GeolocationPosition | null> {
  if (!(await askLocationPermission())) return null;
  // Android with the Location switch off: no fix will come, however long it waits or wherever
  // the hunter stands, so it says so at once (iOS reads that as not allowed, above).
  if (locationSwitchOff()) {
    const words = PERMISSION_FIXES.locationSwitch;
    await offerFix({ ...words.forGps, open: words.open, run: openLocationSettings });
    return null;
  }
  if (forPin && !(await ensurePreciseLocation())) return null;
  const position = await waitForFix(
    LOCATION_FIX_TIMEOUT_MS,
    forPin ? (p): p is GeolocationPosition => isPinFix(p, Date.now()) : isFix,
  );
  if (!position) {
    const words = forPin ? PERMISSION_FIXES.pinFix : LOCATION_NO_FIX_COPY;
    inform(words.title, words.body);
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
      time: fixTime(position),
    };
  } catch {
    return null;
  }
}

/** For tests only. */
export function resetLocationPermissionForTests(): void {
  grantedThisSession = false;
}
