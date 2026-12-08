// Location privacy (docs/SPEC.md "Location privacy", owner rule 2026-12-08): the club's location
// policy, what one checked-in hunter shares under it, and the words for it. The one source for
// the phone (check-in, the radio's position sharing, the map), the club API (who may choose Zone
// only, and when) and the web admin. Pure, so it runs everywhere, offline.
//
// Owner rule: "Hunters may show exact location. The default is set by the admin. The lowest
// level is exact. If the club policy is exact, then no buddy can show zone only."
import { DEFAULT_LOCATION_POLICY, type LocationPolicy } from './enums';
import { pluralize } from './freshness';

export { DEFAULT_LOCATION_POLICY };

/** Each policy's name, wherever it is picked or shown (app Club settings, web admin). */
export const LOCATION_POLICY_LABELS: Record<LocationPolicy, string> = {
  exact: 'Exact location',
  zone: 'Zone only',
};

/** One line under each policy's name: what a checked-in hunter shares under it. */
export const LOCATION_POLICY_HINTS: Record<LocationPolicy, string> = {
  exact: 'Everyone checked in shares their exact location.',
  zone: "Hunters share the property and zone they're in, not their spot. Anyone may show their exact location.",
};

/** The settings section's title (app Club settings and the web admin). */
export const LOCATION_SHARING_TITLE = 'Location sharing';

/** The hunter's own switch under Zone only (on the phone only, never on the server). */
export const SHOW_EXACT_LOCATION = 'Show my exact location';
export const SHOW_EXACT_LOCATION_HINT =
  'On: your club sees your dot, stand or spot. Off: only the zone you are in.';

/** Said to a member, who cannot change the policy. */
export const LOCATION_POLICY_SET_BY_ADMIN = 'Your club admin sets this.';

/**
 * What a checked-in hunter shares: their exact location under Exact (nobody can choose zone
 * only), or under Zone only the zone, unless they turned on Show my exact location.
 */
export function checkInShare(policy: LocationPolicy, showExact: boolean): LocationPolicy {
  return policy === 'zone' && !showExact ? 'zone' : 'exact';
}

/**
 * Whether a checked-in hunter's radio and phone send their position: when they share exact, and
 * while their Ask for a Hand is open whatever they share (the safety override).
 */
export const sendsPosition = (share: LocationPolicy, helpOpen: boolean): boolean =>
  share === 'exact' || helpOpen;

/**
 * The policy an open check-in follows, given the one it followed so far and the club's latest:
 * a change to Zone only applies at once (narrow); a change back to Exact waits for the hunter's
 * next check-in (never widen mid-hunt).
 */
export function policyInForce(followed: LocationPolicy, latest: LocationPolicy): LocationPolicy {
  return followed === 'zone' || latest === 'zone' ? 'zone' : 'exact';
}

/** Said when the club went back to Exact while the hunter is checked in under Zone only. */
export const POLICY_WIDENED_NOTICE =
  'Your club now shares exact locations. This starts at your next check-in.';

/** The line above the check-in slide under Zone only. */
export const ZONE_ONLY_CHECK_IN_NOTE = "Your club sees which zone you're in, not your spot";

/** What the party or club sees of you: "Your party sees: Zone 3". */
export const yourAudienceSees = (audience: 'club' | 'party', where: string) =>
  `Your ${audience} sees: ${where}`;

/** The map sheet's line while checked in under Zone only: "Your club sees: Zone 3". */
export const yourClubSees = (where: string) => yourAudienceSees('club', where);

/**
 * Said before an Ask for a Hand goes out while the hunter shares zone only: their exact location
 * goes out while it is open (gold, a hand, never anything like an emergency call).
 */
export const helpSharesExactNotice = (audience: 'club' | 'party') =>
  `Your exact location goes to your ${audience} until you say you're OK.`;

/**
 * What a harvest share says of where (docs/SPEC.md "Location privacy"): sharing a harvest is the
 * hunter's own choice, so its spot may go under either policy, but under Zone only it sends the
 * zone by default. Exact under Exact, or with Show my exact location on (as for check-ins), or
 * when the hunter taps Add exact spot for this one share; otherwise the zone.
 */
export const harvestShare = (
  policy: LocationPolicy,
  showExact: boolean,
  addExactSpot: boolean,
): LocationPolicy => checkInShare(policy, showExact || addExactSpot);

/** Under Zone only, the harvest sheet's switch: this one share carries the exact spot. */
export const ADD_EXACT_SPOT = 'Add exact spot';
export const ADD_EXACT_SPOT_HINT = 'Sends your stand or spot with this harvest only.';

/** A zone-only hunter inside a property but in no zone, and outside every property. */
export const ON_THE_PROPERTY = 'On the property';
export const OFF_THE_PROPERTY = 'Off the property';

/**
 * Where a hunter sharing zone only is, in words: the zone's name; else "On the property" (named
 * when the club has more than one: "On North Farm"); else "Off the property".
 */
export function zoneOnlyPlace(where: {
  zoneName?: string | undefined;
  propertyName?: string | undefined;
  /** On a property (its name may be unknown to this phone yet). */
  onProperty: boolean;
  /** The club has more than one property, so "the property" needs its name. */
  manyProperties: boolean;
}): string {
  if (where.zoneName) return where.zoneName;
  if (!where.onProperty) return OFF_THE_PROPERTY;
  return where.manyProperties && where.propertyName ? `On ${where.propertyName}` : ON_THE_PROPERTY;
}

/** A zone with hunters sharing zone only in it: "Zone 3 · occupied (Dale, Jim)". */
export const zoneOccupiedLabel = (zoneName: string, hunters: readonly string[]) =>
  `${zoneName} · occupied (${hunters.join(', ')})`;

// ---- Occupied zones (owner rule 2026-12-08) ----
// Under Zone only a zone with a hunter sharing zone only in it is occupied: its stands are taken
// and check-in there follows the taken-stand rule (it can't be picked). The words below are the
// taken stand's, said of a zone.

/** "Dale B.", "Dale B. and Jim", "Dale B. and 2 others": who is in a stand or zone. */
export function huntersNamed(hunters: readonly string[]): string {
  const [first = '', ...rest] = hunters;
  if (rest.length === 0) return first;
  if (rest.length === 1) return `${first} and ${rest[0]}`;
  return `${first} and ${pluralize(rest.length, 'other')}`;
}

/** A taken stand's or occupied zone's line: "Dale B. is here", "Dale B. and Jim are here". */
export const hereNow = (hunters: readonly string[]) =>
  `${huntersNamed(hunters)} ${hunters.length > 1 ? 'are' : 'is'} here`;

/**
 * A stand in an occupied zone: taken, with no name on it (which stand would say where that hunter
 * is; the zone's own label names who is in the zone).
 */
export const STAND_IN_OCCUPIED_ZONE = 'Taken: in an occupied zone';

/** Check In refused in an occupied zone, the title: "Creek Bottom is taken". */
export const zoneTakenTitle = (zoneName: string) => `${zoneName} is taken`;

/** Under the title: who is hunting there, and what to do instead. */
export const zoneTakenDetail = (hunters: readonly string[]) =>
  `${hereNow(hunters)}. Pick another zone or stand, or message them.`;

/** The slide's reason while the place picked is in an occupied zone. */
export const ZONE_TAKEN_REASON = 'This zone is taken';

/** The helpful action beside a refusal: "Message Dale B." (opens a direct message). */
export const messageHunter = (name: string) => `Message ${name}`;

// ---- Which app versions know the policy ----

/**
 * What an app version can do that the club needs to know before it offers something: a member's
 * app reports its level with the club sync (Member.appLevel). Levels only go up.
 */
export const APP_FEATURE_LEVELS = {
  /** Knows the club's location policy (Milestone 17): never shares exact under Zone only. */
  locationPolicy: 1,
} as const;
/** This build's level: the highest it knows. */
export const APP_FEATURE_LEVEL = Math.max(...Object.values(APP_FEATURE_LEVELS));

/** Whether an app at this level (none reported: 0) would keep sharing exact location under Zone only. */
export const appBehindForZoneOnly = (appLevel: number | undefined): boolean =>
  (appLevel ?? 0) < APP_FEATURE_LEVELS.locationPolicy;

/**
 * Members whose app has not said it knows the location policy (an older app would keep sharing
 * exact location under Zone only). Zone only is offered once this is empty (owner question 5).
 */
export const membersBehindForZoneOnly = <M extends { appLevel?: number | undefined }>(
  members: readonly M[],
): M[] => members.filter((m) => appBehindForZoneOnly(m.appLevel));

/** What Zone only asks of a club, wherever it holds something up. */
const ZONE_ONLY_NEEDS_LATEST_APP = `${LOCATION_POLICY_LABELS.zone} needs the latest app on every member's phone.`;

/**
 * Why Zone only is not offered yet: who must open the latest app, by name where the roster is at
 * hand (the editors), else how many (the club API's refusal, which never carries names).
 */
export const zoneOnlyWaitsFor = (who: number | readonly string[]) =>
  `${ZONE_ONLY_NEEDS_LATEST_APP} Waiting for ${
    typeof who === 'number' ? pluralize(who, 'member') : who.join(', ')
  }: each opens the app once with signal.`;

/**
 * Said to someone joining a club under Zone only from an app that has not said it knows the
 * policy (the club API's `app_update_required`, and the app's words for it).
 */
export const ZONE_ONLY_UPDATE_TO_JOIN = `${ZONE_ONLY_NEEDS_LATEST_APP} Update the app, then open it once with signal to join.`;

/**
 * Said to an admin adding someone, or restoring an expired guest pass, under Zone only when that
 * person's app has not said it knows the policy: they join with a Club QR code instead.
 */
export const ZONE_ONLY_ADD_BY_INVITE = `${ZONE_ONLY_NEEDS_LATEST_APP} Their app has not said it does: send them a Club QR code, and they join from the latest app.`;
