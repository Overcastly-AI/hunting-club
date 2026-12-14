// Web admin audit 2026-12-14: one open Checkout per club. While a Checkout the club API made is
// open (CHECKOUT_OPEN_MINUTES, Stripe's webhook not landed yet), another is refused, so a club is
// never charged twice for one plan; one Stripe never made is taken back at once.
import { CHECKOUT_OPEN_MINUTES } from '@huntclub/shared';
import { World, expectCode } from '../testing/world';

let w: World;

beforeEach(async () => {
  w = await World.seedTwoClubs();
});
afterEach(() => w.destroy());

const OAK = () => w.club('Oak Ridge');
const claim = (admin = 'ada') => w.data.claimCheckout(w.as(admin), OAK());
const startedAt = () => w.data.checkoutStartedAt(w.as('ada'), OAK());

describe('one open Checkout per club', () => {
  it('marks the start, then refuses another until it closes', async () => {
    expect(await startedAt()).toBeUndefined();
    const at = await claim();
    expect(await startedAt()).toBe(at);
    await expectCode(claim(), 'checkout_open');
    w.clock.advance(CHECKOUT_OPEN_MINUTES * 60_000);
    await expect(claim()).resolves.toBe(w.clock.now().toISOString());
  });

  it('two Checkouts at once: only one starts', async () => {
    const results = await Promise.allSettled([claim(), claim()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('takes back only its own claim: one Stripe never made frees the club at once', async () => {
    const at = await claim();
    await w.data.releaseCheckout(w.as('ada'), OAK(), at);
    expect(await startedAt()).toBeUndefined();
    await expect(claim()).resolves.toBeTruthy();
  });

  it("leaves a newer claim alone, and never changes the club's details", async () => {
    const before = await w.data.getClub(w.as('ada'), OAK());
    const old = await claim();
    w.clock.advance(CHECKOUT_OPEN_MINUTES * 60_000);
    const newer = await claim();
    await w.data.releaseCheckout(w.as('ada'), OAK(), old);
    expect(await startedAt()).toBe(newer);
    expect(await w.data.getClub(w.as('ada'), OAK())).toEqual(before);
  });

  it('only admins start one or ask', async () => {
    await expectCode(w.data.claimCheckout(w.as('max'), OAK()), 'forbidden');
    await expectCode(w.data.checkoutStartedAt(w.as('max'), OAK()), 'forbidden');
  });
});
