import { ClubDataError, type ClubData, SERVICE, validate } from '@huntclub/club-data';
import {
  API_PATHS,
  BASEMAPS,
  estimateClubPack,
  GEOCODE,
  GeocodeQuerySchema,
  type GeocodeResponse,
  hasClubFeatures,
  MAP_PACK_CLUB_INACTIVE,
  MapPackRequestSchema,
  type MapPackRequestResponse,
} from '@huntclub/shared';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { GEOCODE_HEADERS, geocodeAddress } from '../geocode';
import type { Route } from '../router';
import { type Ctx, route } from './context';

type BuildPayload = Parameters<NonNullable<Ctx['deps']['startMapPackBuild']>>[0];

/** Starts the background build for the requesting admin, freeing the club again if it cannot start. */
async function launchBuild(data: ClubData, c: Ctx, build: Omit<BuildPayload, 'requestedBy'>) {
  const requestedBy = c.actor.kind === 'user' ? c.actor.userId : undefined;
  try {
    await c.deps.startMapPackBuild?.({ ...build, ...(requestedBy ? { requestedBy } : {}) });
  } catch (error) {
    // Free the club again; the pack shows why.
    await data.failMapPack(SERVICE, build.clubId, build.packId, 'the build could not be started');
    throw error;
  }
}

/** Admin: build a map pack of one of the club's properties (one basemap) in the background. */
async function requestMapPack(
  data: ClubData,
  c: Ctx,
  clubId: string,
  request: z.output<typeof MapPackRequestSchema>,
): Promise<MapPackRequestResponse> {
  const { propertyId, ...build } = request;
  const { club, property } = await data.getPropertyForMapPack(c.actor, clubId, propertyId);
  const now = c.deps.now?.() ?? new Date();
  if (!hasClubFeatures(await data.getEntitlement(c.actor, club.id), now)) {
    throw new ClubDataError('club_inactive', MAP_PACK_CLUB_INACTIVE);
  }
  const { bounds, ...estimate } = estimateClubPack(property.boundary, build);
  if (estimate.overLimit) {
    throw new ClubDataError(
      'invalid',
      `the property is too big for one pack (${estimate.overLimit})`,
    );
  }
  if (!c.deps.startMapPackBuild) {
    throw new ClubDataError('not_configured', 'map packs are not set up yet');
  }
  // Records the pack as building and takes the club's build lock (409 if busy).
  const { minZoom, maxZoom, basemap } = build;
  const pack = await data.startMapPackBuild(
    c.actor,
    club.id,
    {
      propertyId: property.id,
      bounds,
      minZoom,
      maxZoom,
      source: BASEMAPS[basemap].source,
    },
    { id: (c.deps.newId ?? randomUUID)() },
  );
  await launchBuild(data, c, { clubId: club.id, packId: pack.id, bounds, ...build });
  return { packId: pack.id, tiles: estimate.tiles, bytes: estimate.bytes };
}

/** Map packs and the address search for the club's map. */
export function mapRoutes(data: ClubData): Route<Ctx>[] {
  return [
    route({
      method: 'GET',
      path: API_PATHS.mapPacks,
      handle: (c, p) => data.listMapPacks(c.actor, p.clubId),
    }),
    route({
      method: 'POST',
      path: API_PATHS.mapPacks,
      status: 202,
      // An empty body is an empty request, so the refusal names the field it needs.
      body: z.preprocess((body) => body ?? {}, MapPackRequestSchema),
      handle: (c, p, request) => requestMapPack(data, c, p.clubId, request),
    }),

    // A street address for the club's map (any member): the web admin's search, which cannot
    // ask the Census itself (no CORS headers). The app asks the Census straight.
    route({
      method: 'GET',
      path: API_PATHS.geocode,
      headers: GEOCODE_HEADERS,
      handle: async (c, p): Promise<GeocodeResponse> => {
        await data.authorizeAddressSearch(c.actor, p.clubId);
        const address = validate(GeocodeQuerySchema, c.query.get(GEOCODE.queryParam) ?? '');
        return { results: await geocodeAddress(c.deps.fetch ?? fetch, address) };
      },
    }),
  ];
}
