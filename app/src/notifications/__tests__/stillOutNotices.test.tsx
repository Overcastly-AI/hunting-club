// Our own "Still out?" as a notification, and what a tap on a notification opens.
import { render, screen } from '@testing-library/react-native';

import { ChatRadioContext } from '../../chat/ChatRadio';
import { connectChat } from '../../chat/chatReceive';
import { ChatScreen, openingFor } from '../../chat/ChatScreen';
import { createChatStore, directConversation } from '../../chat/model';
import { CHAT_ROUTE, conversationParam } from '../../chat/routes';
import { CHAT_DALE, fakeChatRadio } from '../../test-utils/chatFixtures';
import { fakeAway } from '../../test-utils/fakeAway';
import { fakeNotifications } from '../../test-utils/fakeNotifications';
import {
  daleHelp,
  noticeHooks,
  safetyNotices,
  settle,
  stillOutNotices,
  stillOutPrompt,
} from '../../test-utils/noticeFixtures';
import { NOW } from '../../test-utils/mapFixtures';
import { DALE } from '../../test-utils/safetyRadioFakes';
import { connectChatNotices, connectNoticeTaps } from '../connect';
import { SAFETY_NOTICE_ROUTE, stillOutNoticeId } from '../notices';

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

describe('our own "Still out?" as a notification', () => {
  it('posts the prompt raised in the background, not in the foreground', async () => {
    const inFront = stillOutNotices(false);
    inFront.overdue.fire('selfPrompt', stillOutPrompt);
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);

    const away = stillOutNotices(true);
    away.overdue.fire('selfPrompt', stillOutPrompt);
    await settle();
    const [post] = fakeNotifications.posts();
    expect(post!.content.title).toBe('Still out?');
    expect(post!.content.body).toMatch(
      /^Extend or check out\. If you don’t answer by .+, your party gets an overdue alert\.$/,
    );
    expect(post!.content.body).not.toMatch(/shooting hours/i);
    expect(post!.content.data).toEqual({ url: SAFETY_NOTICE_ROUTE });
  });

  it('hands the prompt to the system for the deadline on leaving the app, and takes it back on return', async () => {
    const { overdue, state } = stillOutNotices(false);
    overdue.upcomingSelfPrompt = stillOutPrompt;
    state.set(true);
    await settle();
    expect(fakeNotifications.ahead()).toEqual([
      expect.objectContaining({
        identifier: stillOutNoticeId(stillOutPrompt),
        trigger: expect.objectContaining({ date: stillOutPrompt.overdueAt }),
      }),
    ]);
    state.set(false);
    await settle();
    expect(fakeNotifications.ahead()).toEqual([]);
  });
});

describe('our own "Still out?" as a notification', () => {
  it('shows once when the system showed it and the app then raised it too, and goes when answered', async () => {
    const { overdue, state } = stillOutNotices(false);
    overdue.upcomingSelfPrompt = stillOutPrompt;
    state.set(true);
    await settle();
    fakeNotifications.deliverAhead(stillOutNoticeId(stillOutPrompt));
    overdue.fire('selfPrompt', stillOutPrompt);
    await settle();
    expect(fakeNotifications.posts()).toHaveLength(1);
    expect(fakeNotifications.shown()).toHaveLength(1);

    overdue.fire('selfPromptCleared', { reason: 'extended' });
    await settle();
    expect(fakeNotifications.shown()).toEqual([]);
  });
});

describe('tapping a notification', () => {
  it('opens the alert on the Map tab, or the chat conversation it came from', async () => {
    const open = jest.fn();
    const stop = connectNoticeTaps(open);
    const { client } = safetyNotices(true);
    client.hear(daleHelp());
    const chat = stillOutNotices();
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
    const [alert, text] = fakeNotifications.posts();
    fakeNotifications.tap(alert!.identifier);
    fakeNotifications.tap(text!.identifier);
    expect(open.mock.calls.map(([url]) => url)).toEqual([
      SAFETY_NOTICE_ROUTE,
      `${CHAT_ROUTE}?conversation=group%3Aparty&message=${encodeURIComponent(text!.identifier)}`,
    ]);
    stop();

    function stillOutNotices() {
      const radio = fakeChatRadio();
      const store = createChatStore();
      connectChat(radio, store, () => NOW);
      connectChatNotices(store, { away: fakeAway(true) });
      return { client: radio.client };
    }
  });

  it('opens the notice that launched the app', async () => {
    const { client } = safetyNotices(true);
    client.hear(daleHelp());
    await settle();
    fakeNotifications.launchedFrom(`help:${DALE}:5`);
    const open = jest.fn();
    connectNoticeTaps(open);
    await settle();
    expect(open).toHaveBeenCalledWith(SAFETY_NOTICE_ROUTE);
  });
});

describe('tapping a notification', () => {
  it('a chat link opens Chat on that conversation: the party, or the direct thread', async () => {
    const party = conversationParam(decodeURIComponent('group%3Aparty'))!;
    await render(
      <ChatRadioContext.Provider value={fakeChatRadio()}>
        <ChatScreen opening={openingFor(party)} />
      </ChatRadioContext.Provider>,
    );
    expect(screen.getByPlaceholderText('Message your party')).toBeTruthy();
    await screen.unmount();

    const dm = conversationParam(directConversation(CHAT_DALE))!;
    await render(
      <ChatRadioContext.Provider value={fakeChatRadio()}>
        <ChatScreen opening={openingFor(dm)} />
      </ChatRadioContext.Provider>,
    );
    expect(screen.getByPlaceholderText('Message Dale')).toBeTruthy();
    // Anything else is not a conversation: the tab opens as it was.
    expect(conversationParam('direct:abc')).toBeUndefined();
    expect(conversationParam('group:everyone')).toBeUndefined();
  });

  it('hides the system banner while the app is in front (it shows its own alert)', async () => {
    const state = fakeAway(false);
    const { client } = safetyNotices(true);
    client.hear(daleHelp());
    await settle();
    connectNoticeTaps(jest.fn(), { away: state });
    await expect(fakeNotifications.wouldShow()).resolves.toBe(false);
    state.set(true);
    await expect(fakeNotifications.wouldShow()).resolves.toBe(true);
  });
});
