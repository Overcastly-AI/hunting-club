// My club's Layers (docs/DESIGN.md "Map chrome"): the shared catalog's groups and rows, its
// switches, opacity steps and Info, and the choices this browser keeps. How it opens, closes,
// focuses and sizes: mapLayersSheet.test.tsx.
import { THEME_ATTRIBUTE } from '@huntclub/design';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  APP_ONLY_NOTE,
  BACK_TO_LAYERS,
  CLUB_MAP_LAYER_CHOICES,
  MAP_DATA_WORDS,
  MAP_STYLES,
  OVERLAY_LAYERS,
  RESET_LAYERS,
  creditLine,
  layerInfoLabel,
  layerInfoLines,
  layerPicker,
  mapCredits,
  parseLayerChoices,
} from '@huntclub/shared';
import { storedLayerChoices } from '../map/basemap';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { slot } from '../map/slots';
import { LAYERS_STORAGE_KEY, LEGACY_BASEMAP_KEY } from '../map/storedMapStyle';
import { renderSignedIn } from '../testing/app';
import { liveGround } from '../testing/fakeGround';
import { basemapRadios, layersPanel, openLayers, plan } from '../testing/mapChrome';
import { ground, stubPointerEvents } from '../testing/mapPointer';

stubPointerEvents();

it('opens Layers beside the stack with the catalog: basemaps, groups, rows, Fit property', async () => {
  await renderSignedIn();
  openLayers();
  const panel = layersPanel();
  const layers = within(panel);
  // A popover beside the stack (on an upright phone, a short sheet), named by its slot.
  expect(panel.closest(slot('layers'))).toBeTruthy();
  // Every style by name (the shared MAP_STYLES): Night Scout and Red light too.
  expect(basemapRadios(panel).map((r) => r.getAttribute('aria-label'))).toEqual(
    MAP_STYLES.map((style) => style.label),
  );
  expect(MAP_STYLES.map((style) => style.label)).toEqual(
    expect.arrayContaining(['Night Scout', 'Red light']),
  );
  // The same groups and rows as the app (the shared picker), opening on the club map's
  // defaults: Hybrid, with its places and boundaries.
  const model = layerPicker(CLUB_MAP_LAYER_CHOICES, { surface: 'web' });
  const rows = model.groups.flatMap((g) => g.rows.map((r) => r.layer));
  expect(layers.getAllByRole('heading').map((h) => h.textContent)).toEqual(
    model.groups.map((g) => g.label),
  );
  expect(layers.getAllByRole('switch').map((r) => r.getAttribute('aria-label'))).toEqual(
    rows.map((layer) => layer.label),
  );
  expect(rows.map((layer) => layer.id)).toContain('labels');
  // What the web cannot draw is greyed and says so, never hidden.
  for (const name of ['Wind and your scent', 'Hunters checked in']) {
    const toggle = layers.getByRole('switch', { name });
    expect(toggle).toHaveProperty('disabled', true);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(document.getElementById(toggle.getAttribute('aria-describedby')!)!.textContent).toBe(
      APP_ONLY_NOTE,
    );
  }
  expect(
    layers.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent),
  ).toEqual([...rows.map(layerInfoLabel), MAP_DATA_WORDS.show]);
  expect(layers.queryByRole('link')).toBeNull();
  expect(panel.textContent).not.toMatch(/Map pack|property line/);
  expect(panel.textContent).toContain(
    `Map data: ${creditLine(mapCredits(CLUB_MAP_LAYER_CHOICES))}`,
  );
  const stands = ground;
  expect(stands().querySelectorAll(slot('stand'))).toHaveLength(3);
  fireEvent.click(layers.getByRole('switch', { name: 'Stands' }));
  expect(stands().querySelectorAll(slot('stand'))).toHaveLength(0);
  fireEvent.click(layers.getByRole('switch', { name: 'Club zones' }));
  expect(ground().querySelectorAll(slot('zone'))).toHaveLength(0);
});

it('turns a layer on from its whole row, keeps it in Recent, and Reset puts the defaults back', async () => {
  localStorage.removeItem(LAYERS_STORAGE_KEY);
  await renderSignedIn();
  openLayers();
  const layers = within(layersPanel());
  const zones = () => layers.getByRole('switch', { name: 'Club zones' });
  fireEvent.click(zones());
  expect(zones().getAttribute('aria-checked')).toBe('false');
  // The row's words are the switch's label: a tap there toggles it too.
  fireEvent.click(layers.getByText(OVERLAY_LAYERS.areas.sourceLine));
  expect(zones().getAttribute('aria-checked')).toBe('true');
  const chip = layers.getByRole('button', { name: 'Recent: Club zones' });
  expect(chip.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(layers.getByRole('radio', { name: 'Topo' }));
  fireEvent.click(layers.getByRole('button', { name: RESET_LAYERS }));
  // The club map's defaults: Hybrid.
  expect(layers.getByRole<HTMLInputElement>('radio', { name: 'Hybrid' }).checked).toBe(true);
  // Recent is history: it stays.
  expect(layers.getByRole('button', { name: 'Recent: Club zones' })).toBeTruthy();
  localStorage.removeItem(LAYERS_STORAGE_KEY);
});

it('fades the zones in three steps while they are on', async () => {
  localStorage.removeItem(LAYERS_STORAGE_KEY);
  await renderSignedIn();
  openLayers();
  const group = layersPanel();
  const layers = within(group);
  // One choice of three, not tabs: no tab names a panel that is not there (axe
  // aria-valid-attr-value, critical, in scripts/shoot.ts before).
  const steps = layers.getByRole('radiogroup', { name: 'Club zones opacity' });
  const zoneSteps = () => layers.queryByRole('radiogroup', { name: 'Club zones opacity' });
  expect(layers.queryByRole('tab')).toBeNull();
  expect(
    within(steps)
      .getAllByRole('radio')
      .map((t) => t.textContent),
  ).toEqual(['Low', 'Medium', 'Full']);
  expect(within(steps).getByRole('radio', { checked: true }).textContent).toBe('Full');
  expect(await axeViolations(group)).toEqual([]);
  // MapLibre's dashed edge of the zones (clubLayers.ts): whole, then at Medium's opacity.
  const dashes = () =>
    liveGround()!.style.layers.find((l) => l.id === `${CLUB_LAYER_IDS.zones}-dashes`)!;
  expect(dashes().paint!['line-opacity']).toBeUndefined();
  fireEvent.click(within(steps).getByRole('radio', { name: 'Medium' }));
  expect(dashes().paint!['line-opacity']).toBe(0.65);
  expect(within(steps).getByRole('radio', { checked: true }).textContent).toBe('Medium');
  fireEvent.click(layers.getByRole('switch', { name: 'Club zones' }));
  expect(zoneSteps()).toBeNull();
  localStorage.removeItem(LAYERS_STORAGE_KEY);
});

it("opens a layer's Info with the catalog's words, and Back returns to its row", async () => {
  await renderSignedIn();
  openLayers();
  const label = layerInfoLabel(OVERLAY_LAYERS.hunters);
  fireEvent.click(screen.getByRole('button', { name: label }));
  const info = screen.getByRole('group', { name: label });
  for (const line of layerInfoLines(OVERLAY_LAYERS.hunters)) {
    expect(within(info).getByText(line.text)).toBeTruthy();
  }
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('button', { name: BACK_TO_LAYERS })),
  );
  fireEvent.click(screen.getByRole('button', { name: BACK_TO_LAYERS }));
  expect(screen.getByRole('group', { name: 'Map layers' })).toBeTruthy();
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('button', { name: label })),
  );
});

describe("this browser's layer choices", () => {
  it('remembers the layer choices in this browser across reloads', async () => {
    localStorage.removeItem(LAYERS_STORAGE_KEY);
    const { unmount } = await renderSignedIn();
    openLayers();
    fireEvent.click(screen.getByRole('radio', { name: 'Topo' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Stands' }));
    const stored = parseLayerChoices(JSON.parse(localStorage.getItem(LAYERS_STORAGE_KEY)!));
    expect([stored.basemap, stored.on.stands]).toEqual(['topo', false]);
    unmount();
    // By day, so Topo is Hunt Topo's light paper.
    document.documentElement.setAttribute(THEME_ATTRIBUTE, 'light');
    await renderSignedIn();
    openLayers();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Topo' }).checked).toBe(true);
    expect(screen.getByRole('switch', { name: 'Stands' }).getAttribute('aria-checked')).toBe(
      'false',
    );
    // Topo's light paper: the zones' halo is drawn whole.
    expect(plan().hasAttribute('data-light')).toBe(true);
    document.documentElement.removeAttribute(THEME_ATTRIBUTE);
    localStorage.removeItem(LAYERS_STORAGE_KEY);
    // Storage that throws (private mode) falls back to the club map's defaults.
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(storedLayerChoices()).toEqual(CLUB_MAP_LAYER_CHOICES);
  });

  it('moves the basemap kept before hcm-layers into it', async () => {
    localStorage.removeItem(LAYERS_STORAGE_KEY);
    localStorage.setItem(LEGACY_BASEMAP_KEY, 'topo');
    await renderSignedIn();
    expect(localStorage.getItem(LEGACY_BASEMAP_KEY)).toBeNull();
    expect(parseLayerChoices(JSON.parse(localStorage.getItem(LAYERS_STORAGE_KEY)!)).basemap).toBe(
      'topo',
    );
    openLayers();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Topo' }).checked).toBe(true);
    localStorage.removeItem(LAYERS_STORAGE_KEY);
  });
});
