// The Map tab follows you from the start only when location is already allowed: it never shows
// the explanation or the system prompt as it opens, on iOS or Android.
import { act, renderHook } from '@testing-library/react-native';
import { Alert, PermissionsAndroid, Platform } from 'react-native';

import { resetLocationPermissionForTests } from '../../permissions/location';
import {
  fakeLocationManager,
  fixArrives,
  locationListenerCount,
  placePhone,
} from '../../test-utils/fakeMapLibre';
import { useYourLocation } from '../useYourLocation';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);

const HERE = { lat: 46.73, lon: -94.69 };

let alerts: jest.SpyInstance;
beforeEach(() => {
  jest.restoreAllMocks();
  resetLocationPermissionForTests();
  alerts = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  fakeLocationManager.requestPermissions.mockClear();
  placePhone(null);
});

/** Mounts the hook as the Map tab does and lets the permission check settle. */
async function mountMap(options = { watchIfAllowed: true }) {
  const hook = await renderHook(() => useYourLocation(options));
  await act(async () => undefined);
  return hook;
}

/** Nothing asked: no explanation and no system prompt. */
function expectNeverAsked() {
  expect(alerts).not.toHaveBeenCalled();
  expect(fakeLocationManager.requestPermissions).not.toHaveBeenCalled();
}

describe('on Android', () => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'android'));

  it('location allowed: follows you on open, and your fix shows with no tap', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    const { result, unmount } = await mountMap();
    expect(locationListenerCount()).toBe(1);
    await act(async () => fixArrives(HERE));
    expect(result.current.position).toEqual(HERE);
    expectNeverAsked();
    await unmount();
    expect(locationListenerCount()).toBe(0);
  });

  it("keeps each fix's accuracy for the ring round your dot (UI review 2026-12-08)", async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    const { result } = await mountMap();
    expect(result.current.accuracy).toBeNull();
    await act(async () => fixArrives(HERE, { accuracyM: 12 }));
    expect(result.current).toMatchObject({ position: HERE, accuracy: 12 });
    // A phone that does not say (no usable accuracy): no ring, never a stale one.
    await act(async () => fixArrives(HERE, { accuracyM: Number.NaN }));
    expect(result.current.accuracy).toBeNull();
  });

  it('location not allowed: does nothing until asked', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    const { result } = await mountMap();
    expect(locationListenerCount()).toBe(0);
    expect(result.current.position).toBeNull();
    expectNeverAsked();
  });
});

describe('on iOS', () => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));

  it('the phone already has a fix (so location is allowed): follows you', async () => {
    placePhone(HERE);
    const { result } = await mountMap();
    expect(locationListenerCount()).toBe(1);
    await act(async () => fixArrives(HERE));
    expect(result.current.position).toEqual(HERE);
    expectNeverAsked();
  });

  it('no fix to read (not allowed, or an Allow Once that lapsed): never starts or asks', async () => {
    const { result } = await mountMap();
    expect(locationListenerCount()).toBe(0);
    expect(result.current.position).toBeNull();
    expectNeverAsked();
  });
});

it('without watchIfAllowed (a screen that only locates on a tap), never starts on open', async () => {
  placePhone(HERE);
  await mountMap({ watchIfAllowed: false });
  expect(locationListenerCount()).toBe(0);
  expectNeverAsked();
});
