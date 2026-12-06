import { AppMessageType, HelpAnswer, type AppMessage } from '@huntclub/mesh';
import {
  answerOf,
  mergeAnswers,
  replyTo,
  responseOf,
  withLatestAnswer,
  type HelpResponse,
} from '../helpAnswers';

const DALE = 0x2000;
const SAM = 0x3000;
const answer = (member: number, a: HelpAnswer, time?: number, heardAt = 1): HelpResponse => ({
  member,
  answer: a,
  ...(time === undefined ? {} : { time }),
  heardAt,
});

describe('the latest answer from a person wins', () => {
  it.each([
    ['a later time', 100, 101, HelpAnswer.CantCome],
    ['the same time, heard later', 100, 100, HelpAnswer.CantCome],
    ['no time on the new one, heard later', 100, undefined, HelpAnswer.CantCome],
    ['no time on the old one, heard later', undefined, 100, HelpAnswer.CantCome],
    ['an older time heard later (a slow relay) loses', 101, 100, HelpAnswer.Coming],
  ] as const)('%s', (_name, firstTime, nextTime, expected) => {
    const first = [answer(DALE, HelpAnswer.Coming, firstTime)];
    const next = withLatestAnswer(first, answer(DALE, HelpAnswer.CantCome, nextTime, 2)) ?? first;
    expect(next).toHaveLength(1);
    expect(answerOf(next, DALE)).toBe(expected);
  });

  it('keeps one answer per person, the latest answered last', () => {
    let list: HelpResponse[] = [];
    list = withLatestAnswer(list, answer(DALE, HelpAnswer.Coming, 1))!;
    list = withLatestAnswer(list, answer(SAM, HelpAnswer.CantCome, 2))!;
    list = withLatestAnswer(list, answer(DALE, HelpAnswer.CantCome, 3))!;
    expect(list.map((r) => [r.member, r.answer])).toEqual([
      [SAM, HelpAnswer.CantCome],
      [DALE, HelpAnswer.CantCome],
    ]);
    expect(answerOf(list, 0x9999)).toBeUndefined();
    expect(answerOf(undefined, DALE)).toBeUndefined();
  });
});

describe('two lists of answers to one request, as one', () => {
  const CARL = 0x4000;

  it("keeps each person's latest from either list, the later list winning a tie", () => {
    const earlier = [
      answer(DALE, HelpAnswer.Coming, 100),
      answer(SAM, HelpAnswer.Coming, 102),
      answer(CARL, HelpAnswer.Coming),
    ];
    const later = [
      answer(DALE, HelpAnswer.CantCome, 101, 2),
      // Older than what the earlier list has for Sam (a slow relay): dropped.
      answer(SAM, HelpAnswer.CantCome, 101, 2),
      answer(CARL, HelpAnswer.CantCome, undefined, 2),
    ];
    const all = mergeAnswers(earlier, later);
    expect(all).toHaveLength(3);
    expect(answerOf(all, DALE)).toBe(HelpAnswer.CantCome);
    expect(answerOf(all, SAM)).toBe(HelpAnswer.Coming);
    expect(answerOf(all, CARL)).toBe(HelpAnswer.CantCome);
  });

  it('keeps answers found in only one list, and leaves both lists as they were', () => {
    const earlier = [answer(DALE, HelpAnswer.Coming, 100)];
    const later = [answer(SAM, HelpAnswer.CantCome, 50)];
    expect(mergeAnswers(earlier, later)).toEqual([...earlier, ...later]);
    expect(mergeAnswers([], later)).toEqual(later);
    expect(mergeAnswers(earlier, [])).toEqual(earlier);
    expect(earlier).toHaveLength(1);
  });
});

describe('which request an answer is for', () => {
  const reply: AppMessage = {
    type: AppMessageType.HelpReply,
    id: 1,
    sender: SAM,
    time: 50,
    subject: DALE,
    ackedId: 9,
    answer: HelpAnswer.Coming,
  };

  it('matches the asker and the request id only', () => {
    expect(replyTo(reply, { sender: DALE, id: 9 })).toBe(reply);
    expect(replyTo(reply, { sender: DALE, id: 8 })).toBeUndefined();
    expect(replyTo(reply, { sender: SAM, id: 9 })).toBeUndefined();
    expect(
      replyTo(
        { type: AppMessageType.Receipt, id: 1, sender: SAM, ackedId: 9 },
        { sender: DALE, id: 9 },
      ),
    ).toBeUndefined();
  });

  it('keeps who answered, what, and when', () => {
    expect(responseOf(reply as Extract<AppMessage, { type: AppMessageType.HelpReply }>, 7)).toEqual(
      {
        member: SAM,
        answer: HelpAnswer.Coming,
        time: 50,
        heardAt: 7,
      },
    );
  });
});
