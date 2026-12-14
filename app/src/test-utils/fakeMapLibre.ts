import { createElement, forwardRef, useImperativeHandle, type ReactNode } from 'react';
import { View } from 'react-native';

import type { LatLon } from '@huntclub/mesh';

/**
 * Stand-in for MapLibre's native LocationManager, so the real location
 * permission flow (permissions/location) runs in Jest. Use with
 * `jest.mock('@maplibre/maplibre-react-native', () => jest.requireActual('…/test-utils/fakeMapLibre').fakeMapLibreModule)`.
 */
const locationListeners = new Set<(position: unknown) => void>();
export const fakeLocationManager = {
  requestPermissions: jest.fn(async () => true),
  /** The phone's last fix; null when it has none yet. */
  getCurrentPosition: jest.fn(async (): Promise<unknown> => null),
  /** Listening is what starts the phone's location updates; `fixArrives` sends one. */
  addListener: jest.fn((listener: (position: unknown) => void) => {
    locationListeners.add(listener);
  }),
  removeListener: jest.fn((listener: (position: unknown) => void) => {
    locationListeners.delete(listener);
  }),
};

/** How good a fix is: by default a fresh GPS fix 5 m across, as under open sky. */
export type FixQuality = { accuracyM?: number; ageMs?: number };

/** A fix as MapLibre hands it over, its time read when it is handed over. */
const positionAt = (place: LatLon, { accuracyM = 5, ageMs = 0 }: FixQuality = {}) => ({
  coords: { latitude: place.lat, longitude: place.lon, accuracy: accuracyM },
  timestamp: Date.now() - ageMs,
});

/**
 * Stand-ins for the map's components, so screens with a map (the map strips above Chat and
 * Check In) render in Jest. The map and its markers draw their React children as plain
 * views, which is what the screen tests audit (the markers' plates, labels and tap areas);
 * the basemap draws nothing, and sources and layers only name themselves (FakeSource), a layer's
 * style first going through MapLibre's own conversion as on the phone.
 */
const drawChildren = ({ children, testID }: { children?: ReactNode; testID?: string }) =>
  createElement(View, { testID }, children);

/**
 * MapLibre's own rules for ids and a source's layers, from the installed library (its package
 * exports only the index, so by path): `useFrozenId` throws "`id` cannot be changed" when a
 * source, layer or marker is given a new id, and a source drops its empty children before handing
 * the rest to React by position (`cloneReactChildrenWithProps`), so an unkeyed layer after a
 * conditional one is given its neighbour's id. With them a test fails as the phone does.
 */
const LIBRARY = require
  .resolve('@maplibre/maplibre-react-native/package.json')
  .replace(/package\.json$/, 'lib/commonjs/');
const { useFrozenId } = jest.requireActual<{
  useFrozenId: (id?: string) => string;
}>(`${LIBRARY}hooks/useFrozenId`);
const { cloneReactChildrenWithProps } = jest.requireActual<{
  cloneReactChildrenWithProps: (children: ReactNode, props: Record<string, string>) => ReactNode;
}>(`${LIBRARY}utils`);
/**
 * How MapLibre turns a layer's paint, layout and filter into what it hands the native map, in
 * JavaScript, as the layer draws (`Layer`): a property it doesn't know, or a value it can't pass
 * (null, undefined), throws there and stops the screen. The fake layer runs the same.
 */
const { mergeStyleProps } = jest.requireActual<{
  mergeStyleProps: (paint?: unknown, layout?: unknown, style?: undefined) => unknown;
}>(`${LIBRARY}utils/convertStyleSpec`);
const { transformStyle } = jest.requireActual<{
  transformStyle: (style: unknown) => unknown;
}>(`${LIBRARY}utils/StyleValue`);
const { getNativeFilter } = jest.requireActual<{
  getNativeFilter: (filter: unknown) => unknown;
}>(`${LIBRARY}utils/getNativeFilter`);

/**
 * The MapLibre style spec MapLibre React Native is built against (its own dependency, by path:
 * no new package), for tests that check the app's styles as the phone's map reads them.
 */
export const mapLibreStyleSpec = jest.requireActual<
  typeof import('@maplibre/maplibre-gl-style-spec')
>(require.resolve('@maplibre/maplibre-gl-style-spec', { paths: [LIBRARY] }));

/** A marker: its children, under the id MapLibre freezes. */
const FakeMarker = ({ id, ...props }: { id?: string; children?: ReactNode; testID?: string }) => {
  useFrozenId(id);
  return drawChildren(props);
};
/**
 * A source and its layers: a source draws its layers as empty views named `source:<id>` and
 * `layer:<id>`, in the order the map stacks them, the source's data on it and the layer's type,
 * filter, layout and paint on it, so a test can find what a map draws, in which colours and over
 * what.
 */
const FakeSource = ({
  children,
  id,
  data,
}: {
  children?: ReactNode;
  id: string;
  data?: unknown;
}) => {
  const source = useFrozenId(id);
  return createElement(
    View,
    { testID: `source:${source}`, ...({ data } as object) },
    cloneReactChildrenWithProps(children, { source }),
  );
};
const FakeLayer = ({
  id,
  source: _source,
  ...style
}: {
  id: string;
  source?: string;
  type?: string;
  filter?: unknown;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
}) => {
  transformStyle(mergeStyleProps(style.paint, style.layout));
  getNativeFilter(style.filter);
  return createElement(View, {
    testID: `layer:${useFrozenId(id)}`,
    pointerEvents: 'none',
    ...(style as object),
  });
};

/**
 * The map: its children, and its event props (`onRegionWillChange`, `onPress`, ...) on the view,
 * so a test can fire them: `fireEvent(screen.getByTestId('map'), 'regionWillChange', event)`.
 * Its `mapStyle` too, for a test to read what it draws under the layers.
 */
const drawMap = ({
  children,
  testID,
  ...props
}: { children?: ReactNode; testID?: string } & Record<string, unknown>) =>
  createElement(
    View,
    {
      testID,
      ...Object.fromEntries(
        Object.entries(props).filter(([key]) => /^on[A-Z]/.test(key) || key === 'mapStyle'),
      ),
    },
    children,
  );

/**
 * The camera's moves a screen asks for (Fit property, Find me), and each render's props (the
 * `bounds` and `padding` a map frames), for a test to read.
 */
export const fakeCamera = {
  fitBounds: jest.fn(),
  flyTo: jest.fn(),
  easeTo: jest.fn(),
  rendered: jest.fn<void, [Record<string, unknown>]>(),
};
const FakeCamera = forwardRef<typeof fakeCamera, Record<string, unknown>>(
  function FakeCamera(props, ref) {
    useImperativeHandle(ref, () => fakeCamera);
    fakeCamera.rendered(props);
    return null;
  },
);

/**
 * MapLibre's offline store with nothing saved: a phone whose Saved on this phone list is empty
 * (screens that list or resume saved areas start; nothing downloads).
 */
const fakeOfflineManager = {
  setTileCountLimit: jest.fn(),
  getPacks: jest.fn(() => Promise.resolve([])),
  getPack: jest.fn((id: string) => Promise.reject(new Error(`No offline pack ${id}`))),
  createPack: jest.fn(() => Promise.reject(new Error('Nothing downloads in tests'))),
  deletePack: jest.fn(() => Promise.resolve()),
  addListener: jest.fn(() => Promise.resolve()),
};

export const fakeMapLibreModule = {
  LocationManager: fakeLocationManager,
  OfflineManager: fakeOfflineManager,
  Map: drawMap,
  Marker: FakeMarker,
  Camera: FakeCamera,
  GeoJSONSource: FakeSource,
  Layer: FakeLayer,
};

/** Gives the phone a last fix at `place` (or none yet, with null), as old and rough as `quality`. */
/** Where the tests' phone is, in the north woods. */
export const HERE: LatLon = { lat: 46.73, lon: -94.69 };

export function placePhone(place: LatLon | null, quality?: FixQuality): void {
  fakeLocationManager.getCurrentPosition.mockImplementation(
    async () => place && positionAt(place, quality),
  );
}

/** A location update reaches everyone listening: a GPS fix at `place`, or (null) an empty update. */
export function fixArrives(place: LatLon | null, quality?: FixQuality): void {
  for (const listener of [...locationListeners]) listener(place && positionAt(place, quality));
}

/** How many are listening for location updates (0 means the phone's updates are off). */
export const locationListenerCount = (): number => locationListeners.size;
