// The daily rate-limit salt (rateKey.ts) on DynamoDB Local: made once however many containers ask
// at the same time, reused all day, a new one each UTC day, and deleted by TTL after two days.
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { utcDay } from '@huntclub/shared/siteAnalytics';
import { createCtx } from '../db';
import { keys } from '../items';
import { createRateKeyer, RATE_SALT_ATTRIBUTE, RATE_SALT_TTL_MS } from '../rateKey';
import { TTL_ATTRIBUTE } from '../table';
import { World } from '../testing/world';

const IP = '203.0.113.9';

let w: World;
beforeEach(async () => {
  w = await World.create();
});
afterEach(() => w.destroy());

/** A container's keyer on the world's table and clock, making salts of `fill` bytes. */
const container = (fill: number) =>
  createRateKeyer(createCtx({ client: w.raw, tableName: w.tableName, now: w.clock.now }), () =>
    new Uint8Array(32).fill(fill),
  );

const saltItem = async (day: string) =>
  (await w.raw.send(new GetCommand({ TableName: w.tableName, Key: keys.rateSalt(day) }))).Item;

describe('rate-limit salt', () => {
  it('is made once when many containers ask at the same time, and they all agree', async () => {
    const keyers = Array.from({ length: 8 }, (_, i) => container(i + 1));
    const results = await Promise.all(keyers.map((key) => key(IP)));
    expect(new Set(results).size).toBe(1);
    const item = await saltItem(utcDay(w.clock.now()));
    // Whichever container won, its salt is the one every container used.
    const fill = Buffer.from(String(item![RATE_SALT_ATTRIBUTE]), 'base64')[0]!;
    expect(await container(99)(IP)).toBe(await keyers[fill - 1]!(IP));
  });

  it('is reused all day and replaced by a new one the next UTC day', async () => {
    const key = container(1);
    const first = await key(IP);
    const day = utcDay(w.clock.now());
    // A new container the same day reads the stored salt rather than making its own.
    expect(await container(2)(IP)).toBe(first);
    w.clock.advance(24 * 3_600_000);
    const next = await container(3)(IP);
    expect(next).not.toBe(first);
    expect(await key(IP)).toBe(next);
    const today = await saltItem(day);
    const tomorrow = await saltItem(utcDay(w.clock.now()));
    expect(today![RATE_SALT_ATTRIBUTE]).not.toBe(tomorrow![RATE_SALT_ATTRIBUTE]);
  });

  it('expires (DynamoDB TTL) two days after its day starts, holding only its salt', async () => {
    await container(1)(IP);
    const day = utcDay(w.clock.now());
    const item = await saltItem(day);
    expect(item![TTL_ATTRIBUTE]).toBe(
      (Date.parse(`${day}T00:00:00.000Z`) + RATE_SALT_TTL_MS) / 1000,
    );
    expect(RATE_SALT_TTL_MS).toBe(2 * 24 * 3_600_000);
    expect(Object.keys(item!).sort()).toEqual(
      ['PK', 'SK', RATE_SALT_ATTRIBUTE, TTL_ATTRIBUTE].sort(),
    );
    expect(JSON.stringify(item)).not.toContain(IP);
  });
});
