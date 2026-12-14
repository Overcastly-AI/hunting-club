// My club's map and its ground (MapLibre's map under the plan): how the view pans and zooms, the
// catalog style of the chosen layers in the page's theme, and what the map opens on and fits.
import {
  APP_LABELS,
  buildMapStyle,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  overlayOpacity,
  OVERLAY_LAYERS,
  switchOverlay,
} from '@huntclub/shared';
import { basemapPalettes, mapPictures, THEME_ATTRIBUTE } from '@huntclub/design';
import { mapStylePicture, propertyLineLayers } from '@huntclub/shared/clubLayers';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { ClubMap } from '../map/ClubMap';
import { CLUB_LAYER_IDS, withClubLayers } from '../map/clubLayers';
import { DEFAULT_VIEW, panView, VIEW_ZOOM, viewProjection, zoomView } from '../map/plan';
import { SAMPLE_GEOMETRY, SAMPLE_PLAN } from '../map/sampleProperty';
import { slot } from '../map/slots';
import { creditOf, shownCredit } from '../testing/credit';
import { groundLoaded, liveGround, styleLayerIds } from '../testing/fakeGround';
import { inPageTheme } from '../testing/mapChrome';
import { MAP_H, MAP_W, stubPointerEvents } from '../testing/mapPointer';
import { ChoicesMap } from '../testing/overlayMap';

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

describe("the map's ground: its style", () => {
  it('is the catalog style of the chosen layers under the plan, and switches with Layers', async () => {
    render(<ChoicesMap start={DEFAULT_LAYER_CHOICES} />);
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
});

describe("the map's ground by day and at night", () => {
  it('is Hunt Topo on paper by day, with the club lines in their stronger stroke', async () => {
    inPageTheme('light');
    render(<ChoicesMap start={DEFAULT_LAYER_CHOICES} />);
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
    inPageTheme('light');
    render(<ChoicesMap start={DEFAULT_LAYER_CHOICES} />);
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
});

it('follows the plan as it zooms, a level under its tile zoom', async () => {
  render(<ChoicesMap start={DEFAULT_LAYER_CHOICES} />);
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
  render(<ChoicesMap start={DEFAULT_LAYER_CHOICES} />);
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

describe('Fit property', () => {
  it('puts Fit property in the map controls: it frames the property again', async () => {
    render(<ChoicesMap start={DEFAULT_LAYER_CHOICES} />);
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
