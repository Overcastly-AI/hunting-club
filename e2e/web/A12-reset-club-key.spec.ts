import { expect, jobTest } from '../fixtures';

// Destructive: stops at the confirm step.
jobTest('A12', async (journey, page) => {
  await journey.openPage('settings');
  const danger = page.getByRole('region', { name: 'Danger zone' });
  const reset = danger.getByRole('button', { name: 'Reset club key' });
  await journey.started(reset);
  await journey.click(reset);
  const confirm = page.getByRole('alertdialog', { name: 'Reset the club key?' });
  await expect(confirm).toBeVisible();
  await journey.wouldClick(confirm.getByRole('button', { name: 'Reset club key' }));
});
