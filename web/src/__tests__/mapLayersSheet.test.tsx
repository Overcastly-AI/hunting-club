// How Layers opens, closes, takes focus and sizes itself (a popover beside the icon stack on a
// desktop, a sheet on an upright phone), and its basemap thumbnails. Its catalog and choices:
// mapLayers.test.tsx.
import { COMPACT_MEDIA } from '@huntclub/design';
import {
  BASEMAP_LAYER_IDS,
  BASEMAP_LAYERS,
  DEFAULT_LAYER_CHOICES,
  OVERLAY_LAYERS,
  basemapThumbName,
  chooseBasemap,
  chooseMapStyle,
  layerInfoLabel,
} from '@huntclub/shared';
import { QUIET_FOCUS, SHOWN_FOCUS } from '@huntclub/ui/lib/focus';
import { matchMediaOnly } from '@huntclub/ui/testing/media';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { BASEMAP_FOCUS } from '../map/BasemapPicker';
import { LAYERS_POPOVER, LAYERS_SHEET } from '../map/MapControls';
import { slot } from '../map/slots';
import { LAYERS_STORAGE_KEY } from '../map/storedMapStyle';
import { renderSignedIn } from '../testing/app';
import {
  basemapRadios,
  desktop,
  inPageTheme,
  layersPanel,
  openLayers,
  storeLayers,
} from '../testing/mapChrome';
import { ground, stubPointerEvents } from '../testing/mapPointer';

stubPointerEvents();

/** The picture on a basemap's radio in Layers (its `src`). */
const thumbOf = (name: string) =>
  screen
    .getByRole('radio', { name })
    .parentElement!.querySelector(`${slot('basemapThumb')} img`)!
    .getAttribute('src')!;

it("shows each basemap's style drawn in the map's theme, bundled so it shows offline", async () => {
  const thumbs = async () => {
    openLayers();
    return BASEMAP_LAYER_IDS.map((id) => {
      const radio = screen.getByRole('radio', { name: BASEMAP_LAYERS[id].label });
      const img = radio.parentElement!.querySelector(`${slot('basemapThumb')} img`)!;
      // A picture, not a name: the radio's label names it.
      expect(img.getAttribute('alt')).toBe('');
      return img.getAttribute('src')!;
    });
  };
  const { unmount } = await renderSignedIn();
  const dark = await thumbs();
  BASEMAP_LAYER_IDS.forEach((id, i) =>
    expect(dark[i]).toContain(`${basemapThumbName(id, 'dark')}.jpg`),
  );
  unmount();
  inPageTheme('light');
  await renderSignedIn();
  const light = await thumbs();
  // By day Topo is Hunt Topo's paper; Hybrid and Aerial are the same picture in both.
  expect(light[BASEMAP_LAYER_IDS.indexOf('topo')]).toContain('topo-topo.jpg');
  expect(light[BASEMAP_LAYER_IDS.indexOf('hybrid')]).toBe(
    dark[BASEMAP_LAYER_IDS.indexOf('hybrid')],
  );
  // Night Scout and Red light show their own paper whatever the page's theme.
  expect(thumbOf('Night Scout')).toContain('topo-nightScout.jpg');
  expect(thumbOf('Red light')).toContain('topo-redLight.jpg');
});

// UI Director's ruling (2026-12-11): on the night styles every surface floating over the map
// follows the style (mapNightSurfaces.test.tsx), Layers' pictures too.
it("shows Layers' thumbnails in red light's reds on its surfaces, by day too", async () => {
  storeLayers(chooseMapStyle(DEFAULT_LAYER_CHOICES, 'redLight'));
  inPageTheme('light');
  await renderSignedIn();
  openLayers();
  for (const id of BASEMAP_LAYER_IDS)
    expect(thumbOf(BASEMAP_LAYERS[id].label)).toContain(`${basemapThumbName(id, 'red')}.jpg`);
});

// UAT 2026-12-04: on an iPhone the sheet opened with focus on Topo, its focus ring the same
// orange as the chosen Aerial's ring, so both looked picked.
it.each([
  ['the sheet on an upright phone', () => matchMediaOnly(COMPACT_MEDIA)],
  ['the popover on a desktop', desktop],
])('opens Layers (%s) with focus on the chosen basemap, ringed apart from it', async (_, size) => {
  storeLayers(chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial'));
  size();
  await renderSignedIn();
  openLayers();
  const panel = layersPanel();
  const radios = basemapRadios(panel) as HTMLInputElement[];
  const aerial = within(panel).getByRole<HTMLInputElement>('radio', { name: 'Aerial' });
  // Not the first radio: the chosen one, as Tab would reach it.
  expect(radios[0]).not.toBe(aerial);
  expect(aerial.checked).toBe(true);
  await waitFor(() => expect(document.activeElement).toBe(aerial));
  localStorage.removeItem(LAYERS_STORAGE_KEY);
  // Focus is drawn in its own colour, outside the chosen ring, never the orange `--ring`.
  for (const radio of radios) {
    const thumb = radio.parentElement!.querySelector(slot('basemapThumb'))!;
    expect(thumb.getAttribute('class')).toContain(BASEMAP_FOCUS);
    expect(thumb.getAttribute('class')).toContain('peer-checked:ring-primary');
    expect(thumb.getAttribute('class')).not.toMatch(
      /focus-visible:(outline|ring)-(ring|primary)\b/,
    );
  }
});

it('closes Layers on a tap on the map and on Esc', async () => {
  await renderSignedIn();
  const isOpen = () => screen.queryByRole('group', { name: 'Map layers' }) !== null;
  openLayers();
  expect(isOpen()).toBe(true);
  fireEvent.pointerDown(ground(), { clientX: 300, clientY: 300, pointerId: 1 });
  fireEvent.pointerUp(ground(), { clientX: 300, clientY: 300, pointerId: 1 });
  expect(isOpen()).toBe(false);
  openLayers();
  // Esc with focus on the map, not in the popover.
  fireEvent.keyDown(ground(), { key: 'Escape' });
  expect(isOpen()).toBe(false);
});

// UAT 2026-12-05 (iPhone 15, WebKit): closing the Layers sheet with its X left the Layers
// button with its orange ring and its "Layers" tooltip showing over the map. WebKit, like
// jsdom, still matches :focus-visible after focus given with `focusVisible: false`.
it('gives focus back to Layers quietly after a tap closes it: no ring, no tooltip', async () => {
  matchMediaOnly(COMPACT_MEDIA);
  await renderSignedIn();
  const layersButton = screen.getByRole('button', { name: 'Layers' });
  const closeBy = (how: 'tap' | 'keyboard') => {
    layersButton.focus();
    fireEvent.click(layersButton);
    const close = screen.getByRole('button', { name: 'Close' });
    if (how === 'tap') fireEvent.pointerDown(close);
    else fireEvent.keyDown(close, { key: 'Enter' });
    fireEvent.click(close);
  };
  // Its ring is drawn only on focus that shows: never while it is marked quiet.
  for (const ring of ['ring-2', 'ring-ring'])
    expect(layersButton.getAttribute('class')).toContain(
      `not-data-quiet-focus:focus-visible:${ring}`,
    );
  closeBy('tap');
  expect(document.activeElement).toBe(layersButton);
  expect(layersButton.matches(':focus-visible')).toBe(true); // as WebKit
  expect(layersButton.hasAttribute(QUIET_FOCUS)).toBe(true);
  expect(layersButton.matches(SHOWN_FOCUS)).toBe(false);
  expect(screen.queryByRole('tooltip')).toBeNull();
  // A key pressed after it, and the focus shows again (Tab, or Enter to reopen).
  fireEvent.keyDown(document.body, { key: 'Shift' });
  expect(layersButton.hasAttribute(QUIET_FOCUS)).toBe(false);
  // Closed from the keyboard, its focus shows as any keyboard focus does: ring and tooltip.
  closeBy('keyboard');
  expect(document.activeElement).toBe(layersButton);
  expect(layersButton.hasAttribute(QUIET_FOCUS)).toBe(false);
  expect(layersButton.matches(SHOWN_FOCUS)).toBe(true);
  expect(await screen.findByRole('tooltip')).toHaveProperty('textContent', 'Layers');
  // Quiet focus ends when it leaves, so a later keyboard focus shows.
  closeBy('tap');
  expect(layersButton.hasAttribute(QUIET_FOCUS)).toBe(true);
  act(() => layersButton.blur());
  expect(layersButton.hasAttribute(QUIET_FOCUS)).toBe(false);
});

it('sizes Layers to its rows: 360 wide on a desktop, a steady full-height sheet on a phone', async () => {
  const { unmount } = await renderSignedIn();
  openLayers();
  const popover = document.querySelector(slot('layers'))!;
  expect(popover.getAttribute('class')).toContain(LAYERS_POPOVER);
  expect(LAYERS_POPOVER).toContain('w-[min(var(--container-panel),');
  expect(LAYERS_POPOVER).toContain('75dvh');
  unmount();
  matchMediaOnly(COMPACT_MEDIA);
  await renderSignedIn();
  openLayers();
  const sheet = document.querySelector<HTMLElement>(`dialog${slot('layers')}`)!;
  // One height whatever page it shows, so Info and Back never move it.
  expect(sheet.getAttribute('class')).toContain(LAYERS_SHEET);
  fireEvent.click(screen.getByRole('button', { name: layerInfoLabel(OVERLAY_LAYERS.water) }));
  expect(sheet.getAttribute('class')).toContain(LAYERS_SHEET);
  // The title and Close stay put while the rows scroll: Close outside the scrolling body.
  const header = sheet.querySelector('[data-slot="sheet-header"]')!;
  expect(header.getAttribute('class')).toContain('sticky');
  const close = within(sheet).getByRole('button', { name: 'Close' });
  expect(close.parentElement).toBe(sheet);
});
