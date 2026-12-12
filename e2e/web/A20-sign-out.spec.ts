import { expect, jobTest } from '../fixtures';

jobTest('A20', async (journey, page) => {
  const account = await journey.openAccount();
  const signOut = account.getByRole(journey.surface === 'W' ? 'menuitem' : 'button', {
    name: 'Sign out',
  });
  await journey.started(signOut);
  await journey.click(signOut);
  await expect(page.getByRole('textbox', { name: /email/i })).toBeVisible();
});
