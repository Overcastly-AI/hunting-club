import type { CameraRef, MapRef } from '@maplibre/maplibre-react-native';
import { useCallback, type RefObject } from 'react';

import { useCheckInState } from '../checkin/CheckInRadio';
import { useClubEntitlement } from '../club/entitlement';
import { useNow } from '../hooks/useNow';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { usePhoneWarnings } from '../permissions/usePhoneWarnings';
import { useIncomingAlerts } from '../safety/hooks';
import { useMapTabChrome } from './chrome/useAutoHide';
import { useMapData } from './dataSource';
import { basemapNotSaved } from './mapPacks';
import type { MapScreenProps } from './MapScreen';
import { useMapTabLayers } from './useLayerChoices';
import { useMapCamera } from './useMapCamera';
import { useMapGround } from './useMapGround';
import { useMapPacks } from './useMapPacks';
import { overdueAtOf, useMapReadout } from './useMapReadout';
import { useMapScreenLabels } from './useMapScreenLabels';
import { useMapScreenLayout } from './useMapScreenLayout';
import { useMapScreenSheets } from './useMapScreenSheets';
import { useMapSelection } from './useMapSelection';
import { useMapStyleThemes } from './useMapStyle';
import { useOverlayShapes } from './useOverlayShapes';
import { useYourLocation } from './useYourLocation';

/**
 * Everything the Map tab (MapScreen) draws, from its hooks: what is on the map, where its pieces
 * sit, the camera, the sheets and what the hunter picked. MapScreen only lays it out.
 */
export function useMapScreen(
  {
    dataSource,
    initialView: givenView,
    panel: requestedPanel,
    detent: requestedDetent,
    layers: requestedLayers,
    frame: requestedFrame,
  }: MapScreenProps,
  {
    mapRef,
    cameraRef,
  }: { mapRef: RefObject<MapRef | null>; cameraRef: RefObject<CameraRef | null> },
) {
  const data = useMapData(dataSource);
  const checkIn = useCheckInState();
  const { radio, current } = checkIn;
  const alerts = useIncomingAlerts();
  const now = useNow();
  // A permission or setting that stops texts or alerts reaching this phone, each with its fix.
  const warnings = usePhoneWarnings();
  const reduceMotion = useReduceMotion();
  const club = useClubEntitlement();
  // The basemap, each overlay's switch and opacity, kept on this phone, and their legend chips.
  const layers = useMapTabLayers(requestedLayers);
  const { choices } = layers;
  const sheets = useMapScreenSheets({ requestedPanel, requestedDetent, mapRef });
  const { setDetent, setCardOpen } = sheets;
  const layout = useMapScreenLayout(sheets.detent);
  // Follows you from the start when location is already allowed (never asking): your dot, scent
  // cone and sunrise and sunset with no tap.
  const { position: you, accuracy, locate } = useYourLocation({ watchIfAllowed: true });
  const mapPacks = useMapPacks();
  const { packs } = mapPacks;
  const ground = useMapGround({ radio, choices, zoneOnly: data.zoneOnly, you });
  const { clubPacks, groundProperties } = ground;
  // The map's style: the club's marks and the footer line draw in it, not the app's theme; the
  // screen's own fill (where a sliding sheet shows it) in the surfaces' theme, as they are.
  const { mapStyle, onLight, drawnIn, surfaces } = useMapStyleThemes(choices, clubPacks);
  const selection = useMapSelection(groundProperties);
  const shapes = useOverlayShapes();
  const { overlay } = shapes;

  const overdueAt = overdueAtOf(checkIn, you);
  const chrome = useMapTabChrome({
    now,
    overdueAt,
    alertActive: alerts.length > 0,
    mesh: data.mesh,
    cardOpen: sheets.cardOpen,
    sheetFull: layout.sheet.covers,
  });
  const { fade } = chrome;
  const camera = useMapCamera({
    cameraRef,
    initialView: givenView,
    requestedFrame,
    layout,
    ground: ground.property,
    fitTarget: ground.fitTargetOf(selection.selectedProperty),
    selectedProperty: selection.selectedProperty,
    packs,
    you,
    locate,
    shapes,
    chrome,
    setDetent,
  });
  const { view } = camera;
  const { readout, weatherUpdated, next } = useMapReadout(you, view, overdueAt, !!current, now);
  const placed = useMapScreenLabels({
    data,
    namedGround: ground.namedGround,
    layers: choices.on,
    view,
    layout,
    selection,
    now,
  });
  const { show } = chrome;
  const { clearStand } = selection;
  const onMapPress = useCallback(() => {
    show();
    setCardOpen(false);
    clearStand();
  }, [show, setCardOpen, clearStand]);
  // Fit property, a map control as on the web, where the club has ground; not while a chat's
  // shapes are shown: they are framed and hidden from their own plate, which the stack makes room
  // for within the chrome budget.
  const fitOffered = Boolean(ground.property) && !overlay;
  const notSaved = basemapNotSaved(view, choices.basemap, packs, clubPacks) && !overlay;
  const groupLabel = club?.clubName ?? 'Party';
  return {
    data,
    checkIn,
    alerts,
    now,
    warnings,
    reduceMotion,
    layers,
    sheets,
    layout,
    you,
    accuracy,
    mapPacks,
    ground,
    mapStyle,
    onLight,
    drawnIn,
    surfaces,
    selection,
    shapes,
    overdueAt,
    fade,
    camera,
    readout,
    weatherUpdated,
    next,
    placed,
    onMapPress,
    fitOffered,
    notSaved,
    groupLabel,
  };
}

export type MapScreenModel = ReturnType<typeof useMapScreen>;
