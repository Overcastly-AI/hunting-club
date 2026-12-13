// The one deny-list and its walk (the server logger and the crash scrubber both read them).
import {
  isDeniedCrashKey,
  isDeniedKey,
  redactTree,
  WALK_INTO,
  type RedactRules,
} from '../redaction';
import { DENIED_KEYS, KEPT_KEYS } from '../testing';

const GONE = '[gone]';
const rules: RedactRules = {
  isDeniedKey,
  replacement: GONE,
  maxDepth: 4,
  leaf: (value) => (value === 'secret words' ? GONE : WALK_INTO),
};

describe('isDeniedKey', () => {
  it.each(DENIED_KEYS)('denies %s', (key) => expect(isDeniedKey(key)).toBe(true));
  it.each(KEPT_KEYS)('keeps %s', (key) => expect(isDeniedKey(key)).toBe(false));
  it('keeps an error code and a link, which the server logs', () => {
    expect(isDeniedKey('code')).toBe(false);
    expect(isDeniedKey('url')).toBe(false);
  });
});

describe('isDeniedCrashKey', () => {
  it.each(DENIED_KEYS)('denies %s, as the logs do', (key) =>
    expect(isDeniedCrashKey(key)).toBe(true),
  );
  it.each(['joinKey', 'messageBody', 'lastMessage', 'lat', 'joinLink', 'inviteCode', 'session'])(
    'also denies %s',
    (key) => expect(isDeniedCrashKey(key)).toBe(true),
  );
  it.each(KEPT_KEYS)('keeps %s', (key) => expect(isDeniedCrashKey(key)).toBe(false));
});

describe('redactTree', () => {
  it('replaces denied keys at every depth, in objects and arrays, and keeps the rest', () => {
    const input = { club: 'c1', channel: { psk: 'AQ==', list: [{ token: 't', ok: 1 }] }, n: null };
    expect(redactTree(input, rules)).toEqual({
      club: 'c1',
      channel: { psk: GONE, list: [{ token: GONE, ok: 1 }] },
      n: null,
    });
    expect(input.channel.psk).toBe('AQ==');
  });

  it('passes every value to the leaf first', () => {
    expect(redactTree({ note: 'secret words', other: 'fine' }, rules)).toEqual({
      note: GONE,
      other: 'fine',
    });
  });

  it('cuts cycles and values past the depth', () => {
    const loop: Record<string, unknown> = { a: 1 };
    loop.self = loop;
    expect(redactTree(loop, rules)).toEqual({ a: 1, self: GONE });
    expect(redactTree({ a: { b: { c: { d: { e: 'bottom' } } } } }, rules)).toEqual({
      a: { b: { c: { d: GONE } } },
    });
  });
});
