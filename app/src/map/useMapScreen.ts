import type { CameraRef, MapRef } from '@maplibre/maplibre-react-native';
import type { RefObject } from 'react';

import { basemapNotSaved } from './mapPacks';
import type { MapScreenProps } from './MapScreen';
import { useMapReadout } from './useMapReadout';
import { useMapScreenLabels } from './useMapScreenLabels';
import { useMapPress, useMapScreenCamera, useMapScreenSources } from './useMapScreenSources';

/**
 * Everything the Map tab (MapScreen) draws, from its hooks: what is on the map, where its pieces
 * sit, the camera, the sheets and what the hunter picked. MapScreen only lays it out.
 */
export function useMapScreen(
  props: MapScreenProps,
  {
    mapRef,
    cameraRef,
  }: { mapRef: RefObject<MapRef | null>; cameraRef: RefObject<CameraRef | null> },
) {
  const sources = useMapScreenSources(props, mapRef);
  const { data, checkIn, now, layers, sheets, layout, you, ground, selection, shapes } = sources;
  const { choices } = layers;
  const { chrome, camera } = useMapScreenCamera(sources, props, cameraRef);
  const { view } = camera;
  const at = useMapReadout(you, view, sources.overdueAt, !!checkIn.current, now);
  const placed = useMapScreenLabels({
    data,
    namedGround: ground.namedGround,
    layers: choices.on,
    view,
    layout,
    selection,
    now,
  });
  const onMapPress = useMapPress(chrome, sheets, selection);
  // Fit property, a map control as on the web, where the club has ground; not while a chat's
  // shapes are shown: they are framed and hidden from their own plate, which the stack makes room
  // for within the chrome budget.
  const { overlay } = shapes;
  const fitOffered = Boolean(ground.property) && !overlay;
  const packs = sources.mapPacks.packs;
  const notSaved = basemapNotSaved(view, choices.basemap, packs, ground.clubPacks) && !overlay;
  const { readout, weatherUpdated, next } = at;
  const { fade } = chrome;
  return {
    ...sources,
    fade,
    camera,
    readout,
    weatherUpdated,
    next,
    placed,
    onMapPress,
    fitOffered,
    notSaved,
  };
}
