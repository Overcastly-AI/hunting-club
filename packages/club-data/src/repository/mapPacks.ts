/**
 * Club map packs. An admin starts a build (one at a time per club); the map-pack
 * Lambda (service) marks it ready or failed. Members read them.
 */
import {
  type Club,
  ClubSchema,
  idSchema,
  MAP_PACK_PROPERTY,
  type Property,
  MAP_PACK_BUILD,
  MAP_PACK_REASON_MAX,
  type MapPack,
  type MapPackReady,
  MapPackReadySchema,
  MapPackSchema,
  type MapPackStart,
  MapPackStartSchema,
  mapPackKey,
} from '@huntclub/shared';
import type { Actor } from '../actor';
import {
  ConditionFailed,
  type Ctx,
  EXISTS,
  get,
  NOT_EXISTS,
  remove,
  setFields,
  transact,
  TransactionFailed,
  update,
} from '../db';
import { ClubDataError } from '../errors';
import { epochSeconds, keys, readExpiry, withExpiry } from '../items';
import { removePackFiles } from '../packFiles';
import { emitEvent } from '../productEvents';
import { TTL_ATTRIBUTE } from '../table';
import { authorizeClub, fromItem, notFound, queryClubCollection, validate } from './common';
import { readClubItem } from './ground';
import { activeProperties, getProperty } from './properties';

/** A build holds both: one per club, and one account-wide (the builder runs one at a time). */
const buildLocks = (clubId: string) =>
  [keys.mapPackBuild(clubId), keys.mapPackBuildGlobal] as const;

/**
 * Admin: the club and the property to build a map pack of (its line gives the bounds): the one
 * asked for, or, when none is named, the club's only active property.
 */
export async function getPropertyForMapPack(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  propertyId?: string,
): Promise<{ club: Club; property: Property }> {
  await authorizeClub(ctx, actor, clubId, 'requestMapPack');
  const item = await readClubItem(ctx, clubId);
  if (!item) throw notFound();
  const club = fromItem(ClubSchema, item);
  if (propertyId !== undefined) {
    const property = await getProperty(ctx, clubId, validate(idSchema, propertyId));
    if (!property.active) throw notFound();
    return { club, property };
  }
  const active = await activeProperties(ctx, clubId);
  if (active.length === 0) throw new ClubDataError('invalid', MAP_PACK_PROPERTY.none);
  if (active.length > 1) throw new ClubDataError('invalid', MAP_PACK_PROPERTY.which);
  return { club, property: active[0]! };
}

/**
 * Why the start of a build was refused, from its transaction's failed item: the club's lock
 * (1), the global lock (2), else the property is gone. Anything else is passed on.
 */
function buildRefused(e: unknown): unknown {
  if (!(e instanceof TransactionFailed)) return e;
  if (e.failed.has(1)) {
    return new ClubDataError('conflict', 'a map pack is already being built for this club');
  }
  if (e.failed.has(2)) {
    return new ClubDataError(
      'conflict',
      'another map pack is being built; try again in a few minutes',
    );
  }
  return notFound();
}

/**
 * Admin: records a pack as `building` and takes the club's build lock. Both expire
 * after MAP_PACK_BUILD.lockSeconds, so a builder that dies never blocks the club.
 * `conflict` while another build is pending.
 */
export async function startMapPackBuild(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  input: MapPackStart,
  /** The API picks the id up front (it names the S3 object and the Lambda's job). */
  options: { id?: string } = {},
): Promise<MapPack> {
  await authorizeClub(ctx, actor, clubId, 'requestMapPack');
  const fields = validate(MapPackStartSchema, input);
  const id = options.id === undefined ? ctx.newId() : validate(idSchema, options.id);
  const now = ctx.now();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + MAP_PACK_BUILD.lockSeconds * 1000).toISOString();
  const pack: MapPack = {
    id,
    clubId,
    ...fields,
    s3Key: mapPackKey(clubId, id),
    status: 'building',
    expiresAt,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const takeLock = (lock: ReturnType<typeof buildLocks>[number]) => ({
    put: withExpiry({ ...lock, packId: id, expiresAt }),
    // Free, or held by a build whose time is up.
    condition: `${NOT_EXISTS} OR #exp <= :nowSec`,
    names: { '#exp': TTL_ATTRIBUTE },
    values: { ':nowSec': epochSeconds(now) },
  });
  const [clubLock, globalLock] = buildLocks(clubId);
  try {
    await transact(ctx, [
      { check: keys.inClub(clubId, 'property', fields.propertyId), condition: EXISTS },
      takeLock(clubLock),
      takeLock(globalLock),
      {
        put: withExpiry({ ...keys.inClub(clubId, 'mapPack', id), ...pack }),
        condition: NOT_EXISTS,
      },
    ]);
  } catch (e) {
    throw buildRefused(e);
  }
  return pack;
}

/** A finished pack: what it holds, and who asked for it (finishMapPack). */
export type MapPackFinished = {
  ready: MapPackReady;
  /**
   * The admin who asked for it: map_pack_built is theirs (a build asked for before it was passed
   * on records none).
   */
  requestedBy?: string | undefined;
};

/** Service: a building pack is now ready to download. */
export async function finishMapPack(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  id: string,
  { ready, requestedBy }: MapPackFinished,
): Promise<MapPack> {
  const pack = await settle(ctx, actor, clubId, id, () => ({
    status: 'ready',
    ...validate(MapPackReadySchema, ready),
  }));
  if (pack.status === 'ready') {
    await emitEvent(ctx, {
      event: 'map_pack_built',
      userId: requestedBy,
      clubId,
      at: pack.builtAt,
      scope: id,
      extras: { sizeBytes: pack.sizeBytes },
    });
  }
  return pack;
}

/** Service: a build failed; `reason` is a short sentence for admins (no stack traces). */
export function failMapPack(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  id: string,
  reason: string,
): Promise<MapPack> {
  return settle(ctx, actor, clubId, id, () => ({
    status: 'failed',
    reason: reason.trim().slice(0, MAP_PACK_REASON_MAX) || 'build failed',
  }));
}

/**
 * Ends a build: sets the outcome (built after the authorization check, so unauthorized
 * callers never reach validation), drops the expiry, releases the club's lock.
 *
 * Only while the pack item is there and building (a condition on the write), so a pack deleted
 * while it built (itself, its property or its club) is never settled; `not_found` then. The
 * builder uploads every file before it settles, so where the item is gone its files are removed
 * here: a delete's own removal may have run before they were uploaded. Together with each
 * delete removing the files again after the item (deleteMapPack, deleteProperty, deleteClub),
 * no file outlives its pack: a settle that wins came after every upload and before the item's
 * delete, so that second removal sees the files; one that loses removes them itself.
 */
async function settle(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  id: string,
  outcome: () => Record<string, unknown>,
): Promise<MapPack> {
  await authorizeClub(ctx, actor, clubId, 'writeMapPacks');
  const set = setFields(outcome(), ctx.nowIso());
  let item;
  try {
    item = await update(ctx, keys.inClub(clubId, 'mapPack', id), `${set.expression} REMOVE #exp`, {
      condition: `${EXISTS} AND #status = :building`,
      names: { ...set.names, '#status': 'status', '#exp': TTL_ATTRIBUTE },
      values: { ...set.values, ':building': 'building' },
    });
  } catch (e) {
    if (!(e instanceof ConditionFailed)) throw e;
    // Gone, not merely settled already (a settled pack's files are its own): ids never return.
    if (!(await get(ctx, keys.inClub(clubId, 'mapPack', id)))) {
      await removePackFiles(ctx, clubId, id);
      // Its build is over: the club and the builder are free for the next one.
      await releaseLocks(ctx, clubId, id);
    }
    throw notFound();
  }
  await releaseLocks(ctx, clubId, id);
  return fromItem(MapPackSchema, item);
}

/** Releases the build locks this pack's build holds (only its own: see below). */
async function releaseLocks(ctx: Ctx, clubId: string, id: string): Promise<void> {
  for (const lock of buildLocks(clubId)) {
    try {
      // Only this build's lock: a newer build may hold it once ours timed out.
      await remove(ctx, lock, { condition: 'packId = :id', values: { ':id': id } });
    } catch (e) {
      if (!(e instanceof ConditionFailed)) throw e;
    }
  }
}

/** A pack still `building` after its expiry: its builder died (DynamoDB TTL removes it later). */
const TIMED_OUT = 'the build did not finish in time';

export async function listMapPacks(ctx: Ctx, actor: Actor, clubId: string): Promise<MapPack[]> {
  await authorizeClub(ctx, actor, clubId, 'readMapPacks');
  // A club from before properties gets its first property (and its packs that property's id).
  await readClubItem(ctx, clubId);
  const items = await queryClubCollection(ctx, clubId, 'mapPack');
  const now = ctx.now().getTime();
  return items.map((i) => {
    const pack = fromItem(MapPackSchema, readExpiry(i));
    if (pack.status !== 'building' || Date.parse(pack.expiresAt) > now) return pack;
    const { expiresAt: _expired, ...rest } = pack;
    return { ...rest, status: 'failed', reason: TIMED_OUT };
  });
}

export async function deleteMapPack(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  id: string,
): Promise<void> {
  await authorizeClub(ctx, actor, clubId, 'writeMapPacks');
  // Its files first (packFiles.ts): a delete that fails on its way leaves the pack to delete again.
  await removePackFiles(ctx, clubId, id);
  try {
    await remove(ctx, keys.inClub(clubId, 'mapPack', id), { condition: EXISTS });
  } catch (e) {
    if (e instanceof ConditionFailed) throw notFound();
    throw e;
  }
  // And again: a build that settled between the two uploaded after the first (see settle).
  await removePackFiles(ctx, clubId, id);
}
