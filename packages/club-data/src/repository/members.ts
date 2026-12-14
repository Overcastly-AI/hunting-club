import {
  type Member,
  type MemberAccessUpdate,
  type MemberAdd,
  memberAccessUpdateSchemaAt,
  memberAddSchemaAt,
  type MemberProfileUpdate,
  MemberProfileUpdateSchema,
  MemberSchema,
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
  update,
} from '../db';
import { ClubDataError } from '../errors';
import { ATTR, gsi1Keys, keys, notExpired, withExpiry } from '../items';
import {
  accessTo,
  authorizeClub,
  queryClubCollection,
  fromItem,
  getMember,
  notFound,
  validate,
} from './common';
import { authorizeOpenClub, seatLimitOf, stillOpen } from './openPlan';
import { rosterError, seatChange } from './seats';
import { raisedAppLevel, zoneOnlyAdmits, zoneOnlyAfterFailure } from './zoneOnlyAdmission';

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
