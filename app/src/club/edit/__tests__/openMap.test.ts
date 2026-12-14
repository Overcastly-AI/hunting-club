// The drawing maps' centre and padding maths (owner, 2026-12-08: "dots are not centered on
// crosshairs"): the cross is the middle of the open map the camera fits into, a corner added at
// the cross is drawn exactly on it, and its dot is drawn by the map at that same corner.
import { EDIT_PADDING, FOOTER_ROW, sheetLayout, sizes } from '@huntclub/design';
import { drawReducer, startDrawing } from '@huntclub/shared';

import { cameraViewOf, groundPoint, screenPoint } from '../../../map/geo';
import { cornerDotFeatures } from '../EditLayers';
import { openMapCross, openMapPadding } from '../ShapeTools';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../../test-utils/fakeMapLibre').fakeMapLibreModule,
);

// An iPhone in portrait: the map under the status bar, the sheet at its peek.
const SCREEN = { width: 390, height: 844 };
const SAFE = { top: 47, right: 0, bottom: 34, left: 0 };
const MAP = {
  width: SCREEN.width - SAFE.left - SAFE.right,
  height: SCREEN.height - SAFE.top - SAFE.bottom,
};
const VIEW = { center: { lat: 31.21, lon: -83.43 }, zoom: 17, bearing: 0 };

/** The editor's sheet at each of its heights, and on its side (a short window). */
const SHEETS = [
  ['peek', false],
  ['half', false],
  ['peek', true],
] as const;

/** The editor's sheet at `detent`, and the open map's cross over it. */
function editorSheet(detent: (typeof SHEETS)[number][0], short: boolean) {
  const sheet = sheetLayout(MAP, detent, 'editor', short);
  const cross = openMapCross(MAP, sheet, { top: SAFE.top, left: SAFE.left });
  return { sheet, cross };
}

describe.each(SHEETS)('the sheet at its %s (short window: %s)', (detent, short) => {
  const { sheet, cross } = editorSheet(detent, short);

  it('puts the cross in the middle of the padded open map the camera fits into', () => {
    const pad = openMapPadding(sheet, 0, SAFE);
    expect(cross.x).toBeCloseTo((pad.left + SCREEN.width - pad.right) / 2, 6);
    expect(cross.y).toBeCloseTo((pad.top + SCREEN.height - pad.bottom) / 2, 6);
  });

  it("fits a shape with every corner's 48 px target above the footer line, centred on the cross", () => {
    const fit = openMapPadding(sheet, EDIT_PADDING, SAFE);
    const footerTop = SCREEN.height - SAFE.bottom - sheet.footer.lift - FOOTER_ROW;
    expect(SCREEN.height - fit.bottom + sizes.minTapTarget / 2).toBeLessThanOrEqual(footerTop);
    expect((fit.top + SCREEN.height - fit.bottom) / 2).toBeCloseTo(cross.y, 6);
  });
});

describe.each(SHEETS)('the sheet at its %s (short window: %s)', (detent, short) => {
  const { sheet, cross } = editorSheet(detent, short);

  it('reads the camera after a fit into the open map as the whole view, padding and all', () => {
    // MapLibre keeps the fit's padding and reports `center` as the padded space's middle (iOS
    // and Android alike); `bounds` is the whole view.
    const fit = openMapPadding(sheet, 24, SAFE);
    const paddedMiddle = {
      x: (fit.left + SCREEN.width - fit.right) / 2,
      y: (fit.top + SCREEN.height - fit.bottom) / 2,
    };
    const reported = groundPoint(paddedMiddle, VIEW, SCREEN);
    const nw = groundPoint({ x: 0, y: 0 }, VIEW, SCREEN);
    const se = groundPoint({ x: SCREEN.width, y: SCREEN.height }, VIEW, SCREEN);
    const view = cameraViewOf({
      center: [reported.lon, reported.lat],
      zoom: VIEW.zoom,
      bearing: 0,
      pitch: 0,
      bounds: [nw.lon, se.lat, se.lon, nw.lat],
    });
    expect(view.center.lat).toBeCloseTo(VIEW.center.lat, 9);
    expect(view.center.lon).toBeCloseTo(VIEW.center.lon, 9);
    // The ground under the cross is what is drawn under it, whatever padding the fit left.
    const atCross = groundPoint(cross, view, SCREEN);
    const truth = groundPoint(cross, VIEW, SCREEN);
    expect(atCross.lat).toBeCloseTo(truth.lat, 9);
    expect(atCross.lon).toBeCloseTo(truth.lon, 9);
    // Read as the reported (padded) centre, it would be off by more than a corner dot.
    const naive = screenPoint(
      groundPoint(cross, { ...VIEW, center: reported }, SCREEN),
      VIEW,
      SCREEN,
    );
    expect(Math.hypot(naive.x - cross.x, naive.y - cross.y)).toBeGreaterThan(1);
  });

  it('adds a corner at the cross that is drawn exactly on the cross, dot and all', () => {
    const at = groundPoint(cross, VIEW, SCREEN);
    const drawn = drawReducer(startDrawing(), { type: 'add', at: [at.lon, at.lat] });
    const [dot] = cornerDotFeatures(drawn).features;
    const [lon, lat] = dot!.geometry.coordinates as [number, number];
    const onScreen = screenPoint({ lat, lon }, VIEW, SCREEN);
    expect(onScreen.x).toBeCloseTo(cross.x, 6);
    expect(onScreen.y).toBeCloseTo(cross.y, 6);
  });
});

describe('cameraViewOf', () => {
  const event = { center: [-83.43, 31.21], zoom: 17, bearing: 0 };

  it('falls back to the reported centre where the view box cannot say', () => {
    const reported = { lat: 31.21, lon: -83.43 };
    expect(cameraViewOf(event).center).toEqual(reported);
    expect(cameraViewOf({ ...event, pitch: 30, bounds: [-84, 31, -83, 32] }).center).toEqual(
      reported,
    );
    // Across the antimeridian.
    expect(cameraViewOf({ ...event, pitch: 0, bounds: [179, 31, -179, 32] }).center).toEqual(
      reported,
    );
  });

  it('is the middle of a turned view too (its box is symmetric about the middle)', () => {
    const turned = { ...VIEW, bearing: 37 };
    const corners = [
      { x: 0, y: 0 },
      { x: SCREEN.width, y: 0 },
      { x: 0, y: SCREEN.height },
      { x: SCREEN.width, y: SCREEN.height },
    ].map((p) => groundPoint(p, turned, SCREEN));
    const lons = corners.map((c) => c.lon);
    const lats = corners.map((c) => c.lat);
    const view = cameraViewOf({
      center: [0, 0],
      zoom: VIEW.zoom,
      bearing: 37,
      pitch: 0,
      bounds: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)],
    });
    expect(view.center.lat).toBeCloseTo(VIEW.center.lat, 9);
    expect(view.center.lon).toBeCloseTo(VIEW.center.lon, 9);
  });
});

describe('cornerDotFeatures', () => {
  it('is one dot per corner, the selected one and the one that closes the shape marked', () => {
    let state = startDrawing();
    for (const at of [
      [-83.431, 31.211],
      [-83.429, 31.211],
      [-83.429, 31.209],
    ] as [number, number][])
      state = drawReducer(state, { type: 'add', at });
    const { features } = cornerDotFeatures(state);
    expect(features.map((f) => f.geometry.coordinates)).toEqual(state.corners);
    expect(features.map((f) => f.properties)).toEqual(
      state.corners.map((_, i) => ({
        selected: state.selected === i,
        closes: i === 0,
      })),
    );
  });
});
