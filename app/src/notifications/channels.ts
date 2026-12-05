import {
  AndroidImportance,
  setNotificationChannelAsync,
  type InterruptionLevel,
} from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * The phone's own notifications (no push server): what each kind of notice is called in the
 * phone's settings and how loudly it may arrive. One table for both platforms: Android makes a
 * channel from each row; iOS has no channels, so each notice carries its row's interruption level.
 *
 * Default system sound only, and never iOS "critical" or "time-sensitive": the sound and the iOS
 * level are open owner decision O5 (time-sensitive also needs an entitlement this app hasn't got).
 * Nothing here may sound or read like an emergency call.
 */
export type NotificationChannel = {
  /** Android channel id (fixed once shipped: Android keeps a channel's settings by id). */
  id: string;
  /** Shown in the phone's notification settings. */
  name: string;
  description: string;
  androidImportance: AndroidImportance;
  iosInterruptionLevel: Extract<InterruptionLevel, 'active' | 'passive'>;
};

export const NOTIFICATION_CHANNELS = {
  /** Ask for a Hand and overdue alerts from your party or club, and your own "Still out?". */
  safety: {
    id: 'party-alerts',
    name: 'Ask for a Hand and overdue',
    description:
      'When someone in your party or club asks for a hand or hasn’t checked out, and your own “Still out?” after sunset.',
    androidImportance: AndroidImportance.HIGH,
    iosInterruptionLevel: 'active',
  },
  /** Party texts and direct messages. */
  chat: {
    id: 'chat',
    name: 'Chat',
    description: 'Texts to your party and direct messages.',
    androidImportance: AndroidImportance.DEFAULT,
    iosInterruptionLevel: 'active',
  },
} as const satisfies Record<string, NotificationChannel>;

export type ChannelName = keyof typeof NOTIFICATION_CHANNELS;

/**
 * Makes the Android channels (a no-op on iOS). Safe to call often. Android 13+ shows the
 * notification permission prompt only once a channel exists, so this runs before asking too.
 */
export async function setUpNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Promise.all(
      Object.values(NOTIFICATION_CHANNELS).map((c: NotificationChannel) =>
        setNotificationChannelAsync(c.id, {
          name: c.name,
          description: c.description,
          importance: c.androidImportance,
          sound: 'default',
        }),
      ),
    );
  } catch {
    // Notifications are extra: the in-app alerts still show.
  }
}
