/**
 * The public site's forms (launch order B1) in the shared club table: the beta list, contact
 * messages, and the sends counted per caller for the rate limit. Not club data: no actor and no
 * club, and items only under SITE_FORM_PREFIXES (the site-forms Lambda's IAM allows nothing
 * else). Item and query access only: PutItem and Query, never a Scan.
 *
 * Addresses are hashed into keys (SHA-256): a repeat sign-up lands on the same item, and a
 * caller's IP is never stored at all, only its hash on items that expire with the rate window.
 */
import { createHash } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { ContactMessage, HONEYPOT_FIELD, WaitlistSignup } from '@huntclub/shared/siteForms';
import {
  type ClubDataOptions,
  ConditionFailed,
  createCtx,
  DOCUMENT_CLIENT_OPTIONS,
  NOT_EXISTS,
  put,
} from './db';
import { ATTR, epochSeconds, gsi1Keys, keys } from './items';
import { TTL_ATTRIBUTE } from './table';

/** Lower-case hex SHA-256: the key of an address (an email, normalized; a caller's IP). */
export const keyHash = (value: string) => createHash('sha256').update(value).digest('hex');

/** What is stored for a sign-up: the validated fields, without the honeypot. */
export type WaitlistEntry = Omit<WaitlistSignup, typeof HONEYPOT_FIELD>;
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

export function createSiteFormStore(
  options: Pick<ClubDataOptions, 'client' | 'tableName' | 'now' | 'newId'>,
): SiteFormStore {
  const ctx = createCtx(options);
  return {
    async addWaitlistSignup(entry) {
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
    },

    async addContactMessage(entry) {
      const createdAt = ctx.nowIso();
      const id = ctx.newId();
      await put(
        ctx,
        {
          ...keys.contactMessage(id),
          ...gsi1Keys.siteFormEntry('contact', createdAt, id),
          ...entry,
          createdAt,
        },
        { condition: NOT_EXISTS },
      );
    },

    async countSends(caller, since, max) {
      const out = await ctx.doc.send(
        new QueryCommand({
          TableName: ctx.table,
          KeyConditionExpression: '#pk = :pk AND #sk > :since',
          ExpressionAttributeNames: { '#pk': ATTR.PK, '#sk': ATTR.SK },
          ExpressionAttributeValues: {
            ':pk': keys.formSendsPartition(keyHash(caller)),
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
          ...keys.formSend(keyHash(caller), ctx.nowIso(), ctx.newId()),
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
