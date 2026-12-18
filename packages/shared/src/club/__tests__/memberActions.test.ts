import { ClubApiRequestError } from '../../api/apiClient';
import { NO_CONNECTION } from '../../copy/errorCopy';
import { DATE_PROBLEMS, GUEST_PASS_DAYS_MAX, isGuestPassEndInReach } from '../../dateBounds';
import {
  GUEST_PASS_LENGTHS,
  guestPassDayOf,
  guestPassDayProblem,
  guestPassDays,
  guestPassEndOf,
  guestPassLastDay,
  lastAdminBlock,
  deviceDay,
  MEMBER_ACTIONS,
  memberActionProblem,
  rosterOutOfDate,
  CLUB_FULL,
} from '../memberActions';
import { refusalWords } from '../standDraft';

const ada = { role: 'admin' as const, displayName: 'Ada' };
const bo = { role: 'admin' as const, displayName: 'Bo' };
const max = { role: 'member' as const, displayName: 'Max' };

describe('lastAdminBlock', () => {
  it("refuses demoting or removing the club's only admin, with the reason", () => {
    const roster = [ada, max];
    expect(lastAdminBlock(roster, ada, { kind: 'role', role: 'member' })).toMatch(
      /^Ada is the club's only admin\. Make someone else an admin first/,
    );
    expect(lastAdminBlock(roster, ada, { kind: 'role', role: 'guest' })).not.toBeNull();
    expect(lastAdminBlock(roster, ada, { kind: 'remove' })).toMatch(/before removing them\.$/);
  });

  it('allows it while another admin remains, and never blocks a member or keeping admin', () => {
    expect(lastAdminBlock([ada, bo, max], ada, { kind: 'remove' })).toBeNull();
    expect(lastAdminBlock([ada, bo], bo, { kind: 'role', role: 'member' })).toBeNull();
    expect(lastAdminBlock([ada, max], ada, { kind: 'role', role: 'admin' })).toBeNull();
    expect(lastAdminBlock([ada, max], max, { kind: 'remove' })).toBeNull();
  });
});

describe('memberActionProblem', () => {
  it('says no signal, the last-admin rule, or try again', () => {
    expect(memberActionProblem(new ClubApiRequestError('network', 0))).toBe(NO_CONNECTION);
    expect(memberActionProblem(new ClubApiRequestError('last_admin', 409))).toBe(
      MEMBER_ACTIONS.lastAdminRefused,
    );
    expect(memberActionProblem(new ClubApiRequestError('forbidden', 403))).toBe(
      MEMBER_ACTIONS.failed,
    );
    expect(memberActionProblem(new Error('boom'))).toBe(MEMBER_ACTIONS.failed);
  });

  it("says the club API's other refusals in the shared refusal words, never just try again", () => {
    const said = (code: ClubApiRequestError['code']) =>
      memberActionProblem(new ClubApiRequestError(code, 409));
    expect(said('club_full')).toBe(CLUB_FULL);
    expect(said('club_inactive')).toBe(refusalWords({ code: 'club_inactive' }, 'member list'));
    expect(said('conflict')).toBe(refusalWords({ code: 'conflict' }, 'member list'));
    expect(said('changed')).toBe('The member list changed meanwhile. Try again.');
    // The member is gone (removed in another tab): the roster as it is now loads again.
    expect(said('not_found')).toBe(said('changed'));
    for (const code of ['club_full', 'club_inactive', 'conflict', 'changed', 'not_found'] as const)
      expect(said(code)).not.toBe(MEMBER_ACTIONS.failed);
  });
});

describe('rosterOutOfDate', () => {
  it('is true only when the roster shown no longer matches the club (changed, not_found)', () => {
    expect(rosterOutOfDate(new ClubApiRequestError('changed', 409))).toBe(true);
    expect(rosterOutOfDate(new ClubApiRequestError('not_found', 404))).toBe(true);
    expect(rosterOutOfDate(new ClubApiRequestError('last_admin', 409))).toBe(false);
    expect(rosterOutOfDate(new Error('boom'))).toBe(false);
  });
});

describe('guest pass days', () => {
  const now = new Date(2026, 11, 12, 9, 30);

  it("runs a pass to the end of its last day on this device's clock, and reads it back", () => {
    const end = new Date(guestPassEndOf('2026-12-20'));
    expect([end.getFullYear(), end.getMonth(), end.getDate(), end.getHours()]).toEqual([
      2026, 11, 20, 23,
    ]);
    expect(guestPassDayOf(guestPassEndOf('2026-12-20'))).toBe('2026-12-20');
    expect(deviceDay(now)).toBe('2026-12-12');
  });

  it('offers today up to the last day within the shared one-year rule', () => {
    const { first, last } = guestPassDays(now);
    expect(first).toBe('2026-12-12');
    expect(isGuestPassEndInReach(guestPassEndOf(last), now)).toBe(true);
    const after = new Date(guestPassEndOf(last));
    after.setDate(after.getDate() + 1);
    expect(isGuestPassEndInReach(after.toISOString(), now)).toBe(false);
    expect(last).toBe(deviceDay(new Date(2026, 11, 12 + GUEST_PASS_DAYS_MAX - 1)));
  });

  it("says what is wrong with a day, in the date rules' words", () => {
    const { last } = guestPassDays(now);
    expect(guestPassDayProblem('', now)).toBe(DATE_PROBLEMS.guestPassDay);
    expect(guestPassDayProblem('2026-12-11', now)).toBe(DATE_PROBLEMS.guestPassPast);
    expect(guestPassDayProblem('2026-12-12', now)).toBeNull();
    expect(guestPassDayProblem(last, now)).toBeNull();
    expect(guestPassDayProblem('2028-01-01', now)).toBe(DATE_PROBLEMS.guestPassTooLong);
  });

  it('keeps every offered length within the rule', () => {
    for (const { days } of GUEST_PASS_LENGTHS)
      expect(guestPassDayProblem(guestPassLastDay(days, now), now)).toBeNull();
    expect(guestPassLastDay(1, now)).toBe('2026-12-12');
    expect(guestPassLastDay(7, now)).toBe('2026-12-18');
  });
});
