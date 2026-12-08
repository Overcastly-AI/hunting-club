/**
 * Stands and areas ("places"; properties are places too, with rules of their own in
 * properties.ts): members read, admins write. Each gets a mesh id,
 * the short number the radio protocol sends instead of the UUID: per club and kind,
 * never reused (a radio holding an old id must never resolve it to a new place) and
 * never changed. The rule is shared (@huntclub/shared meshIds.ts): counted from 1 from
 * a counter item, or the derived id a phone proposes for a place it made offline (and
 * already used on the radio), kept unless another place of the club claimed it first.
 */
import {
  AreaCreateSchema,
  AreaSchema,
  AreaUpdateSchema,
  COUNTED_MESH_IDS,
  StandCreateSchema,
  StandSchema,
  StandUpdateSchema,
} from '@huntclub/shared';
import type { z } from 'zod';
import type { Actor } from '../actor';
import {
  ConditionFailed,
  type Ctx,
  EXISTS,
  get,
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

const PLACES = {
  area: { entity: AreaSchema, create: AreaCreateSchema, update: AreaUpdateSchema },
  stand: { entity: StandSchema, create: StandCreateSchema, update: StandUpdateSchema },
} as const;
type Places = typeof PLACES;
/** The places with the same plain rules (properties have their own: properties.ts). */
type StandOrArea = keyof Places;
export type Place<K extends StandOrArea> = z.output<Places[K]['entity']>;

/** Items that may point at a place, by the attribute that holds its id. */
const REFERENCES: Record<StandOrArea, { attr: string; collections: ClubCollection[] }> = {
  area: { attr: 'areaId', collections: ['stand', 'harvest'] },
  stand: { attr: 'standId', collections: ['harvest'] },
};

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

/** Checks a stand's area exists in the same club (a stand can't use another club's area). */
const areaCheck = (clubId: string, areaId: string | undefined): TxItem[] =>
  areaId ? [{ check: keys.inClub(clubId, 'area', areaId), condition: EXISTS }] : [];

function placeFailure(e: unknown): never {
  if (e instanceof TransactionFailed) {
    if (e.failed.has(0)) throw notFound();
    if (e.failed.has(1)) throw new ClubDataError('invalid', 'area not found in this club');
  }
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

export async function createPlace<K extends StandOrArea>(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  kind: K,
  input: z.input<Places[K]['create']>,
): Promise<Place<K>> {
  await authorizeClub(ctx, actor, clubId, 'writePlaces');
  const { meshId: proposed, ...fields } = validate(PLACES[kind].create, input);
  const now = ctx.nowIso();
  const id = ctx.newId();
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
      ...areaCheck(clubId, 'areaId' in fields ? fields.areaId : undefined),
      { put: { ...keys.inClub(clubId, kind, id), ...placeOf(meshId) }, condition: NOT_EXISTS },
    ],
    placeFailure,
  );
  return fromItem(PLACES[kind].entity, placeOf(meshId)) as Place<K>;
}

export async function listPlaces<K extends StandOrArea>(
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
  return items.map((i) => fromItem(PLACES[kind].entity, i) as Place<K>);
}

/** Edits a place. id, clubId and meshId are not editable (strict input rejects them). */
export async function updatePlace<K extends StandOrArea>(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  kind: K,
  id: string,
  patch: z.input<Places[K]['update']>,
): Promise<Place<K>> {
  await authorizeClub(ctx, actor, clubId, 'writePlaces');
  const fields = validate(PLACES[kind].update, patch);
  const key = keys.inClub(clubId, kind, id);
  const set = setFields(fields, ctx.nowIso());
  try {
    await transact(ctx, [
      { update: key, set: set.expression, names: set.names, values: set.values, condition: EXISTS },
      ...areaCheck(clubId, 'areaId' in fields ? fields.areaId : undefined),
    ]);
  } catch (e) {
    placeFailure(e);
  }
  const item = await get(ctx, key);
  if (!item) throw notFound();
  return fromItem(PLACES[kind].entity, item) as Place<K>;
}

/**
 * Deletes a place, then clears references to it (stands in a deleted area,
 * harvests at a deleted stand or area), like Postgres' `on delete set null`.
 * Its mesh id is never handed out again.
 */
export async function deletePlace(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  kind: StandOrArea,
  id: string,
): Promise<void> {
  await authorizeClub(ctx, actor, clubId, 'writePlaces');
  try {
    await transact(ctx, [{ delete: keys.inClub(clubId, kind, id), condition: EXISTS }]);
  } catch (e) {
    placeFailure(e);
  }
  const { attr, collections } = REFERENCES[kind];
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
export function placeOperations<K extends StandOrArea>(kind: K) {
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
