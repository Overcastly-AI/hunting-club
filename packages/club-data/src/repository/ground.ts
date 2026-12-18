/**
 * A club's ground, read and written under one version (properties.ts, zones.ts).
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
  COUNTED_MESH_IDS,
  type Club,
  ClubSchema,
  clubWithProperties,
  type Polygon,
  type Property,
  PropertySchema,
  type Zone,
  zoneHome,
  ZoneSchema,
} from '@huntclub/shared';
import {
  type Ctx,
  EXISTS,
  get,
  type Item,
  NOT_EXISTS,
  transact,
  TransactionFailed,
  type TxItem,
} from '../db';
import type { Actor } from '../actor';
import { ClubDataError } from '../errors';
import { ATTR, keys } from '../items';
import { fromItem, notFound, queryClubCollection } from './common';
import { authorizeOpenClub } from './openPlan';

/** The club item's count of property writes: what a property write is conditioned on. */
const VERSION = 'propertyVersion';

/** The club item's attributes from before properties: its line and its acreage. */
export const OLD_LINE_NAMES = { '#line': 'boundary', '#acres': 'acreage' } as const;

/** A write that lost to a concurrent one reads the club again, up to this many times. */
const MAX_ATTEMPTS = 5;

/** DynamoDB's limit on the items of one transaction. */
const TRANSACTION_MAX = 100;

/** The club's properties, first first (the lowest mesh id: counted ids come before derived). */
export async function readProperties(ctx: Ctx, clubId: string): Promise<Property[]> {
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

/** The club's ground changed between the read and the write (sameGround failed). */
export class GroundChanged extends Error {}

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

/** A failed property or zone transaction: the ground changed (item 0), else the place is gone. */
export function groundWriteFailure(e: unknown): never {
  if (e instanceof TransactionFailed) {
    if (e.failed.has(0)) throw new GroundChanged();
    throw notFound();
  }
  throw e;
}

/**
 * Deletes one property or zone item on the club's ground as read (admins only, while the club's
 * features are open). What else the delete clears (packs, harvest references) is the caller's.
 */
export async function deletePlaceItem(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  kind: 'property' | 'zone',
  id: string,
): Promise<void> {
  await authorizeOpenClub(ctx, actor, clubId, 'writePlaces');
  await onGround(ctx, clubId, async (ground) => {
    try {
      await transact(ctx, [
        sameGround(clubId, ground.version),
        { delete: keys.inClub(clubId, kind, id), condition: EXISTS },
      ]);
    } catch (e) {
      groundWriteFailure(e);
    }
  });
}
