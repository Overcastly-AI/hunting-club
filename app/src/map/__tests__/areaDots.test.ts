import { areaOutline } from '@huntclub/design';

import { areaDots, type AreaDot } from '../areaDots';
import { groundPoint, screenPoint, type CameraView } from '../geo';

const LAYOUT = { spacing: 6, zooms: { min: 15, max: 17 } };
const ORIGIN = { lat: 40.8, lon: -77.86 };
const NONE = { width: 0, height: 0 };
const at = (zoom: number): CameraView => ({ center: ORIGIN, zoom, bearing: 0 });

/** A ring of [lon, lat] corners `x, y` screen points from ORIGIN at zoom `LAYOUT.zooms.max`. */
function ring(corners: readonly (readonly [number, number])[], closed = true): number[][] {
  const lonLats = corners.map(([x, y]) => {
    const { lon, lat } = groundPoint({ x, y }, at(LAYOUT.zooms.max), NONE);
    return [lon, lat];
  });
  return closed ? [...lonLats, lonLats[0]!] : lonLats;
}
const polygon = (...rings: number[][][]) => ({ type: 'Polygon', coordinates: rings });

/** A 60 by 30 point box: 180 points round, 30 dots at 6 apart. */
const BOX = ring([
  [0, 0],
  [60, 0],
  [60, 30],
  [0, 30],
]);
/** A 12 by 12 point hole in it. */
const HOLE = ring([
  [24, 9],
  [24, 21],
  [36, 21],
  [36, 9],
]);

/** Where each dot is drawn at `zoom`, of those shown there, in screen points from ORIGIN. */
const drawn = (dots: readonly AreaDot[], zoom: number) =>
  dots
    .filter((dot) => zoom >= dot.properties.minZoom)
    .map((dot) => {
      const [lon, lat] = dot.geometry.coordinates as [number, number];
      return screenPoint({ lat, lon }, at(zoom), NONE);
    });
/** How far round BOX, clockwise from its first corner, each of `points` (at the top zoom) is. */
const roundBox = ({ x, y }: { x: number; y: number }) =>
  Math.abs(y) < 1e-6
    ? x
    : Math.abs(x - 60) < 1e-6
      ? 60 + y
      : Math.abs(y - 30) < 1e-6
        ? 150 - x
        : 180 - y;
/**
 * The gaps along BOX's edge between the dots shown at `zoom`, in screen points at that zoom.
 */
const gaps = (dots: readonly AreaDot[], zoom: number) => {
  const shown = new Set(dots.filter((dot) => zoom >= dot.properties.minZoom));
  const walked = drawn(dots, LAYOUT.zooms.max)
    .filter((_, i) => shown.has(dots[i]!))
    .map((point) => roundBox(point) / 2 ** (LAYOUT.zooms.max - zoom));
  return walked.slice(1).map((d, i) => d - walked[i]!);
};

describe('areaDots', () => {
  it('lays a dot every `spacing` points along the edge at the top zoom, from the first corner', () => {
    const points = drawn(areaDots([polygon(BOX)], LAYOUT), LAYOUT.zooms.max);
    expect(points).toHaveLength(30);
    expect(points[0]!.x).toBeCloseTo(0, 6);
    expect(points[0]!.y).toBeCloseTo(0, 6);
    for (const gap of gaps(areaDots([polygon(BOX)], LAYOUT), 17))
      expect(gap).toBeCloseTo(LAYOUT.spacing, 6);
    // On the edge: every dot is on one of the box's sides.
    for (const { x, y } of points) {
      const onSide = [Math.abs(y), Math.abs(x - 60), Math.abs(y - 30), Math.abs(x)];
      expect(Math.min(...onSide)).toBeLessThan(1e-6);
    }
  });

  it('turns corners on the walk: a dot can fall part way along the next side', () => {
    const points = drawn(
      areaDots(
        [
          polygon(
            ring([
              [0, 0],
              [10, 0],
              [10, 10],
              [0, 10],
            ]),
          ),
        ],
        LAYOUT,
      ),
      17,
    );
    // 40 round: dots at 0 and 6 (top), 12 and 18 (down the right), 24 and 30 (bottom), 36 (left).
    expect(points.map(({ x, y }) => [Math.round(x), Math.round(y)])).toEqual([
      [0, 0],
      [6, 0],
      [10, 2],
      [10, 8],
      [6, 10],
      [0, 10],
      [0, 4],
    ]);
  });

  it('dots a closed ring start once, and closes a ring that is left open', () => {
    const closed = areaDots([polygon(BOX)], LAYOUT);
    const firsts = drawn(closed, 17).filter(({ x, y }) => Math.hypot(x, y) < 1e-6);
    expect(firsts).toHaveLength(1);
    expect(
      areaDots(
        [
          polygon(
            ring(
              [
                [0, 0],
                [60, 0],
                [60, 30],
                [0, 30],
              ],
              false,
            ),
          ),
        ],
        LAYOUT,
      ),
    ).toEqual(closed);
  });

  it('drops every other dot per zoom out, so they stay `spacing` apart on screen', () => {
    const dots = areaDots([polygon(BOX)], LAYOUT);
    for (const [zoom, count] of [
      [17, 30],
      [16, 15],
      [15, 8],
    ] as const) {
      expect(drawn(dots, zoom)).toHaveLength(count);
      for (const gap of gaps(dots, zoom)) expect(gap).toBeCloseTo(LAYOUT.spacing, 6);
    }
    // Below the lowest step the lowest step's dots all show, closer.
    expect(drawn(dots, 12)).toHaveLength(8);
    expect(new Set(dots.map((dot) => dot.properties.minZoom))).toEqual(new Set([0, 16, 17]));
  });

  it('dots a hole as its own ring, and each polygon of a multipolygon', () => {
    const outer = areaDots([polygon(BOX)], LAYOUT);
    const hole = areaDots([polygon(HOLE)], LAYOUT);
    expect(hole).toHaveLength(8);
    expect(areaDots([polygon(BOX, HOLE)], LAYOUT)).toEqual([...outer, ...hole]);
    const multi = { type: 'MultiPolygon', coordinates: [[BOX], [HOLE]] };
    expect(areaDots([multi], LAYOUT)).toEqual([...outer, ...hole]);
    expect(areaDots([polygon(BOX), polygon(HOLE)], LAYOUT)).toEqual([...outer, ...hole]);
  });

  it('draws nothing for no areas or an empty ring', () => {
    expect(areaDots([])).toEqual([]);
    expect(areaDots([polygon([])])).toEqual([]);
  });

  it('lays the outline token by default', () => {
    const { min, max } = areaOutline.dotZooms;
    const dots = areaDots([polygon(BOX)]);
    // BOX is 180 points round at zoom 17.
    expect(dots).toHaveLength(Math.ceil((180 * 2 ** (max - 17)) / areaOutline.spacing));
    for (const { properties } of dots)
      expect(
        properties.minZoom === 0 || (properties.minZoom > min && properties.minZoom <= max),
      ).toBe(true);
  });
});
