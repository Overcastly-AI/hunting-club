import { expect, jobTest } from '../fixtures';

jobTest('A10', async (journey, page) => {
  await journey.openPage('roster');
  await journey.click(page.getByRole('button', { name: 'Actions for Lena Suggs' }));
  const changeRole = page.getByRole('menuitem', { name: 'Change role' });
  await journey.started(changeRole);
  await journey.click(changeRole);
  const dialog = page.getByRole('dialog', { name: "Change Lena Suggs's role" });
  await dialog.getByRole('radio', { name: /^Admin\b/ }).check();
  await journey.click(dialog.getByRole('button', { name: 'Save role' }));
  await expect(dialog).toBeHidden();
  const members = page.getByRole('tabpanel');
  await expect(
    members.getByText('Lena Suggs').locator('xpath=ancestor::*[self::tr or self::li][1]'),
  ).toContainText('Admin');
});
