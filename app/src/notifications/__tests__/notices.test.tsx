import type { SelfPromptEvent } from '@huntclub/core';
import { MINUTE_MS } from '@huntclub/core';
import { AppMessageType, HelpAnswer } from '@huntclub/mesh';
import { render, screen } from '@testing-library/react-native';
import {
  AndroidImportance,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { ChatRadioContext } from '../../chat/ChatRadio';
import { connectChat } from '../../chat/chatReceive';
import { ChatScreen, openingFor } from '../../chat/ChatScreen';
import { createChatStore, directConversation, groupConversation } from '../../chat/model';
import { CHAT_ROUTE, conversationParam } from '../../chat/routes';
import { createUnreadStore } from '../../chat/unread';
import { ensureNotificationPermission } from '../../permissions/notifications';
import { answerAlerts } from '../../test-utils/alerts';
import { CHAT_DALE, fakeChatRadio, incomingText, PACKET_META } from '../../test-utils/chatFixtures';
import { fakeAway } from '../../test-utils/fakeAway';
import { fakeNotifications } from '../../test-utils/fakeNotifications';
import { NOW } from '../../test-utils/mapFixtures';
import { DALE, HERE, ME, NEAR, connectedSafetyRadio } from '../../test-utils/safetyRadioFakes';
import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import { NOTIFICATION_CHANNELS, setUpNotificationChannels } from '../channels';
import {
  HELP_ON_SCREEN_BUZZ_MS,
  connectAlertNotices,
  connectChatNotices,
  connectHelpNoticeWithdrawal,
  connectNoticeTaps,
  connectStillOutNotices,
} from '../connect';
import { NOTICES, SAFETY_NOTICE_ROUTE, stillOutNoticeId } from '../notices';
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

/** Lets the notice's async checks (permission, what is shown) finish. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

const help = (id = 5) => ({
  type: AppMessageType.HelpRequest as const,
  id,
  sender: DALE,
  time: 0,
  pin: NEAR,
  note: 'Truck stuck',
});

const overdueEvent = { subject: DALE, self: false, checkInId: 9, overdueAt: NOW } as const;

/** Never like an emergency call (CLAUDE.md, docs/SPEC.md rule 8). */
const NOT_911 = /\b(SOS|emergency|911|urgent|alarm)\b/i;

const texts = () =>
  fakeNotifications.posts().flatMap((p) => [p.content.title ?? '', p.content.body ?? '']);

beforeEach(() => {
  fakeNotifications.reset();
  fakeNotifications.allow(true);
});

/** Others' alerts through the app's real path: the radio's HelpInbox into the alert store. */
function safetySetup(away: boolean) {
  const phone = connectedSafetyRadio();
  const state = fakeAway(away);
  const vibrate = jest.fn<void, [number]>();
  const stop = connectAlertNotices(phone.store, () => HERE, {
    away: state,
    now: () => NOW,
    vibrate,
  });
  return { ...phone, state, stop, vibrate };
}

describe('Ask for a Hand and overdue alerts as notifications', () => {
  it('posts an incoming Ask for a Hand in the background, once for a packet heard twice', async () => {
    const { client } = safetySetup(true);
    client.hear(help());
    client.hear(help());
    await settle();
    expect(fakeNotifications.posts()).toHaveLength(1);
    const [post] = fakeNotifications.posts();
    expect(post!.identifier).toBe(`help:${DALE}:5`);
    expect(post!.content.title).toBe('Dale is asking for a hand');
    expect(post!.content.body).toBe('Creek Stand · 0.4 mi northeast\n“Truck stuck”');
    expect(post!.content.data).toEqual({ url: SAFETY_NOTICE_ROUTE });
    expect(post!.content.interruptionLevel).toBe('active');
    expect(post!.content.sound).toBe('default');
    expect(post!.trigger).toEqual({ channelId: NOTIFICATION_CHANNELS.safety.id });
    expect(texts().join('\n')).not.toMatch(NOT_911);
  });

  it('on screen, an incoming Ask for a Hand gets one short buzz, once; away, the notice instead', async () => {
    const { client, state, vibrate, overdue } = safetySetup(false);
    client.hear(help());
    client.hear(help());
    client.hear(help(), { repeat: true });
    await settle();
    // One pulse: never a pattern, a repeat or anything siren-like.
    expect(vibrate.mock.calls).toEqual([[HELP_ON_SCREEN_BUZZ_MS]]);
    expect(HELP_ON_SCREEN_BUZZ_MS).toBeLessThanOrEqual(500);
    // Not for an overdue alert (it shows on screen), and not for one heard while away.
    overdue.fire('overdue', { ...overdueEvent, source: 'heard' });
    state.set(true);
    client.hear(help(6));
    await settle();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(fakeNotifications.posts().map((p) => p.identifier)).toEqual([`help:${DALE}:6`]);
  });

  it('posts nothing in the foreground, and not later when the app goes to the background', async () => {
    const { client, state } = safetySetup(false);
    client.hear(help());
    await settle();
    state.set(true);
    client.hear(help());
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);
  });
});

describe('Ask for a Hand and overdue alerts as notifications', () => {
  it('posts an overdue alert about another hunter in the background, not in the foreground', async () => {
    const away = safetySetup(true);
    away.overdue.fire('overdue', { ...overdueEvent, source: 'heard' });
    away.overdue.fire('overdue', { ...overdueEvent, subject: ME, self: true, source: 'detected' });
    await settle();
    expect(fakeNotifications.posts().map((p) => [p.identifier, p.content.title])).toEqual([
      [`overdue:${DALE}:9`, 'Dale hasn’t checked out'],
    ]);
    expect(texts().join('\n')).not.toMatch(NOT_911);

    fakeNotifications.reset();
    fakeNotifications.allow(true);
    const inFront = safetySetup(false);
    inFront.overdue.fire('overdue', { ...overdueEvent, source: 'heard' });
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);
  });

  it('does not post again for an Ask for a Hand brought back after a relaunch', async () => {
    const { helpInbox, checkIn } = safetySetup(true);
    helpInbox.restore({
      open: [{ id: 5, sender: DALE, heardAt: NOW - 30 * MINUTE_MS, pin: NEAR, checkIn }],
      closed: [],
    });
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);
  });

  it('does not post one already on the phone (from before a relaunch) a second time', async () => {
    const first = safetySetup(true);
    first.client.hear(help());
    await settle();
    first.stop();
    const again = safetySetup(true);
    again.overdue.fire('overdue', { ...overdueEvent, source: 'heard' });
    again.client.hear(help());
    await settle();
    expect(fakeNotifications.posts().map((p) => p.identifier)).toEqual([
      `help:${DALE}:5`,
      `overdue:${DALE}:9`,
    ]);
  });
});

/** Dale's request posted in the background, with the notice taken back when it stops. */
async function posted() {
  const phone = safetySetup(true);
  const stopEnded = connectHelpNoticeWithdrawal(phone.helpInbox);
  phone.client.hear(help());
  await settle();
  expect(fakeNotifications.shown().map((n) => n.identifier)).toEqual([`help:${DALE}:5`]);
  return { ...phone, stopEnded };
}

describe('an Ask for a Hand answered or ended takes its notification back', () => {
  it('when the asker ends it', async () => {
    const { client } = await posted();
    client.hear({ type: AppMessageType.HelpEnded, id: 6, sender: DALE, time: 0, ackedId: 5 });
    await settle();
    expect(fakeNotifications.shown()).toEqual([]);
  });

  it('when the hunter answers it in the app; the alert stays, and only that notice goes', async () => {
    const { client, helpInbox, store } = await posted();
    client.hear(help(7));
    await settle();
    helpInbox.answer(DALE, 5, HelpAnswer.Coming);
    await settle();
    expect(fakeNotifications.shown().map((n) => n.identifier)).toEqual([`help:${DALE}:7`]);
    expect(store.getSnapshot().map((a) => a.key)).toEqual([`help:${DALE}:5`, `help:${DALE}:7`]);
    // Changing the answer later is the same: nothing left to take back, nothing posted again.
    helpInbox.answer(DALE, 5, HelpAnswer.CantCome);
    await settle();
    expect(fakeNotifications.shown().map((n) => n.identifier)).toEqual([`help:${DALE}:7`]);
  });

  it('when the hunter removes it in the app', async () => {
    const { helpInbox } = await posted();
    helpInbox.dismiss(DALE, 5);
    await settle();
    expect(fakeNotifications.shown()).toEqual([]);
  });

  it('only that request: another still asking keeps its notice', async () => {
    const { client } = await posted();
    client.hear(help(7));
    await settle();
    client.hear({ type: AppMessageType.HelpEnded, id: 6, sender: DALE, time: 0, ackedId: 5 });
    await settle();
    expect(fakeNotifications.shown().map((n) => n.identifier)).toEqual([`help:${DALE}:7`]);
  });
});

describe('an Ask for a Hand answered or ended takes its notification back', () => {
  it('one posted before a relaunch, brought back and then ended', async () => {
    const first = await posted();
    first.stop();
    first.stopEnded();
    // The relaunched app: new services, the request taken back from the phone's store.
    const again = safetySetup(true);
    connectHelpNoticeWithdrawal(again.helpInbox);
    again.helpInbox.restore({
      open: [{ id: 5, sender: DALE, heardAt: NOW, pin: NEAR, checkIn: again.checkIn }],
      closed: [],
    });
    await settle();
    expect(fakeNotifications.shown()).toHaveLength(1);
    again.client.hear({ type: AppMessageType.HelpEnded, id: 6, sender: DALE, time: 0, ackedId: 5 });
    await settle();
    expect(fakeNotifications.shown()).toEqual([]);
  });
});

const prompt: SelfPromptEvent = {
  overdueAt: NOW + 60 * MINUTE_MS,
  alertAt: NOW + 70 * MINUTE_MS,
};
const setup = (away: boolean) => {
  const { overdue } = connectedSafetyRadio();
  const state = fakeAway(away);
  connectStillOutNotices(overdue, 'party', { away: state });
  return { overdue, state };
};

describe('our own "Still out?" as a notification', () => {
  it('posts the prompt raised in the background, not in the foreground', async () => {
    const inFront = setup(false);
    inFront.overdue.fire('selfPrompt', prompt);
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);

    const away = setup(true);
    away.overdue.fire('selfPrompt', prompt);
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
    const { overdue, state } = setup(false);
    overdue.upcomingSelfPrompt = prompt;
    state.set(true);
    await settle();
    expect(fakeNotifications.ahead()).toEqual([
      expect.objectContaining({
        identifier: stillOutNoticeId(prompt),
        trigger: expect.objectContaining({ date: prompt.overdueAt }),
      }),
    ]);
    state.set(false);
    await settle();
    expect(fakeNotifications.ahead()).toEqual([]);
  });
});

describe('our own "Still out?" as a notification', () => {
  it('shows once when the system showed it and the app then raised it too, and goes when answered', async () => {
    const { overdue, state } = setup(false);
    overdue.upcomingSelfPrompt = prompt;
    state.set(true);
    await settle();
    fakeNotifications.deliverAhead(stillOutNoticeId(prompt));
    overdue.fire('selfPrompt', prompt);
    await settle();
    expect(fakeNotifications.posts()).toHaveLength(1);
    expect(fakeNotifications.shown()).toHaveLength(1);

    overdue.fire('selfPromptCleared', { reason: 'extended' });
    await settle();
    expect(fakeNotifications.shown()).toEqual([]);
  });
});

/** A packet's details, as the radio hands them over. */
/** Chat on the radio, with its notices, the app in the background (`away`) or in front. */
const chatNoticeSetup = (away: boolean) => {
  const radio = fakeChatRadio();
  const store = createChatStore();
  connectChat(radio, store, () => NOW);
  const state = fakeAway(away);
  connectChatNotices(store, { away: state });
  return { client: radio.client, store, state };
};

describe('party texts and direct messages as notifications', () => {
  it('posts party texts and direct messages in the background, each packet once', async () => {
    const { client } = chatNoticeSetup(true);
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
    const { client, store } = chatNoticeSetup(true);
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
    const { store } = chatNoticeSetup(true);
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
    const inFront = chatNoticeSetup(false);
    inFront.client.fire('text', {
      ...PACKET_META,
      from: CHAT_DALE,
      text: 'Seeing deer',
      isDirect: false,
    });
    const away = chatNoticeSetup(true);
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

describe('tapping a notification', () => {
  it('opens the alert on the Map tab, or the chat conversation it came from', async () => {
    const open = jest.fn();
    const stop = connectNoticeTaps(open);
    const { client } = safetySetup(true);
    client.hear(help());
    const chat = setup();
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

    function setup() {
      const radio = fakeChatRadio();
      const store = createChatStore();
      connectChat(radio, store, () => NOW);
      connectChatNotices(store, { away: fakeAway(true) });
      return { client: radio.client };
    }
  });

  it('opens the notice that launched the app', async () => {
    const { client } = safetySetup(true);
    client.hear(help());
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
    const { client } = safetySetup(true);
    client.hear(help());
    await settle();
    connectNoticeTaps(jest.fn(), { away: state });
    await expect(fakeNotifications.wouldShow()).resolves.toBe(false);
    state.set(true);
    await expect(fakeNotifications.wouldShow()).resolves.toBe(true);
  });
});

describe('notifications refused', () => {
  it('posts nothing, never throws, and never asks again', async () => {
    fakeNotifications.allow(false);
    const { client, overdue } = safetySetup(true);
    const chat = fakeChatRadio();
    const store = createChatStore();
    connectChat(chat, store, () => NOW);
    connectChatNotices(store, { away: fakeAway(true) });
    for (let id = 1; id <= 5; id++) client.hear(help(id));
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
    const { client } = safetySetup(true);
    client.hear(help());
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

/** Chat on the radio with the Chat tab's unread count, the app in front. */
const unreadSetup = () => {
  const radio = fakeChatRadio();
  const store = createChatStore();
  connectChat(radio, store, () => NOW);
  const state = fakeAway(false);
  const unread = createUnreadStore(store, state);
  return { client: radio.client, unread, state };
};

describe('the Chat tab’s unread count', () => {
  it('counts two party texts, and clears when the Party conversation is shown', () => {
    const { client, unread } = unreadSetup();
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
    const { client, unread, state } = unreadSetup();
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
