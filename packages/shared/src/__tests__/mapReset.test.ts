import type { Bounds } from '../maps';
import { asksToFindLand, clubMapOpening, MAP_RESET_CAMERA, mapResetTarget } from '../mapReset';

const YOU = { lat: 40.8, lon: -77.86 };
const GROUND: Bounds = [-77.9, 40.78, -77.84, 40.82];
const OLD_MAP: Bounds = [-78, 40, -77, 41];
const NEW_MAP: Bounds = [-79, 41, -78, 42];
const saved = [
  { bounds: OLD_MAP, downloadedAt: 1_000 },
  { bounds: NEW_MAP, downloadedAt: 2_000 },
];

describe('mapResetTarget', () => {
  it('centres on you first, when the phone has a fix', () => {
    expect(mapResetTarget({ you: YOU, ground: GROUND, savedMaps: saved })).toEqual({
      kind: 'you',
      center: YOU,
    });
  });

  it("frames the club's ground with no fix (location off, or none yet)", () => {
    expect(mapResetTarget({ you: null, ground: GROUND, savedMaps: saved })).toEqual({
      kind: 'ground',
      bounds: GROUND,
    });
  });

  it('frames the area downloaded last with no fix and no ground (a free party)', () => {
    expect(mapResetTarget({ you: null, ground: undefined, savedMaps: saved })).toEqual({
      kind: 'savedMap',
      bounds: NEW_MAP,
    });
    // Newest by when it finished downloading, whatever the list's order.
    expect(mapResetTarget({ savedMaps: [...saved].reverse() })).toEqual({
      kind: 'savedMap',
      bounds: NEW_MAP,
    });
  });

  it('never frames a map still downloading', () => {
    expect(
      mapResetTarget({
        savedMaps: [
          { bounds: NEW_MAP, downloadedAt: null },
          { bounds: OLD_MAP, downloadedAt: 1_000 },
        ],
      }),
    ).toEqual({ kind: 'savedMap', bounds: OLD_MAP });
    expect(mapResetTarget({ savedMaps: [{ bounds: NEW_MAP, downloadedAt: null }] })).toEqual({
      kind: 'none',
    });
  });

  it('stays put with nothing known', () => {
    expect(mapResetTarget({})).toEqual({ kind: 'none' });
    expect(mapResetTarget({ you: null, ground: null, savedMaps: [] })).toEqual({ kind: 'none' });
  });

  it('always comes back north up and flat', () => {
    expect(MAP_RESET_CAMERA).toEqual({ bearing: 0, pitch: 0 });
  });

  it('asks a club map to find the land only when it knows nowhere to open', () => {
    expect(asksToFindLand(mapResetTarget({}))).toBe(true);
    expect(asksToFindLand(mapResetTarget({ you: YOU }))).toBe(false);
    expect(asksToFindLand(mapResetTarget({ ground: GROUND }))).toBe(false);
    expect(asksToFindLand(mapResetTarget({ savedMaps: saved }))).toBe(false);
  });
});

describe('clubMapOpening', () => {
  it("opens a club map on the club's ground, even with a fix elsewhere", () => {
    expect(clubMapOpening({ you: YOU, ground: GROUND, savedMaps: saved })).toEqual({
      kind: 'ground',
      bounds: GROUND,
    });
  });

  it('with no ground, opens where the reset goes', () => {
    expect(clubMapOpening({ you: YOU, savedMaps: saved })).toEqual({ kind: 'you', center: YOU });
    expect(clubMapOpening({ savedMaps: saved })).toEqual({ kind: 'savedMap', bounds: NEW_MAP });
    expect(clubMapOpening({})).toEqual({ kind: 'none' });
  });
});
