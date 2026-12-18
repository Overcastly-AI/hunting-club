// The club switcher and Create another club (job A19), shared by the web admin's switcher and the
// app's Club tab: the words, and the one check of the create form (ClubCreateRequestSchema), so
// both say and refuse the same things. The 3-club limit is CLUBS_PER_USER_MAX.
import { ClubCreateRequestSchema, type ClubCreateRequest } from '../api/api';
import { ClubApiRequestError } from '../api/apiClient';
import { deviceTimeZone, isTimeZone } from '../clock';
import { CLUB_DETAILS_PROBLEMS, CLUB_SETTINGS } from './clubSettings';
import { errorText, NO_CONNECTION } from '../copy/errorCopy';
import { textProblem } from '../fields';
import { CLUBS_PER_USER_MAX } from '../limits';
import { DISPLAY_NAME_PROBLEMS, INITIALS_PROBLEM } from '../names';

/** Create club refused: this account already created the most clubs one may (club_limit). */
export const CLUB_LIMIT_REACHED = `You have already created ${CLUBS_PER_USER_MAX} clubs, the most one account can.`;

export const CLUB_SWITCHER = {
  /** The switcher's spoken name before the current club ("Switch club: Oak Ridge Hunt Club"). */
  label: 'Switch club',
  /** Over the list of the account's clubs. */
  clubs: 'Your clubs',
  /** Said, for screen readers, after the club shown now. */
  current: 'current club',
  createAnother: CLUB_SETTINGS.createAnother,
  /** In place of Create another club once the account made CLUBS_PER_USER_MAX of its clubs. */
  limitReached: CLUB_LIMIT_REACHED,
  /** A switch that did not go through (the club shown stays): a danger toast. */
  failed: errorText('Could not switch clubs.'),
} as const;

/** The create form's words (the web's My club form, the app's Create another club sheet). */
export const CREATE_CLUB = {
  /** My club's heading before there is a club, and the form's button. */
  action: 'Create club',
  busy: 'Creating club…',
  description: 'Start a club to share stands, zones and the club radio with your members.',
  clubName: CLUB_SETTINGS.details.name,
  yourName: 'Your name',
  yourInitials: 'Your initials',
  cancel: 'Cancel',
  failed: errorText('Could not create the club.'),
  /** After the form: where the club's plan starts (`where`: the web's page, or the app's way there). */
  next: (where: string) => `Next, start the club plan on ${where}.`,
} as const;

/** The form as typed. */
export interface ClubCreateDraft {
  name: string;
  displayName: string;
  initials: string;
}

/** A create form field, by the request schema's path. */
export type ClubCreateField = 'club.name' | 'admin.displayName' | 'admin.initials';

/** Each field's words when refused (the shared name rules say which part first). */
const CREATE_PROBLEMS: Record<ClubCreateField, string> = {
  'club.name': CLUB_DETAILS_PROBLEMS.name,
  'admin.displayName': DISPLAY_NAME_PROBLEMS.empty,
  'admin.initials': INITIALS_PROBLEM,
};

/** The creating admin's device zone, the new club's until an admin changes it (Club settings). */
function creatorTimeZone(): { timeZone?: string } {
  const zone = deviceTimeZone();
  return zone && isTimeZone(zone) ? { timeZone: zone } : {};
}

/**
 * The form checked by the request schema (the server checks the same): the request to send, or
 * what each refused field says, in the form's order.
 */
export function checkClubCreate(
  draft: ClubCreateDraft,
):
  | { ok: true; request: ClubCreateRequest }
  | { ok: false; problems: Partial<Record<ClubCreateField, string>> } {
  const parsed = ClubCreateRequestSchema.safeParse({
    club: { name: draft.name, ...creatorTimeZone() },
    admin: { displayName: draft.displayName, initials: draft.initials },
  });
  if (parsed.success) return { ok: true, request: parsed.data };
  const problems: Partial<Record<ClubCreateField, string>> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path.join('.') as ClubCreateField;
    if (!(field in CREATE_PROBLEMS)) continue;
    // The name rules say which part they refuse (blank, too long, a character, a line break).
    problems[field] ??=
      field === 'admin.displayName' ? issue.message : textProblem([issue], CREATE_PROBLEMS[field]);
  }
  return { ok: false, problems };
}

/** Why a club was not created, in the form's words: no signal, the club limit, or try again. */
export function createClubProblem(error: unknown): string {
  if (!(error instanceof ClubApiRequestError)) return CREATE_CLUB.failed;
  if (error.code === 'network') return NO_CONNECTION;
  return error.code === 'club_limit' ? CLUB_LIMIT_REACHED : CREATE_CLUB.failed;
}
