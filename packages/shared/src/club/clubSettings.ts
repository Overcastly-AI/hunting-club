// Club settings: the words and the one check of the club's own details (name, LoRa region and
// overdue grace), shared by the web's Club settings page and the app's Club details screen, so
// both say and refuse the same things. The rules are the club schema's (ClubDetailsSchema).
import { ADMIN_PAGES } from '../app';
import { ClubDetailsSchema, type ClubDetails } from './club';
import { errorText } from '../copy/errorCopy';
import { textProblem } from '../fields';
import { OVERDUE_GRACE_MAX_MINUTES } from '../limits';
import { DEFAULT_LORA_REGION, loraRegion, propertyRegion } from '../loraRegions';

/** A club details field, by the club's own field name. */
export type ClubDetailsField = keyof ClubDetails;

/** The fields as typed: text, so a half-typed number is kept while it is fixed. */
export type ClubDetailsDraft = Record<ClubDetailsField, string>;

/** What each refused field says (the name's own rules say which part they refuse first). */
export const CLUB_DETAILS_PROBLEMS: Record<ClubDetailsField, string> = {
  name: 'Enter the club name.',
  region: 'Pick where the club hunts from the list.',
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
    regionHint: 'Where the club hunts. It sets the band every club radio uses.',
    /** Under the picker, small: the code other Meshtastic apps show. */
    regionCode: (code: string) => `Radio code ${code}`,
    /** The saved region is not where the property line is: offered, never switched silently. */
    regionAway: (label: string) => `Your property line is in ${label}.`,
    useRegion: (place: string) => `Use ${place}`,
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
    failed: errorText("Couldn't save the club details.", 'Check your signal and try again.'),
    /** The app could not keep them on the phone (its own storage, never the signal). */
    notKept: "Couldn't save the club details on this phone. Try again.",
  },
  propertyLine: {
    title: 'Property line',
    edit: 'Edit on the map',
    none: 'No property line yet.',
  },
  qrCodes: {
    line: 'Members join by scanning a Club QR code. Make one here, then show it full screen or print it.',
    open: 'Make a Club QR code',
  },
  /**
   * Location sharing and Time zone save the moment a choice is picked (the page's other save
   * model, Club details' Save, is a form): said under each heading, and toasted when it lands.
   */
  savesAtOnce: 'Saves as soon as you pick one.',
  locationSharing: {
    saved: (label: string) => `Location sharing set to ${label}.`,
    failed: errorText('Could not change location sharing.'),
  },
  /**
   * The club's time zone (web Club settings, admins): the clock its harvest days, seasons and
   * weekly counts follow, wherever the admin reading them is (clubTimeZone).
   */
  timeZone: {
    title: 'Time zone',
    label: "Club's time zone",
    hint: "Harvest days, seasons and weekly counts follow the club's clock, wherever you open this page.",
    /** A club saved before club time zones: its days follow the reader's own zone until one is picked. */
    notSet: (browser: string) => `Not set yet. Days follow this computer's time zone, ${browser}.`,
    saved: (label: string) => `Time zone set to ${label}.`,
    failed: errorText('Could not change the time zone.'),
  },
  /** The club at a glance: one card, a row to Members and a row to Billing. */
  summary: {
    title: 'Club',
    /**
     * Said before a row's page name, for screen readers only, so it reads where it goes, then
     * what it shows ("Open Members: 2 members, 1 admin") and still starts with what is on screen.
     */
    open: 'Open',
  },
  /**
   * The club's ID (admins only), with its copy button in the Club card: what support asks for to
   * find the club, as the operator's Pilot clubs form does.
   */
  clubId: {
    label: 'Club ID',
    hint: 'Support may ask for this to find your club, for example to set up a pilot plan.',
    copy: 'Copy club ID',
  },
  dangerZone: 'Danger zone',
  /** The web club switcher's actions under the clubs. */
  editPropertyLine: 'Edit property line',
  createAnother: 'Create another club',
} as const;

/**
 * The draft of a club's saved details. A region saved before the region list (or none yet) starts
 * from where the property line is (`boundary`), else the default.
 */
export const clubDetailsDraft = (
  club: ClubDetails & { boundary?: { coordinates: unknown } | undefined },
): ClubDetailsDraft => ({
  name: club.name,
  region: loraRegion(club.region)
    ? club.region
    : (propertyRegion(club.boundary)?.code ?? DEFAULT_LORA_REGION),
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
