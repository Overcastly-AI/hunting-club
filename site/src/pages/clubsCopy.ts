// The words of /clubs (Clubs.tsx): the headline, the questions a club asks, the captures and
// what else a club gets, each from the one source of the app's terms and prices.
import {
  CLUB_BILLING,
  CLUB_GROUND,
  CLUB_LAPSE,
  CLUB_PRICING,
  LOCATION_POLICY_HINTS,
  LOCATION_POLICY_LABELS,
  LOCATION_SHARING_TITLE,
} from '@huntclub/shared';
import { WAITLIST_ROLES } from '@huntclub/shared/siteForms';
import { type Shot, SHOTS } from '../images';
import { PAGE_PATHS } from '../routes';

const { exact: EXACT, zone: ZONE_ONLY } = LOCATION_POLICY_LABELS;
const { intervals, trialDays } = CLUB_PRICING;

export const SEE_PRICING = { label: 'See club pricing', href: PAGE_PATHS.pricing };

export const H1 = 'Retire the paper sign-in sheet.';

export const LEDE =
  'See who is in which stand, who is overdue and where the club hunts, even with no cell service. The radios carry it, so it works where your phones have no bars.';

/** What the clubhouse board shows, under its picture (/clubs and the home page). */
export const BOARD_CAPTION =
  'The clubhouse board on a tablet on the clubhouse wall: who is out now and where, since when, the open stands, sunrise and sunset. Members check in on their phones, and the board updates as they do.';

/** The price, said plainly (order S4, word for word), from the one pricing source. */
export const ONE_PRICE_LINE = `One price for the whole club: ${intervals.year.amount} a year. Members pay nothing.`;

/** Before and after (order S4, word for word). */
export const BEFORE_AFTER = [
  { label: 'Before', text: 'A paper sheet at the gate, a group text, and a headcount at dark.' },
  {
    label: 'After',
    text: 'The board shows who is in which stand and who is overdue, even with no bars.',
  },
] as const;

/** The questions every club asks at dawn, each with how the app answers it. */
export const QUESTIONS = [
  {
    title: 'Who is in the north stand?',
    text: 'A stand shows occupied when a member checks in at it, with their name, on every phone and on the board, so you can see it is taken before you walk in.',
  },
  {
    title: 'Who is not back yet?',
    text: 'If a member has not checked out by sunset plus the club’s grace time, the whole club and the board get an overdue alert.',
  },
  {
    title: 'Where is the club hunting today?',
    text: 'Everyone checked in is on the map: at a stand, in a zone, at a spot or on the move. When they check out, they drop off the map.',
  },
  {
    title: 'Where is the property line?',
    text: 'The admin draws each property line once, and it is on every member’s map, offline.',
  },
];

export const STEPS = [
  {
    title: 'Create the club',
    text: 'Sign in on the web with a code sent to your email, name the club and draw its properties, zones and stands.',
  },
  {
    title: 'Invite by link or QR code',
    text: 'Members open the invite in the app. The app sets up their radio for the club, with no channels or settings to learn.',
  },
  {
    title: 'Hunt',
    text: 'Members check in at a stand, in a zone, at a spot or on the move, and everyone sees the shared map.',
  },
];

/** The captures that show the club plan, each beside what it does for the club. */
export const SHOWCASE: readonly {
  id: string;
  title: string;
  text: readonly string[];
  shot: Shot;
}[] = [
  {
    id: 'stands',
    title: 'Stands that show open or taken',
    text: [
      'Check In lists the club’s stands nearest first. An open stand says so; a taken one names the hunter in it, so members can pick another before they set out.',
      'Not hunting a stand? Members check in in a zone, at a spot such as a field edge or a portable stand, or on the move while they still-hunt. Stands are optional.',
    ],
    shot: SHOTS.featureCheckIn,
  },
  {
    id: 'roster',
    title: 'The roster, invites and guest passes',
    text: [
      'Admins, members and guests in one list, with each member’s radio. Invite by link or QR code from the club admin or the app.',
      'A guest pass ends on the date you set, so a visiting hunter’s access ends with it and nobody has to remember to remove them.',
    ],
    shot: SHOTS.featureRoster,
  },
  {
    id: 'harvests',
    title: 'Harvests the club can count',
    text: [
      'Members log a harvest in a few taps, private by default. When they share it with the club, it goes into the club’s harvest reports.',
      'Admins see the season summary and export it as a CSV file for the club’s records or the annual meeting.',
    ],
    shot: SHOTS.featureHarvests,
  },
];

/** What else a club gets: one line each. */
export const FEATURES = [
  {
    title: 'Properties, zones and stands',
    text: `Draw ${CLUB_GROUND} like "North 40", and the stands, which show open or occupied.`,
  },
  {
    title: LOCATION_SHARING_TITLE,
    text: `The admin chooses ${EXACT} or ${ZONE_ONLY}. Under ${ZONE_ONLY}: ${LOCATION_POLICY_HINTS.zone}`,
  },
  {
    title: 'Offline map pack',
    text: 'A high-resolution offline map of each property, downloaded to every member’s phone.',
  },
  {
    title: 'Whole-club chat',
    text: 'One chat for the whole club over the radio, plus quick replies, direct messages and smaller parties.',
  },
  {
    title: 'Safety for the whole club',
    text: 'Ask for a Hand and overdue alerts go to the whole club and the board.',
  },
  {
    title: 'Safety is never behind the plan',
    text: CLUB_LAPSE,
  },
];

/** Early access, in plain words: club billing is not open yet. */
/** Over the club list's form where the page has already said billing is not open (/clubs' last, /pricing's). */
export const CLUB_LIST_LEDE =
  "Leave the email of the club’s admin or president. We'll write when the beta opens and when the app is in the App Store.";

export const EARLY_ACCESS = `${CLUB_BILLING.notOpen} Leave your email, with "${WAITLIST_ROLES.club_admin}" chosen, and we'll tell you when your club can start its ${trialDays}-day free trial.`;
