// Test helpers for signing in and the signed-in shell, shared by the page and session tests.
import { signInCopy, type CodeChallenge } from '@huntclub/shared';
import { fireEvent, screen, within } from '@testing-library/react';
import { ACCOUNT_LABEL } from '../shell/Account';
import { ADMIN_NAV_LABEL, TAB_BAR_LABEL } from '../shell/shellNav';
import { testCode } from './fakeClubApi';

/** Asks for a sign-in code on the sign-in screen; resolves to the code field. */
export async function requestCode(kind: CodeChallenge['kind'] = 'signIn') {
  fireEvent.change(await screen.findByLabelText(signInCopy.email), {
    target: { value: 'dale@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: signInCopy.sendCode }));
  return screen.findByLabelText(signInCopy.code(kind));
}

/** Signs in with the emailed code (it goes when its last digit lands); resolves once the admin shows. */
export async function signIn() {
  fireEvent.change(await requestCode(), { target: { value: testCode() } });
  await screen.findByRole('navigation', { name: ADMIN_NAV_LABEL });
}

/** The account button (its name is "Account" and the email). */
export const accountButton = () =>
  screen.findByRole('button', { name: new RegExp(`^${ACCOUNT_LABEL}`) });

/**
 * Opens a menu from its trigger with Enter (Radix menus open on pointer down, not click, and
 * jsdom has no PointerEvent; a real press is checked in Chromium by scripts/shoot.ts).
 */
export const pressMenuTrigger = (trigger: HTMLElement) =>
  fireEvent.keyDown(trigger, { key: 'Enter' });

/** Opens the account menu (the sidebar's footer) and returns it. */
export async function openAccountMenu() {
  pressMenuTrigger(await accountButton());
  // Named by its trigger (aria-labelledby): "Account" and who is signed in.
  return screen.findByRole('menu', { name: new RegExp(`^${ACCOUNT_LABEL}`) });
}

/** Signs out from the account menu (on a phone, the More sheet has the same Sign out). */
export async function signOutFromMenu() {
  fireEvent.click(within(await openAccountMenu()).getByRole('menuitem', { name: 'Sign out' }));
}

/** The admin's sidebar navigation. */
export const nav = () => screen.getByRole('navigation', { name: ADMIN_NAV_LABEL });

/** The phone's tab bar. */
export const tabs = () => screen.getByRole('navigation', { name: TAB_BAR_LABEL });
