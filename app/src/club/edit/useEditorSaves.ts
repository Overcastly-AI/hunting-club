import {
  checkProperty,
  checkStand,
  checkZone,
  closedForDone,
  isStandNameProblem,
  saveError,
  STAND_NOUN,
  zonesOfProperty,
  type StandMove,
} from '@huntclub/shared';
import { useState } from 'react';

import { useClub } from '../ClubProvider';
import type { ClubPlan } from '../store';
import { editCopy } from './copy';
import { type Edit } from './editorState';
import { EDIT_NOUNS, type DeleteTarget } from './deleteTarget';
import type { EditorDispatch } from './useEditorState';

/** What the editor's saves need: the club, its plan, and the editor's state to report into. */
interface SaveContext {
  clubId: string;
  plan: ClubPlan | null;
  reloadPlan: () => Promise<void>;
  dispatch: EditorDispatch;
}

type Finish = (
  noun: string,
  save: () => Promise<void>,
  said?: (noun: string) => string,
) => Promise<void>;

type ClubSaves = Pick<ReturnType<typeof useClub>, 'saveProperty' | 'saveStand' | 'saveZone'>;

/**
 * The editor's saves: Done, Delete and a stand moved at rest (or back, by Undo). Each saves on
 * the phone at once and sends when there is signal (edits.ts), so it all works offline.
 */
export function useEditorSaves({ clubId, plan, reloadPlan, dispatch }: SaveContext) {
  const club = useClub();
  const [busy, setBusy] = useState(false);

  const finish: Finish = async (noun, save, said = editCopy.saved) => {
    setBusy(true);
    try {
      // Saved on this phone; it goes to the club in the background (a refusal: refusedHere).
      await save();
      dispatch({ type: 'saved', message: said(noun) });
      await reloadPlan();
    } catch (e) {
      dispatch({ type: 'fail', error: saveError(e, noun) });
    } finally {
      setBusy(false);
    }
  };
  // A stand put down somewhere new (or back, by Undo) goes through the same queued stand edit as
  // Done. Undo is offered after a move.
  const saveMove = async (move: StandMove, undoing: boolean) => {
    const saved = plan?.stands.find((s) => s.id === move.id);
    if (!saved) return;
    dispatch({ type: 'moveSaving', move });
    setBusy(true);
    try {
      const fields = { name: saved.name, type: saved.type, ...move.to };
      await club.saveStand(clubId, { standId: move.id, fields });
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

  return {
    busy,
    saveMove,
    saveEdit: (shown: Edit) => saveEdit(shown, { clubId, plan, dispatch }, club, finish),
    remove: (target: DeleteTarget) =>
      void finish(target.noun, () => removerOf(club, target)(clubId, target.id), editCopy.deleted),
  };
}

/** The club call that deletes a stand, zone or property. */
function removerOf(club: ReturnType<typeof useClub>, target: DeleteTarget) {
  return { stand: club.deleteStand, zone: club.deleteZone, property: club.deleteProperty }[
    target.kind
  ];
}

/** Done: the edit checked by the shared rules, as the club API checks them, then saved. */
function saveEdit(
  shown: Edit,
  { clubId, plan, dispatch }: Omit<SaveContext, 'reloadPlan'>,
  club: ClubSaves,
  finish: Finish,
) {
  const fail = (error: string | null) => dispatch({ type: 'fail', error });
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
      club.saveProperty(clubId, { propertyId, fields: checked }),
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
    return void finish(EDIT_NOUNS.zone, () => club.saveZone(clubId, { zoneId, fields: checked }));
  }
  // The shared stand schema first; a missing name shows under its field, raised.
  const checked = checkStand(current.draft);
  const unnamed = isStandNameProblem(checked);
  dispatch({ type: 'nameError', nameError: unnamed ? checked : null });
  if (typeof checked === 'string')
    return dispatch({ type: 'fail', error: unnamed ? null : checked, reveal: true });
  const fields = { name: checked.name, type: checked.type, lat: checked.lat, lon: checked.lon };
  return void finish(STAND_NOUN, () =>
    club.saveStand(clubId, { standId: current.draft.id, fields }),
  );
}
