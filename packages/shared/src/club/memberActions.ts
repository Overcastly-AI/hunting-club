// A club admin's member actions (Change role, Edit name, Remove from club): their words, the one
// rule that keeps a club its last admin, and a guest pass's end picked as a day. The web admin's
// Roster and the app's Members screen both use them; the club API holds the same last-admin rule
// on every change (club-data members.ts, `last_admin`) and the guest pass rule (dateBounds.ts).
import { ClubApiRequestError } from '../api/apiClient';
import type { Member } from './club';
import { DATE_PROBLEMS, GUEST_PASS_DAYS_MAX, isGuestPassEndInReach } from '../dateBounds';
import { MEMBER_ROLE_LABELS, type MemberRole } from '../enums';
import { errorText, NO_CONNECTION } from '../copy/errorCopy';
import { localDay } from '../harvestReport';
import { refusalWords } from './standDraft';

/** The club API's `club_full`: the plan's seats are all taken (an invite, a role that needs one). */
export const CLUB_FULL = 'The club has no room for another member on its plan.';

/** What a member action changes, as the shared refusal words name it. */
const MEMBER_LIST = 'member list';

/** A role in a sentence: "an admin", "a member", "a guest". */
const ROLE_IN_A_SENTENCE: Record<MemberRole, string> = {
  admin: 'an admin',
  member: 'a member',
  guest: 'a guest',
};

/** Every word the member actions say, on the web and in the app. */
export const MEMBER_ACTIONS = {
  /** The row's overflow menu, named for its member. */
  menu: (name: string) => `Actions for ${name}`,
  changeRole: 'Change role',
  editName: 'Edit name',
  remove: 'Remove from club',
  /** Change role. */
  roleTitle: (name: string) => `Change ${name}'s role`,
  roleLabel: 'Role',
  roles: MEMBER_ROLE_LABELS,
  roleHints: {
    admin: 'Runs the club: members, invites, map, settings and billing.',
    member: 'Hunts with the club: its map, stands, chat and check-in.',
    guest: 'Hunts with the club until their guest pass ends.',
  } satisfies Record<MemberRole, string>,
  passEnds: 'Guest pass ends',
  passEndsHint: 'Their last day. Up to a year ahead.',
  saveRole: 'Save role',
  savingRole: 'Saving role…',
  roleChanged: 'Role changed',
  nowRole: (name: string, role: MemberRole) => `${name} is now ${ROLE_IN_A_SENTENCE[role]}.`,
  /** The member's sheet: who they are, their role, radio and when they joined. */
  details: (name: string) => `About ${name}`,
  /** Edit name. */
  nameTitle: (name: string) => `Edit ${name}'s name`,
  nameHelp: 'How they show on the roster, on the map and in chat.',
  nameLabel: 'Name',
  initialsLabel: 'Initials',
  saveName: 'Save name',
  savingName: 'Saving name…',
  nameSaved: 'Name saved',
  /** Remove from club. */
  removeTitle: (name: string) => `Remove ${name} from the club?`,
  removeEffects: [
    'They come off the roster and stop getting the club map, stands and zones.',
    'Invites made before now cannot bring them back. A new invite can.',
    'Their radio keeps the club channel until you reset the club key.',
  ],
  keep: 'Keep them',
  removing: 'Removing…',
  removed: 'Removed from club',
  offRoster: (name: string) => `${name} is off the roster.`,
  /** These change the club's roster on the club service: only with signal. */
  needsSignal: 'Changing members needs signal.',
  offline: NO_CONNECTION,
  failed: errorText('Could not save the change.'),
  /** The club service's own last-admin refusal, when the roster here was out of date. */
  lastAdminRefused: 'The club must keep at least one admin.',
} as const;

/** What an admin is about to do to a member. */
export type MemberChange = { kind: 'role'; role: MemberRole } | { kind: 'remove' };

/**
 * Why `change` can't be made to `target`, in words, when it would leave the club with no admin
 * (the club API's rule, said before asking it); null when the club keeps an admin.
 */
export function lastAdminBlock(
  roster: readonly Pick<Member, 'role'>[],
  target: Pick<Member, 'role' | 'displayName'>,
  change: MemberChange,
): string | null {
  if (target.role !== 'admin') return null;
  if (change.kind === 'role' && change.role === 'admin') return null;
  if (roster.filter((m) => m.role === 'admin').length > 1) return null;
  const name = target.displayName;
  return change.kind === 'remove'
    ? `${name} is the club's only admin. Make someone else an admin before removing them.`
    : `${name} is the club's only admin. Make someone else an admin first, so the club keeps one.`;
}

/**
 * Whether the club API refused a member action because the roster shown is out of date: it
 * changed under the write (`changed`), or the member is no longer on it (`not_found`). The
 * roster loads again, so the next try is made on the club as it is.
 */
export const rosterOutOfDate = (error: unknown): boolean =>
  error instanceof ClubApiRequestError && (error.code === 'changed' || error.code === 'not_found');

/**
 * What to say when a member action failed: no signal, the last-admin rule, the club's other
 * refusals in the shared refusal words (a full plan, a paused club, a roster out of date), or
 * try again.
 */
export function memberActionProblem(error: unknown): string {
  if (!(error instanceof ClubApiRequestError)) return MEMBER_ACTIONS.failed;
  switch (error.code) {
    case 'network':
      return MEMBER_ACTIONS.offline;
    case 'last_admin':
      return MEMBER_ACTIONS.lastAdminRefused;
    case 'club_full':
      return CLUB_FULL;
    case 'club_inactive':
    case 'conflict':
      return refusalWords(error, MEMBER_LIST);
    case 'changed':
    case 'not_found':
      // The member gone or the roster changed: either way it changed meanwhile (rosterOutOfDate).
      return refusalWords({ code: 'changed' }, MEMBER_LIST);
  }
  return MEMBER_ACTIONS.failed;
}

/** A calendar day on this device's clock, YYYY-MM-DD (a date field's value). */
export const deviceDay = (at: Date): string =>
  localDay(at.toISOString(), Intl.DateTimeFormat().resolvedOptions().timeZone);

/** The day `days` after `at`'s, on this device's clock. */
const daysAfter = (at: Date, days: number) =>
  new Date(at.getFullYear(), at.getMonth(), at.getDate() + days);

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A guest pass picked by its last day (YYYY-MM-DD) runs to the end of that day, on this device. */
export function guestPassEndOf(day: string): string {
  const [, y, m, d] = DAY.exec(day) ?? [];
  return new Date(Number(y), Number(m) - 1, Number(d), 23, 59, 59, 999).toISOString();
}

/**
 * The days a guest pass may end on as of `now`: today, up to the last day whose end is within
 * GUEST_PASS_DAYS_MAX (the club API's rule), a date field's min and max.
 */
export function guestPassDays(now: Date): { first: string; last: string } {
  let ahead = GUEST_PASS_DAYS_MAX - 1;
  // A clock change in between can move a day's end an hour: step back until it is in reach.
  while (!isGuestPassEndInReach(guestPassEndOf(deviceDay(daysAfter(now, ahead))), now)) ahead -= 1;
  return { first: deviceDay(now), last: deviceDay(daysAfter(now, ahead)) };
}

/** What is wrong with a guest pass's last day (YYYY-MM-DD) as of `now`, or null. */
export function guestPassDayProblem(day: string, now: Date): string | null {
  if (!DAY.test(day) || Number.isNaN(Date.parse(guestPassEndOf(day))))
    return DATE_PROBLEMS.guestPassDay;
  const { first, last } = guestPassDays(now);
  if (day < first) return DATE_PROBLEMS.guestPassPast;
  return day > last ? DATE_PROBLEMS.guestPassTooLong : null;
}

/**
 * The guest pass lengths offered where a day is picked from a list (the app), each ending at the
 * end of its last day: always within GUEST_PASS_DAYS_MAX.
 */
export const GUEST_PASS_LENGTHS = [
  { days: 1, label: 'Today only' },
  { days: 3, label: '3 days' },
  { days: 7, label: 'A week' },
  { days: 30, label: '30 days' },
  { days: 365, label: 'A year' },
] as const;

/** A pass `days` long from `now` (today counts as its first day): its last day, YYYY-MM-DD. */
export const guestPassLastDay = (days: number, now: Date): string =>
  deviceDay(daysAfter(now, days - 1));

/** The pass offered first when someone is made a guest: a week. */
export const GUEST_PASS_DEFAULT_DAYS = 7;

/** A guest pass's last day as it was saved (the day its end falls on, here). */
export const guestPassDayOf = (expiresAt: string): string => deviceDay(new Date(expiresAt));
