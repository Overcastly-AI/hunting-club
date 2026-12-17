import { joinMeta } from '@huntclub/design';
import {
  HARVEST_SEX_LABELS,
  NOTES_MAX,
  clubTimeZone,
  localTimeZone,
  SPECIES_MAX,
  formatClockTime,
  formatShortDate,
  notesSchema,
  speciesSchema,
  textProblem,
  type HarvestSex,
} from '@huntclub/shared';
import type { HarvestSharer, HarvestToShare, OpenCheckIn, Placement } from '@huntclub/core';
import { CheckInMode, type LatLon } from '@huntclub/mesh';

import { AUDIENCES, type Audience } from '../domain/audience';
import { placeLabel } from '../map/labels';
import { placeOf, type PlaceNames } from '../map/place';
import { type LocalHarvest, type NewHarvest, SHARE_TARGETS, type SharedWith } from './harvests';

/** Quick picks above the species field; any species can be typed. */
export const COMMON_SPECIES = ['Deer', 'Turkey', 'Elk', 'Bear', 'Hog'] as const;

export const SHARE_LABELS: Record<SharedWith, string> = {
  none: 'Private',
  party: 'Party',
  club: 'Club',
};

/**
 * The time zone a harvest's day and time are told in: a harvest shared with the club in the club's
 * (clubTimeZone, as the web's Harvests page counts its day and season), else this phone's. `club`
 * is the club it went to as saved on this phone: none (a party's or a free hunter's) is this
 * phone's zone too.
 */
export const harvestTimeZone = (
  h: Pick<LocalHarvest, 'sharedWith'>,
  club: { timeZone?: string | undefined } | null | undefined,
): string => clubTimeZone(h.sharedWith === 'club' ? club : null);

/**
 * One line about a harvest: "Deer · Male · Creek Stand · Nov 30, 6:52 AM", its day and time in
 * `timeZone` (harvestTimeZone), else in this phone's.
 */
export function harvestSummary(h: LocalHarvest, timeZone = localTimeZone()): string {
  const when = new Date(h.harvestedAt);
  return joinMeta([
    h.species,
    HARVEST_SEX_LABELS[h.sex],
    h.placeLabel,
    `${formatShortDate(when, timeZone)}, ${formatClockTime(when, timeZone)}`,
  ]);
}

/** "your party" or "your club": where a share goes, in a sentence. */
export const yourAudience = (target: Audience) => `your ${SHARE_LABELS[target].toLowerCase()}`;

/**
 * Who a harvest can be shared with now: the party while there is one, and the club while the
 * radio hunts with a club, whatever its plan (the mesh is never paywalled: only the copy for the
 * club's website waits for the plan, ClubState.uploadHarvest). Neither: it can only stay private.
 */
export function shareTargets({
  audience,
  hasParty,
}: {
  audience: Audience;
  hasParty: boolean;
}): readonly Audience[] {
  return AUDIENCES.filter((t) => (t === 'party' ? hasParty : audience === 'club'));
}

/** The Log a harvest sheet's choices: Private always, then who it can be shared with. */
export function shareChoices(targets: readonly Audience[]): readonly SharedWith[] {
  return SHARE_TARGETS.filter((t) => t === 'none' || targets.includes(t));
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

/** What logging reads from the radio, when there is one (HarvestRadio). */
export type HarvestLogRadio = {
  /** Keeps its property and zone as they are now (a later share sends those). */
  sharer?: Pick<HarvestSharer, 'whereToKeep'>;
  /** The club's stand and zone names, for where it was in words. */
  names?: PlaceNames;
  /** The freshest local fix (the one a zone-only check-in's zone comes from). */
  here?: () => LatLon | undefined;
};

/** Modes whose check-in pin is only where the hunter was then: the animal is where they are now. */
const PIN_FROM_FIX: ReadonlySet<CheckInMode> = new Set([CheckInMode.Moving, CheckInMode.Zone]);

/** Where it was taken: a stand's or spot's pin, else (on the move, in a zone) the freshest fix. */
function pinOf(placement: Placement, here: HarvestLogRadio['here']): LatLon | undefined {
  return (PIN_FROM_FIX.has(placement.mode) ? here?.() : undefined) ?? placement.pin;
}

/**
 * The record to save: where comes from the open check-in, if any (named with the club's names),
 * and with the radio's `sharer` its property and zone are kept as they are now (a later share
 * sends those). Saved private; sharing marks it after it's sent.
 */
export function harvestFromDraft(
  draft: HarvestDraft,
  checkIn: OpenCheckIn | null,
  now: number,
  radio: HarvestLogRadio = {},
): NewHarvest {
  const placement = checkIn?.placement;
  const notes = draft.notes.trim();
  const pin = placement && pinOf(placement, radio.here);
  const harvest: NewHarvest = {
    species: draft.species.trim(),
    sex: draft.sex,
    ...(notes ? { notes } : {}),
    ...(placement
      ? {
          placeMode: placement.mode,
          placeLabel: placeLabel(placeOf(placement, radio.names)),
          ...(pin ? { pin } : {}),
          ...('standId' in placement && placement.standId
            ? { standMeshId: placement.standId }
            : {}),
          ...('zoneId' in placement && placement.zoneId ? { zoneMeshId: placement.zoneId } : {}),
        }
      : {}),
    sharedWith: 'none',
    harvestedAt: now,
  };
  const where = radio.sharer?.whereToKeep(harvestToShare(harvest));
  return where ? { ...harvest, where } : harvest;
}

/** What goes over the mesh when a harvest is shared (core trims the note to fit). */
export function harvestToShare(
  h: NewHarvest & Pick<LocalHarvest, 'shareMessageId'>,
): HarvestToShare {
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
    ...(h.shareMessageId !== undefined ? { messageId: h.shareMessageId } : {}),
  };
}
