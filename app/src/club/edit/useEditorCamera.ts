import { EDIT_PADDING, type MapInsets } from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import {
  asksToFindLand,
  MAP_RESET_CAMERA,
  mapOpeningKey,
  mapResetTarget,
  polygonBounds,
  type Bounds,
  type MapOpening,
  type MapResetTarget,
} from '@huntclub/shared';
import type { CameraRef, ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import type { NativeSyntheticEvent } from 'react-native';

import { propertyBounds } from '../../map/clubGround';
import { cameraViewOf, groundPoint, type CameraView } from '../../map/geo';
import { flyToPosition, moveCameraTo } from '../../map/resetCamera';
import { useMapOpening } from '../../map/useMapOpening';
import { useSavedMaps } from '../../map/useMapPacks';
import { useYourLocation } from '../../map/useYourLocation';
import type { LocalClubMapPack } from '../mapPacks';
import type { ClubPlan, PlanZone } from '../store';
import { openMapPadding } from './ShapeTools';
import type { EditorLayout } from './useEditorLayout';
import type { MapFrame } from './useMapDrag';

/** What the club map editor's camera works from (useEditorCamera). */
interface EditorCameraInput {
  /** The editor map's camera, which this moves. */
  cameraRef: RefObject<CameraRef | null>;
  plan: ClubPlan | null;
  /** An editor is open: the map stays where the admin is drawing. */
  editing: boolean;
  layout: EditorLayout;
  /** The club's map packs this basemap draws: part of its ground. */
  packs: readonly LocalClubMapPack[];
}

/**
 * The club map editor's camera. It opens where the shared mapOpening says (the club's ground;
 * else you, when location is already allowed and the phone has a fix; else where the phone last
 * was; else the zone saved here last; else the phone's region, where it asks the admin to find
 * their land). Find me (the reset) goes to the shared mapResetTarget.
 */
export function useEditorCamera(input: EditorCameraInput) {
  const { cameraRef, plan, editing, layout } = input;
  const [view, setView] = useState<CameraView | null>(null);
  const fitShape = useFitShape(cameraRef, layout);
  const { position: you, accuracy, locate } = useYourLocation({ watchIfAllowed: true });
  const savedMaps = useSavedMaps();
  const ground = plan ? groundOf(plan, input.packs) : undefined;
  const target = mapResetTarget({ you, ground, savedMaps });
  // It opens on the club's ground, as the web admin's club map does.
  const opensOn = useMapOpening({ ground, you, savedMaps });
  const fitPadding = () => openMapPadding(layout.sheet, EDIT_PADDING, layout.safe);
  const moveTo = useMoveTo(cameraRef, view, fitPadding);
  const movedByHand = useRef(false);
  useOpenOnTarget(input, opensOn, moveTo, movedByHand);
  const resetMap = () => resetTo(target, moveTo, locate, cameraRef);
  const findMeFound = useCallback(
    (at: LatLon) => flyToPosition(cameraRef.current, at),
    [cameraRef],
  );
  useLookForYouOnce({ editing, opensOn, locate, movedByHand, findMeFound });
  const frame: MapFrame | null = view ? { view, size: layout.size } : null;
  return {
    view,
    frame,
    /** The ground under the open map's cross, once the map has a view. */
    atCross: frame ? groundPoint(layout.cross, frame.view, frame.size) : null,
    ground,
    opensOn,
    fitPadding,
    resetMap,
    findMeFound,
    you,
    accuracy,
    locate,
    savedMaps,
    /** Fit property: the club's ground in the open map. */
    fitGround: ground
      ? () => cameraRef.current?.fitBounds(ground, { padding: fitPadding() })
      : undefined,
    fitShape,
    onRegionDidChange: (event: NativeSyntheticEvent<ViewStateChangeEvent>) =>
      setView(cameraViewOf(event.nativeEvent)),
    onRegionWillChange: (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
      if (event.nativeEvent.userInteraction) movedByHand.current = true;
    },
  };
}

/** Moves the camera to a place, fitted to the open map; where it is already, north up and flat. */
function useMoveTo(
  cameraRef: EditorCameraInput['cameraRef'],
  view: CameraView | null,
  fitPadding: () => MapInsets,
) {
  const stayPut = () =>
    view &&
    cameraRef.current?.easeTo({ center: [view.center.lon, view.center.lat], ...MAP_RESET_CAMERA });
  return (to: MapResetTarget | MapOpening, at?: { duration: number }) =>
    moveCameraTo(cameraRef.current, to, fitPadding(), stayPut, at);
}

/** Find me: to the reset target at once; with no fix yet, it looks for you and flies there. */
async function resetTo(
  target: MapResetTarget,
  moveTo: (to: MapResetTarget) => void,
  locate: () => Promise<LatLon | null>,
  cameraRef: EditorCameraInput['cameraRef'],
) {
  moveTo(target);
  if (target.kind === 'you') return;
  const position = await locate();
  if (position) flyToPosition(cameraRef.current, position);
}

/** The club's ground: its properties, zones, map packs and stands. */
function groundOf(plan: ClubPlan, packs: readonly LocalClubMapPack[]) {
  return propertyBounds({
    properties: plan.properties,
    zones: plan.zones,
    packs,
    stands: plan.stands.map((s) => ({ position: { lat: s.lat, lon: s.lon } })),
  });
}

/** An editor opens at its peek, so a saved shape fits the open map above (or beside) it. */
function useFitShape(cameraRef: EditorCameraInput['cameraRef'], layout: EditorLayout) {
  // Where the camera fits next (a saved area's editor opening): moved once it is asked for.
  const [fit, setFit] = useState<{ bounds: Bounds; padding: MapInsets } | null>(null);
  useEffect(() => {
    if (fit) cameraRef.current?.fitBounds(fit.bounds, { padding: fit.padding });
  }, [fit, cameraRef]);
  return (boundary: PlanZone['boundary']) =>
    setFit({
      bounds: polygonBounds(boundary),
      padding: openMapPadding(layout.peekLayout, EDIT_PADDING, layout.safe),
    });
}

/**
 * A better place arriving (the fix, the saved areas) moves the map there, until the admin moves
 * it by hand or opens an editor.
 */
function useOpenOnTarget(
  { editing, plan }: EditorCameraInput,
  opensOn: MapOpening,
  moveTo: (to: MapOpening, at?: { duration: number }) => void,
  movedByHand: RefObject<boolean>,
) {
  const targetKey = mapOpeningKey(opensOn);
  const openOnTarget = useEffectEvent(() => {
    if (!movedByHand.current && !editing && plan)
      moveTo(opensOn, opensOn.kind === 'you' ? undefined : { duration: 0 });
  });
  useEffect(() => {
    if (targetKey) openOnTarget();
  }, [targetKey]);
}

/**
 * Starting to draw or place with only the region to go on (no ground, no fix, no last place):
 * look for the admin once (explaining and asking the first time), so drawing starts near them,
 * not a few states out (owner, 2026-12-08). A fix that comes in late moves the map only if the
 * admin has not moved it by hand meanwhile.
 */
function useLookForYouOnce({
  editing,
  opensOn,
  locate,
  movedByHand,
  findMeFound,
}: {
  editing: boolean;
  opensOn: MapOpening;
  locate: () => Promise<LatLon | null>;
  movedByHand: RefObject<boolean>;
  findMeFound: (at: LatLon) => void;
}) {
  const lookedForYou = useRef(false);
  const lookForYouOnce = useEffectEvent(() => {
    if (lookedForYou.current || !asksToFindLand(opensOn)) return;
    lookedForYou.current = true;
    void locate().then((at) => at && !movedByHand.current && findMeFound(at));
  });
  useEffect(() => {
    if (editing) lookForYouOnce();
  }, [editing]);
}

export type EditorCamera = ReturnType<typeof useEditorCamera>;
