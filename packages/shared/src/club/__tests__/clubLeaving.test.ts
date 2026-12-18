// Leave club and Delete club (web admin and app alike): who can leave, which plans keep a club,
// how the club API's refusals read, and the type-to-confirm rule.
import { ACCOUNT_DELETION } from '../../accountDeletion';
import { ClubApiRequestError } from '../../api/apiClient';
import { ADMIN_PAGES, APP_NAME } from '../../app';
import {
  clubEndRefusal,
  clubEndRefusalWords,
  DELETE_CLUB,
  LEAVE_CLUB,
  leaveClubBlock,
  planKeepsClub,
} from '../clubLeaving';
import { SUBSCRIPTION_STATUSES } from '../../enums';
import { typedToConfirm } from '../../typedConfirm';

const NOW = new Date('2026-12-12T12:00:00Z');
const person = (userId: string, role: 'admin' | 'member' | 'guest', expiresAt?: string) => ({
  userId,
  role,
  ...(expiresAt ? { expiresAt } : {}),
});
const WEB = { billing: ADMIN_PAGES.billing, members: ADMIN_PAGES.roster };

describe('leaveClubBlock', () => {
  it('lets members, guests and an admin beside another admin leave', () => {
    const roster = [person('a', 'admin'), person('b', 'admin'), person('m', 'member')];
    for (const who of ['a', 'b', 'm']) expect(leaveClubBlock(roster, who, NOW)).toBeNull();
    expect(leaveClubBlock([person('a', 'admin'), person('g', 'guest')], 'g', NOW)).toBeNull();
  });

  it('holds the only admin while anyone else is on the roster, and alone', () => {
    expect(leaveClubBlock([person('a', 'admin'), person('g', 'guest')], 'a', NOW)).toBe(
      'soleAdmin',
    );
    expect(leaveClubBlock([person('a', 'admin')], 'a', NOW)).toBe('alone');
  });

  it('counts a guest whose pass is over as nobody', () => {
    const roster = [person('a', 'admin'), person('g', 'guest', '2026-12-01T00:00:00Z')];
    expect(leaveClubBlock(roster, 'a', NOW)).toBe('alone');
  });
});

it('keeps a club whose plan still bills: trialing, active or past due', () => {
  const keeping = SUBSCRIPTION_STATUSES.filter((status) => planKeepsClub({ status }));
  expect([...keeping].sort()).toEqual(['active', 'past_due', 'trialing']);
  expect(planKeepsClub(null)).toBe(false);
  expect(planKeepsClub(undefined)).toBe(false);
});

it("reads the club API's refusals, and nothing else, as the rules", () => {
  const refused = (code: 'sole_admin' | 'last_admin' | 'plan_active' | 'forbidden') =>
    clubEndRefusal(new ClubApiRequestError(code, 409));
  expect(refused('sole_admin')).toBe('soleAdmin');
  expect(refused('last_admin')).toBe('alone');
  expect(refused('plan_active')).toBe('planOn');
  expect(refused('forbidden')).toBeNull();
  expect(clubEndRefusal(new Error('x'))).toBeNull();
});

it('says where to sort each refusal out, in the surface’s own place names', () => {
  expect(clubEndRefusalWords('soleAdmin', WEB).line).toContain('on Members');
  expect(clubEndRefusalWords('planOn', WEB).line).toContain('Cancel it on Billing');
  expect(clubEndRefusalWords('alone', WEB).line).toContain('Delete the club');
});

it('confirms Delete club on the club name, in any case and spacing, and never on nothing', () => {
  expect(typedToConfirm('  oak   ridge ', 'Oak Ridge')).toBe(true);
  expect(typedToConfirm('Oak', 'Oak Ridge')).toBe(false);
  expect(typedToConfirm('', '')).toBe(false);
  expect(DELETE_CLUB.typeLabel('Oak Ridge')).toBe('Type the club name, Oak Ridge, to confirm');
});

it('names the app, says the radio keeps working, and never sounds like an emergency', () => {
  const words = (o: object) =>
    Object.values(o)
      .flatMap((v) => (typeof v === 'function' ? [v('Oak Ridge')] : v))
      .join(' ');
  const all = `${words(LEAVE_CLUB)} ${words(DELETE_CLUB)} ${['soleAdmin', 'alone', 'planOn']
    .map((r) => Object.values(clubEndRefusalWords(r as 'alone', WEB)).join(' '))
    .join(' ')}`;
  expect(all).toContain(APP_NAME);
  expect(all).toMatch(/Ask for a Hand keep working/);
  expect(all).not.toMatch(/911|emergency|urgent|warning|danger|!|channel|key|preset/i);
  // The same voice as Delete account.
  expect(DELETE_CLUB.busy).toBe(ACCOUNT_DELETION.busy);
});
