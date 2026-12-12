import { expect, jobTest } from '../fixtures';

jobTest('A08', async (journey, page) => {
  await journey.openPage('roster');
  await journey.click(page.getByRole('button', { name: 'Invite members' }));
  const invite = page.getByRole('dialog', { name: 'Invite members' });
  await journey.started(invite);
  await journey.click(invite.getByRole('button', { name: 'Create invite link' }));
  await expect(invite.getByRole('textbox', { name: 'Or send this link' })).toHaveValue(/\/join#/);
  await expect(invite.getByRole('button', { name: 'Show full screen' })).toBeVisible();
});
