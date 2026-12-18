import { deviceTimeZone } from '../../clock';
import type { Bounds } from '../../tiles/maps';
import {
  asksToFindLand,
  LAST_KNOWN_TILE_ZOOM,
  MAP_REGIONS,
  mapOpening,
  mapOpeningKey,
  regionOf,
  regionalView,
  roundLastKnown,
} from '../mapOpening';
import { MAP_RESET_CAMERA, mapResetTarget } from '../mapReset';
import { TILE_ZOOM_OFFSET } from '../../tiles/maps';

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
});

describe('mapResetTarget', () => {
  it('always comes back north up and flat', () => {
    expect(MAP_RESET_CAMERA).toEqual({ bearing: 0, pitch: 0 });
  });
});

const LAST = { lat: 40.79, lon: -77.85 };

const EASTERN = 'America/New_York';

// Every map's first camera (owner, 2026-12-08): never the whole US.
describe('mapOpening', () => {
  it("opens on the club's ground first, even with a fix elsewhere", () => {
    expect(
      mapOpening({
        ground: GROUND,
        you: YOU,
        lastKnown: LAST,
        savedMaps: saved,
        timeZone: EASTERN,
      }),
    ).toEqual({ kind: 'ground', bounds: GROUND });
  });

  it('opens on you before the ground when asked to (the Map tab)', () => {
    expect(mapOpening({ ground: GROUND, you: YOU, first: 'you' })).toEqual({
      kind: 'you',
      center: YOU,
    });
    expect(mapOpening({ ground: GROUND, you: null, first: 'you' }).kind).toBe('ground');
  });

  it('with no ground, opens on you', () => {
    expect(mapOpening({ you: YOU, lastKnown: LAST, savedMaps: saved })).toEqual({
      kind: 'you',
      center: YOU,
    });
  });

  it('with no fix yet, opens where the phone last was, a few miles across', () => {
    expect(mapOpening({ you: null, lastKnown: LAST, savedMaps: saved })).toEqual({
      kind: 'lastKnown',
      center: LAST,
      tileZoom: LAST_KNOWN_TILE_ZOOM,
      mapZoom: LAST_KNOWN_TILE_ZOOM - TILE_ZOOM_OFFSET,
    });
  });

  it('then on the area downloaded last', () => {
    expect(mapOpening({ savedMaps: saved })).toEqual({ kind: 'savedMap', bounds: NEW_MAP });
  });

  it("with nothing known, opens on the phone's region, never the whole country", () => {
    const opening = mapOpening({ timeZone: EASTERN });
    expect(opening).toEqual({ kind: 'region', ...regionalView(EASTERN) });
    expect(opening.kind === 'region' && opening.region).toBe('eastern');
    for (const region of Object.values(MAP_REGIONS)) expect(region.tileZoom).toBeGreaterThan(5);
  });
});

describe('mapOpening', () => {
  it('a still-downloading area never counts', () => {
    expect(mapOpening({ savedMaps: [{ bounds: NEW_MAP, downloadedAt: null }] }).kind).toBe(
      'region',
    );
  });

  it('keys each opening so a map only moves when a better place arrives', () => {
    expect(mapOpeningKey(mapOpening({ ground: GROUND }))).toBe(`ground:${GROUND.join(',')}`);
    expect(mapOpeningKey(mapOpening({ you: YOU }))).toBe(mapOpeningKey(mapOpening({ you: LAST })));
    expect(mapOpeningKey(mapOpening({ lastKnown: LAST }))).toBe('lastKnown:40.79,-77.85');
    // The regional default is the map's own first view: nothing to move to.
    expect(mapOpeningKey(mapOpening({ timeZone: 'America/Denver' }))).toBeNull();
  });

  it('asks a club map to find the land only when it has just the regional default', () => {
    expect(asksToFindLand(mapOpening({}))).toBe(true);
    expect(asksToFindLand(mapOpening({ you: YOU }))).toBe(false);
    expect(asksToFindLand(mapOpening({ lastKnown: LAST }))).toBe(false);
    expect(asksToFindLand(mapOpening({ ground: GROUND }))).toBe(false);
    expect(asksToFindLand(mapOpening({ savedMaps: saved }))).toBe(false);
  });
});

describe('regionOf', () => {
  it.each([
    ['America/New_York', 'eastern'],
    ['America/Indiana/Indianapolis', 'eastern'],
    ['America/Indiana/Knox', 'central'],
    ['America/Kentucky/Louisville', 'eastern'],
    ['America/Chicago', 'central'],
    ['America/North_Dakota/Center', 'central'],
    ['America/Denver', 'mountain'],
    ['America/Boise', 'mountain'],
    ['America/Phoenix', 'arizona'],
    ['America/Los_Angeles', 'pacific'],
    ['America/Anchorage', 'alaska'],
    ['Pacific/Honolulu', 'hawaii'],
    ['America/Puerto_Rico', 'puertoRico'],
    ['US/Central', 'central'],
    ['Europe/London', 'central'],
    [null, 'central'],
    ['', 'central'],
  ])('%s is %s', (zone, region) => expect(regionOf(zone)).toBe(region));
});

describe('deviceTimeZone', () => {
  it("reads the device's own zone, offline", () => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(deviceTimeZone()).toBe(zone || null);
  });

  it('is null where the zone cannot be read', () => {
    const spy = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
      throw new Error('no Intl');
    });
    expect(deviceTimeZone()).toBeNull();
    spy.mockRestore();
  });
});

describe('roundLastKnown', () => {
  it('keeps about a kilometre, never a precise position', () => {
    expect(roundLastKnown({ lat: 46.358123, lon: -94.200311 })).toEqual({ lat: 46.36, lon: -94.2 });
  });
});
