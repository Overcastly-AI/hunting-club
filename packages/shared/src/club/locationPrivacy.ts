// Location privacy (docs/SPEC.md "Location privacy", owner rule 2026-12-08): the club's location
// policy, what one checked-in hunter shares under it, and the words for it. The one source for
// the phone (check-in, the radio's position sharing, the map), the club API (who may choose Zone
// only, and when) and the web admin. Pure, so it runs everywhere, offline.
//
// Owner rule: "Hunters may show exact location. The default is set by the admin. The lowest
// level is exact. If the club policy is exact, then no buddy can show zone only."
import { DEFAULT_LOCATION_POLICY, type LocationPolicy } from '../enums';
import { pluralize } from '../freshness';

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
 * The heading over `zoneOnlyWaitsFor`: an information line, not an error (UI review 2026-12-08:
 * nothing failed, the club waits on members' apps).
 */
export const ZONE_ONLY_WAITING_TITLE = `${LOCATION_POLICY_LABELS.zone} is waiting on app updates`;

/** "Ruth Keller", "you and Kelsey Jones", "you, Ruth Keller and Sam Ortiz". */
const andList = (items: readonly string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/**
 * Why Zone only is not offered yet: who must open the latest app, by name where the roster is at
 * hand (the editors), else how many (the club API's refusal, which never carries names). The
 * admin reading it is "you", never their own name (`you`: their app is behind too; UI review
 * 2026-12-09), so the names are only the others.
 */
export const zoneOnlyWaitsFor = (who: number | readonly string[], you = false) => {
  if (typeof who === 'number')
    return `${ZONE_ONLY_NEEDS_LATEST_APP} Waiting for ${pluralize(who, 'member')}: each opens the app once with signal.`;
  const names = you ? ['you', ...who] : who;
  const act = names.length > 1 ? 'each opens' : you ? 'open' : 'opens';
  return `${ZONE_ONLY_NEEDS_LATEST_APP} Waiting for ${andList(names)}: ${act} the app once with signal.`;
};

/**
 * The club API's refusal of Zone only while members' apps are behind (its `conflict`), when the
 * roster at hand did not show who: the same wait, in the client's own words (errorCopy).
 */
export const ZONE_ONLY_REFUSED = `${ZONE_ONLY_NEEDS_LATEST_APP} Each member opens the latest app once with signal, then try again.`;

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

// ---- Reset club key (docs/SPEC.md "Channels and onboarding") ----

/**
 * Reset club key, for admins only (web My club, the app's Club tab): a new radio key, so every
 * Club QR code made before it stops working. Only admins' phones fetch the key from the club API
 * (members never get it from the cloud), so every member scans the new code to get back on the
 * club radio; until they do, the radio cannot reach them, with or without signal. The words for
 * the row, its confirmation and what follows, the same on the web and the phone.
 */
export const RESET_CLUB_KEY = {
  /** Where it sits: with the club's QR codes, which it replaces. */
  section: 'Club QR codes',
  action: 'Reset club key',
  /** What it does, plainly (UI Director, 2026-12-11): the radio side first, then the fix. */
  hint: "Makes a new club radio key. Every member's radio drops off the club channel until they scan the new Club QR code.",
  title: 'Reset the club key?',
  /** What happens, one point each, in the order a hunter needs them. */
  effects: [
    'Every Club QR code made before now stops working, printed or shared.',
    "Each member scans the new Club QR code to get back on the club radio. Admins' phones pick up the new key at their next sync.",
    "Until a member scans it, their radio can't hear the club or be heard by it, even when nobody has signal. Best done when nobody is out hunting.",
    'Once scanned, the radio works with no signal, as before.',
  ],
  confirm: 'Reset club key',
  cancel: 'Keep the key',
  busy: 'Resetting…',
  done: 'Club key reset. Show members the new Club QR code.',
  /** Closes the phone's sheet once the key is reset. */
  closeDone: 'Done',
  failed: "Couldn't reset the club key. Check your signal and try again.",
} as const;

/**
 * After an admin switches the club to Zone only: Club QR codes printed or shared before the
 * switch still let an app from before Zone only join (docs/SPEC.md "Zone only Club QR codes"), so
 * the switch recommends Reset club key. "Reset key now" resets it at once (RESET_CLUB_KEY's
 * effects say what that means); "Not now" leaves the key as it is.
 */
export const ZONE_ONLY_RESET_PROMPT = {
  title: `${LOCATION_POLICY_LABELS.zone} is on. Reset the club key too?`,
  body: 'Club QR codes printed or shared before now still let an older app join the club radio and share exact locations. Resetting the club key makes every old code stop working.',
  reset: 'Reset key now',
  later: 'Not now',
} as const;

/** Reset club key asked on its own (`reset`), or right after the switch to Zone only (`zoneOnly`). */
export type ResetClubKeyAsk = 'reset' | 'zoneOnly';

/** The confirmation's words for each ask, the same on the web and the phone. */
export function resetClubKeyWords(ask: ResetClubKeyAsk) {
  const zoneOnly = ask === 'zoneOnly';
  return {
    title: zoneOnly ? ZONE_ONLY_RESET_PROMPT.title : RESET_CLUB_KEY.title,
    /** Why now, after the switch; none when asked on its own. */
    why: zoneOnly ? ZONE_ONLY_RESET_PROMPT.body : undefined,
    effects: RESET_CLUB_KEY.effects,
    confirm: zoneOnly ? ZONE_ONLY_RESET_PROMPT.reset : RESET_CLUB_KEY.confirm,
    cancel: zoneOnly ? ZONE_ONLY_RESET_PROMPT.later : RESET_CLUB_KEY.cancel,
  };
}
