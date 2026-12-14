import { isRecord, parsedJson } from '../json';

describe('parsedJson', () => {
  it('reads saved JSON back', () => {
    expect(parsedJson('{"a":1}')).toEqual({ a: 1 });
    expect(parsedJson('null')).toBeNull();
  });

  it.each([null, undefined, '', '{"a":', 'not json'])('reads %p as none, never throwing', (raw) => {
    expect(parsedJson(raw)).toBeUndefined();
  });
});

it('isRecord: an object, never null or an array', () => {
  expect(isRecord({ a: 1 })).toBe(true);
  expect([null, [], 'x', 1].map(isRecord)).toEqual([false, false, false, false]);
});
