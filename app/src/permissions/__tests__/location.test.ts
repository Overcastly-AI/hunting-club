import { act } from '@testing-library/react-native';
import { Linking, PermissionsAndroid } from 'react-native';

import {
  locationAccuracy,
  locationAuthorization,
  requestFullAccuracy,
} from '../../../modules/phone-settings';
import { answerAlerts } from '../../test-utils/alerts';
import { resetPhoneSettings } from '../../test-utils/fakePhoneSettings';
import { asPhone } from '../../test-utils/platform';
import {
  fakeLocationManager,
  fixArrives,
  locationListenerCount,
  placePhone,
} from '../../test-utils/fakeMapLibre';
import { PERMISSION_BUTTONS } from '../askPermission';
import {
  askLocationPermission,
  ensureLocationPermission,
  isLocationAllowed,
  isPinFix,
  LOCATION_FIX_TIMEOUT_MS,
  LOCATION_NO_FIX_COPY,
  LOCATION_PERMISSION_COPY,
  phoneFix,
  PIN_FIX_LIMITS,
  PRECISE_LOCATION_COPY,
  resetLocationPermissionForTests,
} from '../location';
import { PERMISSION_FIXES, PRECISE_LOCATION_PURPOSE_KEY } from '../reasons';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);

const HERE = { lat: 46.73, lon: -94.69 };
const titles = (spy: jest.SpyInstance) => spy.mock.calls.map((c) => c[0]);

/**
 * The fake follows MapLibre's iOS location module (ios/modules/location/MLRNLocationModule.mm):
 * requestPermissions resolves once When In Use is allowed, and getCurrentPosition is only
 * CLLocationManager's cached fix, which is nil until updates start (addListener).
 */
let alerts: jest.SpyInstance;
beforeEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  resetLocationPermissionForTests();
  resetPhoneSettings();
  jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  alerts = answerAlerts((title) =>
    title === LOCATION_PERMISSION_COPY.askTitle
      ? PERMISSION_BUTTONS.continue
      : PERMISSION_BUTTONS.notNow,
  );
  fakeLocationManager.requestPermissions.mockResolvedValue(true);
  placePhone(null);
});

describe('ensureLocationPermission', () => {
  it('allowed with a fix on hand: returns it at once', async () => {
    placePhone(HERE);

    await expect(ensureLocationPermission()).resolves.toEqual(HERE);

    expect(titles(alerts)).toEqual([LOCATION_PERMISSION_COPY.askTitle]);
    expect(locationListenerCount()).toBe(0);
  });

  it('allowed with no fix yet: starts updates and waits for the first fix', async () => {
    const found = ensureLocationPermission();
    await act(async () => {}); // let the ask and the cached read settle
    expect(locationListenerCount()).toBe(1);

    fixArrives(null); // iOS sends empty updates (compass) before a fix
    fixArrives(HERE);

    await expect(found).resolves.toEqual(HERE);
    expect(titles(alerts)).not.toContain(LOCATION_PERMISSION_COPY.deniedTitle);
    expect(locationListenerCount()).toBe(0);
  });

  it('allowed but no fix in time: says GPS is still searching, never "Location is off"', async () => {
    jest.useFakeTimers();
    const found = ensureLocationPermission();
    await act(() => jest.advanceTimersByTimeAsync(LOCATION_FIX_TIMEOUT_MS));

    await expect(found).resolves.toBeNull();
    expect(titles(alerts)).toEqual([LOCATION_PERMISSION_COPY.askTitle, LOCATION_NO_FIX_COPY.title]);
    expect(Linking.openSettings).not.toHaveBeenCalled();
    expect(locationListenerCount()).toBe(0);

    // Still allowed: the next try goes straight to the GPS, with no second explanation.
    placePhone(HERE);
    await expect(ensureLocationPermission()).resolves.toEqual(HERE);
    expect(titles(alerts)).toHaveLength(2);
  });
});

describe('ensureLocationPermission', () => {
  it('denied: offers Settings and never waits for a fix', async () => {
    fakeLocationManager.requestPermissions.mockResolvedValue(false);
    fakeLocationManager.addListener.mockClear();

    await expect(ensureLocationPermission()).resolves.toBeNull();

    expect(titles(alerts)).toEqual([
      LOCATION_PERMISSION_COPY.askTitle,
      LOCATION_PERMISSION_COPY.deniedTitle,
    ]);
    expect(fakeLocationManager.addListener).not.toHaveBeenCalled();
  });
});

describe('ensureLocationPermission when the cached fix cannot be read', () => {
  it('the read rejects: still waits for the first fix from location updates', async () => {
    fakeLocationManager.getCurrentPosition.mockRejectedValueOnce(new Error('location unavailable'));
    const found = ensureLocationPermission();
    await act(async () => {});
    expect(locationListenerCount()).toBe(1);

    fixArrives(HERE);
    await expect(found).resolves.toEqual(HERE);
    expect(locationListenerCount()).toBe(0);
  });
});

describe('askLocationPermission', () => {
  it('is allowed once the system allows it, with or without a fix', async () => {
    fakeLocationManager.addListener.mockClear();
    await expect(askLocationPermission()).resolves.toBe(true);
    expect(fakeLocationManager.addListener).not.toHaveBeenCalled();
  });
});

describe('a fix good enough to pin a spot (PIN_FIX_LIMITS)', () => {
  const NOW = 1_765_000_000_000;
  const fix = (accuracy: number, ageMs: number, seconds = false) => ({
    coords: {
      latitude: HERE.lat,
      longitude: HERE.lon,
      accuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
    timestamp: seconds ? (NOW - ageMs) / 1000 : NOW - ageMs,
  });
  const { maxAccuracyM, maxAgeMs } = PIN_FIX_LIMITS;

  it('takes a fresh, close fix, its time in ms (Android) or seconds (iOS)', () => {
    expect(isPinFix(fix(maxAccuracyM, maxAgeMs), NOW)).toBe(true);
    expect(isPinFix(fix(5, 10_000, true), NOW)).toBe(true);
  });

  it('refuses one too old or too rough, and an empty update', () => {
    expect(isPinFix(fix(5, maxAgeMs + 1), NOW)).toBe(false);
    expect(isPinFix(fix(maxAccuracyM + 1, 0), NOW)).toBe(false);
    expect(isPinFix(fix(1_500, 0), NOW)).toBe(false); // approximate location
    expect(isPinFix(null, NOW)).toBe(false);
  });
});

/** The hooks every 'ensureLocationPermission for a check-in pin' group runs. */
function checkInPinHooks() {
  beforeEach(() => {
    alerts.mockRestore();
    alerts = answerAlerts((title) =>
      title === LOCATION_PERMISSION_COPY.askTitle || title === PRECISE_LOCATION_COPY.askTitle
        ? PERMISSION_BUTTONS.continue
        : PERMISSION_BUTTONS.notNow,
    );
  });
}

describe('ensureLocationPermission for a check-in pin', () => {
  checkInPinHooks();

  it('never pins an old cached fix: waits for a fresh one', async () => {
    placePhone(HERE, { ageMs: 60 * 60_000 });
    const found = ensureLocationPermission({ forPin: true });
    await act(async () => {});
    expect(locationListenerCount()).toBe(1);

    const there = { lat: 46.74, lon: -94.7 };
    fixArrives(there);
    await expect(found).resolves.toEqual(there);
  });

  it('never pins a rough fix: skips it and takes the next close one', async () => {
    const found = ensureLocationPermission({ forPin: true });
    await act(async () => {});
    fixArrives(HERE, { accuracyM: 400 });
    fixArrives(HERE, { accuracyM: 8 });
    await expect(found).resolves.toEqual(HERE);
  });

  it('no close fix in time: says so, never "Location is off"', async () => {
    jest.useFakeTimers();
    placePhone(HERE, { accuracyM: 900 });
    const found = ensureLocationPermission({ forPin: true });
    await act(() => jest.advanceTimersByTimeAsync(LOCATION_FIX_TIMEOUT_MS));
    await expect(found).resolves.toBeNull();
    expect(titles(alerts)).toContain(PERMISSION_FIXES.pinFix.title);
    expect(titles(alerts)).not.toContain(LOCATION_PERMISSION_COPY.deniedTitle);
  });

  it('centering the map still takes the phone’s last fix as it is', async () => {
    placePhone(HERE, { ageMs: 60 * 60_000, accuracyM: 900 });
    await expect(ensureLocationPermission()).resolves.toEqual(HERE);
  });

  it('iOS with Precise Location off: explains, then iOS’s one-time precise prompt', async () => {
    asPhone('ios');
    jest.mocked(locationAuthorization).mockResolvedValue('granted');
    jest.mocked(locationAccuracy).mockResolvedValue('reduced');
    jest.mocked(requestFullAccuracy).mockResolvedValue('full');
    placePhone(HERE);

    await expect(ensureLocationPermission({ forPin: true })).resolves.toEqual(HERE);
    expect(titles(alerts)).toEqual([PERMISSION_FIXES.precise.askTitle]);
    expect(requestFullAccuracy).toHaveBeenCalledWith(PRECISE_LOCATION_PURPOSE_KEY);
  });
});

describe('ensureLocationPermission for a check-in pin', () => {
  checkInPinHooks();

  it('iOS precise refused: offers Settings and pins nothing', async () => {
    asPhone('ios');
    jest.mocked(locationAuthorization).mockResolvedValue('granted');
    jest.mocked(locationAccuracy).mockResolvedValue('reduced');
    jest.mocked(requestFullAccuracy).mockResolvedValue('reduced');
    placePhone(HERE, { accuracyM: 3_000 });

    await expect(ensureLocationPermission({ forPin: true })).resolves.toBeNull();
    expect(titles(alerts)).toEqual([
      PERMISSION_FIXES.precise.askTitle,
      PERMISSION_FIXES.precise.deniedTitle,
    ]);
    expect(locationListenerCount()).toBe(0);
  });

  it('Android with only Approximate: explains it won’t do, then asks for precise', async () => {
    asPhone('android');
    const FINE = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
    jest.spyOn(PermissionsAndroid, 'check').mockImplementation(async (p) => p !== FINE); // coarse only
    const ask = jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
    placePhone(HERE);

    await expect(ensureLocationPermission({ forPin: true })).resolves.toEqual(HERE);
    expect(titles(alerts)).toEqual([PERMISSION_FIXES.precise.askTitle]);
    expect(ask).toHaveBeenCalledWith(FINE);
    expect(PERMISSION_FIXES.precise.android.askBody).toMatch(/Approximate won’t do/);
  });
});

describe('iOS "Allow Once" (the real status, read each time)', () => {
  beforeEach(() => asPhone('ios'));

  it('allowed now: no explanation, and the map may show you', async () => {
    jest.mocked(locationAuthorization).mockResolvedValue('granted');
    await expect(askLocationPermission()).resolves.toBe(true);
    await expect(isLocationAllowed()).resolves.toBe(true);
    expect(alerts).not.toHaveBeenCalled();
  });

  it('a lapsed Allow Once reads not allowed, and asking explains again', async () => {
    jest.mocked(locationAuthorization).mockResolvedValue('granted');
    await askLocationPermission();

    jest.mocked(locationAuthorization).mockResolvedValue('notDetermined');
    placePhone(HERE); // a fix still cached from before
    await expect(isLocationAllowed()).resolves.toBe(false);
    await expect(phoneFix()).resolves.toBeNull();

    await askLocationPermission();
    expect(titles(alerts)).toEqual([LOCATION_PERMISSION_COPY.askTitle]);
  });

  it('shares the phone fix with its time in ms (iOS hands seconds)', async () => {
    jest.mocked(locationAuthorization).mockResolvedValue('granted');
    const at = 1_765_000_000_000;
    fakeLocationManager.getCurrentPosition.mockResolvedValueOnce({
      coords: { latitude: HERE.lat, longitude: HERE.lon, accuracy: 5, altitude: 300 },
      timestamp: at / 1000,
    });
    await expect(phoneFix()).resolves.toEqual({ ...HERE, altitude: 300, time: at });
  });
});

describe('why the app asks for location (iOS prompt and in-app explanation, both phones)', () => {
  it('says when it is shared: while checked in or while your Ask for a Hand is open', () => {
    const why = LOCATION_PERMISSION_COPY.askBody;
    expect(why).toMatch(/only while you are checked in or while your Ask for a Hand is open/);
    // Not "stays on this phone unless you are checked in": an open Ask for a Hand shares it too.
    expect(why).not.toMatch(/stays on this phone/);
    expect(why).not.toMatch(/\b(911|emergency|SOS)\b/i);
  });
});
