// Plain answers, the one source for /faq, the home page's preview and the FAQPage JSON-LD.
// From docs/SPEC.md only: no range numbers (they depend on terrain and antenna), and the
// emergency answer uses SAFETY_NOTE word for word.
import {
  CLUB_GROUND,
  CLUB_PRICING,
  CLUBS_PER_USER_MAX,
  DEFAULT_LOCATION_POLICY,
  FREE_PARTY_MAX_MEMBERS,
  LOCATION_POLICY_LABELS,
  RADIO_IS_FREE,
  SAFETY_NOTE,
  SHOW_EXACT_LOCATION,
  TRIAL_ONCE,
  ZONE_ONLY_CHECK_IN_NOTE,
} from '@huntclub/shared';
import { WHAT_YOU_NEED } from './features';
import type { SiteLink } from './links';
import { PAGE_PATHS } from './routes';
import { LOCATION_SHARED, NO_ACCOUNT } from './privacy';

export interface FaqItem {
  readonly q: string;
  readonly a: string;
}

const { intervals } = CLUB_PRICING;
const { exact: EXACT, zone: ZONE_ONLY } = LOCATION_POLICY_LABELS;

export const FAQ: readonly FaqItem[] = [
  {
    q: 'Do I need cell service?',
    a: 'No. Download your maps before you go. Positions, chat and check-ins travel between radios, with no cell service.',
  },
  {
    q: 'Do I need a radio?',
    a: `Yes. ${WHAT_YOU_NEED.radio.text} The app pairs with the radio over Bluetooth and sets it up for you.`,
  },
  {
    q: 'Which radio?',
    a: 'A LoRa radio that runs stock Meshtastic firmware and has GPS, so it can share your position. No custom firmware.',
  },
  {
    q: 'How far does it reach?',
    a: 'It depends on the terrain, the trees and the antenna. Radios pass messages along for each other, and a radio on high ground helps cover a property.',
  },
  {
    q: 'Is it free?',
    a: `Yes, for hunters and parties. ${RADIO_IS_FREE} Clubs pay ${intervals.year.price} or ${intervals.month.price} for the shared setup and admin tools.`,
  },
  {
    q: 'How many people in a free party?',
    a: `Up to ${FREE_PARTY_MAX_MEMBERS}, including you. Inside a club, the cap does not apply.`,
  },
  {
    q: 'What can a club do?',
    a: `Map ${CLUB_GROUND}, with their stands. Keep the club’s members with invites and guest passes, run a clubhouse board, download an offline map pack of each property and get harvest reports.`,
  },
  {
    q: 'Do members pay?',
    a: 'No. The club pays once for everyone. Members join free and sign in once with a code sent to their email.',
  },
  {
    q: 'Can I run more than one club?',
    a: `Yes. One account can create up to ${CLUBS_PER_USER_MAX} clubs, each with its own plan. ${TRIAL_ONCE}`,
  },
  {
    q: 'What data do you collect?',
    a: `${NO_ACCOUNT} ${LOCATION_SHARED}`,
  },
  {
    q: 'Can my club see exactly where I am?',
    a: `Only while you are checked in, and only as much as the club allows. The club admin sets location sharing to ${EXACT} or ${ZONE_ONLY}; new clubs start on ${LOCATION_POLICY_LABELS[DEFAULT_LOCATION_POLICY]}. Under ${ZONE_ONLY}: ${ZONE_ONLY_CHECK_IN_NOTE}, unless you turn on ${SHOW_EXACT_LOCATION}. Ask for a Hand always shares your exact location while it is open.`,
  },
  {
    q: 'Is it an emergency service?',
    a: `No. It helps hunters look out for each other. ${SAFETY_NOTE}`,
  },
  {
    q: 'Which phones?',
    a: 'iPhone, for now. The app is not in the App Store yet.',
  },
  {
    q: 'Does it show when I can legally hunt?',
    a: "No. It shows sunrise and sunset only, because the rules vary by state. Check your state's rules.",
  },
];

/** Questions from FAQ by their words, so a page's selection never drifts from the one list. */
export function faqItems(questions: readonly string[]): FaqItem[] {
  return questions.map((q) => {
    const item = FAQ.find((f) => f.q === q);
    if (!item) throw new Error(`No FAQ question "${q}" (site/src/faq.ts)`);
    return item;
  });
}

/** A question's anchor on /faq: its words, lower case, joined by hyphens ("which-radio"). */
export const faqAnchor = (q: string) =>
  q
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const WHICH_RADIO_Q = 'Which radio?';

/**
 * "Which radio?": its answer on /faq, until the radio guide (/radios, launch order S5) ships.
 * Checked against FAQ, so the anchor always has a question.
 */
export const WHICH_RADIO: SiteLink = {
  label: WHICH_RADIO_Q,
  href: `${PAGE_PATHS.faq}#${faqAnchor(faqItems([WHICH_RADIO_Q])[0]!.q)}`,
};

/** The questions the home page previews: the top six (launch order S2). */
export const FAQ_PREVIEW = faqItems([
  'Do I need cell service?',
  'Do I need a radio?',
  WHICH_RADIO_Q,
  'Is it free?',
  'Do members pay?',
  'Is it an emergency service?',
]);

/** The questions a club admin asks, on /clubs. */
export const CLUB_FAQ = faqItems([
  'Do members pay?',
  'Can I run more than one club?',
  'Do I need cell service?',
  'Do I need a radio?',
  'Can my club see exactly where I am?',
  'Is it an emergency service?',
]);
