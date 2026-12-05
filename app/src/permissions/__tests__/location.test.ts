import { act } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { answerAlerts } from '../../test-utils/alerts';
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
  LOCATION_FIX_TIMEOUT_MS,
  LOCATION_NO_FIX_COPY,
  LOCATION_PERMISSION_COPY,
  resetLocationPermissionForTests,
} from '../location';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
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

describe('askLocationPermission', () => {
  it('is allowed once the system allows it, with or without a fix', async () => {
    fakeLocationManager.addListener.mockClear();
    await expect(askLocationPermission()).resolves.toBe(true);
    expect(fakeLocationManager.addListener).not.toHaveBeenCalled();
  });
});
