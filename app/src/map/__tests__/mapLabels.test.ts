// The Map tab's names (docs/DESIGN.md "Map chrome" 8) from the shared rules in
// packages/design: stand names beside their markers, and zone names that give way to stands.
import { LABEL_HEIGHT, mapChrome, rectsOverlap, standLabelCandidate } from '@huntclub/design';

import { polygonBounds } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';

import { SCREENSHOT_GROUND, SCREENSHOT_NOW } from '../../screenshot/sample';
import { screenshotMapData } from '../../screenshot/sampleRadio';
import { NOW, hunterFixture, openStandFixture } from '../../test-utils/mapFixtures';
import { mapTextScale, maxFontScale } from '../../theme';
import { screenPoint, type CameraView } from '../geo';
import { mapLabels, type LabelledZone } from '../mapLabels';

const SIZE = { width: 390, height: 701 };
const CENTRE = { lat: 40.8, lon: -77.85 };
const view = (zoom: number): CameraView => ({ center: CENTRE, zoom, bearing: 0 });

/** A square zone whose north edge runs `northOf` degrees above the map's centre. */
const zone = (id: number, name: string, northOf: number): LabelledZone => {
  const n = CENTRE.lat + northOf;
  const s = n - 0.002;
  const w = CENTRE.lon - 0.001;
  const e = CENTRE.lon + 0.001;
  return {
    id: String(id),
    name,
    boundary: {
      type: 'Polygon',
      coordinates: [
        [
          [w, n],
          [e, n],
          [e, s],
          [w, s],
          [w, n],
        ],
      ],
    },
  };
};

/** The stand at the map's centre, and its 48 px target on screen. */
const stand = { ...openStandFixture, position: CENTRE };
const standTarget = (zoom: number) => {
  const { x, y } = screenPoint(stand.position, view(zoom), SIZE);
  return standLabelCandidate({ ...stand, x, y, mapWidth: SIZE.width }).marker;
};

/** An empty map at `zoom`, `SIZE` big, nothing selected: a test adds its stands and zones. */
const mapAt = (zoom: number) => ({
  stands: [],
  zones: [],
  view: view(zoom),
  size: SIZE,
  selected: null,
});

/** Close in: the stands' names and the zones' all show. */
const deep = 16;

describe('mapLabels', () => {
  it('names the stands beside their markers, on the right with room there', () => {
    const labels = mapLabels({ ...mapAt(deep), stands: [stand] });
    expect([...labels.stands]).toEqual([[stand.id, 'right']]);
    expect(mapLabels({ ...mapAt(mapChrome.labels.minZoom - 1), stands: [stand] }).stands.size).toBe(
      0,
    );
  });

  it('leaves a zone name where it is when no stand is under it', () => {
    // North edge far above the stand: its name sits just inside it, `zone.drop` px down.
    const labels = mapLabels({
      ...mapAt(deep),
      stands: [stand],
      zones: [zone(1, 'North 40', 0.001)],
    });
    expect(labels.zones).toEqual([
      expect.objectContaining({ id: '1', text: 'North 40', dy: mapChrome.labels.zone.drop }),
    ]);
  });

  it('moves a zone name off a stand it would cover, so a tap there lands on the stand', () => {
    // The north edge just above the stand: the name would sit on the stand's marker.
    const zoom = deep;
    const edge = zone(2, 'Creek Bottom', 0.00002);
    const [label] = mapLabels({ ...mapAt(zoom), stands: [stand], zones: [edge] }).zones;
    expect(label).toBeDefined();
    expect(label!.dy).not.toBe(mapChrome.labels.zone.drop);
    const point = screenPoint(label!.position, view(zoom), SIZE);
    const height = LABEL_HEIGHT;
    const rect = { x: 0, y: point.y + label!.dy - height / 2, width: SIZE.width, height };
    expect(rectsOverlap(rect, standTarget(zoom))).toBe(false);
  });

  it('shows no zone names below the label zoom', () => {
    const zones = [zone(1, 'North 40', 0.001)];
    expect(mapLabels({ ...mapAt(mapChrome.labels.minZoom - 0.5), zones }).zones).toEqual([]);
    expect(mapLabels({ ...mapAt(deep), zones }).zones.map((a) => a.id)).toEqual(['1']);
  });
});

describe('mapLabels', () => {
  it.each([
    // The square-mile sample fitted to each map: the 390 pt phone's open map, the board's map pane.
    ['the phone', { width: 390, height: 701 }, 13.6],
    ['the clubhouse board', { width: 616, height: 800 }, 14.3],
  ])("names the club's open stand and zones on its framed ground on %s", (_, size, zoom) => {
    const [west, south, east, north] = polygonBounds(SAMPLE_PROPERTY.boundary);
    const framed: CameraView = {
      center: { lat: (south + north) / 2, lon: (west + east) / 2 },
      zoom,
      bearing: 0,
    };
    const { hunters, openStands } = screenshotMapData(SCREENSHOT_NOW);
    const labels = mapLabels({
      stands: openStands,
      zones: SCREENSHOT_GROUND.zones,
      view: framed,
      size,
      selected: null,
      hunters,
      now: SCREENSHOT_NOW,
    });
    expect(zoom).toBeGreaterThanOrEqual(mapChrome.labels.minZoom);
    expect([...labels.stands.keys()]).toEqual(openStands.map((s) => s.id));
    expect(labels.zones.map((a) => a.text).sort()).toEqual(['Creek Bottom', 'North 40']);
    expect(labels.hunters.size).toBe(hunters.length);
  });

  it("names hunters first, and a stand's name gives way to a hunter beside it", () => {
    // Dale just below the stand: alone the stand is named on its right; with Dale there, Dale's
    // name takes the right and the stand's gives way to the left, clear of him (its 10 px gap).
    const dale = hunterFixture(1, { position: { lat: CENTRE.lat - 0.00003, lon: CENTRE.lon } });
    expect(mapLabels({ ...mapAt(deep), stands: [stand] }).stands.has(stand.id)).toBe(true);
    const labels = mapLabels({ ...mapAt(deep), stands: [stand], hunters: [dale], now: NOW });
    expect([...labels.hunters]).toEqual([[dale.id, 'right']]);
    expect([...labels.stands]).toEqual([[stand.id, 'left']]);
    // A hunter under the sheet keeps the ring only.
    const sheet = [{ x: 0, y: 0, width: SIZE.width, height: SIZE.height }];
    expect(
      mapLabels({ ...mapAt(deep), covered: sheet, hunters: [dale], now: NOW }).hunters.size,
    ).toBe(0);
  });
});

describe('mapLabels', () => {
  it('keeps room for names that wrap at 200% text (mapTextScale)', () => {
    expect([0.85, 1, 1.5, 2, 3.1].map(mapTextScale)).toEqual([
      1,
      1,
      1.5,
      maxFontScale,
      maxFontScale,
    ]);
    // Big Oak Ladder about 40 px below Ridge Stand: at 100% each name is one line, clear of the
    // other's 48 px target. At 200% each wraps to two lines: Ridge Stand's, 10 px out from its
    // marker (labels.standGap), still clears Big Oak's target on the right; Big Oak's two lines
    // find no side clear of Ridge Stand's name and target, so it gives way.
    const zoom = 19;
    const oak = { ...openStandFixture, id: 'oak', name: 'Big Oak Ladder', position: CENTRE };
    const ridge = { ...stand, position: { ...CENTRE, lat: CENTRE.lat + 0.0000407 } };
    const gap = screenPoint(oak.position, view(zoom), SIZE).y;
    expect(gap - screenPoint(ridge.position, view(zoom), SIZE).y).toBeCloseTo(40, 0);
    expect(mapLabels({ ...mapAt(zoom), stands: [ridge, oak] }).stands.size).toBe(2);
    const big = mapLabels({ ...mapAt(zoom), stands: [ridge, oak], textScale: mapTextScale(2) });
    expect([...big.stands]).toEqual([[ridge.id, 'right']]);
  });
});
