// The product's features, by group: the one source for the /features page and the home
// page's feature cards. Copy follows docs/SPEC.md ("Free vs Club", "Ways to hunt",
// "Safety"): only what the app does today, nothing marked Later, no range numbers.
import {
  ASK_FOR_A_HAND,
  FREE_PARTY_MAX_MEMBERS,
  LOCATION_POLICY_LABELS,
  PROPERTIES_PER_CLUB_MAX,
} from '@huntclub/shared';
import { type Shot, SHOTS } from './images';
import { SHARED_WHILE } from './privacy';

export interface FeatureGroup {
  /** Anchor on /features. */
  readonly id: string;
  readonly title: string;
  /** One sentence for the home page's feature list. */
  readonly summary: string;
  /** What a free hunter gets; absent for club-only features. */
  readonly free?: string;
  /** What a club gets (on top of Free where both are set). */
  readonly club?: string;
  /** A real capture of it; absent until the app has one (never a placeholder or a mock-up). */
  readonly shot?: Shot;
}

const { exact: EXACT, zone: ZONE_ONLY } = LOCATION_POLICY_LABELS;

/** What a hunter needs besides the app: the one list for /download, /pricing and the FAQ. */
export const WHAT_YOU_NEED = {
  phone: { title: 'A phone', text: 'An iPhone.' },
  radio: {
    title: 'A radio for each hunter',
    text: 'Each hunter needs a Meshtastic radio with GPS, running stock Meshtastic firmware. Radios are sold separately.',
  },
} as const;

/** WHAT_YOU_NEED as rows, phone first. */
export const WHAT_YOU_NEED_ROWS = [WHAT_YOU_NEED.phone, WHAT_YOU_NEED.radio] as const;

/**
 * The conditions line. Wind comes from a forecast cached at the last sync (docs/SPEC.md
 * "Sun and wind"), so the site only ever says "last known wind".
 */
export const CONDITIONS = 'Last known wind, sunrise and sunset, scent cone';

export const FEATURE_GROUPS: readonly FeatureGroup[] = [
  {
    id: 'map',
    title: 'A live map that works offline',
    summary:
      'Topo and aerial maps downloaded to your phone, with the last known wind, a scent cone, sunrise and sunset.',
    free: 'Free USGS topo and aerial maps, downloaded to your phone before you go. Your party on the map with no cell service. The last known wind, a scent cone, sunrise and sunset.',
    club: `Up to ${PROPERTIES_PER_CLUB_MAX} club properties, their named zones and the stands on everyone's map.`,
    shot: SHOTS.featureMap,
  },
  {
    id: 'check-in',
    title: 'Check in your way',
    summary: `Check in at a stand, at a spot or on the move, and your location is shared only ${SHARED_WHILE}.`,
    free: 'Check in at a spot (a log, a field edge, a portable stand) or on the move while you still-hunt or stalk. Switch without checking out.',
    club: `Also check in at a club stand, which then shows as occupied, or in a named club zone. The club admin sets location sharing to ${EXACT} or ${ZONE_ONLY}, so the club sees your spot or only the zone you are in.`,
    shot: SHOTS.featureCheckIn,
  },
  {
    id: 'safety',
    title: `${ASK_FOR_A_HAND} and overdue alerts`,
    summary: `${ASK_FOR_A_HAND} pings your party or club, and if you are not back after sunset, they are told.`,
    free: `${ASK_FOR_A_HAND} sends your current location to your party and keeps trying until someone answers. If you are still out at sunset plus your grace time, your party gets an overdue alert.`,
    club: `Both go to the whole club and the clubhouse board. ${ASK_FOR_A_HAND} shares your exact location while it is open, even under ${ZONE_ONLY}. They keep working whatever a club pays.`,
    shot: SHOTS.featureSafety,
  },
  {
    id: 'chat',
    title: 'Chat over the radio',
    summary: 'Party chat, quick replies and direct messages, with no cell service.',
    free: `Chat, quick replies and direct messages with your party of up to ${FREE_PARTY_MAX_MEMBERS}.`,
    club: 'Whole-club chat, plus parties.',
    shot: SHOTS.featureChat,
  },
  {
    id: 'harvests',
    title: 'Harvest log',
    summary: 'Log a harvest in a few taps, and it stays private unless you share it.',
    free: 'Log a harvest. It is private; you choose, one at a time, whether to share it with your party.',
    club: 'Share with the club, and admins get harvest reports and season summaries with CSV export.',
    shot: SHOTS.featureHarvests,
  },
  {
    id: 'club-board',
    title: 'Clubhouse board',
    summary: 'A tablet on the clubhouse wall that replaces the paper sign-in sheet.',
    club: 'A tablet on the clubhouse wall shows who is in which stand, open stands and who is overdue.',
    shot: SHOTS.featureBoard,
  },
  {
    id: 'roster',
    title: 'Members, roles and invites',
    summary: 'Admins, members and guests, invited by link or QR code.',
    club: 'Admins, members and guests. Invite by link or QR code; guest passes expire on their own.',
    shot: SHOTS.featureRoster,
  },
  {
    id: 'map-packs',
    title: 'Offline map pack for each property',
    summary: "A high-resolution offline map of each of the club's properties.",
    club: "A high-resolution offline map of each of the club's properties, downloaded to every member's phone.",
    shot: SHOTS.featureMapPack,
  },
];

/** A feature group by its id (/about's lines on safety and the board). */
export const featureGroup = (id: FeatureGroup['id']) => FEATURE_GROUPS.find((g) => g.id === id)!;
