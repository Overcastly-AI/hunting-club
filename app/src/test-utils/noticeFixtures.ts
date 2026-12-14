import { MINUTE_MS, type SelfPromptEvent } from '@huntclub/core';
import { AppMessageType } from '@huntclub/mesh';

import { connectChat } from '../chat/chatReceive';
import { createChatStore } from '../chat/model';
import { createUnreadStore } from '../chat/unread';
import {
  connectAlertNotices,
  connectChatNotices,
  connectHelpNoticeWithdrawal,
  connectStillOutNotices,
} from '../notifications/connect';
import { fakeChatRadio } from './chatFixtures';
import { fakeAway } from './fakeAway';
import { fakeNotifications } from './fakeNotifications';
import { NOW } from './mapFixtures';
import { DALE, HERE, NEAR, connectedSafetyRadio } from './safetyRadioFakes';

/** Lets the notice's async checks (permission, what is shown) finish. */
export const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

/** Dale's Ask for a Hand (`id`) as the radio hears it. */
export const daleHelp = (id = 5) => ({
  type: AppMessageType.HelpRequest as const,
  id,
  sender: DALE,
  time: 0,
  pin: NEAR,
  note: 'Truck stuck',
});

/** Dale overdue, as the overdue monitor tells it. */
export const overdueEvent = { subject: DALE, self: false, checkInId: 9, overdueAt: NOW } as const;

/** Never like an emergency call (CLAUDE.md, docs/SPEC.md rule 8). */
export const NOT_911 = /\b(SOS|emergency|911|urgent|alarm)\b/i;

/** Every posted notice's title and body. */
export const noticeWords = () =>
  fakeNotifications.posts().flatMap((p) => [p.content.title ?? '', p.content.body ?? '']);

/** Others' alerts through the app's real path: the radio's HelpInbox into the alert store. */
export function safetyNotices(away: boolean) {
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

/** Dale's request posted in the background, with the notice taken back when it stops. */
export async function postedHelp() {
  const phone = safetyNotices(true);
  const stopEnded = connectHelpNoticeWithdrawal(phone.helpInbox);
  phone.client.hear(daleHelp());
  await settle();
  expect(fakeNotifications.shown().map((n) => n.identifier)).toEqual([`help:${DALE}:5`]);
  return { ...phone, stopEnded };
}

/** Our own "Still out?" prompt. */
/** Our own "Still out?" prompt. */
export const stillOutPrompt: SelfPromptEvent = {
  overdueAt: NOW + 60 * MINUTE_MS,
  alertAt: NOW + 70 * MINUTE_MS,
};
/** "Still out?" notices from our overdue monitor, the app away or in front. */
/** "Still out?" notices from our overdue monitor, the app away or in front. */
export const stillOutNotices = (away: boolean) => {
  const { overdue } = connectedSafetyRadio();
  const state = fakeAway(away);
  connectStillOutNotices(overdue, 'party', { away: state });
  return { overdue, state };
};

/** Chat on the radio, with its notices, the app in the background (`away`) or in front. */
export const chatNotices = (away: boolean) => {
  const radio = fakeChatRadio();
  const store = createChatStore();
  connectChat(radio, store, () => NOW);
  const state = fakeAway(away);
  connectChatNotices(store, { away: state });
  return { client: radio.client, store, state };
};

/** Chat on the radio with the Chat tab's unread count, the app in front. */
export const unreadChat = () => {
  const radio = fakeChatRadio();
  const store = createChatStore();
  connectChat(radio, store, () => NOW);
  const state = fakeAway(false);
  const unread = createUnreadStore(store, state);
  return { client: radio.client, unread, state };
};

/** The hooks every notification test file runs: notifications allowed, none posted. */
export function noticeHooks() {
  beforeEach(() => {
    fakeNotifications.reset();
    fakeNotifications.allow(true);
  });
}
