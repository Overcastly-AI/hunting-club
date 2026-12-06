// The club's ground on a map, shared by the Map tab and the clubhouse board.
import { BASEMAPS, clubGroundBounds, polygonBounds } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';

import { boardFramePoints } from '../../board/boardFrame';
import { openStandOnMap } from '../../checkin/placement';
import { SCREENSHOT_CLUB } from '../../screenshot/sample';
import { baseOf, DEFAULT_BASEMAP_LAYER } from '../basemaps';
import { boundsCorners, clubPackFor, propertyBounds } from '../clubGround';
import { boundsAround } from '../geo';
import type { Bounds } from '../tiles';

const LINE = SAMPLE_PROPERTY.boundary;
const PACK_BOX: Bounds = [-90.1, 39.9, -89.9, 40.1];
const STANDS = SCREENSHOT_CLUB.stands;

describe('propertyBounds', () => {
  it('is the property line, else the areas and stands, else the map pack, else nothing', () => {
    const pack = { bounds: PACK_BOX };
    const areas = Object.values(SAMPLE_PROPERTY.areas);
    // The line alone, as the web admin's club map opens (shared clubGroundBounds).
    expect(propertyBounds({ boundary: LINE, areas, pack, stands: STANDS })).toEqual(
      polygonBounds(LINE),
    );
    expect(propertyBounds({ boundary: null, areas, pack, stands: STANDS })).toEqual(
      clubGroundBounds({
        areas: areas.map((a) => a.boundary),
        points: STANDS.map((s) => [s.position.lon, s.position.lat] as const),
      }),
    );
    // Stands alone may be one spot: framed with room around them.
    expect(propertyBounds({ pack, stands: STANDS })).toEqual(
      boundsAround(STANDS.map((s) => s.position)),
    );
    expect(propertyBounds({ boundary: null, pack, stands: [] })).toEqual(PACK_BOX);
    expect(propertyBounds({ stands: [] })).toBeUndefined();
    expect(propertyBounds({})).toBeUndefined();
  });
});

it("picks the club's map pack for the basemap's tiles", () => {
  const pack = (source: string) => ({
    clubId: 'c1',
    source,
    packId: source,
    bounds: PACK_BOX,
    minZoom: 10,
    maxZoom: 16,
    sizeBytes: 1,
    builtAt: '2026-11-20T08:00:00.000Z',
    localUri: `file:///${source}.pmtiles`,
    downloadedAt: 0,
  });
  const ours = BASEMAPS[baseOf(DEFAULT_BASEMAP_LAYER)].source;
  expect(clubPackFor([pack('other'), pack(ours)], DEFAULT_BASEMAP_LAYER)?.source).toBe(ours);
  expect(clubPackFor([pack('other')], DEFAULT_BASEMAP_LAYER)).toBeUndefined();
});

it("draws a club stand as an open stand marker, a pin when its type isn't known", () => {
  const stand = STANDS[0]!;
  expect(openStandOnMap(stand)).toEqual({
    id: `stand-${stand.meshId}`,
    name: stand.name,
    type: stand.type,
    position: stand.position,
  });
  const { type: _type, ...untyped } = stand;
  expect(openStandOnMap(untyped)).not.toHaveProperty('type');
});

describe('boardFramePoints', () => {
  const hunter = { lat: 40.2, lon: -89.5 };
  const pin = { lat: 40.3, lon: -89.4 };
  const clubhouse = { lat: 41, lon: -88 };

  it("frames the club's ground with everyone out and every pin, leaving the clubhouse out", () => {
    expect(
      boardFramePoints({ property: PACK_BOX, hunters: [hunter], pins: [pin], clubhouse }),
    ).toEqual([...boundsCorners(PACK_BOX), hunter, pin]);
  });

  it('with no ground, frames everyone out around the clubhouse', () => {
    expect(
      boardFramePoints({ property: undefined, hunters: [hunter], pins: [], clubhouse }),
    ).toEqual([clubhouse, hunter]);
    expect(
      boardFramePoints({ property: undefined, hunters: [], pins: [], clubhouse: undefined }),
    ).toEqual([]);
  });

  it("keeps the ground's box when nobody is out", () => {
    const points = boardFramePoints({ property: PACK_BOX, hunters: [], pins: [], clubhouse });
    expect(boundsAround(points)).toEqual(PACK_BOX);
  });
});
