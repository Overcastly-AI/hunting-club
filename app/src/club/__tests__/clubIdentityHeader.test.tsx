// The Club tab's club identity header (Design, 2026-12-17): above the settings list (and above
// the club switcher), the club's name as a heading with the member's role, whether its features
// are on, and readouts from the club's saved info (when its overdue alert goes out, when its info
// was last updated here). Never the club's radio region or keys. The same on iOS and Android.
import { UNKNOWN_VALUE } from '@huntclub/shared';
import { render, screen, within } from '@testing-library/react-native';

import { joinedClubScreen, NOW } from '../../test-utils/clubScreens';
import { CLUB_ID, fakeClubApi, fakeSession } from '../../test-utils/fakeClubApi';
import { asPhoneInEachTest, PHONE_OSES } from '../../test-utils/platform';
import { ClubSection } from '../ClubSection';
import { clubCopy } from '../copy';
import { loadClubs } from '../store';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const copy = clubCopy.section;

/** Every word drawn in the header, in order. */
function headerWords() {
  const header = screen.getByTestId('club-identity');
  return within(header)
    .queryAllByText(/./)
    .map((node) => [node.props.children].flat().filter((part) => typeof part === 'string'))
    .flat()
    .join(' | ');
}

describe.each(PHONE_OSES)('the club identity header on %s', (os) => {
  asPhoneInEachTest(os);

  it('names the club over its role and features, then its overdue alert and when it was updated', async () => {
    const { wrap } = await joinedClubScreen({
      session: fakeSession(true),
      api: fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' }),
    });
    await render(wrap(<ClubSection now={() => NOW} />));
    const header = await screen.findByRole('header', { name: 'Oak Ridge' });
    expect(within(screen.getByTestId('club-identity')).getByText('Oak Ridge')).toBe(header);
    const words = headerWords();
    expect(words).toContain(copy.role.member);
    expect(words).toContain(copy.featuresOpen);
    expect(words).toContain(copy.identity.overdue);
    // The minutes as a readout, the unit drawn small: the Edit club field's own words.
    expect(within(screen.getByTestId('club-identity')).getByText('Sunset + 30 min')).toBeTruthy();
    expect(copy.identity.overdueAt(30)).toBe('Sunset + 30 min');
    expect(words).toContain(`${copy.identity.updated} | Just now`);
    expect(
      screen.getByLabelText(
        `${copy.identity.overdue} at sunset plus 30 minutes. updated just now.`,
      ),
    ).toBeTruthy();
  });

  it('says nothing of the radio region or keys', async () => {
    const { wrap, db } = await joinedClubScreen({
      session: fakeSession(true),
      api: fakeClubApi(),
    });
    await render(wrap(<ClubSection now={() => NOW} />));
    await screen.findByRole('header', { name: 'Oak Ridge' });
    const club = (await loadClubs(db)).find((c) => c.id === CLUB_ID)!;
    expect(club.region).toBe('US');
    expect(headerWords()).not.toMatch(/\bUS\b|region|key|channel|preset/i);
  });

  it('shows "—" for Updated before the club first syncs', async () => {
    const { wrap } = await joinedClubScreen({ session: fakeSession(false), api: fakeClubApi() });
    await render(wrap(<ClubSection now={() => NOW} />));
    await screen.findByText(copy.pending);
    expect(headerWords()).toContain(`${copy.identity.updated} | ${UNKNOWN_VALUE}`);
    expect(
      screen.getByLabelText(
        `${copy.identity.overdue} at sunset plus 30 minutes. ${copy.identity.notUpdated}.`,
      ),
    ).toBeTruthy();
  });
});
