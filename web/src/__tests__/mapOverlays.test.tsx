// The raster overlays on the club map (docs/research/map-layers-2026-12-05.md, PR2 and PR3):
// public land, hillshade, water, contours and roads drawn from the shared catalog under the plan,
// loaded politely (tileLoader: a few exports at a time, quiet retries, then a not-loaded hatch),
// with no inline styles; the overlay cap's "Turn one off" in Layers; public land's legend chip on
// the map and its Legend button; and the rows' badge beside the source line.
import {
  DEFAULT_LAYER_CHOICES,
  layerCredit,
  LEGEND_WORDS,
  legendToggleHint,
  mapLegends,
  NEEDS_SIGNAL_BADGE,
  OPACITY_STEP_VALUES,
  OVERLAY_LAYERS,
  OVERLAY_LIMIT_PROMPT,
  OVERLAY_TILES,
  PUBLIC_LAND_DYNAMIC_LAYERS,
  switchOverlay,
  TILE_FETCH_POLICY,
  type LayerChoices,
} from '@huntclub/shared';
import { hudSurface } from '@huntclub/ui/lib/styles';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClubMap } from '../map/ClubMap';
import { legendHead } from '../map/MapLegend';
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

describe('public land', () => {
  const PUBLIC_LAND = OVERLAY_LAYERS.publicLand;
  const legend = PUBLIC_LAND.legend!;
  const on = switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true);
  const chip = () => document.querySelector<HTMLElement>(slot('legend'));

  it("draws PAD-US's export under the plan and everything else, credited USGS PAD-US", () => {
    render(<Map start={switchOverlay(on, 'hillshade', true)} />);
    expect(rasters().map((g) => g.getAttribute('data-service'))).toEqual([
      'aerial',
      'publicLand',
      'hillshade',
    ]);
    expect(raster('publicLand').getAttribute('opacity')).toBe(String(OPACITY_STEP_VALUES.medium));
    const href = new URL(raster('publicLand').querySelector('image')!.getAttribute('href')!);
    expect(href.origin + href.pathname).toBe(
      'https://edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US/MapServer/export',
    );
    expect(href.searchParams.get('bbox')).toMatch(/^-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+$/);
    // In our renderer: the six classes in the palette, not the service's twenty colours.
    expect(JSON.parse(href.searchParams.get('dynamicLayers')!)).toEqual(PUBLIC_LAND_DYNAMIC_LAYERS);
    const credit = layerCredit(switchOverlay(on, 'hillshade', true));
    expect(credit).toContain('USGS PAD-US');
    expect(map().querySelector(slot('credit'))!.textContent).toBe(credit);
  });

  /**
   * The chip's line (folded) or header (open): the button that opens or folds it, named by the
   * words it shows and described by what a tap does.
   */
  const toggle = (open: boolean) => {
    const button = within(chip()!).getByRole('button', {
      name: `${PUBLIC_LAND.label} ${legend.note}`,
      expanded: open,
    });
    const hint = document.getElementById(button.getAttribute('aria-describedby')!)!;
    expect(hint.textContent).toBe(legendToggleHint({ ...mapLegends(on, [])[0]!, open }));
    return button;
  };

  it('shows its legend bottom left over the footer, folded to one line: colours, name, not a right to hunt', () => {
    render(<Map start={on} />);
    const shown = chip()!;
    const section = within(shown).getByRole('region', { name: PUBLIC_LAND.label });
    // One line (48 px to a finger): the colours as a strip, the name and the note; no stops yet.
    const line = toggle(false);
    expect(line.getAttribute('aria-expanded')).toBe('false');
    expect(line.getAttribute('class')).toContain('min-h-(--map-chrome-legend-line)');
    expect(line.getAttribute('class')).toMatch(/(^| )hit( |$)/);
    expect(line.textContent).toBe(`${PUBLIC_LAND.label}${legend.note}`);
    // "Not a right to hunt" on the HUD, in the theme's text (mapChrome.legend.head; its contrast
    // over every basemap in both themes is held in packages/design), not on a halo a button drops.
    expect(line.getAttribute('class')).toContain(hudSurface);
    expect(line.getAttribute('class')).toContain('text-foreground');
    expect(line.getAttribute('class')).toContain('px-(--map-chrome-legend-head-pad)');
    expect([...line.querySelectorAll('rect[fill]')].map((r) => r.getAttribute('fill'))).toEqual([
      ...legend.stops.map((s) => s.color),
      'none',
    ]);
    expect(section.querySelector('ul')).toBeNull();
    expect(
      within(section).queryByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) }),
    ).toBeNull();
    // Over the footer line, riding it with a sheet; 13 px on the themed halo; it fades with the chrome.
    const classes = shown.getAttribute('class')!;
    expect(classes).toContain(
      'bottom-[calc(var(--map-chrome-legend-bottom)+var(--map-footer-lift,0px))]',
    );
    expect(classes).toContain('left-[calc(var(--map-chrome-inset)+var(--map-footer-shift,0px))]');
    expect(classes).toContain('group-data-[moving]/map:opacity-0');
    expect(section.getAttribute('class')).toContain('text-small');
    expect(section.getAttribute('class')).toContain('_var(--map-halo)');
    expect(section.getAttribute('class')).not.toContain('--color-map-halo');
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
  });

  it('opens to every class in words beside its colour, and folds again', () => {
    render(<Map start={on} />);
    fireEvent.click(toggle(false));
    const section = within(chip()!).getByRole('region', { name: PUBLIC_LAND.label });
    expect(toggle(true).getAttribute('aria-expanded')).toBe('true');
    // The opened name and note are the same head on the HUD; the stops stay on the halo.
    for (const part of legendHead.split(' '))
      expect(toggle(true).getAttribute('class')!.split(' ')).toContain(part);
    expect(within(section).getByText('Not a right to hunt')).toBeTruthy();
    const stops = [...section.querySelectorAll('li')];
    expect(stops.map((li) => li.textContent)).toEqual(legend.stops.map((s) => s.label));
    // Each beside its swatch, in the palette's colour as an SVG attribute (no inline style).
    expect(stops.map((li) => li.querySelector('rect')!.getAttribute('fill'))).toEqual(
      legend.stops.map((s) => s.color),
    );
    // Past its height the stops scroll.
    expect(section.querySelector('ul')!.getAttribute('class')).toContain(
      'max-h-(--map-chrome-legend-list-height)',
    );
    expect(document.querySelectorAll('[style]')).toHaveLength(0);
    // Its X is a 48 px target.
    const hide = within(section).getByRole('button', {
      name: LEGEND_WORDS.hide(PUBLIC_LAND.label),
    });
    expect(hide.getAttribute('class')).toContain('size-12');
    fireEvent.click(toggle(true));
    expect(section.querySelector('ul')).toBeNull();
  });

  it('hides the legend with its X; Legend in its row puts it back open and closes Layers', () => {
    render(<Map start={on} />);
    fireEvent.click(toggle(false));
    fireEvent.click(screen.getByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) }));
    expect(chip()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const legendButton = screen.getByRole('button', { name: LEGEND_WORDS.show });
    expect(legendButton.getAttribute('class')).toContain('h-12');
    expect(legendButton.getAttribute('aria-describedby')).toBeTruthy();
    expect(
      document.getElementById(legendButton.getAttribute('aria-describedby')!)!.textContent,
    ).toBe(LEGEND_WORDS.showHint(PUBLIC_LAND.label));
    fireEvent.click(legendButton);
    expect(chip()).toBeTruthy();
    expect(toggle(true)).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Map layers' })).toBeNull();
    // Hidden, then turned off and on again: the legend shows again, folded; off, no Legend button.
    fireEvent.click(screen.getByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) }));
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('switch', { name: PUBLIC_LAND.label }));
    expect(screen.queryByRole('button', { name: LEGEND_WORDS.show })).toBeNull();
    expect(chip()).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: PUBLIC_LAND.label }));
    expect(toggle(false)).toBeTruthy();
  });

  it("gives each label the row's width: its badge sits on the second line, beside the source", () => {
    render(<Map start={DEFAULT_LAYER_CHOICES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    for (const id of ['publicLand', 'roads', 'hillshade', 'stands'] as const) {
      const layer = OVERLAY_LAYERS[id];
      const row = screen.getByRole('switch', { name: layer.label }).closest(slot('layerRow'))!;
      const line = row.querySelector(slot('layerSecondLine'))!;
      expect(line.textContent).toContain(layer.sourceLine);
      expect(line.textContent).toMatch(/^(Offline|Needs signal)/);
      expect(line.getAttribute('class')).toContain('flex-wrap');
      // The label is alone on its line.
      expect(line.textContent).not.toContain(layer.label + ' ');
      expect(
        within(row as HTMLElement)
          .getByText(layer.label)
          .getAttribute('class'),
      ).toContain('text-body');
    }
    const publicLand = screen
      .getByRole('switch', { name: PUBLIC_LAND.label })
      .closest(slot('layerRow'))!;
    expect(publicLand.querySelector(slot('layerSecondLine'))!.textContent).toBe(
      NEEDS_SIGNAL_BADGE.label + PUBLIC_LAND.sourceLine,
    );
  });
});
