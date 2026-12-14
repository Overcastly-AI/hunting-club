// Others' Ask for a Hand and overdue alerts as notifications, and taking them back.
import { MINUTE_MS } from '@huntclub/core';
import { AppMessageType, HelpAnswer } from '@huntclub/mesh';

import { fakeNotifications } from '../../test-utils/fakeNotifications';
import {
  daleHelp,
  noticeHooks,
  noticeWords,
  NOT_911,
  overdueEvent,
  postedHelp,
  safetyNotices,
  settle,
} from '../../test-utils/noticeFixtures';
import { NOW } from '../../test-utils/mapFixtures';
import { DALE, ME, NEAR } from '../../test-utils/safetyRadioFakes';
import { NOTIFICATION_CHANNELS } from '../channels';
import { HELP_ON_SCREEN_BUZZ_MS, connectHelpNoticeWithdrawal } from '../connect';
import { SAFETY_NOTICE_ROUTE } from '../notices';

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

describe('Ask for a Hand and overdue alerts as notifications', () => {
  it('posts an incoming Ask for a Hand in the background, once for a packet heard twice', async () => {
    const { client } = safetyNotices(true);
    client.hear(daleHelp());
    client.hear(daleHelp());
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
    expect(noticeWords().join('\n')).not.toMatch(NOT_911);
  });

  it('on screen, an incoming Ask for a Hand gets one short buzz, once; away, the notice instead', async () => {
    const { client, state, vibrate, overdue } = safetyNotices(false);
    client.hear(daleHelp());
    client.hear(daleHelp());
    client.hear(daleHelp(), { repeat: true });
    await settle();
    // One pulse: never a pattern, a repeat or anything siren-like.
    expect(vibrate.mock.calls).toEqual([[HELP_ON_SCREEN_BUZZ_MS]]);
    expect(HELP_ON_SCREEN_BUZZ_MS).toBeLessThanOrEqual(500);
    // Not for an overdue alert (it shows on screen), and not for one heard while away.
    overdue.fire('overdue', { ...overdueEvent, source: 'heard' });
    state.set(true);
    client.hear(daleHelp(6));
    await settle();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(fakeNotifications.posts().map((p) => p.identifier)).toEqual([`help:${DALE}:6`]);
  });

  it('posts nothing in the foreground, and not later when the app goes to the background', async () => {
    const { client, state } = safetyNotices(false);
    client.hear(daleHelp());
    await settle();
    state.set(true);
    client.hear(daleHelp());
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);
  });
});

describe('Ask for a Hand and overdue alerts as notifications', () => {
  it('posts an overdue alert about another hunter in the background, not in the foreground', async () => {
    const away = safetyNotices(true);
    away.overdue.fire('overdue', { ...overdueEvent, source: 'heard' });
    away.overdue.fire('overdue', { ...overdueEvent, subject: ME, self: true, source: 'detected' });
    await settle();
    expect(fakeNotifications.posts().map((p) => [p.identifier, p.content.title])).toEqual([
      [`overdue:${DALE}:9`, 'Dale hasn’t checked out'],
    ]);
    expect(noticeWords().join('\n')).not.toMatch(NOT_911);

    fakeNotifications.reset();
    fakeNotifications.allow(true);
    const inFront = safetyNotices(false);
    inFront.overdue.fire('overdue', { ...overdueEvent, source: 'heard' });
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);
  });

  it('does not post again for an Ask for a Hand brought back after a relaunch', async () => {
    const { helpInbox, checkIn } = safetyNotices(true);
    helpInbox.restore({
      open: [{ id: 5, sender: DALE, heardAt: NOW - 30 * MINUTE_MS, pin: NEAR, checkIn }],
      closed: [],
    });
    await settle();
    expect(fakeNotifications.posts()).toEqual([]);
  });

  it('does not post one already on the phone (from before a relaunch) a second time', async () => {
    const first = safetyNotices(true);
    first.client.hear(daleHelp());
    await settle();
    first.stop();
    const again = safetyNotices(true);
    again.overdue.fire('overdue', { ...overdueEvent, source: 'heard' });
    again.client.hear(daleHelp());
    await settle();
    expect(fakeNotifications.posts().map((p) => p.identifier)).toEqual([
      `help:${DALE}:5`,
      `overdue:${DALE}:9`,
    ]);
  });
});

describe('an Ask for a Hand answered or ended takes its notification back', () => {
  it('when the asker ends it', async () => {
    const { client } = await postedHelp();
    client.hear({ type: AppMessageType.HelpEnded, id: 6, sender: DALE, time: 0, ackedId: 5 });
    await settle();
    expect(fakeNotifications.shown()).toEqual([]);
  });

  it('when the hunter answers it in the app; the alert stays, and only that notice goes', async () => {
    const { client, helpInbox, store } = await postedHelp();
    client.hear(daleHelp(7));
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
    const { helpInbox } = await postedHelp();
    helpInbox.dismiss(DALE, 5);
    await settle();
    expect(fakeNotifications.shown()).toEqual([]);
  });

  it('only that request: another still asking keeps its notice', async () => {
    const { client } = await postedHelp();
    client.hear(daleHelp(7));
    await settle();
    client.hear({ type: AppMessageType.HelpEnded, id: 6, sender: DALE, time: 0, ackedId: 5 });
    await settle();
    expect(fakeNotifications.shown().map((n) => n.identifier)).toEqual([`help:${DALE}:7`]);
  });
});

describe('an Ask for a Hand answered or ended takes its notification back', () => {
  it('one posted before a relaunch, brought back and then ended', async () => {
    const first = await postedHelp();
    first.stop();
    first.stopEnded();
    // The relaunched app: new services, the request taken back from the phone's store.
    const again = safetyNotices(true);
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
