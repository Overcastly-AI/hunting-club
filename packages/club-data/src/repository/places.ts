/**
 * Stands ("places"; properties and zones are places too, with the ground rules of their own in
 * properties.ts and zones.ts): members read, admins write. Each place gets a mesh id,
 * the short number the radio protocol sends instead of the UUID: per club and kind,
 * never reused (a radio holding an old id must never resolve it to a new place) and
 * never changed. The rule is shared (@huntclub/shared meshIds.ts): counted from 1 from
 * a counter item, or the derived id a phone proposes for a place it made offline (and
 * already used on the radio), kept unless another place of the club claimed it first.
 */
import {
  COUNTED_MESH_IDS,
  type Stand,
  StandCreateSchema,
  StandSchema,
  StandUpdateSchema,
  standZoneId,
} from '@huntclub/shared';
import type { z } from 'zod';
import type { Actor } from '../actor';
import {
  ConditionFailed,
  type Ctx,
  EXISTS,
  get,
  type Item,
  NOT_EXISTS,
  queryAll,
  setFields,
  transact,
  TransactionFailed,
  type TxItem,
  update,
} from '../db';
import { ClubDataError } from '../errors';
import { ATTR, CLUB_COLLECTIONS, type ClubCollection, keys, type PlaceKind } from '../items';
import { authorizeClub, fromItem, notFound, validate } from './common';
import { authorizeOpenClub } from './openPlan';
import { readGround } from './properties';

const PLACES = {
  stand: { entity: StandSchema, create: StandCreateSchema, update: StandUpdateSchema },
} as const;
type Places = typeof PLACES;
/** The places with the same plain rules (properties and zones have their own). */
type PlainPlace = keyof Places;
export type Place<K extends PlainPlace> = z.output<Places[K]['entity']>;

/** Items that may point at a place, by the attribute that holds its id. */
export type PlaceReferences = { attr: string; collections: ClubCollection[] };
const REFERENCES: Record<PlainPlace, PlaceReferences> = {
  stand: { attr: 'standId', collections: ['harvest'] },
};

/**
 * A stand as the club API sends it: its zone is where it stands (`standZoneId`), never stored; app
 * versions from before zones read it as `areaId`, so it is filled in from the club's ground.
 */
async function withOldAppZones(ctx: Ctx, clubId: string, stands: Stand[]): Promise<Stand[]> {
  if (stands.length === 0) return stands;
  const { zones } = await readGround(ctx, clubId);
  return stands.map(({ areaId: _stored, ...stand }) => {
    const zoneId = standZoneId(stand, zones);
    return zoneId ? { ...stand, areaId: zoneId } : stand;
  });
}

/** Atomically takes the next counted mesh id for this club and kind. */
export async function allocateMeshId(ctx: Ctx, clubId: string, kind: PlaceKind): Promise<number> {
  try {
    const out = await update(ctx, keys.meshCounter(clubId, kind), 'ADD lastValue :one', {
      condition: 'attribute_not_exists(lastValue) OR lastValue < :max',
      values: { ':one': 1, ':max': COUNTED_MESH_IDS.max },
    });
    return Number(out.lastValue);
  } catch (e) {
    if (e instanceof ConditionFailed) throw new ClubDataError('conflict', 'mesh ids exhausted');
    throw e;
  }
}

function placeFailure(e: unknown): never {
  if (e instanceof TransactionFailed && e.failed.has(0)) throw notFound();
  throw e;
}

/**
 * Writes a new place under its mesh id (the rule above): the proposed (derived) one, with its
 * claim, while no other place of the club and kind has it; else the next counted one.
 * `items(meshId)` are the write's transaction items, the place's own put among them (the claim
 * goes last); a failed transaction goes to `fail`. Returns the mesh id it was written under.
 */
export async function writeNewPlace(
  ctx: Ctx,
  place: { clubId: string; kind: PlaceKind; id: string; proposed: number | undefined },
  items: (meshId: number) => TxItem[],
  fail: (e: unknown) => never,
): Promise<number> {
  const { clubId, kind, id } = place;
  /** Writes under `meshId`; false when only the claim failed (another place has that id). */
  const write = async (meshId: number, claim: boolean): Promise<boolean> => {
    const all = items(meshId);
    if (claim) {
      all.push({
        put: { ...keys.meshIdClaim(clubId, kind, meshId), placeId: id },
        condition: NOT_EXISTS,
      });
    }
    try {
      await transact(ctx, all);
      return true;
    } catch (e) {
      const last = all.length - 1;
      if (claim && e instanceof TransactionFailed && e.failed.size === 1 && e.failed.has(last)) {
        return false;
      }
      return fail(e);
    }
  };
  if (place.proposed !== undefined && (await write(place.proposed, true))) return place.proposed;
  const counted = await allocateMeshId(ctx, clubId, kind);
  await write(counted, false);
  return counted;
}

/**
 * What createOnce makes: a place, with the mesh id it proposed (if any), or a harvest a phone
 * uploads (harvests.ts), which has no mesh id.
 */
export type CreatedOnce = { clubId: string; id: string | undefined } & (
  { kind: PlaceKind; proposed: number | undefined } | { kind: 'harvest'; proposed?: never }
);

/**
 * Creates a place (or a harvest) once. A phone sends a new place's own id (its UUID,
 * @huntclub/shared club.ts `proposedPlace`; a harvest's, `HarvestCreateSchema`), so a create sent
 * again (a response lost on weak signal, a retry) returns it as saved (`read`) instead of saving a
 * second one (a place under another mesh id). A place that was created and has since been deleted
 * (the claim of the derived mesh id it proposed still names it) is not made again: not_found, as
 * an edit of a deleted place. Without an id (the web admin) the club API makes one. The caller
 * authorizes first.
 */
export async function createOnce<T>(
  ctx: Ctx,
  place: CreatedOnce,
  read: (item: Item) => T | Promise<T>,
  create: (id: string) => Promise<T>,
): Promise<T> {
  const { clubId, kind, id } = place;
  if (id === undefined) return create(ctx.newId());
  const saved = () => get(ctx, keys.inClub(clubId, kind, id));
  // The claim first: it is written with the place, so a place read after it is never missed.
  const claim =
    place.kind === 'harvest' || place.proposed === undefined
      ? undefined
      : await get(ctx, keys.meshIdClaim(clubId, place.kind, place.proposed));
  const existing = await saved();
  if (existing) return read(existing);
  if (claim?.placeId === id) throw notFound();
  try {
    return await create(id);
  } catch (e) {
    // The same create sent twice at once: the one that lost returns the one that won.
    const raced = await saved();
    if (raced) return read(raced);
    throw e;
  }
}

/** A stored place as the club API sends it (withOldAppZones). */
async function placeFrom<K extends PlainPlace>(
  ctx: Ctx,
  clubId: string,
  kind: K,
  item: Item,
): Promise<Place<K>> {
  const [place] = await withOldAppZones(ctx, clubId, [fromItem(PLACES[kind].entity, item)]);
  return place as Place<K>;
}

export async function createPlace<K extends PlainPlace>(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  kind: K,
  input: z.input<Places[K]['create']>,
): Promise<Place<K>> {
  await authorizeOpenClub(ctx, actor, clubId, 'writePlaces');
  // An app from before zones may send the stand's zone: where it stands says it (placeAt).
  const {
    id: phoneId,
    meshId: proposed,
    areaId: _oldApp,
    ...fields
  } = validate(PLACES[kind].create, input);
  const read = (item: Item) => placeFrom(ctx, clubId, kind, item);
  return createOnce(ctx, { clubId, kind, id: phoneId, proposed }, read, async (id) => {
    const now = ctx.nowIso();
    const placeOf = (meshId: number) => ({
      id,
      clubId,
      meshId,
      ...fields,
      createdAt: now,
      updatedAt: now,
    });
    const meshId = await writeNewPlace(
      ctx,
      { clubId, kind, id, proposed },
      (meshId) => [
        { check: keys.club(clubId), condition: EXISTS },
        { put: { ...keys.inClub(clubId, kind, id), ...placeOf(meshId) }, condition: NOT_EXISTS },
      ],
      placeFailure,
    );
    return read(placeOf(meshId));
  });
}

export async function listPlaces<K extends PlainPlace>(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  kind: K,
): Promise<Place<K>[]> {
  await authorizeClub(ctx, actor, clubId, 'readPlaces');
  const items = await queryAll(ctx, {
    KeyConditionExpression: '#pk = :pk AND begins_with(#sk, :prefix)',
    ExpressionAttributeNames: { '#pk': ATTR.PK, '#sk': ATTR.SK },
    ExpressionAttributeValues: {
      ':pk': keys.clubPartition(clubId)[ATTR.PK],
      ':prefix': CLUB_COLLECTIONS[kind],
    },
  });
  return (await withOldAppZones(
    ctx,
    clubId,
    items.map((i) => fromItem(PLACES[kind].entity, i)),
  )) as Place<K>[];
}

/** Edits a place. id, clubId and meshId are not editable (strict input rejects them). */
export async function updatePlace<K extends PlainPlace>(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  kind: K,
  id: string,
  patch: z.input<Places[K]['update']>,
): Promise<Place<K>> {
  await authorizeOpenClub(ctx, actor, clubId, 'writePlaces');
  const { areaId: _oldApp, ...fields } = validate(PLACES[kind].update, patch);
  const key = keys.inClub(clubId, kind, id);
  const set = setFields(fields, ctx.nowIso());
  try {
    await transact(ctx, [
      { update: key, set: set.expression, names: set.names, values: set.values, condition: EXISTS },
    ]);
  } catch (e) {
    placeFailure(e);
  }
  const item = await get(ctx, key);
  if (!item) throw notFound();
  return placeFrom(ctx, clubId, kind, item);
}

/**
 * Deletes a place, then clears references to it (harvests at a deleted stand), like Postgres'
 * `on delete set null`. Its mesh id is never handed out again.
 */
export async function deletePlace(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  kind: PlainPlace,
  id: string,
): Promise<void> {
  await authorizeOpenClub(ctx, actor, clubId, 'writePlaces');
  try {
    await transact(ctx, [{ delete: keys.inClub(clubId, kind, id), condition: EXISTS }]);
  } catch (e) {
    placeFailure(e);
  }
  await clearReferences(ctx, clubId, REFERENCES[kind], id);
}

/** Clears every reference to a deleted place (`references`), like `on delete set null`. */
export async function clearReferences(
  ctx: Ctx,
  clubId: string,
  { attr, collections }: PlaceReferences,
  id: string,
): Promise<void> {
  for (const collection of collections) {
    const referencing = await queryAll(ctx, {
      KeyConditionExpression: '#pk = :pk AND begins_with(#sk, :prefix)',
      FilterExpression: '#ref = :id',
      ExpressionAttributeNames: { '#pk': ATTR.PK, '#sk': ATTR.SK, '#ref': attr },
      ExpressionAttributeValues: {
        ':pk': keys.clubPartition(clubId)[ATTR.PK],
        ':prefix': CLUB_COLLECTIONS[collection],
        ':id': id,
      },
    });
    for (const item of referencing) {
      try {
        await update(
          ctx,
          { [ATTR.PK]: String(item[ATTR.PK]), [ATTR.SK]: String(item[ATTR.SK]) },
          'REMOVE #ref',
          { condition: '#ref = :id', names: { '#ref': attr }, values: { ':id': id } },
        );
      } catch (e) {
        if (!(e instanceof ConditionFailed)) throw e; // already changed: nothing to clear
      }
    }
  }
}

/** The four operations for one kind of place, with the kind fixed (typed API). */
export function placeOperations<K extends PlainPlace>(kind: K) {
  return {
    create: (ctx: Ctx, actor: Actor, clubId: string, input: z.input<Places[K]['create']>) =>
      createPlace(ctx, actor, clubId, kind, input),
    list: (ctx: Ctx, actor: Actor, clubId: string) => listPlaces(ctx, actor, clubId, kind),
    update: (
      ctx: Ctx,
      actor: Actor,
      clubId: string,
      id: string,
      patch: z.input<Places[K]['update']>,
    ) => updatePlace(ctx, actor, clubId, kind, id, patch),
    delete: (ctx: Ctx, actor: Actor, clubId: string, id: string) =>
      deletePlace(ctx, actor, clubId, kind, id),
  };
}
