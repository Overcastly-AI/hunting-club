// The overlays on the club map (docs/research/map-layers-2026-12-05.md, PR2 and PR3): public
// land, hillshade, water, contours and roads drawn from the shared style catalog under the plan
// (MapLibre loads and retries their tiles itself), with no inline styles; the overlay cap's "Turn
// one off" in Layers; public land's legend chip on the map and its Legend button; and the rows'
// source line (no signal badge on the web).
import {
  buildMapStyle,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  LEGEND_WORDS,
  legendToggleHint,
  mapLegends,
  overlayOpacity,
  OPACITY_STEP_VALUES,
  OVERLAY_LAYERS,
  OVERLAY_LIMIT_PROMPT,
  PUBLIC_LAND_ARCHIVE_URL,
  PUBLIC_LAND_LAYERS,
  STYLE_TILES,
  setOverlayOpacity,
  switchOverlay,
  type LayerChoices,
} from '@huntclub/shared';
import { basemapPalettes, publicLand } from '@huntclub/design';
import { hudSurface } from '@huntclub/ui/lib/styles';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ClubMap } from '../map/ClubMap';
import { withClubLayers } from '../map/clubLayers';
import { mapStylePicture } from '@huntclub/shared/clubLayers';
import { legendCard } from '../map/MapLegend';
import { SAMPLE_GEOMETRY, SAMPLE_PLAN } from '../map/sampleProperty';
import { slot } from '../map/slots';
import { groundLoaded, liveGround, styleLayerIds, styleTiles } from '../testing/fakeGround';
import { creditOf, shownCredit } from '../testing/credit';

vi.mock('@huntclub/shared', async (importActual) => ({
  ...(await importActual<typeof import('@huntclub/shared')>()),
  OVERLAY_LIMIT: 2,
}));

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

const map = () => screen.getByRole('application', { name: /^Club/ }).closest(slot('map'))!;
/** The ground's layer ids, bottom first, under the club's own (clubLayers.ts). */
const drawn = () => styleLayerIds(liveGround()!.style);
/**
 * Elements with inline styles of ours (none: the CSP's style-src 'self'); MapLibre places its
 * markers through the CSSOM, which it allows.
 */
/**
 * Elements with a style attribute, but for the ground's markers and the map's box, whose
 * `--map-credit-rise` (how far the legend rises over the credit) is set through the CSSOM, which
 * the CSP's style-src 'self' allows.
 */
const inlineStyled = (within: ParentNode) =>
  within.querySelectorAll(`[style]:not(${slot('groundMarker')}):not(${slot('map')})`);
const layer = (id: string) => liveGround()!.style.layers.find((l) => l.id === id)!;

describe('overlays on the plan', () => {
  it('draws the overlays on over the basemap and under the plan, each at its opacity, credited', async () => {
    let start = chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial');
    start = switchOverlay(switchOverlay(start, 'hillshade', true), 'water', true);
    start = setOverlayOpacity(start, 'hillshade', 'low');
    render(<Map start={start} />);
    await groundLoaded();
    expect(liveGround()!.style).toEqual(
      withClubLayers(buildMapStyle(start, { theme: 'dark' }), {
        ...SAMPLE_GEOMETRY,
        hotZoneId: null,
        zoneOpacity: overlayOpacity(start, 'areas'),
        theme: 'dark',
        light: false,
        picture: mapStylePicture('imagery', 'dark'),
      }),
    );
    expect(drawn().slice(0, 4)).toEqual(['ground', 'imagery', 'hillshade', 'water-fill']);
    // Low: the shading at its low step's share of the style's strength.
    expect(layer('hillshade').paint!['hillshade-exaggeration']).toBeCloseTo(
      basemapPalettes.hybrid.shade.exaggeration * OPACITY_STEP_VALUES.low,
    );
    expect(shownCredit(map())).toEqual(creditOf(start, null, 'full'));
    // The ground is under all the chrome: no inline styles of ours (the CSP's style-src 'self';
    // MapLibre places its markers through the CSSOM, which it allows).
    const box = map();
    expect(box.firstElementChild!.matches(slot('ground'))).toBe(true);
    expect(inlineStyled(box)).toHaveLength(0);
  });

  it('draws our contours by default, read by range from the tile host', async () => {
    render(<Map start={DEFAULT_LAYER_CHOICES} />);
    await groundLoaded();
    expect(liveGround()!.style.sources[STYLE_TILES.contours.source]).toMatchObject({
      type: 'vector',
      url: `pmtiles://${STYLE_TILES.contours.tileUrl}`,
      minzoom: STYLE_TILES.contours.minTileZoom,
    });
  });
});

describe('the styles in Layers', () => {
  it('draws Night Scout and Red light by name, whatever the page theme, and back to Topo', async () => {
    const seen = vi.fn();
    render(<Map start={DEFAULT_LAYER_CHOICES} seen={seen} />);
    await groundLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    for (const [name, theme] of [
      ['Night Scout', 'dark'],
      ['Red light', 'red'],
    ] as const) {
      fireEvent.click(screen.getByRole('radio', { name }));
      expect(seen).toHaveBeenLastCalledWith(
        expect.objectContaining({ basemap: 'topo', styleTheme: theme }),
      );
      await waitFor(() => expect(liveGround()!.style.name).toBe(name));
    }
    fireEvent.click(screen.getByRole('radio', { name: 'Topo' }));
    expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ styleTheme: null }));
  });
});

describe('the overlay cap in Layers', () => {
  // On the plain aerial: Hybrid's own shading, water and roads do not count.
  const twoOn = switchOverlay(
    switchOverlay(chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial'), 'hillshade', true),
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

  it('draws our PAD-US archive under the plan and everything else, credited USGS PAD-US', async () => {
    const start = switchOverlay(chooseBasemap(on, 'aerial'), 'hillshade', true);
    render(<Map start={start} />);
    await groundLoaded();
    expect(drawn()).toEqual([
      'ground',
      'imagery',
      PUBLIC_LAND_LAYERS.fill,
      PUBLIC_LAND_LAYERS.edge,
      'hillshade',
    ]);
    // At its default Medium: a light wash inside a whole, crisp edge (UI review 2026-12-08).
    expect(layer(PUBLIC_LAND_LAYERS.fill).paint!['fill-opacity']).toBe(publicLand.fillOpacity);
    expect(layer(PUBLIC_LAND_LAYERS.edge).paint!['line-opacity']).toBe(1);
    // Read by range from the tile host (the web's pmtiles protocol), never the USGS export.
    expect(liveGround()!.style.sources[STYLE_TILES.publicLand.source]).toMatchObject({
      type: 'vector',
      url: `pmtiles://${PUBLIC_LAND_ARCHIVE_URL}`,
    });
    const credit = creditOf(start, null, 'full');
    expect(credit.text).toContain('USGS PAD-US');
    expect(shownCredit(map())).toEqual(credit);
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
    // Over the footer line and its credit, riding it with a sheet; 13 px on the themed halo; it
    // fades with the chrome.
    const classes = shown.getAttribute('class')!;
    expect(classes).toContain(
      'bottom-[calc(var(--map-chrome-legend-bottom)+var(--map-credit-rise,0px)+var(--map-footer-lift,0px))]',
    );
    expect(classes).toContain('left-[calc(var(--map-chrome-inset)+var(--map-footer-shift,0px))]');
    expect(classes).toContain('group-data-[moving]/map:opacity-0');
    expect(section.getAttribute('class')).toContain('text-small');
    expect(section.getAttribute('class')).toContain('[--halo:var(--map-style-halo)]');
    expect(section.getAttribute('class')).not.toContain('--color-map-halo');
    expect(inlineStyled(document)).toHaveLength(0);
  });

  it('opens to every class in words beside its colour, and folds again', () => {
    render(<Map start={on} />);
    fireEvent.click(toggle(false));
    const section = within(chip()!).getByRole('region', { name: PUBLIC_LAND.label });
    expect(toggle(true).getAttribute('aria-expanded')).toBe('true');
    // One HUD card holds the head and every stop (UI review 2026-12-09: the six rows floated on
    // the imagery apart from their title); the head inside it draws no surface of its own.
    for (const part of legendCard.split(' '))
      expect(section.getAttribute('class')!.split(' ')).toContain(part);
    expect(section.getAttribute('class')).not.toContain('[--halo:var(--map-style-halo)]');
    expect(toggle(true).getAttribute('class')).not.toContain('bg-hud');
    expect(section.querySelectorAll('li')).toHaveLength(legend.stops.length);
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
    expect(inlineStyled(document)).toHaveLength(0);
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
    // UAT 2026-12-11: the steps take the row's whole width and Legend its own line under them
    // (never beside, where it squeezed "Medium"), as the app's row is; no step wraps.
    const expanded = legendButton.closest<HTMLElement>(slot('layerExpanded'))!;
    expect(expanded.className).toMatch(/\bgrid\b/);
    expect(expanded.className).not.toMatch(/\bflex\b/);
    const steps = expanded.querySelector<HTMLElement>('[data-slot="segmented"]')!;
    expect(steps.className).toContain('w-full');
    expect(
      steps.compareDocumentPosition(legendButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(legendButton.getAttribute('class')).toContain('justify-self-start');
    for (const step of steps.querySelectorAll('[data-slot="segmented-item"]'))
      expect(step.getAttribute('class')).toContain('whitespace-nowrap');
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

  it("gives each label the row's width, its source alone on the second line: no signal badge on the web", () => {
    render(<Map start={DEFAULT_LAYER_CHOICES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    for (const id of ['publicLand', 'roads', 'hillshade', 'stands'] as const) {
      const layer = OVERLAY_LAYERS[id];
      const row = screen.getByRole('switch', { name: layer.label }).closest(slot('layerRow'))!;
      const line = row.querySelector(slot('layerSecondLine'))!;
      // The web is online by nature: no Needs signal chip, which read as an error (UI Director,
      // 2026-12-06); the app's rows keep theirs.
      expect(line.textContent).toBe(layer.sourceLine);
      expect(row.querySelector('[data-slot="badge"]')).toBeNull();
      expect(
        within(row as HTMLElement)
          .getByText(layer.label)
          .getAttribute('class'),
      ).toContain('text-body');
    }
  });
});
