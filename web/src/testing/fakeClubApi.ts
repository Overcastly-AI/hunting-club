import { defaultRandom } from '@huntclub/mesh';
import { fakeIdToken, refuseOverClubLimit, routeClubCalls } from '@huntclub/shared/testing';
import { type CountedPath, utcDaySpan } from '@huntclub/shared/siteAnalytics';
import { SHARE_REFS, type ShareRef } from '@huntclub/shared/shareLinks';
import {
  SAMPLE_CLUB_ID,
  SAMPLE_PROPERTY,
  SAMPLE_RECORD_TIME,
  sampleClubRecords,
} from '@huntclub/shared/sample';
import {
  formatAcres,
  type AuthTokens,
  DAY_MS,
  ClubApiRequestError,
  clubPlanState,
  entitlementFor,
  type ClubApiClient,
  clubHoldsAdmin,
  isEntitledStatus,
  CheckoutRequestSchema,
  ClubCreateRequestSchema,
  ClubSecretPutRequestSchema,
  ClubUpdateSchema,
  ZoneCreateSchema,
  ZoneUpdateSchema,
  canAddProperty,
  clubWithProperties,
  PROPERTY_PROBLEMS,
  propertiesRenamedWithClub,
  propertyProblem,
  propertyProblemWords,
  PropertyCreateSchema,
  PropertyUpdateSchema,
  zoneOnGround,
  zoneProblemWords,
  zonesOfProperty,
  StandCreateSchema,
  StandUpdateSchema,
  type CodeChallenge,
  type CognitoAuth,
  type ContactMessageRecord,
  SITE_VISITS_REPORT,
  type SiteVisitsReport,
  OPERATOR_PAGING,
  CognitoAuthError,
  emailCodeRules,
  type GeocodeResult,
  GeocodeQuerySchema,
  INVITE_TOKEN_BYTES,
  BASEMAPS,
  MapPackRequestSchema,
  MAP_PACK_CLUB_INACTIVE,
  MAP_PACK_PROPERTY,
  estimateClubPack,
  mapPackKey,
  polygonBounds,
  propertyLinePolygon,
  InviteCreateSchema,
  lastAdminBlock,
  leaveClubBlock,
  planKeepsClub,
  MemberAccessUpdateSchema,
  MemberProfileUpdateSchema,
  type Zone,
  type Club,
  type Harvest,
  harvestCreateSchemaAt,
  harvestUpdateSchemaAt,
  type Invite,
  type MapPack,
  type Member,
  type Plan,
  type Property,
  type Stand,
  type Subscription,
} from '@huntclub/shared';

/** A sample club the fake club API serves (valid shared wire types: see adminApi.test). */
export interface FakeClubData {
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
  /** The street addresses the geocode route knows (the Census's words); none when left out. */
  addresses?: GeocodeResult[];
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
  otherClubs?: FakeClubData[];
  /** The site's visit counts (POST /pageview stores them; operators read the report). */
  siteVisits?: SiteVisitsReport;
}

const CLUB = SAMPLE_CLUB_ID;
const timestamps = { createdAt: SAMPLE_RECORD_TIME, updatedAt: SAMPLE_RECORD_TIME };
const userId = (n: number) => `3c8e1f2a-4b5d-4e6f-8a9b-0c1d2e3f4a${String(n).padStart(2, '0')}`;
const SAMPLE = sampleClubRecords();
/** The sample club's acres in words: its property line's (no deeded figure), "558 acres". */
export const SAMPLE_CLUB_ACRES = formatAcres(SAMPLE.club.acreage!);
const STAND_OAK = SAMPLE.stands.find((s) => s.name === 'Big Oak Ladder')!.id;
const ZONE_NORTH = SAMPLE.zones.find((a) => a.name === SAMPLE_PROPERTY.zones.north.name)!.id;

function harvest(
  n: number,
  member: number,
  species: string,
  sex: Harvest['sex'],
  harvestedAt: string,
  standId?: string,
): Harvest {
  return {
    id: `6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c${String(n).padStart(2, '0')}`,
    clubId: CLUB,
    userId: userId(member),
    species,
    sex,
    shared: true,
    harvestedAt,
    ...(standId ? { standId, areaId: ZONE_NORTH } : {}),
    ...(n === 1 ? { notes: '=8 point, "big" one' } : {}),
    ...timestamps,
  };
}

function packFields(n: number, source: string, property = SAMPLE.properties[0]!) {
  const id = `5e0a3b4c-6d7e-4f8a-9b0c-1d2e3f4a5b${String(n).padStart(2, '0')}`;
  return {
    id,
    clubId: CLUB,
    propertyId: property.id,
    // A pack covers its property line's box.
    bounds: polygonBounds(property.boundary),
    minZoom: 8,
    maxZoom: 15,
    source,
    s3Key: mapPackKey(CLUB, id),
    createdAt: `2026-11-${10 + n}T12:00:00.000Z`,
    updatedAt: `2026-11-${10 + n}T12:30:00.000Z`,
  };
}

/** The signed-in person as a plain member of the club (the first member is the test's account). */
export function asMember(data: FakeClubData): FakeClubData {
  data.members[0] = { ...data.members[0]!, role: 'member' };
  return data;
}

export function sampleData(): FakeClubData {
  const member = (n: number, displayName: string, initials: string, role: Member['role']) => ({
    clubId: CLUB,
    userId: userId(n),
    displayName,
    initials,
    role,
    ...timestamps,
  });
  const { club, properties, zones, stands } = sampleClubRecords();
  return {
    club,
    properties,
    members: [
      { ...member(1, 'Dale Morgan', 'DM', 'admin'), nodeId: 0xdb01a2c4 },
      { ...member(2, 'Ruth Keller', 'RK', 'member'), nodeId: 0x3fe10b7d },
      { ...member(3, 'Sam Ortiz', 'SO', 'guest'), expiresAt: '2026-12-31T00:00:00.000Z' },
    ],
    zones,
    invites: [],
    stands,
    harvests: [
      harvest(1, 1, 'Deer', 'male', '2026-11-15T17:30:00.000Z', STAND_OAK),
      harvest(2, 2, 'Deer', 'female', '2026-11-16T13:00:00.000Z'),
      harvest(3, 2, 'deer ', 'female', '2026-11-24T22:10:00.000Z'),
      harvest(4, 3, 'Turkey', 'male', '2026-10-03T12:00:00.000Z'),
      // Not shared with the club: never in a report.
      { ...harvest(5, 1, 'Deer', 'male', '2026-11-20T12:00:00.000Z'), shared: false },
      // Out of the 2026 season.
      harvest(6, 1, 'Hog', 'unknown', '2026-03-01T12:00:00.000Z'),
      // A member who has since left the club.
      harvest(7, 9, 'Deer', 'male', '2026-12-01T15:00:00.000Z'),
    ],
    mapPacks: [
      {
        ...packFields(1, 'usgs-topo'),
        status: 'ready',
        sizeBytes: 12 * 1024 * 1024,
        builtAt: '2026-11-20T12:00:00.000Z',
      },
      {
        ...packFields(2, 'usgs-imagery'),
        status: 'failed',
        reason: 'USGS did not answer',
      },
    ],
    plans: [
      { id: 'club_standard', name: 'Club', active: true, ...timestamps },
      { id: 'club_legacy', name: 'Old club plan', active: false, ...timestamps },
    ],
    subscription: {
      clubId: CLUB,
      stripeCustomerId: 'cus_sample',
      stripeSubscriptionId: 'sub_sample',
      planId: 'club_standard',
      status: 'active',
      paidThrough: '2027-08-01T00:00:00.000Z',
      ...timestamps,
    },
  };
}

/** Job A19's other clubs: an id each, and their names. */
export const OTHER_CLUBS = [
  { id: '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c01', name: 'Cedar Bottom Lease' },
  { id: '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c02', name: 'Pine Hollow Camp' },
] as const;

/**
 * Another club the sample admin is in (job A19), as `role`: Cedar Bottom Lease shares the sample's
 * ground under its own name and plan; Pine Hollow Camp is new, with no property line yet.
 * `created`: the sample admin made it (it counts against CLUBS_PER_USER_MAX).
 */
export function otherClub(
  which: 0 | 1,
  role: Member['role'],
  created: boolean,
  now = Date.now(),
): FakeClubData {
  const data = sampleData();
  const { id, name } = OTHER_CLUBS[which];
  const [me, ...others] = data.members.map((m): Member => ({ ...m, clubId: id }));
  // Someone else runs the club when the sample admin is only a member.
  const members = [
    { ...me!, role },
    ...others.map((m, i) => (i === 0 && role !== 'admin' ? { ...m, role: 'admin' as const } : m)),
  ];
  const club = {
    ...data.club!,
    id,
    name,
    ...(created ? { createdBy: me!.userId } : {}),
  };
  if (which === 1)
    return {
      ...data,
      club,
      members,
      properties: [],
      stands: [],
      zones: [],
      mapPacks: [],
      harvests: [],
      subscription: null,
    };
  return {
    ...data,
    club,
    members,
    mapPacks: [],
    subscription: {
      ...data.subscription!,
      clubId: id,
      interval: 'year',
      paidThrough: new Date(now + 200 * DAY_MS).toISOString(),
    },
  };
}

/** The second property `withSecondProperty` gives the sample club: a small lease east of it. */
export const SECOND_PROPERTY = {
  name: 'Pine Lease',
  /** Its deeded acres, as the admin typed them (more than its line's: the lease's papers). */
  acreage: 40,
  boundary: propertyLinePolygon([
    [-89.95, 40],
    [-89.945, 40],
    [-89.945, 40.004],
    [-89.95, 40.004],
  ]),
} as const;

/**
 * The sample club with a second property (`SECOND_PROPERTY`, its mesh id the next), and a ready
 * aerial pack of it beside the first property's packs.
 */
export function withSecondProperty(data = sampleData()): FakeClubData {
  const [first] = data.properties;
  const second: Property = {
    ...first!,
    id: '3b8e0f4c-6d7a-4b2c-8e9f-1a2b3c4d5e05',
    meshId: nextMeshId(data.properties),
    ...SECOND_PROPERTY,
  };
  const pack: MapPack = {
    ...packFields(3, 'usgs-imagery', second),
    status: 'ready',
    sizeBytes: 4 * 1024 * 1024,
    builtAt: '2026-11-21T12:00:00.000Z',
  };
  return { ...data, properties: [...data.properties, second], mapPacks: [...data.mapPacks, pack] };
}

/** The next radio id in a list of properties, stands or zones (never reused, as the club service assigns them). */
const nextMeshId = (places: readonly { meshId: number }[]) =>
  Math.max(0, ...places.map((p) => p.meshId)) + 1;

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** How long a slow club service (`fakeClubClient`'s `slow`) takes to answer each call. */
export const SLOW_ANSWER_MS = 150;

/**
 * The shared ClubApiClient over in-memory data: the pages run the real adapter
 * (api/admin.ts) against it. Inputs go through the shared schemas, as the server's do.
 * `slow`: every call answers after SLOW_ANSWER_MS, as over a loaded network, so a test can show a
 * page never shows (or a test never reads) what it has not loaded yet.
 */
export function fakeClubClient(
  data: FakeClubData = sampleData(),
  options: { slow?: boolean } = {},
): ClubApiClient {
  const client = instantClubClient(data);
  return options.slow ? answerAfter(client, SLOW_ANSWER_MS) : client;
}

/** `client` with every call answering `ms` later (its answer or its refusal). */
function answerAfter(client: ClubApiClient, ms: number): ClubApiClient {
  const wait = () => new Promise((resolve) => setTimeout(resolve, ms));
  return Object.fromEntries(
    Object.entries(client).map(([name, call]) => [
      name,
      async (...args: unknown[]) => {
        await wait();
        return (call as (...args: unknown[]) => unknown)(...args);
      },
    ]),
  ) as unknown as ClubApiClient;
}

/** The calls about no one club (the account's, the plans, the operator's): never routed by club. */
/** A club the signed-in person has just created beside the ones they are in. */
const newClubData = (plans: Plan[]): FakeClubData => ({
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

/**
 * The fake club service over `data` and its `otherClubs`: each call about a club goes to that
 * club's data (its first argument, the club id); GET /me/clubs lists them all; Create club adds a
 * club once one is here, up to CLUBS_PER_USER_MAX of the signed-in person's own (club_limit).
 */
function instantClubClient(data: FakeClubData): ClubApiClient {
  const own = oneClubClient(data);
  const clients = new Map<FakeClubData, ClubApiClient>([[data, own]]);
  const clientOf = (club: FakeClubData) => {
    if (!clients.has(club)) clients.set(club, oneClubClient(club));
    return clients.get(club)!;
  };
  const others = () => data.otherClubs ?? [];
  const forClub = (clubId: unknown) =>
    clientOf(others().find((other) => other.club?.id === clubId) ?? data);
  return {
    ...routeClubCalls(own, forClub, () => [data, ...others()].map(clientOf)),
    async createClub(request) {
      if (!data.club) return own.createClub(request);
      const clubs = [data, ...others()].flatMap((c) => (c.club ? [c.club] : []));
      refuseOverClubLimit(clubs, SIGNED_IN.userId);
      const added = newClubData(data.plans);
      const club = await clientOf(added).createClub(request);
      data.otherClubs = [...others(), added];
      return club;
    },
  };
}

/** The fake club service of one club, answering at once. */
function oneClubClient(data: FakeClubData): ClubApiClient {
  let channelKey = base64(defaultRandom(32));
  const admin = () => data.members.find((m) => m.role === 'admin')!;
  const clubOrThrow = () => {
    if (!data.club) throw new ClubApiRequestError('not_found', 404);
    return data.club;
  };
  /** The club as the club service sends it: its acreage and line from its properties. */
  const clubView = () => clubWithProperties(clubOrThrow(), data.properties);
  const findProperty = (id: string) => {
    const found = data.properties.find((p) => p.id === id);
    if (!found) throw new ClubApiRequestError('not_found', 404);
    return found;
  };
  /** The club service's own check of a property's line among the club's others (the shared rule). */
  const checkLine = (property: Pick<Property, 'boundary'>, id?: string) => {
    const others = data.properties.filter((p) => p.active && p.id !== id);
    const itsZones = id ? zonesOfProperty(data.zones, data.properties, id) : [];
    const found = propertyProblem(property, others, itsZones);
    if (found) throw new ClubApiRequestError('invalid', 400, propertyProblemWords(found));
  };
  /**
   * The club service's own check of an active zone (the shared rule, `zoneOnGround`), refused in
   * its words; the property it belongs to (the one it names, else where it lies).
   */
  const homeZone = <Z extends Pick<Zone, 'boundary' | 'active'> & Partial<Zone>>(zone: Z): Z => {
    if (zone.active === false) return zone;
    const { property, found } = zoneOnGround(zone, data.properties, data.zones);
    if (found) throw new ClubApiRequestError('invalid', 400, zoneProblemWords(found));
    return { ...zone, propertyId: property!.id };
  };
  return {
    // As the route: a street address only, then the ones starting with its house number.
    async geocodeAddress(_clubId, address) {
      const parsed = GeocodeQuerySchema.safeParse(address);
      if (!parsed.success) throw new ClubApiRequestError('invalid', 400);
      const number = parsed.data.split(/\s/)[0]!;
      return (data.addresses ?? []).filter((a) => a.label.startsWith(`${number} `));
    },
    listPlans: async () => data.plans,
    listMapPacks: async () => [...data.mapPacks],
    async requestMapPack(_clubId, request) {
      const { basemap, propertyId } = MapPackRequestSchema.parse(request);
      // The club service's own checks: an open plan, a property, the size cap, one build at a time.
      clubOrThrow();
      const active = data.properties.filter((p) => p.active);
      const property = propertyId
        ? active.find((p) => p.id === propertyId)
        : active.length === 1
          ? active[0]
          : undefined;
      if (clubPlanState(data.subscription, Date.now()) !== 'open') {
        throw new ClubApiRequestError('club_inactive', 403, MAP_PACK_CLUB_INACTIVE);
      }
      if (!property) throw new ClubApiRequestError('invalid', 400, MAP_PACK_PROPERTY.none);
      const estimate = estimateClubPack(property.boundary, { basemap });
      if (estimate.overLimit) throw new ClubApiRequestError('invalid', 400, 'too big');
      if (data.mapPacks.some((p) => p.status === 'building')) {
        throw new ClubApiRequestError('conflict', 409);
      }
      const n = data.mapPacks.length + 1;
      data.mapPacks.push({
        ...packFields(n, BASEMAPS[basemap].source, property),
        status: 'building',
        expiresAt: '2026-11-26T13:00:00.000Z',
      });
      return { packId: packFields(n, '').id, tiles: estimate.tiles, bytes: estimate.bytes };
    },
    // The signed-in person's own membership (a test club without them: its first admin's).
    listMyClubs: async () =>
      data.club
        ? [
            {
              club: clubView(),
              membership: data.members.find((m) => m.userId === SIGNED_IN.userId) ?? admin(),
            },
          ]
        : [],
    // Signed in as the club's (first) admin, held to the club service's rule (clubHoldsAdmin).
    async deleteMyAccount() {
      if (!data.club) return;
      const me = admin();
      const livePlan = data.subscription !== null && isEntitledStatus(data.subscription.status);
      const others = data.members.filter((m) => m.userId !== me.userId);
      const otherAdmins = others.filter((m) => m.role === 'admin').length;
      if (clubHoldsAdmin({ otherAdmins, livePlan, othersStay: others.length > 0 })) {
        const clubs = [{ id: data.club.id, name: data.club.name, livePlan }];
        throw new ClubApiRequestError('sole_admin', 409, 'sole_admin', clubs);
      }
      data.members = others;
      if (others.length === 0) data.club = null;
    },
    async createClub(request) {
      const { club, admin: profile } = ClubCreateRequestSchema.parse(request);
      const now = new Date().toISOString();
      data.club = {
        id: crypto.randomUUID(),
        ...club,
        createdBy: SIGNED_IN.userId,
        createdAt: now,
        updatedAt: now,
      };
      data.members = [
        {
          clubId: data.club.id,
          userId: SIGNED_IN.userId,
          role: 'admin',
          ...profile,
          createdAt: now,
          updatedAt: now,
        },
      ];
      data.properties = [];
      data.subscription = null;
      return data.club;
    },
    getClub: async () => clubView(),
    async updateClub(_clubId, patch) {
      // The shared request rule, as the club service applies it (the web sends no line here).
      const { boundary: _line, ...fields } = ClubUpdateSchema.parse(patch);
      const club = clubOrThrow();
      const now = new Date().toISOString();
      data.club = { ...club, ...fields, updatedAt: now };
      // As the club service does: the properties still named after the club follow a rename.
      if (fields.name !== undefined) {
        const renames = propertiesRenamedWithClub(data.properties, club.name, fields.name);
        data.properties = data.properties.map((p) => {
          const renamed = renames.find((r) => r.id === p.id);
          return renamed ? { ...p, name: renamed.name, updatedAt: now } : p;
        });
      }
      return clubView();
    },
    listProperties: async () => data.properties.filter((p) => p.active),
    async createProperty(clubId, property) {
      const { meshId: _proposed, ...fields } = PropertyCreateSchema.parse(property);
      if (!canAddProperty(data.properties.filter((p) => p.active).length)) {
        throw new ClubApiRequestError('invalid', 400, PROPERTY_PROBLEMS.tooMany());
      }
      checkLine(fields);
      const now = new Date().toISOString();
      const created: Property = {
        id: crypto.randomUUID(),
        clubId,
        meshId: nextMeshId(data.properties),
        ...fields,
        createdAt: now,
        updatedAt: now,
      };
      data.properties = [...data.properties, created];
      return created;
    },
    async updateProperty(_clubId, id, patch) {
      const { acreage, ...fields } = PropertyUpdateSchema.parse(patch);
      const { acreage: typed, ...saved } = findProperty(id);
      if (fields.boundary) checkLine({ boundary: fields.boundary }, id);
      const kept = acreage === null ? undefined : (acreage ?? typed);
      const updated: Property = {
        ...saved,
        ...fields,
        ...(kept === undefined ? {} : { acreage: kept }),
        updatedAt: new Date().toISOString(),
      };
      data.properties = data.properties.map((p) => (p.id === id ? updated : p));
      return updated;
    },
    async deleteProperty(_clubId, id) {
      findProperty(id);
      data.properties = data.properties.filter((p) => p.id !== id);
      data.mapPacks = data.mapPacks.filter((p) => p.propertyId !== id);
    },
    listMembers: async () => data.members,
    async updateMemberProfile(_clubId, userId, patch) {
      const member = data.members.find((m) => m.userId === userId);
      if (!member) throw new ClubApiRequestError('not_found', 404);
      Object.assign(member, MemberProfileUpdateSchema.parse(patch));
      return member;
    },
    async setMemberAccess(_clubId, userId, access) {
      const member = data.members.find((m) => m.userId === userId);
      if (!member) throw new ClubApiRequestError('not_found', 404);
      const next = MemberAccessUpdateSchema.parse(access);
      // The club service's own rule: a club keeps one admin.
      if (lastAdminBlock(data.members, member, { kind: 'role', role: next.role }))
        throw new ClubApiRequestError('last_admin', 409);
      const { expiresAt: _was, ...rest } = member;
      const updated: Member = { ...rest, ...next, updatedAt: new Date().toISOString() };
      data.members = data.members.map((m) => (m.userId === userId ? updated : m));
      return updated;
    },
    async removeMember(_clubId, userId) {
      const member = data.members.find((m) => m.userId === userId);
      if (!member) throw new ClubApiRequestError('not_found', 404);
      // Leaving (the signed-in person's own id): the club service's rule, leaveClubBlock.
      const leaving = userId === SIGNED_IN.userId;
      const block = leaving ? leaveClubBlock(data.members, userId, new Date()) : null;
      if (block === 'soleAdmin') {
        const club = clubOrThrow();
        const clubs = [
          { id: club.id, name: club.name, livePlan: planKeepsClub(data.subscription) },
        ];
        throw new ClubApiRequestError('sole_admin', 409, 'sole_admin', clubs);
      }
      if (block === 'alone' || lastAdminBlock(data.members, member, { kind: 'remove' }))
        throw new ClubApiRequestError('last_admin', 409);
      data.members = data.members.filter((m) => m.userId !== userId);
      if (leaving) data.club = null; // the signed-in person's only club: none left to show
    },
    // Delete club: its admins only, never while its plan bills (planKeepsClub).
    async deleteClub() {
      clubOrThrow();
      const me = data.members.find((m) => m.userId === SIGNED_IN.userId);
      if (me?.role !== 'admin') throw new ClubApiRequestError('forbidden', 403);
      if (planKeepsClub(data.subscription)) throw new ClubApiRequestError('plan_active', 409);
      Object.assign(data, { club: null, members: [], invites: [], stands: [], zones: [] });
    },
    listInvites: async () => data.invites,
    async revokeInvite(_clubId, inviteId) {
      if (!data.invites.some((i) => i.id === inviteId))
        throw new ClubApiRequestError('not_found', 404);
      data.invites = data.invites.filter((i) => i.id !== inviteId);
    },
    async createInvite(clubId, request) {
      // The club service's own check: an invite nobody could redeem is refused.
      if (clubPlanState(data.subscription, Date.now()) !== 'open') {
        throw new ClubApiRequestError(
          'club_inactive',
          403,
          'invites need an active club subscription',
        );
      }
      const now = new Date().toISOString();
      const invite: Invite = {
        id: crypto.randomUUID(),
        clubId,
        token: hex(defaultRandom(INVITE_TOKEN_BYTES)),
        uses: 0,
        ...InviteCreateSchema.parse(request),
        createdAt: now,
        updatedAt: now,
      };
      data.invites.push(invite);
      return invite;
    },
    listStands: async () => data.stands,
    listZones: async () => data.zones,
    // Places: inputs through the shared schemas, ids and radio ids from the "server".
    async createStand(clubId, stand) {
      const now = new Date().toISOString();
      const created: Stand = {
        id: crypto.randomUUID(),
        clubId,
        meshId: nextMeshId(data.stands),
        ...StandCreateSchema.parse(stand),
        createdAt: now,
        updatedAt: now,
      };
      data.stands = [...data.stands, created];
      return created;
    },
    async updateStand(_clubId, id, patch) {
      const fields = StandUpdateSchema.parse(patch);
      const stand = data.stands.find((s) => s.id === id);
      if (!stand) throw new ClubApiRequestError('not_found', 404);
      const updated = { ...stand, ...fields, updatedAt: new Date().toISOString() };
      data.stands = data.stands.map((s) => (s.id === id ? updated : s));
      return updated;
    },
    async deleteStand(_clubId, id) {
      data.stands = data.stands.filter((s) => s.id !== id);
    },
    async createZone(clubId, zone) {
      const now = new Date().toISOString();
      const created: Zone = homeZone({
        id: crypto.randomUUID(),
        clubId,
        meshId: nextMeshId(data.zones),
        ...ZoneCreateSchema.parse(zone),
        createdAt: now,
        updatedAt: now,
      });
      data.zones = [...data.zones, created];
      return created;
    },
    async updateZone(_clubId, id, patch) {
      const fields = ZoneUpdateSchema.parse(patch);
      const zone = data.zones.find((a) => a.id === id);
      if (!zone) throw new ClubApiRequestError('not_found', 404);
      const updated = homeZone({ ...zone, ...fields, updatedAt: new Date().toISOString() });
      data.zones = data.zones.map((a) => (a.id === id ? updated : a));
      return updated;
    },
    async deleteZone(_clubId, id) {
      data.zones = data.zones.filter((a) => a.id !== id);
    },
    listHarvests: async () => data.harvests,
    // A member's app shares their harvest: once under its own id, checked by the shared rule.
    async createHarvest(clubId, harvest) {
      const { id, ...fields } = harvestCreateSchemaAt(new Date()).parse(harvest);
      const saved = id === undefined ? undefined : data.harvests.find((h) => h.id === id);
      if (saved) return saved;
      const now = new Date().toISOString();
      const created: Harvest = {
        id: id ?? crypto.randomUUID(),
        clubId,
        userId: admin().userId,
        ...fields,
        createdAt: now,
        updatedAt: now,
      };
      data.harvests = [...data.harvests, created];
      return created;
    },
    async updateHarvest(_clubId, id, patch) {
      const fields = harvestUpdateSchemaAt(new Date()).parse(patch);
      const harvest = data.harvests.find((h) => h.id === id);
      if (!harvest) throw new ClubApiRequestError('not_found', 404);
      const updated = { ...harvest, ...fields, updatedAt: new Date().toISOString() };
      data.harvests = data.harvests.map((h) => (h.id === id ? updated : h));
      return updated;
    },
    getEntitlement: async (clubId) => entitlementFor(clubId, data.subscription ?? undefined),
    getSubscription: async () => ({
      subscription: data.subscription ?? null,
      trialAvailable: data.trialAvailable ?? true,
    }),
    async openBillingPortal() {
      if (data.paymentsConfigured === false) throw new ClubApiRequestError('not_configured', 503);
      if (!data.subscription) throw new ClubApiRequestError('not_found', 404);
      return { url: `https://billing.stripe.com/p/session/${data.subscription.stripeCustomerId}` };
    },
    async startCheckout(clubId, request) {
      const { planId, interval } = CheckoutRequestSchema.parse(request);
      if (data.paymentsConfigured === false) {
        throw new ClubApiRequestError('not_configured', 503);
      }
      return {
        url: `https://checkout.stripe.com/c/pay/cs_test_${planId}_${interval}_${clubOrThrow().id === clubId}`,
      };
    },
    getClubSecret: async (clubId) => ({
      clubId,
      channelKey,
      keyVersion: data.keyVersion ?? 1,
      createdAt: clubOrThrow().createdAt,
      updatedAt: clubOrThrow().updatedAt,
    }),
    async resetClubKey(clubId, request) {
      ({ channelKey } = ClubSecretPutRequestSchema.parse(request));
      data.keyVersion = (data.keyVersion ?? 1) + 1;
      return {
        clubId,
        channelKey,
        keyVersion: data.keyVersion,
        createdAt: clubOrThrow().createdAt,
        updatedAt: new Date().toISOString(),
      };
    },
    redeemInvite: async () => {
      throw new ClubApiRequestError('forbidden', 403);
    },
    getOperatorStatus: async () => ({ operator: data.operator === true }),
    // As the route: operators only, newest first, a page at a time (the cursor: where the next starts).
    async listContactMessages(cursor) {
      if (!data.operator) throw new ClubApiRequestError('forbidden', 403);
      const newest = [...(data.contactMessages ?? [])].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      const from = cursor === undefined ? 0 : Number(cursor);
      const next = from + OPERATOR_PAGING.pageSize;
      return {
        messages: newest.slice(from, next),
        ...(next < newest.length ? { next: String(next) } : {}),
      };
    },
    // As the route: operators only; the last `days` days of the stored report, or none counted.
    async getSiteVisits(days = SITE_VISITS_REPORT.defaultDays) {
      if (!data.operator) throw new ClubApiRequestError('forbidden', 403);
      const report = data.siteVisits ?? siteVisitsReport(new Date(), days, () => []);
      const kept = report.days.slice(-days);
      return { ...report, from: kept[0]!.day, days: kept };
    },
  };
}

/**
 * A visit-count report for the `days` UTC days ending on `at`'s day: each day's page views from
 * `viewsOn` (most first), and `referrers` as given, and the shared links' views by tag (`shares`,
 * none by default: every tag at zero, as the route reports it).
 */
export function siteVisitsReport(
  at: Date,
  days: number,
  viewsOn: (day: number) => { path: CountedPath; views: number }[],
  referrers: SiteVisitsReport['referrers'] = [],
  shares: Partial<Record<ShareRef, number>> = {},
): SiteVisitsReport {
  const span = utcDaySpan(at, days);
  return {
    from: span[0]!,
    to: span[span.length - 1]!,
    days: span.map((day, i) => ({
      day,
      paths: viewsOn(i)
        .filter((p) => p.views > 0)
        .sort((a, b) => b.views - a.views),
    })),
    referrers,
    shareLinks: SHARE_REFS.map((share) => ({ share, views: shares[share] ?? 0 })),
  };
}

/** How often each page is opened in the samples (the home page most; /join a bare count). */
const SAMPLE_PAGE_WEIGHTS: readonly [CountedPath, number][] = [
  ['/', 22],
  ['/features', 10],
  ['/pricing', 8],
  ['/download', 7],
  ['/clubs', 5],
  ['/faq', 3],
  ['/join', 2],
  ['/contact', 1],
];

/**
 * A believable month of the site's visit counts ending on `at`'s day, for the Operator area: a
 * steady climb toward the season, busier weekends, one quiet day with nothing counted (the third),
 * and the sites hunters come from. Fixed numbers, so screenshots and tests repeat.
 */
export function sampleSiteVisits(at: Date, days: number = SITE_VISITS_REPORT.defaultDays) {
  const span = utcDaySpan(at, days);
  return siteVisitsReport(
    at,
    days,
    (i) => {
      if (i === 2) return [];
      const weekend = [0, 6].includes(new Date(`${span[i]!}T00:00:00.000Z`).getUTCDay());
      const climb = 0.6 + (0.8 * i) / days;
      return SAMPLE_PAGE_WEIGHTS.map(([path, weight], n) => ({
        path,
        views: Math.round(
          weight * climb * (weekend ? 1.5 : 1) * (0.7 + ((i * 7 + n * 5) % 7) / 10),
        ),
      }));
    },
    [
      { host: 'www.google.com', views: 412 },
      { host: 'www.facebook.com', views: 168 },
      { host: 'meshtastic.org', views: 97 },
      { host: 'www.reddit.com', views: 64 },
      { host: 'forum.example.org', views: 23 },
      { host: 'duckduckgo.com', views: 11 },
    ],
    { share: 57, party: 18, invite: 31 },
  );
}

/**
 * Contact messages as hunters and club admins send them from the site (newest `at` first, an
 * hour apart), for the Operator area. `count` past the samples repeats them, older each time.
 */
export function sampleContactMessages(at: number, count = 6): ContactMessageRecord[] {
  const samples = [
    {
      name: 'Wade Pruitt',
      email: 'wade.pruitt@example.com',
      message:
        'Our club runs 14 members on 900 acres in Pike County. Do guests need their own radio, or can they ride along on a member’s?',
    },
    {
      name: 'Carla Benson',
      email: 'cbenson@example.net',
      message:
        'Is there a way to move a stand after the season opens without re-sending the Club QR code to everyone?',
    },
    {
      name: 'Hollis Grant',
      email: 'hollis@example.org',
      message: 'Which Meshtastic radios have you tested with? I have two Heltec V3s and a T-Echo.',
    },
    {
      name: 'Dee Marsh',
      email: 'dee.marsh@example.com',
      message:
        'Signed up for the beta list last week. Any idea when the beta opens for club members?\n\nThanks for building this.',
    },
    {
      name: 'Ray Odom',
      email: 'rayodom@example.com',
      message: 'Can the club president hand billing to our treasurer without leaving the club?',
    },
    {
      name: 'June Tillman',
      email: 'jtillman@example.net',
      message: 'Map packs worked great in the bottoms with no signal. Can we get a hybrid basemap?',
    },
  ];
  return Array.from({ length: count }, (_, i) => ({
    id: `0c0ffee0-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    ...samples[i % samples.length]!,
    createdAt: new Date(at - i * 3_600_000).toISOString(),
  }));
}

/** The code the fake sign-in accepts for a challenge kind (its length follows emailCodeRules). */
export const testCode = (kind: CodeChallenge['kind'] = 'signIn') =>
  '2468135790'.slice(0, emailCodeRules(kind).length);

/** Who the fake sign-in signs in: Dale, sampleData()'s admin. */
export const SIGNED_IN = { userId: userId(1), email: 'dale@example.com' };

/** Tokens for SIGNED_IN, good for an hour (a kept session restores from them). */
export const fakeTokens = (): AuthTokens => ({
  accessToken: 'a',
  idToken: fakeIdToken(SIGNED_IN),
  refreshToken: 'r',
  expiresAt: Date.now() + 3_600_000,
});

/** Cognito stand-in: emails "send" instantly and only testCode(kind) signs in (as SIGNED_IN). */
export function fakeCognitoAuth(kind: CodeChallenge['kind'] = 'signIn'): CognitoAuth {
  const tokens = fakeTokens();
  return {
    requestCode: async (email) =>
      kind === 'signIn' ? { kind, email, session: 's' } : { kind, email },
    async confirmCode(challenge, code) {
      if (code !== testCode(challenge.kind)) throw new CognitoAuthError('wrong_code');
      return tokens;
    },
    refresh: async () => tokens,
    revoke: async () => undefined,
  };
}
