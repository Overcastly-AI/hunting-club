import { HOUR_MS, SECOND_MS } from '../config';
import { heardThisOuting, nodePosition, outingPosition } from '../position';

const SINCE = Date.UTC(2026, 10, 26, 12);
const FIX = { latitudeI: 460000000, longitudeI: -940000000 };

describe('heardThisOuting: one freshness rule for the map, alerts and overdue pins', () => {
  it.each<[string, number, { since?: number; checkedOutAt?: number }, boolean]>([
    ['no bounds', SINCE - HOUR_MS, {}, true],
    ['at check-in', SINCE, { since: SINCE }, true],
    ['after check-in', SINCE + 1, { since: SINCE }, true],
    ['before check-in (a missed check-out)', SINCE - 1, { since: SINCE }, false],
    ['at the check-out', SINCE, { checkedOutAt: SINCE }, false],
    ['after the check-out', SINCE + 1, { checkedOutAt: SINCE }, true],
    [
      'after check-in but not after a later check-out',
      SINCE + 5,
      { since: SINCE, checkedOutAt: SINCE + 10 },
      false,
    ],
  ])('%s', (_name, heardAt, outing, counts) => {
    expect(heardThisOuting(heardAt, outing)).toBe(counts);
  });
});

describe('outingPosition', () => {
  it('reads the node position dated by when this phone heard it, and keeps only this outing', () => {
    const node = { position: { ...FIX, time: 1 }, positionAt: SINCE + HOUR_MS };
    expect(nodePosition(node)).toEqual({ lat: 46, lon: -94, heardAt: SINCE + HOUR_MS });
    expect(outingPosition(node, { since: SINCE })).toEqual(nodePosition(node));
    expect(outingPosition(node, { since: SINCE + 2 * HOUR_MS })).toBeUndefined();
    expect(outingPosition(undefined, {})).toBeUndefined();
  });

  it('with no fix or no time for it: nothing', () => {
    expect(nodePosition({ position: { latitudeI: 0, longitudeI: 0, time: 5 } })).toBeUndefined();
    expect(nodePosition({ position: FIX })).toBeUndefined();
    expect(nodePosition({ position: FIX, lastHeard: 7 })).toEqual({
      lat: 46,
      lon: -94,
      heardAt: 7 * SECOND_MS,
    });
  });
});
