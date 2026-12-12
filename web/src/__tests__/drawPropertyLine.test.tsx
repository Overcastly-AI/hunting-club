import {
  APP_LABELS,
  buildMapStyle,
  chooseBasemap,
  ClubApiRequestError,
  DEFAULT_LAYER_CHOICES,
  DRAW_TOOL_SHORT,
  DRAW_TOOLS,
  EDIT_PILL,
  PROPERTY_LINE_PROBLEMS,
  PROPERTY_PROBLEMS,
  propertyLineProblem,
  shapeAcres,
  type Polygon,
  overlayOpacity,
  OVERLAY_LAYERS,
  switchOverlay,
  NO_CONNECTION,
} from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import {
  basemapPalettes,
  mapChrome,
  mapPictures,
  sheetPeek,
  sizes,
  THEME_ATTRIBUTE,
} from '@huntclub/design';
import { propertyLineLayers } from '@huntclub/shared/clubLayers';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { ClubMap } from '../map/ClubMap';
import { DRAW_PADDING } from '../map/clubMapLayout';
import { CLUB_LAYER_IDS, withClubLayers } from '../map/clubLayers';
import { mapStylePicture } from '@huntclub/shared/clubLayers';
import { DEFAULT_VIEW, panView, VIEW_ZOOM, viewProjection, zoomView } from '../map/plan';
import { SAMPLE_GEOMETRY, SAMPLE_PLAN } from '../map/sampleProperty';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import {
  ADD_MENU,
  crossAt,
  drag,
  openAddMenu,
  ground,
  MAP_H,
  MAP_W,
  addToMap,
  openPropertyEditor,
  propertyRow,
  tap,
  touchTap,
  translateOf,
  stubPointerEvents,
} from '../testing/mapPointer';
import { slot } from '../map/slots';
import { groundLoaded, liveGround, styleLayerIds } from '../testing/fakeGround';
import { creditOf, shownCredit } from '../testing/credit';

stubPointerEvents();

const W = MAP_W;
const H = MAP_H;

describe('the map view', () => {
  it('pans with the ground under the pointer and zooms around a point', () => {
    const view = { lon: -90, lat: 40, zoom: 14 };
    const p = viewProjection(view, W, H);
    const [x, y] = p.project(-90.01, 40.01);
    const panned = viewProjection(panView(view, 50, -20), W, H).project(-90.01, 40.01);
    expect(panned[0]).toBeCloseTo(x + 50, 6);
    expect(panned[1]).toBeCloseTo(y - 20, 6);
    const zoomed = zoomView(view, 1, W, H, [100, 100]);
    expect(zoomed.zoom).toBe(15);
    const under = viewProjection(zoomed, W, H).project(...p.unproject(100, 100));
    expect(under[0]).toBeCloseTo(100, 6);
    expect(under[1]).toBeCloseTo(100, 6);
    // Never past the deepest or widest view.
    expect(zoomView({ ...view, zoom: VIEW_ZOOM.max }, 3, W, H).zoom).toBe(VIEW_ZOOM.max);
    expect(zoomView({ ...view, zoom: VIEW_ZOOM.min }, -3, W, H).zoom).toBe(VIEW_ZOOM.min);
  });
});

describe("the map's ground", () => {
  afterEach(() => document.documentElement.removeAttribute(THEME_ATTRIBUTE));

  function LayeredMap() {
    const [layers, setLayers] = useState(DEFAULT_LAYER_CHOICES);
    return (
      <ClubMap
        {...SAMPLE_PLAN}
        label="Club"
        interactive
        layers={layers}
        onLayersChange={setLayers}
      />
    );
  }

  it('is the catalog style of the chosen layers under the plan, and switches with Layers', async () => {
    render(<LayeredMap />);
    const map = screen.getByRole('application', { name: /^Club/ }).closest(slot('map'))!;
    const ground = await groundLoaded();
    // Hunt Hybrid by default, in the page's theme (dark, the web's default), the club over it.
    expect(ground.style).toEqual(
      withClubLayers(buildMapStyle(DEFAULT_LAYER_CHOICES, { theme: 'dark' }), {
        ...SAMPLE_GEOMETRY,
        hotZoneId: null,
        zoneOpacity: overlayOpacity(DEFAULT_LAYER_CHOICES, 'areas'),
        theme: 'dark',
        light: false,
        picture: mapStylePicture('imagery', 'dark'),
      }),
    );
    expect(ground.style.name).toBe('Hunt Hybrid');
    expect(shownCredit(map)).toEqual(creditOf(DEFAULT_LAYER_CHOICES, null, 'full'));
    // The basemap is in the Layers popover, on the icon stack: Topo is Night Scout in the dark.
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Topo' }));
    expect(liveGround()!.style.name).toBe('Night Scout');
    expect(map.hasAttribute('data-light')).toBe(false);
    // The same MapLibre map, given the new style (no second map).
    expect(liveGround()).toBe(ground);
    fireEvent.click(screen.getByRole('radio', { name: 'Aerial' }));
    expect(styleLayerIds(liveGround()!.style)).toEqual(['ground', 'imagery']);
    expect(shownCredit(map)).toEqual(
      creditOf(chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial'), null, 'full'),
    );
  });

  it('is Hunt Topo on paper by day, with the club lines in their stronger stroke', async () => {
    document.documentElement.setAttribute(THEME_ATTRIBUTE, 'light');
    render(<LayeredMap />);
    await groundLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Topo' }));
    expect(liveGround()!.style.name).toBe('Hunt Topo');
    const box = screen.getByRole('application', { name: /^Club/ }).closest(slot('map'))!;
    expect(box.hasAttribute('data-light')).toBe(true);
    // The property line is the shared paint on every basemap: its casing whole, on paper too.
    const line = () =>
      liveGround()!.style.layers.filter((l) => l.id.startsWith(`${CLUB_LAYER_IDS.line}-`));
    expect(line()).toEqual(propertyLineLayers(CLUB_LAYER_IDS.line, mapPictures.light.line));
    // The theme changing under it redraws it.
    act(() => document.documentElement.setAttribute(THEME_ATTRIBUTE, 'dark'));
    await waitFor(() => expect(liveGround()!.style.name).toBe('Night Scout'));
    expect(box.hasAttribute('data-light')).toBe(false);
    // Night Scout's own line: the dark theme's, dimmed (UI review 2026-12-09).
    expect(line()).toEqual(
      propertyLineLayers(CLUB_LAYER_IDS.line, mapStylePicture('paper', 'dark').line),
    );
  });

  // UI review 2026-12-08: Night Scout's club overlay was still styled for light maps.
  it("draws the club on Night Scout in its own dark band and the dark theme's marks, on a daylight page", async () => {
    document.documentElement.setAttribute(THEME_ATTRIBUTE, 'light');
    render(<LayeredMap />);
    await groundLoaded();
    const ground = () => document.querySelector(slot('ground'))!;
    expect(ground().getAttribute(THEME_ATTRIBUTE)).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('radio', { name: basemapPalettes.nightScout.name }));
    expect(liveGround()!.style.name).toBe('Night Scout');
    // The stands, names and your dot take the dark theme's tokens: light words on a dark halo.
    expect(ground().getAttribute(THEME_ATTRIBUTE)).toBe('dark');
    // The zones' fill, dashes and band from the style, never the light band of Topo and the aerial.
    const nightZone = basemapPalettes.nightScout.zone;
    const paint = (id: string) =>
      liveGround()!.style.layers.find((l) => l.id === `${CLUB_LAYER_IDS.zones}-${id}`)!.paint!;
    expect(paint('wash')['fill-color']).toBe(nightZone.color);
    expect(paint('dashes')['line-color']).toBe(nightZone.color);
    expect(paint('halo')['line-color']).toBe(nightZone.halo);
    expect(nightZone.halo).toBe(basemapPalettes.nightScout.label.halo);
    expect(mapPictures.dark.zone.halo).not.toBe(nightZone.halo);
  });

  it('follows the plan as it zooms, a level under its tile zoom', async () => {
    render(<LayeredMap />);
    const map = screen.getByRole('application', { name: /^Club/ });
    await groundLoaded();
    const zoom = () => liveGround()!.camera.zoom;
    expect(zoom()).toBeCloseTo(Number(map.getAttribute('data-zoom')) - 1, 1);
    const before = zoom();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(zoom()).toBeCloseTo(before - 1, 6);
    fireEvent.keyDown(map, { key: '+' });
    expect(zoom()).toBeCloseTo(before, 6);
  });

  it("switches Hybrid's places, roads and water off and on: the switch says what is drawn", async () => {
    render(<LayeredMap />);
    await groundLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const drawn = () => new Set(styleLayerIds(liveGround()!.style));
    const idsOf = (c: typeof DEFAULT_LAYER_CHOICES) =>
      new Set(styleLayerIds(buildMapStyle(c, { theme: 'dark' })));
    for (const id of ['labels', 'roads', 'water'] as const) {
      const toggle = () => screen.getByRole('switch', { name: OVERLAY_LAYERS[id].label });
      // Hybrid draws it, and its switch reads on (UI Director, 2026-12-06: they read off).
      expect(toggle().getAttribute('aria-checked')).toBe('true');
      const own = [...idsOf(DEFAULT_LAYER_CHOICES)].filter(
        (layer) => !idsOf(switchOverlay(DEFAULT_LAYER_CHOICES, id, false)).has(layer),
      );
      expect(own.length).toBeGreaterThan(0);
      for (const layer of own) expect(drawn().has(layer)).toBe(true);
      fireEvent.click(toggle());
      expect(toggle().getAttribute('aria-checked')).toBe('false');
      for (const layer of own) expect(drawn().has(layer)).toBe(false);
      fireEvent.click(toggle());
      expect(toggle().getAttribute('aria-checked')).toBe('true');
      for (const layer of own) expect(drawn().has(layer)).toBe(true);
    }
  });

  it('opens on the property line alone, however far off a zone or stand is drawn', () => {
    const zoomOf = (props: Partial<ComponentProps<typeof ClubMap>>) => {
      const { unmount } = render(<ClubMap {...SAMPLE_PLAN} label="Club" interactive {...props} />);
      const map = screen.getByRole('application', { name: /^Club/ });
      const at = [map.getAttribute('data-zoom'), map.getAttribute('data-line')];
      unmount();
      return at;
    };
    // The dev club: the line in Illinois, a zone and a stand in Alabama (UI Director,
    // 2026-12-06: it opened at zoom 5.8 over the Midwest).
    const far = { lon: -85.8086, lat: 33.4853 };
    const farZone = {
      id: 'far',
      name: 'Far',
      boundary: {
        coordinates: [
          [
            [far.lon, far.lat],
            [far.lon + 0.01, far.lat],
            [far.lon + 0.01, far.lat + 0.01],
            [far.lon, far.lat],
          ],
        ],
      },
    };
    const farStand = { ...SAMPLE_PLAN.stands[0]!, id: 'far-stand', ...far };
    const lineOnly = zoomOf({ zones: [], stands: [] });
    expect(zoomOf({ zones: [farZone], stands: [farStand] })).toEqual(lineOnly);
    expect(Number(lineOnly[0])).toBeGreaterThan(13);
    // With no line, it opens on the zones and stands.
    const noLine = zoomOf({ properties: [], zones: [farZone], stands: [] });
    expect(Number(noLine[0])).toBeGreaterThan(13);
  });

  it('puts Fit property in the map controls: it frames the property again', async () => {
    render(<LayeredMap />);
    await groundLoaded();
    const map = screen.getByRole('application', { name: /^Club/ });
    const controls = within(screen.getByRole('group', { name: 'Map controls' }));
    const fitted = map.getAttribute('data-zoom');
    fireEvent.click(controls.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(controls.getByRole('button', { name: 'Zoom out' }));
    expect(map.getAttribute('data-zoom')).not.toBe(fitted);
    const fit = controls.getByRole('button', { name: APP_LABELS.fitProperty });
    fireEvent.click(fit);
    expect(map.getAttribute('data-zoom')).toBe(fitted);
    // Not in Layers any more.
    fireEvent.click(controls.getByRole('button', { name: 'Layers' }));
    const panel = screen.getByRole('group', { name: 'Map layers' });
    expect(within(panel).queryByRole('button', { name: APP_LABELS.fitProperty })).toBeNull();
  });

  it('is not offered with nothing to fit', () => {
    render(<ClubMap zones={[]} stands={[]} label="Empty" interactive />);
    const controls = within(screen.getByRole('group', { name: 'Map controls' }));
    expect(controls.queryByRole('button', { name: APP_LABELS.fitProperty })).toBeNull();
  });

  it('starts over the lower 48 when there is nothing to fit', async () => {
    render(
      <ClubMap
        zones={[]}
        stands={[]}
        label="Empty"
        interactive
        layers={chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo')}
      />,
    );
    const { camera } = await groundLoaded();
    expect(camera).toEqual({
      center: [DEFAULT_VIEW.lon, DEFAULT_VIEW.lat],
      zoom: DEFAULT_VIEW.zoom - 1,
    });
  });
});

const corners = () => within(screen.getByRole('group', { name: 'Property line corners' }));
const cornerAt = translateOf;

/** The sample property's name (the migration names a club's first property after the club). */
const PROPERTY = sampleData().properties[0]!.name;

/** My club for a club with no property yet, zoomed in to about 2 m per px, adding one. */
async function noLineYet() {
  const data = sampleData();
  const view = await renderSignedIn({ ...data, properties: [], zones: [], stands: [] });
  for (let i = 0; i < 12; i++) fireEvent.keyDown(ground(), { key: '+' });
  const save = vi.spyOn(view.client, 'createProperty');
  await addToMap('property');
  return { ...view, save, data };
}

describe('drawing the property line on My club', () => {
  it('adds corners by tap, drags one, undoes, closes the shape and saves it through the club API', async () => {
    const { save } = await noLineYet();
    tap(330, 170);
    tap(630, 170);
    tap(630, 470);
    expect(corners().getAllByRole('button')).toHaveLength(3);
    // A press that drags moves the map, not a new corner.
    fireEvent.pointerDown(ground(), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(ground(), { clientX: 110, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(ground(), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(ground(), { clientX: 100, clientY: 100, pointerId: 1 });
    expect(corners().getAllByRole('button')).toHaveLength(3);
    tap(330, 470);
    const fourth = corners().getByRole('button', { name: 'Corner 4 of 4' });
    // Drag the fourth corner 40 px right, then Undo puts it back.
    const [x, y] = cornerAt(fourth);
    fireEvent.pointerDown(fourth, { clientX: x, clientY: y, pointerId: 2 });
    fireEvent.pointerMove(fourth, { clientX: x + 20, clientY: y, pointerId: 2 });
    fireEvent.pointerMove(fourth, { clientX: x + 40, clientY: y, pointerId: 2 });
    fireEvent.pointerUp(fourth, { clientX: x + 40, clientY: y, pointerId: 2 });
    expect(cornerAt(corners().getByRole('button', { name: 'Corner 4 of 4' }))[0]).toBeCloseTo(
      x + 40,
      0,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(cornerAt(corners().getByRole('button', { name: 'Corner 4 of 4' }))[0]).toBeCloseTo(x, 0);
    // Tapping the first corner closes the shape.
    const first = corners().getByRole('button', { name: 'Corner 1 of 4, closes the shape' });
    fireEvent.pointerDown(first, { clientX: 330, clientY: 170, pointerId: 3 });
    fireEvent.pointerUp(first, { clientX: 330, clientY: 170, pointerId: 3 });
    expect(screen.queryByRole('button', { name: 'Close shape' })).toBeNull();
    expect(document.querySelector(slot('drawCount'))!.textContent).toMatch(
      /^4 corners, \d+ acres$/,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [, created] = save.mock.calls[0]!;
    // A new club's first property is named after the club, its acres its line's.
    expect(created.name).toBe(PROPERTY);
    expect(created.acreage).toBeUndefined();
    const boundary = created.boundary;
    expect(boundary.type).toBe('Polygon');
    expect((boundary.coordinates[0] as unknown[]).length).toBe(5);
    expect(propertyLineProblem(boundary)).toBeNull();
    // Saved: the property is the club's, and its row in Stands and zones opens it again.
    expect(await screen.findByRole('button', { name: propertyRow(PROPERTY) })).toBeTruthy();
    expect(screen.getByText('Property saved')).toBeTruthy();
    // MapLibre draws it, where the ground says.
    expect(liveGround()!.style.layers.map((l) => l.id)).toContain(`${CLUB_LAYER_IDS.line}-stroke`);
    expect(ground().getAttribute('data-line')).toMatch(/^[-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+$/);
    expect(screen.queryByText(/^Draw your property line/)).toBeNull();
  });

  it('draws from the keyboard: Add corner at the cross, arrows move the selected corner, Delete removes it', async () => {
    const { save } = await noLineYet();
    const add = () => fireEvent.click(screen.getByRole('button', { name: 'Add corner' }));
    add();
    fireEvent.keyDown(ground(), { key: 'ArrowLeft', shiftKey: true }); // the map moves 640 px
    add();
    fireEvent.keyDown(ground(), { key: 'ArrowUp', shiftKey: true });
    add();
    expect(corners().getAllByRole('button')).toHaveLength(3);
    const third = corners().getByRole('button', { name: 'Corner 3 of 3' });
    third.focus();
    const [x, y] = cornerAt(third);
    fireEvent.keyDown(third, { key: 'ArrowRight' });
    fireEvent.keyDown(third, { key: 'ArrowDown', shiftKey: true });
    const [x2, y2] = cornerAt(corners().getByRole('button', { name: 'Corner 3 of 3' }));
    expect(x2).toBeCloseTo(x + 4, 0);
    expect(y2).toBeCloseTo(y + 40, 0);
    fireEvent.keyDown(corners().getByRole('button', { name: 'Corner 3 of 3' }), { key: 'Delete' });
    expect(corners().getAllByRole('button')).toHaveLength(2);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Close shape' }).disabled).toBe(
      true,
    );
    add();
    fireEvent.click(screen.getByRole('button', { name: 'Close shape' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  });

  it('refuses a line that crosses itself, with the shared words, and sends nothing', async () => {
    const { save } = await noLineYet();
    // A bow tie: the second and third sides cross.
    tap(330, 170);
    tap(630, 470);
    tap(630, 170);
    tap(330, 470);
    fireEvent.click(screen.getByRole('button', { name: 'Close shape' }));
    expect(screen.getByText(PROPERTY_LINE_PROBLEMS.crosses)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect((await screen.findByRole('alert')).textContent).toBe(PROPERTY_LINE_PROBLEMS.crosses);
    // Said once, not once as what is still needed and again as the error.
    expect(screen.getAllByText(PROPERTY_LINE_PROBLEMS.crosses)).toHaveLength(1);
    expect(save).not.toHaveBeenCalled();
    // Opened again, Done closes it itself (closedForDone) and checks it the same way.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('alert').textContent).toBe(PROPERTY_LINE_PROBLEMS.crosses);
    expect(save).not.toHaveBeenCalled();
  });

  it('cancels with nothing saved, back to the club (no sun pill while nothing is on the map)', async () => {
    const { save } = await noLineYet();
    tap(330, 170);
    tap(630, 170);
    tap(630, 470);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Property line corners' })).toBeNull();
    await openAddMenu();
    expect(screen.getByRole('menuitem', { name: 'Add property' })).toBeTruthy();
    // Nothing on the map yet: no sun times, so no pill of dashes (UI Director, 2026-12-11).
    expect(document.querySelector(slot('pill'))).toBeNull();
    expect(ground().querySelectorAll(slot('propertyLine'))).toHaveLength(0);
  });

  it("edits the club's own line with the property filling the open map, however far out it was", async () => {
    const view = await renderSignedIn();
    await screen.findByRole('button', { name: ADD_MENU });
    // Far out first (the audit's refit to 1,000 ft): the editor brings the property back.
    for (let i = 0; i < 3; i++) fireEvent.keyDown(ground(), { key: '-' });
    const save = vi.spyOn(view.client, 'updateProperty');
    await openPropertyEditor(PROPERTY);
    // The line is closed, and its corners fill the open map: within the padding under the pill
    // and at the sides, touching it on the side that binds, never closer than a 48 px target.
    const points = corners()
      .getAllByRole('button')
      .map((c) => cornerAt(c));
    expect(points).toHaveLength(SAMPLE_PROPERTY.boundary.coordinates[0]!.length - 1);
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const top = mapChrome.inset + mapChrome.pill.height + DRAW_PADDING;
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(DRAW_PADDING - 0.5);
    expect(Math.max(...xs)).toBeLessThanOrEqual(W - DRAW_PADDING + 0.5);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(top - 0.5);
    const fills =
      Math.abs(Math.min(...xs) - DRAW_PADDING) < 0.5 || Math.abs(Math.min(...ys) - top) < 0.5;
    expect(fills).toBe(true);
    for (const [i, a] of points.entries())
      for (const b of points.slice(i + 1))
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(screen.queryByRole('button', { name: 'Close shape' })).toBeNull();
    // Remove a corner of the L: still a good line, saved without it.
    fireEvent.keyDown(corners().getByRole('button', { name: /^Corner 4 of 6/ }), { key: 'Delete' });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect((save.mock.calls[0]![2].boundary as Polygon).coordinates[0]).toHaveLength(6);
  });

  it("edits the club's line from the Needs you row too, and says why the club service refused a save", async () => {
    const data = sampleData();
    const view = await renderSignedIn({ ...data, properties: [], zones: [], stands: [] });
    const needs = (await screen.findByRole('heading', { level: 2, name: /^Needs you/ })).closest(
      'section',
    )!;
    const row = within(needs)
      .getByText(/^Draw your property line/)
      .closest('li')!;
    fireEvent.click(within(row).getByRole('button', { name: 'Draw' }));
    expect(screen.getByRole('group', { name: 'Property line corners' })).toBeTruthy();
    for (let i = 0; i < 12; i++) fireEvent.keyDown(ground(), { key: '+' });
    tap(330, 170);
    tap(630, 170);
    tap(630, 470);
    fireEvent.click(screen.getByRole('button', { name: 'Close shape' }));
    vi.spyOn(view.client, 'createProperty').mockRejectedValueOnce(
      new ClubApiRequestError('network', 0),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    });
    expect((await screen.findByRole('alert')).textContent).toBe(NO_CONNECTION);
    // Still drawing: nothing is lost.
    expect(corners().getAllByRole('button')).toHaveLength(3);
  });
});

/**
 * My club with the sample property, its line open in the editor and the club API watched; with
 * `noZones`, a club with no zones yet (a line moved or redrawn away from its zones is refused).
 */
async function editLine(noZones = false) {
  const data = sampleData();
  const view = await renderSignedIn(noZones ? { ...data, zones: [], stands: [] } : data);
  await screen.findByRole('button', { name: ADD_MENU });
  const save = vi.spyOn(view.client, 'updateProperty');
  await openPropertyEditor(PROPERTY);
  return { ...view, save };
}

const points = () =>
  corners()
    .getAllByRole('button')
    .map((c) => cornerAt(c));
const handle = () => screen.getByRole('button', { name: /^Move the whole property/ });
const tool = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

describe('moving and redrawing the property line by touch (UAT 2026-12-05, iPhone)', () => {
  it('drags the whole line by its middle handle with a finger, and one Undo puts it back', async () => {
    await editLine();
    const before = points();
    drag(handle(), 120, 60, 'touch');
    const after = points();
    after.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(before[i]![0] + 120, 0);
      expect(y).toBeCloseTo(before[i]![1] + 60, 0);
    });
    fireEvent.click(tool('Undo'));
    points().forEach(([x, y], i) => {
      expect(x).toBeCloseTo(before[i]![0], 0);
      expect(y).toBeCloseTo(before[i]![1], 0);
    });
    // The arrow keys move it too, from the handle.
    fireEvent.keyDown(handle(), { key: 'ArrowDown', shiftKey: true });
    expect(points()[0]![1]).toBeCloseTo(before[0]![1] + 40, 0);
  });

  it('moves the whole line far away with Move shape to the cross, keeping its acres, and saves it there', async () => {
    const { save } = await editLine(true);
    // Pan a long way (the hunter's own place): the map moves, the line stays where it is.
    for (let i = 0; i < 6; i++) fireEvent.keyDown(ground(), { key: 'ArrowRight', shiftKey: true });
    fireEvent.click(tool('Move shape to the cross'));
    const [hx, hy] = translateOf(handle());
    // Its middle is on the cross (drawn once the shape is open: Start over shows it, Undo is back).
    fireEvent.click(tool('Start over'));
    const [cx, cy] = crossAt();
    expect(hx).toBeCloseTo(cx, 0);
    expect(hy).toBeCloseTo(cy, 0);
    fireEvent.click(tool('Undo'));
    expect(translateOf(handle())[0]).toBeCloseTo(hx, 0);
    fireEvent.click(tool('Done'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const moved = save.mock.calls[0]![2].boundary as Polygon;
    expect(propertyLineProblem(moved)).toBeNull();
    expect(moved).not.toEqual(SAMPLE_PROPERTY.boundary);
    expect(shapeAcres(moved)).toBeCloseTo(shapeAcres(SAMPLE_PROPERTY.boundary), 0);
  });

  it('refuses a line moved off its zones, naming the zone it leaves outside, and sends nothing', async () => {
    const { save } = await editLine();
    for (let i = 0; i < 6; i++) fireEvent.keyDown(ground(), { key: 'ArrowRight', shiftKey: true });
    fireEvent.click(tool('Move shape to the cross'));
    fireEvent.click(tool('Done'));
    const [zone] = sampleData().zones;
    expect((await screen.findByRole('alert')).textContent).toBe(
      PROPERTY_PROBLEMS.leavesZoneOutside(zone!.name),
    );
    expect(save).not.toHaveBeenCalled();
  });

  it('removes a corner with a finger tap and Remove corner, and starts over to draw a new line', async () => {
    const { save } = await editLine(true);
    const n = points().length;
    expect(tool('Remove corner').disabled).toBe(true);
    touchTap(corners().getByRole('button', { name: new RegExp(`^Corner 2 of ${n}`) }));
    expect(tool('Remove corner').disabled).toBe(false);
    fireEvent.click(tool('Remove corner'));
    expect(points()).toHaveLength(n - 1);
    // Start over: every corner goes, and taps draw the new line.
    fireEvent.click(tool('Start over'));
    expect(screen.queryAllByRole('button', { name: /^Corner / })).toHaveLength(0);
    tap(330, 170);
    tap(630, 170);
    tap(630, 470);
    fireEvent.click(tool('Close shape'));
    fireEvent.click(tool('Done'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect((save.mock.calls[0]![2].boundary as Polygon).coordinates[0]).toHaveLength(4);
  });
});

describe('drawing is its own mode', () => {
  it('hides the icon stack, puts Done and Cancel in the pill and the tools on the draw bar in the sheet', async () => {
    // Every element laid out at a phone's map size.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 390,
      height: 724,
      left: 0,
      top: 0,
    } as DOMRect);
    const { save } = await noLineYet();
    expect(screen.queryByRole('group', { name: 'Map controls' })).toBeNull();
    const pill = within(screen.getByRole('group', { name: 'Drawing property' }));
    expect(pill.getByRole('button', { name: 'Done' })).toBeTruthy();
    expect(pill.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    // The draw bar heads the sheet, so it shows at the editor's peek (its tools named).
    const sheet = screen.getByRole('region', { name: 'Club panel' });
    const bar = within(within(sheet).getByRole('group', { name: 'Drawing the property' }));
    expect(bar.getByText('0 corners')).toBeTruthy();
    expect(sheet.querySelector(`${slot('sheetHandle')} ${slot('drawBar')}`)).toBeTruthy();
    expect(sheet.getAttribute('data-detent')).toBe('peek');
    expect(sheet.getAttribute('data-surface')).toBe('webEditor');
    // The footer line (scale bar and credit) rides the sheet, its clearance above the peek.
    const footer = ground()
      .closest(slot('map'))!
      .querySelector(slot('footer'))!
      .getAttribute('transform')!;
    const lift = parseFloat(sheet.parentElement!.style.getPropertyValue('--map-footer-lift'));
    expect(lift).toBe(sheetPeek('webEditor'));
    expect(Number(footer.match(/ ([-\d.]+)\)$/)![1]) - lift).toBeLessThanOrEqual(
      724 - sheetPeek('webEditor') - mapChrome.footer.clearance,
    );
    // Draw from the keyboard with the bar's tools.
    const add = () => fireEvent.click(bar.getByRole('button', { name: 'Add corner' }));
    add();
    fireEvent.keyDown(ground(), { key: 'ArrowLeft', shiftKey: true });
    add();
    fireEvent.keyDown(ground(), { key: 'ArrowUp', shiftKey: true });
    add();
    expect(bar.getByText('3 corners')).toBeTruthy();
    fireEvent.click(bar.getByRole('button', { name: 'Close shape' }));
    expect(document.querySelector(`${slot('drawBar')} ${slot('drawCount')}`)!.textContent).toMatch(
      /^3 corners, \d+ acres$/,
    );
    fireEvent.click(pill.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    // Saved: the pill and the stack are back.
    expect(await screen.findByRole('group', { name: 'Map controls' })).toBeTruthy();
  });

  it('names every draw tool under its icon with its shared short name, and Cancel in words', async () => {
    await noLineYet();
    const bar = screen.getByRole('group', { name: 'Drawing the property' });
    const names = () =>
      [...bar.querySelectorAll(slot('drawToolName'))].map((el) => ({
        shown: el.textContent,
        spoken: el.closest('button')!.getAttribute('aria-label'),
        off: el.closest('button')!.hasAttribute('disabled'),
      }));
    // An open shape: Add corner, Undo, Remove corner, Move shape and Close shape, each shown by
    // its short name (DRAW_TOOL_SHORT) and spoken by its whole one (DRAW_TOOLS); the ones that
    // cannot act yet are disabled, their names with them.
    const open = ['add', 'undo', 'remove', 'moveShape', 'close'] as const;
    expect(names()).toEqual(
      open.map((tool) => ({
        shown: DRAW_TOOL_SHORT[tool],
        spoken: DRAW_TOOLS[tool],
        off: tool !== 'add',
      })),
    );
    // Each is one target at least 48 px wide and tall (mapChrome.drawTool).
    expect(mapChrome.drawTool.width).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(mapChrome.drawTool.height).toBeGreaterThanOrEqual(sizes.minTapTarget);
    // A tablet has no hover: the pill's Cancel and Done are words too.
    const pill = within(screen.getByRole('group', { name: 'Drawing property' }));
    expect(pill.getByRole('button', { name: EDIT_PILL.cancel }).textContent).toBe(EDIT_PILL.cancel);
    expect(pill.getByRole('button', { name: EDIT_PILL.done }).textContent).toBe(EDIT_PILL.done);
    // Closed, the shape has no Add corner or Close shape; Undo is on.
    for (const [x, y] of [
      [330, 170],
      [630, 170],
      [630, 470],
    ] as const)
      tap(x, y);
    fireEvent.click(within(bar).getByRole('button', { name: DRAW_TOOLS.close }));
    expect(names().map((n) => n.shown)).toEqual([
      DRAW_TOOL_SHORT.undo,
      DRAW_TOOL_SHORT.remove,
      DRAW_TOOL_SHORT.moveShape,
    ]);
    expect(names()[0]!.off).toBe(false);
  });

  it('raises the sheet to show what to fix when Done is refused', async () => {
    await noLineYet();
    // Two corners: too few to close.
    tap(330, 170);
    tap(630, 170);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('alert').textContent).toBe(PROPERTY_LINE_PROBLEMS.tooFewPoints);
    expect(screen.getByRole('region', { name: 'Club panel' }).getAttribute('data-detent')).toBe(
      'half',
    );
  });
});
