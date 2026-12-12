import { axeViolations } from '../axe';
import { expect, jobTest, test } from '../fixtures';

// First sign-in with no club yet: My club is the Create club form. Axe holds the screen to no
// violation at either width (#447 found the sidebar's Create club outside a landmark at 1280).
test.use({ scenario: 'noClub', bypassCSP: true });

jobTest('A02', async (journey, page) => {
  const name = page.getByRole('textbox', { name: 'Club name' });
  await journey.started(name);
  expect(await axeViolations(page)).toEqual([]);
  await name.fill('Cedar Creek Hunt Club');
  await page.getByRole('textbox', { name: 'Your name' }).fill('Pat Lowry');
  await page.getByRole('textbox', { name: 'Your initials' }).fill('PL');
  await journey.click(page.getByRole('button', { name: 'Create club' }));
  await expect(
    page.getByRole('heading', { level: 1, name: 'Cedar Creek Hunt Club' }),
  ).toBeVisible();
});
