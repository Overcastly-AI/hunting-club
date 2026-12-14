// Notifications refused, and the Android notification channels.
import {
  AndroidImportance,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { connectChat } from '../../chat/chatReceive';
import { createChatStore } from '../../chat/model';
import { ensureNotificationPermission } from '../../permissions/notifications';
import { answerAlerts } from '../../test-utils/alerts';
import { CHAT_DALE, fakeChatRadio } from '../../test-utils/chatFixtures';
import { fakeAway } from '../../test-utils/fakeAway';
import { fakeNotifications } from '../../test-utils/fakeNotifications';
import {
  daleHelp,
  noticeHooks,
  NOT_911,
  overdueEvent,
  safetyNotices,
  settle,
} from '../../test-utils/noticeFixtures';
import { NOW } from '../../test-utils/mapFixtures';
import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import { NOTIFICATION_CHANNELS, setUpNotificationChannels } from '../channels';
import { connectChatNotices } from '../connect';

jest.mock(
  'expo-notifications',
  () => jest.requireActual('../../test-utils/fakeNotifications').fakeNotificationsModule,
);
jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));

noticeHooks();

describe('notifications refused', () => {
  it('posts nothing, never throws, and never asks again', async () => {
    fakeNotifications.allow(false);
    const { client, overdue } = safetyNotices(true);
    const chat = fakeChatRadio();
    const store = createChatStore();
    connectChat(chat, store, () => NOW);
    connectChatNotices(store, { away: fakeAway(true) });
    for (let id = 1; id <= 5; id++) client.hear(daleHelp(id));
    overdue.fire('overdue', { ...overdueEvent, source: 'heard' });
    chat.client.fire('text', {
      packetId: 7,
      to: 0,
      channel: 0,
      rxTime: 0,
      rxSnr: 0,
      from: CHAT_DALE,
      text: 'Seeing deer',
      isDirect: false,
    });
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);
    expect(getPermissionsAsync).toHaveBeenCalled();
    expect(requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('a permission check that fails posts nothing and does not crash', async () => {
    jest.mocked(getPermissionsAsync).mockRejectedValue(new Error('no native module'));
    const { client } = safetyNotices(true);
    client.hear(daleHelp());
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);
  });
});

const os = Platform.OS;

/** The hooks every 'notification channels' group runs. */
function notificationChannelHooks() {
  afterEach(() => {
    Platform.OS = os;
  });
}

describe('notification channels', () => {
  notificationChannelHooks();

  it('one table for both platforms: an iOS banner is an Android heads-up, calm and never critical', () => {
    for (const channel of Object.values(NOTIFICATION_CHANNELS)) {
      // iOS 'active' shows a banner, so Android shows a heads-up (HIGH); never MAX.
      expect(channel.androidImportance).toBe(
        channel.iosInterruptionLevel === 'active' ? AndroidImportance.HIGH : AndroidImportance.LOW,
      );
      expect(`${channel.name} ${channel.description}`).not.toMatch(NOT_911);
    }
  });

  it('Android makes a channel from each row, before the permission prompt too (Android 13+)', async () => {
    Platform.OS = 'android';
    await setUpNotificationChannels();
    expect([...fakeNotifications.channels()].map(([id, c]) => [id, c.importance])).toEqual(
      Object.values(NOTIFICATION_CHANNELS).map((c) => [c.id, c.androidImportance]),
    );
    for (const channel of fakeNotifications.channels().values()) {
      expect(channel).toMatchObject({ sound: 'default', bypassDnd: false });
    }

    fakeNotifications.reset();
    jest.mocked(getPermissionsAsync).mockResolvedValue({ granted: false } as never);
    jest.mocked(requestPermissionsAsync).mockImplementation(async () => {
      // The channels exist by the time Android is asked.
      expect(fakeNotifications.channels().size).toBe(2);
      return { granted: true } as never;
    });
    answerAlerts(PERMISSION_BUTTONS.continue);
    await expect(ensureNotificationPermission()).resolves.toBe(true);
  });

  it('Android: a chat channel made by an older build (DEFAULT, no banner) is replaced by the HIGH one', async () => {
    Platform.OS = 'android';
    await setNotificationChannelAsync('chat', {
      name: 'Chat',
      importance: AndroidImportance.DEFAULT,
    });
    await setUpNotificationChannels();
    expect(fakeNotifications.channels().has('chat')).toBe(false);
    expect(fakeNotifications.channels().get(NOTIFICATION_CHANNELS.chat.id)).toMatchObject({
      name: 'Chat',
      importance: AndroidImportance.HIGH,
    });
  });
});

describe('notification channels', () => {
  notificationChannelHooks();

  it('iOS has no channels: each notice carries its row’s interruption level', async () => {
    Platform.OS = 'ios';
    await setUpNotificationChannels();
    expect(fakeNotifications.channels().size).toBe(0);
  });
});
