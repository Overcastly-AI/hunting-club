/**
 * Taking someone off a club's roster: an admin's removal (and its record, which keeps old invites
 * from bringing them back), leaving, and a deleted account's membership.
 */
import {
  type Member,
  MemberSchema,
  leaveClubBlock,
  planKeepsClub,
  SubscriptionSchema,
} from '@huntclub/shared';
import type { Actor } from '../actor';
import { authorize } from '../authz';
import { type Ctx, get, NOT_EXISTS, transact, TransactionFailed, type TxItem } from '../db';
import { ClubDataError } from '../errors';
import { ATTR, keys } from '../items';
import { actingUser, emitEvent } from '../productEvents';
import { accessTo, queryClubCollection, fromItem, getEntity, getMember, notFound } from './common';
import { rosterError, seatChange } from './seats';

/**
 * The removal record an admin's removal writes (keys.removal): invites made before `removedAt`
 * no longer let this user back in (redeemInvite). A later removal moves it on, never back.
 */
export function removalItem(clubId: string, userId: string, removedAt: string): TxItem {
  return {
    put: { ...keys.removal(clubId, userId), clubId, userId, removedAt },
    condition: `${NOT_EXISTS} OR removedAt <= :removedAt`,
    values: { ':removedAt': removedAt },
  };
}

/**
 * redeemInvite's guard: this user was not removed by an admin after the invite was made. A newer
 * invite passes.
 */
export function notRemovedSince(clubId: string, userId: string, inviteCreatedAt: string): TxItem {
  return {
    check: keys.removal(clubId, userId),
    condition: `${NOT_EXISTS} OR removedAt <= :inviteCreatedAt`,
    values: { ':inviteCreatedAt': inviteCreatedAt },
  };
}

/** The refusal of an invite made before an admin removed this user. */
export const memberRemoved = () =>
  new ClubDataError(
    'member_removed',
    'an admin removed you from this club after this invite was made',
  );

/**
 * Admin removes someone, or a member leaves. The last admin can't leave. An admin's removal also
 * writes the removal record, so an invite the person kept can't bring them back.
 */
export async function removeMember(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  userId: string,
): Promise<void> {
  const access = await accessTo(ctx, actor, clubId);
  authorize(access, 'removeMember', { userId });
  const current = await getMember(ctx, clubId, userId);
  if (!current) throw notFound();
  // Leaving yourself is not a removal: your own invite still brings you back.
  const byAdmin = !(actor.kind === 'user' && actor.userId === userId);
  if (!byAdmin && current.role === 'admin') await refuseSoleAdminLeaving(ctx, clubId, userId);
  await takeOffRoster(ctx, current, { removal: byAdmin });
  const at = ctx.nowIso();
  await emitEvent(ctx, {
    event: 'member_removed',
    userId: actingUser(actor),
    clubId,
    at,
    scope: `${clubId}#${at}`,
    extras: { by: byAdmin ? 'admin' : 'self' },
  });
}

/** What Leave club's refusals say (the clients show the shared words, clubEndRefusalWords). */
const SOLE_ADMIN_LEAVING =
  'you are the only admin and others are on the roster: make one of them an admin first, or delete the club';

/**
 * Leave club, for an admin: the shared rule (leaveClubBlock) on the club's roster as it is. The
 * only admin can't leave while others are on it (`sole_admin`, naming the club, as Delete account
 * does: make one of them an admin first), nor alone (`last_admin`: delete the club instead).
 * takeOffRoster's seat counters hold the same line against a roster that changes meanwhile.
 */
async function refuseSoleAdminLeaving(ctx: Ctx, clubId: string, userId: string): Promise<void> {
  const [clubItem, roster] = await Promise.all([
    get(ctx, keys.club(clubId)),
    queryClubCollection(ctx, clubId, 'member'),
  ]);
  const members = roster.map((i) => fromItem(MemberSchema, i));
  const block = leaveClubBlock(members, userId, ctx.now());
  if (block === 'alone')
    throw new ClubDataError('last_admin', 'you are the only one in the club: delete it instead');
  if (block === 'soleAdmin') {
    const subscription = await getEntity(ctx, SubscriptionSchema, keys.subscription(clubId));
    const club = {
      id: clubId,
      name: String(clubItem?.name),
      livePlan: planKeepsClub(subscription),
    };
    throw new ClubDataError('sole_admin', SOLE_ADMIN_LEAVING, [club]);
  }
}

/**
 * Deletes a membership and moves the seat counters with it, in one transaction: never the club's
 * last admin (last_admin). `removal`: an admin took them off, so invites made before now no longer
 * bring them back (removalItem). Leaving, and a deleted account (account.ts), are no removal.
 */
export async function takeOffRoster(
  ctx: Ctx,
  current: Member,
  options: { removal: boolean },
): Promise<void> {
  const { clubId, userId } = current;
  const seats = seatChange(clubId, { from: current.role });
  try {
    await transact(ctx, [
      {
        delete: keys.inClub(clubId, 'member', userId),
        condition: 'attribute_exists(#pk) AND #role = :role',
        names: { '#pk': ATTR.PK, '#role': 'role' },
        values: { ':role': current.role },
      },
      // The seat counters, when they move, are item 1.
      ...(seats ? [seats] : []),
      ...(options.removal ? [removalItem(clubId, userId, ctx.nowIso())] : []),
    ]);
  } catch (e) {
    if (!(e instanceof TransactionFailed)) throw e;
    throw rosterError(seats !== undefined && e.failed.has(1), {
      removingAdmin: current.role === 'admin',
      addingSeat: false,
    });
  }
}
