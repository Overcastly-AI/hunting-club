import { createElement, forwardRef, useImperativeHandle, type ReactNode } from 'react';
import { View } from 'react-native';

import type { LatLon } from '@huntclub/mesh';

/**
 * Stand-in for MapLibre's native LocationManager, so the real location
 * permission flow (permissions/location) runs in Jest. Use with
 * `jest.mock('@maplibre/maplibre-react-native', () => jest.requireActual('…/test-utils/fakeMapLibre').fakeMapLibreModule)`.
 */
export const fakeLocationManager = {
  requestPermissions: jest.fn(async () => true),
  /** The phone's position; null when location is unavailable. */
  getCurrentPosition: jest.fn(async (): Promise<unknown> => null),
};

/**
 * Stand-ins for the map's components, so screens with a map (the map strips above Chat and
 * Check In) render in Jest. The map and its markers draw their React children as plain
 * views, which is what the screen tests audit (the markers' plates, labels and tap areas);
 * the basemap draws nothing, and sources and layers only name themselves (drawSource).
 */
const drawChildren = ({ children, testID }: { children?: ReactNode; testID?: string }) =>
  createElement(View, { testID }, children);
/**
 * A source and its layers: a source draws its layers as empty views named `source:<id>` and
 * `layer:<id>`, in the order the map stacks them, the source's data on it and the layer's type,
 * filter, layout and paint on it, so a test can find what a map draws, in which colours and over
 * what.
 */
const drawSource = ({ children, id, data }: { children?: ReactNode; id: string; data?: unknown }) =>
  createElement(View, { testID: `source:${id}`, ...({ data } as object) }, children);
const drawLayer = ({
  id,
  ...style
}: {
  id: string;
  type?: string;
  filter?: unknown;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
}) => createElement(View, { testID: `layer:${id}`, pointerEvents: 'none', ...(style as object) });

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
  Marker: drawChildren,
  Camera: FakeCamera,
  GeoJSONSource: drawSource,
  Layer: drawLayer,
};

/** Puts the phone at `place` (or nowhere with null). */
export function placePhone(place: LatLon | null): void {
  fakeLocationManager.getCurrentPosition.mockResolvedValue(
    place && { coords: { latitude: place.lat, longitude: place.lon } },
  );
}
