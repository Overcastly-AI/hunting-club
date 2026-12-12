import type { OverdueMonitor } from '@huntclub/core';
import type { LatLon, Unsubscribe } from '@huntclub/mesh';
import { promised } from '@huntclub/shared';
import {
  addNotificationResponseReceivedListener,
  clearLastNotificationResponseAsync,
  getLastNotificationResponseAsync,
  setNotificationHandler,
  type NotificationResponse,
} from 'expo-notifications';
import { Vibration } from 'react-native';

import type { ChatItem, ChatStore } from '../chat/model';
import type { Audience } from '../domain/audience';
import type { AlertStore } from '../safety/alerts';
import { helpKey, onStoppedAsking, type SafetyRadio } from '../safety/SafetyRadio';
import { appAway, type AwayState } from './away';
import { setUpNotificationChannels } from './channels';
import { NOTICES, stillOutNoticeId, type IncomingChat } from './notices';
import { cancelNoticeAhead, postNotice, withdrawChatNotices, withdrawNotice } from './post';

type Deps = { away?: AwayState; now?: () => number; vibrate?: (ms: number) => void };

/**
 * One short buzz for someone's Ask for a Hand heard while the app is on screen (the board keeps the
 * screen on at the stand, where no notice sounds). One pulse, the same on iOS and Android (iOS
 * keeps its own fixed length): calm, never a siren-like pattern or a repeat.
 */
export const HELP_ON_SCREEN_BUZZ_MS = 300;

const buzz = (ms: number) => {
  try {
    Vibration.vibrate(ms);
  } catch {
    // A buzz is extra: the in-app alert is the record.
  }
};

/**
 * Others' Ask for a Hand and overdue alerts, as notices while the hunter is away from the app; an
 * Ask for a Hand heard while the app is on screen gets one short buzz instead (its alert shows).
 * Each alert is considered once, when it first reaches the store: one shown on screen is never
 * posted later, a request heard again is the same alert (HelpInbox and the store de-duplicate it),
 * and one brought back after a relaunch (heard before this app run) was dealt with in that run.
 */
export function connectAlertNotices(
  store: AlertStore,
  me: () => LatLon | undefined,
  { away = appAway, now = Date.now, vibrate = buzz }: Deps = {},
): Unsubscribe {
  const startedAt = now();
  const considered = new Set(store.getSnapshot().map((a) => a.key));
  const check = () => {
    for (const alert of store.getSnapshot()) {
      if (considered.has(alert.key)) continue;
      considered.add(alert.key);
      if (alert.seen || alert.heardAt < startedAt) continue;
      if (alert.kind === 'help' && !away.isAway()) vibrate(HELP_ON_SCREEN_BUZZ_MS);
      void postNotice(NOTICES.alert(alert, me()), { away });
    }
  };
  check();
  return store.subscribe(check);
}

/**
 * Takes an Ask for a Hand's notice off the phone (shown, or not yet shown) once it needs nothing
 * more from the hunter: they answered it in the app, the asker ended it, or the hunter closed it
 * in the app. Its notice id is the alert's key. The in-app alert is not touched.
 */
export function connectHelpNoticeWithdrawal(helpInbox: SafetyRadio['helpInbox']): Unsubscribe {
  const withdraw = (help: Parameters<typeof helpKey>[0]) => void withdrawNotice(helpKey(help));
  const offs = [helpInbox.on('answered', withdraw), onStoppedAsking(helpInbox, withdraw)];
  return () => offs.forEach((off) => off());
}

/**
 * Our own "Still out?" on a locked phone. When the hunter leaves the app while checked in, the
 * prompt is handed to the system for the deadline: a suspended app (iOS) runs no timers, so the
 * system shows it on time. The prompt raised while away is posted too, under the same id, so it
 * shows once either way. Coming back to the app, or answering, takes it back: the app shows the
 * prompt itself.
 */
export function connectStillOutNotices(
  overdue: Pick<OverdueMonitor, 'on' | 'upcomingSelfPrompt'>,
  audience: Audience,
  { away = appAway }: Pick<Deps, 'away'> = {},
): Unsubscribe {
  const handed = new Set<string>();
  const withdrawAll = () => {
    handed.forEach((id) => void withdrawNotice(id));
    handed.clear();
  };
  const handAhead = () => {
    const next = overdue.upcomingSelfPrompt;
    if (!next) return;
    const notice = NOTICES.stillOut(next, audience);
    handed.add(notice.id);
    void postNotice(notice, { at: next.overdueAt, away });
  };
  if (away.isAway()) handAhead();
  const offs = [
    away.onChange((isAway) => (isAway ? handAhead() : withdrawAll())),
    overdue.on('selfPrompt', (prompt) => {
      if (!away.isAway()) return;
      const notice = NOTICES.stillOut(prompt, audience);
      handed.add(notice.id);
      // Shown already from the system: not again. Not shown yet (Android may deliver it late):
      // this one goes now instead.
      void cancelNoticeAhead(stillOutNoticeId(prompt)).then(() => postNotice(notice, { away }));
    }),
    overdue.on('selfPromptCleared', withdrawAll),
  ];
  return () => offs.forEach((off) => off());
}

const isIncomingChat = (item: ChatItem): item is IncomingChat =>
  item.kind !== 'system' && !item.mine;

/** Whether a message gets a notice: party texts and direct messages, not the whole club's. */
const noticeWorthy = (item: IncomingChat) =>
  item.conversation === 'group:party' || item.conversation.startsWith('direct:');

const posted = (item: ChatItem): item is IncomingChat => isIncomingChat(item) && noticeWorthy(item);

/**
 * Party texts and direct messages as quieter notices while away. The chat store adds each
 * message once (sender and message id), so a packet heard twice posts once. A conversation
 * forgotten (a party left, or an old party's chat at the start) takes its messages' notices back
 * off the phone, all of them, not only those of the messages the chat still holds.
 */
export function connectChatNotices(
  chat: Pick<ChatStore, 'onChange'>,
  { away = appAway }: Pick<Deps, 'away'> = {},
): Unsubscribe {
  return chat.onChange((change) => {
    if (change.type === 'forget') {
      void withdrawChatNotices(change.conversation, change.before);
      return;
    }
    if (change.type !== 'add' || !posted(change.item)) return;
    void postNotice(NOTICES.chat(change.item), { away });
  });
}

/** The app screen a tapped notice asked for: one of our own in-app paths. */
function noticeUrl(response: NotificationResponse | null): string | undefined {
  const url = response?.notification.request.content.data?.url;
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : undefined;
}

/**
 * Sets up the phone's notifications for this app run: the Android channels, no system banner
 * while the app is on screen (it shows its own alerts), and a tap opening the notice's screen,
 * including the tap that launched the app.
 */
export function connectNoticeTaps(
  open: (url: string) => void,
  { away = appAway }: Pick<Deps, 'away'> = {},
): Unsubscribe {
  void setUpNotificationChannels();
  let lastHandled: string | undefined;
  const handle = (response: NotificationResponse | null) => {
    const url = noticeUrl(response);
    const id = response?.notification.request.identifier;
    if (!url || id === lastHandled) return;
    lastHandled = id;
    open(url);
  };
  try {
    setNotificationHandler({
      handleNotification: () =>
        promised(() => {
          const show = away.isAway();
          return {
            shouldShowBanner: show,
            shouldShowList: show,
            shouldPlaySound: show,
            shouldSetBadge: false,
          };
        }),
    });
    const sub = addNotificationResponseReceivedListener(handle);
    void getLastNotificationResponseAsync()
      .then((response) => {
        handle(response);
        return clearLastNotificationResponseAsync();
      })
      .catch(() => undefined);
    return () => {
      sub.remove();
      setNotificationHandler(null);
    };
  } catch {
    return () => undefined;
  }
}
