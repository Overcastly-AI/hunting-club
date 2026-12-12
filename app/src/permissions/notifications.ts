import { APP_NAME } from '@huntclub/shared/app';
import {
  getPermissionsAsync,
  IosAuthorizationStatus,
  requestPermissionsAsync,
  type NotificationPermissionsStatus,
} from 'expo-notifications';

import { setUpNotificationChannels } from '../notifications/channels';
import { askPermission, type PermissionCopy } from './askPermission';

/**
 * Local notifications only (help requests and overdue alerts raised by the
 * phone itself); there is no push service. iOS and Android 13+ ask the user;
 * older Android grants them at install.
 */
export const NOTIFICATIONS_PERMISSION_COPY: PermissionCopy = {
  askTitle: 'Alerts from your party?',
  askBody:
    `${APP_NAME} shows an alert when someone in your party or club asks for a hand, or when someone is overdue after dark, even if the app is in the background.`,
  deniedTitle: 'Alerts are off',
  deniedBody: `To get alerts, allow notifications for ${APP_NAME} in your phone’s Settings.`,
};

/**
 * How far the phone lets the app's alerts through, read without asking:
 * - `allowed`: shown with sound, on the Lock Screen too.
 * - `quiet`: iOS provisional ("Deliver Quietly"): posted to Notification Center only, with no
 *   sound and nothing on the Lock Screen. Not fully allowed: an alert can be missed.
 * - `ask`: not asked yet (or provisional's upgrade): the app explains, then asks.
 * - `denied`: refused; only Settings changes it.
 */
export type NotificationAccess = 'allowed' | 'quiet' | 'ask' | 'denied';

function accessOf(status: NotificationPermissionsStatus): NotificationAccess {
  const ios = status.ios?.status;
  if (ios !== undefined) {
    if (ios === IosAuthorizationStatus.AUTHORIZED) return 'allowed';
    if (ios === IosAuthorizationStatus.PROVISIONAL) return 'quiet';
    if (ios === IosAuthorizationStatus.NOT_DETERMINED) return 'ask';
    return 'denied';
  }
  if (status.granted) return 'allowed';
  return status.canAskAgain ? 'ask' : 'denied';
}

/** How far the phone lets alerts through now. Never asks. */
export async function notificationAccess(): Promise<NotificationAccess> {
  return accessOf(await getPermissionsAsync());
}

/** Whether the phone takes the app's notifications at all (quietly counts: better than none). Never asks. */
export async function notificationsAllowed(): Promise<boolean> {
  const access = await notificationAccess();
  return access === 'allowed' || access === 'quiet';
}

/** Fully allowed: sound and the Lock Screen. */
const fullyAllowed = async () => (await notificationAccess()) === 'allowed';

export function ensureNotificationPermission(): Promise<boolean> {
  return askPermission({
    copy: NOTIFICATIONS_PERMISSION_COPY,
    // Quiet (iOS provisional) is asked again: iOS then offers full alerts.
    isGranted: fullyAllowed,
    request: async () => {
      // Android 13+ shows its prompt only once the app has a notification channel.
      await setUpNotificationChannels();
      const result = await requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: false },
      });
      return accessOf(result) === 'allowed';
    },
  });
}
