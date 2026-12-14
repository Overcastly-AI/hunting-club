// The web tests' club service: the one in-memory club API (createMemoryClubApi) over the sample
// club, which may answer slowly. The sample club, its sign-in and Operator samples live with it
// in @huntclub/shared/memoryClub, which the dev-only demo serves too.
import {
  ClubApiRequestError,
  formatAcres,
  propertyLinePolygon,
  type ClubApiClient,
  type MapPack,
  type Property,
} from '@huntclub/shared';
import { keptOrCounted, packFields, sampleData } from '@huntclub/shared/memoryClub';
import { createMemoryClubApi, type MemoryClubData } from '@huntclub/shared/testing';

export {
  fakeCognitoAuth,
  fakeTokens,
  OTHER_CLUBS,
  otherClub,
  sampleContactMessages,
  sampleData,
  sampleSiteVisits,
  SIGNED_IN,
  siteVisitsReport,
  testCode,
} from '@huntclub/shared/memoryClub';

/** The sample club's acres in words: its property line's (no deeded figure), "558 acres". */
export const SAMPLE_CLUB_ACRES = formatAcres(sampleData().club!.acreage!);

/** The signed-in person as a plain member of the club (the first member is the test's account). */
export function asMember(data: MemoryClubData): MemoryClubData {
  data.members[0] = { ...data.members[0]!, role: 'member' };
  return data;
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
export function withSecondProperty(data = sampleData()): MemoryClubData {
  const [first] = data.properties;
  const second: Property = {
    ...first!,
    id: '3b8e0f4c-6d7a-4b2c-8e9f-1a2b3c4d5e05',
    meshId: keptOrCounted(data.properties, undefined, 0),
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

/** The club service unreachable (no connection), as a call refuses. */
export const offline = () => new ClubApiRequestError('network', 0);

/** How long a slow club service (`fakeClubClient`'s `slow`) takes to answer each call. */
export const SLOW_ANSWER_MS = 150;

/**
 * The in-memory club service over `data`: the pages run the real adapter (api/admin.ts) against
 * it. `slow`: every call answers after SLOW_ANSWER_MS, as over a loaded network, so a test can
 * show a page never shows (or a test never reads) what it has not loaded yet.
 */
export function fakeClubClient(
  data: MemoryClubData = sampleData(),
  options: { slow?: boolean } = {},
): ClubApiClient {
  const client = createMemoryClubApi(data);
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
