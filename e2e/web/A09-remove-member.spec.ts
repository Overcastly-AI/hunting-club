import { expect, jobTest } from '../fixtures';

// Destructive: stops at the confirm step.
jobTest('A09', async (journey, page) => {
  await journey.openPage('roster');
  await journey.click(page.getByRole('button', { name: 'Actions for Lena Suggs' }));
  const remove = page.getByRole('menuitem', { name: 'Remove from club' });
  await journey.started(remove);
  await journey.click(remove);
  const confirm = page.getByRole('alertdialog', { name: 'Remove Lena Suggs from the club?' });
  await expect(confirm).toBeVisible();
  await journey.wouldClick(confirm.getByRole('button', { name: 'Remove from club' }));
});
