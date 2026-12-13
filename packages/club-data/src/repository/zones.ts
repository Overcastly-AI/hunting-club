/**
 * A club's zones (docs/SPEC.md "Properties, zones and location privacy"; were areas: the same
 * `AREA#` items, mesh-id counter and claims): named parts of one property. Members read them;
 * admins write them. Every write must pass the shared zone rule (`zoneProblem`: inside its
 * property, no overlap with another zone of it; touching sides and gaps allowed) against the
 * club's ground as read, and lands only on that ground unchanged (the properties' `sameGround`),
 * so two admins drawing neighbouring zones at once can never overlap them. Refusals are in the
 * rule's own words. A zone saved before the rule that breaks it is kept as it is (the lists flag
 * it); any edit of it must pass the rule, and it may always be turned off or deleted.
 */
import {
  type Zone,
  type ZoneCreate,
  ZoneCreateSchema,
  type ZoneFinding,
  zoneOnGround,
  zoneProblemWords,
  ZoneSchema,
  type ZoneUpdate,
  ZoneUpdateSchema,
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
import { keys } from '../items';
import { authorizeClub, fromItem, notFound, validate } from './common';
import { authorizeOpenClub } from './openPlan';
import { createOnce, writeNewPlace } from './newPlaces';
import { clearReferences, type PlaceReferences } from './places';
import { type Ground, GroundChanged, onGround, readGround, sameGround } from './properties';

/** Harvests name the zone they were taken in (`areaId`, their stored name from before zones). */
const ZONE_REFERENCES: PlaceReferences = { attr: 'areaId', collections: ['harvest'] };

/** Refuses a finding of the shared rule, in its own words. */
function refuse(found: ZoneFinding | null) {
  if (found) throw new ClubDataError('invalid', zoneProblemWords(found));
}

/** A property a zone write names must be one of this club's, active or not. */
function assertClubProperty(ground: Ground, propertyId: string | undefined): void {
  if (propertyId !== undefined && !ground.properties.some((p) => p.id === propertyId)) {
    throw new ClubDataError('invalid', 'property not found in this club');
  }
}

/**
 * The property a zone written as `zone` belongs to, after the rule passed: the one it names
 * (which must be the club's), else the one it lies in (an app from before zones sends none).
 */
function checkedProperty(
  ground: Ground,
  zone: { id?: string; boundary: Zone['boundary']; propertyId?: string | undefined },
): string {
  assertClubProperty(ground, zone.propertyId);
  const { property, found } = zoneOnGround(zone, ground.properties, ground.zones);
  refuse(found);
  return property!.id;
}

/** A failed zone transaction: the ground changed (item 0), else the zone is gone. */
function zoneFailure(e: unknown): never {
  if (e instanceof TransactionFailed) {
    if (e.failed.has(0)) throw new GroundChanged();
    throw notFound();
  }
  throw e;
}

export async function listZones(ctx: Ctx, actor: Actor, clubId: string): Promise<Zone[]> {
  await authorizeClub(ctx, actor, clubId, 'readPlaces');
  return (await readGround(ctx, clubId)).zones;
}

export async function createZone(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  input: ZoneCreate,
): Promise<Zone> {
  await authorizeOpenClub(ctx, actor, clubId, 'writePlaces');
  const { id: phoneId, meshId: proposed, ...fields } = validate(ZoneCreateSchema, input);
  const place = { clubId, kind: 'zone' as const, id: phoneId, proposed };
  const read = (item: Item) => fromItem(ZoneSchema, item);
  return createOnce(ctx, place, read, (id) =>
    onGround(ctx, clubId, async (ground) => {
      assertClubProperty(ground, fields.propertyId);
      const propertyId = fields.active ? checkedProperty(ground, fields) : fields.propertyId;
      const now = ctx.nowIso();
      const zoneOf = (meshId: number): Zone => ({
        id,
        clubId,
        meshId,
        ...fields,
        ...(propertyId === undefined ? {} : { propertyId }),
        createdAt: now,
        updatedAt: now,
      });
      const meshId = await writeNewPlace(
        ctx,
        { clubId, kind: 'zone', id, proposed },
        (meshId) => [
          sameGround(clubId, ground.version),
          { put: { ...keys.inClub(clubId, 'zone', id), ...zoneOf(meshId) }, condition: NOT_EXISTS },
        ],
        zoneFailure,
      );
      return zoneOf(meshId);
    }),
  );
}

/** A rename, a redrawn shape, its notes, or turned on or off: active, it must pass the rule. */
export async function updateZone(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  id: string,
  patch: ZoneUpdate,
): Promise<Zone> {
  await authorizeOpenClub(ctx, actor, clubId, 'writePlaces');
  const fields = validate(ZoneUpdateSchema, patch);
  return onGround(ctx, clubId, async (ground) => {
    const saved = ground.zones.find((z) => z.id === id);
    if (!saved) throw notFound();
    assertClubProperty(ground, fields.propertyId);
    const next = { ...saved, ...fields };
    // A redrawn zone sent without its property (an app from before zones) goes where it lies.
    if (fields.boundary !== undefined && fields.propertyId === undefined) delete next.propertyId;
    const propertyId = next.active ? checkedProperty(ground, next) : next.propertyId;
    const changes = { ...fields, ...(propertyId === undefined ? {} : { propertyId }) };
    const set = setFields(changes, ctx.nowIso());
    try {
      await transact(ctx, [
        sameGround(clubId, ground.version),
        {
          update: keys.inClub(clubId, 'zone', id),
          set: set.expression,
          names: set.names,
          values: set.values,
          condition: EXISTS,
        },
      ]);
    } catch (e) {
      zoneFailure(e);
    }
    const item = await get(ctx, keys.inClub(clubId, 'zone', id));
    if (!item) throw notFound();
    return fromItem(ZoneSchema, item);
  });
}

/**
 * Deletes a zone (also one that breaks the rule), then clears the harvests that named it, like
 * `on delete set null`. Its mesh id is never handed out again.
 */
export async function deleteZone(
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
        { delete: keys.inClub(clubId, 'zone', id), condition: EXISTS },
      ]);
    } catch (e) {
      zoneFailure(e);
    }
  });
  await clearReferences(ctx, clubId, ZONE_REFERENCES, id);
}
