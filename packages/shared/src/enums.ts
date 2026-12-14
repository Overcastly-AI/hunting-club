// Domain enums: the single source of truth for every value list the app, web admin,
// Lambdas and club-data store or send. Hand-written; nothing generates these.
// Values are stored in DynamoDB and sent over the API, so never rename one.
// No schema library here (their zod schemas are enumSchemas.ts): the web admin's first render
// reads the labels without loading zod.
import { pluralize } from './freshness';

export const MEMBER_ROLES = ['admin', 'member', 'guest'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** Roles an invite may grant (never admin: admins are promoted by another admin). */
export type InviteRole = Exclude<MemberRole, 'admin'>;
export const INVITE_ROLES: readonly InviteRole[] = MEMBER_ROLES.filter(
  (role): role is InviteRole => role !== 'admin',
);

/** Each role in plain words, for the app and the club admin. Display only. */
export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  admin: 'Admin',
  member: 'Member',
  guest: 'Guest',
};

export const STAND_TYPES = ['tree_stand', 'ladder', 'ground_blind'] as const;
export type StandType = (typeof STAND_TYPES)[number];

/**
 * Icon (PascalCase name) for each stand type, the same in the app (lucide-react-native) and the
 * club admin (lucide-react): a Lucide icon, or for a ladder stand, which Lucide has none for,
 * `LadderStand`, made from @huntclub/design's `LADDER_STAND_GLYPH`. Display only.
 */
export const STAND_TYPE_ICON_NAMES = {
  tree_stand: 'TreePine',
  ladder: 'LadderStand',
  ground_blind: 'Tent',
} as const satisfies Record<StandType, string>;
export type StandTypeIconName = (typeof STAND_TYPE_ICON_NAMES)[StandType];

/** Words shown and read aloud for each stand type, in the app and the club admin. */
export const STAND_TYPE_LABELS: Record<StandType, string> = {
  tree_stand: 'Tree stand',
  ladder: 'Ladder stand',
  ground_blind: 'Ground blind',
};

/**
 * A club stand's state, in the app (stand list and map markers) and the club admin. Open stands
 * are offered at check-in ("Available"); closed ones are hidden from it (the stand's `active`
 * flag). Who sits in a stand travels only over the mesh, never to the club service.
 */
export const STAND_STATUS_LABELS = { open: 'Available', closed: 'Closed' } as const;

/**
 * A zone's stand count: a stand is in the zone it stands in (`standZoneId`, Milestone 16; it was
 * assigned before, UAT 12-03), so the count says where ("2 stands in it"), and none reads
 * "No stands in it", never "0 stands".
 */
export const zoneStandsLabel = (count: number) =>
  count === 0 ? 'No stands in it' : `${pluralize(count, 'stand')} in it`;

/**
 * A club's location policy (docs/SPEC.md "Location privacy"): what a checked-in hunter shares.
 * `exact`: everyone shares their exact location (the default, and every free party's).
 * `zone`: only the property and zone, unless the hunter turns on Show my exact location. The same
 * keys say what one hunter shares (a CheckIn's `share`). Wire codes: @huntclub/mesh
 * LOCATION_SHARE_CODES.
 */
export const LOCATION_POLICIES = ['exact', 'zone'] as const;
export type LocationPolicy = (typeof LOCATION_POLICIES)[number];
/** Owner rule (2026-12-08): a new club starts at Exact location; exact is the lowest level. */
export const DEFAULT_LOCATION_POLICY: LocationPolicy = 'exact';

/** Harvest sex keys. Their wire codes live in @huntclub/mesh (HARVEST_SEX_CODES). */
export const HARVEST_SEXES = ['male', 'female', 'unknown'] as const;
export type HarvestSex = (typeof HARVEST_SEXES)[number];

/** Mirrors Stripe's subscription.status values; written only by the webhook Lambda. */
export const SUBSCRIPTION_STATUSES = [
  'incomplete',
  'incomplete_expired',
  'trialing',
  'active',
  'past_due',
  'unpaid',
  'canceled',
  'paused',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Each subscription status in plain words (Billing, My club and Needs you). */
export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  incomplete: 'Payment not finished',
  incomplete_expired: 'Payment expired',
  trialing: 'Trial',
  active: 'Active',
  past_due: 'Payment overdue',
  unpaid: 'Unpaid',
  canceled: 'Canceled',
  paused: 'Paused',
};

/**
 * The one definition of which subscription statuses keep club features unlocked.
 * past_due is the grace period before cancellation (SPEC "When a subscription lapses").
 */
export const ENTITLED_SUBSCRIPTION_STATUSES = [
  'trialing',
  'active',
  'past_due',
] as const satisfies readonly SubscriptionStatus[];

export function isEntitledStatus(status: SubscriptionStatus): boolean {
  return (ENTITLED_SUBSCRIPTION_STATUSES as readonly SubscriptionStatus[]).includes(status);
}

/**
 * Where a club's plan comes from: Stripe (paid, or its free trial), or a complimentary plan an
 * operator granted (product order item 9: the pilot clubs), with no card and no charge. Absent on
 * a stored subscription means Stripe.
 */
export const SUBSCRIPTION_SOURCES = ['stripe', 'comp'] as const;
export type SubscriptionSource = (typeof SUBSCRIPTION_SOURCES)[number];

/** A complimentary plan (an operator's grant), whatever its status. */
export const isCompPlan = (subscription: { source?: SubscriptionSource | undefined }) =>
  subscription.source === 'comp';

/** Statuses a Stripe subscription never leaves (a new subscription is needed instead). */
export const TERMINAL_SUBSCRIPTION_STATUSES = [
  'canceled',
  'incomplete_expired',
] as const satisfies readonly SubscriptionStatus[];

export function isTerminalStatus(status: SubscriptionStatus): boolean {
  return (TERMINAL_SUBSCRIPTION_STATUSES as readonly SubscriptionStatus[]).includes(status);
}

/** Reasons an invite redemption is refused. */
export const REDEEM_INVITE_ERRORS = [
  'not_authenticated',
  'invite_not_found',
  'invite_expired',
  'invite_used_up',
  'club_inactive',
  'club_full',
  /** The club needs a newer app than the joining one (Zone only: ZONE_ONLY_UPDATE_TO_JOIN). */
  'app_update_required',
  /**
   * An admin took this user off the club's roster after the invite was made: only a newer invite
   * lets them in again.
   */
  'member_removed',
] as const;
export type RedeemInviteError = (typeof REDEEM_INVITE_ERRORS)[number];

/**
 * Every error code the club API returns (the `code` of a club-data error). Clients
 * switch on these to show a message; HTTP status mapping lives with the Lambda API.
 */
export const CLUB_API_ERRORS = [
  ...REDEEM_INVITE_ERRORS,
  /** Signed in, a member of the club, but the club's rules don't let this member do it (admins only). */
  'forbidden',
  /**
   * The caller is not (or no longer) an active member of the club asked about: never on its
   * roster, taken off it, or a guest whose pass ended. Clients drop that club (isNoClubAccess);
   * `forbidden` keeps it, since the caller is still a member.
   */
  'no_club_access',
  'not_found',
  'conflict',
  /**
   * The club map (properties and zones) changed under the write on every try: nothing is wrong
   * with the change itself, so it can be sent again once the client has the club map as it is.
   */
  'map_changed',
  /**
   * Something the write checks (the roster, a harvest) changed under it. Nothing is wrong with the
   * request itself: sent again once the client has re-read it, it can pass.
   */
  'changed',
  'invalid',
  'last_admin',
  /**
   * DELETE /me: the caller is the only admin of a club that can't be left without one (its plan is
   * still on, or other members hunt there). The error names those clubs (ApiErrorBody `clubs`).
   * Leaving a club (DELETE their own membership) as its only admin while others are on it: the
   * same, naming that club.
   */
  'sole_admin',
  /**
   * DELETE /clubs/{id}: the club's plan is still on (trialing, active or past due, so it still
   * bills); it is canceled on Billing first (planKeepsClub).
   */
  'plan_active',
  /** The caller has created as many clubs as one account may (CLUBS_PER_USER_MAX). */
  'club_limit',
  /**
   * POST checkout: another Checkout for the club started moments ago and Stripe has not confirmed
   * it yet (isCheckoutOpen): a second one could charge the club twice. It can pass once it closes.
   */
  'checkout_open',
  /** A deployment setting (e.g. a plan's Stripe price) isn't configured yet. */
  'not_configured',
  /** A service the API asks for the caller (the Census geocoder) did not answer in time or well. */
  'upstream',
  /** The caller asked too often (the address search's per-account limit): later, it can pass. */
  'rate_limited',
  /** Unexpected server failure; details are only in the server log. */
  'internal',
] as const;
export type ClubApiError = (typeof CLUB_API_ERRORS)[number];

/**
 * Whether each club API error is its final answer: the same request sent again gets the same
 * answer, so a queued change is discarded and noted (the app's refusals.ts). Exhaustive, so a new
 * code needs a decision. The others (a sign-in to refresh, a setting not deployed yet, a failed
 * upstream or server) may pass, and the change waits queued, as for no signal or anything that is
 * not the club API's own answer (a timeout, a captive portal's page, a proxy's 408 or 407).
 */
const FINAL_CLUB_API_ERRORS: Record<ClubApiError, boolean> = {
  not_authenticated: false,
  invite_not_found: true,
  invite_expired: true,
  invite_used_up: true,
  club_inactive: true,
  club_full: true,
  app_update_required: true,
  member_removed: true,
  forbidden: true,
  no_club_access: true,
  not_found: true,
  conflict: true,
  map_changed: false,
  changed: false,
  invalid: true,
  last_admin: true,
  sole_admin: true,
  plan_active: true,
  club_limit: true,
  checkout_open: false,
  not_configured: false,
  upstream: false,
  rate_limited: false,
  internal: false,
};

/** The club API's own final answer (FINAL_CLUB_API_ERRORS); false for any other code. */
export const isFinalClubApiError = (code: string): boolean =>
  (CLUB_API_ERRORS as readonly string[]).includes(code) &&
  FINAL_CLUB_API_ERRORS[code as ClubApiError];
