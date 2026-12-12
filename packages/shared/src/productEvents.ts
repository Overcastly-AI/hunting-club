// Product events (product order items 1, 2 and 5): one structured record per account and club
// lifecycle action and one per club active day, kept server-side and first-party in the shared
// club table beside the site's visit counts (launch order B2), deleted by TTL after the same
// retention. One source for the event names, each event's allow-list of fields (its strict schema)
// and the internal-account aliases; club-data productEvents.ts writes them, nothing else does.
//
// An event never holds an email, a name, a position, a key or a token: the club's id and a keyed
// hash of the account's id (userHash, HMAC-SHA256 under a key the owner keeps in SSM) only. The
// app never sends any of this: free users never call our backend.
import { z } from 'zod';
import { InviteRoleSchema } from './enumSchemas';
import { idSchema, timestampSchema } from './fields';
import { SITE_ANALYTICS_RETENTION_MS } from './siteAnalytics';

/** How long an event is kept: the site's visit-count retention (one analytics retention). */
export const PRODUCT_EVENT_RETENTION_MS = SITE_ANALYTICS_RETENTION_MS;

/** A userHash: HMAC-SHA256 of the account's Cognito sub, lower-case hex. */
export const USER_HASH_PATTERN = /^[0-9a-f]{64}$/;

/** Fields on every event. `livemode` only where the club has a Stripe subscription. */
const COMMON = {
  ts: timestampSchema,
  userHash: z.string().regex(USER_HASH_PATTERN),
  /** An internal or test account or club (left out of metrics): isInternal... in club-data. */
  internal: z.boolean(),
  /** Stripe's livemode of the club's subscription: false in test mode. */
  livemode: z.boolean().optional(),
};

/** A club's event: the common fields, its club, its name and its own allow-listed extras. */
const clubEvent = <const E extends string, S extends z.ZodRawShape>(event: E, extras: S) =>
  z.strictObject({ ...COMMON, clubId: idSchema, event: z.literal(event), ...extras });

/**
 * Every event and its allow-list: a strict schema refuses any other field, so an email, a name or
 * a position can never be stored with one.
 */
export const PRODUCT_EVENT_SCHEMAS = {
  /** The account's first authenticated club API request (dated when Cognito made the account). */
  account_created: z.strictObject({ ...COMMON, event: z.literal('account_created') }),
  club_created: clubEvent('club_created', {}),
  /** The club's first property line only. */
  property_saved: clubEvent('property_saved', {}),
  /** The club's first stand only. */
  stand_created: clubEvent('stand_created', {}),
  invite_created: clubEvent('invite_created', { role: InviteRoleSchema }),
  member_joined: clubEvent('member_joined', { via: z.literal('invite'), role: InviteRoleSchema }),
  /** An admin took someone off the roster, or a member left (self). */
  member_removed: clubEvent('member_removed', { by: z.enum(['admin', 'self']) }),
  map_pack_built: clubEvent('map_pack_built', { sizeBytes: z.number().int().min(0) }),
  /** At most once per account, club and UTC day: any authenticated request about the club. */
  club_active_day: clubEvent('club_active_day', {}),
};

export type ProductEventName = keyof typeof PRODUCT_EVENT_SCHEMAS;
export const PRODUCT_EVENT_NAMES = Object.keys(PRODUCT_EVENT_SCHEMAS) as ProductEventName[];
export type ProductEvent<E extends ProductEventName = ProductEventName> = z.infer<
  (typeof PRODUCT_EVENT_SCHEMAS)[E]
>;

/** The fields every event carries (`clubId` on every club event). */
export const PRODUCT_EVENT_COMMON_FIELDS = [...Object.keys(COMMON), 'event', 'clubId'] as const;
type CommonField = (typeof PRODUCT_EVENT_COMMON_FIELDS)[number];

/** What an emitter adds to the common fields: the event's own allow-listed extras. */
export type ProductEventExtras<E extends ProductEventName> = Omit<ProductEvent<E>, CommonField>;

/** Every field an event may carry: its allow-list. */
export const productEventFields = (event: ProductEventName): string[] =>
  Object.keys(PRODUCT_EVENT_SCHEMAS[event].shape);

/**
 * The plus-address tags of the team's test accounts (`name+uitest@…`, `name+huntclubuat@…`). They
 * name no person; the owner's own addresses and subs stay out of the repo, in the internal-accounts
 * SSM parameter.
 */
export const INTERNAL_EMAIL_TAGS = ['uitest', 'huntclubuat'] as const;

/**
 * True for an internal account's email: listed (any case), or a plus address whose tag starts
 * with one of INTERNAL_EMAIL_TAGS (`+uitest`, `+uitest2`).
 */
export function isInternalEmail(email: string, listed: ReadonlySet<string>): boolean {
  const address = email.trim().toLowerCase();
  if ([...listed].some((entry) => entry.toLowerCase() === address)) return true;
  const tags = address.replace(/@.*$/, '').split('+').slice(1);
  return tags.some((tag) => INTERNAL_EMAIL_TAGS.some((internal) => tag.startsWith(internal)));
}
