// The rate-limit key (rateKey.ts) on an in-memory table: an HMAC of the caller's IP under the
// day's salt, so the same IP keys differently each UTC day and never as its plain hash.
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { type DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { createHmac } from 'node:crypto';
import { createCtx } from '../db';
import { createRateKeyer, RATE_SALT_ATTRIBUTE } from '../rateKey';
import { keyHash } from '../siteForms';

const IP = '203.0.113.9';

/** A table as a Map (GetItem, and PutItem with attribute_not_exists), counting calls. */
function memoryTable() {
  const items = new Map<string, Record<string, unknown>>();
  const calls = { get: 0, put: 0 };
  const id = (key: Record<string, unknown>) => `${String(key.PK)}|${String(key.SK)}`;
  const client = {
    send: async (command: unknown) => {
      if (command instanceof GetCommand) {
        calls.get += 1;
        return { Item: items.get(id(command.input.Key!)) };
      }
      if (command instanceof PutCommand) {
        calls.put += 1;
        const item = command.input.Item!;
        if (items.has(id(item))) {
          throw new ConditionalCheckFailedException({ message: 'exists', $metadata: {} });
        }
        items.set(id(item), item);
        return {};
      }
      throw new Error('unexpected command');
    },
  } as unknown as DynamoDBDocumentClient;
  return { client, items, calls };
}

function keyer(clock: { at: number }, table = memoryTable(), salts?: () => Uint8Array) {
  const ctx = createCtx({ client: table.client, tableName: 't', now: () => new Date(clock.at) });
  return { key: createRateKeyer(ctx, salts), table };
}

describe('rate-limit key', () => {
  it('is an HMAC of the IP under the stored day salt, never the plain hash', async () => {
    const clock = { at: Date.parse('2026-12-12T10:00:00.000Z') };
    const { key, table } = keyer(clock);
    const k = await key(IP);
    const salt = table.items.get('RATE_SALT#2026-12-12|SALT')![RATE_SALT_ATTRIBUTE] as string;
    expect(Buffer.from(salt, 'base64')).toHaveLength(32);
    expect(k).toBe(createHmac('sha256', Buffer.from(salt, 'base64')).update(IP).digest('hex'));
    expect(k).not.toBe(keyHash(IP));
    expect(k).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gives the same IP the same key all day, reading the salt once per container', async () => {
    const clock = { at: Date.parse('2026-12-12T00:00:00.000Z') };
    const { key, table } = keyer(clock);
    const first = await key(IP);
    clock.at = Date.parse('2026-12-12T23:59:59.000Z');
    expect(await key(IP)).toBe(first);
    expect(await key('198.51.100.7')).not.toBe(first);
    expect(table.calls).toEqual({ get: 2, put: 1 });
  });

  it('gives the same IP a different key on a different UTC day', async () => {
    const clock = { at: Date.parse('2026-12-12T23:30:00.000Z') };
    const { key } = keyer(clock);
    const today = await key(IP);
    clock.at = Date.parse('2026-12-13T00:30:00.000Z');
    const tomorrow = await key(IP);
    expect(tomorrow).not.toBe(today);
  });

  it('agrees across containers: the second uses the salt the first made', async () => {
    const clock = { at: Date.parse('2026-12-12T10:00:00.000Z') };
    const table = memoryTable();
    const a = keyer(clock, table, () => new Uint8Array(32).fill(1));
    const b = keyer(clock, table, () => new Uint8Array(32).fill(2));
    expect(await b.key(IP)).toBe(await a.key(IP));
  });

  it('never logs the IP or the salt', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { key } = keyer({ at: Date.now() });
    await key(IP);
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });
});
