import {
  chromePinned,
  footerLineWidth,
  isShortWindow,
  mapChrome,
  openMapInsets,
  sheetCovers,
  sheetDetentHeights,
  sheetLayout,
  type SheetDetent,
} from '@huntclub/design';
import {
  Camera,
  Map,
  type CameraRef,
  type MapRef,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { router } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  Animated,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useChatItems } from '../chat/chatStore';
import { conversationItems, type ShapeItem } from '../chat/model';
import { shapeOverlay, useShapeOverlay } from '../chat/shapeOverlay';
import { useCheckInState, useClubStands, useLocationSharing } from '../checkin/CheckInRadio';
import { overdueTime } from '../checkin/overdueNote';
import { clubPlaceNames, sortStands, standTaken, type ClubStand } from '../checkin/placement';
import { useClubGround, useClubMapPacks, usePropertySelection } from '../club/ClubProvider';
import { HarvestSheet } from '../harvest/HarvestSheet';
import { CheckOutSheet } from '../checkin/CheckOutSheet';
import { CHECK_IN_ROUTE } from '../checkin/routes';
import { AskForHandSheet } from '../safety/components/AskForHandSheet';
import { HeardHelpBanner } from '../safety/components/HeardHelpBanner';
import { HeardHelpSheet } from '../safety/components/HeardHelpSheet';
import { useIncomingAlerts } from '../safety/hooks';
import { makeUiStyles, spacing, uiThemes, useTextScale } from '../theme';
import {
  TILE_SERVICES,
  baseService,
  clockReadout,
  conditionsReadout,
  hideLegend,
  keepHiddenLegends,
  mapCredits,
  MAP_RESET_CAMERA,
  mapLegends,
  mapOpeningKey,
  mapResetTarget,
  nextTimeReadout,
  openLegend,
  overlayOpacity,
  savedServicesDrawn,
  showLegend,
  toggleLegend,
  type LayerChoices,
  type MapOpening,
  type MapResetTarget,
  type OverlayId,
  propertyNamePlaces,
  propertyOfLabelId,
  PROPERTY_PICK,
} from '@huntclub/shared';

import { useClubEntitlement } from '../club/entitlement';
import { MapGround, MapStyleThemeProvider, MapSurfaces, useSurfaceThemes } from './mapStyleTheme';
import { useMapStyle } from './useMapStyle';
import { useLabelNow } from './usePlacedLabels';
import { useAutoHide } from './chrome/useAutoHide';
import { ZoneNames, ZonesLayer } from './components/ZonesLayer';
import { DownloadAreaSheet } from './components/DownloadAreaSheet';
import { NotSavedHint } from './components/NotSavedHint';
import { LayersSheet } from './components/LayersSheet';
import { StandPickerSheet } from './components/StandPickerSheet';
import { MapBottomSheet, type NearestStand } from './components/MapBottomSheet';
import { useMeasuredPeek } from './components/DetentSheet';
import { COMPASS_INSET, MapCompass } from './components/MapCompass';
import { controlCells, GROUP_WIDTH, groupHeight, MapControls } from './components/MapControls';
import { MapFooter } from './components/MapFooter';
import { MAP_CHROME_OFF, MapLayers } from './components/MapLayers';
import { MapLegend } from './components/MapLegend';
import { MapPill } from './components/MapPill';
import { PropertyLineLayer } from './components/PropertyLineLayer';
import { ShapeOverlayBanner } from './components/ShapeOverlayBanner';
import { SharedShapesLayer } from './components/SharedShapesLayer';
import { YouMarker } from './components/YouMarker';
import { useNow } from '../hooks/useNow';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { useMapData, type MapDataSource } from './dataSource';
import {
  clubPacksFor,
  fittedProperties,
  PROPERTY_FIT_PAD,
  propertyBounds,
  zoneOccupancy,
} from './clubGround';
import { boundsAround, cameraViewOf, distanceMeters, formatDistance, type CameraView } from './geo';
import { describeMeshStatus } from './meshStatus';
import type { Bounds } from './tiles';
import { flyToPosition, initialViewOf, moveCameraTo } from './resetCamera';
import { useLayerChoices } from './useLayerChoices';
import { usePublishTabBarMapSurface } from '../navigation/tabBarTheme';
import { placeOf, zoneOnlyWords } from './place';
import { mapLabels, splitPropertyNames } from './mapLabels';
import { savedAreasOf, viewNotSaved } from './mapPacks';
import { useMapPacks } from './useMapPacks';
import { useYourLocation } from './useYourLocation';
import { REGION_START, useMapOpening } from './useMapOpening';
import { useConditions } from '../weather/useConditions';
import { PAIR_RADIO_ROUTE } from '../radio/routes';
import { usePhoneWarnings } from '../permissions/usePhoneWarnings';
import type { HunterOnMap } from './types';

/** Zoom when showing a stand from the sheet: its name shows (labels.minZoom and up). */
const SHOW_STAND_ZOOM = 16;
/** Below this zoom the map centre is too vague for sunrise and sunset. */
const CONDITIONS_MIN_ZOOM = 8;
/** The compass sits this far under the icon group. */
const COMPASS_GAP = spacing.sm;
/** The footer line sits this far above the sheet's peek. */
const FOOTER_ABOVE_PEEK = spacing.xs;

/** `savedMaps` is Layers open on its Saved on this phone page. */
type Panel =
  'layers' | 'savedMaps' | 'download' | 'checkOut' | 'askForHand' | 'heardHelp' | 'harvest' | null;
/** The panels the dev-only screenshot mode can open. */
export type RequestedPanel = Extract<Panel, 'layers' | 'savedMaps' | 'askForHand' | 'harvest'>;

export type MapScreenProps = {
  /** Hunters, open stands and mesh status; defaults to the app store the radio will feed. */
  dataSource?: MapDataSource;
  /**
   * Where the map opens. Unset, it opens where every map opens (the shared mapOpening, you
   * first): on you once the phone has a fix (location already allowed: it never asks), else the
   * club's property fitted to the open map beside or above the sheet (as Fit property does),
   * else where the phone last was, else the zone saved last, else the region of the phone's time
   * zone. Never the whole country.
   */
  initialView?: { center: [number, number]; zoom: number };
  /** Opens a panel (Layers, its saved maps, Ask for a Hand, Log a harvest) or closes any, when it changes (the dev-only screenshot mode). */
  panel?: RequestedPanel | null;
  /** Moves the sheet to a detent when it changes (the dev-only screenshot mode). */
  detent?: SheetDetent;
  /** Sets the basemap and overlays when it changes (the dev-only screenshot mode). */
  layers?: LayerChoices;
  /**
   * When it changes (the dev-only screenshot mode): fits the map to these bounds in the open map,
   * beside or above the sheet at its detent, as Fit property does; null moves it back to where
   * the map opens.
   */
  frame?: Bounds | null;
};

/**
 * The Map tab, map first (docs/design/redesign-spec.md 6.8): the map edge to edge under one top
 * pill, a right-edge icon group of Layers and Reset the map with the compass under it, one footer
 * line and one bottom sheet with detents. Moving the map fades the pill, group and footer; the
 * compass and the sheet's peek never hide.
 * Everything here works offline and the same on iOS and Android.
 */
export function MapScreen({
  dataSource,
  initialView: givenView,
  panel: requestedPanel,
  detent: requestedDetent,
  layers: requestedLayers,
  frame: requestedFrame,
}: MapScreenProps) {
  const initialView = givenView ?? REGION_START;
  const styles = useStyles();
  const data = useMapData(dataSource);
  const { radio, current } = useCheckInState();
  const alerts = useIncomingAlerts();
  const now = useNow();
  // A permission or setting that stops texts or alerts reaching this phone, each with its fix.
  const warnings = usePhoneWarnings();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const club = useClubEntitlement();
  // The basemap, each overlay's switch and opacity, kept on this phone.
  const [choices, setStoredChoices] = useLayerChoices();
  const { basemap, on: layers } = choices;
  // The legend chips the hunter hid (their X) and opened (folded until then); a layer turned off
  // forgets both.
  const [hiddenLegends, setHiddenLegends] = useState<OverlayId[]>([]);
  const [openLegends, setOpenLegends] = useState<OverlayId[]>([]);
  const setChoices = useCallback(
    (next: LayerChoices) => {
      setStoredChoices(next);
      setHiddenLegends((hidden) => keepHiddenLegends(hidden, next));
      setOpenLegends((open) => keepHiddenLegends(open, next));
    },
    [setStoredChoices],
  );
  // Requested layers apply when they change, during render (no effect round trip); they are kept
  // on the phone, as a hunter's are.
  const [appliedLayers, setAppliedLayers] = useState<LayerChoices>();
  if (requestedLayers && requestedLayers !== appliedLayers) {
    setAppliedLayers(requestedLayers);
    setChoices(requestedLayers);
  }
  const legends = mapLegends(choices, hiddenLegends, openLegends);
  // The footer line's height as drawn (its credit wraps on a narrow map): the legend sits over it.
  const [footerHeight, setFooterHeight] = useState<number>(mapChrome.footer.height);
  const [view, setView] = useState<CameraView>({
    center: { lon: initialView.center[0], lat: initialView.center[1] },
    zoom: initialView.zoom,
    bearing: 0,
  });
  // The bearing while the map is still turning, for the compass's dial only (no re-render).
  const [liveBearing] = useState(() => new Animated.Value(0));
  // The screen's own size (the map runs under the status bar, down to the tab bar).
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const [panel, setPanel] = useState<Panel>(requestedPanel ?? null);
  const [detent, setDetent] = useState<SheetDetent>(requestedDetent ?? 'peek');
  // A new requested panel or detent applies, during render (no effect round trip).
  const [lastRequest, setLastRequest] = useState({ requestedPanel, requestedDetent });
  if (
    requestedPanel !== lastRequest.requestedPanel ||
    requestedDetent !== lastRequest.requestedDetent
  ) {
    setLastRequest({ requestedPanel, requestedDetent });
    if (requestedPanel !== undefined) setPanel(requestedPanel);
    if (requestedDetent !== undefined) setDetent(requestedDetent);
  }
  const [cardOpen, setCardOpen] = useState(false);
  const [selectedStand, setSelectedStand] = useState<string | null>(null);
  // Stands close together that a tap landed on (`standGroups`): the picker asks which.
  const [pickingStands, setPickingStands] = useState<readonly string[] | null>(null);
  const [downloadBounds, setDownloadBounds] = useState<Bounds | null>(null);
  // Follows you from the start when location is already allowed (never asking): your dot, scent
  // cone and sunrise and sunset with no tap.
  const { position: you, accuracy, locate } = useYourLocation({ watchIfAllowed: true });
  const { packs, progress, start, remove, retry } = useMapPacks();

  const allClubPacks = useClubMapPacks();
  const clubPacks = clubPacksFor(allClubPacks, basemap);
  // The basemap and the overlays on (the shared style catalog), restyled only when they change.
  const textScale = useTextScale().scale;
  const { style: mapStyle, onLight, theme: styleTheme } = useMapStyle(choices, clubPacks);
  // The club's stands with who is in each now: the nearest stand offered is always an open one.
  const clubStands = useClubStands(radio);
  // The club's properties and zones as saved on this phone: every member sees them, offline
  // too, with or without a radio (read only; admins change them in the club map editor).
  const ground = useClubGround();
  const groundZones = ground?.zones;
  const groundProperties = ground?.properties;
  // The property picked (its name tapped here, or Show on map on the Club tab): Fit fits it.
  const { propertyId: selectedProperty, selectProperty } = usePropertySelection();
  // Every property's name and acreage, placed by the same rule after the zones' (it gives way).
  // Zones with hunters sharing zone only in them: a stronger wash, and who is there in the name.
  const zoneOnly = data.zoneOnly;
  const occupancy = useMemo(
    () => zoneOccupancy(groundZones ?? [], zoneOnly ?? []),
    [groundZones, zoneOnly],
  );
  const namedGround = useMemo(
    () => [...(layers.areas ? occupancy.zones : []), ...propertyNamePlaces(groundProperties ?? [])],
    [groundProperties, occupancy, layers.areas],
  );

  const conditionsPlace = you ?? (view.zoom >= CONDITIONS_MIN_ZOOM ? view.center : null);
  const weather = useConditions(conditionsPlace, now);
  // Sunrise, sunset, wind and temperature: the pill's card, the scent cone and the next time.
  const readout = conditionsReadout({ place: conditionsPlace, now, ...weather });
  const audience = radio?.audience ?? 'party';
  const weatherUpdated =
    weather.updated && weather.updatedSpoken
      ? { short: weather.updated, spoken: weather.updatedSpoken }
      : null;
  const overdueAt = current
    ? overdueTime(
        current.checkedInAt,
        current.placement.pin ?? you ?? undefined,
        radio?.graceMinutes ?? 0,
        current.until,
      )
    : undefined;
  const next = nextTimeReadout(readout, overdueAt, now, { overdueFirst: !!current });
  const mesh = describeMeshStatus(data.mesh, now);

  // Auto-hide, except during an alert, while the mesh is quiet and near an overdue time.
  const pinned = chromePinned({
    now,
    overdueAt,
    alertActive: alerts.length > 0,
    meshQuiet: mesh.tone === 'quiet',
  });
  const chrome = useAutoHide(pinned || cardOpen);
  const { onMoveStart, onMoveEnd, show } = chrome;

  const mapTop = insets.top;
  const mapHeight = Math.max(0, size.height - mapTop);
  // Where the sheet sits (sheetLayout), as the sheet itself does: along the bottom, or on a short
  // window (a phone on its side) the side sheet, docked bottom left inside the safe area.
  const short = isShortWindow(window.width, window.height);
  const sheetMap = { width: size.width - insets.left - insets.right, height: mapHeight };
  // From the sheet's heights as it draws them: a peek measured taller (checked in, the status
  // on two lines; large text) lifts the footer line and the open map with it.
  const peek = useMeasuredPeek();
  const heights = sheetDetentHeights(mapHeight, 'app', short, peek.measuredPeek);
  const sheet = sheetLayout(sheetMap, detent, 'app', short, heights[detent]);
  // The footer line sits above the peek, or beside a side sheet on the map's bottom.
  const footerAt = sheetLayout(sheetMap, 'peek', 'app', short, heights.peek).footer;
  /** How wide the footer line, and the slot over it, may run (beside a side sheet, the rest). */
  const footerWidth = footerLineWidth(sheetMap.width, footerAt.shift);
  // What the sheet and its footer line's row take of the map on screen (the rects openMapInsets
  // keeps clear for Fit property): the names and hunters' plates give way to them.
  const covered = sheetCovers(sheet, sheetMap, { x: insets.left, y: mapTop });
  const coveredKey = JSON.stringify(covered);
  // Placed again on a clock tick only when a hunter's "heard" words changed.
  const labelNow = useLabelNow(data.hunters, now);
  // Names on the map: stands beside their markers, zones clear of every stand, none under the
  // sheet, and none over a hunter or their name (shared rules); hunters' names only where their
  // marker is in the open map.
  const labels = useMemo(
    () =>
      mapLabels(
        layers.stands ? data.openStands : [],
        namedGround,
        view,
        size,
        selectedStand,
        covered,
        layers.hunters ? data.hunters : [],
        labelNow,
        textScale,
      ),
    // `covered` is new each render; its key says when it moved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      data.openStands,
      data.hunters,
      namedGround,
      layers.stands,
      layers.hunters,
      view,
      size,
      selectedStand,
      coveredKey,
      labelNow,
      textScale,
    ],
  );

  // A tap on a stand shows its name; on stands close together it asks which first.
  const onStandPress = useCallback(
    (id: string) => {
      const group = labels.groups.get(id);
      if (group) setPickingStands(group);
      else setSelectedStand(id);
    },
    [labels.groups],
  );

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize({ width, height });
  }, []);

  const onRegionIsChanging = useCallback(
    (event: NativeSyntheticEvent<ViewStateChangeEvent>) =>
      liveBearing.setValue(event.nativeEvent.bearing ?? 0),
    [liveBearing],
  );

  const onRegionDidChange = useCallback(
    (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
      const next = cameraViewOf(event.nativeEvent);
      liveBearing.setValue(next.bearing);
      setView(next);
      onMoveEnd();
    },
    [onMoveEnd, liveBearing],
  );

  const onMapPress = useCallback(() => {
    show();
    setCardOpen(false);
    setSelectedStand(null);
  }, [show]);

  // The club's ground (propertyBounds): all of it where the map opens and resets; Fit property
  // fits the one picked, else all of them. Nothing for a free party.
  const property = propertyBounds({
    properties: groundProperties,
    zones: groundZones,
    packs: clubPacks,
    stands: clubStands,
  });
  const fitted = groundProperties && fittedProperties(groundProperties, selectedProperty);
  const fitTarget = selectedProperty ? propertyBounds({ properties: fitted }) : property;
  // Fit property frames it in the open map, as the web does (openMapInsets): under the pill,
  // above a bottom sheet and its footer line, or beside a side sheet; inside the safe area.
  const fitPadding = useCallback(() => {
    const pill = mapChrome.inset + mapChrome.pill.height;
    const room = openMapInsets(sheet, { top: pill, pad: PROPERTY_FIT_PAD });
    return {
      top: mapTop + room.top,
      right: insets.right + room.right,
      bottom: room.bottom,
      left: insets.left + room.left,
    };
  }, [sheet, mapTop, insets.left, insets.right]);
  // The compass: north up and flat where the map is.
  const northUp = useCallback(
    () =>
      cameraRef.current?.easeTo({
        center: [view.center.lon, view.center.lat],
        ...MAP_RESET_CAMERA,
      }),
    [view.center.lon, view.center.lat],
  );
  const flyToYou = useCallback(
    (position: { lat: number; lon: number }) => flyToPosition(cameraRef.current, position),
    [],
  );
  // Find me, the map's reset (the one way back): north up and flat, on you if the phone
  // has a fix, else the club's ground, else the zone saved last (the shared mapResetTarget), at
  // once and offline. With no fix yet it still looks for you, as Find me did, and moves to you
  // when one comes in (asking for location the first time).
  const moveTo = useCallback(
    (target: MapResetTarget | MapOpening, at?: { duration: number }) =>
      moveCameraTo(cameraRef.current, target, fitPadding(), northUp, at),
    [northUp, fitPadding],
  );
  const resetTarget = mapResetTarget({ you, ground: property, savedMaps: packs });
  const resetMap = useCallback(async () => {
    moveTo(resetTarget);
    if (resetTarget.kind === 'you') return;
    const position = await locate();
    if (position) flyToYou(position);
  }, [resetTarget, moveTo, flyToYou, locate]);
  const fitCamera = useCallback(() => {
    if (fitTarget) cameraRef.current?.fitBounds(fitTarget, { padding: fitPadding() });
  }, [fitTarget, fitPadding]);
  const fitProperty = useCallback(() => {
    fitCamera();
    setPanel(null);
  }, [fitCamera]);
  // A property picked (here or on the Club tab): the map fits it at once.
  const fitPicked = useEffectEvent(fitCamera);
  useEffect(() => {
    if (selectedProperty) fitPicked();
  }, [selectedProperty]);
  // A tap on a property's name picks it (Fit fits it alone); a tap on the picked one, all again.
  const onPropertyNamePress = useCallback(
    (labelId: string) => {
      const id = propertyOfLabelId(labelId);
      selectProperty(id === selectedProperty ? null : id);
    },
    [selectProperty, selectedProperty],
  );
  const propertyNameSpoken = useCallback(
    (labelId: string) => {
      const id = propertyOfLabelId(labelId);
      const name = groundProperties?.find((p) => p.id === id)?.name ?? '';
      return id === selectedProperty ? PROPERTY_PICK.picked(name) : PROPERTY_PICK.pick(name);
    },
    [groundProperties, selectedProperty],
  );
  const placedNames = splitPropertyNames(labels.zones);
  // With no view asked for, the map opens where every map opens (the shared mapOpening, you
  // first as its reset goes): a fly to your first fix, the property or the zone saved last fitted
  // to the open map at once, or
  // where the phone last was or its region. A better one arriving (the ground, the fix, the saved
  // zones loading) moves it there, and a new map size (a phone turned on its side) fits it again,
  // as the web's plan does; never when only the sheet moves, and never once the hunter has moved
  // the map by hand.
  const opensOn = useMapOpening({ ground: property, you, savedMaps: packs, first: 'you' });
  const opening = givenView ? null : opensOn;
  const movedByHand = useRef(false);
  const openingPlace = opening && mapOpeningKey(opening);
  const openingKey = openingPlace ? `${openingPlace}|${size.width}x${size.height}` : null;
  const openOn = useEffectEvent(() => {
    if (opening && !movedByHand.current)
      moveTo(opening, opening.kind === 'you' ? undefined : { duration: 0 });
  });
  useEffect(() => {
    if (openingKey) openOn();
  }, [openingKey]);
  const frameOn = useEffectEvent(() => {
    if (requestedFrame) moveTo({ kind: 'ground', bounds: requestedFrame }, { duration: 0 });
    else if (requestedFrame === null) moveTo(opensOn, { duration: 0 });
  });
  useEffect(() => {
    frameOn();
  }, [requestedFrame]);
  const onRegionWillChange = useCallback(
    (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
      if (event.nativeEvent.userInteraction) movedByHand.current = true;
      onMoveStart(event);
    },
    [onMoveStart],
  );

  // A direct conversation's shared shapes ("Show on map" in its thread): only on this phone, only
  // until Hide, and fitted to the shape that was tapped. Never the club's stands or zones.
  const overlay = useShapeOverlay();
  const chatItems = useChatItems();
  const overlayShapes = useMemo(
    () =>
      overlay
        ? conversationItems(chatItems, overlay.conversation).filter(
            (item): item is ShapeItem => item.kind === 'shape',
          )
        : [],
    [overlay, chatItems],
  );
  const focus = overlay && overlayShapes.find((item) => item.id === overlay.focus);
  // Fit property, a map control as on the web, where the club has ground; not while a chat's
  // shapes are shown: they are framed and hidden from their own plate, which the stack makes room
  // for within the chrome budget.
  const fitOffered = Boolean(property) && !overlay;
  const onFitProperty = fitOffered ? fitProperty : undefined;
  // Once per "Show on map" (a new overlay), not each time the chat or the sheet changes.
  const fitFocus = useEffectEvent(() => {
    const bounds = focus && boundsAround(focus.shape.points);
    if (bounds) cameraRef.current?.fitBounds(bounds, { padding: fitPadding() });
  });
  useEffect(() => {
    if (overlay) fitFocus();
  }, [overlay]);

  const showStand = useCallback((stand: ClubStand) => {
    cameraRef.current?.flyTo({
      center: [stand.position.lon, stand.position.lat],
      zoom: SHOW_STAND_ZOOM,
    });
    setDetent('peek');
  }, []);

  // An Out now row or someone asking for a hand: the map on them, at the zoom a stand is shown at.
  const showPosition = useCallback((position: { lat: number; lon: number }) => {
    cameraRef.current?.flyTo({ center: [position.lon, position.lat], zoom: SHOW_STAND_ZOOM });
    setDetent('peek');
  }, []);
  const showHunter = useCallback(
    (hunter: HunterOnMap) => showPosition(hunter.position),
    [showPosition],
  );
  // Others asking for a hand, under the pill: the chat's shapes line goes under it.
  const [heardHelpHeight, setHeardHelpHeight] = useState(0);

  // Download this area, from Layers or the map's "Not saved" line: closing it goes back there.
  const [downloadFrom, setDownloadFrom] = useState<'layers' | null>('layers');
  const openDownload = useCallback(async (from: 'layers' | null) => {
    const bounds = await mapRef.current?.getBounds();
    setDownloadBounds(bounds ?? null);
    setDownloadFrom(from);
    setPanel('download');
  }, []);

  const nearest = clubStands ? sortStands(clubStands, you ?? undefined)[0] : undefined;
  const nearestStand: NearestStand | null =
    nearest && !standTaken(nearest)
      ? {
          stand: nearest,
          distance: you ? formatDistance(distanceMeters(you, nearest.position)) : null,
        }
      : null;
  // The area on screen isn't saved for no-signal use (the shared rule Layers' Offline badges read).
  // It shares the one slot over the footer line: a legend chip or the "From chat" plate takes it,
  // so the chrome stays within its 25% (docs/DESIGN.md "Map chrome").
  const notSaved =
    viewNotSaved(view, [
      // The club's packs are the ones drawn for this basemap (clubPacksFor): they cover it offline.
      ...savedAreasOf(TILE_SERVICES[baseService(basemap)].source, packs, clubPacks),
    ]) && !overlay;
  // The one slot over the footer line (the legend chip, else the "Not saved" line): over it,
  // never on the scale bar or the credit, beside a side sheet with it.
  const overFooter = {
    left: insets.left + mapChrome.inset + footerAt.shift,
    maxWidth: footerWidth,
    bottom: footerAt.lift + FOOTER_ABOVE_PEEK + footerHeight + mapChrome.legend.gap,
  };
  const names = clubPlaceNames(radio?.club);
  const sharing = useLocationSharing(radio);
  const hasZones = !!groundZones?.length;

  // At full a bottom sheet covers the map with its own header: the pill, stack and footer hide.
  const sheetFull = sheet.covers;
  const hidden = chrome.hidden || sheetFull;
  // The faded or hidden pieces take no taps and are hidden from screen readers.
  const fade = {
    style: { opacity: sheetFull ? 0 : chrome.opacity },
    pointerEvents: hidden ? ('none' as const) : ('box-none' as const),
    accessibilityElementsHidden: hidden,
    importantForAccessibility: hidden ? ('no-hide-descendants' as const) : ('auto' as const),
  };
  const groupLabel = club?.clubName ?? 'Party';
  const pillRoom = sheetMap.width - 3 * mapChrome.inset - GROUP_WIDTH - sheet.pillShift;
  const sheetCommon = {
    mapTop,
    mapHeight,
    mapLeft: insets.left,
    mapWidth: sheetMap.width,
    title: groupLabel,
    detent,
    onDetent: setDetent,
    ...peek,
    reduceMotion,
    audience,
    onAskForHand: () => setPanel('askForHand'),
    onLogHarvest: () => setPanel('harvest'),
    nearestStand,
    onShowStand: showStand,
    hunters: data.hunters,
    zoneOnly: zoneOnly ?? [],
    onShowHunter: showHunter,
    now,
  };

  /** The map's style: the club's marks and the footer line draw in it, not the app's theme. */
  const drawnIn = { theme: styleTheme, basemap: choices.basemap };
  // The screen's own fill (where a sliding sheet shows it) in the surfaces' theme, as they are.
  const surfaces = useSurfaceThemes(drawnIn)!;
  // The tab bar under the map in the same theme (Red light's reds, not a light strip).
  usePublishTabBarMapSurface(surfaces.theme);

  return (
    <View
      style={[styles.root, { backgroundColor: uiThemes[surfaces.theme].colors.card }]}
      onLayout={onLayout}
      testID="map-screen"
    >
      {/* Everything on and over the map draws in its style (Night Scout, Red light), not the
          app's theme: its words and halos, the club's marks and the footer line. */}
      <MapStyleThemeProvider value={drawnIn}>
        <Map
          ref={mapRef}
          testID="map"
          style={styles.map}
          mapStyle={mapStyle}
          {...MAP_CHROME_OFF}
          onRegionWillChange={onRegionWillChange}
          onRegionIsChanging={onRegionIsChanging}
          onRegionDidChange={onRegionDidChange}
          onPress={onMapPress}
        >
          <Camera
            ref={cameraRef}
            initialViewState={givenView ?? initialViewOf(opensOn, fitPadding())}
          />
          {/* The plates on the ground (stands, hunters, help, your dot) in the style's theme. */}
          <MapGround>
            {layers.areas && groundZones ? (
              <ZonesLayer
                zones={groundZones}
                onLight={onLight}
                opacity={overlayOpacity(choices, 'areas')}
                occupied={occupancy.occupied}
              />
            ) : null}
            {groundProperties?.length ? (
              <PropertyLineLayer id="club-line" shapes={groundProperties.map((p) => p.boundary)} />
            ) : null}
            <ZoneNames labels={placedNames.zones} />
            <ZoneNames
              labels={placedNames.properties}
              onPress={onPropertyNamePress}
              spoken={propertyNameSpoken}
            />
            <MapLayers
              data={data}
              alerts={alerts}
              now={now}
              layers={layers}
              standLabels={labels.stands}
              hunterLabels={labels.hunters}
              onStandPress={onStandPress}
              selectedStand={selectedStand}
            />
            {overlayShapes.length ? (
              <SharedShapesLayer id="chat-shapes" shapes={overlayShapes} />
            ) : null}
            {/* No scent cone while the wind is calm or unknown, or with its layer off. */}
            {you ? (
              <YouMarker
                position={you}
                accuracy={accuracy}
                windFromDeg={layers.scent ? readout.wind.fromDeg : null}
              />
            ) : null}
          </MapGround>
        </Map>

        {/* Everything floating over the map in its style's surfaces' theme: Red light's reds and
            Night Scout's dark whatever the app's (UI Director, 2026-12-11). */}
        <MapSurfaces>
          <Animated.View
            testID="map-chrome-pill"
            {...fade}
            style={[
              styles.pill,
              {
                top: mapTop + mapChrome.inset,
                // Beside a side sheet that reaches it.
                left: insets.left + mapChrome.inset + sheet.pillShift,
                // As wide as the pill (it covers only itself), and with the card open the room to the
                // stack's left: the pill and its card never run under it.
                ...(cardOpen ? { width: pillRoom } : { maxWidth: pillRoom }),
              },
              fade.style,
            ]}
          >
            <MapPill
              groupLabel={groupLabel}
              mesh={data.mesh}
              now={now}
              next={next}
              readout={readout}
              weatherUpdated={weatherUpdated}
              warnings={warnings}
              overdueAt={overdueAt === undefined ? null : clockReadout(overdueAt)}
              open={cardOpen}
              onToggle={() => setCardOpen((open) => !open)}
              onParty={() => {
                setCardOpen(false);
                router.navigate('/party');
              }}
              onPairRadio={() => {
                setCardOpen(false);
                router.push(PAIR_RADIO_ROUTE);
              }}
            />
          </Animated.View>

          <View
            onLayout={(event: LayoutChangeEvent) =>
              setHeardHelpHeight(event.nativeEvent.layout.height)
            }
            pointerEvents="box-none"
            style={[
              styles.heardHelp,
              {
                top: mapTop + mapChrome.inset + mapChrome.pill.height + spacing.sm,
                left: insets.left + mapChrome.inset + sheet.pillShift,
                maxWidth: pillRoom,
              },
            ]}
          >
            <HeardHelpBanner onOpen={() => setPanel('heardHelp')} style={styles.heardHelpPlate} />
          </View>

          {overlay ? (
            <ShapeOverlayBanner
              name={overlay.name}
              onHide={shapeOverlay.hide}
              style={{
                top:
                  mapTop +
                  mapChrome.inset +
                  mapChrome.pill.height +
                  spacing.sm +
                  (heardHelpHeight ? heardHelpHeight + spacing.sm : 0),
                left: insets.left + mapChrome.inset + sheet.pillShift,
                maxWidth: pillRoom,
              }}
            />
          ) : null}

          <Animated.View
            testID="map-chrome-stack"
            {...fade}
            style={[
              styles.stack,
              { top: mapTop + mapChrome.inset, right: insets.right + mapChrome.inset },
              fade.style,
            ]}
          >
            <MapControls
              onLayers={() => setPanel('layers')}
              onReset={() => void resetMap()}
              onFitProperty={onFitProperty}
            />
          </Animated.View>

          {/* The compass stays while the map moves (it is what shows the turn); only a full sheet hides it. */}
          <View
            testID="map-chrome-compass"
            pointerEvents={sheetFull ? 'none' : 'box-none'}
            accessibilityElementsHidden={sheetFull}
            importantForAccessibility={sheetFull ? 'no-hide-descendants' : 'auto'}
            style={[
              styles.compass,
              {
                top:
                  mapTop +
                  mapChrome.inset +
                  groupHeight(controlCells({ fitProperty: fitOffered, search: false })) +
                  COMPASS_GAP,
                right: insets.right + mapChrome.inset + COMPASS_INSET,
                opacity: sheetFull ? 0 : 1,
              },
            ]}
          >
            <MapCompass bearing={view.bearing} live={liveBearing} onPress={northUp} />
          </View>

          <Animated.View
            testID="map-chrome-footer"
            {...fade}
            onLayout={(event: LayoutChangeEvent) =>
              setFooterHeight(event.nativeEvent.layout.height)
            }
            style={[
              styles.footer,
              {
                left: insets.left + mapChrome.inset + footerAt.shift,
                // As wide as its line (it covers only that), wrapping before the map's right edge.
                maxWidth: footerWidth,
                bottom: footerAt.lift + FOOTER_ABOVE_PEEK,
              },
              fade.style,
            ]}
          >
            <MapFooter
              lat={view.center.lat}
              zoom={view.zoom}
              credits={mapCredits(choices)}
              width={footerWidth}
            />
          </Animated.View>

          {legends.length ? (
            <Animated.View
              testID="map-chrome-legend"
              {...fade}
              style={[styles.legend, overFooter, fade.style]}
            >
              <MapLegend
                legends={legends}
                onToggle={(id) => setOpenLegends((open) => toggleLegend(open, id))}
                onHide={(id) => setHiddenLegends((hidden) => hideLegend(hidden, id))}
              />
            </Animated.View>
          ) : null}

          {notSaved && !legends.length ? (
            <Animated.View
              testID="map-chrome-offline"
              {...fade}
              style={[styles.legend, overFooter, fade.style]}
            >
              <NotSavedHint onDownload={() => void openDownload(null)} />
            </Animated.View>
          ) : null}

          {current && radio ? (
            <MapBottomSheet
              {...sheetCommon}
              state="checkedIn"
              place={placeOf(current.placement, names)}
              checkedInAt={current.checkedInAt}
              {...(sharing?.share === 'zone'
                ? {
                    clubSees: zoneOnlyWords(current.where ?? {}, {
                      ...names,
                      property: (id) => groundProperties?.find((p) => p.meshId === id)?.name,
                      propertyCount: groundProperties?.length ?? 0,
                    }),
                  }
                : {})}
              policyWidened={sharing?.policyWaiting ?? false}
              onCheckOut={() => setPanel('checkOut')}
              onChangeMode={() => router.navigate(CHECK_IN_ROUTE)}
            />
          ) : (
            <MapBottomSheet
              {...sheetCommon}
              state="notCheckedIn"
              onCheckIn={() => router.navigate(CHECK_IN_ROUTE)}
            />
          )}

          <StandPickerSheet
            stands={(pickingStands ?? []).flatMap((id) =>
              data.openStands.filter((stand) => stand.id === id),
            )}
            visible={pickingStands !== null}
            onSelect={(id) => {
              setPickingStands(null);
              setSelectedStand(id);
            }}
            onClose={() => setPickingStands(null)}
          />
          <LayersSheet
            visible={panel === 'layers' || panel === 'savedMaps'}
            openSaved={panel === 'savedMaps'}
            choices={choices}
            onChoicesChange={setChoices}
            onShowLegend={(id) => {
              setHiddenLegends((hidden) => showLegend(hidden, id));
              setOpenLegends((open) => openLegend(open, id));
              setPanel(null);
            }}
            {...(hasZones ? {} : { hidden: ['areas'] as const })}
            packs={packs}
            clubPacks={clubPacks}
            progress={progress}
            saving={{
              onDownload: () => void openDownload('layers'),
              onDelete: (id) => void remove(id),
              onRetry: retry,
            }}
            onClose={() => setPanel(null)}
          />
          <CheckOutSheet
            radio={radio}
            visible={panel === 'checkOut'}
            onClose={() => setPanel(null)}
          />
          <AskForHandSheet visible={panel === 'askForHand'} onClose={() => setPanel(null)} />
          <HeardHelpSheet
            visible={panel === 'heardHelp'}
            me={you ?? undefined}
            onShowOnMap={showPosition}
            onClose={() => setPanel(null)}
          />
          <HarvestSheet visible={panel === 'harvest'} onClose={() => setPanel(null)} />
          <DownloadAreaSheet
            visible={panel === 'download'}
            bounds={downloadBounds}
            overlays={savedServicesDrawn(choices)}
            onStart={start}
            onClose={() => setPanel(downloadFrom)}
          />
        </MapSurfaces>
      </MapStyleThemeProvider>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  // Clips the sheet where it slides below the tab bar's edge.
  root: { flex: 1, overflow: 'hidden' },
  map: { flex: 1 },
  pill: { position: 'absolute' },
  stack: { position: 'absolute' },
  compass: { position: 'absolute' },
  footer: { position: 'absolute', alignItems: 'flex-start' },
  legend: { position: 'absolute' },
  heardHelp: { position: 'absolute' },
  // In its column under the pill, not placed on its own.
  heardHelpPlate: { position: 'relative', alignSelf: 'flex-start' },
}));
