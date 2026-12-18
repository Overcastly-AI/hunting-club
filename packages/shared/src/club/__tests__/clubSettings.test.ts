import { ClubUpdateSchema } from '../club';
import { CLUB_DETAILS_PROBLEMS, checkClubDetails, clubDetailsDraft } from '../clubSettings';
import { CLUB_NAME_MAX, OVERDUE_GRACE_MAX_MINUTES } from '../../limits';

const draft = { name: 'Oak Ridge Hunt Club', region: 'us', overdueGraceMinutes: '45' };

describe('checkClubDetails', () => {
  it('passes trimmed details the club API takes, the region upper case', () => {
    const checked = checkClubDetails({ ...draft, name: '  Oak Ridge Hunt Club ' });
    expect(checked).toEqual({
      ok: true,
      details: { name: 'Oak Ridge Hunt Club', region: 'US', overdueGraceMinutes: 45 },
    });
    if (checked.ok) expect(ClubUpdateSchema.safeParse(checked.details).success).toBe(true);
  });

  it('takes 0 and the most minutes, and refuses more, a fraction or words', () => {
    for (const ok of ['0', String(OVERDUE_GRACE_MAX_MINUTES)])
      expect(checkClubDetails({ ...draft, overdueGraceMinutes: ok }).ok).toBe(true);
    for (const bad of [String(OVERDUE_GRACE_MAX_MINUTES + 1), '-5', '2.5', 'soon', ''])
      expect(checkClubDetails({ ...draft, overdueGraceMinutes: bad })).toEqual({
        ok: false,
        problems: { overdueGraceMinutes: CLUB_DETAILS_PROBLEMS.overdueGraceMinutes },
      });
  });

  it('says what to fix in each refused field, the name in its own rules', () => {
    const checked = checkClubDetails({ name: ' ', region: 'u s', overdueGraceMinutes: 'x' });
    expect(checked).toEqual({
      ok: false,
      problems: {
        name: CLUB_DETAILS_PROBLEMS.name,
        region: CLUB_DETAILS_PROBLEMS.region,
        overdueGraceMinutes: CLUB_DETAILS_PROBLEMS.overdueGraceMinutes,
      },
    });
    const long = checkClubDetails({ ...draft, name: 'x'.repeat(CLUB_NAME_MAX + 1) });
    expect(long.ok).toBe(false);
  });

  it('starts from the club as saved', () => {
    expect(clubDetailsDraft({ name: 'A', region: 'EU_868', overdueGraceMinutes: 30 })).toEqual({
      name: 'A',
      region: 'EU_868',
      overdueGraceMinutes: '30',
    });
  });
});
