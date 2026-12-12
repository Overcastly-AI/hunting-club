import { CLUB_SETTINGS } from '@huntclub/shared';
import { sampleData } from '@huntclub/shared/memoryClub';
import { axeViolations } from '../axe';
import { expect, jobTest, test } from '../fixtures';

// Axe holds Club settings to no violation at either width (UI Director self-verify, Club ID).
test.use({ bypassCSP: true });

jobTest('A03', async (journey, page) => {
  await journey.openPage('settings');
  const details = page.getByRole('region', { name: 'Club details' });
  const name = details.getByRole('textbox', { name: 'Club name' });
  await journey.started(name);
  // The Club ID an admin gives support (Operator, Pilot clubs), with its copy button.
  const club = page.getByRole('region', { name: CLUB_SETTINGS.summary.title });
  await expect(club.getByRole('textbox', { name: CLUB_SETTINGS.clubId.label })).toHaveValue(
    sampleData().club!.id,
  );
  await expect(club.getByRole('button', { name: CLUB_SETTINGS.clubId.copy })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await name.fill('Oak Ridge Deer Camp');
  await details.getByRole('textbox', { name: 'Overdue alert' }).fill('45');
  await journey.click(details.getByRole('button', { name: 'Save' }));
  await expect(page.getByRole('status').getByText(/saved/i)).toBeVisible();
});
