import { clubChannelSet, encodeJoinUrl, generatePartyChannelSet } from '@huntclub/mesh';
import { seededRandom } from '@huntclub/mesh/testing';
import { recordId } from '@huntclub/shared/memoryClub';
import { createMemoryClubApi, type MemoryClubData } from '@huntclub/shared/testing';
import {
  type Zone,
  BASEMAPS,
  ClubApiRequestError,
  type ClubApiClient,
  DAY_MS,
  ENTITLEMENT_GRACE_DAYS,
  type MapPack,
  mapPackKey,
  type Member,
  type Polygon,
  type Property,
  type StandCreate,
  type Stand,
  type Club,
  type ClubSession,
  type ClubApiError,
  type RedeemInviteError,
  APP_FEATURE_LEVEL,
  type LocationPolicy,
  type SubscriptionStatus,
} from '@huntclub/shared';

import { fixedClubSession } from '../club/fixedSession';
import { TEST_ENTITLEMENT } from './entitlementKeys';

export const CLUB_ID = '00000000-0000-4000-8000-00000000c1ab';
export const USER_ID = '00000000-0000-4000-8000-0000000000aa';
/** Another account signed in on the same phone. */
export const OTHER_USER_ID = '00000000-0000-4000-8000-0000000000bb';
export const INVITE_TOKEN = 'ab'.repeat(32);
const ISO = '2026-11-26T00:00:00.000Z';

/** The club's radio key as the club API sends it to admins (base64). A test key, not a secret. */
export const CLUB_CHANNEL_KEY = Buffer.from(seededRandom(7)(32)).toString('base64');

/**
 * A Club QR code link as the admin's app builds it (the mesh package's one builder); with
 * `clubName`, the link names its club as the web admin's codes do; `channelKey` gives another
 * club its own radio key.
 */
export function clubJoinUrl(
  clubId = CLUB_ID,
  inviteToken = INVITE_TOKEN,
  clubName?: string,
  channelKey = CLUB_CHANNEL_KEY,
  /** The club's location policy, as a newer Club QR code carries it. */
  policy?: LocationPolicy,
): string {
  return encodeJoinUrl({
    channelSet: clubChannelSet(channelKey),
    target: {
      kind: 'club',
      clubId,
      inviteToken,
      ...(clubName ? { clubName } : {}),
      ...(policy ? { policy } : {}),
    },
  });
}

/** Another hunter on the club's roster: `n` makes their account id. */
export function rosterMember(
  n: number,
  displayName: string,
  initials: string,
  role: Member['role'] = 'member',
): Member {
  return {
    clubId: CLUB_ID,
    userId: `00000000-0000-4000-8000-b${String(n).padStart(11, '0')}`,
    displayName,
    initials,
    role,
    createdAt: ISO,
    updatedAt: ISO,
  };
}

export const partyJoinUrl = () =>
  encodeJoinUrl({
    channelSet: generatePartyChannelSet({ random: seededRandom(8) }),
    target: { kind: 'party', partyId: 'p1' },
  });

export function stand(meshId: number, name: string): Stand {
  return {
    id: recordId('', meshId),
    clubId: CLUB_ID,
    meshId,
    name,
    type: 'ladder',
    lat: 40,
    lon: -90,
    active: true,
    createdAt: ISO,
    updatedAt: ISO,
  };
}

/** A new stand's fields as the admin's map editor saves them (club/edits.ts StandFields). */
export const FIELD_BLIND = {
  name: 'Field Blind',
  type: 'ground_blind',
  lat: 40.001,
  lon: -90.002,
} as const satisfies Pick<StandCreate, 'name' | 'type' | 'lat' | 'lon'>;

/** A club zone as the API lists it: `meshId` makes its id, `over` its name and shape. */
export function zone(meshId: number, over: Pick<Zone, 'name' | 'boundary'>): Zone {
  return {
    id: recordId('a', meshId),
    clubId: CLUB_ID,
    meshId,
    active: true,
    createdAt: ISO,
    updatedAt: ISO,
    ...over,
  };
}

/** The id of the club's first property (`property(1, …)`), which map packs cover by default. */
export const PROPERTY_ID = recordId('d', 1);

/** A club property as the API lists it: `meshId` makes its id, `over` its name and line. */
export function property(
  meshId: number,
  over: Pick<Property, 'name' | 'boundary'> & Partial<Property>,
): Property {
  return {
    id: recordId('d', meshId),
    clubId: CLUB_ID,
    meshId,
    active: true,
    createdAt: ISO,
    updatedAt: ISO,
    ...over,
  };
}

/** A club map pack as the API lists it (of the first property): ready unless `over` says otherwise. */
export function mapPack(id: string, over: Partial<MapPack> = {}): MapPack {
  return {
    id,
    clubId: CLUB_ID,
    propertyId: PROPERTY_ID,
    bounds: [-94.1, 45.9, -93.9, 46.1],
    minZoom: 10,
    maxZoom: 16,
    source: BASEMAPS.topo.source,
    s3Key: mapPackKey(CLUB_ID, id),
    status: 'ready',
    sizeBytes: 48_000_000,
    builtAt: '2026-11-20T08:00:00.000Z',
    createdAt: ISO,
    updatedAt: ISO,
    ...over,
  } as MapPack;
}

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
}

/** A plan on until `featuresUntil` (its entitlement's), as Stripe last reported it. */
const planUntil = (clubId: string, featuresUntil: string, status: SubscriptionStatus) => ({
  clubId,
  stripeCustomerId: 'cus_test',
  stripeSubscriptionId: 'sub_test',
  planId: 'club_standard',
  status,
  paidThrough: new Date(Date.parse(featuresUntil) - ENTITLEMENT_GRACE_DAYS * DAY_MS).toISOString(),
  createdAt: ISO,
  updatedAt: ISO,
});

/** The name this phone's account (Max) hunts under. */
export const PHONE_PROFILE = { displayName: 'Max', initials: 'MX' } as const;

/** This phone's account (Max) on the club's roster: a member, or with `admin` its admin. */
const phoneMember = (clubId: string, options: FakeClubOptions): Member => ({
  clubId,
  userId: USER_ID,
  ...PHONE_PROFILE,
  role: options.admin ? 'admin' : 'member',
  // This app already said it knows the location policy (sync reports it when behind).
  appLevel: options.appLevel ?? APP_FEATURE_LEVEL,
  createdAt: ISO,
  updatedAt: ISO,
});

/** The club the options describe, as the in-memory club service keeps it. */
function clubData(options: FakeClubOptions): MemoryClubData {
  const clubId = options.clubId ?? CLUB_ID;
  const club: Club = {
    id: clubId,
    name: options.name ?? 'Oak Ridge',
    ...(options.createdBy ? { createdBy: options.createdBy } : {}),
    region: 'US',
    overdueGraceMinutes: 30,
    createdAt: ISO,
    updatedAt: ISO,
  };
  const others = (options.others ?? []).map((m) => ({ ...m }));
  const { featuresUntil, zoneOnlyWaits, harvestRefusal, redeemRefusal } = options;
  const data: MemoryClubData = {
    club,
    members: [phoneMember(clubId, options), ...others],
    ...(options.onRoster ? {} : { awaitingInvite: true }),
    invites: [],
    plans: [],
    harvests: [],
    properties: [
      ...(options.boundary ? [property(1, { name: club.name, boundary: options.boundary })] : []),
      ...(options.properties ?? []).map((p) => ({ ...p })),
    ],
    // Another club (`clubId`) has none by default: the sample stands' ids are Oak Ridge's.
    stands:
      options.stands ?? (options.clubId ? [] : [stand(1, 'Creek Stand'), stand(2, 'Ridge Ladder')]),
    zones: (options.zones ?? []).map((a) => ({ ...a })),
    subscription: featuresUntil
      ? planUntil(clubId, featuresUntil, options.planStatus ?? 'active')
      : null,
    mapPacks: [],
    channelKey: CLUB_CHANNEL_KEY,
    ...(zoneOnlyWaits ? { zoneOnlyWaits } : {}),
    ...(harvestRefusal ? { harvestRefusal } : {}),
    ...(redeemRefusal ? { redeemRefusal } : {}),
  };
  // The club service builds packs between syncs: its list is the test's as it is now.
  const packs = options.mapPacks;
  if (packs) Object.defineProperty(data, 'mapPacks', { get: packs, enumerable: true });
  return data;
}

/**
 * The club API's calls as jest mocks. A test reads the club's records with no club id
 * (`api.listStands()`: the fake's own club answers), so the list calls' arguments are optional.
 */
type MockedClubApi = {
  [K in keyof ClubApiClient]: K extends `list${string}`
    ? ClubApiClient[K] extends (...args: infer A) => infer R
      ? jest.MockedFunction<(...args: Partial<A>) => R>
      : never
    : jest.MockedFunction<ClubApiClient[K]>;
};

/** Each fake's club data and signal (read at each call: a test may take it away), for fakeClubsApi. */
const fakes = new WeakMap<object, { data: MemoryClubData; isOffline: () => boolean }>();

/** The in-memory club service over `data` as this phone's account, every call a jest mock. */
function mockedClubApi(data: MemoryClubData, isOffline: () => boolean) {
  const client = createMemoryClubApi(data, {
    userId: USER_ID,
    signEntitlement: TEST_ENTITLEMENT.sign,
  });
  const mocks = Object.fromEntries(
    Object.entries(client).map(([name, call]) => [
      name,
      jest.fn(async (...args: unknown[]) => {
        if (isOffline()) throw new ClubApiRequestError('network', 0);
        return (call as (...args: unknown[]) => unknown)(...args);
      }),
    ]),
  ) as unknown as MockedClubApi;
  fakes.set(mocks, { data, isOffline });
  return mocks;
}

/**
 * The in-memory club service (createMemoryClubApi) with one club ("Oak Ridge"); every method is
 * a jest mock. The phone's account is a member, or with `admin` the club's admin, who may change
 * its properties, stands and zones and read its radio key. The account is on the roster once it
 * redeems an invite, or from the start with `onRoster` (e.g. the admin who set the club up on
 * the web).
 */
export function fakeClubApi(options: FakeClubOptions = {}) {
  return mockedClubApi(clubData(options), () => options.offline === true);
}

/**
 * The club service for an account in several clubs (the club switcher, job A19), each a
 * fakeClubApi with its own `clubId`: a call about a club goes to that club's, GET /me/clubs lists
 * them all, and Create club adds a club made by USER_ID, its admin, up to the club limit.
 */
export function fakeClubsApi(...clubs: ReturnType<typeof fakeClubApi>[]) {
  const [first, ...rest] = clubs.map((club) => fakes.get(club)!);
  first!.data.otherClubs = rest.map((club) => club.data);
  return mockedClubApi(first!.data, first!.isOffline);
}

/** A session stub: signed in (as `userId`, USER_ID by default) or not, no network. */
export function fakeSession(signedIn: boolean, userId: string = USER_ID): ClubSession {
  return {
    ...fixedClubSession(signedIn, userId),
    requestCode: jest.fn(),
    confirmCode: jest.fn(),
    signOut: jest.fn(async () => undefined),
  } as unknown as ClubSession;
}

/** The club tests' keystore: the one in-memory SecureStorage (memorySecureStorage.ts). */
export { memorySecureStorage } from './memorySecureStorage';
