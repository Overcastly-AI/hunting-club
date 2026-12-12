import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

import { useClub } from '../ClubProvider';
import type { ClubPlan } from '../store';
import type { EditorOpening } from './editorState';
import type { EditorDispatch } from './useEditorState';

/** The club's plan as saved on this phone (its properties, zones and stands), and a reload. */
export function useClubPlan(clubId: string) {
  const { loadPlan } = useClub();
  const [plan, setPlan] = useState<ClubPlan | null>(null);
  const reloadPlan = useCallback(() => loadPlan(clubId).then(setPlan), [clubId, loadPlan]);
  return { plan, setPlan, reloadPlan };
}

/**
 * Keeps the editor's plan current: loaded once the editor may edit (then `onLoaded`, which opens
 * what the editor was asked to open on), and again after every sync in the background (an edit
 * sent or refused, another phone's edit), so what still waits and what the club has show as they
 * are now. A change the club refused after Done says so in its own note (RefusedEdits), raised
 * into view, instead of what the change said.
 */
export function usePlanFollows({
  clubId,
  canEdit,
  opening,
  setPlan,
  reloadPlan,
  onLoaded,
  dispatch,
}: {
  clubId: string;
  canEdit: boolean;
  opening: EditorOpening | undefined;
  setPlan: (plan: ClubPlan) => void;
  reloadPlan: () => Promise<void>;
  onLoaded: (opening: EditorOpening, plan: ClubPlan) => void;
  dispatch: EditorDispatch;
}) {
  const { clubs, refusedEdits, loadPlan } = useClub();
  const openOn = useEffectEvent(onLoaded);
  useEffect(() => {
    if (!canEdit) return;
    void loadPlan(clubId).then((loaded) => {
      setPlan(loaded);
      if (opening) openOn(opening, loaded);
    });
  }, [canEdit, clubId, loadPlan, opening, setPlan]);
  useEffect(() => {
    if (canEdit) void reloadPlan();
  }, [canEdit, clubs, reloadPlan]);
  const lastRefusal = Math.max(
    0,
    ...refusedEdits.filter((r) => r.clubId === clubId).map((r) => r.refusedAt),
  );
  const seenRefusal = useRef(lastRefusal);
  useEffect(() => {
    if (lastRefusal > seenRefusal.current) dispatch({ type: 'refused' });
    seenRefusal.current = lastRefusal;
  }, [lastRefusal, dispatch]);
}
