import type { OpenCheckIn } from '@huntclub/core';
import { useRef, useState } from 'react';

import { useClubOrNull } from '../club/ClubProvider';
import { recordCaught } from '../crash/recordCaught';
import type { SqlDatabase } from '../db/types';
import { useAppDatabase } from '../db/useAppDatabase';
import type { Audience } from '../domain/audience';
import { EMPTY_DRAFT, harvestFromDraft, yourAudience, type HarvestDraft } from './form';
import {
  CLUB_GETS_IT_ONLINE,
  shareHarvest,
  type HarvestClub,
  type HarvestRadio,
} from './HarvestRadio';
import { insertHarvest, type LocalHarvest, type SharedWith } from './harvests';
import { harvestsChanged } from './useHarvests';

/** What Save says, as it goes: saved first, then where the share went. */
export const SAVE_COPY = {
  private: 'Saved on this phone. Only you can see it.',
  sharing: (target: Audience) => `Saved. Sharing with ${yourAudience(target)}…`,
  shared: (target: Audience) => `Saved and shared with ${yourAudience(target)}.`,
  clubOnline: `Saved. ${CLUB_GETS_IT_ONLINE}`,
  notShared: 'Saved. Sharing didn’t go out; try again from My harvests.',
  notSaved: 'Not saved. Try again.',
} as const;

/** The line under Save; `problem` when it did not save (not a success). */
export type SaveStatus = { text: string; problem?: true };

type Form = {
  draft: HarvestDraft;
  setDraft: (draft: HarvestDraft) => void;
  checkIn: OpenCheckIn | null;
  radio: HarvestRadio | null;
  /** Who it goes to (Private: no one). */
  share: SharedWith;
  /** The draft can't be saved (draftProblem). */
  problem: string | null;
};

/** Keeps the harvest on this phone, private: its record, with its id. */
async function keep(db: SqlDatabase, form: Form): Promise<LocalHarvest> {
  const now = Date.now();
  // Its zone and pin are kept now: a share from My harvests later sends where it was taken.
  const harvest = harvestFromDraft(form.draft, form.checkIn, now, form.radio ?? undefined);
  return { ...harvest, id: await insertHarvest(db, harvest, now) };
}

/** Shares the saved harvest and says where it went. */
async function shareSaved(
  db: SqlDatabase,
  radio: HarvestRadio,
  harvest: LocalHarvest,
  target: Audience,
  options: { addExactSpot: boolean; club: HarvestClub },
): Promise<SaveStatus> {
  try {
    const { overRadio, toClub } = await shareHarvest(radio, db, harvest, target, options);
    if (overRadio) return { text: SAVE_COPY.shared(target) };
    return { text: toClub ? SAVE_COPY.clubOnline : SAVE_COPY.notShared };
  } catch (error) {
    recordCaught(error);
    return { text: SAVE_COPY.notShared };
  } finally {
    harvestsChanged();
  }
}

/**
 * Save on Log a harvest: once per tap (a second tap while saving does nothing). It says "Saved"
 * and clears the form as soon as the harvest is on this phone, then says where the share went.
 */
export function useSaveHarvest(form: Form) {
  const db = useAppDatabase();
  const club = useClubOrNull();
  const [status, setStatus] = useState<SaveStatus | null>(null);
  const [busy, setBusy] = useState(false);
  // Guards a second tap that lands before the re-render that disables the button.
  const saving = useRef(false);

  const save = async () => {
    if (form.problem || saving.current) return;
    saving.current = true;
    setBusy(true);
    const { share, radio, draft } = form;
    let harvest: LocalHarvest;
    try {
      harvest = await keep(db, form);
    } catch (error) {
      recordCaught(error);
      setStatus({ text: SAVE_COPY.notSaved, problem: true });
      return;
    } finally {
      saving.current = false;
      setBusy(false);
    }
    harvestsChanged();
    form.setDraft(EMPTY_DRAFT);
    if (share === 'none' || !radio) return setStatus({ text: SAVE_COPY.private });
    setStatus({ text: SAVE_COPY.sharing(share) });
    setStatus(
      await shareSaved(db, radio, harvest, share, { addExactSpot: draft.addExactSpot, club }),
    );
  };
  return { status, busy, save };
}
