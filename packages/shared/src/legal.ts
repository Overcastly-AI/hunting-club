// Privacy and Terms copy, shared by the web page and the app. Plain language, and only
// what docs/SPEC.md states: no promises beyond it. Both are drafts until the owner
// reviews them; every screen that shows them must show LEGAL_DRAFT_NOTICE too.
import { APP_NAME } from './app';
import { CLOUD_ENVIRONMENTS } from './cloud';
import {
  ADD_EXACT_SPOT,
  DEFAULT_LOCATION_POLICY,
  LOCATION_POLICY_HINTS,
  LOCATION_POLICY_LABELS,
  LOCATION_SHARING_TITLE,
  SHOW_EXACT_LOCATION,
} from './locationPrivacy';
import { FREE_PARTY_MAX_MEMBERS } from './pricing';
import { CLUB_GROUND } from './properties';

export const LEGAL_DRAFT_NOTICE = 'Draft, pending owner review';

/**
 * The plain safety note (docs/SPEC.md "Safety"): the app's settings and the Terms say it
 * word for word. The only wording anywhere that mentions 911.
 */
export const SAFETY_NOTE = 'For emergencies, call 911 from your phone if you have service.';

export interface LegalSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
}

export interface LegalDoc {
  readonly title: string;
  readonly intro: string;
  readonly sections: readonly LegalSection[];
}

/** Where club data is stored (the one cloud environment so far). */
const CLUB_DATA_REGION = CLOUD_ENVIRONMENTS.dev.region;

const { exact: EXACT, zone: ZONE_ONLY } = LOCATION_POLICY_LABELS;

/** The Privacy section on the website's beta list and contact forms (launch order B1). */
export const WEBSITE_FORMS_HEADING = "The website's forms";

const QUESTIONS: LegalSection = {
  heading: 'Questions',
  paragraphs: [
    'Ask your club admin. They run your club in the app and on the club admin page, and manage its members.',
  ],
};

export const privacyPolicy: LegalDoc = {
  title: 'Privacy',
  intro: `What ${APP_NAME} does with your information.`,
  sections: [
    {
      heading: 'Free hunters',
      paragraphs: [
        'If you hunt with a party and not a club, you have no account, and nothing about you is stored on our servers.',
        'Maps come from public map services (USGS, OpenFreeMap and open elevation data on Amazon Web Services). Contour lines and public land come from our own map server, which serves map tiles only and needs no account.',
      ],
    },
    {
      heading: 'Your location',
      paragraphs: [
        'Your location is shared only while you are checked in or while your Ask for a Hand is open. Otherwise, nothing is shared.',
        'It goes over the radio mesh to your party or club. Only the last-known position is kept; there is no location history.',
      ],
    },
    {
      heading: LOCATION_SHARING_TITLE,
      paragraphs: [
        `A party outside a club shares each checked-in hunter's exact location. In a club, the club admin chooses how much checked-in members share: ${EXACT} or ${ZONE_ONLY}. New clubs start on ${LOCATION_POLICY_LABELS[DEFAULT_LOCATION_POLICY]}.`,
        `${EXACT}: ${LOCATION_POLICY_HINTS.exact} Nobody can choose to share only their zone.`,
        `${ZONE_ONLY}: ${LOCATION_POLICY_HINTS.zone} Your phone works out which zone you are in by itself and sends only the property and zone; it still shows you your own position. To share your exact location, turn on ${SHOW_EXACT_LOCATION}. That choice is kept on your phone, not on our servers.`,
        "Ask for a Hand always shares your exact location while it is open, whatever the club's setting. It stays open until you say you're OK or check out; checking out ends it for everyone too. Then sharing goes back to the club's setting and your own choice.",
      ],
    },
    {
      heading: 'Messages',
      paragraphs: [
        'Messages over the mesh are encrypted, so only your party or club can read them.',
        'What your messages say, and the secrets that encrypt them, are never written to logs.',
      ],
    },
    {
      heading: 'Harvests',
      paragraphs: [
        'Harvests you log are private. You choose, one harvest at a time, whether to share it with your party or club.',
        `Under ${ZONE_ONLY}, a harvest you share sends only the zone, unless you use ${ADD_EXACT_SPOT} for that harvest or ${SHOW_EXACT_LOCATION} is on.`,
      ],
    },
    {
      heading: 'What leaves your phone',
      paragraphs: [
        'Over the radio mesh, to your party or club: your check-ins and check-outs, your location or zone while you are checked in, chat and direct messages, Ask for a Hand, overdue alerts, the harvests you choose to share, and the pins, lines and areas you send in a direct message. These go radio to radio and never pass through our servers.',
        `To the club service, for club members only and only with signal: your email address to sign in, the club's setup when an admin changes it, and which version of the app you have, so the admin knows when ${ZONE_ONLY} can be used. Your location, check-ins and messages are not sent to the club service.`,
        'With signal, the app also asks the US National Weather Service for the forecast near you.',
      ],
    },
    {
      heading: 'Clubs',
      paragraphs: [
        'Club members sign in with an email address and a one-time code. There is no password.',
        `A club can have ${CLUB_GROUND}.`,
        `Club data (the club, its members, properties, zones, stands, ${LOCATION_SHARING_TITLE.toLowerCase()} setting, invites, subscription, the club radio's encryption secret and shared harvests) is stored with Amazon Web Services (AWS) in their ${CLUB_DATA_REGION} data centers. The club service checks your club role on every request.`,
        'The app works in the field without the internet; the club service is never needed there.',
      ],
    },
    {
      heading: 'Payments',
      paragraphs: [
        "Clubs pay through Stripe, on Stripe's checkout page.",
        'We keep the Stripe customer and subscription IDs, the plan, its status and the paid-through date.',
      ],
    },
    {
      heading: WEBSITE_FORMS_HEADING,
      paragraphs: [
        `The beta list form on our website stores your email address, the answers you choose (whether you hunt or run a club, whether you own a Meshtastic radio, and your state) and that you asked for launch and beta emails. The contact form stores your name, email address and message. Both are kept with Amazon Web Services (AWS) in their ${CLUB_DATA_REGION} data centers, only so we can email you about the launch and beta and answer your message; we never sell them or use them for ads. To come off the list, or to have what you sent deleted, send us a message on the contact page. Using the app needs neither form, and free hunters still have no account.`,
      ],
    },
    QUESTIONS,
  ],
};

export const termsOfUse: LegalDoc = {
  title: 'Terms',
  intro: `The terms for using ${APP_NAME}.`,
  sections: [
    {
      heading: 'Not an emergency service',
      paragraphs: [
        `${APP_NAME} helps hunters look out for each other over radios. It is not an emergency service.`,
        SAFETY_NOTE,
      ],
    },
    {
      heading: 'Free and paid',
      paragraphs: [
        `The app is free for hunting parties of up to ${FREE_PARTY_MAX_MEMBERS} people, with no account.`,
        'Clubs pay a subscription for the club admin page and cloud features.',
        "Everything that works over the radio mesh, including Ask for a Hand, is free and keeps working whatever a club's payment status.",
      ],
    },
    {
      heading: 'Radios',
      paragraphs: [
        'The app pairs with Meshtastic radios over Bluetooth and works with stock Meshtastic firmware.',
      ],
    },
    {
      heading: 'Clubs',
      paragraphs: [
        `A club's admin manages its members, properties, zones, stands, ${LOCATION_SHARING_TITLE.toLowerCase()} and map packs, and pays for the club through Stripe.`,
      ],
    },
    QUESTIONS,
  ],
};

/** Privacy and Terms by id: the web paths (LEGAL_PATHS) and the app routes use these ids. */
export const LEGAL_DOCS = { privacy: privacyPolicy, terms: termsOfUse } as const;
export type LegalDocId = keyof typeof LEGAL_DOCS;

export function isLegalDocId(value: unknown): value is LegalDocId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LEGAL_DOCS, value);
}
