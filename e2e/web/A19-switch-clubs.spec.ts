import { CLUB_LIMIT_REACHED, CLUB_SWITCHER, CREATE_CLUB } from '@huntclub/shared';
import { expect, jobTest, test } from '../fixtures';

// The club switcher (W: the sidebar's header menu; P: the More sheet's Club section).

test.describe('switch to another club', () => {
  // Signed in as the sample club's admin, and a member of Cedar Bottom Lease.
  test.use({ scenario: 'clubs' });

  jobTest('A19', async (journey, page) => {
    const clubs = await journey.openClubs();
    const cedar = clubs.getByRole(journey.surface === 'W' ? 'menuitem' : 'button', {
      name: /Cedar Bottom Lease/,
    });
    await journey.started(cedar);
    await journey.click(cedar);
    await expect(page.getByRole('heading', { level: 1, name: 'Cedar Bottom Lease' })).toBeVisible();
  });
});

test.describe('create another club', () => {
  test.use({ scenario: 'clubs' });

  jobTest('A19', async (journey, page) => {
    const clubs = await journey.openClubs();
    await journey.click(
      clubs.getByRole(journey.surface === 'W' ? 'menuitem' : 'button', {
        name: CLUB_SWITCHER.createAnother,
      }),
    );
    const name = page.getByRole('textbox', { name: CREATE_CLUB.clubName });
    await journey.started(name);
    await name.fill('Cedar Creek Hunt Club');
    await page.getByRole('textbox', { name: CREATE_CLUB.yourName }).fill('Pat Lowry');
    await page.getByRole('textbox', { name: CREATE_CLUB.yourInitials }).fill('PL');
    await journey.click(page.getByRole('button', { name: CREATE_CLUB.action }));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Cedar Creek Hunt Club' }),
    ).toBeVisible();
  });
});

test.describe('at the club limit', () => {
  // This account already made CLUBS_PER_USER_MAX of its clubs.
  test.use({ scenario: 'clubLimit' });

  jobTest('A19', async (journey) => {
    const clubs = await journey.openClubs();
    const limit = clubs.getByText(CLUB_LIMIT_REACHED);
    await journey.started(limit);
    // Said in plain words, with no button that would do nothing.
    await expect(clubs.getByRole('menuitem', { name: CLUB_SWITCHER.createAnother })).toHaveCount(0);
    await expect(clubs.getByRole('button', { name: CLUB_SWITCHER.createAnother })).toHaveCount(0);
  });
});
