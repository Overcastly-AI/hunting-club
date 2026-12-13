import type { LatLon } from '@huntclub/mesh';
import { snapDrawAction, zoneSnapTargets, type DrawAction, type StandMove } from '@huntclub/shared';
import type { NativeSyntheticEvent } from 'react-native';

import type { ClubPlan } from '../store';
import { dropOf, type EditorState } from './editorState';
import type { EditorCamera } from './useEditorCamera';
import { useEditorOpeners } from './useEditorOpeners';
import { useEditorSaves } from './useEditorSaves';
import type { EditorDispatch } from './useEditorState';

/** What the club map editor's actions work on. */
interface EditorActionsInput {
  clubId: string;
  clubName: string | undefined;
  plan: ClubPlan | null;
  reloadPlan: () => Promise<void>;
  state: EditorState;
  dispatch: EditorDispatch;
  camera: EditorCamera;
}

/**
 * What the club map editor does: open an editor, draw and place, Done (checked by the shared
 * rules, as the club API checks them: what they refuse is never saved), Delete, and a stand
 * moved at rest (with Undo). Done (and a stand put down) saves on the phone at once and sends
 * when there is signal (edits.ts), so it all works offline, the same on iOS and Android.
 */
export function useEditorActions(input: EditorActionsInput) {
  const { plan, state, dispatch } = input;
  const { busy, saveMove, saveEdit, remove } = useEditorSaves(input);
  const openers = useEditorOpeners(input);
  const { edit } = state;

  /** A drawing step; a zone's added or moved corner snaps onto its neighbours and property line. */
  const draw = (action: DrawAction) => {
    const step =
      edit?.kind === 'zone' && plan
        ? snapDrawAction(action, zoneSnapTargets(plan.properties, plan.zones, edit.zoneId))
        : action;
    dispatch({ type: 'draw', step });
  };
  const placeStand = (at: LatLon) => dispatch({ type: 'placeStand', at });

  /** A picked-up stand let go (at `to`, a tap on the map or Put at the cross): moved, its menu, or still in hand. */
  const letGo = (to: LatLon | null = null) => {
    if (!state.lift) return;
    const drop = dropOf(state.lift, to);
    dispatch({ type: 'dropped', drop });
    if (drop.kind === 'move') void saveMove(drop.move, false);
  };

  return {
    busy,
    ...openers,
    draw,
    placeStand,
    letGo,
    undo: (move: StandMove) => void saveMove(move, true),
    done: () => edit && saveEdit(edit),
    remove,
    onMapPress: (event: NativeSyntheticEvent<{ lngLat: [number, number] }>) => {
      const [lon, lat] = event.nativeEvent.lngLat;
      if (state.lift?.via === 'move') letGo({ lat, lon });
      else if (state.menuId) dispatch({ type: 'closeMenu' });
      else if (edit?.kind === 'stand') placeStand({ lat, lon });
      else if (edit)
        draw(edit.draw.closed ? { type: 'select', index: null } : { type: 'add', at: [lon, lat] });
    },
  };
}

export type EditorActions = ReturnType<typeof useEditorActions>;
