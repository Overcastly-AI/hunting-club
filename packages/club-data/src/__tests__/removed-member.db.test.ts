// Security audit 2026-12-09: someone an admin removed can't rejoin with an invite made before
// that; a newer invite, or an admin adding them back, still works.
import { SERVICE } from '../index';
import { World, expectCode, profile } from '../testing/world';

let w: World;
let oldInvite: string;

beforeAll(async () => {
  w = await World.seedTwoClubs();
  oldInvite = await w.createInvite('Oak Ridge');
  for (const who of ['rob', 'ria', 'lee', 'kim']) await redeem(who, oldInvite);
  w.clock.advance(1000);
  await w.data.removeMember(w.as('ada'), oak(), w.user('rob'));
  await w.data.removeMember(w.as('ada'), oak(), w.user('ria'));
  await w.data.removeMember(w.as('lee'), oak(), w.user('lee')); // leaves on their own
  w.clock.advance(1000);
});
afterAll(() => w.destroy());

const oak = () => w.club('Oak Ridge');
const redeem = (who: string, token: string) => w.data.redeemInvite(w.as(who), token, profile(who));
const onRoster = async (who: string) =>
  (await w.data.listMembers(SERVICE, oak())).some((m) => m.userId === w.user(who));

it('an invite made before the removal is refused', async () => {
  await expectCode(redeem('rob', oldInvite), 'member_removed');
  expect(await onRoster('rob')).toBe(false);
});

it('an invite made after the removal works', async () => {
  const fresh = await w.createInvite('Oak Ridge');
  expect(await redeem('rob', fresh)).toMatchObject({ userId: w.user('rob'), role: 'member' });
});

it('an admin adding them back works', async () => {
  await w.data.addMember(w.as('ada'), oak(), { userId: w.user('ria'), ...profile('ria') });
  expect(await onRoster('ria')).toBe(true);
  // Back on the roster, the old invite only returns that membership.
  expect((await redeem('ria', oldInvite)).userId).toBe(w.user('ria'));
});

it('removed again later, an invite from between the two removals is refused too', async () => {
  const between = await w.createInvite('Oak Ridge');
  w.clock.advance(1000);
  await w.data.removeMember(w.as('ada'), oak(), w.user('ria'));
  await expectCode(redeem('ria', between), 'member_removed');
});

it('other users are not affected by the old invite', async () => {
  expect(await redeem('ned', oldInvite)).toMatchObject({ userId: w.user('ned') });
  expect(await onRoster('kim')).toBe(true);
});

it('someone who left on their own rejoins with the invite they had', async () => {
  expect(await redeem('lee', oldInvite)).toMatchObject({ userId: w.user('lee') });
});

it('a removal in another club does not refuse this one', async () => {
  await w.addMember('Pine Hollow', 'sam');
  await w.data.removeMember(w.as('pat'), w.club('Pine Hollow'), w.user('sam'));
  expect(await redeem('sam', oldInvite)).toMatchObject({ clubId: oak() });
});
