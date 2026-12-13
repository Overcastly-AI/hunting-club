import { mapChrome, openMapInsets, type SheetDetent } from '@huntclub/design';
import {
  MAP_RESET_CAMERA,
  mapOpeningKey,
  mapResetTarget,
  type MapOpening,
  type MapResetTarget,
} from '@huntclub/shared';
import type { CameraRef, ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import { Animated, type NativeSyntheticEvent } from 'react-native';

import type { ClubStand } from '../checkin/placement';
import { PROPERTY_FIT_PAD } from './clubGround';
import { boundsAround, cameraViewOf, type CameraView } from './geo';
import type { MapPack } from './mapPacks';
import { flyToPosition, moveCameraTo } from './resetCamera';
import type { Bounds } from './tiles';
import type { HunterOnMap } from './types';
import { REGION_START, useMapOpening } from './useMapOpening';
import type { MapScreenLayout } from './useMapScreenLayout';
import type { useOverlayShapes } from './useOverlayShapes';

/** Zoom when showing a stand from the sheet: its name shows (labels.minZoom and up). */
const SHOW_STAND_ZOOM = 16;

type MoveEvent = NativeSyntheticEvent<ViewStateChangeEvent>;

/** What the Map tab's camera works from (useMapCamera). */
interface MapCameraInput {
  cameraRef: RefObject<CameraRef | null>;
  initialView: { center: [number, number]; zoom: number } | undefined;
  /** The dev-only screenshot mode's frame: fitted when it changes; null goes back to the opening. */
  requestedFrame: Bounds | null | undefined;
  layout: MapScreenLayout;
  /** The club's ground (propertyBounds), and what Fit property fits (the property picked, or all). */
  ground: Bounds | undefined;
  fitTarget: Bounds | undefined;
  selectedProperty: string | null;
  packs: readonly MapPack[];
  you: { lat: number; lon: number } | null;
  locate: () => Promise<{ lat: number; lon: number } | null>;
  shapes: ReturnType<typeof useOverlayShapes>;
  chrome: { onMoveStart: (event: MoveEvent) => void; onMoveEnd: () => void };
  setDetent: (detent: SheetDetent) => void;
}

/**
 * The Map tab's camera: where the map is (`view`, and the bearing while it still turns for the
 * compass's dial), where it opens, Find me (the reset), Fit property, the compass's north up and
 * showing a stand, a hunter or someone asking for a hand.
 */
export function useMapCamera(props: MapCameraInput) {
  const { cameraRef, ground, you, locate } = props;
  const { view, ...moves } = useCameraView(props.initialView, props.chrome.onMoveEnd);
  const fitPadding = useFitPadding(props.layout);
  // The compass: north up and flat where the map is.
  const northUp = useCallback(
    () =>
      cameraRef.current?.easeTo({
        center: [view.center.lon, view.center.lat],
        ...MAP_RESET_CAMERA,
      }),
    [view.center.lon, view.center.lat, cameraRef],
  );
  // Find me, the map's reset (the one way back): north up and flat, on you if the phone
  // has a fix, else the club's ground, else the zone saved last (the shared mapResetTarget), at
  // once and offline. With no fix yet it still looks for you, as Find me did, and moves to you
  // when one comes in (asking for location the first time).
  const moveTo = useCallback(
    (target: MapResetTarget | MapOpening, at?: { duration: number }) =>
      moveCameraTo(cameraRef.current, target, fitPadding(), northUp, at),
    [northUp, fitPadding, cameraRef],
  );
  const resetTarget = mapResetTarget({ you, ground, savedMaps: props.packs });
  const resetMap = useCallback(async () => {
    moveTo(resetTarget);
    if (resetTarget.kind === 'you') return;
    const position = await locate();
    if (position) flyToPosition(cameraRef.current, position);
  }, [resetTarget, moveTo, locate, cameraRef]);
  const fitCamera = useFitCamera(props, fitPadding);
  const onMoveStart = props.chrome.onMoveStart;
  const { opensOn, onRegionWillChange } = useOpening({ ...props, moveTo, onMoveStart });
  useFitFocus(props, fitPadding);
  const shows = useShowPosition(cameraRef, props.setDetent);
  return {
    view,
    ...moves,
    opensOn,
    fitPadding,
    northUp,
    resetMap,
    fitCamera,
    ...shows,
    onRegionWillChange,
  };
}

/** Where the map is, set when it stops; the bearing while it still turns, for the compass's dial. */
function useCameraView(initialView: MapCameraInput['initialView'], onMoveEnd: () => void) {
  const start = initialView ?? REGION_START;
  const [view, setView] = useState<CameraView>({
    center: { lon: start.center[0], lat: start.center[1] },
    zoom: start.zoom,
    bearing: 0,
  });
  // The bearing while the map is still turning, for the compass's dial only (no re-render).
  const [liveBearing] = useState(() => new Animated.Value(0));
  const onRegionIsChanging = useCallback(
    (event: MoveEvent) => liveBearing.setValue(event.nativeEvent.bearing ?? 0),
    [liveBearing],
  );
  const onRegionDidChange = useCallback(
    (event: MoveEvent) => {
      const next = cameraViewOf(event.nativeEvent);
      liveBearing.setValue(next.bearing);
      setView(next);
      onMoveEnd();
    },
    [onMoveEnd, liveBearing],
  );
  return { view, liveBearing, onRegionIsChanging, onRegionDidChange };
}

/**
 * Fit property frames it in the open map, as the web does (openMapInsets): under the pill,
 * above a bottom sheet and its footer line, or beside a side sheet; inside the safe area.
 */
function useFitPadding({ sheet, mapTop, insets }: MapScreenLayout) {
  return useCallback(() => {
    const pill = mapChrome.inset + mapChrome.pill.height;
    const room = openMapInsets(sheet, { top: pill, pad: PROPERTY_FIT_PAD });
    return {
      top: mapTop + room.top,
      right: insets.right + room.right,
      bottom: room.bottom,
      left: insets.left + room.left,
    };
  }, [sheet, mapTop, insets.left, insets.right]);
}

type FitPadding = ReturnType<typeof useFitPadding>;

/** Fit property; a property picked (here or on the Club tab) is fitted at once. */
function useFitCamera(
  { fitTarget, cameraRef, selectedProperty }: MapCameraInput,
  fitPadding: FitPadding,
) {
  const fitCamera = useCallback(() => {
    if (fitTarget) cameraRef.current?.fitBounds(fitTarget, { padding: fitPadding() });
  }, [fitTarget, fitPadding, cameraRef]);
  const fitPicked = useEffectEvent(fitCamera);
  useEffect(() => {
    if (selectedProperty) fitPicked();
  }, [selectedProperty]);
  return fitCamera;
}

/** Once per "Show on map" (a new overlay), not each time the chat or the sheet changes. */
function useFitFocus({ shapes, cameraRef }: MapCameraInput, fitPadding: FitPadding) {
  const { overlay, focus } = shapes;
  const fitFocus = useEffectEvent(() => {
    const bounds = focus && boundsAround(focus.shape.points);
    if (bounds) cameraRef.current?.fitBounds(bounds, { padding: fitPadding() });
  });
  useEffect(() => {
    if (overlay) fitFocus();
  }, [overlay]);
}

/**
 * A stand, an Out now row or someone asking for a hand: the map on them, at the zoom a stand
 * is shown at, the sheet down to its peek.
 */
function useShowPosition(
  cameraRef: MapCameraInput['cameraRef'],
  setDetent: MapCameraInput['setDetent'],
) {
  const showPosition = useCallback(
    (position: { lat: number; lon: number }) => {
      cameraRef.current?.flyTo({ center: [position.lon, position.lat], zoom: SHOW_STAND_ZOOM });
      setDetent('peek');
    },
    [cameraRef, setDetent],
  );
  return {
    showPosition,
    showStand: useCallback((stand: ClubStand) => showPosition(stand.position), [showPosition]),
    showHunter: useCallback((hunter: HunterOnMap) => showPosition(hunter.position), [showPosition]),
  };
}

/**
 * With no view asked for, the map opens where every map opens (the shared mapOpening, you first
 * as its reset goes): a fly to your first fix, the property or the zone saved last fitted to the
 * open map at once, or where the phone last was or its region. A better one arriving (the ground,
 * the fix, the saved zones loading) moves it there, and a new map size (a phone turned on its
 * side) fits it again, as the web's plan does; never when only the sheet moves, and never once
 * the hunter has moved the map by hand.
 */
function useOpening(props: {
  initialView: unknown;
  requestedFrame: Bounds | null | undefined;
  layout: MapScreenLayout;
  ground: Bounds | undefined;
  you: { lat: number; lon: number } | null;
  packs: readonly MapPack[];
  moveTo: (target: MapResetTarget | MapOpening, at?: { duration: number }) => void;
  onMoveStart: (event: MoveEvent) => void;
}) {
  const { moveTo, onMoveStart, requestedFrame } = props;
  const { size } = props.layout;
  const opensOn = useMapOpening({
    ground: props.ground,
    you: props.you,
    savedMaps: props.packs,
    first: 'you',
  });
  const opening = props.initialView ? null : opensOn;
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
    (event: MoveEvent) => {
      if (event.nativeEvent.userInteraction) movedByHand.current = true;
      onMoveStart(event);
    },
    [onMoveStart],
  );
  return { opensOn, onRegionWillChange };
}
