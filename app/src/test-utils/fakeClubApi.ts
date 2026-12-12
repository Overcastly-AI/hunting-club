import { clubChannelSet, encodeJoinUrl, generatePartyChannelSet } from '@huntclub/mesh';
import { seededRandom } from '@huntclub/mesh/testing';
import { refuseOverClubLimit, routeClubCalls } from '@huntclub/shared/testing';
import {
  type Zone,
  type ZoneCreate,
  ZoneCreateSchema,
  type ZoneUpdate,
  ZoneUpdateSchema,
  BASEMAPS,
  ClubApiRequestError,
  type ClubSecretPutRequest,
  ClubSecretPutRequestSchema,
  type ClubApiClient,
  type ClubCreateRequest,
  ClubCreateRequestSchema,
  type MapPack,
  mapPackKey,
  type Member,
  type MemberProfileUpdate,
  type Polygon,
  lastAdminBlock,
  type MemberAccessUpdate,
  MemberAccessUpdateSchema,
  MemberProfileUpdateSchema,
  type Property,
  type PropertyCreate,
  PropertyCreateSchema,
  type PropertyUpdate,
  PropertyUpdateSchema,
  type Stand,
  type StandCreate,
  StandCreateSchema,
  type StandUpdate,
  StandUpdateSchema,
  type Club,
  type ClubSession,
  isDerivedMeshId,
  type ClubUpdate,
  ClubUpdateSchema,
  type ClubApiError,
  type Harvest,
  type HarvestCreate,
  harvestCreateSchemaAt,
  type HarvestUpdate,
  harvestUpdateSchemaAt,
  type RedeemInviteError,
  type RedeemInviteRequest,
  APP_FEATURE_LEVEL,
  zoneOnlyWaitsFor,
  type LocationPolicy,
  clubHoldsAdmin,
  leaveClubBlock,
} from '@huntclub/shared';

import { fixedClubSession } from '../club/fixedSession';
import { TEST_ENTITLEMENT } from './entitlementKeys';

export const CLUB_ID = '00000000-0000-4000-8000-00000000c1ab';
export const USER_ID = '00000000-0000-4000-8000-0000000000aa';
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
    id: `00000000-0000-4000-8000-${String(meshId).padStart(12, '0')}`,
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
    id: `00000000-0000-4000-8000-a${String(meshId).padStart(11, '0')}`,
    clubId: CLUB_ID,
    meshId,
    active: true,
    createdAt: ISO,
    updatedAt: ISO,
    ...over,
  };
}

/** The id of the club's first property (`property(1, …)`), which map packs cover by default. */
export const PROPERTY_ID = '00000000-0000-4000-8000-d00000000001';

/** A club property as the API lists it: `meshId` makes its id, `over` its name and line. */
export function property(
  meshId: number,
  over: Pick<Property, 'name' | 'boundary'> & Partial<Property>,
): Property {
  return {
    id: `00000000-0000-4000-8000-d${String(meshId).padStart(11, '0')}`,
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

/**
 * An in-memory club API with one club ("Oak Ridge"); every method is a jest mock. The phone's
 * account is a member, or with `admin` the club's admin, who may change its properties,
 * stands and zones and read its radio key (the shared schemas check what is sent, as the real
 * API does). The account is on the roster once it redeems an invite, or from the start with
 * `onRoster` (e.g. the admin who set the club up on the web).
 */
export function fakeClubApi(
  options: {
    featuresUntil?: string;
    offline?: boolean;
    mapPacks?: () => MapPack[];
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
  } = {},
) {
  const clubId = options.clubId ?? CLUB_ID;
  const member: Member = {
    clubId,
    userId: USER_ID,
    displayName: 'Max',
    initials: 'MX',
    role: options.admin ? 'admin' : 'member',
    // This app already said it knows the location policy (sync reports it when behind).
    appLevel: options.appLevel ?? APP_FEATURE_LEVEL,
    createdAt: ISO,
    updatedAt: ISO,
  };
  let joined = options.onRoster ?? false;
  /** The club's roster as the club API holds it (the admin's member actions change it). */
  const roster: Member[] = [member, ...(options.others ?? []).map((m) => ({ ...m }))];
  const findMember = (userId: string) => {
    const found = roster.find((m) => m.userId === userId);
    if (!found) throw new ClubApiRequestError('not_found', 404);
    return found;
  };
  const offline = <T>(value: () => T) =>
    jest.fn(async () => {
      if (options.offline) throw new ClubApiRequestError('network', 0);
      return value();
    });
  const club: Club = {
    id: clubId,
    name: options.name ?? 'Oak Ridge',
    ...(options.createdBy ? { createdBy: options.createdBy } : {}),
    region: 'US',
    overdueGraceMinutes: 30,
    createdAt: ISO,
    updatedAt: ISO,
  };
  const properties: Property[] = [
    ...(options.boundary ? [property(1, { name: club.name, boundary: options.boundary })] : []),
    ...(options.properties ?? []).map((p) => ({ ...p })),
  ];
  const findProperty = (id: string) => {
    const found = properties.find((p) => p.id === id);
    if (!found) throw new ClubApiRequestError('not_found', 404);
    return found;
  };
  // Another club (`clubId`) has none by default: the sample stands' ids are Oak Ridge's.
  const stands: Stand[] =
    options.stands ?? (options.clubId ? [] : [stand(1, 'Creek Stand'), stand(2, 'Ridge Ladder')]);
  const zones: Zone[] = (options.zones ?? []).map((a) => ({ ...a }));
  /** The harvests members shared with the club (createHarvest). */
  const harvests: Harvest[] = [];
  const findZone = (id: string) => {
    const found = zones.find((a) => a.id === id);
    if (!found) throw new ClubApiRequestError('not_found', 404);
    return found;
  };
  /** Only the admin changes the map; anyone else is refused, as by the club API. */
  const asAdmin = <A extends unknown[], T>(change: (...args: A) => T) =>
    jest.fn(async (...args: A) => {
      if (options.offline) throw new ClubApiRequestError('network', 0);
      if (!options.admin) throw new ClubApiRequestError('forbidden', 403);
      return change(...args);
    });
  /** Whether the club's plan still bills: its features are on (`featuresUntil`). */
  const livePlan = () => options.featuresUntil !== undefined;
  /** The club's radio key as the club API holds it (Reset club key changes it). */
  const secret = { channelKey: CLUB_CHANNEL_KEY, keyVersion: 1 };
  const api = {
    listPlans: offline(() => []),
    listMyClubs: offline(() => (joined ? [{ club, membership: member }] : [])),
    createClub: offline(() => {
      throw new ClubApiRequestError('forbidden', 403);
    }),
    getClub: offline(() => club),
    // An app from before properties sends its one line here: it saves to the first property.
    updateClub: asAdmin((_clubId: string, patch: ClubUpdate) => {
      const { boundary, ...fields } = ClubUpdateSchema.parse(patch);
      if (fields.locationPolicy === 'zone' && options.zoneOnlyWaits) {
        throw new ClubApiRequestError('conflict', 409, zoneOnlyWaitsFor(options.zoneOnlyWaits));
      }
      if (boundary) {
        const [first] = properties;
        if (first) first.boundary = boundary;
        else properties.push(property(1, { name: club.name, boundary }));
      }
      return Object.assign(club, fields);
    }),
    listProperties: offline(() => [...properties]),
    createProperty: asAdmin((_clubId: string, create: PropertyCreate) => {
      const { id, meshId: proposed, ...fields } = PropertyCreateSchema.parse(create);
      return createdOnce(properties, id, () => ({
        ...property(keptOrCounted(properties, proposed, 0), fields),
        ...(id ? { id } : {}),
      }));
    }),
    updateProperty: asAdmin((_clubId: string, id: string, patch: PropertyUpdate) => {
      const { acreage, ...fields } = PropertyUpdateSchema.parse(patch);
      const found = Object.assign(findProperty(id), fields);
      if (acreage === null) delete found.acreage;
      else if (acreage !== undefined) found.acreage = acreage;
      return found;
    }),
    deleteProperty: asAdmin((_clubId: string, id: string) => {
      properties.splice(properties.indexOf(findProperty(id)), 1);
      return undefined;
    }),
    listMembers: offline(() => [...roster]),
    /** A club admin's member actions, checked as the club API does (the club keeps one admin). */
    setMemberAccess: asAdmin((_clubId: string, userId: string, access: MemberAccessUpdate) => {
      const found = findMember(userId);
      const next = MemberAccessUpdateSchema.parse(access);
      if (lastAdminBlock(roster, found, { kind: 'role', role: next.role }))
        throw new ClubApiRequestError('last_admin', 409);
      delete found.expiresAt;
      return Object.assign(found, next);
    }),
    /** An admin removes someone; or, with this account's own id, it leaves (leaveClubBlock). */
    removeMember: jest.fn(async (_clubId: string, userId: string) => {
      if (options.offline) throw new ClubApiRequestError('network', 0);
      const found = findMember(userId);
      if (userId === member.userId) {
        const block = leaveClubBlock(roster, userId, new Date());
        if (block === 'soleAdmin')
          throw new ClubApiRequestError('sole_admin', 409, 'sole_admin', [
            { id: club.id, name: club.name, livePlan: livePlan() },
          ]);
        if (block === 'alone') throw new ClubApiRequestError('last_admin', 409);
        joined = false;
      } else {
        if (!options.admin) throw new ClubApiRequestError('forbidden', 403);
        if (lastAdminBlock(roster, found, { kind: 'remove' }))
          throw new ClubApiRequestError('last_admin', 409);
      }
      roster.splice(roster.indexOf(found), 1);
      return undefined;
    }),
    /** Delete club: the admin's, refused while the plan is on (featuresUntil). */
    deleteClub: asAdmin(() => {
      if (livePlan()) throw new ClubApiRequestError('plan_active', 409);
      roster.splice(0);
      joined = false;
      return undefined;
    }),
    listStands: offline(() => [...stands]),
    listZones: offline(() => [...zones]),
    // Admins place, move and rename stands, and add, redraw, rename and delete zones.
    createStand: asAdmin((_clubId: string, create: StandCreate) => {
      const { id, meshId: proposed, ...fields } = StandCreateSchema.parse(create);
      return createdOnce(stands, id, () => ({
        ...stand(keptOrCounted(stands, proposed, 0), ''),
        ...fields,
        ...(id ? { id } : {}),
      }));
    }),
    updateStand: asAdmin((_clubId: string, id: string, patch: StandUpdate) => {
      const found = stands.find((s) => s.id === id);
      if (!found) throw new ClubApiRequestError('not_found', 404);
      return Object.assign(found, StandUpdateSchema.parse(patch));
    }),
    deleteStand: asAdmin((_clubId: string, id: string) => {
      const found = stands.findIndex((s) => s.id === id);
      if (found < 0) throw new ClubApiRequestError('not_found', 404);
      stands.splice(found, 1);
      return undefined;
    }),
    createZone: asAdmin((_clubId: string, create: ZoneCreate) => {
      const { id, meshId: proposed, ...fields } = ZoneCreateSchema.parse(create);
      return createdOnce(zones, id, () => ({
        ...zone(keptOrCounted(zones, proposed, 100), {
          name: '',
          boundary: { type: 'Polygon', coordinates: [] },
        }),
        ...fields,
        ...(id ? { id } : {}),
      }));
    }),
    updateZone: asAdmin((_clubId: string, id: string, patch: ZoneUpdate) =>
      Object.assign(findZone(id), ZoneUpdateSchema.parse(patch)),
    ),
    deleteZone: asAdmin((_clubId: string, id: string) => {
      zones.splice(zones.indexOf(findZone(id)), 1);
      return undefined;
    }),
    listHarvests: offline(() => [...harvests]),
    // Any member shares their own harvest, once under the phone's id (createdOnce), checked by
    // the shared rule as the club API does.
    createHarvest: jest.fn(async (clubId: string, create: HarvestCreate) => {
      if (options.offline) throw new ClubApiRequestError('network', 0);
      if (options.harvestRefusal) throw new ClubApiRequestError(options.harvestRefusal, 403);
      const { id, ...fields } = harvestCreateSchemaAt(new Date()).parse(create);
      return createdOnce(harvests, id, () => ({
        id: id ?? `00000000-0000-4000-8000-e${String(harvests.length + 1).padStart(11, '0')}`,
        clubId,
        userId: USER_ID,
        ...fields,
        createdAt: ISO,
        updatedAt: ISO,
      }));
    }),
    updateHarvest: jest.fn(async (_clubId: string, id: string, patch: HarvestUpdate) => {
      if (options.offline) throw new ClubApiRequestError('network', 0);
      const found = harvests.find((h) => h.id === id);
      if (!found) throw new ClubApiRequestError('not_found', 404);
      return Object.assign(found, harvestUpdateSchemaAt(new Date()).parse(patch));
    }),
    listInvites: offline(() => []),
    revokeInvite: asAdmin(() => {
      throw new ClubApiRequestError('not_found', 404);
    }),
    createInvite: offline(() => {
      throw new ClubApiRequestError('forbidden', 403);
    }),
    getEntitlement: offline(() =>
      TEST_ENTITLEMENT.sign(
        {
          clubId,
          status: 'active' as const,
          ...(options.featuresUntil ? { featuresUntil: options.featuresUntil } : {}),
        },
        new Date(),
      ),
    ),
    getSubscription: offline(() => {
      throw new ClubApiRequestError('forbidden', 403);
    }),
    startCheckout: offline(() => {
      throw new ClubApiRequestError('forbidden', 403);
    }),
    openBillingPortal: offline(() => {
      throw new ClubApiRequestError('forbidden', 403);
    }),
    getClubSecret: asAdmin((clubId: string) => ({
      clubId,
      channelKey: secret.channelKey,
      keyVersion: secret.keyVersion,
      createdAt: ISO,
      updatedAt: ISO,
    })),
    /** Reset club key: the new key from the admin's phone, checked as the club API does. */
    resetClubKey: asAdmin((clubId: string, request: ClubSecretPutRequest) => {
      secret.channelKey = ClubSecretPutRequestSchema.parse(request).channelKey;
      secret.keyVersion += 1;
      return { clubId, ...secret, createdAt: ISO, updatedAt: ISO };
    }),
    listMapPacks: offline(() => options.mapPacks?.() ?? []),
    requestMapPack: offline(() => {
      throw new ClubApiRequestError('forbidden', 403);
    }),
    // The app asks the Census itself (placeSearch.ts); only the web admin uses the geocode route.
    geocodeAddress: offline(() => {
      throw new ClubApiRequestError('forbidden', 403);
    }),
    // Your own name (any member), or anyone's (an admin).
    updateMemberProfile: jest.fn(
      async (_clubId: string, userId: string, patch: MemberProfileUpdate) => {
        if (options.offline) throw new ClubApiRequestError('network', 0);
        if (userId !== member.userId && !options.admin)
          throw new ClubApiRequestError('forbidden', 403);
        const found = userId === member.userId ? member : findMember(userId);
        return Object.assign(found, MemberProfileUpdateSchema.parse(patch));
      },
    ),
    /**
     * Delete account: refused (sole_admin) while the account is the club's only admin, as its plan
     * is on (getEntitlement); otherwise the account leaves the roster.
     */
    deleteMyAccount: jest.fn(async () => {
      if (options.offline) throw new ClubApiRequestError('network', 0);
      if (!joined) return undefined;
      const otherAdmins = roster.filter((m) => m !== member && m.role === 'admin').length;
      const holds = clubHoldsAdmin({ otherAdmins, livePlan: true, othersStay: roster.length > 1 });
      if (member.role === 'admin' && holds)
        throw new ClubApiRequestError('sole_admin', 409, 'sole_admin', [
          { id: club.id, name: club.name, livePlan: true },
        ]);
      roster.splice(roster.indexOf(member), 1);
      joined = false;
      return undefined;
    }),
    redeemInvite: jest.fn(async (req: RedeemInviteRequest) => {
      if (options.offline) throw new ClubApiRequestError('network', 0);
      if (options.redeemRefusal) throw new ClubApiRequestError(options.redeemRefusal, 403);
      joined = true;
      const { token: _token, ...profile } = req;
      return { ...member, ...profile };
    }),
    // The app has no Operator area: no one here is an operator, and its views are refused.
    getOperatorStatus: jest.fn(async () => ({ operator: false })),
    listContactMessages: jest.fn(async () => {
      throw new ClubApiRequestError('forbidden', 403);
    }),
    getSiteVisits: jest.fn(async () => {
      throw new ClubApiRequestError('forbidden', 403);
    }),
  } satisfies ClubApiClient;
  // The club it serves, for fakeClubsApi.
  return Object.assign(api, { club });
}

/**
 * A new place saved once, as the club API does (club-data places.ts createOnce): a create sent
 * again with the phone's id returns the place as saved.
 */
function createdOnce<P extends { id: string }>(
  places: P[],
  id: string | undefined,
  make: () => P,
): P {
  const saved = id === undefined ? undefined : places.find((p) => p.id === id);
  if (saved) return saved;
  const made = make();
  places.push(made);
  return made;
}

/**
 * The mesh id the club API gives a new place (club-data places.ts, by the shared rule): the
 * derived id its phone proposed unless another place has it, else the next counted one (here
 * after the highest counted id, or `from`).
 */
function keptOrCounted(
  places: readonly { meshId: number }[],
  proposed: number | undefined,
  from: number,
): number {
  if (proposed !== undefined && !places.some((p) => p.meshId === proposed)) return proposed;
  const counted = places.map((p) => p.meshId).filter((id) => !isDerivedMeshId(id));
  return Math.max(from, ...counted) + 1;
}

/**
 * The club service for an account in several clubs (the club switcher, job A19), each a
 * fakeClubApi with its own `clubId`: a call about a club goes to that club's, GET /me/clubs lists
 * them all, and Create club adds a club made by USER_ID, its admin, up to the club limit.
 */
export function fakeClubsApi(...clubs: ReturnType<typeof fakeClubApi>[]) {
  const first = clubs[0]!;
  const forClub = (clubId: unknown) => clubs.find((c) => c.club.id === clubId) ?? first;
  return {
    ...routeClubCalls(first, forClub, () => clubs),
    createClub: jest.fn(async (request: ClubCreateRequest) => {
      refuseOverClubLimit(
        clubs.map((c) => c.club),
        USER_ID,
      );
      const added = fakeClubApi({
        clubId: `00000000-0000-4000-8000-00000000c${String(clubs.length).padStart(3, '0')}`,
        name: ClubCreateRequestSchema.parse(request).club.name,
        createdBy: USER_ID,
        admin: true,
        onRoster: true,
      });
      clubs.push(added);
      return added.club;
    }),
  } satisfies ClubApiClient;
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
