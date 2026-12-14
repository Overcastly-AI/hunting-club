// Touch on the club map (the iPhone audit, 2026-11-28): two fingers pinch to zoom about their
// midpoint wherever they land, a double tap on the ground zooms in, and the whole map takes
// every finger (touch-action: none), so no pinch ever zooms the page.
import { FOOTER_ROW, mapChrome, sizes, PILL_BOTTOM } from '@huntclub/design';
import { EDIT_PILL, polygonRings } from '@huntclub/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { ClubMap } from '../map/ClubMap';
import { DRAW_PADDING } from '../map/clubMapLayout';
import { planBounds, VIEW_ZOOM } from '../map/plan';
import { SAMPLE_LINES, SAMPLE_PLAN } from '../map/sampleProperty';
import { TooltipProvider } from '@huntclub/ui/components/tooltip';
import { EditPill } from '../map/MapPill';
import { MAP_H, MAP_W, translateOf, stubPointerEvents } from '../testing/mapPointer';
import { slot } from '../map/slots';
import { liveGround } from '../testing/fakeGround';

stubPointerEvents();

const LABEL = 'Club';
const ground = () => screen.getByRole('application', { name: new RegExp(`^${LABEL}`) });
const zoom = () => Number(ground().getAttribute('data-zoom'));
const stand = () => screen.getByRole('button', { name: /^Creek Stand,/ });

type Point = readonly [number, number];
const finger = (id: number, [x, y]: Point) => ({
  pointerId: id,
  pointerType: 'touch',
  clientX: x,
  clientY: y,
});

/** Two fingers down on `on` (each on its own element), moved from `from` to `to`, then lifted. */
function pinch(
  on: readonly [Element, Element],
  from: readonly [Point, Point],
  to: readonly [Point, Point],
) {
  fireEvent.pointerDown(on[0], finger(1, from[0]));
  fireEvent.pointerDown(on[1], finger(2, from[1]));
  for (const step of [0.5, 1]) {
    const at = (i: 0 | 1): Point => [
      from[i][0] + (to[i][0] - from[i][0]) * step,
      from[i][1] + (to[i][1] - from[i][1]) * step,
    ];
    fireEvent.pointerMove(on[0], finger(1, at(0)));
    fireEvent.pointerMove(on[1], finger(2, at(1)));
  }
  fireEvent.pointerUp(on[0], finger(1, to[0]));
  fireEvent.pointerUp(on[1], finger(2, to[1]));
}

/** A touch tap on the ground at `at`, at time `time` (ms). */
function touchTap(at: Point, time: number) {
  const init = { ...finger(1, at), timeStamp: time };
  fireEvent.pointerDown(ground(), init);
  fireEvent.pointerUp(ground(), init);
}

function renderMap(props: Partial<Parameters<typeof ClubMap>[0]> = {}) {
  const onStandSelect = vi.fn();
  render(
    <ClubMap {...SAMPLE_PLAN} label={LABEL} interactive onStandSelect={onStandSelect} {...props} />,
  );
  return { onStandSelect };
}

const MID: Point = [MAP_W / 2, MAP_H / 2];

describe('pinch zoom', () => {
  it('zooms one level as two fingers spread to twice as far apart, about their midpoint', () => {
    renderMap();
    const before = zoom();
    const [sx, sy] = translateOf(stand());
    pinch(
      [ground(), ground()],
      [
        [MID[0] - 50, MID[1]],
        [MID[0] + 50, MID[1]],
      ],
      [
        [MID[0] - 100, MID[1]],
        [MID[0] + 100, MID[1]],
      ],
    );
    expect(zoom()).toBeCloseTo(before + 1, 2);
    // The ground under the midpoint stayed put: the stand moved twice as far from it.
    const [x, y] = translateOf(stand());
    expect(x).toBeCloseTo(MID[0] + 2 * (sx - MID[0]), 0);
    expect(y).toBeCloseTo(MID[1] + 2 * (sy - MID[1]), 0);
  });

  it('pans with the fingers: the ground under the midpoint follows it', () => {
    renderMap();
    const [sx, sy] = translateOf(stand());
    // The same spread, both fingers 40 px right and 30 px down: no zoom, a pan.
    pinch(
      [ground(), ground()],
      [
        [300, 300],
        [500, 300],
      ],
      [
        [340, 330],
        [540, 330],
      ],
    );
    const [x, y] = translateOf(stand());
    expect(x).toBeCloseTo(sx + 40, 0);
    expect(y).toBeCloseTo(sy + 30, 0);
  });
});

describe('pinch zoom over a stand', () => {
  it('works when a finger lands on a stand, and opens nothing', () => {
    const { onStandSelect } = renderMap();
    const before = zoom();
    const at = translateOf(stand());
    pinch(
      [stand(), ground()],
      [at, [at[0] + 80, at[1]]],
      [
        [at[0] - 80, at[1]],
        [at[0] + 160, at[1]],
      ],
    );
    fireEvent.click(stand(), { detail: 1 }); // the click a lifted finger makes
    expect(zoom()).toBeCloseTo(before + Math.log2(3), 1);
    expect(onStandSelect).not.toHaveBeenCalled();
    // The next tap on it is a tap again.
    fireEvent.pointerDown(stand(), finger(3, at));
    fireEvent.pointerUp(stand(), finger(3, at));
    fireEvent.click(stand(), { detail: 1 });
    expect(onStandSelect).toHaveBeenCalledTimes(1);
  });
});

describe('pinch zoom at its limits', () => {
  it('stops at the deepest and widest zoom the basemap allows', () => {
    renderMap();
    const spread = (from: number, to: number) =>
      pinch(
        [ground(), ground()],
        [
          [MID[0] - from, MID[1]],
          [MID[0] + from, MID[1]],
        ],
        [
          [MID[0] - to, MID[1]],
          [MID[0] + to, MID[1]],
        ],
      );
    for (let i = 0; i < 4; i++) spread(10, 400);
    expect(zoom()).toBe(VIEW_ZOOM.max);
    for (let i = 0; i < 6; i++) spread(400, 10);
    expect(zoom()).toBe(VIEW_ZOOM.min);
  });
});

describe('one mouse pointer', () => {
  it('leaves a mouse alone: one pointer drags as before', () => {
    renderMap();
    const before = zoom();
    fireEvent.pointerDown(ground(), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerDown(ground(), { clientX: 300, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(ground(), { clientX: 500, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(ground(), { clientX: 500, clientY: 100, pointerId: 1 });
    expect(zoom()).toBe(before);
  });
});

describe('double tap', () => {
  it('zooms one level in about the tap; a slow or far second tap does not', () => {
    renderMap();
    const before = zoom();
    const [sx, sy] = translateOf(stand());
    const at: Point = [200, 150];
    touchTap(at, 1000);
    touchTap([at[0] + 4, at[1] + 4], 1000 + mapChrome.gestures.doubleTapMs + 1);
    expect(zoom()).toBe(before);
    touchTap([at[0] + 100, at[1]], 3000);
    touchTap(at, 3000 + 150);
    expect(zoom()).toBe(before);
    touchTap(at, 5000);
    touchTap([at[0] + 3, at[1] - 3], 5000 + 200);
    expect(zoom()).toBeCloseTo(before + 1, 2);
    // About the (second) tap: the ground under it stayed put.
    const [x, y] = translateOf(stand());
    const tapped: Point = [at[0] + 3, at[1] - 3];
    expect(x).toBeCloseTo(tapped[0] + 2 * (sx - tapped[0]), 0);
    expect(y).toBeCloseTo(tapped[1] + 2 * (sy - tapped[1]), 0);
  });

  it('never zooms while taps draw: two quick taps are two taps', () => {
    const onMapClick = vi.fn();
    renderMap({ onMapClick });
    const before = zoom();
    touchTap([200, 150], 1000);
    touchTap([200, 150], 1100);
    expect(onMapClick).toHaveBeenCalledTimes(2);
    expect(zoom()).toBe(before);
  });
});

describe('the map owns every finger on it', () => {
  it('sets touch-action: none on the map container and every layer over it', () => {
    renderMap();
    // The container's own classes: touch-none on it and on everything inside it ([&_*]).
    const owned = (el: Element) =>
      el.classList.contains('touch-none') ||
      [...ground().closest(slot('map'))!.classList].includes('[&_*]:touch-none');
    const container = ground().closest(slot('map'))!;
    expect(container.classList).toContain('touch-none');
    expect(container.classList).toContain('[&_*]:touch-none');
    // The ground and everything MapLibre pins on it (the stands, the zones' names).
    const map = container.querySelector(slot('ground'))!;
    const pinned = [...map.querySelectorAll(`${slot('groundMarker')} *`)];
    expect(pinned.length).toBeGreaterThan(0);
    for (const el of [map, ...pinned]) expect(owned(el)).toBe(true);
  });
});

describe('fitting the property for drawing', () => {
  it('fills an iPhone SE map with the property, its corners never closer than a 48 px target', () => {
    // An SE in portrait: the map between the app bar and the tab bar, under the edit pill, over the peek.
    const [width, height] = [375, 480];
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      width,
      height,
    } as DOMRect);
    const top = PILL_BOTTOM + DRAW_PADDING;
    const footer = mapChrome.sheet.detents.peek;
    const map = (fit: Parameters<typeof ClubMap>[0]['fit']) => (
      <ClubMap
        {...SAMPLE_PLAN}
        label={LABEL}
        interactive
        editing
        insets={{ top, right: DRAW_PADDING, bottom: DRAW_PADDING, left: DRAW_PADDING }}
        footer={footer}
        fit={fit}
      />
    );
    // Laid out first, then the editor opens (as on the page).
    const { rerender } = render(map(null));
    rerender(
      map({ key: 'line', bounds: planBounds({ lines: SAMPLE_LINES, zones: [], stands: [] })! }),
    );
    // Where MapLibre draws the property line's corners.
    const points = polygonRings(SAMPLE_LINES[0]!)[0]!.map((at) => liveGround()!.project(at));
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const bottom = height - (footer + FOOTER_ROW);
    // Inside the open map, and filling it on the side that binds (here its height).
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(DRAW_PADDING - 0.5);
    expect(Math.max(...xs)).toBeLessThanOrEqual(width - DRAW_PADDING + 0.5);
    expect(Math.min(...ys)).toBeCloseTo(top, 0);
    expect(Math.max(...ys)).toBeCloseTo(bottom, 0);
    const corners = points.slice(0, -1);
    for (const [i, a] of corners.entries())
      for (const b of corners.slice(i + 1))
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(sizes.minTapTarget);
  });
});

describe('the edit pill on a phone', () => {
  it('may run the map\'s width while editing (the stack hides), so "Drawing property line" is whole', () => {
    // Less only a side sheet that reaches it (--map-pill-shift, 0 otherwise).
    render(
      <TooltipProvider>
        <EditPill label="Drawing property line" onDone={() => {}} onCancel={() => {}} />
      </TooltipProvider>,
    );
    const pill = screen.getByRole('group', { name: 'Drawing property line' });
    expect(pill.classList).toContain(
      'max-w-[calc(100%-2*var(--map-chrome-inset)-var(--map-pill-shift,0px))]',
    );
  });

  // UI review 2026-12-08: Cancel and Done were drawn 32 tall; the owner's minimum is 48.
  it('draws Cancel and Done 48 tall on every screen, in a pill as tall', () => {
    render(
      <TooltipProvider>
        <EditPill label="Drawing zone" onDone={() => {}} onCancel={() => {}} />
      </TooltipProvider>,
    );
    expect(sizes.minTapTarget).toBe(48);
    const pill = screen.getByRole('group', { name: 'Drawing zone' });
    expect(pill.classList).toContain('h-hit');
    for (const name of [EDIT_PILL.cancel, EDIT_PILL.done]) {
      const classes = screen.getByRole('button', { name }).classList;
      expect(classes).toContain('h-hit');
      expect([...classes].filter((c) => /^(touch:)?h-(7|8)$/.test(c))).toEqual([]);
    }
  });
});
