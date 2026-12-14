// Party texts and direct messages as notifications, and the Chat tab's unread count.

import { groupConversation } from '../../chat/model';
import { CHAT_DALE, incomingText, PACKET_META } from '../../test-utils/chatFixtures';
import { fakeAway } from '../../test-utils/fakeAway';
import { fakeNotifications } from '../../test-utils/fakeNotifications';
import { chatNotices, noticeHooks, settle, unreadChat } from '../../test-utils/noticeFixtures';
import { NOW } from '../../test-utils/mapFixtures';
import { ME } from '../../test-utils/safetyRadioFakes';
import { NOTIFICATION_CHANNELS } from '../channels';
import { NOTICES } from '../notices';
import { postNotice } from '../post';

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

describe('party texts and direct messages as notifications', () => {
  it('posts party texts and direct messages in the background, each packet once', async () => {
    const { client } = chatNotices(true);
    client.fire('text', { ...PACKET_META, from: CHAT_DALE, text: 'Seeing deer', isDirect: false });
    client.fire('text', { ...PACKET_META, from: CHAT_DALE, text: 'Seeing deer', isDirect: false });
    client.fire('text', {
      ...PACKET_META,
      packetId: 8,
      from: CHAT_DALE,
      text: 'Meet me',
      isDirect: true,
    });
    await settle();
    expect(
      fakeNotifications.posts().map((p) => [p.content.title, p.content.body, p.trigger]),
    ).toEqual([
      ['Dale · Party', 'Seeing deer', { channelId: NOTIFICATION_CHANNELS.chat.id }],
      ['Dale', 'Meet me', { channelId: NOTIFICATION_CHANNELS.chat.id }],
    ]);
  });

  it('leaving the party takes back its texts’ notices; direct messages keep theirs', async () => {
    const { client, store } = chatNotices(true);
    client.fire('text', { ...PACKET_META, from: CHAT_DALE, text: 'Seeing deer', isDirect: false });
    client.fire('text', {
      ...PACKET_META,
      packetId: 8,
      from: CHAT_DALE,
      text: 'Meet me',
      isDirect: true,
    });
    await settle();
    expect(fakeNotifications.shown()).toHaveLength(2);

    store.forget(groupConversation('party'));
    await settle();
    expect(fakeNotifications.shown().map((n) => n.content.body)).toEqual(['Meet me']);
  });
});

describe('party texts and direct messages as notifications', () => {
  it('takes back every party notice on the phone, however old (beyond the chat it keeps)', async () => {
    const { store } = chatNotices(true);
    // Posted in an earlier app run, for texts the chat no longer holds; then one this run.
    const away = fakeAway(true);
    const old = (messageId: number) => incomingText(groupConversation('party'), messageId, NOW);
    for (const item of [old(1), old(2)]) await postNotice(NOTICES.chat(item), { away });
    const startOfRun = Date.now() + 1;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(startOfRun + 1);
    await postNotice(NOTICES.chat(old(3)), { away });
    clock.mockRestore();
    expect(fakeNotifications.shown()).toHaveLength(3);

    // At the start: only what was posted before the current party.
    store.forget(groupConversation('party'), startOfRun);
    await settle();
    expect(fakeNotifications.shown().map((n) => n.identifier)).toEqual([old(3).id]);
    // Left: all of it.
    store.forget(groupConversation('party'));
    await settle();
    expect(fakeNotifications.shown()).toEqual([]);
  });
});

describe('party texts and direct messages as notifications', () => {
  it('posts nothing in the foreground, nor for our own texts or the whole club', async () => {
    const inFront = chatNotices(false);
    inFront.client.fire('text', {
      ...PACKET_META,
      from: CHAT_DALE,
      text: 'Seeing deer',
      isDirect: false,
    });
    const away = chatNotices(true);
    away.store.add({
      kind: 'text',
      id: 'text:1:1',
      from: 1,
      messageId: 1,
      conversation: groupConversation('club'),
      fromName: 'Sam',
      mine: false,
      text: 'Club meeting',
      at: NOW,
    });
    away.store.add({
      kind: 'text',
      id: 'text:2:2',
      from: ME,
      messageId: 2,
      conversation: groupConversation('party'),
      fromName: 'Me',
      mine: true,
      text: 'On my way',
      at: NOW,
    });
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);
  });
});

describe('the Chat tab’s unread count', () => {
  it('counts two party texts, and clears when the Party conversation is shown', () => {
    const { client, unread } = unreadChat();
    client.fire('text', { ...PACKET_META, from: CHAT_DALE, text: 'Seeing deer', isDirect: false });
    client.fire('text', {
      ...PACKET_META,
      packetId: 8,
      from: CHAT_DALE,
      text: 'Big one',
      isDirect: false,
    });
    client.fire('text', {
      ...PACKET_META,
      packetId: 8,
      from: CHAT_DALE,
      text: 'Big one',
      isDirect: false,
    });
    expect(unread.total()).toBe(2);
    expect(unread.count(groupConversation('party'))).toBe(2);
    unread.view(groupConversation('party'));
    expect(unread.total()).toBe(0);
  });

  it('does not count what arrives on screen, but does while the app is away', () => {
    const { client, unread, state } = unreadChat();
    unread.view(groupConversation('party'));
    client.fire('text', { ...PACKET_META, from: CHAT_DALE, text: 'Seeing deer', isDirect: false });
    expect(unread.total()).toBe(0);
    state.set(true);
    client.fire('text', {
      ...PACKET_META,
      packetId: 8,
      from: CHAT_DALE,
      text: 'Big one',
      isDirect: false,
    });
    expect(unread.total()).toBe(1);
    // Back in the app on the Party conversation: read.
    state.set(false);
    expect(unread.total()).toBe(0);
  });
});
