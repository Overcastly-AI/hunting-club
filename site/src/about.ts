// The words of /about (launch order S6): why Overcastly exists (getting everyone home with no cell
// service, and retiring the paper sign-in sheet), how it is paid for, and where to write. Every
// price, the party size and the privacy lines come from their one source (the feature lines too, in
// About.tsx); the founder block waits behind CONTENT_FLAGS.aboutFounder (contentFlags.ts). Plain
// TypeScript with no images, so the job test (e2e/site/P09) reads the same words the page draws.
import { APP_NAME, CLUB_PRICING, formatUsd, FREE_PARTY_MAX_MEMBERS } from '@huntclub/shared';
import { LOCATION_SHARED, NO_ACCOUNT, SHARED_WHILE } from './privacy';

const { year } = CLUB_PRICING.intervals;

/** /about's sections after its head, by their ids (the job test P09 reads them in order). */
export const ABOUT_SECTIONS = {
  safety: 'everyone-home',
  sheet: 'sign-in-sheet',
  funding: 'funding',
  founder: 'founder',
  contact: 'write-to-us',
  beta: 'beta-list',
} as const;

/** /about's H1 and the line under it. */
export const ABOUT_HEAD = {
  h1: `Why ${APP_NAME} exists`,
  lede: `We build ${APP_NAME} for two jobs: getting everyone home when the phones have no bars, and retiring the paper sign-in sheet at the clubhouse.`,
} as const;

/** Off-grid safety: what the radios carry, and when anyone can see you. */
export const SAFETY = {
  title: 'Everyone home, with no bars',
  lede: 'Most hunting ground has no cell service. The radios don’t need it.',
  /** Before the safety feature's own line (About.tsx, from features.ts). */
  radios: {
    title: 'Radios instead of cell towers',
    text: 'Each hunter carries a small Meshtastic radio paired with their phone. The radios pass check-ins, positions and texts to each other across the property.',
  },
  /** After it. */
  seen: { title: `Seen only ${SHARED_WHILE}`, text: LOCATION_SHARED },
} as const;

/** One line of the funding ledger: the figure, who or what it is for, and a plain line. */
export interface LedgerLine {
  readonly figure: string;
  readonly title: string;
  readonly text: string;
}

/** How it is paid for: free for hunters, one price per club, nothing from ads or your spots. */
export const FUNDING = {
  title: 'How it is paid for',
  lede: `Hunters pay nothing, and a club pays ${year.amount} a year. Nothing else pays for it: no ads, no selling where you hunt.`,
  ledger: [
    {
      figure: formatUsd(0),
      title: `Hunters and parties of up to ${FREE_PARTY_MAX_MEMBERS}`,
      text: NO_ACCOUNT,
    },
    {
      figure: year.amount,
      title: 'Each club, per year',
      text: 'The club pays for its shared setup and admin tools: the clubhouse board, the roster, stands and map packs. Members pay nothing.',
    },
    {
      figure: formatUsd(0),
      title: 'From ads',
      text: 'There are no ads in the app or on this site.',
    },
    {
      figure: formatUsd(0),
      title: 'From selling where you hunt',
      text: 'We never sell your hunting spots, your location or any of your data.',
    },
  ] satisfies readonly LedgerLine[],
} as const;

/**
 * The founder block: a placeholder until the owner approves its text (CONTENT_FLAGS.aboutFounder).
 * No personal details here until then; the only address on the site is SUPPORT_EMAIL.
 */
export const FOUNDER = {
  title: 'Who builds it',
  text: 'A note from the founder goes here once its text is approved.',
} as const;

/** Where to write. */
export const WRITE_TO_US = {
  title: 'Write to us',
  lede: 'Questions about the app, radios or a club plan? Email us and we reply by email.',
} as const;
