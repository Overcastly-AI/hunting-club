import type {
  ClubApiError,
  MapPack,
  Member,
  Polygon,
  Property,
  RedeemInviteError,
  Stand,
  SubscriptionStatus,
  Zone,
} from '@huntclub/shared';

/** What fakeClubApi's club is like (each default as described). */
export interface FakeClubOptions {
  /** The club's plan is on until then (no plan by default). */
  featuresUntil?: string;
  /** The plan's Stripe status, with `featuresUntil` (active by default). */
  planStatus?: SubscriptionStatus;
  /** Every call fails as with no signal. */
  offline?: boolean;
  /** The club's map packs as the club service lists them now (none by default). */
  mapPacks?: () => MapPack[];
  /** The phone's account is the club's admin (a member by default). */
  admin?: boolean;
  /** The club's zones (none by default). */
  zones?: Zone[];
  /** The club's properties (none by default). */
  properties?: Property[];
  /** Shorthand for one property named after the club with this line (PROPERTY_ID). */
  boundary?: Polygon;
  /**
   * The club's stands (Creek Stand and Ridge Ladder by default, none for another `clubId`; none
   * for a club not yet set up).
   */
  stands?: Stand[];
  /** Already on the club's roster (no invite needed). */
  onRoster?: boolean;
  /** The rest of the club's roster (rosterMember); just this phone's account by default. */
  others?: Member[];
  /** The club refuses the invite, as the club API does (an expired invite, the plan off, …). */
  redeemRefusal?: RedeemInviteError;
  /** The app level the club has for this account (this build's by default). */
  appLevel?: number;
  /** Members whose app is too old for Zone only: the club refuses it, as the club API does. */
  zoneOnlyWaits?: number;
  /** The club refuses a harvest upload with this code (e.g. forbidden: membership not active). */
  harvestRefusal?: ClubApiError;
  /** Another club than Oak Ridge (CLUB_ID): its id and name (fakeClubsApi). */
  clubId?: string;
  name?: string;
  /** The account that made the club (none by default). */
  createdBy?: string;
  /** The club's IANA time zone (none by default: a club saved before club time zones). */
  timeZone?: string;
}

/** Invite refusals the club gives that no retry gets past (not a sign-in, not an app update). */
export const REFUSED_INVITES = [
  'invite_not_found',
  'invite_expired',
  'invite_used_up',
  'club_inactive',
  'club_full',
  'member_removed',
] as const satisfies readonly RedeemInviteError[];
