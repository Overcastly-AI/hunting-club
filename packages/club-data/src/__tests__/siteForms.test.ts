import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import {
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { createHmac } from 'node:crypto';
import { CONTACT_MESSAGE_RETENTION_DAYS } from '@huntclub/shared/siteForms';
import { RATE_SALT_ATTRIBUTE } from '../rateKey';
import { createSiteFormStore, keyHash } from '../siteForms';
import { SITE_FORM_PREFIXES, TTL_ATTRIBUTE } from '../table';

const NOW = new Date('2026-12-11T15:00:00.000Z');

/** A document client that records each command and answers from `reply`. */
function fakeClient(reply: (command: unknown) => unknown = () => ({})) {
  const sent: unknown[] = [];
  const client = {
    send: async (command: unknown) => {
      sent.push(command);
      const out = reply(command);
      if (out instanceof Error) throw out;
      return out;
    },
  } as unknown as DynamoDBDocumentClient;
  const store = createSiteFormStore({
    client,
    tableName: 'table',
    now: () => NOW,
    newId: () => 'id-1',
  });
  return { store, sent };
}

const putItem = (command: unknown) => (command as PutCommand).input.Item!;

describe('site form store', () => {
  it('keys a sign-up by the hash of the normalized address, only if new, listed by date', async () => {
    const { store, sent } = fakeClient();
    const entry = { email: 'jo@example.com', role: 'hunter' as const, consent: true as const };
    expect(await store.addWaitlistSignup(entry)).toBe('added');
    const command = sent[0] as PutCommand;
    expect(command).toBeInstanceOf(PutCommand);
    expect(command.input.ConditionExpression).toBe('attribute_not_exists(PK)');
    const hash = keyHash('jo@example.com');
    expect(putItem(command)).toEqual({
      PK: `${SITE_FORM_PREFIXES.waitlist}${hash}`,
      SK: 'WAITLIST',
      GSI1PK: 'SITE_FORMS#WAITLIST',
      GSI1SK: `${NOW.toISOString()}#${hash}`,
      email: 'jo@example.com',
      role: 'hunter',
      consent: true,
      createdAt: NOW.toISOString(),
    });
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('answers `exists` for an address already on the list, changing nothing', async () => {
    const { store } = fakeClient(
      () => new ConditionalCheckFailedException({ message: 'exists', $metadata: {} }),
    );
    expect(await store.addWaitlistSignup({ email: 'jo@example.com', consent: true })).toBe(
      'exists',
    );
  });

  it('passes on any other failure', async () => {
    const { store } = fakeClient(() => new Error('throttled'));
    await expect(
      store.addWaitlistSignup({ email: 'jo@example.com', consent: true }),
    ).rejects.toThrow('throttled');
  });
});

describe('site form store', () => {
  it('stores a contact message under its own id, expiring CONTACT_MESSAGE_RETENTION_DAYS after it came', async () => {
    const { store, sent } = fakeClient();
    await store.addContactMessage({ name: 'Sam', email: 'sam@example.com', message: 'Hi' });
    const expiresAt = new Date(NOW);
    expiresAt.setUTCDate(expiresAt.getUTCDate() + CONTACT_MESSAGE_RETENTION_DAYS);
    expect(putItem(sent[0])).toMatchObject({
      PK: `${SITE_FORM_PREFIXES.contact}id-1`,
      SK: 'CONTACT',
      GSI1PK: 'SITE_FORMS#CONTACT',
      createdAt: NOW.toISOString(),
      [TTL_ATTRIBUTE]: expiresAt.getTime() / 1000,
    });
  });

  it("counts and records sends per caller by its rate-limit key (the day's HMAC), never the address, expiring with the window", async () => {
    const SALT = Buffer.alloc(32, 7);
    const { store, sent } = fakeClient((c) =>
      c instanceof QueryCommand
        ? { Count: 3 }
        : c instanceof GetCommand
          ? { Item: { [RATE_SALT_ATTRIBUTE]: SALT.toString('base64') } }
          : {},
    );
    const callerKey = createHmac('sha256', SALT).update('203.0.113.9').digest('hex');
    const since = new Date(NOW.getTime() - 3_600_000);
    expect(await store.countSends('203.0.113.9', since, 5)).toBe(3);
    const query = sent.find((c): c is QueryCommand => c instanceof QueryCommand)!.input;
    expect(query.Select).toBe('COUNT');
    expect(query.Limit).toBe(5);
    expect(query.ExpressionAttributeValues).toEqual({
      ':pk': `${SITE_FORM_PREFIXES.send}${callerKey}`,
      ':since': `SEND#${since.toISOString()}`,
    });

    const expires = new Date(NOW.getTime() + 3_600_000);
    await store.recordSend('203.0.113.9', expires);
    const item = putItem(sent.find((c) => c instanceof PutCommand));
    expect(item.PK).toBe(`${SITE_FORM_PREFIXES.send}${callerKey}`);
    expect(item.PK).not.toContain(keyHash('203.0.113.9'));
    expect(item.SK).toBe(`SEND#${NOW.toISOString()}#id-1`);
    expect(item[TTL_ATTRIBUTE]).toBe(expires.getTime() / 1000);
    // The day's salt is read once for both, and neither the address nor the salt is ever sent.
    expect(sent.filter((c) => c instanceof GetCommand)).toHaveLength(1);
    expect(JSON.stringify(sent)).not.toContain('203.0.113.9');
  });
});
