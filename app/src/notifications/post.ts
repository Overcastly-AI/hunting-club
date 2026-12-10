import {
  SchedulableTriggerInputTypes,
  cancelScheduledNotificationAsync,
  dismissNotificationAsync,
  getPresentedNotificationsAsync,
  scheduleNotificationAsync,
  type NotificationTriggerInput,
} from 'expo-notifications';

import { chatHrefConversation } from '../chat/routes';
import type { ConversationKey } from '../chat/model';
import { notificationsAllowed } from '../permissions/notifications';
import { appAway, type AwayState } from './away';
import { NOTIFICATION_CHANNELS } from './channels';
import type { Notice } from './notices';

export type PostOptions = {
  /** Hand it to the system for this time (ms) instead of posting it now. */
  at?: number;
  away?: AwayState;
};

/**
 * The one way the app posts a notification. Only while the hunter is away from the app (the
 * in-app alert shows otherwise; a notice handed ahead to the system for later is the exception),
 * only if notifications are allowed (it never asks: onboarding does, once), and never twice for
 * the same notice. Resolves true if it was posted or scheduled. Never throws: a notice is extra,
 * the in-app alert is the record. Never logs the notice: it can hold what someone typed.
 */
export async function postNotice(notice: Notice, opts: PostOptions = {}): Promise<boolean> {
  const away = opts.away ?? appAway;
  if (opts.at === undefined && !away.isAway()) return false;
  try {
    if (!(await notificationsAllowed())) return false;
    const presented = await getPresentedNotificationsAsync();
    if (presented.some((n) => n.request.identifier === notice.id)) return false;
    const channel = NOTIFICATION_CHANNELS[notice.channel];
    const trigger: NotificationTriggerInput =
      opts.at === undefined
        ? { channelId: channel.id }
        : { type: SchedulableTriggerInputTypes.DATE, date: opts.at, channelId: channel.id };
    await scheduleNotificationAsync({
      identifier: notice.id,
      content: {
        title: notice.title,
        body: notice.body,
        data: { url: notice.url },
        sound: 'default',
        interruptionLevel: channel.iosInterruptionLevel,
      },
      trigger,
    });
    return true;
  } catch {
    return false;
  }
}

/** Takes back a notice handed ahead to the system that hasn't shown yet. */
export function cancelNoticeAhead(id: string): Promise<void> {
  return quietly(() => cancelScheduledNotificationAsync(id));
}

/** Takes back a notice: not yet shown (handed ahead), or shown and still on the phone. */
export async function withdrawNotice(id: string): Promise<void> {
  await Promise.all([cancelNoticeAhead(id), quietly(() => dismissNotificationAsync(id))]);
}

/**
 * Takes every notice of `conversation`'s messages still on the phone off it (with `before`, ms,
 * only those posted before then), however old: the phone's notification centre is asked, not the
 * chat's newest messages. A notice's conversation is in the link it opens (chatHref).
 */
export async function withdrawChatNotices(
  conversation: ConversationKey,
  before = Infinity,
): Promise<void> {
  try {
    const presented = await getPresentedNotificationsAsync();
    const ours = presented.filter(
      (n) => n.date < before && chatHrefConversation(n.request.content.data?.url) === conversation,
    );
    await Promise.all(
      ours.map((n) => quietly(() => dismissNotificationAsync(n.request.identifier))),
    );
  } catch {
    // The notification centre could not be read: nothing to take back.
  }
}

async function quietly(task: () => Promise<unknown>): Promise<void> {
  try {
    await task();
  } catch {
    // Already gone.
  }
}
