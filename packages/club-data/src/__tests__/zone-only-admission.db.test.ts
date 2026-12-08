// Zone only holds while anyone is on the roster: no one whose app is behind (has not said it knows
// the policy) joins, is added or has a guest pass restored under it, and the switch to Zone only
// and an admission can never race past each other (seats.ts BEHIND_ADMITS).
import { TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import {
  APP_FEATURE_LEVEL,
  ZONE_ONLY_ADD_BY_INVITE,
  ZONE_ONLY_UPDATE_TO_JOIN,
  zoneOnlyWaitsFor,
} from '@huntclub/shared';
import { SERVICE } from '../index';
import { World, expectCode, profile } from '../testing/world';

let w: World;
beforeEach(async () => {
  w = await World.seedTwoClubs();
});
afterEach(() => w.destroy());

const oak = () => w.club('Oak Ridge');
const policy = async () => (await w.data.getClub(SERVICE, oak())).locationPolicy;
const roster = async () => (await w.data.listMembers(SERVICE, oak())).map((m) => m.displayName);
/** Each active member's own app reports it knows the policy (the club sync). */
async function everyAppCurrent() {
  for (const name of ['ada', 'max', 'gus']) {
    await w.data.updateMemberProfile(w.as(name), oak(), w.user(name), {
      appLevel: APP_FEATURE_LEVEL,
    });
  }
}
async function zoneOnly() {
  await everyAppCurrent();
  await w.data.updateClub(w.as('ada'), oak(), { locationPolicy: 'zone' });
}
const join = (who: string, token: string, appLevel?: number) =>
  w.data.redeemInvite(w.as(who), token, {
    ...profile(who),
    ...(appLevel === undefined ? {} : { appLevel }),
  });

describe('joining with a Club QR code under Zone only', () => {
  it('an app that does not say it knows the policy is told to update, and uses nothing', async () => {
    await zoneOnly();
    const token = await w.createInvite('Oak Ridge', { maxUses: 1 });
    const refused = join('old', token);
    await expectCode(refused, 'app_update_required');
    await expect(refused).rejects.toThrow(ZONE_ONLY_UPDATE_TO_JOIN);
    await expectCode(join('older', token, 0), 'app_update_required');
    expect(await roster()).not.toContain('old');

    // The latest app joins on the same invite (its one use was never taken).
    const joined = await join('new', token, APP_FEATURE_LEVEL);
    expect(joined).toMatchObject({ role: 'member', appLevel: APP_FEATURE_LEVEL });
  });

  it('under Exact anyone joins, and the level their app reported is kept', async () => {
    const token = await w.createInvite('Oak Ridge');
    expect((await join('old', token)).appLevel).toBeUndefined();
    expect((await join('new', token, APP_FEATURE_LEVEL)).appLevel).toBe(APP_FEATURE_LEVEL);
  });

  it('a switch to Zone only landing just before the join commits refuses the join', async () => {
    await everyAppCurrent();
    const token = await w.createInvite('Oak Ridge');
    // The join read the club under Exact; Zone only lands before its transaction.
    w.interceptBefore(TransactWriteCommand, () =>
      w.storeClubFields(oak(), { locationPolicy: 'zone' }),
    );
    await expectCode(join('old', token), 'app_update_required');
    expect(await roster()).not.toContain('old');
  });
});

describe('an admin adding someone under Zone only', () => {
  it('is refused: their app has said nothing, so they join with a Club QR code', async () => {
    await zoneOnly();
    const refused = w.addMember('Oak Ridge', 'newbie');
    await expectCode(refused, 'conflict');
    await expect(refused).rejects.toThrow(ZONE_ONLY_ADD_BY_INVITE);
    expect(await roster()).not.toContain('newbie');
  });
});

describe("restoring an expired guest's pass under Zone only", () => {
  const restore = (who: string) =>
    w.data.setMemberAccess(w.as('ada'), oak(), w.user(who), {
      role: 'guest',
      expiresAt: w.clock.inDays(3),
    });

  it('is refused while their app has not said it knows the policy', async () => {
    await zoneOnly();
    const refused = restore('eve');
    await expectCode(refused, 'conflict');
    await expect(refused).rejects.toThrow(ZONE_ONLY_ADD_BY_INVITE);
    await expectCode(
      w.data.setMemberAccess(w.as('ada'), oak(), w.user('eve'), { role: 'member' }),
      'conflict',
    );
  });

  it('goes ahead when their app had reported it before the pass ran out', async () => {
    await zoneOnly();
    await w.storeMemberFields(oak(), w.user('eve'), { appLevel: APP_FEATURE_LEVEL });
    expect(await restore('eve')).toMatchObject({ role: 'guest', appLevel: APP_FEATURE_LEVEL });
  });

  it('an active guest pass extended is no admission (no check)', async () => {
    await zoneOnly();
    await w.storeMemberFields(oak(), w.user('gus'), { appLevel: 0 });
    await expect(restore('gus')).resolves.toMatchObject({ role: 'guest' });
  });
});

describe('the switch to Zone only', () => {
  it('fails if someone whose app is behind joined after it read the roster', async () => {
    await everyAppCurrent();
    // The roster read found every app current; a direct add lands before the club's update.
    w.interceptBefore(UpdateCommand, () => w.addMember('Oak Ridge', 'late'));
    const refused = w.data.updateClub(w.as('ada'), oak(), { locationPolicy: 'zone' });
    await expectCode(refused, 'conflict');
    await expect(refused).rejects.toThrow(zoneOnlyWaitsFor(1));
    expect(await policy()).toBe('exact');
  });

  it('a club cannot be created under Zone only (its first admin has said nothing yet)', async () => {
    const refused = w.data.createClub(SERVICE, {
      club: { name: 'Zone Camp', locationPolicy: 'zone' },
      admin: { userId: w.user('zed'), ...profile('zed') },
    });
    await expectCode(refused, 'conflict');
    await expect(refused).rejects.toThrow(zoneOnlyWaitsFor(1));
  });
});
