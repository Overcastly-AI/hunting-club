// Dev-only: the admin over the in-memory club API (the tests' too), for screenshots and design
// review (/app/?demo=<scenario>). Only the kit build and `vite dev` include it (Root.tsx);
// production builds drop it. Signed in as the sample admin unless the scenario says otherwise.
import {
  ClubSession,
  type CodeChallenge,
  compPaidThrough,
  compPlanDays,
  compSubscription,
  DAY_MS,
  memoryTokenStore,
  type Member,
} from '@huntclub/shared';
import { adminApi } from '../api/admin';
import type { WebClubServices } from '../cloud';
import { served } from './latency';
import { samplePack } from '@huntclub/shared/sample';
import {
  createMemoryClubApi,
  fakeCognitoAuth,
  fakeTokens,
  type MemoryClubData,
  otherClub,
  sampleContactMessages,
  sampleData,
  sampleSiteVisits,
} from '@huntclub/shared/memoryClub';

export const DEMO_SCENARIOS = [
  'trial',
  'freeTrial',
  'active',
  'ending',
  'pastDue',
  'canceled',
  'none',
  'noPlans',
  'noClub',
  'signedOut',
  'signUp',
  'loading',
  'slow',
  'alone',
  'noLine',
  'smallZone',
  'zoneProblem',
  'oneStand',
  'fiveStands',
  'member',
  'memberOneStand',
  'memberFiveStands',
  'operator',
  'operatorEmpty',
  'pilot',
  'comp',
  'clubs',
  'clubLimit',
] as const;
export type DemoScenario = (typeof DEMO_SCENARIOS)[number];

export const isDemoScenario = (value: string | null): value is DemoScenario =>
  (DEMO_SCENARIOS as readonly (string | null)[]).includes(value);

const iso = (at: number) => new Date(at).toISOString();

/** The `comp` scenario's pilot plan ends this many days from today (its last day, UTC). */
export const DEMO_COMP_DAYS = 60;

/**
 * The `smallZone` scenario's extra zone: a food plot of about 2 acres (90 m on a side) in the
 * property's open east end, the size UAT 2026-12-02 found its editor opening zoomed out on.
 */
export const DEMO_SMALL_ZONE = {
  name: 'Food Plot',
  boundary: {
    type: 'Polygon' as const,
    coordinates: [
      [
        [-89.9845, 40.0025],
        [-89.98345, 40.0025],
        [-89.98345, 40.00331],
        [-89.9845, 40.00331],
        [-89.9845, 40.0025],
      ] as [number, number][],
    ],
  },
};

/**
 * Stands and zones' shapes (UI review 2026-12-09, round 4): signed in as a member (no Add stand
 * or Draw zone), and a club of one stand or five (the sample's three, and two more beside them).
 */
const STAND_SCENARIOS: Partial<Record<DemoScenario, { member: boolean; stands: 1 | 3 | 5 }>> = {
  oneStand: { member: false, stands: 1 },
  fiveStands: { member: false, stands: 5 },
  member: { member: true, stands: 3 },
  memberOneStand: { member: true, stands: 1 },
  memberFiveStands: { member: true, stands: 5 },
};

function standsOf(data: MemoryClubData, count: 1 | 3 | 5) {
  const [first] = data.stands;
  const more = ['Ridge Box Blind', 'Cedar Ladder'].map((name, i) => ({
    ...first!,
    id: `5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c${String(i + 10)}`,
    meshId: data.stands.length + i + 1,
    name,
    lat: first!.lat + 0.0012 * (i + 1),
    lon: first!.lon - 0.0015 * (i + 1),
  }));
  return [...data.stands, ...more].slice(0, count);
}

/** More of a club than the tests need: people with radios, a guest whose pass ends soon. */
function demoData(scenario: DemoScenario, now: number): MemoryClubData {
  const data = sampleData();
  // The admin's row as the pattern, without their radio.
  const { nodeId: _radio, ...first } = data.members[0]!;
  const person = (
    n: number,
    displayName: string,
    initials: string,
    extra: Partial<Member> = {},
  ) => ({
    ...first,
    userId: `${first.userId.slice(0, -2)}${String(n).padStart(2, '0')}`,
    displayName,
    initials,
    role: 'member' as const,
    ...extra,
  });
  data.members.push(
    person(11, 'Marcus Webb', 'MW', { nodeId: 0x5a11c0de }),
    person(12, 'Tom Avery', 'TA', { nodeId: 0x7a0400f3 }),
    person(13, 'June Hadley', 'JH', { role: 'admin', nodeId: 0x1f2e3d4c }),
    person(14, 'Lena Suggs', 'LS'),
    person(15, 'Cal Reed', 'CR', { role: 'guest', expiresAt: iso(now + 3 * DAY_MS) }),
  );
  data.invites.push({
    id: '7b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d01',
    clubId: data.club!.id,
    token: '0f'.repeat(16),
    role: 'member',
    uses: 0,
    expiresAt: iso(now + 10 * DAY_MS),
    createdAt: iso(now - DAY_MS),
    updatedAt: iso(now - DAY_MS),
  });
  // The one ready pack is the sample's aerial one, drawn under My club's plan: its archive is
  // committed (sample-pack/) and scripts/kitServer.ts serves it. The tests' ready Topo pack has
  // no archive, so the demo does not claim it (a missing pack is a 404, and the map says it could
  // not load it); their failed pack stays, for Map packs' failed row.
  data.mapPacks = [
    ...data.mapPacks.filter((pack) => pack.status !== 'ready'),
    samplePack(data.club!.id),
  ];
  const stands = STAND_SCENARIOS[scenario];
  if (stands) {
    data.stands = standsOf(data, stands.stands);
    // June Hadley stays an admin: the club keeps one.
    if (stands.member) data.members[0] = { ...data.members[0]!, role: 'member' };
  }
  const sub = data.subscription!;
  switch (scenario) {
    case 'trial':
      data.subscription = {
        ...sub,
        status: 'trialing',
        interval: 'year',
        paidThrough: iso(now + 2 * DAY_MS),
      };
      break;
    case 'freeTrial':
      // On the free trial with its end not near: the trial's line, no notice.
      data.subscription = {
        ...sub,
        status: 'trialing',
        interval: 'year',
        paidThrough: iso(now + 10 * DAY_MS),
      };
      break;
    case 'active':
      data.subscription = { ...sub, interval: 'year' };
      break;
    case 'ending':
      data.subscription = {
        ...sub,
        interval: 'month',
        cancelAtPeriodEnd: true,
        paidThrough: iso(now + 12 * DAY_MS),
      };
      break;
    case 'pastDue':
      data.subscription = {
        ...sub,
        status: 'past_due',
        interval: 'month',
        paidThrough: iso(now - 2 * DAY_MS),
      };
      break;
    case 'canceled':
      data.subscription = {
        ...sub,
        status: 'canceled',
        interval: 'year',
        paidThrough: iso(now - 20 * DAY_MS),
      };
      break;
    case 'none':
      data.subscription = null;
      break;
    case 'noPlans':
      data.subscription = null;
      data.plans = [];
      break;
    case 'noClub':
    case 'signUp':
      data.club = null;
      break;
    case 'signedOut':
    case 'loading':
      break;
    case 'slow':
    case 'operator':
      // The product owner's account (also a club admin): the Operator area and its messages
      // (`slow` too, so every admin page is there to load slowly).
      data.operator = true;
      data.contactMessages = sampleContactMessages(now);
      data.siteVisits = sampleSiteVisits(new Date(now));
      break;
    case 'operatorEmpty':
      data.operator = true;
      data.contactMessages = [];
      break;
    case 'pilot':
      // The product owner, their club on no plan yet: Pilot clubs' form can give it one (job O03).
      data.operator = true;
      data.contactMessages = [];
      data.subscription = null;
      break;
    case 'comp':
      // A pilot club (product order item 9): the club plan free through a last day, no Stripe.
      data.subscription = compSubscription(
        data.club!.id,
        compPaidThrough(compPlanDays(now + DEMO_COMP_DAYS * DAY_MS).min),
        sub.createdAt,
        sub.updatedAt,
      );
      break;
    case 'clubs':
      // Job A19: two more clubs, one as a member and one the sample admin made; one more may be made.
      data.otherClubs = [otherClub(0, 'member', false, now), otherClub(1, 'admin', true, now)];
      break;
    case 'clubLimit':
      // Job A19: the sample admin made all three of their clubs, the most one account may.
      data.club = { ...data.club!, createdBy: data.members[0]!.userId };
      data.otherClubs = [otherClub(0, 'admin', true, now), otherClub(1, 'admin', true, now)];
      break;
    case 'alone':
      // Only the signed-in admin: the roster's empty state.
      data.members = data.members.slice(0, 1);
      break;
    case 'smallZone': {
      const [first] = data.zones;
      data.zones.push({
        ...first!,
        id: '3b8e0f4c-6d7a-4f2b-8c9d-1e3f5a7b9c04',
        meshId: data.zones.length + 1,
        ...DEMO_SMALL_ZONE,
      });
      break;
    }
    case 'zoneProblem': {
      // A zone saved before the zone rule over another (UI review 2026-12-08): both rows say
      // "Fix this zone" and why, the longest words the Stands and zones tables hold.
      const [first] = data.zones;
      data.zones.push({
        ...first!,
        id: '7c2d9a1e-4b5f-4e8a-9d3c-2f6b8e1a5c07',
        meshId: data.zones.length + 1,
        name: 'Old Creek Bottom Hardwoods',
      });
      break;
    }
    case 'noLine': {
      // A new club as the owner first sees it: no property, zones, stands or packs yet.
      data.properties = [];
      data.zones = [];
      data.stands = [];
      data.mapPacks = [];
      break;
    }
  }
  return data;
}

/**
 * Signed out at first: `signedOut` signs in an existing account (the sign-in code); `signUp` signs
 * up a new one (the sign-up code), which has no club yet (job A01).
 */
const SIGNED_OUT: Partial<Record<DemoScenario, CodeChallenge['kind']>> = {
  signedOut: 'signIn',
  signUp: 'signUp',
};

export function demoServices(scenario: DemoScenario, now = Date.now()): WebClubServices {
  const signedOut = SIGNED_OUT[scenario];
  const store = memoryTokenStore(signedOut ? null : fakeTokens());
  const session = new ClubSession(fakeCognitoAuth(signedOut), store);
  const api = adminApi(createMemoryClubApi(demoData(scenario, now)), session);
  return { session, api: served(scenario, api) };
}
