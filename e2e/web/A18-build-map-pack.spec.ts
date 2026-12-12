import { expect, jobTest } from '../fixtures';

jobTest('A18', async (journey, page) => {
  await journey.openPage('maps');
  const build = page.getByRole('button', { name: 'Build map pack' });
  await journey.started(build);
  const building = page
    .getByRole('list', { name: /^Club map packs/ })
    .getByRole('listitem')
    .filter({ hasText: 'Being built' });
  const before = await building.count();
  await journey.click(build);
  const dialog = page.getByRole('dialog', { name: 'Build map pack' });
  await dialog.getByRole('radio', { name: 'Aerial' }).check();
  await journey.click(dialog.getByRole('button', { name: 'Start building' }));
  await expect(dialog).toBeHidden();
  await expect(building).toHaveCount(before + 1);
});
