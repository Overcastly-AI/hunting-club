import { expect, jobTest } from '../fixtures';

jobTest('A03', async (journey, page) => {
  await journey.openPage('settings');
  const details = page.getByRole('region', { name: 'Club details' });
  const name = details.getByRole('textbox', { name: 'Club name' });
  await journey.started(name);
  await name.fill('Oak Ridge Deer Camp');
  await details.getByRole('textbox', { name: 'Overdue alert' }).fill('45');
  await journey.click(details.getByRole('button', { name: 'Save' }));
  await expect(page.getByRole('status').getByText(/saved/i)).toBeVisible();
});
