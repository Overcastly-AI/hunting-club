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
import type { MapScreenProps } from './MapScreen';
import { useMapTabLayers } from './useLayerChoices';
import { useMapCamera } from './useMapCamera';
import { useMapGround } from './useMapGround';
import { useMapPacks } from './useMapPacks';
import { overdueAtOf } from './useMapReadout';
import { useMapScreenLayout } from './useMapScreenLayout';
import { useMapScreenSheets } from './useMapScreenSheets';
import { useMapSelection } from './useMapSelection';
import { useMapStyleThemes } from './useMapStyle';
import { useOverlayShapes } from './useOverlayShapes';
import { useYourLocation } from './useYourLocation';

/** What the Map tab shows that comes from the rest of the app: the mesh, check-in, alerts, clock. */
function useMapFeeds(dataSource: MapScreenProps['dataSource']) {
  const data = useMapData(dataSource);
  const checkIn = useCheckInState();
  const alerts = useIncomingAlerts();
  const now = useNow();
  // A permission or setting that stops texts or alerts reaching this phone, each with its fix.
  const warnings = usePhoneWarnings();
  const reduceMotion = useReduceMotion();
  const groupLabel = useClubEntitlement()?.clubName ?? 'Party';
  return { data, checkIn, alerts, now, warnings, reduceMotion, groupLabel };
}

/** The Map tab's sources (MapScreen, useMapScreen): what is on the map and where its pieces sit. */
export type MapScreenSources = ReturnType<typeof useMapScreenSources>;

/**
 * The Map tab's sources: the feeds, its layers, sheets and layout, your location, the club's
 * ground and map packs, the map's style, what the hunter picked and a chat's shapes.
 */
export function useMapScreenSources(
  { dataSource, panel, detent, layers: requestedLayers }: MapScreenProps,
  mapRef: RefObject<MapRef | null>,
) {
  const feeds = useMapFeeds(dataSource);
  // The basemap, each overlay's switch and opacity, kept on this phone, and their legend chips.
  const layers = useMapTabLayers(requestedLayers);
  const { choices } = layers;
  const sheets = useMapScreenSheets({ requestedPanel: panel, requestedDetent: detent, mapRef });
  const layout = useMapScreenLayout(sheets.detent);
  // Follows you from the start when location is already allowed (never asking): your dot, scent
  // cone and sunrise and sunset with no tap.
  const { position: you, accuracy, locate } = useYourLocation({ watchIfAllowed: true });
  const mapPacks = useMapPacks();
  const { radio } = feeds.checkIn;
  const ground = useMapGround({ radio, choices, zoneOnly: feeds.data.zoneOnly, you });
  // The map's style: the club's marks and the footer line draw in it, not the app's theme; the
  // screen's own fill (where a sliding sheet shows it) in the surfaces' theme, as they are.
  const style = useMapStyleThemes(choices, ground.packLayers);
  const selection = useMapSelection(ground.groundProperties);
  const shapes = useOverlayShapes();
  const overdueAt = overdueAtOf(feeds.checkIn, you);
  return {
    ...feeds,
    ...style,
    layers,
    sheets,
    layout,
    you,
    accuracy,
    locate,
    mapPacks,
    ground,
    selection,
    shapes,
    overdueAt,
  };
}

/** The Map tab's camera and the chrome that fades while the map moves. */
export function useMapScreenCamera(
  sources: MapScreenSources,
  { initialView, frame }: MapScreenProps,
  cameraRef: RefObject<CameraRef | null>,
) {
  const { now, overdueAt, alerts, data, sheets, layout, ground, selection } = sources;
  const chrome = useMapTabChrome({
    now,
    overdueAt,
    alertActive: alerts.length > 0,
    mesh: data.mesh,
    cardOpen: sheets.cardOpen,
    sheetFull: layout.sheet.covers,
  });
  const camera = useMapCamera({
    cameraRef,
    initialView,
    requestedFrame: frame,
    layout,
    ground: ground.property,
    fitTarget: ground.fitTargetOf(selection.selectedProperty),
    selectedProperty: selection.selectedProperty,
    packs: sources.mapPacks.packs,
    you: sources.you,
    locate: sources.locate,
    shapes: sources.shapes,
    chrome,
    setDetent: sheets.setDetent,
  });
  return { chrome, camera };
}

/** A tap on the map: the chrome back, the card closed and the picked stand let go. */
export function useMapPress(
  { show }: ReturnType<typeof useMapTabChrome>,
  { setCardOpen }: MapScreenSources['sheets'],
  { clearStand }: MapScreenSources['selection'],
) {
  return useCallback(() => {
    show();
    setCardOpen(false);
    clearStand();
  }, [show, setCardOpen, clearStand]);
}
