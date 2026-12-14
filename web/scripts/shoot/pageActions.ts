// What the shots do on the shell and the admin pages: sign-in's code step, invites, the account and
// club menus or the phone's More sheet, Map packs' build, Harvests' range, Club settings' Danger zone.
import { TAB_BAR_MEDIA } from '@huntclub/design';
import { CLUB_SWITCHER, DELETE_CLUB, signInCopy } from '@huntclub/shared';
import { sampleClubRecords } from '@huntclub/shared/sample';
import { UI_KIT_HASH } from '../../src/kit/routes';
import { type Page } from './types';

export const openInvite = async (page: Page) => {
  await page.getByRole('button', { name: 'Invite members' }).click();
  await page.getByRole('button', { name: 'Create invite link' }).click();
  await page.waitForSelector('dialog[open] [data-slot="qr-code"] svg');
};
/** Sign-in's second step: an email sent, the code field showing. */
export const codeStep = async (page: Page) => {
  await page.getByRole('textbox', { name: signInCopy.email }).fill('dale@example.com');
  await page.getByRole('button', { name: signInCopy.sendCode }).click();
  await page.waitForSelector('input[autocomplete="one-time-code"]');
};

/** The club switcher (beside the sidebar), or the More sheet that holds the club on a phone. */
export const openClubSwitcher = async (page: Page) => {
  if (await tabBarShown(page)) return openMore(page);
  await page.getByRole('button', { name: /Club:/ }).click();
  await page.waitForTimeout(250);
};

/** Map packs with the build Dialog open: the basemap and its estimate. */
export const openBuild = async (page: Page) => {
  await page.getByRole('button', { name: 'Build map pack' }).click();
  await page.waitForSelector('dialog[open] [data-slot="fact-list"]');
};
/** Map packs right after Start building: the new pack building, Build map pack off. */
export const buildPack = async (page: Page) => {
  await openBuild(page);
  await page.getByRole('button', { name: 'Start building' }).click();
  await page.waitForSelector('[data-slot="badge"]:has-text("Being built")');
  const off = await page.evaluate<boolean>(
    `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Build map pack')).disabled`,
  );
  if (!off) throw new Error('Build map pack is still on while a pack is being built');
};
/** Harvests with a custom range picked: the two date fields after the season preset. */
export const customRange = async (page: Page) => {
  await page.evaluate(
    `(() => { const s = [...document.querySelectorAll('label')].find((l) => l.textContent === 'Season').control; s.value = 'custom'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`,
  );
  await page.waitForSelector('input[type="date"]');
};
/** True when the phone's tab bar shows (the account and the club are then in its More sheet). */
export const tabBarShown = (page: Page) =>
  page.evaluate<boolean>(
    `!!document.querySelector('[data-slot="shell-tab-bar"]')?.getClientRects().length`,
  );
/** The account menu (beside the sidebar), or the More sheet that holds the account on a phone. */
export const openAccount = async (page: Page) => {
  if (await tabBarShown(page)) return openMore(page);
  await page.getByRole('button', { name: /^Account/ }).click();
  await page.waitForTimeout(250);
};

/** The phone's More sheet (the tab bar's last tab). */
export const openMore = async (page: Page) => {
  await page.getByRole('button', { name: /^More/ }).click();
  await page.waitForTimeout(250);
};
/** The sidebar folded to its icon rail (Ctrl+B). */
export const collapse = async (page: Page) => {
  await page.keyboard.press('Control+b');
  await page.waitForTimeout(300);
};
/** The UI kit's primitives in the shell's review: a default Button among them. */
export const UI_KIT = { path: UI_KIT_HASH, ready: '[data-slot="button"]' };

/** Presses a Danger zone button on Club settings; `typeName` types the club's name to confirm. */
export const pressDanger =
  (action: string, typeName = false) =>
  async (page: Page): Promise<void> => {
    await page.getByRole('button', { name: action }).click();
    await page.waitForTimeout(250);
    if (typeName) {
      const name = sampleClubRecords().club.name;
      await page.getByRole('textbox', { name: DELETE_CLUB.typeLabel(name) }).fill(name);
      await page.waitForTimeout(100);
    }
  };

/** Opens the club switcher (job A19): its menu beside the sidebar, or the phone's More sheet. */
export const openClubs = async (page: Page): Promise<'button' | 'menuitem'> => {
  if (await page.evaluate<boolean>(`matchMedia(${JSON.stringify(TAB_BAR_MEDIA)}).matches`)) {
    await openMore(page);
    return 'button';
  }
  await page.getByRole('button', { name: new RegExp(`^${CLUB_SWITCHER.label}:`) }).click();
  await page.waitForTimeout(250);
  return 'menuitem';
};
/** Create another club from the switcher: My club's create form. */
export const createAnother = async (page: Page): Promise<void> => {
  const role = await openClubs(page);
  await page.getByRole(role, { name: CLUB_SWITCHER.createAnother }).click();
  await page.waitForTimeout(400);
};
