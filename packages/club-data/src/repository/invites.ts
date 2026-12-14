import {
  type Invite,
  type InviteCreate,
  inviteCreateSchemaAt,
  InviteSchema,
  type Member,
  MemberRedeemSchema,
  type MemberRedeem,
} from '@huntclub/shared';
import type { Actor } from '../actor';
import { isActiveMembership, requireUser } from '../authz';
import {
  ConditionFailed,
  type Ctx,
  EXISTS,
  get,
  type Item,
  NOT_EXISTS,
  queryAll,
  remove,
  transact,
  TransactionFailed,
  type TxItem,
} from '../db';
import { ClubDataError } from '../errors';
import { ATTR, GSI1, gsi1Keys, keys, notExpired, withExpiry } from '../items';
import { actingUser, emitEvent } from '../productEvents';
import { authorizeClub, fromItem, getMember, notFound, validate } from './common';
import { memberItem, memberSlotFree } from './members';
import { memberRemoved, notRemovedSince } from './memberRemoval';
import { authorizeOpenClub, openPlan, seatLimitOf, stillOpen } from './openPlan';
import { seatChange } from './seats';
import { raisedAppLevel, zoneOnlyAdmits, zoneOnlyAfterFailure } from './zoneOnlyAdmission';

function inviteItem(invite: Invite): Item {
  return {
    ...keys.invite(invite.token),
    ...gsi1Keys.clubInvite(invite.clubId, invite.id),
    ...withExpiry(invite),
  };
}

export async function createInvite(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  input: InviteCreate,
): Promise<Invite> {
  // An invite nobody could redeem is refused up front, so the admin learns why (club_inactive)
  // instead of a member's phone (SPEC: no new invites while club features are frozen).
  await authorizeOpenClub(ctx, actor, clubId, 'manageInvites');
  // Its dates against the club API's clock: an invite or guest pass already over is refused.
  const fields = validate(inviteCreateSchemaAt(ctx.now()), input);
  const now = ctx.nowIso();
  const invite: Invite = {
    id: ctx.newId(),
    clubId,
    token: ctx.newInviteToken(),
    ...fields,
    uses: 0,
    ...(actor.kind === 'user' ? { createdBy: actor.userId } : {}),
    createdAt: now,
    updatedAt: now,
  };
  try {
    await transact(ctx, [
      { put: inviteItem(invite), condition: NOT_EXISTS },
      { check: keys.club(clubId), condition: EXISTS },
    ]);
  } catch (e) {
    if (e instanceof TransactionFailed)
      throw e.failed.has(1) ? notFound() : new ClubDataError('conflict');
    throw e;
  }
  await emitEvent(ctx, {
    event: 'invite_created',
    userId: actingUser(actor),
    clubId,
    at: now,
    scope: invite.id,
    extras: { role: invite.role },
  });
  return invite;
}

/** A club's invites (one by its id), from the index. */
export const clubInviteItems = (ctx: Ctx, clubId: string, inviteId?: string) =>
  queryAll(ctx, {
    IndexName: GSI1,
    KeyConditionExpression: inviteId ? '#pk = :pk AND #sk = :sk' : '#pk = :pk',
    ExpressionAttributeNames: { '#pk': ATTR.GPK, ...(inviteId ? { '#sk': ATTR.GSK } : {}) },
    ExpressionAttributeValues: {
      ':pk': gsi1Keys.clubInvitesPartition(clubId),
      ...(inviteId ? { ':sk': gsi1Keys.clubInvite(clubId, inviteId)[ATTR.GSK] } : {}),
    },
  });

export async function listInvites(ctx: Ctx, actor: Actor, clubId: string): Promise<Invite[]> {
  await authorizeClub(ctx, actor, clubId, 'manageInvites');
  return (await clubInviteItems(ctx, clubId)).map((i) => fromItem(InviteSchema, i));
}

/** Revokes an invite (admin). */
export async function deleteInvite(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  inviteId: string,
): Promise<void> {
  await authorizeClub(ctx, actor, clubId, 'manageInvites');
  const [item] = await clubInviteItems(ctx, clubId, inviteId);
  if (!item) throw notFound();
  const invite = fromItem(InviteSchema, item);
  try {
    await remove(ctx, keys.invite(invite.token), {
      condition: 'attribute_exists(#pk) AND clubId = :clubId',
      names: { '#pk': ATTR.PK },
      values: { ':clubId': clubId },
    });
  } catch (e) {
    if (e instanceof ConditionFailed) throw notFound();
    throw e;
  }
}

/** The invite `token` names; invite_not_found when there is none. */
async function readInvite(ctx: Ctx, token: string): Promise<Invite> {
  const item = await get(ctx, keys.invite(token));
  if (!item) throw new ClubDataError('invite_not_found');
  return fromItem(InviteSchema, item);
}

/** Refuses an invite past its expiry (invite_expired) or with no uses left (invite_used_up). */
function refuseUnusable(invite: Invite, now: string): void {
  if (invite.expiresAt <= now) throw new ClubDataError('invite_expired');
  if (invite.maxUses !== undefined && invite.uses >= invite.maxUses) {
    throw new ClubDataError('invite_used_up');
  }
}

/** Counts one use of the invite, only while it is unexpired and has uses left. */
function useInvite(ctx: Ctx, token: string, now: string): TxItem {
  const unexpired = notExpired(ctx.now());
  return {
    update: keys.invite(token),
    set: 'SET uses = uses + :one, updatedAt = :now',
    condition: `attribute_exists(#pk) AND ${unexpired.condition} AND (attribute_not_exists(maxUses) OR uses < maxUses)`,
    names: { ...unexpired.names, '#pk': ATTR.PK },
    values: { ...unexpired.values, ':one': 1, ':now': now },
  };
}

/**
 * What an invite gives the membership it makes: its role and guest pass expiry. A renewed guest
 * pass keeps when it was first made.
 */
function inviteTerms(invite: Invite, existing: Member | undefined, now: string) {
  return {
    role: invite.role,
    ...(invite.memberExpiresAt ? { expiresAt: invite.memberExpiresAt } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

/** member_joined, for a membership an invite made. */
const emitJoined = (ctx: Ctx, member: Member, now: string) =>
  emitEvent(ctx, {
    event: 'member_joined',
    userId: member.userId,
    clubId: member.clubId,
    at: now,
    scope: `${member.clubId}#${now}`,
    extras: { via: 'invite', role: member.role },
  });

/**
 * Joins the caller to the invite's club (SPEC "Setting up a club", step 4).
 *
 * One TransactWriteItems commits the membership only if, at that instant: the
 * invite is unexpired and has uses left (and its use count goes up), the club's
 * subscription is entitled and on the plan whose limit we read, the club has a free
 * seat (non-guests only; the seat counter goes up), and the user has no membership
 * other than an expired guest pass (which is renewed in place). Concurrent
 * redemptions therefore can't exceed max uses or the member limit.
 *
 * The joining app reports its level (`appLevel`, from Milestone 17 on). Under Zone only an app
 * that does not know the policy (none reported) is refused with app_update_required, and the
 * club item's guard (seatChange `admitsBehind`) keeps a concurrent switch to Zone only from
 * slipping past it.
 *
 * Re-scanning an invite while already an active member returns that membership and
 * consumes no use. Someone an admin removed after the invite was made is refused with
 * member_removed (removeMember's record); a newer invite, or an admin adding them back, works.
 */
export async function redeemInvite(
  ctx: Ctx,
  actor: Actor,
  token: string,
  profile: MemberRedeem,
): Promise<Member> {
  const userId = requireUser(actor);
  const { appLevel: reported, ...join } = validate(MemberRedeemSchema, profile);
  const invite = await readInvite(ctx, token);
  const { clubId } = invite;

  const existing = await getMember(ctx, clubId, userId);
  if (existing && isActiveMembership(existing, ctx.now())) return existing;

  const now = ctx.nowIso();
  refuseUnusable(invite, now);
  const open = await openPlan(ctx, clubId);
  // A renewed guest pass keeps the level its app reported before (levels only go up).
  const level = raisedAppLevel(existing?.appLevel, reported);
  const behind = await zoneOnlyAdmits(ctx, clubId, level.appLevel, 'join');

  const member: Member = {
    clubId,
    userId,
    ...join,
    ...level,
    ...inviteTerms(invite, existing, now),
  };
  const seats = seatChange(clubId, { to: member.role, ...seatLimitOf(open), admitsBehind: behind });
  const tx: TxItem[] = [
    useInvite(ctx, token, now),
    stillOpen(clubId, open),
    { put: memberItem(member), ...memberSlotFree(ctx.now()) },
    // Not removed by an admin since the invite was made (member_removed).
    notRemovedSince(clubId, userId, invite.createdAt),
    ...(seats ? [seats] : []),
  ];
  try {
    await transact(ctx, tx);
  } catch (e) {
    if (!(e instanceof TransactionFailed)) throw e;
    return redeemFailure(ctx, e.failed, { token, clubId, userId, behind });
  }
  // Only a join that happened: a repeat redemption returned the membership above.
  await emitJoined(ctx, member, now);
  return member;
}

/** Explains a cancelled redemption (indexes match the transaction above). */
async function redeemFailure(
  ctx: Ctx,
  failed: ReadonlySet<number>,
  ids: { token: string; clubId: string; userId: string; behind: boolean },
): Promise<Member> {
  if (failed.has(2)) {
    // Joined concurrently (e.g. a double scan): same result as a repeat redemption.
    const member = await getMember(ctx, ids.clubId, ids.userId);
    if (member && isActiveMembership(member, ctx.now())) return member;
    throw new ClubDataError('conflict');
  }
  if (failed.has(0)) {
    const item = await get(ctx, keys.invite(ids.token));
    if (!item) throw new ClubDataError('invite_not_found');
    const invite = fromItem(InviteSchema, item);
    throw new ClubDataError(invite.expiresAt <= ctx.nowIso() ? 'invite_expired' : 'invite_used_up');
  }
  if (failed.has(1)) throw new ClubDataError('club_inactive');
  if (failed.has(3)) throw memberRemoved();
  await zoneOnlyAfterFailure(ctx, ids.clubId, ids.behind, 'join');
  throw new ClubDataError('club_full');
}
