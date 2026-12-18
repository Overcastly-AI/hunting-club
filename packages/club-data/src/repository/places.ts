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
  type Stand,
  type StandCreate,
  StandCreateSchema,
  StandSchema,
  type StandUpdate,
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
  setFields,
  transact,
  TransactionFailed,
  update,
} from '../db';
import { ATTR, type ClubCollection, keys } from '../items';
import { authorizeClub, fromItem, notFound, queryClubCollection, validate } from './common';
import { emitFirstInClub } from '../productEvents';
import { authorizeOpenClub } from './openPlan';
import { createOnce, writeNewPlace } from './newPlaces';
import { readGround } from './ground';

const PLACES = {
  stand: { entity: StandSchema, create: StandCreateSchema, update: StandUpdateSchema },
} as const;
type Places = typeof PLACES;
/** The places with the same plain rules (properties and zones have their own). */
type PlainPlace = keyof Places;
export type Place<K extends PlainPlace> = z.output<Places[K]['entity']>;
/** What each place's create and update take (the shared named input types). */
type PlaceInputs = { stand: { create: StandCreate; update: StandUpdate } };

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

function placeFailure(e: unknown): never {
  if (e instanceof TransactionFailed && e.failed.has(0)) throw notFound();
  throw e;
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
  input: PlaceInputs[K]['create'],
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
    const place = placeOf(meshId);
    // stand_created: the club's first stand only.
    if (kind === 'stand')
      await emitFirstInClub(ctx, 'stand_created', actor, clubId, place.createdAt);
    return read(place);
  });
}

export async function listPlaces<K extends PlainPlace>(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  kind: K,
): Promise<Place<K>[]> {
  await authorizeClub(ctx, actor, clubId, 'readPlaces');
  const items = await queryClubCollection(ctx, clubId, kind);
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
  { kind, id, patch }: { kind: K; id: string; patch: PlaceInputs[K]['update'] },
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
    const referencing = await queryClubCollection(ctx, clubId, collection, {
      attr,
      equals: id,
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
    create: (ctx: Ctx, actor: Actor, clubId: string, input: PlaceInputs[K]['create']) =>
      createPlace(ctx, actor, clubId, kind, input),
    list: (ctx: Ctx, actor: Actor, clubId: string) => listPlaces(ctx, actor, clubId, kind),
    update: (ctx: Ctx, actor: Actor, clubId: string, id: string, patch: PlaceInputs[K]['update']) =>
      updatePlace(ctx, actor, clubId, { kind, id, patch }),
    delete: (ctx: Ctx, actor: Actor, clubId: string, id: string) =>
      deletePlace(ctx, actor, clubId, kind, id),
  };
}
