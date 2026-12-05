// Where a map's camera goes for the shared mapResetTarget (the Map tab and the club map editor),
// and for a place found by search (the editor): one rule for both maps, on iOS and Android.
import {
  MAP_RESET_CAMERA,
  placeView,
  type MapResetTarget,
  type PlaceResult,
} from '@huntclub/shared';
import type { CameraRef, InitialViewState, ViewPadding } from '@maplibre/maplibre-react-native';

import { CENTER_ON_ME_ZOOM } from './geo';

type Camera = Pick<CameraRef, 'fitBounds' | 'flyTo'>;

/**
 * The camera a map opens at for a reset target: your position close in, or the ground or saved
 * area fitted into `padding` (the open map); `fallback` with nothing known.
 */
export function initialViewOf(
  target: MapResetTarget | null,
  padding: ViewPadding,
  fallback: InitialViewState,
): InitialViewState {
  if (target?.kind === 'ground' || target?.kind === 'savedMap')
    return { bounds: target.bounds, padding };
  if (target?.kind === 'you')
    return { center: [target.center.lon, target.center.lat], zoom: CENTER_ON_ME_ZOOM };
  return fallback;
}

/** A fly to your position, north up and flat. */
export const flyToPosition = (camera: Camera | null, position: { lat: number; lon: number }) =>
  camera?.flyTo({
    center: [position.lon, position.lat],
    zoom: CENTER_ON_ME_ZOOM,
    ...MAP_RESET_CAMERA,
  });

/**
 * Moves the camera to a reset target, north up and flat: a fly to you, a fit of the ground or
 * saved area into `padding` (at once with `duration: 0`), or `stayPut` (north up where it is).
 */
export function moveCameraTo(
  camera: Camera | null,
  target: MapResetTarget,
  padding: ViewPadding,
  stayPut: () => void,
  at?: { duration: number },
): void {
  if (target.kind === 'you') flyToPosition(camera, target.center);
  else if (target.kind === 'none') stayPut();
  else camera?.fitBounds(target.bounds, { padding, ...MAP_RESET_CAMERA, ...at });
}

/** Moves the camera to a place found by search: a county fitted, else its point at its zoom. */
export function flyToPlace(camera: Camera | null, result: PlaceResult, padding: ViewPadding) {
  const view = placeView(result);
  if (view.kind === 'bounds') camera?.fitBounds(view.bounds, { padding, ...MAP_RESET_CAMERA });
  else
    camera?.flyTo({
      center: [view.center.lon, view.center.lat],
      zoom: view.mapZoom,
      ...MAP_RESET_CAMERA,
    });
}
