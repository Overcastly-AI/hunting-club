// The club table's key schema: the single source for infra (IAM, Lambda env) and the
// club API. The live table `hunt-club-mesh-dev` is owned by the CloudFormation stack
// HuntClubMeshDataDev (built outside this repo); key names are immutable there, so these
// strings must match it exactly. The club data layer builds its item types on these.

/** Primary key attributes (both strings). */
export const TABLE_KEYS = {
  partitionKey: 'PK',
  sortKey: 'SK',
} as const;

/** Global secondary indexes (projection ALL, string keys). */
export const GSIS = {
  /** Generic inverted / lookup index (e.g. a user's memberships across clubs). */
  gsi1: { indexName: 'GSI1', partitionKey: 'GSI1PK', sortKey: 'GSI1SK' },
} as const;

/** Epoch-seconds attribute DynamoDB TTL uses to delete expired items (invites, guest passes). */
export const TTL_ATTRIBUTE = 'expiresAt';

/**
 * Partition-key prefix of a club's own items (the club, its roster, places, packs...). The
 * comp-plans Lambda may only read the club item there (its name, that it exists).
 */
export const CLUB_PARTITION_PREFIX = 'CLUB#';

/**
 * Partition-key prefixes that IAM policies match on. Billing items live in their own
 * partitions so the Stripe webhook can be limited to them with `dynamodb:LeadingKeys`.
 */
export const PARTITION_PREFIXES = {
  subscription: 'SUBSCRIPTION#',
  stripeEvent: 'STRIPE_EVENT#',
} as const;

/**
 * Partition-key prefixes of the public site's forms (launch order B1): the beta list (one item per
 * address, keyed by its hash), contact messages, and the sends counted per caller for the rate
 * limit (expiring). The site-forms Lambda's IAM policy is limited to them with
 * `dynamodb:LeadingKeys`; nothing else in the table is theirs.
 */
export const SITE_FORM_PREFIXES = {
  waitlist: 'WAITLIST#',
  contact: 'CONTACT#',
  send: 'FORM_SEND#',
} as const;

/**
 * Partition-key prefixes of the public site's visit counts (launch order B2): one partition per
 * UTC day holding a counter per page and per linking site, and each caller's hourly page-view
 * count for the rate limit (keyed by its IP's hash; expiring). The site-forms Lambda may only
 * add to these (UpdateItem, `dynamodb:LeadingKeys`); the club API reads the days for operators.
 */
export const SITE_ANALYTICS_PREFIXES = {
  day: 'PAGEVIEWS#',
  rate: 'VIEW_RATE#',
} as const;

/**
 * Partition-key prefix of the daily rate-limit salt (rateKey.ts): one random key per UTC day that
 * the public Lambdas' rate limits key a caller's IP with (HMAC), deleted by TTL after the day, so
 * a stored rate-limit key can no longer be linked to an IP. Only the site-forms Lambda may read or
 * create it (GetItem, PutItem); the club API is denied it.
 */
export const RATE_SALT_PREFIXES = {
  salt: 'RATE_SALT#',
} as const;

/**
 * Partition-key prefixes of the club API's own rate limits (rateWindow.ts): a signed-in account's
 * address searches per window, keyed by a hash of its user id (keyHash), expiring with the window.
 * Only the club API writes them (UpdateItem, inside its table grant).
 */
export const CLUB_API_RATE_PREFIXES = {
  addressSearch: 'ADDRESS_SEARCH_RATE#',
} as const;

/**
 * Partition-key prefixes of the product events (product order items 1, 2 and 5; productEvents.ts):
 * one partition per UTC day holding the events of that day; each account's marker (its first
 * request was counted, and whether it is internal), keyed by its userHash; and the "first per club"
 * markers. Every item that carries a userHash is also on GSI1 under `EVENT_USER#<userHash>`, so
 * deleting an account deletes them all (one Query). All expire by TTL with the events; the club
 * API and the map-pack builder write them.
 */
export const PRODUCT_EVENT_PREFIXES = {
  day: 'EVENTS#',
  user: 'EVENT_USER#',
  once: 'EVENT_ONCE#',
} as const;

/**
 * Partition-key prefix of the metrics (product order item 6; repository/metrics.ts, written only by
 * the metrics Lambda, read by the club API for operators): the daily and weekly snapshots, one
 * partition each with an item per period; the club facts the job folds from the product events
 * (one partition, an item per club: when it was made, first set up, first active, first trialed
 * and first paid), so a run reads only the last days' events, never a year of them; and the
 * job's cursor. Each is one Query, never a Scan. Nothing here holds an account, a userHash or a
 * name.
 */
export const METRICS_PREFIX = 'METRICS#';

/** Every key attribute above is a string ('S' in DynamoDB and CDK's AttributeType). */
export const KEY_ATTRIBUTE_TYPE = 'S';

/** Every GSI projects all attributes. */
export const GSI_PROJECTION = 'ALL';
