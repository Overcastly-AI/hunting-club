import {
  appBehindForZoneOnly,
  ClubSchema,
  clubLocationPolicy,
  type Member,
  type MemberAccessUpdate,
  type MemberAdd,
  memberAccessUpdateSchemaAt,
  memberAddSchemaAt,
  type MemberProfileUpdate,
  MemberProfileUpdateSchema,
  MemberSchema,
  leaveClubBlock,
  planKeepsClub,
  SubscriptionSchema,
  ZONE_ONLY_ADD_BY_INVITE,
  ZONE_ONLY_UPDATE_TO_JOIN,
} from '@huntclub/shared';
import type { Actor } from '../actor';
import { authorize, isActiveMembership } from '../authz';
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
  type TxItem,
  update,
} from '../db';
import { ClubDataError } from '../errors';
import { ATTR, gsi1Keys, keys, notExpired, withExpiry } from '../items';
import { actingUser, emitEvent } from '../productEvents';
import {
  accessTo,
  authorizeClub,
  queryClubCollection,
  fromItem,
  getEntity,
  getMember,
  notFound,
  validate,
} from './common';
import { authorizeOpenClub, seatLimitOf, stillOpen } from './openPlan';
import { seatChange } from './seats';

/** Member → item: keyed in the club partition, indexed by user, TTL on guest passes. */
export function memberItem(member: Member): Item {
  return {
    ...keys.inClub(member.clubId, 'member', member.userId),
    ...gsi1Keys.memberOfUser(member.userId, member.clubId),
    ...withExpiry(member),
  };
}

/** A membership slot is free when there is no item or only an expired guest pass. */
export function memberSlotFree(now: Date) {
  const active = notExpired(now);
  return { ...active, condition: `${NOT_EXISTS} OR NOT ${active.condition}` };
}

/**
 * How each way in is refused under Zone only to someone whose app has not said it knows the
 * policy: a joining app is told to update; an admin restoring someone (or the service adding
 * them), to invite them.
 */
const ZONE_ONLY_REFUSAL = {
  join: () => new ClubDataError('app_update_required', ZONE_ONLY_UPDATE_TO_JOIN),
  add: () => new ClubDataError('conflict', ZONE_ONLY_ADD_BY_INVITE),
};
type WayIn = keyof typeof ZONE_ONLY_REFUSAL;

async function underZoneOnly(ctx: Ctx, clubId: string): Promise<boolean> {
  const item = await get(ctx, keys.club(clubId));
  return item !== undefined && clubLocationPolicy(fromItem(ClubSchema, item)) === 'zone';
}

/**
 * Before admitting someone (a join, an admin's add, an expired guest pass restored) with this
 * app level: refused while the club is under Zone only if their app is behind. Returns whether
 * it is behind: the roster write must then carry seatChange's `admitsBehind` guard, and a failed
 * one goes to `zoneOnlyAfterFailure`.
 */
export async function zoneOnlyAdmits(
  ctx: Ctx,
  clubId: string,
  appLevel: number | undefined,
  way: WayIn,
): Promise<boolean> {
  if (!appBehindForZoneOnly(appLevel)) return false;
  if (await underZoneOnly(ctx, clubId)) throw ZONE_ONLY_REFUSAL[way]();
  return true;
}

/** A behind admission's roster write failed: the club may have turned to Zone only meanwhile. */
export async function zoneOnlyAfterFailure(
  ctx: Ctx,
  clubId: string,
  behind: boolean,
  way: WayIn,
): Promise<void> {
  if (behind && (await underZoneOnly(ctx, clubId))) throw ZONE_ONLY_REFUSAL[way]();
}

/** The higher of two reported app levels (levels only go up); undefined when neither is. */
export function raisedAppLevel(
  saved: number | undefined,
  reported: number | undefined,
): { appLevel?: number } {
  if (saved === undefined && reported === undefined) return {};
  return { appLevel: Math.max(saved ?? 0, reported ?? 0) };
}

/** Seat-counter failures in a roster transaction become these errors. */
function rosterError(
  seatFailed: boolean,
  change: { removingAdmin: boolean; addingSeat: boolean },
): ClubDataError {
  if (seatFailed && change.removingAdmin)
    return new ClubDataError('last_admin', 'a club must keep at least one admin');
  if (seatFailed && change.addingSeat) return new ClubDataError('club_full');
  return new ClubDataError('changed', 'the roster changed; retry');
}

/** Whether a role change takes one more of the plan's seats (guests never count). */
const takesSeat = (from: Member['role'] | undefined, to: Member['role']) =>
  to !== 'guest' && (from === undefined || from === 'guest');

export async function listMembers(ctx: Ctx, actor: Actor, clubId: string): Promise<Member[]> {
  await authorizeClub(ctx, actor, clubId, 'readRoster');
  const items = await queryClubCollection(ctx, clubId, 'member');
  return items.map((i) => fromItem(MemberSchema, i));
}

/**
 * The service puts a user on the roster directly (seeding: no route and no user may, authz
 * `addMember`; people join by redeeming an invite): like an invite, only while the club's features
 * are open, and within its plan's seats.
 */
export async function addMember(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  input: MemberAdd,
): Promise<Member> {
  const { open } = await authorizeOpenClub(ctx, actor, clubId, 'addMember');
  const fields = validate(memberAddSchemaAt(ctx.now()), input);
  // The person's app level is theirs to report: an admin adds none, but an expired guest pass
  // being replaced keeps what its app said.
  const previous = await getMember(ctx, clubId, fields.userId);
  const level = raisedAppLevel(previous?.appLevel, undefined);
  const behind = await zoneOnlyAdmits(ctx, clubId, level.appLevel, 'add');
  const now = ctx.nowIso();
  const member: Member = { clubId, ...fields, ...level, createdAt: now, updatedAt: now };
  const seats = seatChange(clubId, { to: member.role, ...seatLimitOf(open), admitsBehind: behind });
  try {
    await transact(ctx, [
      { put: memberItem(member), ...memberSlotFree(ctx.now()) },
      seats ?? { check: keys.club(clubId), condition: EXISTS },
      ...(open ? [stillOpen(clubId, open)] : []),
    ]);
  } catch (e) {
    if (!(e instanceof TransactionFailed)) throw e;
    if (e.failed.has(0)) throw new ClubDataError('conflict', 'already a member of this club');
    if (e.failed.has(2)) throw new ClubDataError('club_inactive');
    if (!(await get(ctx, keys.club(clubId)))) throw notFound();
    await zoneOnlyAfterFailure(ctx, clubId, behind, 'add');
    throw rosterError(true, {
      removingAdmin: false,
      addingSeat: takesSeat(undefined, member.role),
    });
  }
  return member;
}

/**
 * Name, initials and radio: the member themselves, or an admin. The app level only from the
 * member's own app (its club sync), and only upwards: a lower one keeps the saved level.
 */
export async function updateMemberProfile(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  userId: string,
  patch: MemberProfileUpdate,
): Promise<Member> {
  const access = await accessTo(ctx, actor, clubId);
  authorize(access, 'editMemberProfile', { userId });
  const { appLevel, ...profile } = validate(MemberProfileUpdateSchema, patch);
  if (appLevel !== undefined) authorize(access, 'reportAppLevel', { userId });
  const key = keys.inClub(clubId, 'member', userId);
  /** Saves the profile edit, raising the app level to `raise` if given. */
  const save = async (raise?: number) => {
    const set = setFields({ ...profile, appLevel: raise }, ctx.nowIso());
    const item = await update(ctx, key, set.expression, {
      names: { ...set.names, ...(raise === undefined ? {} : { '#level': 'appLevel' }) },
      values: { ...set.values, ...(raise === undefined ? {} : { ':level': raise }) },
      condition:
        raise === undefined
          ? EXISTS
          : `${EXISTS} AND (attribute_not_exists(#level) OR #level <= :level)`,
    });
    return fromItem(MemberSchema, item);
  };
  try {
    if (appLevel === undefined) return await save();
    try {
      return await save(appLevel);
    } catch (e) {
      if (!(e instanceof ConditionFailed)) throw e;
      return await save(); // a lower level: the rest of the edit, the saved level kept
    }
  } catch (e) {
    if (e instanceof ConditionFailed) throw notFound();
    throw e;
  }
}

/**
 * Admin only: change role and guest-pass expiry, while the club's features are open. The last
 * admin can't step down; a guest made a member takes one of the plan's seats.
 */
export async function setMemberAccess(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  userId: string,
  input: MemberAccessUpdate,
): Promise<Member> {
  const { open } = await authorizeOpenClub(ctx, actor, clubId, 'setMemberAccess');
  const next = validate(memberAccessUpdateSchemaAt(ctx.now()), input);
  const current = await getMember(ctx, clubId, userId);
  if (!current) throw notFound();
  const now = ctx.nowIso();
  const updated: Member = { ...current, ...next, updatedAt: now };
  if (next.expiresAt === undefined) delete updated.expiresAt;
  // An expired guest pass made good again admits them anew: the same Zone only rule as a join.
  const restoring =
    !isActiveMembership(current, ctx.now()) && isActiveMembership(updated, ctx.now());
  const behind = restoring && (await zoneOnlyAdmits(ctx, clubId, current.appLevel, 'add'));
  const seats = seatChange(clubId, {
    from: current.role,
    to: next.role,
    ...seatLimitOf(open),
    admitsBehind: behind,
  });
  const change = {
    removingAdmin: current.role === 'admin',
    addingSeat: takesSeat(current.role, next.role),
  };
  try {
    await transact(ctx, [
      {
        put: memberItem(updated),
        // Unchanged since read, so the counters move from the right role.
        condition: 'attribute_exists(#pk) AND #role = :role AND updatedAt = :updatedAt',
        names: { '#pk': ATTR.PK, '#role': 'role' },
        values: { ':role': current.role, ':updatedAt': current.updatedAt },
      },
      seats ?? { check: keys.club(clubId), condition: EXISTS },
      ...(open ? [stillOpen(clubId, open)] : []),
    ]);
  } catch (e) {
    if (!(e instanceof TransactionFailed)) throw e;
    if (e.failed.has(2)) throw new ClubDataError('club_inactive');
    if (e.failed.has(1)) await zoneOnlyAfterFailure(ctx, clubId, behind, 'add');
    throw rosterError(e.failed.has(1), change);
  }
  return updated;
}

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
