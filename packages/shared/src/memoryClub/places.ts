// The in-memory club service's properties, stands and zones: inputs through the shared schemas
// and the club API's own rules (one outline, zones on the ground, ids kept or counted).
import { ClubApiRequestError } from '../api/apiClient';
import {
  type Property,
  PropertyCreateSchema,
  PropertyUpdateSchema,
  type Stand,
  StandCreateSchema,
  StandUpdateSchema,
  type Zone,
  ZoneCreateSchema,
  ZoneUpdateSchema,
} from '../club/club';
import {
  canAddProperty,
  PROPERTY_PROBLEMS,
  propertyProblem,
  propertyProblemWords,
} from '../club/properties';
import { zoneOnGround, zoneProblemWords, zonesOfProperty } from '../club/zones';
import { type AnsweredCalls, type ClubContext, requireAdmin, stamp } from './context';
import { createdOnce, found, keptOrCounted, type Patch, patched, recordId } from './data';

/** Where a kind of place's ids start: its id letter, and the counted mesh ids' floor. */
const PROPERTY_IDS = { letter: 'd', from: 0 };
const STAND_IDS = { letter: '', from: 0 };
const ZONE_IDS = { letter: 'a', from: 100 };

/** A new place's id and mesh id: the phone's own, else the club service's (keptOrCounted). */
function placeIds(
  places: readonly { meshId: number }[],
  proposed: { id?: string | undefined; meshId?: number | undefined },
  ids: { letter: string; from: number },
) {
  const meshId = keptOrCounted(places, proposed.meshId, ids.from);
  return { id: proposed.id ?? recordId(ids.letter, meshId), meshId };
}

/** A property as the club service saves it, its line held to the club's others (the shared rule). */
export function savedProperty(
  context: ClubContext,
  clubId: string,
  fields: Pick<Property, 'name' | 'boundary'> & Patch<Property>,
): Property {
  const { data } = context;
  const { id, meshId, ...rest } = fields;
  const now = stamp();
  const { name, boundary } = fields;
  const ids = placeIds(data.properties, { id, meshId }, PROPERTY_IDS);
  const saved = { ...ids, clubId, active: true, name, boundary, createdAt: now, updatedAt: now };
  const property = patched<Property>(saved, rest);
  data.properties = [...data.properties, property];
  return property;
}

/** The club service's own check of a property's line among the club's others. */
function checkLine({ data }: ClubContext, property: Pick<Property, 'boundary'>, id?: string) {
  const others = data.properties.filter((p) => p.active && p.id !== id);
  const itsZones = id ? zonesOfProperty(data.zones, data.properties, id) : [];
  const problem = propertyProblem(property, others, itsZones);
  if (problem) throw new ClubApiRequestError('invalid', 400, propertyProblemWords(problem));
}

export function propertyCalls(
  context: ClubContext,
): AnsweredCalls<'listProperties' | 'createProperty' | 'updateProperty' | 'deleteProperty'> {
  const { data } = context;
  return {
    listProperties: () => data.properties.filter((p) => p.active),
    createProperty(clubId, create) {
      requireAdmin(context);
      const fields = PropertyCreateSchema.parse(create);
      return createdOnce(data.properties, fields.id, () => {
        if (!canAddProperty(data.properties.filter((p) => p.active).length))
          throw new ClubApiRequestError('invalid', 400, PROPERTY_PROBLEMS.tooMany());
        checkLine(context, fields);
        return savedProperty(context, clubId, fields);
      });
    },
    updateProperty(_clubId, id, patch) {
      requireAdmin(context);
      const { acreage, ...fields } = PropertyUpdateSchema.parse(patch);
      const { acreage: typed, ...saved } = found(data.properties, id);
      if (fields.boundary) checkLine(context, { boundary: fields.boundary }, id);
      const kept = acreage === null ? undefined : (acreage ?? typed);
      const updated: Property = patched(saved as Property, {
        ...fields,
        ...(kept === undefined ? {} : { acreage: kept }),
        updatedAt: stamp(),
      });
      data.properties = data.properties.map((p) => (p.id === id ? updated : p));
      return updated;
    },
    deleteProperty(_clubId, id) {
      requireAdmin(context);
      found(data.properties, id);
      data.properties = data.properties.filter((p) => p.id !== id);
      data.mapPacks = data.mapPacks.filter((p) => p.propertyId !== id);
    },
  };
}

/**
 * The club service's own check of an active zone (the shared rule, `zoneOnGround`), refused in
 * its words; the property it belongs to (the one it names, else where it lies). A club with no
 * property line takes zones as they come: tests of the mesh ids and the outbox set them up so.
 */
function homeZone<Z extends Pick<Zone, 'boundary' | 'active'> & Partial<Zone>>(
  { data }: ClubContext,
  zone: Z,
): Z {
  if (zone.active === false || data.properties.length === 0) return zone;
  const { property, found: problem } = zoneOnGround(zone, data.properties, data.zones);
  if (problem) throw new ClubApiRequestError('invalid', 400, zoneProblemWords(problem));
  return { ...zone, propertyId: property!.id };
}

export function standCalls(
  context: ClubContext,
): AnsweredCalls<'listStands' | 'createStand' | 'updateStand' | 'deleteStand'> {
  const { data } = context;
  return {
    listStands: () => [...data.stands],
    createStand(clubId, create) {
      requireAdmin(context);
      const { id, meshId, ...fields } = StandCreateSchema.parse(create);
      return createdOnce(data.stands, id, () => {
        const now = stamp();
        const stand: Stand = {
          ...placeIds(data.stands, { id, meshId }, STAND_IDS),
          clubId,
          ...fields,
          createdAt: now,
          updatedAt: now,
        };
        data.stands = [...data.stands, stand];
        return stand;
      });
    },
    updateStand(_clubId, id, patch) {
      requireAdmin(context);
      const fields = StandUpdateSchema.parse(patch);
      const updated = patched(found(data.stands, id), { ...fields, updatedAt: stamp() });
      data.stands = data.stands.map((s) => (s.id === id ? updated : s));
      return updated;
    },
    deleteStand(_clubId, id) {
      requireAdmin(context);
      found(data.stands, id);
      data.stands = data.stands.filter((s) => s.id !== id);
    },
  };
}

export function zoneCalls(
  context: ClubContext,
): AnsweredCalls<'listZones' | 'createZone' | 'updateZone' | 'deleteZone'> {
  const { data } = context;
  return {
    listZones: () => [...data.zones],
    createZone(clubId, create) {
      requireAdmin(context);
      const { id, meshId, ...fields } = ZoneCreateSchema.parse(create);
      return createdOnce(data.zones, id, () => {
        const now = stamp();
        const zone: Zone = homeZone(context, {
          ...placeIds(data.zones, { id, meshId }, ZONE_IDS),
          clubId,
          ...fields,
          createdAt: now,
          updatedAt: now,
        });
        data.zones = [...data.zones, zone];
        return zone;
      });
    },
    updateZone(_clubId, id, patch) {
      requireAdmin(context);
      const fields = ZoneUpdateSchema.parse(patch);
      const zone = found(data.zones, id);
      const updated = homeZone(context, patched(zone, { ...fields, updatedAt: stamp() }));
      data.zones = data.zones.map((a) => (a.id === id ? updated : a));
      return updated;
    },
    deleteZone(_clubId, id) {
      requireAdmin(context);
      found(data.zones, id);
      data.zones = data.zones.filter((a) => a.id !== id);
    },
  };
}
