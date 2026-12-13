/**
 * A club's properties (docs/SPEC.md "Properties, zones and location privacy"): the separate
 * pieces of ground it hunts, each with a name, a line, an acreage, its own map pack and a mesh id
 * (the places rule, places.ts). Members read them; admins write them. Items in the club's own
 * partition (`PROPERTY#<id>`), never infrastructure of their own.
 *
 * The shared rules (`propertyProblem`, and `zoneProblem` for zones, zones.ts) need the club's
 * other properties and zones (its "ground"), so every property and zone write reads them and
 * lands only if they are unchanged since: each write bumps the club item's `propertyVersion` on
 * condition it is still the version read (a concurrent write makes it read again). The cap on
 * properties per club is checked the same way.
 *
 * Clubs from before properties kept one line on the club item (`boundary`, `acreage`). The first
 * read or write of such a club moves it into a first property named after the club, in one
 * transaction conditioned on the club item still having the line (migrateClubLine): idempotent,
 * and run once however many reads race. Its map packs get that property's id. Reads of the club
 * carry the first property's line as `boundary` for app versions from before properties
 * (clubView). In the same way, every area from before zones (a zone with no `propertyId`) gets the
 * property it lies in (`zoneHome`, else the first) once the club has one (migrateZones): one
 * conditional write each, idempotent. A zone that breaks the rule is kept as it is, never
 * deleted or clipped: the zone lists flag it ("Fix this zone", zoneFindings).
 */
import {
  canAddProperty,
  COUNTED_MESH_IDS,
  type Club,
  ClubSchema,
  clubWithProperties,
  type Polygon,
  type Property,
  type PropertyCreate,
  PropertyCreateSchema,
  type PropertyFinding,
  propertyProblem,
  propertyProblemWords,
  PropertySchema,
  type PropertyUpdate,
  PropertyUpdateSchema,
  type Zone,
  zoneHome,
  ZoneSchema,
  zonesOfProperty,
} from '@huntclub/shared';
import type { Actor } from '../actor';
import {
  type Ctx,
  EXISTS,
  get,
  type Item,
  NOT_EXISTS,
  setFields,
  transact,
  TransactionFailed,
  type TxItem,
} from '../db';
import { ClubDataError } from '../errors';
import { ATTR, keys } from '../items';
import { removePackFiles } from '../packFiles';
import { emitFirstInClub } from '../productEvents';
import { authorizeClub, fromItem, notFound, queryClubCollection, validate } from './common';
import { authorizeOpenClub } from './openPlan';
import { createOnce, writeNewPlace } from './newPlaces';

/** The club item's count of property writes: what a property write is conditioned on. */
const VERSION = 'propertyVersion';
/** The club item's attributes from before properties: its line and its acreage. */
const OLD_LINE_NAMES = { '#line': 'boundary', '#acres': 'acreage' } as const;
/** A write that lost to a concurrent one reads the club again, up to this many times. */
const MAX_ATTEMPTS = 5;
/** DynamoDB's limit on the items of one transaction. */
const TRANSACTION_MAX = 100;

/** The club's properties, first first (the lowest mesh id: counted ids come before derived). */
async function readProperties(ctx: Ctx, clubId: string): Promise<Property[]> {
  const items = await queryClubCollection(ctx, clubId, 'property');
  return items.map((i) => fromItem(PropertySchema, i)).sort((a, b) => a.meshId - b.meshId);
}

/** A club item still holding its line from before properties. */
const hasOldLine = (item: Item | undefined) => item !== undefined && item.boundary !== undefined;

/** The first property a club's line from before properties moves into, named after the club. */
function firstProperty(ctx: Ctx, clubId: string, club: Club, boundary: Polygon): Property {
  const now = ctx.nowIso();
  return {
    id: ctx.newId(),
    clubId,
    // The club's first counted property id, its counter started in the same transaction (a
    // club with its line on the club item never had a property), so racing reads waste none.
    meshId: COUNTED_MESH_IDS.min,
    name: club.name,
    active: true,
    boundary,
    ...(club.acreage === undefined ? {} : { acreage: club.acreage }),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Moves a club's line from before properties into its first property (see the file comment).
 * Does nothing for a club already moved. A concurrent first read that loses reads the result.
 */
async function migrateClubLine(ctx: Ctx, clubId: string, item: Item): Promise<void> {
  const club = fromItem(ClubSchema, item);
  if (!club.boundary) return;
  const property = firstProperty(ctx, clubId, club, club.boundary);
  const packs = (await queryClubCollection(ctx, clubId, 'mapPack')).filter((p) => !p.propertyId);
  const packUpdate = (pack: Item): TxItem => ({
    update: { [ATTR.PK]: String(pack[ATTR.PK]), [ATTR.SK]: String(pack[ATTR.SK]) },
    set: 'SET propertyId = :propertyId',
    condition: `${EXISTS} AND attribute_not_exists(propertyId)`,
    values: { ':propertyId': property.id },
  });
  const inline = packs.slice(0, TRANSACTION_MAX - 3);
  try {
    await transact(ctx, [
      {
        update: keys.club(clubId),
        set: 'REMOVE #line, #acres SET #v = if_not_exists(#v, :zero) + :one',
        condition: 'attribute_exists(#line)',
        names: { '#v': VERSION, ...OLD_LINE_NAMES },
        values: { ':zero': 0, ':one': 1 },
      },
      {
        put: { ...keys.inClub(clubId, 'property', property.id), ...property },
        condition: NOT_EXISTS,
      },
      {
        put: { ...keys.meshCounter(clubId, 'property'), lastValue: property.meshId },
        condition: NOT_EXISTS,
      },
      ...inline.map(packUpdate),
    ]);
  } catch (e) {
    // Another first read moved it (or a pack changed meanwhile: the next read tries again).
    if (e instanceof TransactionFailed) return;
    throw e;
  }
  // A club with more packs than one transaction holds: the rest, each on its own.
  for (const pack of packs.slice(inline.length)) {
    await transact(ctx, [packUpdate(pack)]).catch((e: unknown) => {
      if (!(e instanceof TransactionFailed)) throw e;
    });
  }
}

/**
 * The club item, its line from before properties moved into a first property if it still had
 * one (migrateClubLine); undefined for no club.
 */
export async function readClubItem(ctx: Ctx, clubId: string): Promise<Item | undefined> {
  const item = await get(ctx, keys.club(clubId));
  if (!hasOldLine(item)) return item;
  await migrateClubLine(ctx, clubId, item!);
  return get(ctx, keys.club(clubId));
}

/**
 * The club as the API returns it: its acreage the sum of its active properties' (none without
 * any), and its first active property's line as `boundary`, for app versions from before
 * properties (until the oldest supported app reads properties).
 */
export async function clubView(ctx: Ctx, clubId: string, item: Item): Promise<Club> {
  const migrated = hasOldLine(item) ? await readClubItem(ctx, clubId) : item;
  if (!migrated) throw notFound();
  return clubWithProperties(fromItem(ClubSchema, migrated), await readProperties(ctx, clubId));
}

/**
 * Gives each area from before zones (no `propertyId`) a property once the club has one: the one
 * it lies in, else the first (it is then flagged). Returns the zones as they are now.
 */
async function migrateZones(
  ctx: Ctx,
  clubId: string,
  properties: readonly Property[],
  zones: Zone[],
): Promise<Zone[]> {
  const active = properties.filter((p) => p.active);
  if (active.length === 0) return zones;
  return Promise.all(
    zones.map(async (zone) => {
      if (zone.propertyId !== undefined) return zone;
      const propertyId = (zoneHome(zone.boundary, active) ?? active[0]!).id;
      try {
        await transact(ctx, [
          {
            update: keys.inClub(clubId, 'zone', zone.id),
            set: 'SET propertyId = :propertyId',
            condition: `${EXISTS} AND attribute_not_exists(propertyId)`,
            values: { ':propertyId': propertyId },
          },
        ]);
        return { ...zone, propertyId };
      } catch (e) {
        // Another read gave it its property (or it is gone): read what is there.
        if (!(e instanceof TransactionFailed)) throw e;
        const item = await get(ctx, keys.inClub(clubId, 'zone', zone.id));
        return item ? fromItem(ZoneSchema, item) : zone;
      }
    }),
  );
}

/**
 * What a property or zone write reads (and the zone and stand lists): the club's version, its
 * properties and its zones (areas from before zones given their property, migrateZones).
 */
export async function readGround(ctx: Ctx, clubId: string) {
  const item = await readClubItem(ctx, clubId);
  if (!item) throw notFound();
  const [properties, stored] = await Promise.all([
    readProperties(ctx, clubId),
    queryClubCollection(ctx, clubId, 'zone').then((items) =>
      items.map((i) => fromItem(ZoneSchema, i)),
    ),
  ]);
  const zones = await migrateZones(ctx, clubId, properties, stored);
  const version = typeof item[VERSION] === 'number' ? item[VERSION] : 0;
  return { version, properties, zones };
}
export type Ground = Awaited<ReturnType<typeof readGround>>;

/** The transaction item that lands a write only on the club's ground as it was read. */
export const sameGround = (clubId: string, version: number): TxItem => ({
  update: keys.club(clubId),
  set: 'SET #v = :next',
  condition: `${EXISTS} AND attribute_not_exists(#line) AND ${
    version === 0 ? 'attribute_not_exists(#v)' : '#v = :read'
  }`,
  names: { '#v': VERSION, '#line': OLD_LINE_NAMES['#line'] },
  values: { ':next': version + 1, ...(version === 0 ? {} : { ':read': version }) },
});

/** A property's active zones: what a redrawn line may not leave outside. */
const zonesOf = (ground: Ground, propertyId: string) =>
  zonesOfProperty(ground.zones, ground.properties, propertyId);

/** Refuses a finding of the shared rule, in its own words. */
function refuse(found: PropertyFinding | null) {
  if (found) throw new ClubDataError('invalid', propertyProblemWords(found));
}

/** Refuses a new property the shared rules would not take on this ground. */
function checkNewProperty(ground: Ground, fields: Pick<Property, 'active' | 'boundary'>) {
  if (!canAddProperty(ground.properties.length)) refuse({ problem: 'tooMany' });
  if (fields.active) {
    refuse(
      propertyProblem(
        fields,
        ground.properties.filter((p) => p.active),
        [],
      ),
    );
  }
}

/** Refuses an edit of property `id` the shared rules would not take (not_found for none). */
function checkPropertyEdit(
  ground: Ground,
  id: string,
  fields: Partial<Pick<Property, 'active' | 'boundary'>>,
) {
  const saved = ground.properties.find((p) => p.id === id);
  if (!saved) throw notFound();
  const next = { ...saved, ...fields };
  // Redrawn, or turned on: its zones must fit its line either way (the same rule).
  if (next.active && (fields.boundary !== undefined || fields.active !== undefined)) {
    const others = ground.properties.filter((p) => p.active && p.id !== id);
    refuse(propertyProblem(next, others, zonesOf(ground, id)));
  }
}

/** Runs a property or zone write on the ground as read, again on fresh ground if another write won. */
export async function onGround<T>(
  ctx: Ctx,
  clubId: string,
  write: (ground: Ground) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const ground = await readGround(ctx, clubId);
    try {
      return await write(ground);
    } catch (e) {
      if (!(e instanceof GroundChanged) || attempt >= MAX_ATTEMPTS) {
        if (e instanceof GroundChanged) {
          throw new ClubDataError('map_changed', 'the club map changed meanwhile; try again');
        }
        throw e;
      }
    }
  }
}

/** The club's ground changed between the read and the write (sameGround failed). */
export class GroundChanged extends Error {}

/** A failed property transaction: the ground changed (item 0), else the property is gone. */
function propertyFailure(e: unknown): never {
  if (e instanceof TransactionFailed) {
    if (e.failed.has(0)) throw new GroundChanged();
    throw notFound();
  }
  throw e;
}

export async function listProperties(ctx: Ctx, actor: Actor, clubId: string): Promise<Property[]> {
  await authorizeClub(ctx, actor, clubId, 'readPlaces');
  if (!(await readClubItem(ctx, clubId))) return [];
  return readProperties(ctx, clubId);
}

export async function createProperty(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  input: PropertyCreate,
): Promise<Property> {
  await authorizeOpenClub(ctx, actor, clubId, 'writePlaces');
  const { id: phoneId, meshId: proposed, ...fields } = validate(PropertyCreateSchema, input);
  const place = { clubId, kind: 'property' as const, id: phoneId, proposed };
  const read = (item: Item) => fromItem(PropertySchema, item);
  return createOnce(ctx, place, read, async (id) => {
    const property = await onGround(ctx, clubId, async (ground) => {
      checkNewProperty(ground, fields);
      const now = ctx.nowIso();
      const propertyOf = (meshId: number): Property => ({
        id,
        clubId,
        meshId,
        ...fields,
        createdAt: now,
        updatedAt: now,
      });
      const meshId = await writeNewPlace(
        ctx,
        { clubId, kind: 'property', id, proposed },
        (meshId) => [
          sameGround(clubId, ground.version),
          {
            put: { ...keys.inClub(clubId, 'property', id), ...propertyOf(meshId) },
            condition: NOT_EXISTS,
          },
        ],
        propertyFailure,
      );
      return propertyOf(meshId);
    });
    // property_saved: the club's first property line only (a create, or a redrawn line).
    await emitFirstInClub(ctx, 'property_saved', actor, clubId, property.createdAt);
    return property;
  });
}

/** A rename, a redrawn line, a typed acreage (null: back to the line's) or (in)active. */
export async function updateProperty(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  id: string,
  patch: PropertyUpdate,
): Promise<Property> {
  await authorizeOpenClub(ctx, actor, clubId, 'writePlaces');
  const { acreage, ...fields } = validate(PropertyUpdateSchema, patch);
  return onGround(ctx, clubId, async (ground) => {
    checkPropertyEdit(ground, id, fields);
    const set = setFields({ ...fields, ...(acreage === null ? {} : { acreage }) }, ctx.nowIso());
    try {
      await transact(ctx, [
        sameGround(clubId, ground.version),
        {
          update: keys.inClub(clubId, 'property', id),
          set: acreage === null ? `${set.expression} REMOVE #acres` : set.expression,
          names: {
            ...set.names,
            ...(acreage === null ? { '#acres': OLD_LINE_NAMES['#acres'] } : {}),
          },
          values: set.values,
          condition: EXISTS,
        },
      ]);
    } catch (e) {
      propertyFailure(e);
    }
    const item = await get(ctx, keys.inClub(clubId, 'property', id));
    if (!item) throw notFound();
    const property = fromItem(PropertySchema, item);
    if (fields.boundary !== undefined) {
      await emitFirstInClub(ctx, 'property_saved', actor, clubId, property.updatedAt);
    }
    return property;
  });
}

/**
 * Deletes a property and its map packs (their builds covered it alone), their files too
 * (packFiles.ts). Its mesh id is never handed out again. The property goes first, so a delete
 * that is refused (not found, or the club map changed meanwhile) leaves every pack and its files
 * as they were; once it is gone no build of it can start (startMapPackBuild needs it). Then each
 * pack the way deleteMapPack goes: its files, its item, its files again, for a build that settled
 * in between (mapPacks.ts settle; one that settles after the item removes its own).
 */
export async function deleteProperty(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  id: string,
): Promise<void> {
  await authorizeOpenClub(ctx, actor, clubId, 'writePlaces');
  await onGround(ctx, clubId, async (ground) => {
    try {
      await transact(ctx, [
        sameGround(clubId, ground.version),
        { delete: keys.inClub(clubId, 'property', id), condition: EXISTS },
      ]);
    } catch (e) {
      propertyFailure(e);
    }
  });
  const packs = (await queryClubCollection(ctx, clubId, 'mapPack')).filter(
    (p) => p.propertyId === id,
  );
  for (const pack of packs) {
    const packId = String(pack.id);
    await removePackFiles(ctx, clubId, packId);
    await transact(ctx, [
      {
        delete: { [ATTR.PK]: String(pack[ATTR.PK]), [ATTR.SK]: String(pack[ATTR.SK]) },
        condition: 'propertyId = :id',
        values: { ':id': id },
      },
    ]).catch((e: unknown) => {
      if (!(e instanceof TransactionFailed)) throw e;
    });
    await removePackFiles(ctx, clubId, packId);
  }
}

/**
 * What an app from before properties sends as the club's line (PATCH club `boundary`): the club's
 * first property's new line, or a first property named after the club when it has none.
 */
export async function saveOldAppLine(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  club: { name: string },
  boundary: Polygon,
): Promise<void> {
  const first = (await listProperties(ctx, actor, clubId)).find((p) => p.active);
  if (first) await updateProperty(ctx, actor, clubId, first.id, { boundary });
  else await createProperty(ctx, actor, clubId, oldAppProperty(club, boundary));
}

/** The first property an old app's line makes: named after the club. */
const oldAppProperty = (club: { name: string }, boundary: Polygon): PropertyCreate => ({
  name: club.name,
  boundary,
});

/**
 * Refuses, before anything is written, what saveOldAppLine would refuse now: the caller's right
 * to edit places while the club's features are open, and the line by the same rules against the
 * club's ground. The club update checks it first, so a refused line leaves the club unchanged.
 */
export async function checkOldAppLine(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  club: { name: string },
  boundary: Polygon,
): Promise<void> {
  await authorizeOpenClub(ctx, actor, clubId, 'writePlaces');
  const ground = await readGround(ctx, clubId);
  const first = ground.properties.find((p) => p.active);
  if (first) checkPropertyEdit(ground, first.id, validate(PropertyUpdateSchema, { boundary }));
  else checkNewProperty(ground, validate(PropertyCreateSchema, oldAppProperty(club, boundary)));
}

/** A property of the club, for a map-pack build of it. */
export async function getProperty(ctx: Ctx, clubId: string, id: string): Promise<Property> {
  const item = await get(ctx, keys.inClub(clubId, 'property', id));
  if (!item) throw notFound();
  return fromItem(PropertySchema, item);
}

/** The club's active properties (service use inside an authorized operation). */
export const activeProperties = async (ctx: Ctx, clubId: string) =>
  (await readProperties(ctx, clubId)).filter((p) => p.active);
