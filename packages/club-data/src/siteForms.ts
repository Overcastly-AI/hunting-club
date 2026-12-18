/**
 * The public site's forms (launch order B1) in the shared club table: the beta list, contact
 * messages, and the sends counted per caller for the rate limit. Not club data: no actor and no
 * club, and items only under SITE_FORM_PREFIXES (the site-forms Lambda's IAM allows nothing
 * else). Item and query access only: PutItem and Query, never a Scan.
 *
 * Email addresses are hashed into keys (SHA-256): a repeat sign-up lands on the same item. A
 * caller's IP is never stored at all, only its rate-limit key (rateKey.ts: an HMAC under a salt
 * deleted after its day) on items that expire with the rate window.
 */
import { createHash } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import {
  CONTACT_MESSAGE_RETENTION_MS,
  type ContactMessage,
  type FORM_SOURCE_FIELD,
  type HONEYPOT_FIELD,
  type WaitlistSignup,
} from '@huntclub/shared/siteForms';
import {
  type ClubDataOptions,
  ConditionFailed,
  createCtx,
  type Ctx,
  DOCUMENT_CLIENT_OPTIONS,
  NOT_EXISTS,
  put,
} from './db';
import { ATTR, epochSeconds, gsi1Keys, keys } from './items';
import { createRateKeyer } from './rateKey';
import { TTL_ATTRIBUTE } from './table';

/**
 * Lower-case hex SHA-256: the key of a normalized email address, or of a user id in a log line.
 * Never for an IP address (too few values: reversible); rate limits use rateKey.ts.
 */
export const keyHash = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * What is stored for a sign-up: the validated fields, without the honeypot or the page it was
 * sent from (that is only counted: club-data siteAnalytics.ts).
 */
export type WaitlistEntry = Omit<WaitlistSignup, typeof HONEYPOT_FIELD | typeof FORM_SOURCE_FIELD>;
export type ContactEntry = Omit<ContactMessage, typeof HONEYPOT_FIELD>;

export interface SiteFormStore {
  /** Adds the address to the beta list; `exists` when it is already there (nothing changes). */
  addWaitlistSignup(entry: WaitlistEntry): Promise<'added' | 'exists'>;
  addContactMessage(entry: ContactEntry): Promise<void>;
  /** Sends from this caller since `since`, counted up to `max` (enough to decide the limit). */
  countSends(caller: string, since: Date, max: number): Promise<number>;
  /** Records one send from this caller, kept until `expiresAt` (DynamoDB TTL deletes it). */
  recordSend(caller: string, expiresAt: Date): Promise<void>;
}

/** The beta list sign-up, keyed by its address's hash: `exists` when it is already there. */
async function addWaitlistSignup(ctx: Ctx, entry: WaitlistEntry): Promise<'added' | 'exists'> {
  const createdAt = ctx.nowIso();
  const emailHash = keyHash(entry.email);
  try {
    await put(
      ctx,
      {
        ...keys.waitlistSignup(emailHash),
        ...gsi1Keys.siteFormEntry('waitlist', createdAt, emailHash),
        ...entry,
        createdAt,
      },
      { condition: NOT_EXISTS },
    );
    return 'added';
  } catch (error) {
    if (error instanceof ConditionFailed) return 'exists';
    throw error;
  }
}

/** A contact message, under a new id, deleted by TTL CONTACT_MESSAGE_RETENTION_MS after it came. */
async function addContactMessage(ctx: Ctx, entry: ContactEntry): Promise<void> {
  const now = ctx.now();
  const createdAt = now.toISOString();
  const id = ctx.newId();
  await put(
    ctx,
    {
      ...keys.contactMessage(id),
      ...gsi1Keys.siteFormEntry('contact', createdAt, id),
      ...entry,
      createdAt,
      [TTL_ATTRIBUTE]: epochSeconds(new Date(now.getTime() + CONTACT_MESSAGE_RETENTION_MS)),
    },
    { condition: NOT_EXISTS },
  );
}

export function createSiteFormStore(
  options: Pick<ClubDataOptions, 'client' | 'tableName' | 'now' | 'newId' | 'newRateSalt'>,
): SiteFormStore {
  const ctx = createCtx(options);
  const rateKey = createRateKeyer(ctx, options.newRateSalt);
  return {
    addWaitlistSignup: (entry) => addWaitlistSignup(ctx, entry),
    addContactMessage: (entry) => addContactMessage(ctx, entry),

    async countSends(caller, since, max) {
      const out = await ctx.doc.send(
        new QueryCommand({
          TableName: ctx.table,
          KeyConditionExpression: '#pk = :pk AND #sk > :since',
          ExpressionAttributeNames: { '#pk': ATTR.PK, '#sk': ATTR.SK },
          ExpressionAttributeValues: {
            ':pk': keys.formSendsPartition(await rateKey(caller)),
            ':since': `SEND#${since.toISOString()}`,
          },
          Select: 'COUNT',
          Limit: max,
        }),
      );
      return out.Count ?? 0;
    },

    async recordSend(caller, expiresAt) {
      await put(
        ctx,
        {
          ...keys.formSend(await rateKey(caller), ctx.nowIso(), ctx.newId()),
          [TTL_ATTRIBUTE]: epochSeconds(expiresAt),
        },
        { condition: NOT_EXISTS },
      );
    },
  };
}

/** Production: the store on the real table, with the default AWS credentials. */
export function siteFormStoreForTable(tableName: string): SiteFormStore {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), DOCUMENT_CLIENT_OPTIONS);
  return createSiteFormStore({ client, tableName });
}
