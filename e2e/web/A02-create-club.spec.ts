import { expect, jobTest, test } from '../fixtures';

// First sign-in with no club yet: My club is the Create club form.
test.use({ scenario: 'noClub' });

jobTest('A02', async (journey, page) => {
  const name = page.getByRole('textbox', { name: 'Club name' });
  await journey.started(name);
  await name.fill('Cedar Creek Hunt Club');
  await page.getByRole('textbox', { name: 'Your name' }).fill('Pat Lowry');
  await page.getByRole('textbox', { name: 'Your initials' }).fill('PL');
  await journey.click(page.getByRole('button', { name: 'Create club' }));
  await expect(
    page.getByRole('heading', { level: 1, name: 'Cedar Creek Hunt Club' }),
  ).toBeVisible();
});
