// X02 on the public site: on a phone (375 px) every control on every page, the invite page (a
// club invite) and the open menu takes a 48 x 48 px tap; words linked inside a sentence are left
// out (tapTargets.ts). Nothing to click to measure. Run at the phone's size whichever project
// runs it.
import { expect, test } from '@playwright/test';
import { MENU_LABEL } from '../../site/src/menu/menu';
import { JOIN_PAGE, ROUTES } from '../../site/src/routes';
import { jobTitle } from '../fixtures';
import { inviteFragment } from '../invites';
import { PHONE, smallTargets } from '../tapTargets';

test.use({ viewport: PHONE });

test.describe(jobTitle('X02'), () => {
  for (const path of [...ROUTES.map((r) => r.path), JOIN_PAGE.path]) {
    test(path, async ({ page }) => {
      await page.goto(path === JOIN_PAGE.path ? `${path}${inviteFragment('club')}` : path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      expect(await smallTargets(page)).toEqual([]);
    });
  }

  test('the menu', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: MENU_LABEL }).click();
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });
});
