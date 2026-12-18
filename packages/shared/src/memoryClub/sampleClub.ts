// The sample club the in-memory club service serves in the web admin's tests and demo: the
// sample property (sample.ts) with its people, harvests, map packs, plans and subscription, and
// the other clubs its admin is in (job A19).
import { DAY_MS } from '../time';
import { CLUB_STANDARD_PLAN_ID } from '../pricing';
import type { Harvest, Member, Property, Subscription } from '../club/club';
import { compPaidThrough, compPlanDays, compSubscription } from '../operator';
import { mapPackKey, polygonBounds } from '../tiles/maps';
import { SAMPLE_CLUB_ID, SAMPLE_PROPERTY, SAMPLE_RECORD_TIME, sampleClubRecords } from '../sample';
import type { MemoryClubData } from './data';

const CLUB = SAMPLE_CLUB_ID;
const timestamps = { createdAt: SAMPLE_RECORD_TIME, updatedAt: SAMPLE_RECORD_TIME };
/** The sample club's people's account ids: `n` makes one (1 is Dale, its admin). */
export const sampleUserId = (n: number) =>
  `3c8e1f2a-4b5d-4e6f-8a9b-0c1d2e3f4a${String(n).padStart(2, '0')}`;
const SAMPLE = sampleClubRecords();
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
    userId: sampleUserId(member),
    species,
    sex,
    shared: true,
    harvestedAt,
    ...(standId ? { standId, areaId: ZONE_NORTH } : {}),
    ...(n === 1 ? { notes: '=8 point, "big" one' } : {}),
    ...timestamps,
  };
}

/** A map pack's fields (`n` makes its id) of `property` (the sample's by default). */
export function packFields(n: number, source: string, property: Property = SAMPLE.properties[0]!) {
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

function sampleMembers(): Member[] {
  const member = (n: number, displayName: string, initials: string, role: Member['role']) => ({
    clubId: CLUB,
    userId: sampleUserId(n),
    displayName,
    initials,
    role,
    ...timestamps,
  });
  return [
    { ...member(1, 'Dale Morgan', 'DM', 'admin'), nodeId: 0xdb01a2c4 },
    { ...member(2, 'Ruth Keller', 'RK', 'member'), nodeId: 0x3fe10b7d },
    { ...member(3, 'Sam Ortiz', 'SO', 'guest'), expiresAt: '2026-12-31T00:00:00.000Z' },
  ];
}

const sampleHarvests = () => [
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
];

/** The sample club, fresh on each call (its admin, Dale, is the one signed in). */
export function sampleData(): MemoryClubData {
  const { club, properties, zones, stands } = sampleClubRecords();
  return {
    club,
    properties,
    members: sampleMembers(),
    zones,
    invites: [],
    stands,
    harvests: sampleHarvests(),
    mapPacks: [
      {
        ...packFields(1, 'usgs-topo'),
        status: 'ready',
        sizeBytes: 12 * 1024 * 1024,
        builtAt: '2026-11-20T12:00:00.000Z',
      },
      { ...packFields(2, 'usgs-imagery'), status: 'failed', reason: 'USGS did not answer' },
    ],
    plans: [
      { id: CLUB_STANDARD_PLAN_ID, name: 'Club', active: true, ...timestamps },
      { id: 'club_legacy', name: 'Old club plan', active: false, ...timestamps },
    ],
    subscription: {
      clubId: CLUB,
      stripeCustomerId: 'cus_sample',
      stripeSubscriptionId: 'sub_sample',
      planId: CLUB_STANDARD_PLAN_ID,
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
): MemoryClubData {
  const data = sampleData();
  const { id, name } = OTHER_CLUBS[which];
  const [me, ...others] = data.members.map((m): Member => ({ ...m, clubId: id }));
  // Someone else runs the club when the sample admin is only a member.
  const members = [
    { ...me!, role },
    ...others.map((m, i) => (i === 0 && role !== 'admin' ? { ...m, role: 'admin' as const } : m)),
  ];
  const club = { ...data.club!, id, name, ...(created ? { createdBy: me!.userId } : {}) };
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

/** A sample pilot plan's last day: this many days from today (UTC). */
export const SAMPLE_COMP_DAYS = 60;

/**
 * `sub`'s club on a complimentary pilot plan (product order item 9) through SAMPLE_COMP_DAYS from
 * `now`: the club plan with no Stripe ids, as an operator's grant leaves it.
 */
export const samplePilotPlan = (sub: Subscription, now: number): Subscription =>
  compSubscription(
    sub.clubId,
    compPaidThrough(compPlanDays(now + SAMPLE_COMP_DAYS * DAY_MS).min),
    sub.createdAt,
    sub.updatedAt,
  );
