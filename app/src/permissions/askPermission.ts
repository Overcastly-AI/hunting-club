import { Linking } from 'react-native';

import { confirm, DIALOG_BUTTONS } from '../ui/dialogs';

/**
 * The one flow for every runtime permission (location, Bluetooth, …):
 * 1. explain in plain language, with "Not now" as a way out;
 * 2. show the system prompt;
 * 3. if the system refused, explain how to fix it and offer to open Settings.
 * Each feature supplies only its words and its platform request.
 */
export type PermissionCopy = {
  /** Shown before the system prompt. */
  askTitle: string;
  askBody: string;
  /** Shown after a refusal, with an "Open Settings" button. */
  deniedTitle: string;
  deniedBody: string;
};

/** Button words shared by every permission dialog. */
export const PERMISSION_BUTTONS = {
  continue: 'Continue',
  notNow: DIALOG_BUTTONS.notNow,
  openSettings: 'Open Settings',
  ok: DIALOG_BUTTONS.ok,
} as const;

/** What is off and the one place that puts it right: its title, body, button and opener. */
export type FixOffer = { title: string; body: string; open: string; run: () => unknown };

/** Explains what is off and offers to open the place that puts it right. */
export async function offerFix({ title, body, open, run }: FixOffer): Promise<void> {
  if (await confirm(title, body, open)) await run();
}

/** Explains a refusal and offers to open the app's page in Settings. */
export function offerSettings(copy: PermissionCopy): Promise<void> {
  return offerFix({
    title: copy.deniedTitle,
    body: copy.deniedBody,
    open: PERMISSION_BUTTONS.openSettings,
    run: () => Linking.openSettings(),
  });
}

/**
 * What the system said: allowed, refused for good (only Settings changes it now), or `askAgain`:
 * refused this time, and the system will ask again next time (Android's plain "Don't allow"), so
 * Settings is not offered.
 */
export type SystemAnswer = boolean | 'askAgain';

export type AskPermissionOptions = {
  copy: PermissionCopy;
  /** Skip the explanation when the permission is already granted. */
  isGranted?: () => Promise<boolean>;
  /** Shows the system prompt(s); resolves true if granted (SystemAnswer). */
  request: () => Promise<SystemAnswer>;
};

/** Runs explain → system prompt → offer Settings. Resolves true if granted. */
export async function askPermission({
  copy,
  isGranted,
  request,
}: AskPermissionOptions): Promise<boolean> {
  if (isGranted && (await isGranted())) return true;
  if (!(await confirm(copy.askTitle, copy.askBody, PERMISSION_BUTTONS.continue))) return false;
  const answer = await request();
  if (answer === true) return true;
  if (answer === false) await offerSettings(copy);
  return false;
}
