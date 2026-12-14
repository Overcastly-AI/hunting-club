// connectSafetyAlerts: what the phone alerts on from the mesh (Ask for a Hand, overdue) and when
// the alert goes.
import { MINUTE_MS } from '@huntclub/core';
import { AppMessageType, HelpAnswer } from '@huntclub/mesh';

import { NOW } from '../../test-utils/mapFixtures';
import { DALE, HERE, ME, NEAR, connectedSafetyRadio } from '../../test-utils/safetyRadioFakes';
import { nextUnseen } from '../alerts';
import { overdueKey } from '../SafetyRadio';
import { incomingAlertText } from '../wording';

const setup = connectedSafetyRadio;

describe('connectSafetyAlerts', () => {
  it('alerts on another hunter’s help request with their latest location', () => {
    const { client, store } = setup();
    client.hear({
      type: AppMessageType.HelpRequest,
      id: 5,
      sender: DALE,
      time: 0,
      pin: NEAR,
      note: 'Truck stuck',
    });
    expect(store.getSnapshot()).toEqual([
      {
        kind: 'help',
        key: `help:${DALE}:5`,
        node: DALE,
        requestId: 5,
        name: 'Dale',
        heardAt: NOW,
        pin: NEAR,
        place: { kind: 'stand', name: 'Creek Stand' },
        note: 'Truck stuck',
        seen: false,
      },
    ]);
  });

  it('a later copy with a fresher fix moves the pin: still one alert, seen stays seen', () => {
    const { client, store } = setup();
    const request = { type: AppMessageType.HelpRequest, id: 5, sender: DALE } as const;
    const t = Math.floor(NOW / 1000);
    client.hear({ ...request, time: t, pin: NEAR, pinAge: 600 });
    store.markSeen(`help:${DALE}:5`);
    client.hear({ ...request, time: t + 20, pin: HERE }, { repeat: true });
    expect(store.getSnapshot()).toEqual([
      expect.objectContaining({ key: `help:${DALE}:5`, pin: HERE, seen: true }),
    ]);
    // An older fix (a slow relay) never moves it back.
    client.hear({ ...request, time: t + 40, pin: NEAR, pinAge: 900 }, { repeat: true });
    expect(store.getSnapshot()).toEqual([expect.objectContaining({ pin: HERE, seen: true })]);
  });
});

describe('connectSafetyAlerts', () => {
  it('shows one brought back after a relaunch as it first arrived; put away, it stays open until removed', () => {
    const { store, helpInbox, checkIn } = setup();
    const asked = NOW - 30 * MINUTE_MS;
    // Kept from before the relaunch: Dale was at the Creek Stand when he asked half an hour ago.
    helpInbox.restore({
      open: [{ id: 5, sender: DALE, heardAt: asked, pin: NEAR, checkIn }],
      closed: [],
    });
    expect(store.getSnapshot()).toEqual([
      expect.objectContaining({
        key: `help:${DALE}:5`,
        heardAt: asked,
        pin: NEAR,
        place: { kind: 'stand', name: 'Creek Stand' },
        seen: false,
      }),
    ]);

    // Put away: seen in the inbox (not alerted again after a relaunch), but still open, pin and all.
    store.markSeen(`help:${DALE}:5`);
    expect(helpInbox.all).toEqual([expect.objectContaining({ id: 5, seen: true })]);
    expect(store.getSnapshot()).toEqual([expect.objectContaining({ seen: true, pin: NEAR })]);

    // Removed from the list: closed for good, pin gone.
    helpInbox.dismiss(DALE, 5);
    expect(helpInbox.state.closed).toEqual([{ sender: DALE, id: 5 }]);
    expect(store.getSnapshot()).toEqual([]);
  });
});

describe('connectSafetyAlerts', () => {
  it('after the alert is answered, the answer can be changed while they ask; their end takes the pin off', () => {
    const { client, store, helpInbox } = setup();
    client.hear({ type: AppMessageType.HelpRequest, id: 5, sender: DALE, time: 0, pin: NEAR });
    const [alert] = store.getSnapshot();
    expect(alert).toMatchObject({ requestId: 5, seen: false });

    // "I’m coming" on the full-screen alert puts it away.
    helpInbox.answer(alert!.node, alert!.requestId!, HelpAnswer.Coming);
    expect(nextUnseen(store.getSnapshot())).toBeUndefined();
    // Opened again from the map: changed to "Can’t come".
    helpInbox.answer(DALE, 5, HelpAnswer.CantCome);
    expect(client.sentApp.map((m) => m.type === AppMessageType.HelpReply && m.answer)).toEqual([
      HelpAnswer.Coming,
      HelpAnswer.CantCome,
    ]);
    expect(client.sentApp[0]).toMatchObject({ sender: ME, subject: DALE, ackedId: 5 });
    expect(helpInbox.all[0]!.responses).toEqual([
      expect.objectContaining({ member: ME, answer: HelpAnswer.CantCome }),
    ]);

    // Dale is OK: the pin goes; the request stays in the list, ended, until removed.
    client.hear({ type: AppMessageType.HelpEnded, id: 6, sender: DALE, time: 0, ackedId: 5 });
    expect(store.getSnapshot()).toEqual([]);
    expect(helpInbox.all).toEqual([expect.objectContaining({ id: 5, endedAt: NOW })]);
  });

  it('ignores our own messages and other message types', () => {
    const { client, store } = setup();
    client.hear({ type: AppMessageType.HelpRequest, id: 6, sender: ME, time: 0 });
    client.hear({ type: AppMessageType.CheckOut, id: 7, sender: DALE, time: 0, checkInId: 9 });
    expect(store.getSnapshot()).toEqual([]);
  });
});

/**
 * Dale overdue, checked in half an hour ago, with a position of his in our radio's node list
 * (heard 5 min ago, or at `positionAt`).
 */
function daleOverdue(
  dale: { share?: 'zone' | 'exact'; checkedOutAt?: number; positionAt?: number } = {},
) {
  const ctx = setup();
  const { client, checkIn, radio, overdue, store } = ctx;
  checkIn.since = NOW - 30 * MINUTE_MS;
  client.nodes.set(DALE, {
    num: DALE,
    user: { longName: 'Dale' },
    position: { latitudeI: NEAR.lat * 1e7, longitudeI: NEAR.lon * 1e7 },
    positionAt: dale.positionAt ?? NOW - 5 * MINUTE_MS,
  });
  if (dale.share === 'zone') {
    // Zone only: a zone-only CheckIn keeps only his property and zone.
    delete checkIn.standId;
    Object.assign(checkIn, { share: 'zone', propertyId: 3, zoneId: 11 });
  }
  Object.assign(radio.names, {
    zone: (id: number) => (id === 11 ? 'Creek Bottom' : undefined),
  });
  if (dale.checkedOutAt !== undefined) radio.board.checkedOutAt = () => dale.checkedOutAt;
  const fire = () =>
    overdue.fire('overdue', {
      subject: DALE,
      self: false,
      checkInId: 9,
      overdueAt: NOW,
      source: 'heard',
    });
  const alert = () => store.getSnapshot().find((a) => a.kind === 'overdue')!;
  return { ...ctx, fire, alert };
}

describe('connectSafetyAlerts', () => {
  describe('an overdue alert shows the hunter as the map does (privacy audit)', () => {
    it('sharing zone only: his last zone, never the old position our radio holds', () => {
      const { fire, alert } = daleOverdue({ share: 'zone' });
      fire();
      expect(alert().pin).toBeUndefined();
      expect(alert().place).toEqual({ kind: 'zone', name: 'Creek Bottom' });
      expect(incomingAlertText(alert(), HERE).detail).toBe('Creek Bottom');
    });

    it('sharing zone only with his Ask for a Hand open: his exact position, as the map', () => {
      const { client, fire, alert } = daleOverdue({ share: 'zone' });
      client.hear({ type: AppMessageType.HelpRequest, id: 5, sender: DALE, time: 0 });
      fire();
      expect(alert()).toMatchObject({ kind: 'overdue', pin: NEAR });
    });

    it('sharing exact: his position, but never one heard before his last check-out', () => {
      const shared = daleOverdue();
      shared.fire();
      expect(shared.alert()).toMatchObject({
        pin: NEAR,
        place: { kind: 'stand', name: 'Creek Stand' },
      });
      const stale = daleOverdue({ checkedOutAt: NOW });
      stale.fire();
      expect(stale.alert().pin).toBeUndefined();
    });

    it('never a position heard before this check-in (a missed check-out): his stand instead', () => {
      const { fire, alert } = daleOverdue({ positionAt: NOW - 24 * 60 * MINUTE_MS });
      fire();
      expect(alert().pin).toBeUndefined();
      expect(alert().place).toEqual({ kind: 'stand', name: 'Creek Stand' });
    });
  });
});

describe('connectSafetyAlerts', () => {
  it('alerts when someone else is overdue, not when we are, and stops cleanly', () => {
    const { overdue, store, stop } = setup();
    overdue.fire('overdue', {
      subject: ME,
      self: true,
      checkInId: 1,
      overdueAt: NOW,
      source: 'detected',
    });
    overdue.fire('overdue', {
      subject: DALE,
      self: false,
      checkInId: 9,
      overdueAt: NOW,
      source: 'heard',
    });
    expect(store.getSnapshot().map((a) => [a.kind, a.key])).toEqual([
      ['overdue', `overdue:${DALE}:9`],
    ]);

    stop();
    overdue.fire('overdue', {
      subject: DALE,
      self: false,
      checkInId: 10,
      overdueAt: NOW,
      source: 'heard',
    });
    expect(store.getSnapshot()).toHaveLength(1);
  });
});

describe('connectSafetyAlerts', () => {
  it('takes an overdue alert off when that hunter checks out, never for an older check-out', () => {
    const { client, overdue, store } = setup();
    const daleOverdue = (checkInId: number) =>
      overdue.fire('overdue', {
        subject: DALE,
        self: false,
        checkInId,
        overdueAt: NOW,
        source: 'heard',
      });
    const checkOut = (id: number, checkInId?: number) =>
      client.hear({ type: AppMessageType.CheckOut, id, sender: DALE, time: 0, checkInId });
    const keys = () => store.getSnapshot().map((a) => a.key);
    daleOverdue(9);
    // A late copy of an earlier outing's check-out: Dale is still out on check-in 9.
    checkOut(20, 8);
    // Someone else checking out says nothing about Dale.
    client.hear({ type: AppMessageType.CheckOut, id: 21, sender: ME + 1, time: 0, checkInId: 9 });
    expect(keys()).toEqual([overdueKey(DALE, 9)]);
    checkOut(22, 9);
    expect(keys()).toEqual([]);
    // A check-out that names no check-in ends whatever he was out on.
    daleOverdue(10);
    checkOut(23);
    expect(keys()).toEqual([]);
  });
});
