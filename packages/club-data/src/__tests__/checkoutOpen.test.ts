// One open Checkout per club (web admin audit 2026-12-14), on the in-memory table: the claim's
// conditional write, its refusals and its release. checkoutOpen.db.test.ts runs the same rules on
// DynamoDB Local.
import { CHECKOUT_OPEN_MINUTES } from '@huntclub/shared';
import { userActor } from '../actor';
import { keys } from '../items';
import { checkoutStartedAt, claimCheckout, releaseCheckout } from '../repository/checkout';
import { expectCode } from '../testing/world';
import { CLUB, OTHER, USER, setup, storeClub, storeMember } from './productEventsSetup';

const OPEN_MS = CHECKOUT_OPEN_MINUTES * 60_000;

function club() {
  const world = setup();
  storeClub(world.table, USER);
  storeMember(world.table, USER, { role: 'admin' });
  const admin = userActor(USER);
  return {
    ...world,
    claim: () => claimCheckout(world.ctx, admin, CLUB),
    release: (at: string) => releaseCheckout(world.ctx, admin, CLUB, at),
    startedAt: () => checkoutStartedAt(world.ctx, admin, CLUB),
  };
}

describe('claimCheckout', () => {
  it('marks the start, refuses another while open, then allows one once it has closed', async () => {
    const w = club();
    expect(await w.startedAt()).toBeUndefined();
    const at = await w.claim();
    expect(at).toBe(new Date(w.clock.at).toISOString());
    expect(await w.startedAt()).toBe(at);
    await expectCode(w.claim(), 'checkout_open');
    w.clock.at += OPEN_MS;
    await expect(w.claim()).resolves.toBe(new Date(w.clock.at).toISOString());
  });

  it('a club that is gone: not_found, never checkout_open', async () => {
    const w = club();
    w.table.items.delete(`${keys.club(CLUB).PK}|${keys.club(CLUB).SK}`);
    await expectCode(w.claim(), 'not_found');
    await expectCode(w.startedAt(), 'not_found');
  });

  it('only admins start one or ask', async () => {
    const w = club();
    storeMember(w.table, OTHER);
    await expectCode(claimCheckout(w.ctx, userActor(OTHER), CLUB), 'forbidden');
    await expectCode(checkoutStartedAt(w.ctx, userActor(OTHER), CLUB), 'forbidden');
  });

  it('a table error is passed on, not read as an open Checkout', async () => {
    const w = club();
    const error = new Error('throttled');
    w.table.failNext(error, 1, 'update');
    await expect(w.claim()).rejects.toBe(error);
  });
});

describe('releaseCheckout', () => {
  it('takes back its own claim, so the club may start another at once', async () => {
    const w = club();
    await w.release(await w.claim());
    expect(await w.startedAt()).toBeUndefined();
    await expect(w.claim()).resolves.toBeTruthy();
  });

  it('leaves a newer claim alone', async () => {
    const w = club();
    const old = await w.claim();
    w.clock.at += OPEN_MS;
    const newer = await w.claim();
    await w.release(old);
    expect(await w.startedAt()).toBe(newer);
  });
});
