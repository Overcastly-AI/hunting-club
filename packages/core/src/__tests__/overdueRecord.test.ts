// OverdueRecord (overdueRecord.ts) on its own: deadlines raised and alerted.

import { OverdueRecord } from '../overdueRecord';
import type { OverdueEvent } from '../overdueRules';

function record() {
  const raised: OverdueEvent[] = [];
  return { record: new OverdueRecord((e) => raised.push(e)), raised };
}

describe('OverdueRecord', () => {
  it('says each deadline raised once, by its key', () => {
    const { record: r, raised } = record();
    r.raise(7, 1, 1_000, false, 'detected');
    r.raise(7, 1, 1_000, false, 'heard');
    r.raise(7, 1, 1_000, false, 'heard', '7:id1');
    expect(raised).toEqual([
      { subject: 7, self: false, checkInId: 1, overdueAt: 1_000, source: 'detected' },
      { subject: 7, self: false, checkInId: 1, overdueAt: 1_000, source: 'heard' },
    ]);
    expect(r.isRaised('7:1000')).toBe(true);
    expect(r.isHandled('7:id1')).toBe(true);
  });

  it('notes deadlines raised quietly, and alerted once, oldest first', () => {
    const { record: r, raised } = record();
    r.markRaised('self:1:0');
    r.raise(1, 1, 5, true, 'detected', 'self:1:0');
    expect(raised).toEqual([]);
    expect(r.isHandled('2:5')).toBe(false);
    expect(r.markAlerted('2:5')).toBe(true);
    expect(r.markAlerted('2:5')).toBe(false);
    r.markAlerted('3:5');
    expect(r.isHandled('2:5')).toBe(true);
    expect(r.isRaised('2:5')).toBe(false);
    expect(r.alertedKeys).toEqual(['2:5', '3:5']);
  });

  it('forgets the deadlines picked; says when an alerted one went', () => {
    const { record: r, raised } = record();
    r.raise(2, 1, 5, false, 'detected');
    r.markAlerted('3:5');
    expect(r.forget((key) => key.startsWith('2:'))).toBe(false);
    r.raise(2, 1, 5, false, 'detected');
    expect(raised).toHaveLength(2);
    expect(r.forget(() => true)).toBe(true);
    expect(r.alertedKeys).toEqual([]);
    expect(r.forget(() => true)).toBe(false);
  });
});
