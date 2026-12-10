import {
  accuracyRing,
  bearingDeg,
  boundsAround,
  boundsAroundPoint,
  compassWord,
  destination,
  distanceAndDirection,
  distanceMeters,
  groundPoint,
  metersPerPoint,
  MIN_BOUNDS_SPAN_DEG,
  mapScaleBar,
  scentConeRing,
  SCENT_CONE,
  screenPoint,
} from '../geo';
import { FEET_PER_METRE, METRES_PER_MILE } from '@huntclub/shared';

describe('mapScaleBar', () => {
  // The steps and labels are tested with the shared `scaleBar`; this is the view's zoom to it.
  it('shows 500 ft at a typical hunting zoom', () => {
    const bar = mapScaleBar(40.79, 15.5);
    expect(bar.label).toBe('500 ft');
    expect(bar.length).toBeCloseTo(500 / FEET_PER_METRE / metersPerPoint(40.79, 15.5), 5);
  });
});

describe('scent cone', () => {
  const origin = { lat: 40.79, lon: -77.86 };

  it('builds a closed ring that starts at you and reaches downwind', () => {
    const ring = scentConeRing(origin, 270);
    expect(ring[0]).toEqual([origin.lon, origin.lat]);
    expect(ring[ring.length - 1]).toEqual(ring[0]);
    expect(ring).toHaveLength(SCENT_CONE.arcSteps + 3);
    // Every arc point is east of you for a west wind.
    for (const [lon] of ring.slice(1, -1)) expect(lon).toBeGreaterThan(origin.lon);
  });

  it('moves the right distance', () => {
    const north = destination(origin, 0, 1000);
    expect(north.lon).toBeCloseTo(origin.lon, 6);
    expect((north.lat - origin.lat) * 111_195).toBeCloseTo(1000, -1);
  });
});

describe('distanceMeters', () => {
  it('measures great-circle distance', () => {
    const a = { lat: 40.79, lon: -77.86 };
    expect(distanceMeters(a, a)).toBe(0);
    expect(distanceMeters(a, destination(a, 90, 1234))).toBeCloseTo(1234, 3);
  });
});

describe('bearing and direction', () => {
  const a = { lat: 40.79, lon: -77.86 };

  it('names compass directions', () => {
    expect(compassWord(0)).toBe('north');
    expect(compassWord(44)).toBe('northeast');
    expect(compassWord(181)).toBe('south');
    expect(compassWord(350)).toBe('north');
  });

  it('measures bearing and says how far and which way', () => {
    expect(bearingDeg(a, destination(a, 135, 500))).toBeCloseTo(135, 1);
    expect(distanceAndDirection(a, destination(a, 90, 50))).toBe('160 ft east');
    expect(distanceAndDirection(a, destination(a, 270, 3000))).toBe('1.9 mi west');
  });
});

describe('boundsAround', () => {
  it('is undefined with nothing to frame', () => {
    expect(boundsAround([])).toBeUndefined();
  });

  it('frames all points', () => {
    expect(
      boundsAround([
        { lat: 40, lon: -78 },
        { lat: 41, lon: -77 },
      ]),
    ).toEqual([-78, 40, -77, 41]);
  });

  it('keeps a single point at least the minimum span wide and tall', () => {
    const [west, south, east, north] = boundsAround([{ lat: 40, lon: -78 }])!;
    expect(east - west).toBeCloseTo(MIN_BOUNDS_SPAN_DEG);
    expect(north - south).toBeCloseTo(MIN_BOUNDS_SPAN_DEG);
  });
});

describe('boundsAroundPoint', () => {
  it('reaches the radius in every direction', () => {
    const center = { lat: 40.79, lon: -77.86 };
    const [west, south, east, north] = boundsAroundPoint(center, METRES_PER_MILE);
    for (const corner of [
      { lat: north, lon: center.lon },
      { lat: south, lon: center.lon },
      { lat: center.lat, lon: east },
      { lat: center.lat, lon: west },
    ]) {
      expect(distanceMeters(center, corner)).toBeCloseTo(METRES_PER_MILE, 0);
    }
  });
});

describe('groundPoint', () => {
  const size = { width: 390, height: 700 };

  it('undoes screenPoint, north up or turned', () => {
    const point = { lat: 40.0012, lon: -89.9987 };
    for (const bearing of [0, 37, 200]) {
      const view = { center: { lat: 40, lon: -90 }, zoom: 16, bearing };
      const ground = groundPoint(screenPoint(point, view, size), view, size);
      expect(ground.lat).toBeCloseTo(point.lat, 9);
      expect(ground.lon).toBeCloseTo(point.lon, 9);
    }
  });

  it('puts the middle of the map on its centre, and a drag right to the east', () => {
    const view = { center: { lat: 40, lon: -90 }, zoom: 15, bearing: 0 };
    const middle = groundPoint({ x: 195, y: 350 }, view, size);
    expect(middle.lat).toBeCloseTo(40, 9);
    expect(middle.lon).toBeCloseTo(-90, 9);
    const east = groundPoint({ x: 195 + 100, y: 350 }, view, size);
    expect(east.lon).toBeGreaterThan(-90);
    expect(east.lat).toBeCloseTo(40, 9);
    // 100 points at zoom 15 is 100 * metersPerPoint on the ground.
    expect(distanceMeters(view.center, east)).toBeCloseTo(100 * metersPerPoint(40, 15), 0);
  });
});

describe('accuracyRing', () => {
  it('is a closed ring `radius` metres round the fix', () => {
    const at = { lat: 40.79, lon: -89.6 };
    const ring = accuracyRing(at, 25);
    expect(ring[0]).toEqual(ring.at(-1));
    for (const [lon, lat] of ring) expect(distanceMeters(at, { lat, lon })).toBeCloseTo(25, 3);
  });
});
