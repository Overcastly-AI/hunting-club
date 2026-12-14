// The overlays on the club map (docs/research/map-layers-2026-12-05.md, PR2 and PR3): hillshade,
// water, contours and roads drawn from the shared style catalog under the plan (MapLibre loads and
// retries their tiles itself), with no inline styles; the night styles in Layers; and the overlay
// cap's "Turn one off" in Layers. Public land, its legend and the rows' source line:
// mapPublicLand.test.tsx.
import {
  buildMapStyle,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  overlayOpacity,
  OPACITY_STEP_VALUES,
  OVERLAY_LAYERS,
  OVERLAY_LIMIT_PROMPT,
  STYLE_TILES,
  setOverlayOpacity,
  switchOverlay,
} from '@huntclub/shared';
import { basemapPalettes } from '@huntclub/design';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { withClubLayers } from '../map/clubLayers';
import { mapStylePicture } from '@huntclub/shared/clubLayers';
import { SAMPLE_GEOMETRY } from '../map/sampleProperty';
import { slot } from '../map/slots';
import { groundLoaded, liveGround } from '../testing/fakeGround';
import { creditOf, shownCredit } from '../testing/credit';
import {
  ChoicesMap,
  drawnLayerIds,
  groundLayer,
  inlineStyled,
  mapBox,
} from '../testing/overlayMap';

vi.mock('@huntclub/shared', async (importActual) => ({
  ...(await importActual<typeof import('@huntclub/shared')>()),
  OVERLAY_LIMIT: 2,
}));

describe('overlays on the plan', () => {
  it('draws the overlays on over the basemap and under the plan, each at its opacity, credited', async () => {
    let start = chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial');
    start = switchOverlay(switchOverlay(start, 'hillshade', true), 'water', true);
    start = setOverlayOpacity(start, 'hillshade', 'low');
    render(<ChoicesMap start={start} />);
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
    expect(drawnLayerIds().slice(0, 4)).toEqual(['ground', 'imagery', 'hillshade', 'water-fill']);
    // Low: the shading at its low step's share of the style's strength.
    expect(groundLayer('hillshade').paint!['hillshade-exaggeration']).toBeCloseTo(
      basemapPalettes.hybrid.shade.exaggeration * OPACITY_STEP_VALUES.low,
    );
    expect(shownCredit(mapBox())).toEqual(creditOf(start, null, 'full'));
    // The ground is under all the chrome: no inline styles of ours (the CSP's style-src 'self';
    // MapLibre places its markers through the CSSOM, which it allows).
    const box = mapBox();
    expect(box.firstElementChild!.matches(slot('ground'))).toBe(true);
    expect(inlineStyled(box)).toHaveLength(0);
  });

  it('draws our contours by default, read by range from the tile host', async () => {
    render(<ChoicesMap start={DEFAULT_LAYER_CHOICES} />);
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
    render(<ChoicesMap start={DEFAULT_LAYER_CHOICES} seen={seen} />);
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
    render(<ChoicesMap start={twoOn} seen={seen} />);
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
    render(<ChoicesMap start={twoOn} seen={seen} />);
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
