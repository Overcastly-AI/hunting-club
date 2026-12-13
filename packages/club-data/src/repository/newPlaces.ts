/**
 * A new place's write (places.ts has the rule): under the mesh id it proposed while no other place
 * of the club and kind has it, else the next counted one; and a create a phone sends again
 * returns the place it already made (createOnce, harvests too).
 */
import { COUNTED_MESH_IDS } from '@huntclub/shared';
import {
  ConditionFailed,
  type Ctx,
  get,
  type Item,
  NOT_EXISTS,
  transact,
  TransactionFailed,
  type TxItem,
  update,
} from '../db';
import { ClubDataError } from '../errors';
import { keys, type PlaceKind } from '../items';
import { notFound } from './common';

/** Atomically takes the next counted mesh id for this club and kind. */
async function allocateMeshId(ctx: Ctx, clubId: string, kind: PlaceKind): Promise<number> {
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
