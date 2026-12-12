import type { ShareRef } from '@huntclub/shared/shareLinks';

/**
 * The /join page's states. The page is prerendered with every state's content, and its
 * script (./main.ts) shows the one that matches the URL fragment: the copy lives in the
 * HTML, so the script stays tiny. Shared by the page and the script.
 */
export const JOIN_STATES = ['generic', 'club', 'party', 'invalid'] as const;
export type JoinState = (typeof JOIN_STATES)[number];

/** What /join says with no invite, or a broken one. */
export const JOIN_INVALID_HEADING = 'This invite link is missing or invalid';

/**
 * The page's one H1 in each state the script shows: only the state shown is ever in it (launch
 * order S3). The prerendered H1 holds the general invite's words (pages/Join.tsx), which only
 * show before the script runs; the script sets these as text.
 */
export const JOIN_HEADINGS: Record<Exclude<JoinState, 'generic'>, string> = {
  club: 'Join your hunting club',
  party: 'Hunt with your party',
  invalid: JOIN_INVALID_HEADING,
};

/** Attributes the script looks for. */
export const JOIN_HOOKS = {
  /** Space-separated states an element is shown in; hidden in every other state. */
  state: 'data-join-state',
  /**
   * On a `state` element that holds its place while hidden: made inert (unseen, out of reach of
   * Tab, screen readers and Find) instead of `hidden`, so the page never moves when it shows.
   */
  hold: 'data-join-hold',
  /** The "Open in <app>" link: its href is set to the app link. */
  open: 'data-join-open',
  /** Where the invite QR code is drawn (shown on wide screens). */
  qr: 'data-join-qr',
  /** The H1: its words follow the state, "Join <club name>" when a club link names the club. */
  heading: 'data-join-heading',
  /** A link on to the site (how to get the app): its source tag follows the state (JOIN_SHARE_REFS). */
  site: 'data-join-site',
} as const;

/**
 * The source tag the page's links on to the site carry in each state (launch order B3), so the
 * visit count can tell visitors who came from a party link from those who came from a club
 * invite. Only the tag: never anything from the invite itself.
 */
export const JOIN_SHARE_REFS: Record<JoinState, ShareRef> = {
  generic: 'invite',
  club: 'invite',
  party: 'party',
  invalid: 'invite',
};

/**
 * Shown before the script runs (and with no script). Once it runs, a page with no invite
 * says the link is missing or invalid.
 */
export const INITIAL_JOIN_STATE: JoinState = 'generic';

export const JOIN_QR_LABEL = 'Invite QR code';

/** The club invite heading when the link names the club. Set as text, never as HTML. */
export const joinClubHeading = (clubName: string) => `Join ${clubName}`;
