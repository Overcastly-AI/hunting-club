// Where a map's camera goes for the shared mapOpening (every map's first camera) and
// mapResetTarget (the Map tab and the club map editor), and for a place found by search (the
// editor): one rule for every map, on iOS and Android.
import {
  MAP_RESET_CAMERA,
  placeView,
  type MapOpening,
  type MapResetTarget,
  type PlaceResult,
} from '@huntclub/shared';
import type { CameraRef, InitialViewState, ViewPadding } from '@maplibre/maplibre-react-native';

import { CENTER_ON_ME_ZOOM } from './geo';

type Camera = Pick<CameraRef, 'fitBounds' | 'flyTo'>;

/**
 * The camera a map opens at (the shared `mapOpening`): the ground or saved area fitted into
 * `padding`, your position close in, or where the phone last was or its region at their zoom.
 * Never the whole country.
 */
export function initialViewOf(opening: MapOpening, padding: ViewPadding): InitialViewState {
  switch (opening.kind) {
    case 'ground':
    case 'savedMap':
      return { bounds: opening.bounds, padding };
    case 'you':
      return { center: [opening.center.lon, opening.center.lat], zoom: CENTER_ON_ME_ZOOM };
    case 'lastKnown':
    case 'region':
      return { center: [opening.center.lon, opening.center.lat], zoom: opening.mapZoom };
  }
}

/** A fly to your position, north up and flat. */
export const flyToPosition = (camera: Camera | null, position: { lat: number; lon: number }) =>
  camera?.flyTo({
    center: [position.lon, position.lat],
    zoom: CENTER_ON_ME_ZOOM,
    ...MAP_RESET_CAMERA,
  });

/**
 * Moves the camera to a reset target or an opening, north up and flat: a fly to you, a fit of the
 * ground or saved area into `padding`, where the phone last was or its region at their zoom (at
 * once with `duration: 0`), or `stayPut` (north up where it is).
 */
export function moveCameraTo(
  camera: Camera | null,
  target: MapResetTarget | MapOpening,
  padding: ViewPadding,
  stayPut: () => void,
  at?: { duration: number },
): void {
  switch (target.kind) {
    case 'you':
      return void flyToPosition(camera, target.center);
    case 'none':
      return stayPut();
    case 'ground':
    case 'savedMap':
      return camera?.fitBounds(target.bounds, { padding, ...MAP_RESET_CAMERA, ...at });
    case 'lastKnown':
    case 'region':
      return camera?.flyTo({
        center: [target.center.lon, target.center.lat],
        zoom: target.mapZoom,
        ...MAP_RESET_CAMERA,
        ...at,
      });
  }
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
