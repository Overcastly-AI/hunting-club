import {
  NOTES_MAX,
  SPECIES_MAX,
  notesSchema,
  speciesSchema,
  textProblem,
  type HarvestSex,
} from '@huntclub/shared';
import type { HarvestSharer, HarvestToShare, OpenCheckIn } from '@huntclub/core';

import type { Audience } from '../domain/audience';
import { placeLabel } from '../map/labels';
import { placeOf } from '../map/place';
import { type NewHarvest, SHARE_TARGETS, type SharedWith } from './harvests';

/** Quick picks above the species field; any species can be typed. */
export const COMMON_SPECIES = ['Deer', 'Turkey', 'Elk', 'Bear', 'Hog'] as const;

export const SHARE_LABELS: Record<SharedWith, string> = {
  none: 'Private',
  party: 'Party',
  club: 'Club',
};

/** Private always; Party for everyone; Club only for club members. */
export function shareChoices(audience: Audience): readonly SharedWith[] {
  return audience === 'club' ? SHARE_TARGETS : SHARE_TARGETS.filter((t) => t !== 'club');
}

export type HarvestDraft = {
  species: string;
  sex: HarvestSex;
  notes: string;
  share: SharedWith;
  /** Under Zone only: this one share carries the stand or spot (Add exact spot). */
  addExactSpot: boolean;
};

export const EMPTY_DRAFT: HarvestDraft = {
  species: '',
  sex: 'unknown',
  notes: '',
  share: 'none',
  addExactSpot: false,
};

/** What's wrong with the draft (shared validation rules), or null when it can be saved. */
export function draftProblem(draft: HarvestDraft): string | null {
  const species = speciesSchema.safeParse(draft.species);
  if (!species.success) {
    return draft.species.trim()
      ? textProblem(species.error.issues, `Keep the species to ${SPECIES_MAX} characters`)
      : 'Pick or type a species';
  }
  const notes = notesSchema.safeParse(draft.notes);
  if (!notes.success)
    return textProblem(notes.error.issues, `Keep notes to ${NOTES_MAX} characters`);
  return null;
}

/**
 * The record to save: where comes from the open check-in, if any, and with the radio's `sharer`
 * its property and zone are kept as they are now (a later share sends those). Saved private;
 * sharing marks it after it's sent.
 */
export function harvestFromDraft(
  draft: HarvestDraft,
  checkIn: OpenCheckIn | null,
  now: number,
  sharer?: Pick<HarvestSharer, 'whereToKeep'>,
): NewHarvest {
  const placement = checkIn?.placement;
  const notes = draft.notes.trim();
  const harvest: NewHarvest = {
    species: draft.species.trim(),
    sex: draft.sex,
    ...(notes ? { notes } : {}),
    ...(placement
      ? {
          placeMode: placement.mode,
          placeLabel: placeLabel(placeOf(placement)),
          ...(placement.pin ? { pin: placement.pin } : {}),
          ...('standId' in placement && placement.standId
            ? { standMeshId: placement.standId }
            : {}),
          ...('zoneId' in placement && placement.zoneId ? { zoneMeshId: placement.zoneId } : {}),
        }
      : {}),
    sharedWith: 'none',
    harvestedAt: now,
  };
  const where = sharer?.whereToKeep(harvestToShare(harvest));
  return where ? { ...harvest, where } : harvest;
}

/** What goes over the mesh when a harvest is shared (core trims the note to fit). */
export function harvestToShare(h: NewHarvest): HarvestToShare {
  return {
    species: h.species,
    sex: h.sex,
    ...(h.notes ? { note: h.notes } : {}),
    placement: {
      ...(h.placeMode !== undefined ? { mode: h.placeMode } : {}),
      ...(h.standMeshId ? { standId: h.standMeshId } : {}),
      ...(h.zoneMeshId ? { zoneId: h.zoneMeshId } : {}),
      ...(h.pin ? { pin: h.pin } : {}),
    },
    ...(h.where ? { where: h.where } : {}),
  };
}
