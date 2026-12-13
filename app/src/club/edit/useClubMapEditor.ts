import type { CameraRef } from '@maplibre/maplibre-react-native';
import { useRef } from 'react';

import { useReduceMotion } from '../../hooks/useReduceMotion';
import { useClub } from '../ClubProvider';
import { adminToolsOpen } from '../entitlement';
import type { ClubPlan } from '../store';
import type { EditorOpening } from './editorState';
import { type EditorActions, useEditorActions } from './useEditorActions';
import { useEditorCamera } from './useEditorCamera';
import { type EditorLayers, useEditorLayers } from './useEditorLayers';
import { type EditorLayout, useEditorLayout } from './useEditorLayout';
import { useClubPlan, usePlanFollows } from './useEditorPlan';
import { type EditorDispatch, useEditorState } from './useEditorState';
import { useFindLand } from './useFindLand';

/** Everything the club map editor draws from (ClubMapEditor). */
export type ClubMapEditorModel = ReturnType<typeof useClubMapEditor>;

/** The club map editor's club, plan, state, map layers, layout, camera and actions. */
export function useClubMapEditor({
  clubId,
  now,
  opening,
}: {
  clubId: string;
  now: () => number;
  opening: EditorOpening | undefined;
}) {
  const reduceMotion = useReduceMotion();
  const club = useClub().clubs.find((c) => c.id === clubId);
  const canEdit = !!club && adminToolsOpen(club, now());
  const [state, dispatch] = useEditorState();
  const { plan, setPlan, reloadPlan } = useClubPlan(clubId);
  const layers = useEditorLayers(clubId);
  const layout = useEditorLayout(state.detent);
  const { cameraRef, camera } = useCamera(plan, state.edit !== null, layout, layers);
  const findLand = useFindLand(state, dispatch, plan, camera, cameraRef);
  const clubName = club?.name;
  const actions = useEditorActions({ clubId, clubName, plan, reloadPlan, state, dispatch, camera });
  // Once the plan is here, opens on what `opening` names, through the menu's own steps.
  usePlanFollows({
    clubId,
    canEdit,
    opening,
    setPlan,
    reloadPlan,
    dispatch,
    onLoaded: (on, loaded) => openOn(on, loaded, actions, dispatch),
  });
  return {
    clubName,
    canEdit,
    state,
    dispatch,
    plan,
    layers,
    layout,
    cameraRef,
    camera,
    findLand,
    actions,
    reduceMotion,
  };
}

/** The editor's camera, kept to the plan and the club's saved maps (its basemap packs first). */
function useCamera(
  plan: ClubPlan | null,
  editing: boolean,
  layout: EditorLayout,
  { basemapPacks, ownPacks }: EditorLayers,
) {
  const cameraRef = useRef<CameraRef>(null);
  const packs = basemapPacks.length ? basemapPacks : ownPacks;
  const camera = useEditorCamera({ cameraRef, plan, editing, layout, packs });
  return { cameraRef, camera };
}

/** Opens the editor on what `opening` names, once the plan has loaded. */
function openOn(
  on: EditorOpening,
  loaded: ClubPlan,
  actions: EditorActions,
  dispatch: EditorDispatch,
) {
  if (on.kind === 'property') {
    const named = loaded.properties.find((p) => p.name === on.name);
    actions.editProperty(named ?? loaded.properties[0], loaded);
  } else if (on.kind === 'stand') actions.addStand();
  else if (on.kind === 'search') dispatch({ type: 'overMap', overMap: 'search' });
  else {
    const zone = loaded.zones.find((a) => a.name === on.name);
    if (zone) actions.editZone(zone);
  }
}
