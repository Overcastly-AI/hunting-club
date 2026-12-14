/** A club's radio key (its secret): made with the club, read by members, reset by admins. */
import { type ClubSecret, ClubSecretSchema } from '@huntclub/shared';
import type { Actor } from '../actor';
import { type Ctx, EXISTS, get, NOT_EXISTS, transact, TransactionFailed } from '../db';
import { keys } from '../items';
import { authorizeClub, fromItem, getEntity, notFound, validate } from './common';

/** A club's first radio key (version 1). Every club gets one when it is created. */
export function firstSecretItem(ctx: Ctx, clubId: string, now: string) {
  const secret: ClubSecret = {
    clubId,
    channelKey: ctx.newChannelKey(),
    keyVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
  return { ...keys.secret(clubId), ...secret };
}

export async function getClubSecret(ctx: Ctx, actor: Actor, clubId: string): Promise<ClubSecret> {
  await authorizeClub(ctx, actor, clubId, 'readClubSecret');
  const secret = await getEntity(ctx, ClubSecretSchema, keys.secret(clubId));
  return secret ?? backfillClubSecret(ctx, clubId);
}

/**
 * Clubs created before createClub made the key get one on first read. The
 * condition keeps a concurrent read (or a reset) from being overwritten.
 */
async function backfillClubSecret(ctx: Ctx, clubId: string): Promise<ClubSecret> {
  try {
    await transact(ctx, [
      { put: firstSecretItem(ctx, clubId, ctx.nowIso()), condition: NOT_EXISTS },
      { check: keys.club(clubId), condition: EXISTS },
    ]);
  } catch (e) {
    if (!(e instanceof TransactionFailed)) throw e;
  }
  const secret = await getEntity(ctx, ClubSecretSchema, keys.secret(clubId));
  if (!secret) throw notFound();
  return secret;
}

/** Stores a new radio key; the version starts at 1 and goes up on every reset. */
export async function setClubSecret(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  channelKey: Uint8Array,
): Promise<ClubSecret> {
  await authorizeClub(ctx, actor, clubId, 'writeClubSecret');
  validate(ClubSecretSchema.shape.channelKey, channelKey);
  const now = ctx.nowIso();
  try {
    await transact(ctx, [
      {
        update: keys.secret(clubId),
        set:
          'SET channelKey = :key, keyVersion = if_not_exists(keyVersion, :zero) + :one, ' +
          'clubId = :clubId, createdAt = if_not_exists(createdAt, :now), updatedAt = :now',
        condition: `${NOT_EXISTS} OR clubId = :clubId`,
        values: { ':key': channelKey, ':zero': 0, ':one': 1, ':clubId': clubId, ':now': now },
      },
      { check: keys.club(clubId), condition: EXISTS },
    ]);
  } catch (e) {
    if (e instanceof TransactionFailed) throw notFound();
    throw e;
  }
  const item = await get(ctx, keys.secret(clubId));
  if (!item) throw notFound();
  return fromItem(ClubSecretSchema, item);
}
