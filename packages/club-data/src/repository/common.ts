import { type Member, MemberSchema } from '@huntclub/shared';
import type { z } from 'zod';
import type { Actor } from '../actor';
import { type Access, authorize, type ResourcelessPolicy } from '../authz';
import { type Ctx, get, type Item, queryAll } from '../db';
import { ClubDataError } from '../errors';
import { ATTR, CLUB_COLLECTIONS, type ClubCollection, keys, readExpiry } from '../items';

/**
 * Why an input was refused, in words that never repeat what was sent: a shared rule's own words
 * (custom issues, written for people: the editors show them), else zod's, after the field they
 * are about. An unknown field is named only by where it is, never by its (sent) name.
 */
export function invalidMessage(issue: z.core.$ZodIssue | undefined): string {
  if (!issue) return 'invalid';
  if (issue.code === 'custom') return issue.message;
  const field = issue.path.map(String).join('.');
  const message = issue.code === 'unrecognized_keys' ? 'unknown field' : issue.message;
  return field ? `${field}: ${message}` : message;
}

/**
 * Validates client or service input with its shared schema; failures become `invalid`
 * (invalidMessage). The one check for club-data's inputs and the club API's request bodies.
 */
export function validate<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new ClubDataError('invalid', invalidMessage(result.error.issues[0]));
  return result.data;
}

/**
 * Item → entity. Parsing drops the key, index, TTL and counter attributes (zod
 * objects strip unknown keys) and catches corrupt items early.
 */
export const fromItem = <S extends z.ZodType>(schema: S, item: Item): z.output<S> =>
  schema.parse(readExpiry(item));

export async function getEntity<S extends z.ZodType>(
  ctx: Ctx,
  schema: S,
  key: Record<string, string>,
): Promise<z.output<S> | undefined> {
  const item = await get(ctx, key);
  return item && fromItem(schema, item);
}

/** Every item of one collection in a club's partition (its members, harvests, …). */
export function clubCollectionItems(
  ctx: Ctx,
  clubId: string,
  collection: ClubCollection,
): Promise<Item[]> {
  return queryAll(ctx, {
    KeyConditionExpression: '#pk = :pk AND begins_with(#sk, :prefix)',
    ExpressionAttributeNames: { '#pk': ATTR.PK, '#sk': ATTR.SK },
    ExpressionAttributeValues: {
      ':pk': keys.clubPartition(clubId)[ATTR.PK],
      ':prefix': CLUB_COLLECTIONS[collection],
    },
  });
}

export async function getMember(
  ctx: Ctx,
  clubId: string,
  userId: string,
): Promise<Member | undefined> {
  return getEntity(ctx, MemberSchema, keys.inClub(clubId, 'member', userId));
}

/** Resolves the caller's membership of the club (users only). */
export async function accessTo(ctx: Ctx, actor: Actor, clubId: string): Promise<Access> {
  const membership = actor.kind === 'user' ? await getMember(ctx, clubId, actor.userId) : undefined;
  return { actor, membership, now: ctx.now() };
}

/** accessTo + authorize for policies that take no resource. */
export async function authorizeClub(
  ctx: Ctx,
  actor: Actor,
  clubId: string,
  policy: ResourcelessPolicy,
): Promise<Access> {
  const access = await accessTo(ctx, actor, clubId);
  authorize(access, policy);
  return access;
}
/** Service-only operations that aren't scoped to one club's membership. */
export function authorizeService(actor: Actor, policy: ResourcelessPolicy) {
  authorize({ actor, membership: undefined, now: new Date() }, policy);
}

export const notFound = () => new ClubDataError('not_found');
