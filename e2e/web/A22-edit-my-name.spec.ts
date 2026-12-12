import { expect, jobTest } from '../fixtures';

jobTest('A22', async (journey, page) => {
  const account = await journey.openAccount();
  await journey.click(
    account.getByRole(journey.surface === 'W' ? 'menuitem' : 'button', { name: 'Your name' }),
  );
  const dialog = page.getByRole('dialog', { name: 'Your name' });
  const name = dialog.getByRole('textbox', { name: 'Your name' });
  await journey.started(name);
  await name.fill('Dale Morrow');
  await dialog.getByRole('textbox', { name: 'Your initials' }).fill('DMW');
  await journey.click(dialog.getByRole('button', { name: 'Save name' }));
  await expect(dialog).toBeHidden();
  // Checked outside the job (not counted): the account shows the new name.
  if (journey.surface === 'W')
    await expect(page.getByRole('button', { name: 'Account Dale Morrow' })).toBeVisible();
  else {
    await page.getByRole('button', { name: /^More\b/ }).click();
    await expect(page.getByRole('dialog', { name: 'More' })).toContainText('Dale Morrow');
  }
});
