// Security audit 2026-12-09: one free trial per club and per creating account, and a cap on the
// clubs one account creates (CLUBS_PER_USER_MAX).
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { CLUBS_PER_USER_MAX } from '@huntclub/shared';
import { SERVICE } from '../index';
import { World, expectCode, profile } from '../testing/world';

let w: World;

beforeAll(async () => {
  w = await World.seedTwoClubs();
});
afterAll(() => w.destroy());

const trialFor = (admin: string, club: string) => w.data.trialAvailable(w.as(admin), w.club(club));
const claim = (admin: string, club: string) => w.data.claimTrial(w.as(admin), w.club(club));
const newClub = (name: string, admin: string) =>
  w.data.createClub(SERVICE, {
    club: { name },
    admin: { userId: w.user(admin), ...profile(admin) },
  });

describe('clubs per account', () => {
  it(`an account creates up to ${CLUBS_PER_USER_MAX} clubs, then club_limit`, async () => {
    for (let i = 1; i <= CLUBS_PER_USER_MAX; i++) await newClub(`Camp ${i}`, 'cora');
    await expectCode(newClub('One Too Many', 'cora'), 'club_limit');
    // Nothing of the refused club was written: cora is admin of exactly her clubs.
    expect(await w.data.listMyClubs(w.as('cora'))).toHaveLength(CLUBS_PER_USER_MAX);
  });

  it("another account's limit is its own", async () => {
    await expect(newClub('Fresh Camp', 'finn')).resolves.toMatchObject({ name: 'Fresh Camp' });
  });

  it('two creates at once at the limit: only one lands', async () => {
    for (let i = 1; i < CLUBS_PER_USER_MAX; i++) await newClub(`Race ${i}`, 'rita');
    const results = await Promise.allSettled([
      newClub('Race A', 'rita'),
      newClub('Race B', 'rita'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await w.data.listMyClubs(w.as('rita'))).toHaveLength(CLUBS_PER_USER_MAX);
  });
});

describe('free trial: once per club and per creating account', () => {
  beforeAll(async () => {
    await w.provisionClub('Trial Camp', 'tia');
    await w.provisionClub('Second Camp', 'tia');
    await w.provisionClub('Other Camp', 'otis');
    await w.provisionClub('Twin A', 'tom');
    await w.provisionClub('Twin B', 'tom');
  });

  it("a new club's first Checkout has the trial, and takes it", async () => {
    expect(await trialFor('tia', 'Trial Camp')).toBe(true);
    expect(await claim('tia', 'Trial Camp')).toBe(true);
  });

  it('a Checkout left unfinished keeps the trial for that same club', async () => {
    expect(await trialFor('tia', 'Trial Camp')).toBe(true);
    expect(await claim('tia', 'Trial Camp')).toBe(true);
  });

  it("the creator's next club gets no trial", async () => {
    expect(await trialFor('tia', 'Second Camp')).toBe(false);
    expect(await claim('tia', 'Second Camp')).toBe(false);
  });

  it('once the trial began (any subscription), the club gets no other, even after it ends', async () => {
    await w.startPlan(w.club('Trial Camp'), { status: 'trialing' });
    expect(await trialFor('tia', 'Trial Camp')).toBe(false);
    await w.startPlan(w.club('Trial Camp'), { status: 'canceled' });
    expect(await trialFor('tia', 'Trial Camp')).toBe(false);
    expect(await claim('tia', 'Trial Camp')).toBe(false);
  });

  it('a club subscribed before trials were recorded gets none', async () => {
    // Oak Ridge has a subscription from the seed and no trial mark.
    expect(await trialFor('ada', 'Oak Ridge')).toBe(false);
    expect(await claim('ada', 'Oak Ridge')).toBe(false);
  });

  it("someone else's club is not affected", async () => {
    expect(await trialFor('otis', 'Other Camp')).toBe(true);
  });

  it("another admin's Checkout takes the creator's trial, for that club", async () => {
    await w.addMember('Other Camp', 'tia', 'admin');
    expect(await claim('tia', 'Other Camp')).toBe(true);
    expect(await trialFor('otis', 'Other Camp')).toBe(true);
    await w.provisionClub('Otis Two', 'otis');
    expect(await trialFor('otis', 'Otis Two')).toBe(false);
  });
});

describe('free trial: once per club and per creating account', () => {
  it("two Checkouts at once for one creator's two clubs: one trial", async () => {
    const results = await Promise.all([claim('tom', 'Twin A'), claim('tom', 'Twin B')]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("a Checkout whose trial the creator's other club took meanwhile starts without one", async () => {
    // Deterministic, unlike the race above: Late B's claim lands after Late A read the trial
    // as offered and before its transaction, so Late A's transaction is refused.
    await w.provisionClub('Late A', 'lou');
    await w.provisionClub('Late B', 'lou');
    w.interceptBefore(TransactWriteCommand, () => claim('lou', 'Late B'));
    expect(await claim('lou', 'Late A')).toBe(false);
    expect([await trialFor('lou', 'Late A'), await trialFor('lou', 'Late B')]).toEqual([
      false,
      true,
    ]);
  });

  it('only admins ask or take it', async () => {
    await expectCode(w.data.trialAvailable(w.as('max'), w.club('Oak Ridge')), 'forbidden');
    await expectCode(w.data.claimTrial(w.as('nora'), w.club('Other Camp')), 'no_club_access');
  });
});
