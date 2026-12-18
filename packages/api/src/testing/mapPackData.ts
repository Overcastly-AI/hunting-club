/**
 * The map-pack calls of ClubData in memory, for the unit tests of the map routes and the map-pack
 * builder (no DynamoDB Local; clubApiMapPacks.db and mapPackBuilder.db run club-data's own). Its
 * club is the shared sample club (@huntclub/shared/memoryClub): its property, subscription and
 * packs. As club-data: one build at a time, and settling a pack that is gone is not_found. Each
 * call is a jest mock, so a test reads what it was asked and can make one fail.
 */
import { randomUUID } from 'node:crypto';
import { type ClubData, ClubDataError } from '@huntclub/club-data';
import {
  entitlementFor,
  type MapPack,
  mapPackKey,
  MAP_PACK_BUILD,
  type MapPackReady,
} from '@huntclub/shared';
import { type MemoryClubData, sampleData } from '@huntclub/shared/memoryClub';

const notFound = (what: string) => new ClubDataError('not_found', `${what} not found`);

type PackFields = Pick<MapPack, 'propertyId' | 'bounds' | 'minZoom' | 'maxZoom' | 'source'>;

/** A new building pack of the club (its build lock: none other building). */
function startBuild(sample: MemoryClubData, clubId: string, fields: PackFields, id: string) {
  if (sample.mapPacks.some((p) => p.status === 'building')) {
    throw new ClubDataError('conflict', 'a map pack is already being built for this club');
  }
  const now = Date.now();
  const pack: MapPack = {
    id,
    clubId,
    ...fields,
    s3Key: mapPackKey(clubId, id),
    status: 'building',
    expiresAt: new Date(now + MAP_PACK_BUILD.lockSeconds * 1000).toISOString(),
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
  };
  sample.mapPacks.push(pack);
  return pack;
}

/** Settles a building pack (ready or failed); not_found where it is gone. */
function settle(sample: MemoryClubData, id: string, fields: Partial<MapPack>): MapPack {
  const at = sample.mapPacks.findIndex((p) => p.id === id && p.status === 'building');
  if (at < 0) throw notFound('map pack');
  const { expiresAt: _lock, ...building } = sample.mapPacks[at] as Extract<
    MapPack,
    { status: 'building' }
  >;
  const settled = { ...building, ...fields, updatedAt: new Date().toISOString() } as MapPack;
  sample.mapPacks[at] = settled;
  return settled;
}

/** The sample club's map-pack data, and ClubData's map-pack calls over it. */
export function memoryMapPackData(sample: MemoryClubData = sampleData()) {
  const club = sample.club!;
  const calls = {
    listMapPacks: jest.fn(async (..._args: unknown[]) => [...sample.mapPacks]),
    authorizeAddressSearch: jest.fn(async (..._args: unknown[]) => undefined),
    getEntitlement: jest.fn(async (_actor: unknown, clubId: string) =>
      entitlementFor(clubId, sample.subscription ?? undefined),
    ),
    getPropertyForMapPack: jest.fn(async (_actor: unknown, _clubId: string, id?: string) => {
      const property = sample.properties.find((p) => id === undefined || p.id === id);
      if (!property) throw notFound('property');
      return { club, property };
    }),
    startMapPackBuild: jest.fn(
      async (_actor: unknown, clubId: string, fields: PackFields, options: { id?: string } = {}) =>
        startBuild(sample, clubId, fields, options.id ?? randomUUID()),
    ),
    finishMapPack: jest.fn(
      async (_actor: unknown, _clubId: string, id: string, { ready }: { ready: MapPackReady }) =>
        settle(sample, id, { status: 'ready', ...ready }),
    ),
    failMapPack: jest.fn(async (_actor: unknown, _clubId: string, id: string, reason: string) =>
      settle(sample, id, { status: 'failed', reason }),
    ),
  };
  return { sample, club, calls, data: calls as unknown as ClubData };
}
