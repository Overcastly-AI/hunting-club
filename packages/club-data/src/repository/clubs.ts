import {
  CLUBS_PER_USER_MAX,
  type Club,
  GEOCODE,
  ClubCreateRequestSchema,
  ClubSchema,
  type ClubSecret,
  ClubSecretSchema,
  type ClubUpdate,
  ClubUpdateSchema,
  type Member,
  MemberSchema,
  membersBehindForZoneOnly,
  planKeepsClub,
  SubscriptionSchema,
  propertiesRenamedWithClub,
  userIdSchema,
  zoneOnlyWaitsFor,
} from '@huntclub/shared';
import { BatchWriteCommand } from '@aws-sdk/lib-dynamodb';
import { z } from 'zod';
import type { Actor } from '../actor';
import { authorize, isActiveMembership, requireUser } from '../authz';
import { ClubDataError } from '../errors';
import {
  ConditionFailed,
  type Ctx,
  EXISTS,
  get,
  NOT_EXISTS,
  queryAll,
  removeIfExists,
  setFields,
  transact,
  TransactionFailed,
  update,
  type Write,
} from '../db';
import { ATTR, GSI1, gsi1Keys, keys, type Key } from '../items';
import { removeClubPackFiles } from '../packFiles';
import { takeWindowSlot } from '../rateWindow';
import { keyHash } from '../siteForms';
import { emitEvent } from '../productEvents';
import {
  authorizeClub,
  authorizeService,
  fromItem,
  getEntity,
  notFound,
  queryClubCollection,
  validate,
} from './common';
import { memberItem } from './members';
import { BEHIND_ADMITS, SEAT_ATTRS, initialSeats } from './seats';
import { countClubCreated } from './users';
import { ClubBillingSchema, knownSubscriptionIds } from './billing';
import {
  checkOldAppLine,
  clubView,
  listProperties,
  saveOldAppLine,
  updateProperty,
} from './properties';

/** The provisioning Lambda's input: the club plus its first admin. */
export const ClubProvisionSchema = ClubCreateRequestSchema.extend({
  admin: ClubCreateRequestSchema.shape.admin.extend({ userId: userIdSchema }),
});
export type ClubProvision = z.input<typeof ClubProvisionSchema>;

/** A club's first radio key (version 1). Every club gets one when it is created. */
function firstSecretItem(ctx: Ctx, clubId: string, now: string) {
  const secret: ClubSecret = {
    clubId,
    channelKey: ctx.newChannelKey(),
    keyVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
  return { ...keys.secret(clubId), ...secret };
}

/** Where createClub's transaction counts the club against its creator's limit. */
const CLUB_LIMIT_INDEX = 3;

/** A new club's item: the club, its seats counting its first admin. */
function newClubItem(club: Club) {
  const seats = initialSeats('admin');
  return {
    ...keys.club(club.id),
    ...club,
    [SEAT_ATTRS.seats]: seats.seats,
    [SEAT_ATTRS.admins]: seats.admins,
  };
}

/** The club's creator as its first admin, made with the club. */
function firstAdmin(
  club: Club,
  admin: Pick<Member, 'userId' | 'displayName' | 'initials'>,
): Member {
  return {
    clubId: club.id,
    userId: admin.userId,
    displayName: admin.displayName,
    initials: admin.initials,
    role: 'admin',
    createdAt: club.createdAt,
    updatedAt: club.createdAt,
  };
}

/**
 * Service only: creates the club item, its first admin and its radio key together, and counts the
 * club against its creator (CLUBS_PER_USER_MAX: more is club_limit).
 */
export async function createClub(ctx: Ctx, actor: Actor, input: ClubProvision): Promise<Club> {
  authorizeService(actor, 'createClub');
  const { club: fields, admin } = validate(ClubProvisionSchema, input);
  // Its first admin's app has not said it knows the policy yet (membersBehindForZoneOnly).
  if (fields.locationPolicy === 'zone') {
    throw new ClubDataError('conflict', zoneOnlyWaitsFor(1));
  }
  const now = ctx.nowIso();
  const club: Club = {
    id: ctx.newId(),
    ...fields,
    createdBy: admin.userId,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await transact(ctx, [
      { put: newClubItem(club), condition: NOT_EXISTS },
      { put: memberItem(firstAdmin(club, admin)), condition: NOT_EXISTS },
      { put: firstSecretItem(ctx, club.id, now), condition: NOT_EXISTS },
      // Last: its index is the one the club limit fails on.
      countClubCreated(admin.userId),
    ]);
  } catch (e) {
    if (e instanceof TransactionFailed && e.failed.has(CLUB_LIMIT_INDEX)) {
      throw new ClubDataError(
        'club_limit',
        `one account can create up to ${CLUBS_PER_USER_MAX} clubs`,
      );
    }
    throw e;
  }
  await emitEvent(ctx, {
    event: 'club_created',
    userId: admin.userId,
    clubId: club.id,
    at: now,
    scope: club.id,
    extras: {},
  });
  return club;
}

export async function getClub(ctx: Ctx, actor: Actor, clubId: string): Promise<Club> {
  await authorizeClub(ctx, actor, clubId, 'readClub');
  const item = await get(ctx, keys.club(clubId));
  if (!item) throw notFound();
  return clubView(ctx, clubId, item);
}

/** The attribute holding an account's address searches in a window. */
const ADDRESS_SEARCH_COUNT = 'searches';

/**
 * Any active member may search a street address for this club's map (the geocode route), up to
 * GEOCODE.rateLimit searches per account a window across its clubs (else `rate_limited`), so a
 * member's token is no open proxy to the Census. Refused callers take no slot.
 */
export async function authorizeAddressSearch(ctx: Ctx, actor: Actor, clubId: string) {
  await authorizeClub(ctx, actor, clubId, 'searchAddress');
  if (actor.kind !== 'user') return;
  const userKey = keyHash(actor.userId);
  const slot = await takeWindowSlot(ctx, GEOCODE.rateLimit, {
    keyFor: (start) => keys.addressSearchRate(userKey, start),
    attribute: ADDRESS_SEARCH_COUNT,
  });
  if (slot === 'limited') {
    throw new ClubDataError('rate_limited', 'too many address searches: try again later');
  }
}

/** The caller's active memberships with their clubs. */
export async function listMyClubs(
  ctx: Ctx,
  actor: Actor,
): Promise<{ club: Club; membership: Member }[]> {
  const userId = requireUser(actor);
  const items = await queryAll(ctx, {
    IndexName: GSI1,
    KeyConditionExpression: '#pk = :pk',
    ExpressionAttributeNames: { '#pk': ATTR.GPK },
    ExpressionAttributeValues: { ':pk': gsi1Keys.userPartition(userId) },
  });
  const now = ctx.now();
  const memberships = items
    .map((i) => fromItem(MemberSchema, i))
    .filter((m) => isActiveMembership(m, now));
  const clubs = await Promise.all(
    memberships.map(async (membership) => {
      const item = await get(ctx, keys.club(membership.clubId));
      return item && { club: await clubView(ctx, membership.clubId, item), membership };
    }),
  );
  return clubs.filter((c) => c !== undefined);
}

export async function updateClub(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  patch: ClubUpdate,
): Promise<Club> {
  const access = await authorizeClub(ctx, actor, clubId, 'updateClub');
  const { boundary, ...fields } = validate(ClubUpdateSchema, patch);
  if (fields.locationPolicy !== undefined) authorize(access, 'setLocationPolicy');
  // The name before: a rename reaches the properties still named after the club.
  const before =
    boundary || fields.name !== undefined
      ? await getEntity(ctx, ClubSchema, keys.club(clubId))
      : undefined;
  if (boundary) {
    // The line is judged first: a refused one leaves the name and the rest unchanged.
    if (!before) throw notFound();
    await checkOldAppLine(ctx, actor, clubId, { name: fields.name ?? before.name }, boundary);
  }
  const guard = fields.locationPolicy === 'zone' ? await readyForZoneOnly(ctx, clubId) : undefined;
  const set = setFields(fields, ctx.nowIso());
  let item;
  try {
    item = await update(ctx, keys.club(clubId), set.expression, {
      names: { ...set.names, ...guard?.names },
      values: { ...set.values, ...guard?.values },
      condition: guard ? `${EXISTS} AND ${guard.condition}` : EXISTS,
    });
  } catch (e) {
    if (!(e instanceof ConditionFailed)) throw e;
    if (!guard || !(await get(ctx, keys.club(clubId)))) throw notFound();
    // Someone whose app is behind joined since the roster was read: say who it waits for now.
    await readyForZoneOnly(ctx, clubId);
    throw new ClubDataError('changed', 'the roster changed; retry');
  }
  if (boundary) {
    await saveOldAppLine(ctx, actor, clubId, fromItem(ClubSchema, item), boundary);
    item = await get(ctx, keys.club(clubId));
    if (!item) throw notFound();
  }
  if (before && fields.name !== undefined) {
    await renamePropertiesWithClub(ctx, actor, clubId, before.name, fields.name);
  }
  return clubView(ctx, clubId, item);
}

/**
 * The club's properties still named after it take its new name (propertiesRenamedWithClub). Best
 * effort: the club's rename stands even when a property's is refused (a closed plan, or the name
 * taken by another property), and that property keeps its name.
 */
async function renamePropertiesWithClub(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  before: string,
  after: string,
): Promise<void> {
  if (before === after) return;
  const renames = propertiesRenamedWithClub(
    await listProperties(ctx, actor, clubId),
    before,
    after,
  );
  for (const { id, name } of renames) {
    try {
      await updateProperty(ctx, actor, clubId, id, { name });
    } catch (e) {
      if (!(e instanceof ClubDataError)) throw e;
    }
  }
}

/**
 * Zone only is offered once every active member's app knows the policy (owner question 5): an
 * older app would keep sharing exact locations. Refused in the rule's words, by count. Returns
 * the condition the switch lands on: the club's count of behind admissions (seats.ts
 * BEHIND_ADMITS), read before the roster, still the same, so no one behind joined in between.
 */
async function readyForZoneOnly(ctx: Ctx, clubId: string): Promise<Write> {
  const club = await get(ctx, keys.club(clubId));
  if (!club) throw notFound();
  const admits = club[BEHIND_ADMITS];
  const items = await queryClubCollection(ctx, clubId, 'member');
  const now = ctx.now();
  const active = items
    .map((i) => fromItem(MemberSchema, i))
    .filter((m) => isActiveMembership(m, now));
  const behind = membersBehindForZoneOnly(active);
  if (behind.length > 0) throw new ClubDataError('conflict', zoneOnlyWaitsFor(behind.length));
  return admits === undefined
    ? { condition: 'attribute_not_exists(#admits)', names: { '#admits': BEHIND_ADMITS } }
    : {
        condition: '#admits = :admits',
        names: { '#admits': BEHIND_ADMITS },
        values: { ':admits': admits },
      };
}

/**
 * Every item a club owns: its partition (members, places, harvests, packs, counters, …) and its
 * invites, with the club item's own key last; and its billing items, which live outside the club
 * partition. Undefined when there is no such club.
 */
async function clubItemKeys(
  ctx: Ctx,
  clubId: string,
): Promise<{ owned: Key[]; billing: Key[] } | undefined> {
  const partition = await queryAll(ctx, {
    KeyConditionExpression: '#pk = :pk',
    ExpressionAttributeNames: { '#pk': ATTR.PK },
    ExpressionAttributeValues: { ':pk': keys.clubPartition(clubId)[ATTR.PK] },
  });
  const clubSk = keys.club(clubId)[ATTR.SK];
  if (!partition.some((i) => i[ATTR.SK] === clubSk)) return undefined;
  const invites = await queryAll(ctx, {
    IndexName: GSI1,
    KeyConditionExpression: '#pk = :pk',
    ExpressionAttributeNames: { '#pk': ATTR.GPK },
    ExpressionAttributeValues: { ':pk': gsi1Keys.clubInvitesPartition(clubId) },
  });
  const subscription = await getEntity(ctx, ClubBillingSchema, keys.subscription(clubId));
  const billing = subscription
    ? [
        keys.subscription(clubId),
        ...knownSubscriptionIds(subscription).map((id) => keys.stripeSubscription(id)),
      ]
    : [];
  const owned = [...invites, ...partition]
    .map((i): Key => ({ [ATTR.PK]: String(i[ATTR.PK]), [ATTR.SK]: String(i[ATTR.SK]) }))
    // The club item last: a delete that fails on its way leaves the club to delete again.
    .sort((a, b) => Number(a[ATTR.SK] === clubSk) - Number(b[ATTR.SK] === clubSk));
  return { owned, billing };
}

/**
 * Deletes the club and everything it owns (members, places, invites, pack files, …): Delete club.
 *
 * - The service (provisioning, tests): in batches, its billing records too.
 * - One of its admins (DELETE /clubs/{id}): refused with `plan_active` while its plan still bills
 *   (planKeepsClub: canceled on Billing first; Stripe is never canceled here); then item by item,
 *   as deleteClubItems, its billing records kept.
 */
export async function deleteClub(ctx: Ctx, actor: Actor, clubId: string): Promise<void> {
  if (actor.kind !== 'service') {
    await authorizeClub(ctx, actor, clubId, 'deleteClub');
    const subscription = await getEntity(ctx, SubscriptionSchema, keys.subscription(clubId));
    if (planKeepsClub(subscription)) throw new ClubDataError('plan_active', PLAN_ACTIVE_REFUSAL);
    return deleteClubItems(ctx, clubId, requireUser(actor));
  }
  authorizeService(actor, 'deleteClub');
  const found = await clubItemKeys(ctx, clubId);
  if (!found) throw notFound();
  // Its map pack files first: a delete that fails on its way leaves the club to delete again.
  await removeClubPackFiles(ctx, clubId);
  await batchDelete(ctx, [...found.owned, ...found.billing]);
  // And again: a build that settled before its pack's item went uploaded after the first
  // (mapPacks.ts settle; one that settles later removes its own).
  await removeClubPackFiles(ctx, clubId);
}

/** What Delete club's refusal says (the clients show the shared words, clubEndRefusalWords). */
export const PLAN_ACTIVE_REFUSAL = "the club's plan is still on: cancel it on Billing first";

/**
 * A club deleted by one of its own people: by an admin (deleteClub), or with the account of its
 * last member (account.ts). Item by item (the club API may delete items, never batch-write them),
 * and its billing records stay (the club API never writes billing partitions; they name no person,
 * only Stripe's ids and the plan). `userId`'s own membership goes last, so a delete that fails on
 * its way leaves them able to send it again.
 */
export async function deleteClubItems(ctx: Ctx, clubId: string, userId: string): Promise<void> {
  const found = await clubItemKeys(ctx, clubId);
  // Its club item already gone (a delete that failed after it): only the membership is left.
  if (!found) return removeIfExists(ctx, keys.inClub(clubId, 'member', userId));
  const membership = keys.inClub(clubId, 'member', userId)[ATTR.SK];
  const owned = found.owned.filter((k) => k[ATTR.SK] !== membership);
  await removeClubPackFiles(ctx, clubId);
  for (const key of owned) await removeIfExists(ctx, key);
  await removeClubPackFiles(ctx, clubId);
  await removeIfExists(ctx, keys.inClub(clubId, 'member', userId));
}

/**
 * Bulk delete for a whole club (BatchWriteItem has no conditions; the club's
 * existence is checked above and nothing else may write a deleted club's items).
 */
async function batchDelete(ctx: Ctx, all: Key[]) {
  for (let i = 0; i < all.length; i += 25) {
    let pending: Record<string, unknown>[] = all
      .slice(i, i + 25)
      .map((Key) => ({ DeleteRequest: { Key } }));
    for (let attempt = 0; pending.length > 0; attempt++) {
      const out = await ctx.doc.send(
        new BatchWriteCommand({ RequestItems: { [ctx.table]: pending } }),
      );
      pending = out.UnprocessedItems?.[ctx.table] ?? [];
      if (pending.length > 0) await new Promise((r) => setTimeout(r, 25 * 2 ** attempt));
    }
  }
}

// Club secret (radio key) --------------------------------------------------------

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
