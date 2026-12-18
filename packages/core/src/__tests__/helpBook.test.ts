// HelpBook (helpBook.ts) on its own: the Ask for a Hand requests the inbox holds.

import { AppMessageType, HelpAnswer, appMessageKey, type HelpRequest } from '@huntclub/mesh';
import { KEPT_SAFETY_RECORDS, SECOND_MS } from '../config';
import { HelpBook, type HelpBookDeps } from '../helpBook';
import type { HeardHelp } from '../heardHelp';
import type { PendingHelpReply } from '../helpReplies';

const ME = 1;
const ASKER = 2;
const NOW = 1_000_000_000_000;

/** Our answers as the book sees them: which it stopped, which it resumed. */
function replies(sending: string[] = []) {
  const stopped: string[] = [];
  const resumed: string[] = [];
  const fake: HelpBookDeps['replies'] = {
    stop: (ref) => void stopped.push(appMessageKey(ref)),
    stopKey: (key) => void stopped.push(key),
    stopAll: () => void stopped.push('all'),
    has: (key) => sending.includes(key),
    resume: (key) => void resumed.push(key),
    size: sending.length,
    pending: [],
  };
  return { fake, stopped, resumed };
}

function book(sending: string[] = []) {
  let now = NOW;
  const r = replies(sending);
  let changes = 0;
  const b = new HelpBook({
    now: () => now,
    myNodeNum: () => ME,
    replies: r.fake,
    changed: () => changes++,
  });
  return {
    book: b,
    ...r,
    changes: () => changes,
    later: (ms: number) => (now += ms),
  };
}

const heard = (id: number, extra: Partial<HeardHelp> = {}): HeardHelp => ({
  id,
  sender: ASKER,
  heardAt: NOW + id,
  ...extra,
});

const request = (id: number, extra: Partial<HelpRequest> = {}): HelpRequest => ({
  type: AppMessageType.HelpRequest,
  id,
  sender: ASKER,
  ...extra,
});

const PIN = { lat: 46, lon: -94 };
const PIN2 = { lat: 47, lon: -95 };
const key = (id: number) => appMessageKey({ sender: ASKER, id });

describe('HelpBook: requests held', () => {
  it('holds each request once, never one closed, and says each change', () => {
    const { book: b, changes, stopped } = book();
    b.add(heard(1));
    b.add(heard(1, { note: 'again' }));
    expect(b.all).toEqual([heard(1)]);
    expect(changes()).toBe(1);

    b.markSeen({ sender: ASKER, id: 1 });
    b.markSeen({ sender: ASKER, id: 1 });
    b.markSeen({ sender: ASKER, id: 9 });
    expect(b.get({ sender: ASKER, id: 1 })?.seen).toBe(true);
    expect(changes()).toBe(2);

    b.dismiss({ sender: ASKER, id: 1 });
    b.dismiss({ sender: ASKER, id: 1 });
    expect(stopped).toEqual([key(1)]);
    expect(changes()).toBe(3);
    b.add(heard(1));
    expect(b.all).toEqual([]);
    expect(b.state.closed).toEqual([{ sender: ASKER, id: 1 }]);
  });

  it('keeps each person’s latest answer only', () => {
    const { book: b, changes } = book();
    b.add(heard(1));
    const help = b.get({ sender: ASKER, id: 1 })!;
    b.answered(help, { member: 3, answer: HelpAnswer.Coming, time: 20, heardAt: NOW });
    b.answered(help, { member: 3, answer: HelpAnswer.CantCome, time: 10, heardAt: NOW });
    expect(b.all[0]!.responses).toEqual([expect.objectContaining({ answer: HelpAnswer.Coming })]);
    expect(changes()).toBe(2);
  });

  it('ends a request once: seen, our answer stopped', () => {
    const { book: b, stopped, later } = book();
    b.add(heard(1));
    const help = b.get({ sender: ASKER, id: 1 })!;
    later(5);
    expect(b.end(help)).toBe(true);
    expect(b.end(help)).toBe(false);
    expect(b.all).toEqual([{ ...heard(1), endedAt: NOW + 5, seen: true }]);
    expect(stopped).toEqual([key(1)]);
  });
});

describe('HelpBook: requests held, listed', () => {
  it('lists the open requests held, for the inbox to end', () => {
    const { book: b } = book();
    b.add(heard(1));
    b.add(heard(2));
    expect([...b.openRequests()].map((h) => h.id)).toEqual([1, 2]);
  });
});

describe('HelpBook: pins', () => {
  it('reads a copy’s pin and when its fix was taken', () => {
    const { book: b } = book();
    expect(b.pinOf(request(1))).toEqual({});
    expect(b.pinOf(request(1, { pin: PIN, time: 100, pinAge: 30 }))).toEqual({
      pin: PIN,
      pinAt: 70 * SECOND_MS,
    });
    expect(b.pinOf(request(1, { pin: PIN }))).toEqual({ pin: PIN, pinAt: NOW });
  });

  it('moves the pin to a fresher copy, quietly; never for ours or one not held', () => {
    const { book: b, changes } = book();
    expect(b.freshenPin(request(1, { pin: PIN }))).toBe(false);
    b.add(heard(1, { pin: PIN, pinAt: NOW }));
    expect(b.freshenPin(request(1, { pin: PIN2, time: NOW / SECOND_MS - 10 }))).toBe(true);
    expect(b.all[0]!.pin).toEqual(PIN);
    expect(b.freshenPin(request(1))).toBe(true);
    expect(b.freshenPin(request(1, { pin: PIN2, time: NOW / SECOND_MS + 10 }))).toBe(true);
    expect(b.all[0]).toEqual(expect.objectContaining({ pin: PIN2, pinAt: NOW + 10 * SECOND_MS }));
    expect(changes()).toBe(2);
    expect(b.freshenPin({ ...request(1, { pin: PIN }), sender: ME })).toBe(false);
  });
});

describe('HelpBook: ended by the asker', () => {
  it('ends one held, or closes one not held and brings it back ended', () => {
    const { book: b, changes } = book();
    b.add(heard(1));
    b.endedByAsker({ sender: ASKER, id: 1 });
    expect(b.all[0]).toEqual(expect.objectContaining({ endedAt: NOW, seen: true }));
    b.endedByAsker({ sender: ASKER, id: 1 });
    expect(changes()).toBe(2);

    b.endedByAsker({ sender: ASKER, id: 2 });
    b.add(heard(2));
    expect(b.all).toHaveLength(1);
    expect(b.restore({ open: [heard(2)], closed: [] })).toEqual([{ sender: ASKER, id: 2 }]);
    expect(b.all[1]).toEqual({ ...heard(2), endedAt: NOW, seen: true });
  });

  it('remembers the latest ends only', () => {
    const { book: b } = book();
    for (let id = 1; id <= KEPT_SAFETY_RECORDS + 1; id++) b.endedByAsker({ sender: ASKER, id });
    expect(b.restore({ open: [heard(1), heard(2)], closed: [] })).toEqual([
      { sender: ASKER, id: 2 },
    ]);
  });
});

describe('HelpBook: restore', () => {
  it('takes back open and closed requests, oldest first, skipping ours', () => {
    const { book: b, changes } = book();
    b.add(heard(5));
    const taken = b.restore({
      open: [heard(3), heard(4, { sender: ME }), heard(1)],
      closed: [{ sender: ASKER, id: 9 }],
    });
    expect(taken).toEqual([
      { sender: ASKER, id: 9 },
      { sender: ASKER, id: 3 },
      { sender: ASKER, id: 1 },
    ]);
    expect(b.all.map((h) => h.id)).toEqual([1, 3, 5]);
    expect(changes()).toBe(2);
    expect(b.restore({ open: [], closed: [{ sender: ASKER, id: 9 }] })).toEqual([]);
    expect(changes()).toBe(2);
  });

  it('merges one held here with the kept copy, and stops our answer to one ended', () => {
    const { book: b, stopped } = book();
    b.add(heard(1, { note: 'live', pin: PIN2, pinAt: NOW, seen: true, endedAt: NOW }));
    b.restore({ open: [heard(1, { note: 'kept', pin: PIN, pinAt: NOW - 1 })], closed: [] });
    expect(b.all).toEqual([
      { ...heard(1), note: 'kept', pin: PIN2, pinAt: NOW, seen: true, endedAt: NOW },
    ]);
    expect(stopped).toEqual([key(1)]);
  });
});

describe('HelpBook: restore, our answers', () => {
  it('resumes our kept answers to requests still asking and not answered again here', () => {
    const { book: b, resumed, changes } = book([key(3)]);
    const kept = (ackedId: number): PendingHelpReply => ({
      reply: {
        type: AppMessageType.HelpReply,
        id: 50 + ackedId,
        sender: ME,
        subject: ASKER,
        ackedId,
        answer: HelpAnswer.Coming,
      },
      packetId: 70 + ackedId,
      attempts: 1,
    });
    b.restore({
      open: [heard(1), heard(2, { endedAt: NOW }), heard(3)],
      closed: [],
      replying: [kept(1), kept(2), kept(3), kept(4)],
    });
    expect(resumed).toEqual([key(1)]);
    b.restore({ open: [], closed: [], replying: [kept(1)] });
    expect(changes()).toBe(2);
  });
});

describe('HelpBook: clear', () => {
  it('forgets the open requests picked, then everything with our answers', () => {
    const { book: b, stopped, changes } = book();
    b.add(heard(1));
    b.add(heard(2));
    b.dismiss({ sender: ASKER, id: 3 });
    const before = changes();
    b.clear((h) => h.heardAt === NOW + 1);
    expect(b.all.map((h) => h.id)).toEqual([2]);
    expect(stopped).toContain(key(1));
    b.clear(() => false);
    expect(changes()).toBe(before + 1);
    b.clear();
    expect(b.state).toEqual({ open: [], closed: [], replying: [] });
    expect(stopped.at(-1)).toBe('all');
    expect(changes()).toBe(before + 2);
    b.clear();
    expect(changes()).toBe(before + 2);
  });

  it('says a change when only our answers were being sent', () => {
    const { book: b, changes } = book([key(1)]);
    b.clear();
    expect(changes()).toBe(1);
  });
});
