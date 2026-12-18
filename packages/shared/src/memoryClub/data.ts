// What the in-memory club service (createMemoryClubApi) keeps: every club as plain data, which
// the tests and the web admin's demo set up and read back. All its state lives here.
import type { ClubApiError, RedeemInviteError } from '../enums';
import type { ContactMessageRecord, SiteVisitsReport } from '../operator';
import type { GeocodeResult } from '../map/geocode';
import type {
  Club,
  Harvest,
  Invite,
  MapPack,
  Member,
  Plan,
  Property,
  Stand,
  Subscription,
  Zone,
} from '../club/club';
import { isDerivedMeshId } from '../meshIds';
import { ClubApiRequestError } from '../api/apiClient';

/** One club as the in-memory club service keeps it (valid shared wire types). */
export interface MemoryClubData {
  club: Club | null;
  members: Member[];
  /** Invites made (createInvite adds one). */
  invites: Invite[];
  /** The club's properties (each with its line and its own map packs). */
  properties: Property[];
  stands: Stand[];
  zones: Zone[];
  subscription: Subscription | null;
  /** False once the club's free trial is used: Checkout starts without one. Default true. */
  trialAvailable?: boolean;
  plans: Plan[];
  harvests: Harvest[];
  mapPacks: MapPack[];
  /** False until the owner sets up Stripe prices: Checkout answers 503 not_configured. */
  paymentsConfigured?: boolean;
  /** When the club's last Checkout started (startCheckout): another waits while it is open. */
  checkoutStartedAt?: string;
  /** The street addresses the geocode route knows (the Census's words); none when left out. */
  addresses?: GeocodeResult[];
  /** The club's radio key (base64): a fresh random one, kept here, when left out. */
  channelKey?: string;
  /** The club key's version: 1 until Reset club key (resetClubKey) puts it up by one. */
  keyVersion?: number;
  /** The signed-in account is an operator (the product owner): the Operator area shows. */
  operator?: boolean;
  /** The site's contact messages, as the site-forms Lambda stored them (operators read them). */
  contactMessages?: ContactMessageRecord[];
  /**
   * The signed-in person's other clubs (job A19), each as the club service keeps it, listed by
   * GET /me/clubs after this one. Create club with a club already here adds one.
   */
  otherClubs?: MemoryClubData[];
  /** The site's visit counts (POST /pageview stores them; operators read the report). */
  siteVisits?: SiteVisitsReport;
  /**
   * The signed-in account is on the roster but not yet in its own list of clubs (GET /me/clubs):
   * it has the Club QR code and has not redeemed the invite yet (redeemInvite lists the club).
   */
  awaitingInvite?: boolean;
  /** The club refuses the invite, as the club API does (an expired invite, the plan off, …). */
  redeemRefusal?: RedeemInviteError;
  /** Members whose app is too old for Zone only: the club refuses it, as the club API does. */
  zoneOnlyWaits?: number;
  /** The club refuses a harvest upload with this code (e.g. forbidden: membership not active). */
  harvestRefusal?: ClubApiError;
}

/** A club the signed-in person has just created beside the ones they are in. */
export const newClubData = (plans: Plan[]): MemoryClubData => ({
  club: null,
  members: [],
  invites: [],
  properties: [],
  stands: [],
  zones: [],
  subscription: null,
  plans,
  harvests: [],
  mapPacks: [],
});

/** The club service's 404. */
export const notFound = () => new ClubApiRequestError('not_found', 404);

/** The one with `id` among `places`, or the club service's 404. */
export function found<P extends { id: string }>(places: readonly P[], id: string): P {
  const place = places.find((p) => p.id === id);
  if (!place) throw notFound();
  return place;
}

/** An id the club service gives a new record: a kind's `letter`, then `n`. */
export const recordId = (letter: string, n: number) =>
  `00000000-0000-4000-8000-${letter}${String(n).padStart(12 - letter.length, '0')}`;

/**
 * A new place saved once, as the club API does (club-data places.ts createOnce): a create sent
 * again with the phone's id returns the place as saved.
 */
export function createdOnce<P extends { id: string }>(
  places: readonly P[],
  id: string | undefined,
  make: () => P,
): P {
  const saved = id === undefined ? undefined : places.find((p) => p.id === id);
  return saved ?? make();
}

/**
 * The mesh id the club API gives a new place (club-data places.ts, by the shared rule): the
 * derived id its phone proposed unless another place has it, else the next counted one (here
 * after the highest counted id, or `from`).
 */
export function keptOrCounted(
  places: readonly { meshId: number }[],
  proposed: number | undefined,
  from: number,
): number {
  if (proposed !== undefined && !places.some((p) => p.meshId === proposed)) return proposed;
  const counted = places.map((p) => p.meshId).filter((id) => !isDerivedMeshId(id));
  return Math.max(from, ...counted) + 1;
}

/** Optional fields as a parsed patch has them (zod leaves out the ones not sent). */
export type Patch<T> = { [K in keyof T]?: T[K] | undefined };

/** `record` with the fields `patch` sends over it. */
export const patched = <T extends object>(record: T, patch: Patch<T>): T => ({
  ...record,
  ...patch,
});

/** `length` random bytes from the platform's secure source. */
export const randomBytes = (length: number) => crypto.getRandomValues(new Uint8Array(length));
