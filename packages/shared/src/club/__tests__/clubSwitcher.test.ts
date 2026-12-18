import { ClubApiRequestError } from '../../api/apiClient';
import { localTimeZone } from '../../clock';
import { NO_CONNECTION } from '../../copy/errorCopy';
import {
  checkClubCreate,
  CLUB_LIMIT_REACHED,
  CLUB_SWITCHER,
  CREATE_CLUB,
  createClubProblem,
} from '../clubSwitcher';
import { CLUB_DETAILS_PROBLEMS, CLUB_SETTINGS } from '../clubSettings';
import { CLUBS_PER_USER_MAX } from '../../limits';
import { INITIALS_PROBLEM } from '../../names';

describe('the club switcher words', () => {
  it('say the club limit from the shared constant, and reuse the Create another club words', () => {
    expect(CLUB_LIMIT_REACHED).toBe(
      `You have already created ${CLUBS_PER_USER_MAX} clubs, the most one account can.`,
    );
    expect(CLUB_SWITCHER.limitReached).toBe(CLUB_LIMIT_REACHED);
    expect(CLUB_SWITCHER.createAnother).toBe(CLUB_SETTINGS.createAnother);
  });
});

describe('checkClubCreate', () => {
  it('trims the form into the request the club service takes', () => {
    expect(
      checkClubCreate({ name: '  Willow Creek ', displayName: 'Dale Morgan', initials: 'dm' }),
    ).toMatchObject({
      ok: true,
      request: { club: { name: 'Willow Creek' }, admin: { displayName: 'Dale Morgan' } },
    });
  });

  it("starts the club in the creating admin's own time zone", () => {
    const checked = checkClubCreate({ name: 'Willow Creek', displayName: 'Dale', initials: 'DM' });
    expect(checked.ok && checked.request.club.timeZone).toBe(localTimeZone());
  });

  it('leaves the zone out where the device cannot say it (the club reads in its readers’ zones)', () => {
    const read = jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions');
    read.mockImplementation(() => {
      throw new RangeError('no time zone');
    });
    try {
      const checked = checkClubCreate({
        name: 'Willow Creek',
        displayName: 'Dale',
        initials: 'DM',
      });
      expect(checked.ok && 'timeZone' in checked.request.club).toBe(false);
    } finally {
      read.mockRestore();
    }
  });

  it('says what each refused field needs, in the form order', () => {
    const checked = checkClubCreate({ name: ' ', displayName: '', initials: '' });
    expect(checked.ok).toBe(false);
    if (checked.ok) return;
    expect(Object.keys(checked.problems)).toEqual([
      'club.name',
      'admin.displayName',
      'admin.initials',
    ]);
    expect(checked.problems['club.name']).toBe(CLUB_DETAILS_PROBLEMS.name);
    expect(checked.problems['admin.initials']).toBe(INITIALS_PROBLEM);
  });
});

describe('createClubProblem', () => {
  it('says no connection, the club limit, or try again', () => {
    expect(createClubProblem(new ClubApiRequestError('network', 0))).toBe(NO_CONNECTION);
    expect(createClubProblem(new ClubApiRequestError('club_limit', 409))).toBe(CLUB_LIMIT_REACHED);
    expect(createClubProblem(new ClubApiRequestError('invalid', 400))).toBe(CREATE_CLUB.failed);
    expect(createClubProblem(new Error('boom'))).toBe(CREATE_CLUB.failed);
  });
});
