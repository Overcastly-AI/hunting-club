/**
 * Delete account (App Store guideline 5.1.1(v); DELETE /me): everything the club service keeps
 * about one account, removed by the account itself. Its sign-in (Cognito) is deleted by the club
 * API after this succeeds.
 *
 * - Refused with `sole_admin` while the account is the only admin of a club that would be left
 *   without one: its plan is still on (it bills until canceled on Billing; Stripe is never
 *   canceled here) or other members still hunt there. The refusal names those clubs; nothing
 *   is deleted.
 * - A club where the account is the only member, with no plan on, goes with it
 *   (deleteClubItems; its billing records stay).
 * - In every other club: the harvests it logged there, the invites it made, any removal record
 *   about it, then its membership (the seat counters move with it).
 * - Its product events (productEvents.ts deleteUserEvents): every row with its userHash.
 * - Last, its own record across clubs (keys.user: clubs created, the free trial).
 *
 * Idempotent: sent again (after a failure part way, or once done), it carries on or finds
 * nothing. Its clubs are found through the account's memberships (GSI1), so a harvest left in a
 * club it had already left before is out of reach without a table scan (never done).
 */
import {
  clubHoldsAdmin,
  isActiveMembership,
  isEntitledStatus,
  type Member,
  MemberSchema,
  type SoleAdminClub,
  SubscriptionSchema,
} from '@huntclub/shared';
import type { Actor } from '../actor';
import { authorize } from '../authz';
import { type Ctx, get, queryAll, removeIfExists } from '../db';
import { ClubDataError } from '../errors';
import { ATTR, GSI1, gsi1Keys, keys } from '../items';
import { deleteUserEvents } from '../accountEvents';
import { deleteClubItems } from './clubDeletion';
import { queryClubCollection, fromItem, getEntity, getMember } from './common';
import { clubInviteItems } from './invites';
import { takeOffRoster } from './memberRemoval';
import { SEAT_ATTRS } from './seats';

/** What the refusal says (the clients show the shared words, ACCOUNT_DELETION). */
export const SOLE_ADMIN_REFUSAL =
  'you are the only admin of a club that needs one: cancel its plan or make another member an admin first';

/** What happens to each of the account's clubs. */
type ClubOutcome =
  | { kind: 'gone' }
  | { kind: 'leave'; membership: Member; clubExists: boolean }
  | { kind: 'deleteClub'; clubId: string }
  | { kind: 'blocked'; club: SoleAdminClub };

/** How many clubs the account left and deleted (the club API's audit line: counts only). */
export interface AccountDeleted {
  clubsLeft: number;
  clubsDeleted: number;
}

export async function deleteAccount(
  ctx: Ctx,
  actor: Actor,
  userId: string,
): Promise<AccountDeleted> {
  authorize({ actor, membership: undefined, now: ctx.now() }, 'deleteAccount', { userId });
  const items = await queryAll(ctx, {
    IndexName: GSI1,
    KeyConditionExpression: '#pk = :pk',
    ExpressionAttributeNames: { '#pk': ATTR.GPK },
    ExpressionAttributeValues: { ':pk': gsi1Keys.userPartition(userId) },
  });
  const outcomes = await Promise.all(
    items.map((i) => outcomeFor(ctx, fromItem(MemberSchema, i).clubId, userId)),
  );
  const blocked = outcomes.flatMap((o) => (o.kind === 'blocked' ? [o.club] : []));
  if (blocked.length > 0) throw new ClubDataError('sole_admin', SOLE_ADMIN_REFUSAL, blocked);

  const done: AccountDeleted = { clubsLeft: 0, clubsDeleted: 0 };
  for (const outcome of outcomes) {
    if (outcome.kind === 'deleteClub') {
      await deleteClubItems(ctx, outcome.clubId, userId);
      done.clubsDeleted += 1;
    } else if (outcome.kind === 'leave') {
      await leaveClub(ctx, outcome.membership, outcome.clubExists);
      done.clubsLeft += 1;
    }
  }
  await deleteUserEvents(ctx, userId);
  await removeIfExists(ctx, keys.user(userId));
  return done;
}

/**
 * Whether the club can let the account go: anyone but its only active admin can; that admin can
 * when nobody else is on it and its plan is off (the club goes too), never otherwise.
 */
async function outcomeFor(ctx: Ctx, clubId: string, userId: string): Promise<ClubOutcome> {
  // Read again, consistently: the index may still list a membership deleted a moment ago.
  const [membership, clubItem] = await Promise.all([
    getMember(ctx, clubId, userId),
    get(ctx, keys.club(clubId)),
  ]);
  if (!membership) return { kind: 'gone' };
  const leave = { kind: 'leave', membership, clubExists: clubItem !== undefined } as const;
  const now = ctx.now();
  if (!clubItem || membership.role !== 'admin' || !isActiveMembership(membership, now)) {
    return leave;
  }
  const otherAdmins = Number(clubItem[SEAT_ATTRS.admins] ?? 0) - 1;
  if (otherAdmins > 0) return leave;
  const [subscription, roster] = await Promise.all([
    getEntity(ctx, SubscriptionSchema, keys.subscription(clubId)),
    queryClubCollection(ctx, clubId, 'member'),
  ]);
  const livePlan = subscription !== undefined && isEntitledStatus(subscription.status);
  const othersStay = roster
    .map((i) => fromItem(MemberSchema, i))
    .some((m) => m.userId !== userId && isActiveMembership(m, now));
  if (!clubHoldsAdmin({ otherAdmins, livePlan, othersStay })) return { kind: 'deleteClub', clubId };
  return { kind: 'blocked', club: { id: clubId, name: String(clubItem.name), livePlan } };
}

/** The account's harvests, invites and removal record in this club, then its membership. */
async function leaveClub(ctx: Ctx, membership: Member, clubExists: boolean): Promise<void> {
  const { clubId, userId } = membership;
  const [harvests, invites] = await Promise.all([
    queryClubCollection(ctx, clubId, 'harvest'),
    clubInviteItems(ctx, clubId),
  ]);
  const mine = [
    ...harvests.filter((h) => h.userId === userId),
    ...invites.filter((i) => i.createdBy === userId),
  ];
  for (const item of mine) {
    await removeIfExists(ctx, {
      [ATTR.PK]: String(item[ATTR.PK]),
      [ATTR.SK]: String(item[ATTR.SK]),
    });
  }
  await removeIfExists(ctx, keys.removal(clubId, userId));
  // A membership whose club is gone (deleted part way before) has no counters to move.
  if (!clubExists) return removeIfExists(ctx, keys.inClub(clubId, 'member', userId));
  await takeOffRoster(ctx, membership, { removal: false });
}
