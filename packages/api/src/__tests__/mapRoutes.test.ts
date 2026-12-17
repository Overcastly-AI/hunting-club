// The map routes (routes/map.ts) over the sample club's map-pack data in memory (no database):
// what a pack request checks, in which order, and what it hands the builder. Who may call them is
// club-data's authz; clubApiMapPacks.db.test.ts runs the same routes end to end.
import { box } from '@huntclub/club-data/testing';
import { SERVICE, userActor } from '@huntclub/club-data';
import {
  API_PATHS,
  apiPath,
  BASEMAPS,
  estimateClubPack,
  MAP_PACK_CLUB_INACTIVE,
  type MapPackRequest,
} from '@huntclub/shared';
import { createClubApi, type ClubApiDeps } from '../clubApi';
import { matchRoute, runRoute } from '../router';
import { mapRoutes } from '../routes/map';
import type { Ctx } from '../routes/context';
import { UNIT_USER, unitDeps } from '../testing/deps';
import { memoryMapPackData } from '../testing/mapPackData';
import { callApi } from '../testing/requests';

const PACK_ID = '00000000-0000-4000-8000-00000000a001';
const NOW = new Date('2026-12-01T12:00:00.000Z');

let world: ReturnType<typeof memoryMapPackData>;
let startMapPackBuild: jest.Mock<Promise<void>, [unknown]>;

beforeEach(() => {
  world = memoryMapPackData();
  startMapPackBuild = jest.fn(async (_build: unknown) => undefined);
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const packsPath = () => apiPath(API_PATHS.mapPacks, { clubId: world.club.id });

const deps = (more: Partial<ClubApiDeps> = {}) =>
  unitDeps(world.data, { startMapPackBuild, newId: () => PACK_ID, now: () => NOW, ...more });

const call = (method: string, path: string, body?: unknown, more?: Partial<ClubApiDeps>) =>
  callApi(createClubApi(deps(more)), method, path, {
    token: 't',
    ...(body === undefined ? {} : { body }),
  });

const requestPack = (body?: MapPackRequest, more?: Partial<ClubApiDeps>) =>
  call('POST', packsPath(), body, more);

describe('GET map packs', () => {
  it("lists the club's packs, for the caller", async () => {
    const res = await call('GET', packsPath());
    expect(res).toEqual({ status: 200, body: world.sample.mapPacks });
    expect(world.calls.listMapPacks).toHaveBeenCalledWith(userActor(UNIT_USER), world.club.id);
  });
});

describe('POST map packs', () => {
  it("starts a build of the property for the asking admin, and answers the pack's estimate", async () => {
    const [property] = world.sample.properties;
    const request = { basemap: 'aerial', maxZoom: 14 } as const;
    const res = await requestPack({ ...request, propertyId: property!.id });

    const { bounds, tiles, bytes } = estimateClubPack(property!.boundary, {
      ...request,
      minZoom: 8,
    });
    expect(res).toEqual({ status: 202, body: { packId: PACK_ID, tiles, bytes } });
    expect(startMapPackBuild).toHaveBeenCalledWith({
      clubId: world.club.id,
      packId: PACK_ID,
      basemap: 'aerial',
      minZoom: 8,
      maxZoom: 14,
      bounds,
      requestedBy: UNIT_USER,
    });
    expect(world.calls.startMapPackBuild).toHaveBeenCalledWith(
      userActor(UNIT_USER),
      world.club.id,
      { propertyId: property!.id, bounds, minZoom: 8, maxZoom: 14, source: BASEMAPS.aerial.source },
      { id: PACK_ID },
    );
    expect(world.sample.mapPacks.at(-1)).toMatchObject({ id: PACK_ID, status: 'building' });
  });

  it('names a new pack by a random UUID where no id maker is given', async () => {
    const res = await requestPack({ basemap: 'topo' }, { newId: undefined });
    expect(res.body.packId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-/);
  });
});

/** Why, the setup, the answer's status and error, and the request. */
const REFUSED: [string, () => void, number, object, MapPackRequest | undefined][] = [
  ['the body is empty', () => undefined, 400, { code: 'invalid' }, undefined],
  [
    "the club's subscription has ended",
    () => (world.sample.subscription = null),
    403,
    { code: 'club_inactive', message: MAP_PACK_CLUB_INACTIVE },
    { basemap: 'topo' },
  ],
  [
    'the property is over the pack caps',
    () => (world.sample.properties[0]!.boundary = box(-95, 35, 10)),
    400,
    { code: 'invalid', message: expect.stringContaining('too big for one pack') },
    { basemap: 'topo' },
  ],
];

describe('POST map packs refused', () => {
  it.each(REFUSED)(
    'refuses when %s, before starting anything',
    async (_, setup, status, error, body) => {
      setup();
      expect(await requestPack(body)).toEqual({
        status,
        body: { error: expect.objectContaining(error) },
      });
      expect(world.calls.startMapPackBuild).not.toHaveBeenCalled();
      expect(startMapPackBuild).not.toHaveBeenCalled();
    },
  );

  it('answers not_configured, recording no pack, until the builder is deployed', async () => {
    const res = await requestPack({ basemap: 'topo' }, { startMapPackBuild: undefined });
    expect(res).toMatchObject({ status: 503, body: { error: { code: 'not_configured' } } });
    expect(world.calls.startMapPackBuild).not.toHaveBeenCalled();
  });

  it('marks the pack failed, freeing the club, when the builder cannot be started', async () => {
    startMapPackBuild.mockRejectedValueOnce(new Error('lambda throttled'));
    expect((await requestPack({ basemap: 'topo' })).status).toBe(500);
    expect(world.calls.failMapPack).toHaveBeenCalledWith(
      SERVICE,
      world.club.id,
      PACK_ID,
      'the build could not be started',
    );
    expect(world.sample.mapPacks.at(-1)).toMatchObject({ id: PACK_ID, status: 'failed' });
    expect((await requestPack({ basemap: 'topo' }, { newId: undefined })).status).toBe(202);
  });
});

describe('POST map packs by the service', () => {
  it('passes on no requester for a build the service starts (no admin to credit)', async () => {
    const match = matchRoute(mapRoutes(world.data), 'POST', packsPath());
    if (!match.route) throw new Error('no map-pack route');
    const ctx: Ctx = { actor: SERVICE, query: new URLSearchParams(), deps: deps() };
    await runRoute(match.route, ctx, match.params, { basemap: 'topo' });
    expect(startMapPackBuild).toHaveBeenCalledWith(
      expect.not.objectContaining({ requestedBy: expect.anything() }),
    );
  });
});

describe('GET geocode', () => {
  it('refuses a search with no address, without asking the Census', async () => {
    const fetch = jest.fn();
    const path = apiPath(API_PATHS.geocode, { clubId: world.club.id });
    const res = await call('GET', path, undefined, { fetch });
    expect(res).toMatchObject({ status: 400, body: { error: { code: 'invalid' } } });
    expect(world.calls.authorizeAddressSearch).toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
