import { APP_NAME } from '@huntclub/shared/app';
import { APP_LABELS } from '@huntclub/shared';

import { tabTitle } from '../navigation/tabs';

/** The tab with the Party QR code and the scan entry, by the word on the tab. */
const QR_TAB = `the ${tabTitle('party')} tab`;
/**
 * The scan entry's name: the onboarding button, the tab's row and the club hint all say it, and
 * the web admin's Club QR code points members to it (shared APP_LABELS).
 */
const SCAN_ENTRY = APP_LABELS.scanQrCode;

/**
 * In a club, but the radio doesn't have the club yet (no Club QR code scanned on this phone):
 * said on the Club tab, and when a party is refused for it.
 */
const CLUB_CODE_NEEDED = `Your radio isn’t set up for your club yet. Tap ${SCAN_ENTRY} and scan your club’s Club QR code.`;

/** Words for party screens. Plain language: no channels or keys (CLAUDE.md). */
export const partyCopy = {
  clubCodeNeeded: CLUB_CODE_NEEDED,
  /** A party refused until the club is on the radio (it would take the club's place). */
  clubCodeFirst: `${CLUB_CODE_NEEDED} Then you can start or join a party.`,
  step: {
    title: 'Your party',
    body: `Hunt with up to two friends. Start a party, then they scan your Party QR code from ${QR_TAB}.`,
    start: 'Start a party',
    starting: 'Starting your party…',
    started: `Your party is ready. Friends can join from your Party QR code on ${QR_TAB}.`,
    scan: SCAN_ENTRY,
    continue: 'Continue',
    needsRadio: `Pair your radio first to start a party. You can do it later from ${QR_TAB}.`,
    failed: 'Could not set up your radio for the party. Check it is connected and try again.',
  },
  /** The scan entry on the Club tab, for a friend's Party QR code or the club's Club QR code. */
  entry: {
    title: SCAN_ENTRY,
    detail: 'A friend’s Party QR code or your club’s Club QR code',
  },
  scan: {
    title: SCAN_ENTRY,
    hint: `Point your camera at a friend’s Party QR code (on ${QR_TAB} of their phone) or the Club QR code your club admin shows you.`,
    cameraLabel: 'Camera, looking for a QR code',
    joining: 'Joining the party…',
    joined: 'You are in the party. Your party sees you on the map once you check in.',
    needsRadio: 'Pair your radio first to join a party, then scan the Party QR code again.',
    alreadyInParty: 'You are already in a party. Leave it to join this one.',
    /**
     * In a club, a friend's party started outside it (PartyService.joinRefusal): the club member
     * starts the party instead. No frequency, channel or key words (CLAUDE.md).
     */
    outsideClub: `You’re in a club, so start the party from your phone and have them scan your Party QR code on ${QR_TAB}.`,
    /** Offered with alreadyInParty: leaves your party, then joins the one just scanned. */
    leaveAndJoin: 'Leave and join this one',
    full: (max: number) => `That party is full. A party has room for ${max} hunters.`,
    /** Asked after a Party QR code is read, before the radio changes (JoinConfirmation). */
    confirmTitle: 'Join this party?',
    confirmBody: (max: number) =>
      `Your radio joins this party. Up to ${max} hunters share the map once checked in, party chat and Ask for a Hand.`,
    confirmJoin: 'Join party',
    notACode: `That isn’t a Party QR code from ${APP_NAME}. Try scanning again.`,
    failed: 'Could not join the party. Check your radio is connected and try again.',
  },
  /** The Party group on the Club tab: start one, who is in it, and leaving it. */
  section: {
    title: 'Your party',
    empty: 'Start a party, then friends scan its Party QR code to join you.',
    needsRadio: 'Pair your radio to start a party.',
    waiting: 'Nobody has joined yet. Friends scan your Party QR code below.',
    /** A member whose radio has not sent its name yet. */
    unnamed: 'Hunter’s radio',
    heard: (ago: string) => `Radio heard ${ago}`,
    leave: 'Leave party',
    leaveTitle: 'Leave this party?',
    leaveBody:
      'Your radio stops hearing this party, and they stop seeing you. The party’s chat is cleared from this phone. Scan a friend’s Party QR code to come back.',
    slideToLeave: 'Slide to leave party',
    leaveFailed: 'Could not leave the party. Check your radio is connected and try again.',
    left: 'You left the party.',
    /** Left on the phone, while the radio was away or did not take it (PartyService.leavePending). */
    leftRadioLater:
      'You left the party. Your radio finishes leaving it the next time it connects to this phone.',
    /** A member whose radio has gone quiet (PARTY_MEMBER_GONE_MS) no longer counts. */
    gone: (hours: number) => `Not heard for over ${hours} hours, so not counted in your party`,
    remove: 'Remove from party',
    removeLabel: (name: string) => `Remove ${name} from party`,
    removeTitle: (name: string) => `Remove ${name} from your party?`,
    removeBody: (name: string) =>
      `This takes ${name} off your list. If their radio is heard again while your party has room, they’re back in it.`,
    removeFailed: 'Could not remove them from your party. Try again.',
  },
  qr: {
    title: 'Party QR code',
    body: `Friends scan this in ${APP_NAME} to join your party.`,
    imageLabel: 'Party QR code for friends to scan',
    /**
     * Under the code: it is the party's key (said without the word: CLAUDE.md), and a photo of
     * it lets anyone in.
     */
    keepPrivate:
      'Anyone with this code can join your party and read its chat. Show it only to friends you hunt with, and don’t post screenshots of it.',
    full: (max: number) =>
      `Your party is full, so the QR code is hidden. A party has room for ${max} hunters.`,
  },
} as const;
