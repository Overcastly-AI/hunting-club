import { structurallyEqual } from '../structurallyEqual';

describe('structurallyEqual', () => {
  it('compares primitives, arrays and objects all the way down', () => {
    expect(structurallyEqual(1, 1)).toBe(true);
    expect(structurallyEqual(Number.NaN, Number.NaN)).toBe(true);
    expect(structurallyEqual(null, null)).toBe(true);
    expect(structurallyEqual('a', 'b')).toBe(false);
    expect(structurallyEqual(null, {})).toBe(false);
    expect(structurallyEqual([1, { a: [2] }], [1, { a: [2] }])).toBe(true);
    expect(structurallyEqual([1, { a: [2] }], [1, { a: [3] }])).toBe(false);
    expect(structurallyEqual([1, 2], [1, 2, 3])).toBe(false);
    expect(structurallyEqual([], {})).toBe(false);
    expect(structurallyEqual({ a: 1, b: { c: 'x' } }, { b: { c: 'x' }, a: 1 })).toBe(true);
    expect(structurallyEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
  });

  it('treats a key set to undefined as absent', () => {
    expect(structurallyEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
  });
});
