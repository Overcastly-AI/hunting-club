/**
 * A club's properties (docs/SPEC.md "Properties, zones and location privacy"): the separate
 * pieces of ground it hunts, each with a name, a line, an acreage, its own map pack and a mesh id
 * (the places rule, places.ts). Members read them; admins write them. Items in the club's own
 * partition (`PROPERTY#<id>`), never infrastructure of their own.
 *
 * Every property write lands on the club's ground as it was read (ground.ts).
 */
import {
  canAddProperty,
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
} from '../db';
import { ClubDataError } from '../errors';
import { ATTR, keys } from '../items';
import { removePackFiles } from '../packFiles';
import { emitFirstInClub } from '../productEvents';
import { authorizeClub, fromItem, notFound, queryClubCollection, validate } from './common';
import { authorizeOpenClub } from './openPlan';
import { createOnce, writeNewPlace } from './newPlaces';
import {
  type Ground,
  GroundChanged,
  onGround,
  readClubItem,
  readGround,
  readProperties,
  OLD_LINE_NAMES,
  sameGround,
} from './ground';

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
