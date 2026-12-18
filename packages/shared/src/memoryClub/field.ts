// The in-memory club service's harvests, map packs and address search.
import { clubPlanState } from '../entitlement';
import { MAP_PACK_CLUB_INACTIVE, MAP_PACK_PROPERTY, MapPackRequestSchema } from '../api/api';
import { ClubApiRequestError } from '../api/apiClient';
import { type Harvest, harvestCreateSchemaAt, harvestUpdateSchemaAt } from '../club/club';
import { GeocodeQuerySchema } from '../map/geocode';
import { BASEMAPS, estimateClubPack } from '../tiles/maps';
import { type AnsweredCalls, type ClubContext, clubOrThrow, stamp } from './context';
import { createdOnce, found, patched, recordId } from './data';
import { packFields } from './sampleClub';

export function harvestCalls(
  context: ClubContext,
): AnsweredCalls<'listHarvests' | 'createHarvest' | 'updateHarvest'> {
  const { data } = context;
  return {
    listHarvests: () => [...data.harvests],
    // A member's app shares their harvest: once under its own id, checked by the shared rule.
    createHarvest(clubId, create) {
      if (data.harvestRefusal) throw new ClubApiRequestError(data.harvestRefusal, 403);
      const { id, ...fields } = harvestCreateSchemaAt(new Date()).parse(create);
      return createdOnce(data.harvests, id, () => {
        const now = stamp();
        const harvest: Harvest = {
          id: id ?? recordId('e', data.harvests.length + 1),
          clubId,
          userId: context.userId,
          ...fields,
          createdAt: now,
          updatedAt: now,
        };
        data.harvests = [...data.harvests, harvest];
        return harvest;
      });
    },
    updateHarvest(_clubId, id, patch) {
      const fields = harvestUpdateSchemaAt(new Date()).parse(patch);
      const updated = patched(found(data.harvests, id), { ...fields, updatedAt: stamp() });
      data.harvests = data.harvests.map((h) => (h.id === id ? updated : h));
      return updated;
    },
  };
}

/** The property a pack is asked for: the one named, else the club's only one. */
function packProperty({ data }: ClubContext, propertyId: string | undefined) {
  const active = data.properties.filter((p) => p.active);
  if (propertyId) return active.find((p) => p.id === propertyId);
  return active.length === 1 ? active[0] : undefined;
}

export function mapPackCalls(
  context: ClubContext,
): AnsweredCalls<'listMapPacks' | 'requestMapPack' | 'geocodeAddress'> {
  const { data } = context;
  return {
    listMapPacks: () => [...data.mapPacks],
    requestMapPack(_clubId, request) {
      const { basemap, propertyId } = MapPackRequestSchema.parse(request);
      // The club service's own checks: an open plan, a property, the size cap, one build at a time.
      clubOrThrow(context);
      const property = packProperty(context, propertyId);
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
      const pack = packFields(n, BASEMAPS[basemap].source, property);
      data.mapPacks = [
        ...data.mapPacks,
        { ...pack, status: 'building', expiresAt: '2026-11-26T13:00:00.000Z' },
      ];
      return { packId: pack.id, tiles: estimate.tiles, bytes: estimate.bytes };
    },
    // As the route: a street address only, then the ones starting with its house number.
    geocodeAddress(_clubId, address) {
      const parsed = GeocodeQuerySchema.safeParse(address);
      if (!parsed.success) throw new ClubApiRequestError('invalid', 400);
      const number = parsed.data.split(/\s/)[0]!;
      return (data.addresses ?? []).filter((a) => a.label.startsWith(`${number} `));
    },
  };
}
