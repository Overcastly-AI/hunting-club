// The club's ground on a map, shared by the Map tab and the clubhouse board.
import { BASEMAPS, clubGroundBounds, polygonBounds } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';

import { boardFramePoints } from '../../board/boardFrame';
import { openStandOnMap } from '../../checkin/placement';
import { SCREENSHOT_CLUB } from '../../screenshot/sample';
import { baseOf, DEFAULT_BASEMAP_LAYER } from '../basemaps';
import { boundsCorners, clubPacksFor, fittedProperties, propertyBounds } from '../clubGround';
import { boundsAround } from '../geo';
import type { Bounds } from '../tiles';

const LINE = SAMPLE_PROPERTY.boundary;
const PACK_BOX: Bounds = [-90.1, 39.9, -89.9, 40.1];
const STANDS = SCREENSHOT_CLUB.stands;

/** A second property east of the sample's, touching nothing. */
const EAST_LINE = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [-89.9, 40],
      [-89.8, 40],
      [-89.8, 40.05],
      [-89.9, 40.05],
      [-89.9, 40],
    ],
  ],
};
const HOME = { id: 'home', boundary: LINE };
const EAST = { id: 'east', boundary: EAST_LINE };

describe('propertyBounds', () => {
  it('is the property lines, else the zones and stands, else the map packs, else nothing', () => {
    const packs = [{ bounds: PACK_BOX }];
    const zones = Object.values(SAMPLE_PROPERTY.zones);
    // The line alone, as the web admin's club map opens (shared clubGroundBounds).
    expect(propertyBounds({ properties: [HOME], zones, packs, stands: STANDS })).toEqual(
      polygonBounds(LINE),
    );
    expect(propertyBounds({ properties: [], zones, packs, stands: STANDS })).toEqual(
      clubGroundBounds({
        zones: zones.map((a) => a.boundary),
        points: STANDS.map((s) => [s.position.lon, s.position.lat] as const),
      }),
    );
    // Stands alone may be one spot: framed with room around them.
    expect(propertyBounds({ packs, stands: STANDS })).toEqual(
      boundsAround(STANDS.map((s) => s.position)),
    );
    expect(propertyBounds({ properties: [], packs, stands: [] })).toEqual(PACK_BOX);
    // Two packs (two properties): the box around both.
    expect(propertyBounds({ packs: [...packs, { bounds: [-89, 40, -88, 41] }] })).toEqual([
      -90.1, 39.9, -88, 41,
    ]);
    expect(propertyBounds({ stands: [] })).toBeUndefined();
    expect(propertyBounds({})).toBeUndefined();
  });
});

describe('Fit property: all of them, or the one picked', () => {
  it('fits every property, or the selected one alone', () => {
    const all = propertyBounds({ properties: fittedProperties([HOME, EAST], null) });
    const [west, south] = polygonBounds(LINE);
    expect(all).toEqual([west, south, -89.8, 40.05]);
    expect(propertyBounds({ properties: fittedProperties([HOME, EAST], 'east') })).toEqual(
      polygonBounds(EAST_LINE),
    );
    expect(propertyBounds({ properties: fittedProperties([HOME, EAST], 'home') })).toEqual(
      polygonBounds(LINE),
    );
    // A selection that is gone fits them all.
    expect(fittedProperties([HOME, EAST], 'gone')).toEqual([HOME, EAST]);
  });
});

it("picks the club's map packs for the basemap's tiles, one per property", () => {
  const pack = (source: string, propertyId = 'home') => ({
    clubId: 'c1',
    propertyId,
    propertyName: propertyId,
    source,
    packId: `${propertyId}-${source}`,
    bounds: PACK_BOX,
    minZoom: 10,
    maxZoom: 16,
    sizeBytes: 1,
    builtAt: '2026-11-20T08:00:00.000Z',
    localUri: `file:///${source}.pmtiles`,
    downloadedAt: 0,
  });
  const ours = BASEMAPS[baseOf(DEFAULT_BASEMAP_LAYER)].source;
  expect(
    clubPacksFor([pack('other'), pack(ours), pack(ours, 'east')], DEFAULT_BASEMAP_LAYER).map(
      (p) => p.packId,
    ),
  ).toEqual([`home-${ours}`, `east-${ours}`]);
  expect(clubPacksFor([pack('other')], DEFAULT_BASEMAP_LAYER)).toEqual([]);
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
