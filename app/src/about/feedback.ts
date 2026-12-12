import { FEEDBACK_EMAIL } from '@huntclub/shared/app';
import { Linking } from 'react-native';

import { appBuild } from '../crash/sentry';
import { MAIL_SCHEME } from './mailScheme';

/**
 * Send feedback (Club tab → About): a new email to us in the phone's own mail app, its subject
 * and body from FEEDBACK_EMAIL (@huntclub/shared/app) with this version and build. Nothing is
 * sent from the app and no account is needed: the hunter writes and sends it, or not, from their
 * mail app.
 */

/** The mail app's link: to FEEDBACK_EMAIL.to, with the subject and the body template filled in. */
export function feedbackMailUrl(app: { version: string; build: string } = appBuild()): string {
  const subject = encodeURIComponent(FEEDBACK_EMAIL.subject(app.build));
  const body = encodeURIComponent(FEEDBACK_EMAIL.body(app));
  return `${MAIL_SCHEME}:${FEEDBACK_EMAIL.to}?subject=${subject}&body=${body}`;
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
