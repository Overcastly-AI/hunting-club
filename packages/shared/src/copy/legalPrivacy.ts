// The Privacy Policy (H3, legal baseline 2026-12-12), shown at /privacy and in the app's
// LegalScreen. Every fact is the code's: what the club service stores (@huntclub/club-data and the
// club schemas), what crash reports carry (app/src/crash), who else is called, and what the mesh
// sends. Quoted owner and compliance wording is kept word for word where it is true.
import { APP_NAME, SUPPORT_EMAIL } from '../app';
import { CRASH_REPORTS_SETTING_PATH, DELETE_ACCOUNT_APP_PATH } from './appWords';
import { ACCOUNT_DELETION } from '../accountDeletion';
import { BUILD_CLOUD } from '../cloud';
import {
  CONTACT_SECTION,
  FIRST_VERSION,
  WHO_WE_ARE,
  changeLines,
  type LegalDoc,
  type LegalSection,
} from './legalParts';
import {
  ADD_EXACT_SPOT,
  DEFAULT_LOCATION_POLICY,
  LOCATION_POLICY_HINTS,
  LOCATION_POLICY_LABELS,
  LOCATION_SHARING_TITLE,
  SHOW_EXACT_LOCATION,
} from '../club/locationPrivacy';
import { PRODUCT_EVENT_RETENTION_DAYS } from '../productEvents';
import { CLUB_GROUND } from '../club/properties';
import { SHARE_REFS } from '../shareLinks';
import { CONTACT_MESSAGE_RETENTION_DAYS } from '../site/siteForms';
import { SITE_ANALYTICS_RETENTION_DAYS } from '../site/siteAnalytics';

/** Where club data is stored (the one cloud environment so far). */
const CLUB_DATA_REGION = BUILD_CLOUD.region;
const AWS_HOSTED = `Amazon Web Services (AWS) in their ${CLUB_DATA_REGION} data centers`;

const { exact: EXACT, zone: ZONE_ONLY } = LOCATION_POLICY_LABELS;

/** The Privacy section on the website's beta list and contact forms (launch order B1). */
export const WEBSITE_FORMS_HEADING = "The website's forms";

/**
 * What the website's rate limits keep about a visitor's IP (club-data rateKey.ts: an HMAC under a
 * random salt made each UTC day and deleted by TTL; rate windows of an hour). The forms and the
 * visit counts both say it, word for word.
 */
export const RATE_LIMIT_IP_WORDS =
  'a keyed hash of your IP address, using a secret we delete every day, kept for an hour';

/** The Privacy section on the website's visit counts (launch order B2). */
export const WEBSITE_VISITS_HEADING = 'Website visit counts';

/** Days within which we answer a request about your data (compliance lead, 2026-12-12). */
const ANSWER_DAYS = 45;

const location: readonly LegalSection[] = [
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
      // The compliance wording says "key"; members never see that word (CLAUDE.md), so "secret".
      "Messages over the mesh are encrypted with your party's or club's secret, so people without that secret can't read them.",
      // PartyService.applyProfile keeps the radio's own settings with no party or club (stock
      // Meshtastic's default is readable by any radio), so this is said, not promised away.
      "If you check in without a party or a club, your radio keeps the settings it already has. A new radio's factory settings are the same on every Meshtastic radio, so anyone nearby with one could read your check-in and position. Start or join a party first to keep them private.",
      'What your messages say, and the secrets that encrypt them, are never written to logs.',
    ],
  },
  {
    heading: 'Harvests',
    paragraphs: [
      'Harvests you log are private. You choose, one harvest at a time, whether to share it with your party or club.',
      `Under ${ZONE_ONLY}, a harvest you share sends only the zone, unless you use ${ADD_EXACT_SPOT} for that harvest or ${SHOW_EXACT_LOCATION} is on.`,
      // app/src/harvest/clubUpload.ts (#392): signed in, the club's plan on, shared with the club.
      'A harvest you choose to share with your club is stored there, with its spot (or only its zone under Zone only), species, sex, notes and time. This happens only when you are signed in to the club and its plan is on. A harvest you share with your party goes over the radio mesh only.',
    ],
  },
];

const leavesYourPhone: LegalSection = {
  heading: 'What leaves your phone',
  paragraphs: [
    'Over the radio mesh, to your party or club: your check-ins and check-outs, your location or zone while you are checked in, chat and direct messages, Ask for a Hand, overdue alerts, the harvests you choose to share, and the pins, lines and areas you send in a direct message. These go radio to radio and never pass through our servers.',
    `To the club service, for club members only and only with signal: your email address to sign in, the name and initials you show your club, the club's setup when an admin changes it, the harvests you share with the club, and which version of the app you have, so the admin knows when ${ZONE_ONLY} can be used. Your live location, check-ins and messages are not sent to the club service.`,
    'With signal, the app also asks for the weather forecast, map tiles and, when you search, places; see "Who else sees your data" below.',
  ],
};

const account: readonly LegalSection[] = [
  {
    heading: 'Free hunters',
    paragraphs: [
      'If you hunt with a party and not a club, you have no account, and nothing about you is stored on our servers.',
    ],
  },
  {
    heading: 'Club accounts',
    paragraphs: [
      'Club members sign in with an email address and a one-time code. There is no password.',
      `For each club member we store: your email address and the user ID Amazon Cognito gives your account, to sign you in; the name and initials you show your club; your role and, for a guest, when the guest pass ends; which version of the app you have; the harvests you share with the club; and the number of your radio if an admin adds it. For an account that creates clubs, we also store how many it has created and which club used its free trial.`,
      `A club can have ${CLUB_GROUND}.`,
      `Club data (the club, its members, properties, zones, stands, ${LOCATION_SHARING_TITLE.toLowerCase()} setting, invites, subscription, the club radio's encryption secret and shared harvests) is stored with ${AWS_HOSTED}. The club service checks your club role on every request.`,
      // Usage counts (Legal, 2026-12-17): club-data productEvents.ts and accountEvents.ts. Each
      // event is deleted by TTL PRODUCT_EVENT_RETENTION_DAYS after it happened, and Delete account
      // deletes every event under the account's userHash.
      `For signed-in club members, the club service records basic usage and lifecycle counts, such as which days club members use the app and main club actions. These counts identify you only by the club ID and a keyed hash of your user ID, never your email address, name, location or messages. They are kept for ${PRODUCT_EVENT_RETENTION_DAYS} days, and deleted immediately when you delete your account.`,
      'The app works in the field without the internet; the club service is never needed there.',
    ],
  },
  {
    heading: 'Payments',
    paragraphs: [
      "Clubs pay through Stripe, on Stripe's checkout page. Stripe collects the payer's name, email address and card details there, under its own privacy policy; we don't store them.",
      'We keep the Stripe customer and subscription IDs, the plan, its status and the paid-through date.',
    ],
  },
];

const crashReports: LegalSection = {
  heading: 'Crash reports',
  paragraphs: [
    // app/src/crash: sentry.ts options and scrub.ts. Sentry's device context also carries the
    // phone's state at the crash, so that is said too.
    `If a build has crash reporting on and you leave ${CRASH_REPORTS_SETTING_PATH} on, the app sends crash details (the error, the code location, app version, phone model and OS version, and the phone's state at the time, such as free memory, battery level, language and time zone) to Sentry (Functional Software, Inc.) so we can fix bugs. Crash reports contain no location, messages, screenshots or account details, and you can turn them off in ${CRASH_REPORTS_SETTING_PATH}.`,
  ],
};

const providers: LegalSection = {
  heading: 'Who else sees your data',
  paragraphs: [
    'We use these service providers, and only for what is listed:',
    'Amazon Web Services (AWS): hosting the club service, the website and our map server, and sign-in (Amazon Cognito, which also emails your sign-in codes).',
    'Stripe: club payments.',
    'Sentry (Functional Software, Inc.): crash reports.',
    // app/src/weather/nws.ts rounds to 4 decimal places (about 11 m): precise, so it is said.
    'US National Weather Service: the forecast. The app sends your position, rounded to about 10 meters.',
    // D4: tiles come from our tile host, which mirrors these; the app asks them directly if it
    // can't reach it.
    'Map services: our map server serves our own contour lines and public land, and map tiles copied from USGS, OpenFreeMap and AWS terrain tiles; when it cannot be reached, the app asks those services directly. Whichever answers sees your IP address and the map area requested. None of them needs an account.',
    'Place search: what you type in the map search goes to the US Census Bureau and USGS place-name services. On the club admin page, an address search goes through the club service.',
    'Map tile servers and our website host keep standard access logs (IP address, time, page or tile) for up to 90 days for security.',
  ],
};

const websiteForms: LegalSection = {
  heading: WEBSITE_FORMS_HEADING,
  paragraphs: [
    `The beta list form on our website stores your email address, the answers you choose (whether you hunt or run a club, whether you own a Meshtastic radio, and your state) and that you asked for launch and beta emails. The contact form stores your name, email address and message. Both are kept with ${AWS_HOSTED}, only so we can email you about the launch and beta and answer your message; we never sell them or use them for ads. To limit abuse, each send keeps ${RATE_LIMIT_IP_WORDS}. Contact form messages are kept for up to ${CONTACT_MESSAGE_RETENTION_DAYS} days so we can answer and follow up. Beta list entries are kept until launch or until you ask to be removed. To come off the list, or to have what you sent deleted, email ${SUPPORT_EMAIL} or send us a message on the contact page. Using the app needs neither form, and free hunters still have no account.`,
  ],
};

/**
 * What a shared link's tag keeps (launch order B3): which of the fixed tags it carried, never who
 * shared it. "share, party or invite", from the one allow-list.
 */
const SHARE_TAG_WORDS = `whether the link you followed was shared from our app or our invite page (one of ${SHARE_REFS.length} fixed tags: ${SHARE_REFS.slice(0, -1).join(', ')} or ${SHARE_REFS[SHARE_REFS.length - 1]}; never who shared it)`;

// packages/shared/src/site/siteAnalytics.ts (what the page-view script sends and what is kept) and the
// site-forms Lambda's POST /pageview (DNT and Sec-GPC keep nothing; the rate limit's hashed IP).
const websiteVisits: LegalSection = {
  heading: WEBSITE_VISITS_HEADING,
  paragraphs: [
    `Our website counts visits itself, without cookies, without storing anything in your browser and without fingerprinting. For each page view it keeps only the page, the name of the website that linked to it (such as google.com, never the full address), ${SHARE_TAG_WORDS} and the day. It keeps no IP address, no browser or device details and no time of day, so a count can't be traced back to you. On the invite page, it keeps only that the page was opened. To limit abuse, each count keeps ${RATE_LIMIT_IP_WORDS}. The counts are kept for ${SITE_ANALYTICS_RETENTION_DAYS} days. If your browser sends a Do Not Track or Global Privacy Control signal, our website counts nothing. The app never sends any of this.`,
  ],
};

const yourRights: readonly LegalSection[] = [
  {
    heading: 'How long we keep data',
    paragraphs: [
      // Owner decision 4, with Legal's log and backup wording (2026-12-17).
      'We keep your account data, club data and shared harvests until you delete them or your account. When you delete your account, we remove your personal data within 30 days. Server logs are kept for up to 90 days, and if database backups are enabled they are kept for up to 35 days, after which deleted data is gone from them too.',
      `To delete your account, use ${ACCOUNT_DELETION.action} in the app (${DELETE_ACCOUNT_APP_PATH}) or in the account menu of the club admin web page, while you have signal. You can also email ${SUPPORT_EMAIL}.`,
    ],
  },
  {
    heading: 'Your rights',
    paragraphs: [
      `You can ask to see, correct, or delete your data, or to get a copy of it, by emailing ${SUPPORT_EMAIL}. We answer within ${ANSWER_DAYS} days. We do not sell your data or share it for targeted advertising, and we honor Global Privacy Control signals on our website.`,
    ],
  },
  {
    heading: 'Children',
    paragraphs: [
      // Owner decision 6, with "the age range your app store provides" (Apple on iPhone, Google
      // Play on Android) and "will": the age check is a later change.
      `${APP_NAME} is not meant for children under 13, and we don't knowingly collect personal information from them. If we learn we've collected data from a child under 13, we'll delete it. Parents can contact ${SUPPORT_EMAIL} to ask about or delete their child's data. For users aged 13 to 17, we will use the age range your app store provides to apply the right protections and to require parent permission.`,
    ],
  },
];

const changes = [FIRST_VERSION];

export const privacyPolicy: LegalDoc = {
  title: 'Privacy Policy',
  intro: `What ${APP_NAME} does with your information.`,
  changes,
  sections: [
    WHO_WE_ARE,
    ...account,
    ...location,
    leavesYourPhone,
    crashReports,
    providers,
    websiteForms,
    websiteVisits,
    ...yourRights,
    {
      heading: 'Changes',
      paragraphs: [
        'We may change this policy. The version and effective date at the top show the one in effect, and every version is listed here.',
        ...changeLines(changes),
      ],
    },
    CONTACT_SECTION,
  ],
};
