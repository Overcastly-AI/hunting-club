import { expect, jobTest } from '../fixtures';

jobTest('A15', async (journey, page) => {
  await journey.openPage('harvests');
  const glance = page.getByRole('list', { name: 'Season at a glance' });
  await journey.started(glance);
  await expect(glance).toContainText('Total');
  await expect(page.getByLabel('Harvests in the season')).toContainText('Deer');
});
