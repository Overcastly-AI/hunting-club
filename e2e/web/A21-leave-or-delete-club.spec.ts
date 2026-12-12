import { DELETE_CLUB, LEAVE_CLUB } from '@huntclub/shared';
import { sampleClubRecords } from '@huntclub/shared/sample';
import { expect, jobTest, test } from '../fixtures';

// Destructive: each stops at its confirm step, which is not pressed.

const SAMPLE_CLUB_NAME = sampleClubRecords().club.name;

test.describe('a member leaves the club', () => {
  // Signed in as a member; another admin runs the club, so nothing holds them.
  test.use({ scenario: 'member' });

  jobTest('A21', async (journey, page) => {
    await journey.openPage('settings');
    const danger = page.getByRole('region', { name: 'Danger zone' });
    const leave = danger.getByRole('button', { name: LEAVE_CLUB.action });
    await journey.started(leave);
    // A member is offered Leave club alone.
    await expect(danger.getByRole('button', { name: DELETE_CLUB.action })).toHaveCount(0);
    await journey.click(leave);
    const confirm = page.getByRole('alertdialog', { name: LEAVE_CLUB.title(SAMPLE_CLUB_NAME) });
    await expect(confirm).toBeVisible();
    await journey.wouldClick(confirm.getByRole('button', { name: LEAVE_CLUB.action }));
  });
});

test.describe('an admin deletes the club', () => {
  // The plan is canceled, so nothing still bills.
  test.use({ scenario: 'canceled' });

  jobTest('A21', async (journey, page) => {
    await journey.openPage('settings');
    const danger = page.getByRole('region', { name: 'Danger zone' });
    const remove = danger.getByRole('button', { name: DELETE_CLUB.action });
    await journey.started(remove);
    await journey.click(remove);
    const confirm = page.getByRole('alertdialog', { name: DELETE_CLUB.title(SAMPLE_CLUB_NAME) });
    const button = confirm.getByRole('button', { name: DELETE_CLUB.action });
    await expect(button).toBeDisabled();
    await confirm
      .getByRole('textbox', { name: DELETE_CLUB.typeLabel(SAMPLE_CLUB_NAME) })
      .fill(SAMPLE_CLUB_NAME);
    await journey.wouldClick(button);
  });
});
