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

/**
 * The club map editor's camera. It opens where the shared mapOpening says (the club's ground;
 * else you, when location is already allowed and the phone has a fix; else where the phone last
 * was; else the zone saved here last; else the phone's region, where it asks the admin to find
 * their land). Find me (the reset) goes to the shared mapResetTarget.
 */
export function useEditorCamera({
  cameraRef,
  plan,
  editing,
  layout,
  packs,
}: {
  /** The editor map's camera, which this moves. */
  cameraRef: RefObject<CameraRef | null>;
  plan: ClubPlan | null;
  /** An editor is open: the map stays where the admin is drawing. */
  editing: boolean;
  layout: EditorLayout;
  /** The club's map packs this basemap draws: part of its ground. */
  packs: readonly LocalClubMapPack[];
}) {
  const [view, setView] = useState<CameraView | null>(null);
  // Where the camera fits next (a saved area's editor opening): moved once it is asked for.
  const [fit, setFit] = useState<{ bounds: Bounds; padding: MapInsets } | null>(null);
  useEffect(() => {
    if (fit) cameraRef.current?.fitBounds(fit.bounds, { padding: fit.padding });
  }, [fit, cameraRef]);

  const { position: you, accuracy, locate } = useYourLocation({ watchIfAllowed: true });
  const savedMaps = useSavedMaps();
  const ground = plan
    ? propertyBounds({
        properties: plan.properties,
        zones: plan.zones,
        packs,
        stands: plan.stands.map((s) => ({ position: { lat: s.lat, lon: s.lon } })),
      })
    : undefined;
  const target = mapResetTarget({ you, ground, savedMaps });
  // It opens on the club's ground, as the web admin's club map does.
  const opensOn = useMapOpening({ ground, you, savedMaps });
  const fitPadding = () => openMapPadding(layout.sheet, EDIT_PADDING, layout.safe);
  const stayPut = () =>
    view &&
    cameraRef.current?.easeTo({ center: [view.center.lon, view.center.lat], ...MAP_RESET_CAMERA });
  const moveTo = (to: MapResetTarget | MapOpening, at?: { duration: number }) =>
    moveCameraTo(cameraRef.current, to, fitPadding(), stayPut, at);
  // A better place arriving (the fix, the saved areas) moves the map there, until the admin moves
  // it by hand or opens an editor.
  const movedByHand = useRef(false);
  const targetKey = mapOpeningKey(opensOn);
  const openOnTarget = useEffectEvent(() => {
    if (!movedByHand.current && !editing && plan)
      moveTo(opensOn, opensOn.kind === 'you' ? undefined : { duration: 0 });
  });
  useEffect(() => {
    if (targetKey) openOnTarget();
  }, [targetKey]);
  const resetMap = async () => {
    moveTo(target);
    if (target.kind === 'you') return;
    const position = await locate();
    if (position) flyToPosition(cameraRef.current, position);
  };
  const findMeFound = useCallback(
    (at: LatLon) => flyToPosition(cameraRef.current, at),
    [cameraRef],
  );
  // Starting to draw or place with only the region to go on (no ground, no fix, no last place):
  // look for the admin once (explaining and asking the first time), so drawing starts near them,
  // not a few states out (owner, 2026-12-08). A fix that comes in late moves the map only if the
  // admin has not moved it by hand meanwhile.
  const lookedForYou = useRef(false);
  const lookForYouOnce = useEffectEvent(() => {
    if (lookedForYou.current || !asksToFindLand(opensOn)) return;
    lookedForYou.current = true;
    void locate().then((at) => at && !movedByHand.current && findMeFound(at));
  });
  useEffect(() => {
    if (editing) lookForYouOnce();
  }, [editing]);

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
    /** An editor opens at its peek, so a saved shape fits the open map above (or beside) it. */
    fitShape: (boundary: PlanZone['boundary']) =>
      setFit({
        bounds: polygonBounds(boundary),
        padding: openMapPadding(layout.peekLayout, EDIT_PADDING, layout.safe),
      }),
    onRegionDidChange: (event: NativeSyntheticEvent<ViewStateChangeEvent>) =>
      setView(cameraViewOf(event.nativeEvent)),
    onRegionWillChange: (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
      if (event.nativeEvent.userInteraction) movedByHand.current = true;
    },
  };
}

export type EditorCamera = ReturnType<typeof useEditorCamera>;
