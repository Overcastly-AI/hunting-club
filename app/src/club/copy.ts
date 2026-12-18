import { APP_NAME } from '@huntclub/shared/app';
import {
  ADMIN_PAGES,
  APP_LABELS,
  CLUB_FULL,
  CLUB_SETTINGS,
  CLUB_QR_SCAN_PATH,
  LOCATION_POLICY_HINTS,
  LOCATION_POLICY_LABELS,
  LOCATION_POLICY_SET_BY_ADMIN,
  LOCATION_SHARING_TITLE,
  MEMBER_ROLE_LABELS,
  SHOW_EXACT_LOCATION,
  SHOW_EXACT_LOCATION_HINT,
  signInCopy,
  UPDATED,
  ZONE_ONLY_UPDATE_TO_JOIN,
} from '@huntclub/shared';

import { tabTitle } from '../navigation/tabs';
import { partyCopy } from '../party/copy';
import type { InviteRefusal } from './sync';

/** What to do about a refused invite: scan a new Club QR code where the app scans them. */
const NEW_CODE = `Ask your club admin for a new Club QR code and scan it (${CLUB_QR_SCAN_PATH}).`;

/**
 * Why the club did not add this hunter with their Club QR code, and what to do next. The radio
 * already works with the club either way (it joined from the code itself).
 */
const INVITE_REFUSED: Record<InviteRefusal, string> = {
  invite_not_found: `The club no longer has this invite. ${NEW_CODE}`,
  invite_expired: `This invite has expired. ${NEW_CODE}`,
  invite_used_up: `This invite has been used as many times as it allows. ${NEW_CODE}`,
  club_inactive: `The club cannot add members until its plan is on. Ask your club admin to start or renew it on the web admin's ${ADMIN_PAGES.billing} page, then tap Update club info.`,
  club_full: `${CLUB_FULL} Ask your club admin.`,
  app_update_required: ZONE_ONLY_UPDATE_TO_JOIN,
  member_removed: `A club admin removed you from the club after this invite was made, so it can't add you back. ${NEW_CODE}`,
};

/** The club's members screen on the phone (the web admin's page has the same name). */
const MEMBERS = 'Members';

/** Every word the club screens show. Plain language; never channels or keys (CLAUDE.md). */
export const clubCopy = {
  section: {
    heading: 'Club',
    /** For someone in no club: where the Club QR code comes from and how to scan it here. */
    none: `Joining a club? Tap ${partyCopy.entry.title} and scan the Club QR code your club admin shows you.`,
    role: MEMBER_ROLE_LABELS,
    pending: 'Joined on the radio. Sign in when you have signal to finish joining the club.',
    /** Signed in, the invite not redeemed yet (no signal so far): it happens on its own. */
    pendingSignedIn:
      'Joined on the radio. The club adds you to its members the next time this phone has signal.',
    /** The club refused the invite: the title of the Alert over why (inviteRefused). */
    notAdded: 'Not added to the club yet',
    inviteRefused: (reason: InviteRefusal) =>
      `${INVITE_REFUSED[reason]} Your radio already works with the club.`,
    /** Synced here once, but the club no longer lists this account (removed from the club). */
    notOnRoster: `You are no longer one of this club's members. Your radio still works with the club. To rejoin: ${NEW_CODE}`,
    /** The radio club, but its Club QR code hasn't been scanned on this phone (an admin's comes with sync). */
    clubCodeNeeded: partyCopy.clubCodeNeeded,
    /** With more than one club: the one the radio hunts with, and a row to switch to another. */
    onRadio: 'Your radio hunts with this club',
    onRadioHint: 'Club chat, check-ins and Ask for a Hand go to this club.',
    useOnRadio: 'Hunt with this club',
    useOnRadioHint: 'Your radio switches to this club’s chat, check-ins and Ask for a Hand.',
    featuresOpen: 'Club features are on.',
    featuresClosed:
      'Club features are paused until the club renews. Radio, chat and Ask for a Hand still work.',
    stands: (n: number) => (n === 1 ? '1 stand' : `${n} stands`),
    /** Club admins: where invites are made (the Club QR code is made on the web for now). */
    invite: 'Invite hunters',
    inviteHint: `Make the Club QR code on the web admin's ${ADMIN_PAGES.roster} page. Opens in your browser.`,
    webAdmin: 'Web admin',
    webAdminHint: 'Members, invites, billing and map packs. Opens in your browser.',
    /**
     * The club's properties as last synced, each with its name and acreage and its map pack on
     * this phone; a tap shows it on the map (the club the radio hunts with).
     */
    properties: 'Properties',
    packOnPhone: (size: string) => `${APP_LABELS.clubMap} saved, ${size}`,
    noPackOnPhone: `${APP_LABELS.clubMap} not saved yet`,
    showOnMap: (name: string) => `Show ${name} on the map`,
    /** Everyone in the club: the roster as last synced. */
    members: MEMBERS,
    memberCount: (n: number) => (n === 1 ? '1 member' : `${n} members`),
    /** The rows that act on this phone's club account (after the clubs). */
    account: APP_LABELS.clubAccount,
    signIn: 'Sign in',
    signedOut: 'Signed out. Sign in to update club info and finish joining.',
    signOut: 'Sign out',
    signedIn: 'Signed in on this phone',
    sync: 'Update club info',
    syncing: 'Updating…',
    syncFailed: 'Could not reach the club service. Your club still works on the radio.',
    unavailable: 'Club sign-in is not available yet.',
    /** Another phone changed the club's stands or zones (heard over the radio); not synced here yet. */
    mapBehind: 'The club map changed. It updates when you have signal.',
    /**
     * Where the app sends an admin to sort a club out first: Delete account's refusal, and Leave
     * club's and Delete club's (DangerSheet).
     */
    places: {
      billing: `the web admin's ${ADMIN_PAGES.billing} page`,
      members: `the club’s ${MEMBERS} screen`,
    },
    /**
     * A member's way to the club's settings (an admin's is Edit club): the screen where they leave
     * the club.
     */
    settingsHint: 'Leave the club',
    /** Opens the web admin's Billing page from a refusal. */
    openBilling: `Open ${ADMIN_PAGES.billing} on the web`,
    /**
     * The Club tab's identity header (Design, 2026-12-17): its readouts, from the club's saved
     * info. Never its radio region or keys (CLAUDE.md).
     */
    identity: {
      overdue: CLUB_SETTINGS.details.overdue,
      /** When the club's info was last brought to this phone (a sync); "—" before the first. */
      updated: UPDATED,
      notUpdated: 'not updated on this phone yet',
      /** "Sunset + 30 min": the Edit club field's own words either side of the minutes. */
      overdueAt: (minutes: number) =>
        `${CLUB_SETTINGS.details.overdueBefore} ${minutes} ${CLUB_SETTINGS.details.overdueAfter}`,
    },
  },
  /** Location sharing (Milestone 17): the club's policy and the hunter's own switch. */
  location: {
    title: LOCATION_SHARING_TITLE,
    labels: LOCATION_POLICY_LABELS,
    hints: LOCATION_POLICY_HINTS,
    setByAdmin: LOCATION_POLICY_SET_BY_ADMIN,
    showExact: SHOW_EXACT_LOCATION,
    showExactHint: SHOW_EXACT_LOCATION_HINT,
    saving: 'Saving…',
    offline: 'Could not reach the club service. Try again when you have signal.',
    refused: 'The club did not accept the change.',
  },
  signIn: signInCopy,
  members: {
    search: 'Search members',
    noMatch: (query: string) => `No member matches "${query}".`,
    empty:
      'No members saved on this phone yet. Tap Update club info on the Club tab when you have signal.',
    done: 'Done',
    /** A club admin's row opens the member's actions (MemberActionsSheet). */
    actionsHint: 'Change role, edit name or remove from the club',
    /** The member's radio signal, from their actions. */
    signal: 'Radio signal',
    back: 'Back',
    /** A guest pass length's last day: "Until Dec 18". */
    passUntil: (day: string) => `Until ${day}`,
  },
  join: {
    title: 'Join club',
    /** The title when the Club QR code names its club. */
    titleFor: (clubName: string) => `Join ${clubName}`,
    intro: 'Tell your club who you are. This shows in the club’s members.',
    join: 'Join club',
    joined: 'You joined the club on the radio.',
    /** Signed out: the one step left, said before the button that takes it. */
    signInNext:
      'Sign in once with your email to finish joining. The club then adds you to its members and sends its map, stands and zones.',
    signInToFinish: 'Sign in to finish joining',
    joining: 'Joining…',
    /**
     * A code for a club already on this phone that doesn't match the one saved (JoinConfirmation).
     * Named by the club as saved here, never by the new code.
     */
    codeChanged: (clubName: string | null) =>
      `This code doesn’t match the ${clubName ?? 'club'} code already on this phone.`,
    codeChangedBody:
      'Use it only if your club admin gave it to you, for example after they made a new Club QR code. Your radio keeps the code you have now until the club confirms this one, next time you have signal and are signed in.',
    useCode: 'Use this code',
    /** Joined with a changed code: nothing changes on the radio until the club confirms it. */
    codeHeld:
      'Code saved. Your radio switches to it once the club confirms it, next time you have signal and are signed in.',
    saveFailed: 'Could not save the club on this phone. Try again.',
    done: 'Done',
    notClub: `This QR code is for a hunting party. Scan it from ${partyCopy.entry.title} on the ${tabTitle('party')} tab to join the party.`,
    badLink: `This QR code isn’t a code for ${APP_NAME}.`,
  },
};
