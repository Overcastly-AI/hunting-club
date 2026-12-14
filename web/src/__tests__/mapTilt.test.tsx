// 3D on the club map (the UI Director's MapLibre brief, item 4): one tap tilts Hunt Hybrid onto
// the terrain with its sky and MapLibre takes the gestures; the club's zones and property line
// are the same layers as flat, draped on the terrain, and its stands and names the same markers,
// riding on it. A second tap eases it back flat to where the admin moved it. Reduced motion
// lands at once; Topo has no 3D.
import { REDUCED_MOTION_MEDIA } from '@huntclub/design';
import {
  buildMapStyle,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  TILE_ZOOM_OFFSET,
  TILT,
  TILT_CONTROL,
  type LayerChoices,
} from '@huntclub/shared';
import { matchMediaOnly } from '@huntclub/ui/testing/media';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ClubMap } from '../map/ClubMap';
import { type PlanStand } from '../map/mapTypes';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { SAMPLE_PLAN } from '../map/sampleProperty';
import { slot } from '../map/slots';
import { groundLoaded, isClubLayer, liveGround } from '../testing/fakeGround';

afterEach(() => vi.unstubAllGlobals());

function drawMap(layers: LayerChoices = DEFAULT_LAYER_CHOICES, onStand = vi.fn()) {
  render(
    <ClubMap
      {...SAMPLE_PLAN}
      label="Club"
      interactive
      layers={layers}
      onLayersChange={() => {}}
      onStandSelect={onStand}
    />,
  );
  return onStand;
}

const toggle = () => screen.getByRole('button', { name: TILT_CONTROL });
const plan = () => screen.getByRole('application', { name: /^Club/ });
const basemap = () => document.querySelector(slot('basemap'))!;
const markers = () => [...document.querySelectorAll(slot('groundMarker'))];
const drawn = () => liveGround()!.style.layers.map((l) => l.id);

async function tilt() {
  await act(async () => {
    fireEvent.click(toggle());
  });
}

describe('3D on the club map', () => {
  it('tilts Hunt Hybrid onto the terrain with one tap, MapLibre drawing the club as flat', async () => {
    drawMap();
    const ground = await groundLoaded();
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
    expect(ground.style.terrain).toBeUndefined();
    const flat = drawn();
    const flatMarkers = markers().length;
    await tilt();
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    expect(ground.pitch).toBe(TILT.pitch);
    expect(ground.tiltMs).toBe(TILT.durationMs);
    // The shared style's terrain and sky, with the club's zones and line over everything.
    const style = buildMapStyle(DEFAULT_LAYER_CHOICES, { theme: 'dark', tilted: true });
    expect(ground.style.terrain).toEqual(style.terrain);
    expect(ground.style.sky).toEqual(style.sky);
    expect(drawn().slice(0, style.layers.length)).toEqual(style.layers.map((l) => l.id));
    const club = [
      `${CLUB_LAYER_IDS.zones}-wash`,
      `${CLUB_LAYER_IDS.zones}-halo`,
      `${CLUB_LAYER_IDS.zones}-dashes`,
      `${CLUB_LAYER_IDS.line}-casing`,
      `${CLUB_LAYER_IDS.line}-stroke`,
    ];
    expect(drawn().slice(style.layers.length)).toEqual(club);
    // The same club layers and markers as on the flat map: one way of drawing it.
    expect(flat.slice(-club.length)).toEqual(club);
    expect(flatMarkers).toBe(
      SAMPLE_PLAN.stands.length + SAMPLE_PLAN.zones.length + SAMPLE_PLAN.properties.length,
    );
    expect(markers()).toHaveLength(flatMarkers);
    for (const stand of SAMPLE_PLAN.stands)
      expect(
        markers().some((m) => m.getAttribute('data-marker-at') === `${stand.lon},${stand.lat}`),
      ).toBe(true);
    // No scale holds across a tilted map, and the map takes the gestures, not the ground.
    expect(document.querySelector(`${slot('footer')} path`)).toBeNull();
    expect(basemap().getAttribute('data-tilted')).toBe('on');
    expect(plan().getAttribute('tabindex')).toBeNull();
  });
});

describe('on the tilted club map', () => {
  it('opens a stand tapped on the tilted map', async () => {
    const onStand = drawMap();
    await groundLoaded();
    await tilt();
    const first = SAMPLE_PLAN.stands[0]!;
    const marker = markers().find(
      (m) => m.getAttribute('data-marker-at') === `${first.lon},${first.lat}`,
    )!;
    const button = marker.querySelector<SVGGElement>(`${slot('stand')}[role="button"]`)!;
    expect(button.getAttribute('aria-label')).toContain(first.name);
    fireEvent.click(button);
    expect((onStand.mock.calls[0]![0] as PlanStand).id).toBe(first.id);
  });

  it('eases back flat and north up with a second tap, where the admin moved it', async () => {
    drawMap();
    const ground = await groundLoaded();
    await tilt();
    const moved = { center: [-85.8086, 33.4853] as [number, number], zoom: 14.2 };
    act(() => ground.moveEnd(moved));
    await tilt();
    expect(ground.pitch).toBe(0);
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
    expect(ground.style.terrain).toBeUndefined();
    expect(liveGround()!.style.layers.some(isClubLayer)).toBe(true);
    // The ground takes the gestures again, at the view the tilted map came to rest on.
    expect(plan().getAttribute('data-zoom')).toBe((moved.zoom + TILE_ZOOM_OFFSET).toFixed(2));
    expect(ground.camera).toEqual(moved);
    expect(basemap().getAttribute('data-tilted')).toBeNull();
    expect(plan().getAttribute('tabindex')).toBe('0');
  });
});

describe('3D at once, or none', () => {
  it('tilts at once for a reader who asked for less motion', async () => {
    matchMediaOnly(REDUCED_MOTION_MEDIA);
    drawMap();
    const ground = await groundLoaded();
    await tilt();
    expect(ground.pitch).toBe(TILT.pitch);
    expect(ground.tiltMs).toBe(0);
  });

  it('offers no 3D on Topo, and lands flat when the admin switches to it', async () => {
    const topo = chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo');
    const { rerender } = render(
      <ClubMap {...SAMPLE_PLAN} label="Club" interactive layers={DEFAULT_LAYER_CHOICES} />,
    );
    const ground = await groundLoaded();
    await tilt();
    await act(async () => {
      rerender(<ClubMap {...SAMPLE_PLAN} label="Club" interactive layers={topo} />);
    });
    expect(screen.queryByRole('button', { name: TILT_CONTROL })).toBeNull();
    expect(ground.pitch).toBe(0);
    expect(ground.style.terrain).toBeUndefined();
  });
});
