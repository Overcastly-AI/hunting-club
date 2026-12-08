import {
  appBehindForZoneOnly,
  ClubSchema,
  clubLocationPolicy,
  type Member,
  MemberAccessUpdateSchema,
  MemberAddSchema,
  MemberProfileUpdateSchema,
  MemberSchema,
  ZONE_ONLY_ADD_BY_INVITE,
  ZONE_ONLY_UPDATE_TO_JOIN,
} from '@huntclub/shared';
import type { z } from 'zod';
import type { Actor } from '../actor';
import { authorize, isActiveMembership } from '../authz';
import {
  ConditionFailed,
  type Ctx,
  EXISTS,
  get,
  type Item,
  NOT_EXISTS,
  queryAll,
  setFields,
  transact,
  TransactionFailed,
  type TxItem,
  update,
} from '../db';
import { ClubDataError } from '../errors';
import { ATTR, CLUB_COLLECTIONS, gsi1Keys, keys, notExpired, withExpiry } from '../items';
import { accessTo, authorizeClub, fromItem, getMember, notFound, validate } from './common';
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
 * policy: a joining app is told to update; an admin adding or restoring someone, to invite them.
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
function rosterError(seatFailed: boolean, removingAdmin: boolean): ClubDataError {
  if (seatFailed && removingAdmin)
    return new ClubDataError('last_admin', 'a club must keep at least one admin');
  return new ClubDataError('conflict', 'the roster changed; retry');
}

export async function listMembers(ctx: Ctx, actor: Actor, clubId: string): Promise<Member[]> {
  await authorizeClub(ctx, actor, clubId, 'readRoster');
  const items = await queryAll(ctx, {
    KeyConditionExpression: '#pk = :pk AND begins_with(#sk, :prefix)',
    ExpressionAttributeNames: { '#pk': ATTR.PK, '#sk': ATTR.SK },
    ExpressionAttributeValues: {
      ':pk': keys.clubPartition(clubId)[ATTR.PK],
      ':prefix': CLUB_COLLECTIONS.member,
    },
  });
  return items.map((i) => fromItem(MemberSchema, i));
}

/** Admin adds a user directly (not through an invite). */
export async function addMember(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  input: z.input<typeof MemberAddSchema>,
): Promise<Member> {
  await authorizeClub(ctx, actor, clubId, 'addMember');
  const fields = validate(MemberAddSchema, input);
  // The person's app level is theirs to report: an admin adds none, but an expired guest pass
  // being replaced keeps what its app said.
  const previous = await getMember(ctx, clubId, fields.userId);
  const level = raisedAppLevel(previous?.appLevel, undefined);
  const behind = await zoneOnlyAdmits(ctx, clubId, level.appLevel, 'add');
  const now = ctx.nowIso();
  const member: Member = { clubId, ...fields, ...level, createdAt: now, updatedAt: now };
  const seats = seatChange(clubId, { to: member.role, admitsBehind: behind });
  try {
    await transact(ctx, [
      { put: memberItem(member), ...memberSlotFree(ctx.now()) },
      ...(seats ? [seats] : [{ check: keys.club(clubId), condition: EXISTS } satisfies TxItem]),
    ]);
  } catch (e) {
    if (!(e instanceof TransactionFailed)) throw e;
    if (e.failed.has(0)) throw new ClubDataError('conflict', 'already a member of this club');
    await zoneOnlyAfterFailure(ctx, clubId, behind, 'add');
    throw notFound();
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
  patch: z.input<typeof MemberProfileUpdateSchema>,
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

/** Admin only: change role and guest-pass expiry. The last admin can't step down. */
export async function setMemberAccess(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  userId: string,
  input: z.input<typeof MemberAccessUpdateSchema>,
): Promise<Member> {
  await authorizeClub(ctx, actor, clubId, 'setMemberAccess');
  const next = validate(MemberAccessUpdateSchema, input);
  const current = await getMember(ctx, clubId, userId);
  if (!current) throw notFound();
  const now = ctx.nowIso();
  const updated: Member = { ...current, ...next, updatedAt: now };
  if (next.expiresAt === undefined) delete updated.expiresAt;
  // An expired guest pass made good again admits them anew: the same Zone only rule as a join.
  const restoring =
    !isActiveMembership(current, ctx.now()) && isActiveMembership(updated, ctx.now());
  const behind = restoring && (await zoneOnlyAdmits(ctx, clubId, current.appLevel, 'add'));
  const seats = seatChange(clubId, { from: current.role, to: next.role, admitsBehind: behind });
  try {
    await transact(ctx, [
      {
        put: memberItem(updated),
        // Unchanged since read, so the counters move from the right role.
        condition: 'attribute_exists(#pk) AND #role = :role AND updatedAt = :updatedAt',
        names: { '#pk': ATTR.PK, '#role': 'role' },
        values: { ':role': current.role, ':updatedAt': current.updatedAt },
      },
      ...(seats ? [seats] : []),
    ]);
  } catch (e) {
    if (!(e instanceof TransactionFailed)) throw e;
    if (e.failed.has(1)) await zoneOnlyAfterFailure(ctx, clubId, behind, 'add');
    throw rosterError(e.failed.has(1), current.role === 'admin');
  }
  return updated;
}

/** Admin removes someone, or a member leaves. The last admin can't leave. */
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
  const seats = seatChange(clubId, { from: current.role });
  try {
    await transact(ctx, [
      {
        delete: keys.inClub(clubId, 'member', userId),
        condition: 'attribute_exists(#pk) AND #role = :role',
        names: { '#pk': ATTR.PK, '#role': 'role' },
        values: { ':role': current.role },
      },
      ...(seats ? [seats] : []),
    ]);
  } catch (e) {
    if (!(e instanceof TransactionFailed)) throw e;
    throw rosterError(e.failed.has(1), current.role === 'admin');
  }
}
