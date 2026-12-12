import { APP_NAME, SUPPORT_EMAIL } from '@huntclub/shared/app';
import { Linking } from 'react-native';

import { appBuild } from '../crash/sentry';
import { MAIL_SCHEME } from './mailScheme';

/**
 * Send feedback (Club tab → About): a new email to us in the phone's own mail app, its subject
 * naming the app and this build. Nothing is sent from the app and no account is needed: the
 * hunter writes and sends it, or not, from their mail app.
 */

/** The email's subject: the app's name and this build's number ("Overcastly feedback (build 7)"). */
export function feedbackSubject(build: string = appBuild().build): string {
  return `${APP_NAME} feedback (build ${build})`;
}

/** The mail app's link: to SUPPORT_EMAIL, with the subject filled in. */
export function feedbackMailUrl(build?: string): string {
  return `${MAIL_SCHEME}:${SUPPORT_EMAIL}?subject=${encodeURIComponent(feedbackSubject(build))}`;
}

/**
 * Opens the new email in the phone's mail app: true once it opened, false when the phone has no
 * mail app (or it would not open), so the row offers the address to copy instead.
 */
export async function openFeedbackMail(): Promise<boolean> {
  const url = feedbackMailUrl();
  try {
    if (!(await Linking.canOpenURL(url))) return false;
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
