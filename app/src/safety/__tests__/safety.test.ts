import type {
  CheckInBoard,
  HelpInbox as HelpInboxType,
  HelpRequester,
  HelpState,
  OverdueMonitor,
} from '@huntclub/core';
import { MINUTE_MS } from '@huntclub/core';
import { AppMessageType, HelpAnswer, type MeshClient } from '@huntclub/mesh';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';

import { NOW } from '../../test-utils/mapFixtures';
import { DALE, HERE, ME, NEAR, connectedSafetyRadio } from '../../test-utils/safetyRadioFakes';
import { SRC, sourceFiles } from '../../test-utils/sourceFiles';
import { ALERT_PIN_TTL_MS, createAlertStore, nextUnseen } from '../alerts';
import { overdueKey, type SafetyRadio } from '../SafetyRadio';
import {
  SAFETY_NOTE,
  answersText,
  heardHelpLine,
  helpProgress,
  HELP_ENDED_LEFT_PARTY,
  HELP_WAITING_FOR_RADIO,
  incomingAlertText,
  listNames,
  selfPromptText,
} from '../wording';

// Compile-time checks: core and mesh objects are what RadioProvider will pass.
type Fits<T, U extends T> = U;
export type HelpFits = Fits<SafetyRadio['help'], HelpRequester>;
export type HelpInboxFits = Fits<SafetyRadio['helpInbox'], HelpInboxType>;
export type OverdueFits = Fits<SafetyRadio['overdue'], OverdueMonitor>;
export type BoardFits = Fits<SafetyRadio['board'], CheckInBoard>;
export type ClientFits = Fits<SafetyRadio['client'], MeshClient>;

const help = (over: Partial<HelpState>): HelpState => ({
  id: 1,
  status: 'sending',
  attempts: 1,
  acknowledgedBy: [],
  responses: [],
  startedAt: NOW,
  ...over,
});
const names: Record<number, string> = { [DALE]: 'Dale', 0x3000: 'Sam', 0x4000: 'Joe' };
const nameOf = (n: number) => names[n] ?? '?';

describe('safety wording', () => {
  it('lists names naturally', () => {
    expect(listNames(['Dale'])).toBe('Dale');
    expect(listNames(['Dale', 'Sam'])).toBe('Dale and Sam');
    expect(listNames(['Dale', 'Sam', 'Joe'])).toBe('Dale, Sam and Joe');
  });
});

describe('safety wording', () => {
  it('shows Ask for a Hand progress and who has seen it', () => {
    expect(helpProgress(help({ attempts: 1 }), nameOf, 'party')).toEqual({
      title: 'Asking your party for a hand',
      detail: 'Sent once. It keeps trying until someone sees it.',
    });
    expect(helpProgress(help({ attempts: 3 }), nameOf, 'club').detail).toMatch(/^Sent 3 times/);
    // Kept on the phone, waiting for the radio to link: said plainly, never "Sent 0 times".
    expect(helpProgress(help({ attempts: 0 }), nameOf, 'party')).toEqual({
      title: 'Asking your party for a hand',
      detail: HELP_WAITING_FOR_RADIO,
    });
    expect(
      helpProgress(
        help({ status: 'acknowledged', acknowledgedBy: [DALE, 0x3000] }),
        nameOf,
        'party',
      ).title,
    ).toBe('Seen by Dale and Sam');
    // Each person's latest answer, once they give one.
    expect(
      helpProgress(
        help({
          status: 'acknowledged',
          acknowledgedBy: [DALE, 0x3000],
          responses: [
            { member: DALE, answer: HelpAnswer.Coming, heardAt: NOW },
            { member: 0x3000, answer: HelpAnswer.CantCome, heardAt: NOW },
          ],
        }),
        nameOf,
        'party',
      ).detail,
    ).toBe('Dale is coming. Sam can’t come.');
    expect(helpProgress(help({ status: 'cancelled' }), nameOf, 'party')).toEqual({
      title: 'Stopped asking',
      detail: 'Nobody had seen it yet.',
    });
    // Ended by leaving the party: said calmly, whoever had seen it.
    for (const acknowledgedBy of [[], [DALE]]) {
      expect(
        helpProgress(
          help({ status: 'cancelled', endedBy: 'leftParty', acknowledgedBy }),
          nameOf,
          'party',
        ),
      ).toEqual({ title: 'Stopped asking', detail: HELP_ENDED_LEFT_PARTY });
    }
  });
});

describe('safety wording', () => {
  it('says who answered what, leaving our own answer out', () => {
    const answers = [DALE, 0x3000, 0x4000, ME].map((member, i) => ({
      member,
      answer: i === 1 ? HelpAnswer.CantCome : HelpAnswer.Coming,
      heardAt: NOW,
    }));
    expect(answersText(answers, nameOf, ME)).toBe('Dale and Joe are coming. Sam can’t come.');
    expect(answersText(answers.slice(1, 2), nameOf, ME)).toBe('Sam can’t come.');
    expect(answersText(undefined, nameOf, ME)).toBe('');
    expect(heardHelpLine(['Dale'])).toBe('Dale is asking for a hand');
    expect(heardHelpLine(['Dale', 'Sam'])).toBe('2 hunters are asking for a hand');
  });

  it('says who needs a hand, where and how far', () => {
    const alert = {
      kind: 'help' as const,
      key: 'k',
      node: DALE,
      name: 'Dale',
      heardAt: NOW,
      seen: false,
      pin: NEAR,
      place: { kind: 'stand' as const, name: 'Creek Stand' },
    };
    expect(incomingAlertText(alert, HERE)).toEqual({
      title: 'Dale is asking for a hand',
      detail: 'Creek Stand · 0.4 mi northeast',
    });
    expect(
      incomingAlertText({ ...alert, kind: 'overdue', pin: undefined, place: undefined }, HERE),
    ).toEqual({
      title: 'Dale hasn’t checked out',
      detail: 'Location not known',
    });
  });

  it('asks "Still out?" with the time the alert would go out', () => {
    const alertAt = new Date(2026, 10, 30, 17, 26).getTime();
    expect(selfPromptText({ overdueAt: alertAt - 10 * MINUTE_MS, alertAt }, 30, 'party')).toBe(
      'It’s 30 minutes past sunset. If you don’t answer by 5:26 PM, your party gets an overdue alert.',
    );
  });

  it('has the exact settings note from the spec', () => {
    expect(SAFETY_NOTE).toBe('For emergencies, call 911 from your phone if you have service.');
  });
});

describe('nothing looks like a 911 call', () => {
  it('mentions 911, SOS or emergency only in the settings note', () => {
    const offenders = sourceFiles(SRC, /\.tsx?$/).flatMap((file) =>
      readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split('\n')
        .map((line) => line.replace(/(^|\s)\/\/.*$/, ''))
        .filter((line) => /\b911\b|\bSOS\b|emergenc/i.test(line))
        .filter((line) => !line.includes('SAFETY_NOTE ='))
        .map((line) => `${relative(SRC, file)}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});

describe('alert store', () => {
  const base = { kind: 'help' as const, node: DALE, name: 'Dale', heardAt: NOW };

  it('keeps one alert per request, remembers it was seen, and expires old overdue pins', () => {
    const store = createAlertStore();
    store.add({ ...base, key: 'a' });
    store.add({ ...base, key: 'b', heardAt: NOW + 1 });
    store.add({ ...base, kind: 'overdue', key: 'c', heardAt: NOW + 1 });
    expect(nextUnseen(store.getSnapshot())?.key).toBe('a');

    store.markSeen('a');
    store.add({ ...base, key: 'a', heardAt: NOW + 2 }); // a retry or update
    expect(store.getSnapshot().find((x) => x.key === 'a')).toMatchObject({
      seen: true,
      heardAt: NOW + 2,
    });
    expect(nextUnseen(store.getSnapshot())?.key).toBe('b');
    // Seen on another launch: it comes in seen.
    store.add({ ...base, key: 'd', seen: true });
    expect(store.getSnapshot().find((x) => x.key === 'd')!.seen).toBe(true);

    // An Ask for a Hand stays however old it is (seen or not) until it ends; overdue pins go.
    store.markSeen('b');
    store.expire(NOW + 2 + ALERT_PIN_TTL_MS);
    expect(store.getSnapshot().map((x) => x.key)).toEqual(['a', 'b', 'd']);
    store.retain((x) => x.key !== 'a');
    expect(store.getSnapshot().map((x) => x.key)).toEqual(['b', 'd']);
  });
});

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

describe('connectSafetyAlerts', () => {
  describe('an overdue alert shows the hunter as the map does (privacy audit)', () => {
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
