import type {
  Notification,
  NotificationChannelInput,
  NotificationHandler,
  NotificationRequestInput,
  NotificationResponse,
} from 'expo-notifications';

/**
 * Stand-in for expo-notifications: a phone's notification centre in memory. Use with
 * `jest.mock('expo-notifications', () => jest.requireActual('…/test-utils/fakeNotifications').fakeNotificationsModule)`.
 * Script `getPermissionsAsync` / `requestPermissionsAsync` per test (or `allowNotifications`), and
 * read and drive the rest through `fakeNotifications`. Call `fakeNotifications.reset()` before each.
 */

/** A notice the app asked for: shown now, or handed ahead to the system for a time. */
type Request = {
  identifier: string;
  content: NotificationRequestInput['content'];
  trigger: unknown;
  /** When the app posted it (ms): the notification's `date`. */
  postedAt: number;
};

const shown = new Map<string, Request>();
const ahead = new Map<string, Request>();
const channels = new Map<string, NotificationChannelInput>();
const tapListeners = new Set<(response: NotificationResponse) => void>();
let posts: Request[] = [];
let launchResponse: NotificationResponse | null = null;
let handler: NotificationHandler | null = null;

const isAhead = (trigger: unknown) =>
  typeof trigger === 'object' && trigger !== null && 'date' in trigger;

const notification = (request: Request): Notification =>
  ({ date: request.postedAt, request }) as unknown as Notification;

const response = (request: Request): NotificationResponse =>
  ({
    notification: notification(request),
    actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
  }) as NotificationResponse;

function requestOf(id: string): Request {
  const request = shown.get(id) ?? ahead.get(id) ?? posts.find((p) => p.identifier === id);
  if (!request) throw new Error(`No notification ${id}`);
  return request;
}

/** The module's own enums, from its plain-JavaScript type files. */
const { AndroidImportance } = jest.requireActual(
  'expo-notifications/build/NotificationChannelManager.types',
);
const { SchedulableTriggerInputTypes } = jest.requireActual(
  'expo-notifications/build/Notifications.types',
);

export const fakeNotificationsModule = {
  IosAuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3 },
  AndroidImportance,
  SchedulableTriggerInputTypes,
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(async (id: string, channel: NotificationChannelInput) => {
    channels.set(id, channel);
    return channel;
  }),
  deleteNotificationChannelAsync: jest.fn(async (id: string) => {
    channels.delete(id);
  }),
  scheduleNotificationAsync: jest.fn(async (input: NotificationRequestInput) => {
    const request: Request = {
      identifier: input.identifier ?? `n${posts.length}`,
      content: input.content,
      trigger: input.trigger,
      postedAt: Date.now(),
    };
    posts.push(request);
    (isAhead(input.trigger) ? ahead : shown).set(request.identifier, request);
    return request.identifier;
  }),
  getPresentedNotificationsAsync: jest.fn(async () => [...shown.values()].map(notification)),
  cancelScheduledNotificationAsync: jest.fn(async (id: string) => {
    ahead.delete(id);
  }),
  dismissNotificationAsync: jest.fn(async (id: string) => {
    shown.delete(id);
  }),
  setNotificationHandler: jest.fn((next: NotificationHandler | null) => {
    handler = next;
  }),
  addNotificationResponseReceivedListener: jest.fn(
    (listener: (response: NotificationResponse) => void) => {
      tapListeners.add(listener);
      return { remove: () => tapListeners.delete(listener) };
    },
  ),
  getLastNotificationResponseAsync: jest.fn(async () => launchResponse),
  clearLastNotificationResponseAsync: jest.fn(async () => {
    launchResponse = null;
  }),
};

/** Reads and drives the fake notification centre. */
export const fakeNotifications = {
  /** Every notice the app posted or handed ahead, in order. */
  posts: (): readonly Request[] => posts,
  /** Notices on the phone now (shown and not dismissed). */
  shown: (): readonly Request[] => [...shown.values()],
  /** Notices handed to the system for later and not taken back. */
  ahead: (): readonly Request[] => [...ahead.values()],
  channels: () => channels,
  /** The system shows a notice handed ahead (its time came). */
  deliverAhead(id: string) {
    const request = requestOf(id);
    ahead.delete(id);
    shown.set(id, request);
  },
  /** The hunter taps a notice while the app is running. */
  tap(id: string) {
    const r = response(requestOf(id));
    tapListeners.forEach((l) => l(r));
  },
  /** The app was launched by tapping this notice. */
  launchedFrom(id: string) {
    launchResponse = response(requestOf(id));
  },
  /** Whether the app's handler would show a notice that arrives now (app in front or not). */
  async wouldShow(): Promise<boolean> {
    if (!handler) return true;
    const behavior = await handler.handleNotification(notification(posts[0]!));
    return behavior.shouldShowBanner || behavior.shouldShowList;
  },
  /** Notifications allowed (or refused) on this phone. */
  allow(granted: boolean) {
    fakeNotificationsModule.getPermissionsAsync.mockResolvedValue({ granted });
  },
  reset() {
    shown.clear();
    ahead.clear();
    channels.clear();
    tapListeners.clear();
    posts = [];
    launchResponse = null;
    handler = null;
    Object.values(fakeNotificationsModule).forEach((value) => {
      if (jest.isMockFunction(value)) value.mockClear();
    });
    fakeNotificationsModule.getPermissionsAsync.mockReset();
    fakeNotificationsModule.requestPermissionsAsync.mockReset();
  },
};
