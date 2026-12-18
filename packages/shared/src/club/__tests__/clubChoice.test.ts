import type { MyClub } from '../../api/api';
import { ClubApiRequestError } from '../../api/apiClient';
import {
  atClubLimit,
  chooseClub,
  clubsCreatedBy,
  clubsForAccount,
  isMyClub,
  isNoClubAccess,
  pickCurrent,
} from '../clubChoice';
import { CLUBS_PER_USER_MAX } from '../../limits';

const A = 'user-a';
const B = 'user-b';
/** Only the fields the choice reads: the club id and the account's role. */
const club = (id: string, role: 'admin' | 'member' = 'admin') =>
  ({ club: { id }, membership: { role } }) as unknown as MyClub;
const isAdmin = (m: MyClub) => m.membership.role === 'admin';

describe('chooseClub', () => {
  it("keeps the account's own stored club while it is still theirs", () => {
    const mine = [club('c1'), club('c2')];
    expect(chooseClub(mine, A, { userId: A, clubId: 'c2' })).toEqual({ userId: A, clubId: 'c2' });
  });

  it("drops another account's stored club and picks from this account's clubs", () => {
    expect(chooseClub([club('b1')], B, { userId: A, clubId: 'a1' })).toEqual({
      userId: B,
      clubId: 'b1',
    });
    // Even when both accounts belong to the stored club, the choice is not inherited.
    expect(chooseClub([club('b1'), club('a1')], B, { userId: A, clubId: 'a1' })?.clubId).toBe('b1');
  });

  it('drops a stale stored club the account is no longer in', () => {
    expect(chooseClub([club('c1')], A, { userId: A, clubId: 'gone' })).toEqual({
      userId: A,
      clubId: 'c1',
    });
    expect(chooseClub([], A, { userId: A, clubId: 'gone' })).toBeNull();
  });

  it('keeps a stored member club, and otherwise prefers the first club that passes `prefer`', () => {
    const mine = [club('m1', 'member'), club('a1')];
    // Chosen in the club switcher: kept, whatever the role.
    expect(chooseClub(mine, A, { userId: A, clubId: 'm1' }, isAdmin)?.clubId).toBe('m1');
    expect(chooseClub(mine, A, null, isAdmin)?.clubId).toBe('a1');
    // A member of clubs alone still has one to show.
    expect(chooseClub([club('m1', 'member')], A, null, isAdmin)?.clubId).toBe('m1');
  });
});

describe('pickCurrent', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const id = (item: { id: string }) => item.id;

  it('keeps the one chosen while listed, else the preferred one, else the first', () => {
    expect(pickCurrent(items, id, 'c')?.id).toBe('c');
    expect(pickCurrent(items, id, 'gone', (i) => i.id === 'b')?.id).toBe('b');
    expect(pickCurrent(items, id, null)?.id).toBe('a');
    expect(pickCurrent([], id, 'a')).toBeUndefined();
  });
});

describe('the club limit', () => {
  const made = (createdBy?: string) => ({ createdBy });

  it(`counts the clubs the account made, up to CLUBS_PER_USER_MAX (${CLUBS_PER_USER_MAX})`, () => {
    const mine = [made(A), made(B), made()];
    expect(clubsCreatedBy(mine, A)).toBe(1);
    expect(clubsCreatedBy(mine, undefined)).toBe(0);
    expect(atClubLimit(mine, A)).toBe(false);
    const full = Array.from({ length: CLUBS_PER_USER_MAX }, () => made(A));
    expect(atClubLimit(full, A)).toBe(true);
    expect(atClubLimit(full, B)).toBe(false);
  });
});

describe('isMyClub and isNoClubAccess', () => {
  it('match listed clubs and access 403s only', () => {
    expect(isMyClub([club('c1')], 'c1')).toBe(true);
    expect(isMyClub([club('c1')], 'c2')).toBe(false);
    expect(isNoClubAccess(new ClubApiRequestError('no_club_access', 403))).toBe(true);
    // Still the club's member, refused an admin's read: the club stays chosen.
    expect(isNoClubAccess(new ClubApiRequestError('forbidden', 403))).toBe(false);
    expect(isNoClubAccess(new ClubApiRequestError('not_found', 404))).toBe(false);
    // A paid feature on a club with no plan is a 403 too, but the club is still theirs.
    expect(isNoClubAccess(new ClubApiRequestError('club_inactive', 403))).toBe(false);
    expect(isNoClubAccess(new Error('403'))).toBe(false);
  });
});

describe('clubsForAccount', () => {
  const saved = [
    { id: 'a1', memberUserId: A, pendingInvite: false },
    { id: 'b1', memberUserId: B, pendingInvite: false },
    { id: 'new', memberUserId: null, pendingInvite: true },
  ];
  const ids = (userId: string | undefined) => clubsForAccount(saved, userId).map((c) => c.id);

  it("lists the account's own clubs and waiting invites, hiding other accounts' clubs", () => {
    expect(ids(A)).toEqual(['a1', 'new']);
    expect(ids(B)).toEqual(['b1', 'new']);
  });

  it('lists every saved club when signed out, and never changes the saved list', () => {
    expect(ids(undefined)).toEqual(['a1', 'b1', 'new']);
    expect(saved).toHaveLength(3);
  });
});
