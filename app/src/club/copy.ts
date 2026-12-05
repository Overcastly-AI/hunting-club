import { MEMBER_ROLE_LABELS, signInCopy } from '@huntclub/shared';

import { tabTitle } from '../navigation/tabs';
import { partyCopy } from '../party/copy';

/** Every word the club screens show. Plain language; never channels or keys (CLAUDE.md). */
export const clubCopy = {
  section: {
    heading: 'Club',
    /** For someone in no club: where the Club QR code comes from and how to scan it here. */
    none: `Joining a club? Tap ${partyCopy.entry.title} and scan the Club QR code your club admin shows you.`,
    role: MEMBER_ROLE_LABELS,
    pending: 'Joined on the radio. Sign in when you have signal to finish joining the club.',
    featuresOpen: 'Club features are on.',
    featuresClosed:
      'Club features are paused until the club renews. Radio, chat and Ask for a Hand still work.',
    stands: (n: number) => (n === 1 ? '1 stand' : `${n} stands`),
    /** The rows that act on this phone's club account (after the clubs). */
    account: 'Club account',
    signIn: 'Sign in',
    signedOut: 'Signed out. Sign in to update club info and finish joining.',
    signOut: 'Sign out',
    signedIn: 'Signed in on this phone',
    sync: 'Update club info',
    syncing: 'Updating…',
    syncFailed: 'Could not reach the club service. Your club still works on the radio.',
    unavailable: 'Club sign-in is not available yet.',
  },
  signIn: signInCopy,
  join: {
    title: 'Join club',
    intro: 'Tell your club who you are. This shows on the club roster.',
    join: 'Join club',
    joined: 'You joined the club on the radio.',
    signInToFinish: 'Sign in to finish joining',
    done: 'Done',
    notClub: `This QR code is for a hunting party. Scan it from ${partyCopy.entry.title} on the ${tabTitle('party')} tab to join the party.`,
    badLink: 'This QR code is not a Hunt Club code.',
  },
};
