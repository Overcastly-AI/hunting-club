// The Map tab follows you from the start only when location is already allowed: it never shows
// the explanation or the system prompt as it opens, on iOS or Android.
import { act, renderHook } from '@testing-library/react-native';
import { PermissionsAndroid, Platform } from 'react-native';

import { resetLocationPermissionForTests } from '../../permissions/location';
import { watchDialogs } from '../../test-utils/alerts';
import { fakeAway } from '../../test-utils/fakeAway';
import {
  HERE,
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

let alerts: jest.SpyInstance;
beforeEach(() => {
  jest.restoreAllMocks();
  resetLocationPermissionForTests();
  alerts = watchDialogs();
  fakeLocationManager.requestPermissions.mockClear();
  placePhone(null);
});

/**
 * Mounts the hook as the Map tab does, with the app on screen unless `away` says otherwise (Jest's
 * AppState has no state, which reads as away), and lets the permission check settle.
 */
async function mountMap(options: Parameters<typeof useYourLocation>[0] = { watchIfAllowed: true }) {
  const onScreen = { away: fakeAway(), ...options };
  const hook = await renderHook(() => useYourLocation(onScreen));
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

describe.each(['ios', 'android'] as const)(
  'on %s, while the app is away (background, phone locked)',
  (os) => {
    const THERE = { lat: HERE.lat + 0.01, lon: HERE.lon };
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', os);
      jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
      placePhone(HERE);
    });

    it('stops reading your location, and starts again when the app is back', async () => {
      const away = fakeAway();
      const { result } = await mountMap({ watchIfAllowed: true, away });
      expect(locationListenerCount()).toBe(1);

      await act(async () => away.set(true));
      expect(locationListenerCount()).toBe(0);
      await act(async () => fixArrives(THERE));
      expect(result.current.position).toBeNull();

      await act(async () => away.set(false));
      expect(locationListenerCount()).toBe(1);
      await act(async () => fixArrives(THERE));
      expect(result.current.position).toEqual(THERE);
    });

    it('mounted while away (iOS inactive, then background): starts nothing until back', async () => {
      // Already away as it mounts, and still away when the app goes on to the background, so no
      // change comes: the listener must not start until the app is on screen again.
      const away = fakeAway(true);
      const { result } = await mountMap({ watchIfAllowed: true, away });
      expect(locationListenerCount()).toBe(0);
      await act(async () => fixArrives(THERE));
      expect(result.current.position).toBeNull();

      await act(async () => away.set(false));
      expect(locationListenerCount()).toBe(1);
      await act(async () => fixArrives(THERE));
      expect(result.current.position).toEqual(THERE);
    });

    it('unmounted while away: nothing left listening, and coming back starts nothing', async () => {
      const away = fakeAway();
      const { unmount } = await mountMap({ watchIfAllowed: true, away });
      await act(async () => away.set(true));
      await unmount();
      await act(async () => away.set(false));
      expect(locationListenerCount()).toBe(0);
    });
  },
);

describe('on Android, a find (Find me) while the app goes away', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    placePhone(HERE);
  });

  it('ends without following until the app is back', async () => {
    const away = fakeAway();
    const { result } = await mountMap({ watchIfAllowed: false, away });
    await act(async () => {
      const found = result.current.locate();
      away.set(true);
      await found;
    });
    expect(result.current.position).toEqual(HERE);
    expect(locationListenerCount()).toBe(0);
    await act(async () => away.set(false));
    expect(locationListenerCount()).toBe(1);
  });
});
