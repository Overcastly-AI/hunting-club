import type { ChannelSet } from '@huntclub/mesh';
import type {
  Zone,
  ZoneCreate,
  ZoneUpdate,
  StandCreate,
  StandUpdate,
  Club,
  ClubCreateRequest,
  ClubUpdate,
  Harvest,
  Invite,
  InviteCreate,
  MapPack,
  MapPackRequestResponse,
  Plan,
  Member,
  MemberAccessUpdate,
  MemberProfileUpdate,
  MyClub,
  Property,
  PropertyCreate,
  PropertyUpdate,
  Stand,
  Subscription,
  BasemapId,
  BillingInterval,
  ContactMessagePage,
  CompPlan,
  CompPlanGrant,
  SiteVisitsReport,
  GeocodeResult,
} from '@huntclub/shared';

/**
 * The signed-in person runs no club yet (GET /me/clubs lists none they administer), so
 * there is nothing to ask the club API about. Pages show "Create your club first".
 */
export class NoClubError extends Error {
  constructor() {
    super('No club yet');
    this.name = 'NoClubError';
  }
}

/**
 * The club API refused the selected club to this account (403) and the account administers
 * no other club: e.g. it was removed, or another account chose the club on this browser.
 * The choice is already dropped; pages say "You don't have access to this club".
 */
export class NoClubAccessError extends Error {
  constructor() {
    super('No access to this club');
    this.name = 'NoClubAccessError';
  }
}

/**
 * A read only the club's admins may make (its plan, its invites), asked for by a member of the
 * club who is not one: not sent, since the club API would refuse it (403 forbidden). The club
 * stays chosen; pages say only the club's admins see it.
 */
export class AdminOnlyError extends Error {
  constructor() {
    super('Only club admins see this');
    this.name = 'AdminOnlyError';
  }
}

/**
 * What the admin pages need from the club API. Every entity is the shared wire type from
 * @huntclub/shared (never a local copy). api/admin.ts implements it over the shared
 * typed client (createClubApiClient).
 */
export interface ClubApi {
  getClub(): Promise<Club | null>;
  /**
   * Every club the signed-in person belongs to, with their membership (GET /me/clubs): the club
   * switcher's list. With no connection, the clubs listed last.
   */
  listMyClubs(): Promise<readonly MyClub[]>;
  /** The club chosen on this device (the club switcher), if any; no call. */
  currentClubId(): string | null;
  /**
   * Club switcher: works with another of the account's clubs from now on, kept on this device.
   * Needs no connection (it is one of the clubs listed already); the radio is never touched.
   */
  selectClub(clubId: string): Promise<void>;
  /** Forgets everything kept for the signed-in account (its selected club). On sign-out. */
  forgetUser(): void;
  /**
   * Deletes the signed-in account (Delete account). Refused with `sole_admin` (the error's
   * `clubs`) while it is the only admin of a club that needs one; then nothing is deleted.
   */
  deleteMyAccount(): Promise<void>;
  createClub(request: ClubCreateRequest): Promise<Club>;
  /** Admins: the club's own settings (its location policy). */
  updateClub(patch: ClubUpdate): Promise<Club>;
  /** The club's properties (each with its line, acreage and map pack). */
  listProperties(): Promise<readonly Property[]>;
  /** Admins: adds, renames, redraws and removes properties (the shared rule checks them first). */
  createProperty(property: PropertyCreate): Promise<Property>;
  updateProperty(id: string, patch: PropertyUpdate): Promise<Property>;
  deleteProperty(id: string): Promise<void>;
  listMembers(): Promise<readonly Member[]>;
  /** The signed-in person's own name and initials in the club (any member may change theirs). */
  updateMyProfile(patch: MemberProfileUpdate): Promise<Member>;
  /** Admins: anyone's name and initials (the account menu follows when it is their own). */
  updateMemberProfile(userId: string, patch: MemberProfileUpdate): Promise<Member>;
  /** Admins: a member's role and guest pass end (the club keeps one admin: `last_admin`). */
  setMemberAccess(userId: string, access: MemberAccessUpdate): Promise<Member>;
  /** Admins: takes someone off the roster; invites made before now can't bring them back. */
  removeMember(userId: string): Promise<void>;
  /**
   * Leave club: the signed-in person comes off the club's roster. The club's only admin is
   * refused (`sole_admin` while others are on it, `last_admin` alone). Then the club is forgotten.
   */
  leaveClub(): Promise<void>;
  /**
   * Admins: Delete club, and everything the club service keeps for it. Refused with
   * `plan_active` while its plan still bills. Then the club is forgotten.
   */
  deleteClub(): Promise<void>;
  /**
   * The signed-in person's own membership of the club (name, initials), from GET /me/clubs,
   * which the club lookup already loads: no extra call. Null when they have no club.
   */
  getMyMembership(): Promise<Member | null>;
  /** Admins: the club's invites, used or not (for Needs you on My club). AdminOnlyError else. */
  listInvites(): Promise<readonly Invite[]>;
  createInvite(request: InviteCreate): Promise<Invite>;
  /** Admins: revokes an unused invite; its QR code no longer lets anyone join. */
  revokeInvite(inviteId: string): Promise<void>;
  /** The club radio channel an invite QR carries (from the club secret). */
  getClubChannelSet(): Promise<ChannelSet>;
  /**
   * Admins: Reset club key. A new radio key made in this browser goes to the club; every Club QR
   * code made before it stops working. The key never comes back to the page.
   */
  resetClubKey(): Promise<void>;
  /**
   * A street address on the club's map (Search for a place), through the club API's geocode
   * route: the browser cannot ask the Census itself (no CORS headers).
   */
  searchAddress: (address: string) => Promise<readonly GeocodeResult[]>;
  listStands(): Promise<readonly Stand[]>;
  listZones(): Promise<readonly Zone[]>;
  /** Admins: places, moves, renames, retypes and removes stands (the shared schemas check them). */
  createStand(stand: StandCreate): Promise<Stand>;
  updateStand(id: string, patch: StandUpdate): Promise<Stand>;
  deleteStand(id: string): Promise<void>;
  /** Admins: draws, renames, redraws and removes zones (the shared shape rule checks them). */
  createZone(zone: ZoneCreate): Promise<Zone>;
  updateZone(id: string, patch: ZoneUpdate): Promise<Zone>;
  deleteZone(id: string): Promise<void>;
  /** Admins: the club's plan (null: none yet). AdminOnlyError for anyone else. */
  getSubscription(): Promise<Subscription | null>;
  /** Admins: whether the club's next Checkout starts with the free trial (once per club and creator). */
  getTrialAvailable(): Promise<boolean>;
  /**
   * Admins: when the club's last Checkout started, while it is still open (isCheckoutOpen), so
   * Billing says the payment is being confirmed instead of offering a second one.
   */
  getCheckoutStartedAt(): Promise<string | undefined>;
  /** Stripe's customer portal URL for the club's subscription (admins only). */
  openBillingPortal(): Promise<string>;
  /** Harvests in the club the admin may see (theirs, plus everyone's shared ones). */
  listHarvests(): Promise<readonly Harvest[]>;
  /** The club's offline map packs (one per property and basemap). */
  listMapPacks(): Promise<readonly MapPack[]>;
  /** Starts building a pack of one property for one basemap; resolves to the estimate. */
  requestMapPack(propertyId: string, basemap: BasemapId): Promise<MapPackRequestResponse>;
  /** Plans on sale (active only). */
  listPlans(): Promise<readonly Plan[]>;
  /** Starts Stripe Checkout (with the free trial if still available); resolves to the Stripe page to open. */
  startCheckout(planId: string, interval: BillingInterval): Promise<string>;
  /** Whether the signed-in account is an operator (the product owner): the Operator area shows. */
  isOperator(): Promise<boolean>;
  /** Operators only: the site's contact messages, newest first; `cursor` is a page's `next`. */
  listContactMessages(cursor?: string): Promise<ContactMessagePage>;
  /** Operators only: the site's visit counts for the last `days` UTC days, and top referrers. */
  getSiteVisits(days?: number): Promise<SiteVisitsReport>;
  /** Operators only: the clubs on a complimentary pilot plan, by last day. */
  listCompPlans(): Promise<readonly CompPlan[]>;
  /** Operators only: gives a club the club plan free through `until` (no Stripe, no card). */
  grantCompPlan(request: CompPlanGrant): Promise<CompPlan>;
}
