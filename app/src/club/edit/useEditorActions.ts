import type { LatLon } from '@huntclub/mesh';
import {
  checkProperty,
  checkStand,
  checkZone,
  closedForDone,
  isStandNameProblem,
  newStand,
  saveError,
  snapDrawAction,
  STAND_NOUN,
  suggestedPropertyName,
  suggestedZoneName,
  zonesOfProperty,
  zoneSnapTargets,
  type DrawAction,
  type StandMove,
} from '@huntclub/shared';
import { useState } from 'react';
import type { NativeSyntheticEvent } from 'react-native';

import { useClub } from '../ClubProvider';
import type { ClubPlan, PlanProperty, PlanZone } from '../store';
import { editCopy } from './copy';
import {
  dropOf,
  EDIT_NOUNS,
  propertyEdit,
  zoneEdit,
  type DeleteTarget,
  type Edit,
  type EditorState,
} from './editorState';
import type { EditorCamera } from './useEditorCamera';
import type { EditorDispatch } from './useEditorState';

/**
 * What the club map editor does: open an editor, draw and place, Done (checked by the shared
 * rules, as the club API checks them: what they refuse is never saved), Delete, and a stand
 * moved at rest (with Undo). Done (and a stand put down) saves on the phone at once and sends
 * when there is signal (edits.ts), so it all works offline, the same on iOS and Android.
 */
export function useEditorActions({
  clubId,
  clubName,
  plan,
  reloadPlan,
  state,
  dispatch,
  camera,
}: {
  clubId: string;
  clubName: string | undefined;
  plan: ClubPlan | null;
  reloadPlan: () => Promise<void>;
  state: EditorState;
  dispatch: EditorDispatch;
  camera: EditorCamera;
}) {
  const { saveProperty, saveStand, saveZone, deleteProperty, deleteStand, deleteZone } = useClub();
  const [busy, setBusy] = useState(false);
  const { edit } = state;

  /** A saved area's or property's editor fits its shape into the open map. */
  const begin = (next: Edit | null, fit?: { boundary: PlanZone['boundary'] }) => {
    dispatch({ type: 'begin', edit: next });
    if (fit) camera.fitShape(fit.boundary);
  };
  const editZone = (zone: PlanZone) => begin(zoneEdit(zone, ''), zone);
  const editProperty = (property?: PlanProperty, loaded = plan) =>
    begin(
      propertyEdit(property, suggestedPropertyName(clubName ?? '', loaded?.properties.length ?? 0)),
      property,
    );
  const fail = (error: string | null) => dispatch({ type: 'fail', error });
  /** A drawing step; a zone's added or moved corner snaps onto its neighbours and property line. */
  const draw = (action: DrawAction) => {
    const step =
      edit?.kind === 'zone' && plan
        ? snapDrawAction(action, zoneSnapTargets(plan.properties, plan.zones, edit.zoneId))
        : action;
    dispatch({ type: 'draw', step });
  };
  const placeStand = (at: LatLon) => dispatch({ type: 'placeStand', at });

  const finish = async (
    noun: string,
    save: () => Promise<void>,
    said: (noun: string) => string = editCopy.saved,
  ) => {
    setBusy(true);
    try {
      // Saved on this phone; it goes to the club in the background (a refusal: refusedHere).
      await save();
      dispatch({ type: 'saved', message: said(noun) });
      await reloadPlan();
    } catch (e) {
      fail(saveError(e, noun));
    } finally {
      setBusy(false);
    }
  };
  /**
   * Saves a stand put down somewhere new (or back, by Undo) through the same queued stand edit as
   * Done: on the phone at once, sent when there is signal. Undo is offered after a move.
   */
  const saveMove = async (move: StandMove, undoing: boolean) => {
    const saved = plan?.stands.find((s) => s.id === move.id);
    if (!saved) return;
    dispatch({ type: 'moveSaving', move });
    setBusy(true);
    try {
      const fields = { name: saved.name, type: saved.type, ...move.to };
      await saveStand(clubId, { standId: move.id, fields });
      const message = (undoing ? editCopy.undone : editCopy.moved)(move.name);
      dispatch({ type: 'moveSaved', message, undo: undoing ? null : move });
      await reloadPlan();
    } catch (e) {
      dispatch({ type: 'moveFailed', error: saveError(e, STAND_NOUN) });
    } finally {
      dispatch({ type: 'moveDone' });
      setBusy(false);
    }
  };
  /** A picked-up stand let go (at `to`, a tap on the map or Put at the cross): moved, its menu, or still in hand. */
  const letGo = (to: LatLon | null = null) => {
    if (!state.lift) return;
    const drop = dropOf(state.lift, to);
    dispatch({ type: 'dropped', drop });
    if (drop.kind === 'move') void saveMove(drop.move, false);
  };

  const saveEdit = (shown: Edit) => {
    // Done closes a shape of three or more corners itself (closedForDone), as on the web.
    const current: Edit =
      shown.kind === 'stand' ? shown : { ...shown, draw: closedForDone(shown.draw) };
    if (current.kind !== 'stand' && shown.kind !== 'stand' && current.draw !== shown.draw)
      dispatch({ type: 'draw', step: { type: 'close' } });
    if (current.kind === 'property') {
      // The shared property rules (its name, acres, line, the club's other properties and its
      // zones), as the club API checks them.
      const { propertyId } = current;
      const checked = checkProperty(
        current,
        plan?.properties.filter((p) => p.id !== propertyId) ?? [],
        propertyId ? zonesOfProperty(plan?.zones ?? [], plan?.properties ?? [], propertyId) : [],
      );
      if (typeof checked === 'string') return fail(checked);
      return void finish(EDIT_NOUNS.property, () =>
        saveProperty(clubId, { propertyId, fields: checked }),
      );
    }
    if (current.kind === 'zone') {
      // The shared zone rules first (its name, then its shape).
      const { zoneId } = current;
      const checked = checkZone(current.name, current.draw, {
        properties: plan?.properties ?? [],
        zones: plan?.zones ?? [],
        editingId: zoneId,
      });
      if (typeof checked === 'string') return fail(checked);
      return void finish(EDIT_NOUNS.zone, () => saveZone(clubId, { zoneId, fields: checked }));
    }
    // The shared stand schema first; a missing name shows under its field, raised.
    const checked = checkStand(current.draft);
    const unnamed = isStandNameProblem(checked);
    dispatch({ type: 'nameError', nameError: unnamed ? checked : null });
    if (typeof checked === 'string')
      return dispatch({ type: 'fail', error: unnamed ? null : checked, reveal: true });
    const fields = { name: checked.name, type: checked.type, lat: checked.lat, lon: checked.lon };
    return void finish(STAND_NOUN, () => saveStand(clubId, { standId: current.draft.id, fields }));
  };
  const removers = { stand: deleteStand, zone: deleteZone, property: deleteProperty };

  return {
    busy,
    begin,
    editZone,
    editProperty,
    openZone: (id: string) => {
      const zone = plan?.zones.find((a) => a.id === id);
      if (zone) editZone(zone);
    },
    openProperty: (id: string) => {
      const property = plan?.properties.find((p) => p.id === id);
      if (property) editProperty(property);
    },
    addStand: () => begin({ kind: 'stand', draft: newStand() }),
    addZone: () => begin(zoneEdit(undefined, suggestedZoneName(plan?.zones ?? []))),
    draw,
    placeStand,
    letGo,
    undo: (move: StandMove) => void saveMove(move, true),
    done: () => edit && saveEdit(edit),
    remove: (target: DeleteTarget) =>
      void finish(target.noun, () => removers[target.kind](clubId, target.id), editCopy.deleted),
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
