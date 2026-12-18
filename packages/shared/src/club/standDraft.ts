// A stand as a club admin places and edits it, on the web admin and in the app: the draft, what
// the shared stand schema (StandCreateSchema) makes of it, and the plain words for what to fix or
// why the club API refused a save. Pure, so both editors share it and it is tested in Node.
import { ClubApiRequestError } from '../api/apiClient';
import { StandCreateSchema, type Stand, type StandCreate } from './club';
import type { StandType } from '../enums';
import { errorText, NO_CONNECTION } from '../copy/errorCopy';
import { TEXT_PROBLEMS, textProblem } from '../fields';
import { PLACE_NAME_MAX } from '../limits';

/** The stand as it is being edited: an existing one (with its id) or a new one. */
export interface StandDraft {
  id?: string;
  name: string;
  type: StandType;
  /** Where it is; a new stand has no place until the map is tapped or Put at the cross. */
  lat?: number;
  lon?: number;
}

/** A new stand, not placed yet: a tree stand, the commonest kind, until the admin says otherwise. */
export const newStand = (): StandDraft => ({ name: '', type: 'tree_stand' });

/** An existing stand, to edit. */
export const standDraft = (
  stand: Pick<Stand, 'id' | 'name' | 'type' | 'lat' | 'lon'>,
): StandDraft => ({
  id: stand.id,
  name: stand.name,
  type: stand.type,
  lat: stand.lat,
  lon: stand.lon,
});

/** The draft has a place on the map. */
export const isPlaced = (draft: StandDraft): draft is StandDraft & { lat: number; lon: number } =>
  draft.lat !== undefined && draft.lon !== undefined;

/** What the editors and their messages call a stand ("Stand saved"). */
export const STAND_NOUN = 'stand';

/** Where Put at the cross is: its tool's name. */
export const PUT_AT_CROSS = 'Put at the cross';

/** The draw bar's next step while a stand is placed: where it goes, then how to move it. */
export const STAND_PLACE_STEP = {
  unplaced: 'Tap the map where it is',
  placed: 'Drag it to move it',
} as const;

/** The words for a stand the shared schema refuses, by field. */
export const STAND_PROBLEMS = {
  name: `Enter the stand name, up to ${PLACE_NAME_MAX} characters.`,
  place: `Tap the map where the stand is, or use ${PUT_AT_CROSS}.`,
} as const;

/** What the shared stand schema makes of the draft: the stand to send, or what to fix. */
export function checkStand(draft: StandDraft): StandCreate | string {
  if (!isPlaced(draft)) return STAND_PROBLEMS.place;
  const result = StandCreateSchema.safeParse({
    name: draft.name,
    type: draft.type,
    lat: draft.lat,
    lon: draft.lon,
  });
  if (result.success) return result.data;
  const nameIssues = result.error.issues.filter((i) => i.path[0] === 'name');
  return nameIssues.length ? textProblem(nameIssues, STAND_PROBLEMS.name) : STAND_PROBLEMS.place;
}

/** Whether checkStand refused the stand's name (the editors show it under the name field). */
export const isStandNameProblem = (checked: StandCreate | string): checked is string =>
  checked === STAND_PROBLEMS.name || checked === TEXT_PROBLEMS.singleLine;

/** The stand's spoken name while it is placed: its name, or "New stand" before it has one. */
export const standDraftName = (draft: StandDraft) => draft.name.trim() || 'New stand';

/** The editing pill's one line for a stand. */
export const standEditTitle = (draft: StandDraft) =>
  draft.id ? 'Moving the stand' : 'Placing a stand';

/** Why the club refused the hunter's own change: they are not (or no longer) an active member. */
const MEMBERSHIP_NOT_ACTIVE = 'Your club membership is not active.';

/** Said when a save of the `noun` failed for no reason the club API names. */
const saveFailed = (noun: string) => errorText(`Could not save the ${noun}.`);

/** Plain words for the club API's refusals of a save (of a shape, a stand or a deletion). */
export function saveError(error: unknown, noun: string): string {
  return error instanceof ClubApiRequestError ? refusalWords(error, noun) : saveFailed(noun);
}

/**
 * Why the club API refused a change to the `noun`, in plain words, from its error code only: its
 * message is the service's own text, never shown (errorCopy). A refusal states the club's rule,
 * which is itself what to do; anything else says what happened, then what to do. The editors'
 * save errors and the app's note on a queued edit the club refused
 * (club/refusals.ts) both say it this way. `own`: a change to the hunter's own member
 * profile (their name), which any active member may make, so a refusal means the membership.
 */
export function refusalWords(
  refusal: Pick<ClubApiRequestError, 'code'>,
  noun: string,
  own = false,
): string {
  switch (refusal.code) {
    case 'invalid':
      return errorText(`The club service didn't accept the ${noun}.`, 'Check it and try again.');
    case 'forbidden':
      return own ? MEMBERSHIP_NOT_ACTIVE : `Only club admins can change the ${noun}.`;
    case 'no_club_access':
      return MEMBERSHIP_NOT_ACTIVE;
    case 'club_inactive':
      return 'Club features are paused until the club renews.';
    case 'not_found':
      return own ? MEMBERSHIP_NOT_ACTIVE : `The ${noun} is no longer on the club map.`;
    case 'conflict':
      return 'It conflicts with what the club already has.';
    case 'map_changed':
      return 'The club map changed meanwhile. Try again.';
    case 'changed':
      return `The ${noun} changed meanwhile. Try again.`;
    case 'network':
      return NO_CONNECTION;
  }
  return saveFailed(noun);
}
