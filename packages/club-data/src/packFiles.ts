/**
 * Map pack files (the archive and its extracts, in S3 under packs/): removed when their pack, its
 * property or its club is deleted, so a deleted property leaves nothing behind. The store is
 * injected (ClubDataOptions.packFiles); every removal is scoped to one pack's prefix
 * (mapPackFilesPrefix) or one club's (clubMapPacksPrefix), built only by those helpers from ids
 * checked to be ids, so no other club's or pack's files (nor the public sample pack) are touched.
 */
import { clubMapPacksPrefix, idSchema, mapPackFilesPrefix } from '@huntclub/shared';
import type { Ctx } from './db';

/** Where pack files live: S3 in production (packages/api clients), in memory in tests. */
export interface PackFileStore {
  /** Every key that starts with this prefix. */
  list(prefix: string): Promise<string[]>;
  /** Deletes these keys (a key that is already gone is no error). */
  delete(keys: readonly string[]): Promise<void>;
}

/** An id as stored (a UUID): anything else could widen a prefix, so it is refused. */
function checkedId(id: string): string {
  if (!idSchema.safeParse(id).success) throw new Error('refusing to remove pack files: bad id');
  return id;
}

/** Deletes every file under the prefix; nothing to delete is no error (idempotent). */
async function removeUnder(store: PackFileStore | undefined, prefix: string): Promise<void> {
  if (!store) return;
  const found = await store.list(prefix);
  if (found.some((key) => !key.startsWith(prefix))) {
    throw new Error('refusing to remove pack files: the store listed a key outside the prefix');
  }
  if (found.length > 0) await store.delete(found);
}

/** Removes one pack's files: `packs/<clubId>/<packId>.*`. */
export async function removePackFiles(ctx: Ctx, clubId: string, packId: string): Promise<void> {
  await removeUnder(ctx.packFiles, mapPackFilesPrefix(checkedId(clubId), checkedId(packId)));
}

/** Removes every pack file of a club (the club is being deleted): `packs/<clubId>/*`. */
export async function removeClubPackFiles(ctx: Ctx, clubId: string): Promise<void> {
  await removeUnder(ctx.packFiles, clubMapPacksPrefix(checkedId(clubId)));
}
