// X02 on the public site: on a phone (375 px) every control on every page, the invite page (a
// club invite) and the open menu takes a 48 x 48 px tap; words linked inside a sentence are left
// out (tapTargets.ts). Nothing to click to measure. Run at the phone's size whichever project
// runs it. The links the UI review of 2026-12-17 measured under 48 are held to it by their own
// box and a tap at their centre (expectTap): the header's brand, and the footer's FAQ and Terms
// (on /join too). On the home page every link and button outside a sentence is held to it by its
// own box (UI review 2026-12-18).
import { expect, test } from '@playwright/test';
import { APP_NAME } from '@huntclub/shared';
import { MENU_LABEL } from '../../site/src/menu/menu';
import { JOIN_PAGE, ROUTES } from '../../site/src/routes';
import { jobTitle } from '../fixtures';
import { inviteFragment } from '../invites';
import { expectTap, PHONE, smallStandaloneBoxes, smallTargets } from '../tapTargets';

test.use({ viewport: PHONE });

test.describe(jobTitle('X02'), () => {
  for (const path of [...ROUTES.map((r) => r.path), JOIN_PAGE.path]) {
    test(path, async ({ page }) => {
      await page.goto(path === JOIN_PAGE.path ? `${path}${inviteFragment('club')}` : path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      expect(await smallTargets(page)).toEqual([]);
    });
  }

  for (const path of ['/', JOIN_PAGE.path]) {
    test(`${path}: the brand, FAQ and Terms by their own box`, async ({ page }) => {
      await page.goto(path === JOIN_PAGE.path ? `${path}${inviteFragment('club')}` : path);
      await expectTap(page.getByRole('banner').getByRole('link', { name: APP_NAME }));
      const footer = page.getByRole('navigation', { name: 'Footer' });
      for (const name of ['FAQ', 'Terms'])
        await expectTap(footer.getByRole('link', { name, exact: true }));
    });
  }

  // UI review 2026-12-18: every link and button outside a sentence on the home page (one alone in
  // a div: "See how clubs use it", "Which radio?", "Read the Privacy Policy", "All questions") is
  // 48 x 48 by its own box, not only by its hit area.
  test('/: every link and button outside a sentence by its own box', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await smallStandaloneBoxes(page)).toEqual([]);
  });

  test('the menu', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: MENU_LABEL }).click();
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });
});
