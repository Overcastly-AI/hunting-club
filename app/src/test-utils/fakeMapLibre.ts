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

const positionAt = (place: LatLon) => ({ coords: { latitude: place.lat, longitude: place.lon } });

/**
 * Stand-ins for the map's components, so screens with a map (the map strips above Chat and
 * Check In) render in Jest. The map and its markers draw their React children as plain
 * views, which is what the screen tests audit (the markers' plates, labels and tap areas);
 * the basemap draws nothing, and sources and layers only name themselves (FakeSource).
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
const { useFrozenId } = jest.requireActual(`${LIBRARY}hooks/useFrozenId`) as {
  useFrozenId: (id?: string) => string;
};
const { cloneReactChildrenWithProps } = jest.requireActual(`${LIBRARY}utils`) as {
  cloneReactChildrenWithProps: (children: ReactNode, props: Record<string, string>) => ReactNode;
};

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
}) =>
  createElement(View, {
    testID: `layer:${useFrozenId(id)}`,
    pointerEvents: 'none',
    ...(style as object),
  });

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

export const fakeMapLibreModule = {
  LocationManager: fakeLocationManager,
  Map: drawMap,
  Marker: FakeMarker,
  Camera: FakeCamera,
  GeoJSONSource: FakeSource,
  Layer: FakeLayer,
};

/** Gives the phone a last fix at `place` (or none yet, with null). */
export function placePhone(place: LatLon | null): void {
  fakeLocationManager.getCurrentPosition.mockResolvedValue(place && positionAt(place));
}

/** A location update reaches everyone listening: a GPS fix at `place`, or (null) an empty update. */
export function fixArrives(place: LatLon | null): void {
  for (const listener of [...locationListeners]) listener(place && positionAt(place));
}

/** How many are listening for location updates (0 means the phone's updates are off). */
export const locationListenerCount = (): number => locationListeners.size;
