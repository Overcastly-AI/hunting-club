// The raster overlays on the club map (docs/research/map-layers-2026-12-05.md, PR2): hillshade,
// water, contours and roads drawn from the shared catalog under the plan, loaded politely
// (tileLoader: a few exports at a time, quiet retries, then a not-loaded hatch), with no inline
// styles, and the overlay cap's "Turn one off" in Layers.
import {
  DEFAULT_LAYER_CHOICES,
  layerCredit,
  OPACITY_STEP_VALUES,
  OVERLAY_LAYERS,
  OVERLAY_LIMIT_PROMPT,
  OVERLAY_TILES,
  switchOverlay,
  TILE_FETCH_POLICY,
  type LayerChoices,
} from '@huntclub/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClubMap } from '../map/ClubMap';
import { SAMPLE_PLAN } from '../map/sampleProperty';
import { slot } from '../map/slots';
import { createTileGate, retryDelay, TILE_RETRIES } from '../map/tileLoader';

vi.mock('@huntclub/shared', async (importActual) => ({
  ...(await importActual<typeof import('@huntclub/shared')>()),
  RASTER_OVERLAY_LIMIT: 2,
}));

afterEach(() => vi.useRealTimers());

/** The plan with its own layer choices, as My club keeps them. */
function Map(props: { start: LayerChoices; seen?: (choices: LayerChoices) => void }) {
  const [layers, setLayers] = useState(props.start);
  return (
    <ClubMap
      {...SAMPLE_PLAN}
      label="Club"
      interactive
      layers={layers}
      onLayersChange={(next) => {
        props.seen?.(next);
        setLayers(next);
      }}
    />
  );
}

const map = () => screen.getByRole('img', { name: /^Club/ });
const rasters = () => [...map().querySelectorAll(`${slot('basemap')}[data-live]`)];
const raster = (id: string) => map().querySelector(`${slot('basemap')}[data-service="${id}"]`)!;

describe('the tile gate', () => {
  it('lets a few load at once, then the next in line as each settles', () => {
    const gate = createTileGate(2);
    const started: string[] = [];
    const releases: Record<string, () => void> = {};
    const ask = (name: string) =>
      gate.request((release) => {
        started.push(name);
        releases[name] = release;
      });
    ask('a');
    ask('b');
    const cancelC = ask('c');
    ask('d');
    expect(started).toEqual(['a', 'b']);
    // A request given up while waiting never starts; a release lets the next one in.
    cancelC();
    releases.a!();
    expect(started).toEqual(['a', 'b', 'd']);
    // Releasing twice frees one slot, not two.
    releases.a!();
    ask('e');
    expect(started).toEqual(['a', 'b', 'd']);
  });

  it('waits twice as long after each failure, as the map-pack builder does', () => {
    expect([0, 1, 2].map(retryDelay)).toEqual([
      TILE_FETCH_POLICY.backoffMs,
      TILE_FETCH_POLICY.backoffMs * 2,
      TILE_FETCH_POLICY.backoffMs * 4,
    ]);
    expect(TILE_RETRIES).toBe(TILE_FETCH_POLICY.retries);
  });
});

describe('raster overlays on the plan', () => {
  it('draws the overlays on over the basemap and under the plan, each at its opacity, credited', () => {
    let start = switchOverlay(DEFAULT_LAYER_CHOICES, 'hillshade', true);
    start = switchOverlay(start, 'water', true);
    render(<Map start={start} />);
    expect(rasters().map((g) => g.getAttribute('data-service'))).toEqual([
      'aerial',
      'hillshade',
      'water',
    ]);
    expect(raster('hillshade').getAttribute('opacity')).toBe(String(OPACITY_STEP_VALUES.low));
    expect(raster('water').hasAttribute('opacity')).toBe(false);
    for (const image of raster('water').querySelectorAll('image')) {
      expect(
        image.getAttribute('href')!.startsWith(OVERLAY_TILES.water.tileUrl.split('{')[0]!),
      ).toBe(true);
    }
    const line = map().querySelector(slot('propertyLine'))!;
    expect(
      raster('water').compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(map().querySelector(slot('credit'))!.textContent).toBe(layerCredit(start));
    // No inline styles (the CSP's style-src 'self'): opacity is an SVG attribute.
    expect(map().querySelectorAll('[style]')).toHaveLength(0);
  });

  it('retries a failed tile quietly, then hatches an overlay tile that never loads', () => {
    vi.useFakeTimers();
    render(<Map start={switchOverlay(DEFAULT_LAYER_CHOICES, 'hillshade', true)} />);
    const tiles = () => [...raster('hillshade').querySelectorAll('image')];
    const count = tiles().length;
    const href = tiles()[0]!.getAttribute('href');
    for (let attempt = 0; attempt < TILE_RETRIES; attempt++) {
      fireEvent.error(tiles().find((t) => t.getAttribute('href') === href)!);
      // Gone while it waits, never an empty box; back after the wait.
      expect(tiles()).toHaveLength(count - 1);
      act(() => vi.advanceTimersByTime(retryDelay(attempt)));
      expect(tiles()).toHaveLength(count);
    }
    fireEvent.error(tiles().find((t) => t.getAttribute('href') === href)!);
    expect(tiles()).toHaveLength(count - 1);
    const hatch = raster('hillshade').querySelector('[data-not-loaded]')!;
    expect(hatch.getAttribute('fill')).toMatch(/^url\(#.+\)$/);
    expect(
      map().querySelector(hatch.getAttribute('fill')!.slice(4, -1).replace(/:/g, '\\:')),
    ).toBeTruthy();
  });

  it('never hatches a basemap tile: the ground or the pack shows instead', () => {
    vi.useFakeTimers();
    render(<Map start={DEFAULT_LAYER_CHOICES} />);
    const first = () => raster('aerial').querySelector('image')!;
    for (let attempt = 0; attempt <= TILE_RETRIES; attempt++) {
      fireEvent.error(first());
      act(() => vi.advanceTimersByTime(retryDelay(attempt)));
    }
    expect(raster('aerial').querySelector('[data-not-loaded]')).toBeNull();
  });

  it('loads exports a few at a time, the next as each one settles', () => {
    render(<Map start={switchOverlay(DEFAULT_LAYER_CHOICES, 'contours', true)} />);
    const images = () => [...raster('contours').querySelectorAll('image')];
    expect(images()).toHaveLength(TILE_FETCH_POLICY.concurrency);
    expect(new URL(images()[0]!.getAttribute('href')!).searchParams.get('bbox')).toMatch(
      /^-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+$/,
    );
    fireEvent.load(images()[0]!);
    expect(images()).toHaveLength(TILE_FETCH_POLICY.concurrency + 1);
  });
});

describe('the overlay cap in Layers', () => {
  const twoOn = switchOverlay(
    switchOverlay(DEFAULT_LAYER_CHOICES, 'hillshade', true),
    'water',
    true,
  );

  it('asks which one to turn off, and turns the new one on in its place', () => {
    const seen = vi.fn();
    render(<Map start={twoOn} seen={seen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('switch', { name: OVERLAY_LAYERS.roads.label }));
    expect(seen).not.toHaveBeenCalled();
    const prompt = within(screen.getByRole('group', { name: OVERLAY_LIMIT_PROMPT.title }));
    expect(prompt.getByText(OVERLAY_LIMIT_PROMPT.body(OVERLAY_LAYERS.roads.label))).toBeTruthy();
    const off = prompt.getByRole('button', {
      name: OVERLAY_LIMIT_PROMPT.turnOff(OVERLAY_LAYERS.hillshade.label),
    });
    expect(document.activeElement).toBe(off);
    expect(
      prompt.getByRole('button', {
        name: OVERLAY_LIMIT_PROMPT.turnOff(OVERLAY_LAYERS.water.label),
      }),
    ).toBeTruthy();
    fireEvent.click(off);
    expect(seen.mock.calls[0]![0].on).toMatchObject({ hillshade: false, water: true, roads: true });
    expect(
      screen.getByRole('switch', { name: OVERLAY_LAYERS.roads.label }).getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('changes nothing on Keep as is', () => {
    const seen = vi.fn();
    render(<Map start={twoOn} seen={seen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('switch', { name: OVERLAY_LAYERS.contours.label }));
    fireEvent.click(screen.getByRole('button', { name: OVERLAY_LIMIT_PROMPT.cancel }));
    expect(seen).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole('switch', { name: OVERLAY_LAYERS.contours.label })
        .getAttribute('aria-checked'),
    ).toBe('false');
  });
});
