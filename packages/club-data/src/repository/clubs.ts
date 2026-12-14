import {
  CLUBS_PER_USER_MAX,
  type Club,
  GEOCODE,
  ClubCreateRequestSchema,
  ClubSchema,
  type ClubUpdate,
  ClubUpdateSchema,
  type Member,
  MemberSchema,
  membersBehindForZoneOnly,
  propertiesRenamedWithClub,
  userIdSchema,
  zoneOnlyWaitsFor,
} from '@huntclub/shared';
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
  setFields,
  transact,
  TransactionFailed,
  update,
  type Write,
} from '../db';
import { ATTR, GSI1, gsi1Keys, keys } from '../items';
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
import { firstSecretItem } from './clubSecrets';
import { clubView } from './ground';
import { memberItem } from './members';
import { BEHIND_ADMITS, SEAT_ATTRS, initialSeats } from './seats';
import { countClubCreated } from './users';
import { checkOldAppLine, listProperties, saveOldAppLine, updateProperty } from './properties';

/** The provisioning Lambda's input: the club plus its first admin. */
export const ClubProvisionSchema = ClubCreateRequestSchema.extend({
  admin: ClubCreateRequestSchema.shape.admin.extend({ userId: userIdSchema }),
});
export type ClubProvision = z.input<typeof ClubProvisionSchema>;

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
