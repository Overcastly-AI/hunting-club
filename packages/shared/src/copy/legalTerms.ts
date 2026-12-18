// The Terms (H4, legal baseline 2026-12-12), shown at /terms and in the app's LegalScreen. No
// attorney review (owner decision 7): plain, standard terms that do not overreach. Never mentions
// shooting hours (sunrise and sunset only) and never words Ask for a Hand like a 911 call.
import { APP_NAME } from '../app';
import {
  CONTACT_SECTION,
  FIRST_VERSION,
  SAFETY_NOTE,
  WE,
  WHO_WE_ARE,
  changeLines,
  type LegalDoc,
  type LegalSection,
} from './legalParts';
import { LOCATION_SHARING_TITLE } from '../club/locationPrivacy';
import { CLUB_PRICING, FREE_PARTY_MAX_MEMBERS, REFUND_POLICY, TRIAL_ONCE } from '../pricing';

/** The floor of the liability cap, in US dollars (compliance lead, 2026-12-12). */
const LIABILITY_FLOOR_USD = 50;

const { intervals } = CLUB_PRICING;

const agreeing: readonly LegalSection[] = [
  WHO_WE_ARE,
  {
    heading: 'Agreeing to these Terms',
    paragraphs: [
      `These Terms are an agreement between you and ${WE}. By using ${APP_NAME} you agree to them and to our Privacy Policy.`,
    ],
  },
  {
    heading: 'Eligibility',
    paragraphs: [
      `You must be at least 13 years old to use ${APP_NAME}. If you are under 18, you may use it only with the permission and supervision of a parent or legal guardian, who agrees to these Terms for you. You must be 18 or older to buy or manage a paid club plan. Hunting laws, including youth hunting and hunter-education rules, still apply to you.`,
    ],
  },
];

const safety: readonly LegalSection[] = [
  {
    heading: 'Not an emergency service',
    paragraphs: [
      `${APP_NAME} helps hunters look out for each other over radios. It is not an emergency service.`,
      SAFETY_NOTE,
    ],
  },
  {
    heading: 'Hunting safely and legally',
    paragraphs: [
      'You are responsible for following all hunting, firearm, archery, licensing, season, bag-limit, tagging, hunter-orange and harvest-reporting laws and regulations where you hunt. The app does not tell you what is legal. Always identify your target and what is beyond it. Never rely on the app, the map or a radio to know where other hunters are before you shoot.',
    ],
  },
  {
    heading: 'Property lines and permission',
    paragraphs: [
      "Property lines, public land, zones and stands in the app are drawn by club admins or come from public data and may be wrong or out of date. They are not surveys and do not give you permission to enter any land. You are responsible for knowing where you are and for having the landowner's permission. Do not trespass.",
    ],
  },
  {
    heading: 'Maps, location and radios',
    paragraphs: [
      "Maps, GPS positions, weather, sunrise and sunset times, overdue alerts and Ask for a Hand may be inaccurate, delayed or fail (dead batteries, no radio range, no GPS fix, phone settings). Have another way to get help and tell someone where you'll be.",
      'The app pairs with Meshtastic radios over Bluetooth and works with stock Meshtastic firmware.',
    ],
  },
];

const paying: readonly LegalSection[] = [
  {
    heading: 'Free and paid',
    paragraphs: [
      `The app is free for hunting parties of up to ${FREE_PARTY_MAX_MEMBERS} people, with no account.`,
      'Clubs pay a subscription for the club admin page and cloud features.',
      "Everything that works over the radio mesh, including Ask for a Hand, is free and keeps working whatever a club's payment status.",
    ],
  },
  {
    heading: 'Subscriptions, trials and refunds',
    paragraphs: [
      `A club plan is ${intervals.year.price} or ${intervals.month.price}, paid by card through Stripe.`,
      REFUND_POLICY,
      TRIAL_ONCE,
      // Owner decision 2: web only, through Stripe; no in-app purchases.
      "Club plans are bought and managed only on the web, on the club admin page, through Stripe. They are not sold through Apple's App Store or Google Play, and Apple and Google are not responsible for them.",
    ],
  },
];

const conduct: LegalSection = {
  heading: 'Your content and club conduct',
  paragraphs: [
    `A club's admin manages its members, properties, zones, stands, ${LOCATION_SHARING_TITLE.toLowerCase()} and map packs, and pays for the club through Stripe.`,
    'A club admin is responsible for having the authority to invite members and to share member and land information with the club. You are responsible for what you post and share.',
    'Do not use the app for anything unlawful, or to harass or stalk anyone.',
  ],
};

const liability: readonly LegalSection[] = [
  {
    heading: 'Disclaimers',
    paragraphs: [
      `${APP_NAME} is provided "as is" and "as available". To the extent the law allows, we make no warranties, express or implied, including that it is fit for a particular purpose, accurate, or always available.`,
      'Hunting and being outdoors carry real risks, including injury and death. You accept those risks when you hunt.',
    ],
  },
  {
    heading: 'Limitation of liability',
    paragraphs: [
      `To the extent the law allows: we are not liable for indirect, incidental, special or consequential damages, or for lost profits or data; we are not liable for injury, death, trespass or game-law violations that come from relying on the app; and our total liability for any claim is capped at the greater of the amount you paid us in the last 12 months or $${LIABILITY_FLOOR_USD}. Some places don't allow these limits, so they may not all apply to you.`,
    ],
  },
  {
    heading: 'Indemnity',
    paragraphs: [
      'To the extent the law allows, you agree to cover our reasonable costs and losses from claims by others that come from your breaking these Terms or the law while using the app.',
    ],
  },
  {
    heading: 'Termination',
    paragraphs: [
      'You can stop using the app at any time. We may suspend or end your access to the club service if you break these Terms. The parts of these Terms about disclaimers, liability, indemnity and governing law still apply after that.',
    ],
  },
  {
    heading: 'Governing law',
    paragraphs: [
      'These Terms are governed by the laws of the State of Alabama, USA, without regard to its conflict-of-law rules.',
    ],
  },
];

const changes = [FIRST_VERSION];

export const termsOfUse: LegalDoc = {
  title: 'Terms',
  intro: `The terms for using ${APP_NAME}.`,
  changes,
  sections: [
    ...agreeing,
    ...safety,
    ...paying,
    conduct,
    ...liability,
    {
      heading: 'Changes',
      paragraphs: [
        'We may change these Terms. The version and effective date at the top show the one in effect, and every version is listed here. If you keep using the app after a change takes effect, you agree to the new Terms.',
        ...changeLines(changes),
      ],
    },
    CONTACT_SECTION,
  ],
};
