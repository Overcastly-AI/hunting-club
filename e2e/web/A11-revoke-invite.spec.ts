import { expect, jobTest } from '../fixtures';

// Destructive: stops at the confirm step.
jobTest('A11', async (journey, page) => {
  await journey.openPage('roster');
  const invites = page.getByRole('region', { name: 'Active invites' });
  const revoke = invites.getByRole('button', { name: /^Revoke, / });
  await journey.started(revoke);
  await journey.click(revoke);
  const confirm = page.getByRole('alertdialog', { name: /^Revoke this invite\?/ });
  await expect(confirm).toBeVisible();
  await journey.wouldClick(confirm.getByRole('button', { name: 'Revoke' }));
});
