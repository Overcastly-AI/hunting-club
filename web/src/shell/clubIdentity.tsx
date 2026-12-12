// What the club switcher (ClubSwitcher, the sidebar) and the More sheet's club rows (ClubRows,
// a phone) both draw (job A19): a club's identity, which club is shown now, and why no more can
// be created.
import { joinMeta } from '@huntclub/design';
import {
  CLUB_SWITCHER,
  formatAcres,
  MEMBER_ROLE_LABELS,
  type Club,
  type MyClub,
} from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { Info } from 'lucide-react';
import { clubStatus } from '../billingStatus';
import { STATUSES } from '../components/StatusBadge';
import { InitialsAvatar } from './InitialsAvatar';
import type { ShellClub } from './shellClub';
import { TONE_DOT } from './tones';

/**
 * What the switcher knows (Shell): the club shown now (its plan from the shell's load), every
 * club the account is in with its role (GET /me/clubs, the last list offline), which one is
 * shown, and whether the account may create another (atClubLimit).
 */
export interface SwitcherState {
  /** The club shown now, with its plan and the person's membership (null: none yet). */
  shell: ShellClub | null;
  /** True while neither the club nor the list has loaded. */
  loading: boolean;
  clubs: readonly MyClub[];
  /** The club shown now, by id. */
  currentId: string | null;
  /** The account already created CLUBS_PER_USER_MAX of its clubs: no Create another club. */
  atLimit: boolean;
  /** Makes another of the account's clubs the one shown (works offline; never a radio). */
  onSwitch: (clubId: string) => void;
}

/** The club shown now and its plan: from the shell's load, else from the list (offline). */
export interface ShownClub {
  club: Club;
  subscription: ShellClub['subscription'];
}

export function shownClub(state: SwitcherState): ShownClub | null {
  if (state.shell?.club) return { club: state.shell.club, subscription: state.shell.subscription };
  const listed = state.clubs.find((m) => m.club.id === state.currentId);
  return listed ? { club: listed.club, subscription: null } : null;
}

/** The person's role in `clubId`, from the list (or the shell's load of the club shown). */
export const roleIn = (state: SwitcherState, clubId: string) =>
  state.clubs.find((m) => m.club.id === clubId)?.membership.role ?? state.shell?.me?.role ?? null;

/** The first word under the club shown: its plan ("Trial"), else the person's role in it. */
export function shownFirst(state: SwitcherState, shown: ShownClub): string | null {
  const status = clubStatus(shown.subscription);
  if (status) return STATUSES[status].label;
  const role = roleIn(state, shown.club.id);
  return role ? MEMBER_ROLE_LABELS[role] : null;
}

/** The account's other clubs, as GET /me/clubs lists them. */
export const otherClubs = (state: SwitcherState, shown: ShownClub) =>
  state.clubs.filter((m) => m.club.id !== shown.club.id);

/**
 * A club as the shell names it: a square avatar with its initials (a status dot when `plan` is
 * given: Trial, Active, Past due), its name (14/600) and a tabular second line, "Trial · 640
 * acres" for the club shown, "Member · 640 acres" for another of the account's clubs.
 */
export function ClubIdentity(props: {
  club: Club;
  first: string | null;
  plan?: ShellClub['subscription'];
}) {
  const { club } = props;
  const status = props.plan === undefined ? null : clubStatus(props.plan);
  const facts = joinMeta([
    props.first,
    club.acreage === undefined ? null : formatAcres(club.acreage),
  ]);
  return (
    <>
      <InitialsAvatar name={club.name} shape="square">
        {status ? (
          <span
            data-slot="club-status-dot"
            className={cn(
              'absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar',
              TONE_DOT[STATUSES[status].tone],
            )}
          />
        ) : null}
      </InitialsAvatar>
      <span className="grid min-w-0 flex-1 text-left">
        <span className="truncate text-label font-semibold text-foreground">{club.name}</span>
        {facts ? (
          <span className="truncate text-small text-muted-foreground tabular-nums">{facts}</span>
        ) : null}
      </span>
    </>
  );
}

/** Another club's identity: its name over the person's role in it and its acres. */
export const MemberClub = (props: { mine: MyClub }) => (
  <ClubIdentity club={props.mine.club} first={MEMBER_ROLE_LABELS[props.mine.membership.role]} />
);

/** Said, for screen readers, after the club shown now. */
export const ShownMark = () => <span className="sr-only">, {CLUB_SWITCHER.current}</span>;

/**
 * Said in place of Create another club once the account made CLUBS_PER_USER_MAX of its clubs (the
 * club service's own club_limit words): plain words, never a button that does nothing.
 */
export function ClubLimit(props: { id: string; className?: string }) {
  return (
    <p
      id={props.id}
      data-slot="club-limit"
      className={cn(
        'm-0 flex items-start gap-2 text-small text-muted-foreground [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0',
        props.className,
      )}
    >
      <Info aria-hidden />
      {CLUB_SWITCHER.limitReached}
    </p>
  );
}
