// Product events (productEvents.ts) on an in-memory table: what an event row holds, that a retried
// action adds nothing, a first-per-club event, and the internal and livemode flags.
import { PRODUCT_EVENT_RETENTION_MS, productEventFields } from '@huntclub/shared/productEvents';
import { createCtx } from '../db';
import { epochSeconds } from '../items';
import { TTL_ATTRIBUTE } from '../table';
import { memoryTable } from '../testing/memoryTable';
import {
  CLUB,
  firstStand,
  hashOf,
  invite,
  OTHER,
  rows,
  setup,
  storeClub,
  USER,
} from './productEventsSetup';

describe('emitEvent', () => {
  it('stores the allow-listed fields, a keyed hash of the account, and a 400-day expiry', async () => {
    const { ctx, table } = setup();
    await invite(ctx);
    const [row] = rows(table);
    expect(row).toMatchObject({
      PK: 'EVENTS#2026-12-12',
      SK: `invite_created#invite-1#${hashOf(USER)}`,
      GSI1PK: `EVENT_USER#${hashOf(USER)}`,
      ts: '2026-12-12T10:00:00.000Z',
      event: 'invite_created',
      clubId: CLUB,
      userHash: hashOf(USER),
      internal: false,
      role: 'member',
      [TTL_ATTRIBUTE]: epochSeconds(
        new Date(Date.parse('2026-12-12T10:00:00.000Z') + PRODUCT_EVENT_RETENTION_MS),
      ),
    });
    const stored = Object.keys(row!).filter((k) => !['PK', 'SK', 'GSI1PK', 'GSI1SK'].includes(k));
    expect(stored.sort()).toEqual(
      [
        ...productEventFields('invite_created').filter((f) => f !== 'livemode'),
        TTL_ATTRIBUTE,
      ].sort(),
    );
    expect(JSON.stringify(row)).not.toContain(USER);
  });

  it('counts a retried action once', async () => {
    const { ctx, table, onError } = setup();
    await invite(ctx);
    await invite(ctx);
    // Another container, the same action.
    await invite(setup({ table }).ctx);
    expect(rows(table)).toHaveLength(1);
    await invite(ctx, { scope: 'invite-2' });
    expect(rows(table)).toHaveLength(2);
    expect(onError).not.toHaveBeenCalled();
  });

  it('counts only the club’s first of a first-per-club event, on any day', async () => {
    const { ctx, table } = setup();
    await firstStand(ctx, '2026-12-12T10:00:00.000Z');
    await firstStand(ctx, '2026-12-20T10:00:00.000Z');
    expect(rows(table, 'stand_created')).toHaveLength(1);
    expect(table.items.has(`EVENT_ONCE#${CLUB}|stand_created`)).toBe(true);
  });
});

describe('emitEvent never fails the action', () => {
  it('records nothing for the service, without events wired, or without a key', async () => {
    const plain = memoryTable();
    await invite(createCtx({ client: plain.client, tableName: 't' }));
    const { ctx, table } = setup({ events: { userKey: () => Promise.resolve(undefined) } });
    await invite(ctx);
    await invite(setup({ table }).ctx, { userId: undefined });
    expect(plain.items.size + table.items.size).toBe(0);
  });

  it('never fails the action: a table error goes to onError', async () => {
    const { ctx, table, onError } = setup();
    table.failNext(new Error('ProvisionedThroughputExceeded'), 10);
    await expect(invite(ctx)).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith(expect.any(Error));
  });

  it('refuses a field outside the allow-list before writing', async () => {
    const { ctx, table, onError } = setup();
    const extras = { role: 'member', email: 'a@b.c' } as unknown as { role: 'member' };
    await invite(ctx, { extras });
    expect(rows(table)).toHaveLength(0);
    expect(onError).toHaveBeenCalled();
  });
});

describe('internal and livemode', () => {
  it('counts a real club and account as real, with Stripe’s live mode', async () => {
    const { ctx, table } = setup();
    storeClub(table, OTHER, true);
    await invite(ctx);
    expect(rows(table)[0]).toMatchObject({ internal: false, livemode: true });
  });

  it('marks a Stripe test-mode club internal with livemode false', async () => {
    const { ctx, table } = setup();
    storeClub(table, OTHER, false);
    await invite(ctx);
    expect(rows(table)[0]).toMatchObject({ internal: true, livemode: false });
  });

  it.each([
    ['a listed sub', { listed: [USER] }],
    ['a listed club', { listed: [CLUB] }],
    ['an operator', { operators: [USER] }],
    ['a club an operator made', { operators: [OTHER] }],
  ])('marks %s internal', async (_what, options) => {
    const { ctx, table } = setup(options);
    storeClub(table, OTHER);
    await invite(ctx);
    expect(rows(table)[0]).toMatchObject({ internal: true });
    expect(rows(table)[0]).not.toHaveProperty('livemode');
  });
});
