// Club settings: the words and the one check of the club's own details (name, LoRa region and
// overdue grace), shared by the web's Club settings page and the app's Club details screen, so
// both say and refuse the same things. The rules are the club schema's (ClubDetailsSchema).
import { ADMIN_PAGES } from './app';
import { ClubDetailsSchema, type ClubDetails } from './club';
import { textProblem } from './fields';
import { OVERDUE_GRACE_MAX_MINUTES } from './limits';

/** A club details field, by the club's own field name. */
export type ClubDetailsField = keyof ClubDetails;

/** The fields as typed: text, so a half-typed number is kept while it is fixed. */
export type ClubDetailsDraft = Record<ClubDetailsField, string>;

/** What each refused field says (the name's own rules say which part they refuse first). */
export const CLUB_DETAILS_PROBLEMS: Record<ClubDetailsField, string> = {
  name: 'Enter the club name.',
  region: 'Enter the radio region code, such as US or EU_868.',
  overdueGraceMinutes: `Enter 0 to ${OVERDUE_GRACE_MAX_MINUTES} minutes.`,
};

export const CLUB_SETTINGS = {
  /** The web page and its nav item. */
  title: ADMIN_PAGES.settings,
  /** Where an admin opens it: My club's header button (web) and the Club tab's first row (app). */
  open: 'Edit club',
  openHint: 'Name, radio region, overdue alert and location sharing',
  details: {
    title: 'Club details',
    name: 'Club name',
    region: 'Radio region',
    regionHint: "The LoRa region code your club's radios use, such as US or EU_868.",
    overdue: 'Overdue alert',
    /** "Sunset + [n] min": the words either side of the minutes field. */
    overdueBefore: 'Sunset +',
    overdueAfter: 'min',
    overdueHint: `Minutes after sunset before the club is alerted that someone is still checked in (0 to ${OVERDUE_GRACE_MAX_MINUTES}).`,
    save: 'Save',
    saving: 'Saving…',
    saved: 'Club details saved.',
    /** The app, with no signal: kept on the phone and sent at the next sync. */
    queued: 'Club details saved on this phone. They go to the club when you have signal.',
    failed: "Couldn't save the club details. Check your signal and try again.",
    /** The app could not keep them on the phone (its own storage, never the signal). */
    notKept: "Couldn't save the club details on this phone. Try again.",
  },
  propertyLine: {
    title: 'Property line',
    edit: 'Edit on the map',
    none: 'No property line yet.',
  },
  qrCodes: {
    line: 'Members join by scanning a Club QR code. Make one, show it full screen or print it on the Roster.',
    open: 'Make a Club QR code',
  },
  members: { title: 'Members and roles', open: 'Open Roster' },
  plan: { title: 'Plan', open: 'Open Billing' },
  dangerZone: 'Danger zone',
  /** The web club switcher's actions under the clubs. */
  editPropertyLine: 'Edit property line',
  createAnother: 'Create another club',
} as const;

/** The draft of a club's saved details. */
export const clubDetailsDraft = (club: ClubDetails): ClubDetailsDraft => ({
  name: club.name,
  region: club.region,
  overdueGraceMinutes: String(club.overdueGraceMinutes),
});

/** Whole minutes as typed ("45"), else NaN, which the schema refuses. */
const minutesOf = (text: string): number => (/^\s*\d+\s*$/.test(text) ? Number(text) : NaN);

/**
 * The draft as the club API takes it (trimmed, the region upper case), or what to fix in each
 * refused field. The club API checks the same rules.
 */
export function checkClubDetails(
  draft: ClubDetailsDraft,
):
  | { ok: true; details: ClubDetails }
  | { ok: false; problems: Partial<Record<ClubDetailsField, string>> } {
  const parsed = ClubDetailsSchema.safeParse({
    name: draft.name,
    region: draft.region.trim().toUpperCase(),
    overdueGraceMinutes: minutesOf(draft.overdueGraceMinutes),
  });
  if (parsed.success) return { ok: true, details: parsed.data };
  const problems: Partial<Record<ClubDetailsField, string>> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as ClubDetailsField;
    problems[field] ??=
      field === 'name'
        ? textProblem([issue], CLUB_DETAILS_PROBLEMS.name)
        : CLUB_DETAILS_PROBLEMS[field];
  }
  return { ok: false, problems };
}
