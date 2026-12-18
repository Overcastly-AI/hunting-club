import { edgeDashes, type EdgeDash } from '../edgeDashes';
import { MAP_MAX_ZOOM, mapWorldSize, mercatorLonLat, mercatorXY } from '../../tiles/maps';

const LAYOUT = { dash: 7, gap: 5, zooms: { min: 15, max: 17 } };
const PERIOD = LAYOUT.dash + LAYOUT.gap;
/** Where the test rings are: px are counted from here at zoom `LAYOUT.zooms.max`. */
const [OX, OY] = mercatorXY(-77.86, 40.8);
const TOP = mapWorldSize(LAYOUT.zooms.max);

/** A ring of [lon, lat] corners `x, y` px from the origin at the top zoom. */
function ring(corners: readonly (readonly [number, number])[], closed = true): number[][] {
  const lonLats = corners.map(([x, y]) => mercatorLonLat(OX + x / TOP, OY + y / TOP));
  return closed ? [...lonLats, lonLats[0]!] : lonLats;
}
const polygon = (...rings: number[][][]) => ({ type: 'Polygon', coordinates: rings });

/** A 60 by 30 px box: 180 px round, 15 dashes of 12 px at the top zoom. */
const BOX = ring([
  [0, 0],
  [60, 0],
  [60, 30],
  [0, 30],
]);
/** A 12 by 12 px hole in it. */
const HOLE = ring([
  [24, 9],
  [24, 21],
  [36, 21],
  [36, 9],
]);

/** A dash's points in px from the origin at `zoom`. */
const px = (dash: EdgeDash, zoom: number) =>
  dash.geometry.coordinates.map(([lon, lat]) => {
    const [x, y] = mercatorXY(lon, lat);
    const size = mapWorldSize(zoom);
    return [(x - OX) * size, (y - OY) * size] as const;
  });
/** A dash's length on screen at `zoom`, round any corner it turns. */
const lengthAt = (dash: EdgeDash, zoom: number) =>
  px(dash, zoom).reduce(
    (sum, [x, y], i, all) =>
      i === 0 ? 0 : sum + Math.hypot(x - all[i - 1]![0], y - all[i - 1]![1]),
    0,
  );
/** The dashes laid for whole zoom `zoom` (those shown there). */
const shownAt = (dashes: readonly EdgeDash[], zoom: number) =>
  dashes.filter((d) => zoom >= d.properties.minZoom && zoom < d.properties.maxZoom);

describe('edgeDashes', () => {
  it('cuts the edge into dashes of the dash length, a period apart, at each zoom', () => {
    const dashes = edgeDashes([polygon(BOX)], LAYOUT);
    for (let zoom = LAYOUT.zooms.min; zoom <= LAYOUT.zooms.max; zoom++) {
      const shown = shownAt(dashes, zoom);
      const round = 180 / 2 ** (LAYOUT.zooms.max - zoom);
      expect(shown).toHaveLength(Math.ceil(round / PERIOD));
      // Every dash but a last one cut short by the ring's first corner is a whole dash.
      for (const dash of shown.slice(0, -1))
        expect(lengthAt(dash, zoom)).toBeCloseTo(LAYOUT.dash, 6);
      // Each starts a whole period after the last.
      const starts = shown.map((d) => px(d, zoom)[0]!);
      expect(starts[0]![0]).toBeCloseTo(0, 6);
      expect(starts[0]![1]).toBeCloseTo(0, 6);
      expect(starts[1]![0]).toBeCloseTo(PERIOD, 6);
    }
  });

  it('runs a dash round the corner it meets', () => {
    const top = shownAt(edgeDashes([polygon(BOX)], LAYOUT), LAYOUT.zooms.max);
    // The 8th dash, 84 to 91 px round, turns the box's corner at 90.
    const turning = top[7]!;
    const [start, corner, end, ...more] = px(turning, LAYOUT.zooms.max);
    expect(more).toEqual([]);
    expect([start![0], start![1]]).toEqual([expect.closeTo(60, 6), expect.closeTo(24, 6)]);
    expect([corner![0], corner![1]]).toEqual([expect.closeTo(60, 6), expect.closeTo(30, 6)]);
    expect([end![0], end![1]]).toEqual([expect.closeTo(59, 6), expect.closeTo(30, 6)]);
    expect(lengthAt(turning, LAYOUT.zooms.max)).toBeCloseTo(LAYOUT.dash, 6);
  });

  it("stops the last dash at the ring's first corner, so it never doubles the first", () => {
    // 11 px a period: the 17th dash starts 176 px round and meets the first corner at 180.
    const layout = { ...LAYOUT, gap: 4 };
    const top = shownAt(edgeDashes([polygon(BOX)], layout), layout.zooms.max);
    expect(top).toHaveLength(17);
    const last = top[top.length - 1]!;
    const end = px(last, layout.zooms.max).at(-1)!;
    expect([end[0], end[1]]).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6)]);
    expect(lengthAt(last, layout.zooms.max)).toBeCloseTo(4, 6);
  });
});

describe('edgeDashes', () => {
  it('shows exactly one zoom’s dashes at any zoom, the lowest below and the highest above', () => {
    const dashes = edgeDashes([polygon(BOX)], LAYOUT);
    const levels = (zoom: number) =>
      new Set(shownAt(dashes, zoom).map((d) => d.properties.minZoom));
    for (const zoom of [0, 10, 15, 15.5, 16, 16.9, 17, 20, MAP_MAX_ZOOM])
      expect(levels(zoom).size).toBe(1);
    expect(shownAt(dashes, 3)).toEqual(shownAt(dashes, LAYOUT.zooms.min));
    expect(shownAt(dashes, MAP_MAX_ZOOM)).toEqual(shownAt(dashes, LAYOUT.zooms.max));
  });

  it('closes an open ring as a closed one', () => {
    const open = ring(
      [
        [0, 0],
        [60, 0],
        [60, 30],
        [0, 30],
      ],
      false,
    );
    expect(edgeDashes([polygon(open)], LAYOUT)).toEqual(edgeDashes([polygon(BOX)], LAYOUT));
  });

  it('dashes holes and every polygon of a multipolygon alike', () => {
    const outer = edgeDashes([polygon(BOX)], LAYOUT);
    const hole = edgeDashes([polygon(HOLE)], LAYOUT);
    expect(edgeDashes([polygon(BOX, HOLE)], LAYOUT)).toEqual([...outer, ...hole]);
    const multi = { type: 'MultiPolygon', coordinates: [[BOX], [HOLE]] };
    expect(edgeDashes([multi], LAYOUT)).toEqual([...outer, ...hole]);
  });

  it('draws nothing for no zones or an empty ring', () => {
    expect(edgeDashes([], LAYOUT)).toEqual([]);
    expect(edgeDashes([polygon([])], LAYOUT)).toEqual([]);
  });
});
