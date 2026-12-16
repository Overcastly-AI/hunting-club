import type {
  CheckInBoard,
  HelpInbox as HelpInboxType,
  HelpRequester,
  HelpState,
  OverdueMonitor,
} from '@huntclub/core';
import { MINUTE_MS } from '@huntclub/core';
import { HelpAnswer, type MeshClient } from '@huntclub/mesh';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { NOW } from '../../test-utils/mapFixtures';
import { DALE, HERE, ME, NEAR } from '../../test-utils/safetyRadioFakes';
import { SRC, sourceFiles } from '../../test-utils/sourceFiles';
import { ALERT_PIN_TTL_MS, createAlertStore, nextUnseen } from '../alerts';
import { type SafetyRadio } from '../SafetyRadio';
import {
  SAFETY_NOTE,
  answersText,
  heardHelpLine,
  helpProgress,
  HELP_ENDED_LEFT_PARTY,
  HELP_NEXT_WAITS_FOR_RADIO,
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
  it('shows Ask for a Hand progress while it is being sent', () => {
    expect(helpProgress(help({ attempts: 1 }), nameOf, 'party', true)).toEqual({
      title: 'Asking your party for a hand',
      detail: 'Sent once. It keeps trying until someone sees it.',
    });
    expect(helpProgress(help({ attempts: 3 }), nameOf, 'club', true).detail).toMatch(
      /^Sent 3 times/,
    );
    // Kept on the phone, waiting for the radio to link: said plainly, never "Sent 0 times".
    expect(helpProgress(help({ attempts: 0 }), nameOf, 'party', true)).toEqual({
      title: 'Asking your party for a hand',
      detail: HELP_WAITING_FOR_RADIO,
    });
    // Sent before, and the radio is not linked now: the next try waits for it.
    expect(helpProgress(help({ attempts: 1 }), nameOf, 'party', false).detail).toBe(
      `Sent once. ${HELP_NEXT_WAITS_FOR_RADIO}`,
    );
    expect(helpProgress(help({ attempts: 0 }), nameOf, 'party', false).detail).toBe(
      HELP_WAITING_FOR_RADIO,
    );
  });
});

describe('safety wording', () => {
  it('shows who has seen our Ask for a Hand, their answers and how it ended', () => {
    expect(
      helpProgress(
        help({ status: 'acknowledged', acknowledgedBy: [DALE, 0x3000] }),
        nameOf,
        'party',
        true,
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
        true,
      ).detail,
    ).toBe('Dale is coming. Sam can’t come.');
    expect(helpProgress(help({ status: 'cancelled' }), nameOf, 'party', true)).toEqual({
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
          true,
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
    // What ships: test helpers (the words the notices are checked against among them) are left
    // out, as __tests__ folders are.
    const offenders = sourceFiles(SRC, /\.tsx?$/, [join(SRC, 'test-utils')]).flatMap((file) =>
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
