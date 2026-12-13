// My club's map chrome (docs/DESIGN.md "Map chrome"): the top pill, the icon stack and its
// Layers popover, auto-hide, the bottom sheet and the desktop panel. Coverage itself is measured
// on real layout by scripts/shoot.ts; jsdom lays nothing out.
import {
  COMPACT_MEDIA,
  mapChrome,
  mapPictures,
  mapStyleCss,
  MAP_STYLE_ATTRIBUTE,
  MAP_STYLE_PICTURE_VARIABLES,
  MIN_TEXT_CONTRAST,
  MIN_UI_CONTRAST,
  contrastRatio,
  surfaceTheme,
  themes,
  uiThemeCss,
  uiStylesCss,
  stylePictures,
  type BasemapStyleId,
  SHEET_TOGGLE,
  sheetPeek,
  SHORT_MEDIA,
  sizes,
  footerLineWidth,
  THEME_ATTRIBUTE,
  webControlSize,
  FOOTER_ROW,
  PHONE_VIEWPORTS,
  sheetLayout,
} from '@huntclub/design';
import { QUIET_FOCUS, SHOWN_FOCUS } from '@huntclub/ui/lib/focus';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { matchMediaOnly } from '@huntclub/ui/testing/media';
import { globalCssFor } from '../theme/global';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  APP_LABELS,
  APP_ONLY_NOTE,
  BASEMAPS,
  BASEMAP_LAYER_IDS,
  BASEMAP_LAYERS,
  basemapThumbName,
  chooseBasemap,
  CLUB_MAP_LAYER_CHOICES,
  DEFAULT_LAYER_CHOICES,
  layerAttribution,
  layerInfoLabel,
  mapAttribution,
  MAP_DATA_WORDS,
  MAP_LAYER_GROUP_LABELS,
  layerInfoLines,
  layerPicker,
  OVERLAY_LAYERS,
  parseLayerChoices,
  SEARCH_CONTROL,
  PLACE_SEARCH_WORDS,
  creditLine,
  creditWords,
  CREDIT_WORDS,
  mapCredits,
  MAP_STYLES,
  chooseMapStyle,
  mapStyleIdOf,
  mapTheme,
  propertyLabel,
  switchOverlay,
} from '@huntclub/shared';
import {
  colorsIn,
  floatingContrast,
  isNearWhite,
  offRedLight,
  footerContrast,
  footerMatchesStyle,
  wordMatchesStyle,
  type FooterColors,
} from '@huntclub/design/testing';
import { haloText } from '../map/classes';
import { storedLayerChoices } from '../map/basemap';
import { LAYERS_STORAGE_KEY, LEGACY_BASEMAP_KEY } from '../map/storedMapStyle';
import { SAMPLE_CLUB_ACRES, sampleData } from '../testing/fakeClubApi';
import { renderSignedIn } from '../testing/app';
import { atTime } from '../testing/clock';
import {
  ADD_MENU,
  addToMap,
  ground,
  openAddMenu,
  openPropertyEditor,
  translateOf,
  stubPointerEvents,
} from '../testing/mapPointer';
import { BACK_TO_LAYERS } from '../map/LayerPages';
import { BASEMAP_FOCUS } from '../map/BasemapPicker';
import { RESET_LAYERS } from '../map/LayersPanel';
import { DRAW_PADDING } from '../map/clubMapLayout';
import { LAYERS_POPOVER, LAYERS_SHEET } from '../map/MapControls';
import { PLACES_MENU_LABEL } from '../club/myClubCopy';
import { ADMIN_NAV_LABEL, TAB_BAR_LABEL } from '../shell/shellNav';
import { slot } from '../map/slots';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { propertyLineLayers } from '@huntclub/shared/clubLayers';
import { groundLoaded, liveGround } from '../testing/fakeGround';
import { creditOf, shownCredit } from '../testing/credit';

stubPointerEvents();

/** Layers' basemap radios (each overlay's opacity steps are radios too). */
const basemapRadios = (panel: HTMLElement) =>
  within(within(panel).getByRole('group', { name: MAP_LAYER_GROUP_LABELS.basemap })).getAllByRole(
    'radio',
  );

/** Every element laid out at a phone's map size (the map between the top bar and the tab bar). */
const phone = () =>
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 390,
    height: 724,
    left: 0,
    top: 0,
  } as DOMRect);

/** A phone on its side: only SHORT_MEDIA matches (not the desktop query). */
const onItsSide = () =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === SHORT_MEDIA,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );

const sheet = () => screen.getByRole('region', { name: 'Club panel' });
const detentOf = () => sheet().getAttribute('data-detent');
const plan = () => ground().closest(slot('map'))!;

/** On a desktop (from the desktop breakpoint): the side panel, not the sheet. */
/** The footer's colours `mapStyleCss` declares under a map box drawing `style`. */
function stylePictureVariables(style: BasemapStyleId): FooterColors & { quiet: string } {
  const rule = mapStyleCss()
    .split('\n')
    .find((line) => line.startsWith(`[${MAP_STYLE_ATTRIBUTE}="${style}"]`))!;
  const value = (name: string) => new RegExp(`${name}: ([^;]+);`).exec(rule)![1]!;
  const { text, halo, quiet, backing } = MAP_STYLE_PICTURE_VARIABLES;
  return {
    text: value(text),
    halo: value(halo),
    quiet: value(quiet),
    backing: value(backing),
  };
}

const desktop = () =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })),
  );

// At the sample property sunset on 2026-11-30 is 4:35 PM (22:35:55 UTC), and with the club's
// 30-minute grace a hunter is overdue at 5:05 PM.
/** Midday at the sample property: hours before the overdue time pins the chrome. */
const MIDDAY = '2026-11-30T18:00:00Z';
/** 4:39 PM at the sample property: inside the half hour before overdue, the chrome is pinned. */
const NEAR_OVERDUE = '2026-11-30T22:39:00Z';

describe('the top pill', () => {
  it.each([
    [
      'counts down in the last three hours before sunset',
      '2026-11-30T20:36:00Z',
      'Sunset in 2h',
      'Sunset in 2 hours',
    ],
    ['gives the sunset time before that', MIDDAY, 'Sunset 4:35 PM', 'Sunset 4:35 PM'],
  ])('%s: "%s" shows "%s"', async (_, iso, short, spoken) => {
    atTime(iso);
    await renderSignedIn();
    const next = plan().querySelector(slot('pillNext'))!;
    expect(next.querySelector('[aria-hidden="true"]')?.textContent ?? next.textContent).toBe(short);
    expect(next.querySelector('.sr-only')?.textContent ?? next.textContent).toBe(spoken);
  });

  it('shows only the next time (the app bar names the club) and drops the conditions card', async () => {
    atTime('2026-11-30T20:36:00Z');
    await renderSignedIn();
    // The club's name is the page's heading for screen readers, not on the pill.
    const heading = screen.getByRole('heading', { level: 1, name: 'Oak Ridge Hunt Club' });
    expect(heading.classList.contains('sr-only')).toBe(true);
    const pill = plan().querySelector(slot('pill'))!;
    expect(pill.textContent).not.toContain('Oak Ridge Hunt Club');
    expect(pill.textContent).not.toMatch(/shooting|first light|last light/i);
    // The pill is the card's trigger itself.
    const toggle = screen.getByRole('button', { name: /^Today at the property, / });
    expect(toggle).toBe(pill);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const card = document.querySelector(slot('conditions')) as HTMLElement;
    expect(within(card).getByRole('list', { name: 'Conditions today' })).toBeTruthy();
    // Esc closes it and gives focus back.
    fireEvent.keyDown(toggle, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await waitFor(() => expect(document.activeElement).toBe(toggle));
  });
});

describe('the icon stack', () => {
  it('is icon buttons with names: Layers, Search, the split zoom, Fit property and Find me', async () => {
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition: vi.fn() } });
    await renderSignedIn();
    const stack = within(screen.getByRole('group', { name: 'Map controls' }));
    const names = ['Layers', SEARCH_CONTROL, 'Zoom in', 'Zoom out', APP_LABELS.fitProperty];
    for (const name of [...names, 'Find me']) {
      const button = stack.getByRole('button', { name });
      expect(button.getAttribute('aria-label')).toBe(name);
      expect(button.textContent).toBe('');
    }
    // No labelled tray and no basemap buttons on the map itself.
    expect(stack.queryByRole('radio')).toBeNull();
  });

  // UI review 2026-12-08: Find me moved the map but showed no position.
  it('Find me drops your dot where you are, in a ring as wide as the fix may be off', async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    await renderSignedIn();
    expect(document.querySelector(slot('you'))).toBeNull();
    const findMe = () =>
      within(screen.getByRole('group', { name: 'Map controls' })).getByRole('button', {
        name: 'Find me',
      });
    const fix = (accuracy: number) =>
      act(() => {
        getCurrentPosition.mock.calls.at(-1)![0]({
          coords: { longitude: -89.99, latitude: 40.0, accuracy },
        });
      });
    const ring = () => Number(document.querySelector(slot('youAccuracy'))!.getAttribute('r'));
    fireEvent.click(findMe());
    fix(30);
    const you = await waitFor(() => document.querySelector(slot('you'))!);
    expect(you.getAttribute('data-accuracy')).toBe('30');
    // Tokens only: the orange dot in the picture's white ring (apart from orange contours: UI
    // review 2026-12-09), the accuracy ring in the same orange, its edge over a casing in the
    // dot's ring colour, wider than the edge, so it reads over the contours (second pass).
    const { accuracy } = mapChrome.markers.you;
    const accuracyRing = you.querySelector(`${slot('youAccuracy')}`)!;
    expect(accuracyRing.getAttribute('class')).toMatch(/fill-primary stroke-primary/);
    expect(accuracyRing.getAttribute('stroke-width')).toBe(String(accuracy.width));
    const casing = you.querySelector(`${slot('youAccuracyCasing')}`)!;
    expect(casing.getAttribute('stroke')).toBe(mapPictures.dark.youRing);
    expect(casing.getAttribute('r')).toBe(accuracyRing.getAttribute('r'));
    expect(accuracy.casing).toBeGreaterThan(accuracy.width + 1);
    expect(accuracy.edge).toBe(1);
    expect(you.querySelector(slot('youDot'))!.getAttribute('stroke')).toBe(
      mapPictures.dark.youRing,
    );
    expect(mapPictures.dark.youRing).toBe('#FFFFFF');
    const near = ring();
    fireEvent.click(findMe());
    fix(300);
    await waitFor(() => expect(ring()).toBeGreaterThan(near));
    // A sharp fix still shows its ring round the dot's halo.
    const { dot, halo } = mapChrome.markers.you;
    fireEvent.click(findMe());
    fix(0.1);
    await waitFor(() => expect(ring()).toBe(dot / 2 + halo));
  });

  // UI Director's re-review 2026-12-06: Fit property measured 36 and 40 px wide.
  it('draws every cell a full 48 px square, Fit property named by its tooltip like the rest', async () => {
    await renderSignedIn();
    expect(mapChrome.iconGroup.cell).toBe(sizes.minTapTarget);
    const stack = within(screen.getByRole('group', { name: 'Map controls' }));
    for (const button of stack.getAllByRole('button'))
      expect(button.getAttribute('class')!.split(' ')).toContain('size-(--map-chrome-icon-cell)');
    const fit = stack.getByRole('button', { name: APP_LABELS.fitProperty });
    fireEvent.keyDown(document.body, { key: 'Tab' });
    act(() => fit.focus());
    expect((await screen.findByRole('tooltip')).textContent).toBe(APP_LABELS.fitProperty);
  });

  it("draws the club's zones and property line in the chosen style's theme, not the page's", async () => {
    localStorage.setItem(
      LAYERS_STORAGE_KEY,
      JSON.stringify(chooseMapStyle(DEFAULT_LAYER_CHOICES, 'redLight')),
    );
    try {
      await renderSignedIn();
      const { style } = await groundLoaded();
      const line = style.layers.filter((l) => l.id.startsWith(CLUB_LAYER_IDS.line));
      expect(line.length).toBeGreaterThan(0);
      expect(line.map((l) => l.paint!['line-color'])).toEqual(
        propertyLineLayers(CLUB_LAYER_IDS.line, mapPictures.red.line).map(
          (l) => l.paint!['line-color'],
        ),
      );
      expect(mapPictures.red.line).not.toEqual(mapPictures.dark.line);
    } finally {
      localStorage.removeItem(LAYERS_STORAGE_KEY);
    }
  });

  it('opens Layers beside the stack with the catalog: basemaps, groups, rows, Fit property', async () => {
    await renderSignedIn();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const panel = screen.getByRole('group', { name: 'Map layers' });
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
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const layers = within(screen.getByRole('group', { name: 'Map layers' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const group = screen.getByRole('group', { name: 'Map layers' });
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
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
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

  it("shows each basemap's style drawn in the map's theme, bundled so it shows offline", async () => {
    const thumbs = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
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
    document.documentElement.setAttribute(THEME_ATTRIBUTE, 'light');
    try {
      await renderSignedIn();
      const light = await thumbs();
      // By day Topo is Hunt Topo's paper; Hybrid and Aerial are the same picture in both.
      expect(light[BASEMAP_LAYER_IDS.indexOf('topo')]).toContain('topo-topo.jpg');
      expect(light[BASEMAP_LAYER_IDS.indexOf('hybrid')]).toBe(
        dark[BASEMAP_LAYER_IDS.indexOf('hybrid')],
      );
      // Night Scout and Red light show their own paper whatever the page's theme.
      const thumbOf = (name: string) =>
        screen
          .getByRole('radio', { name })
          .parentElement!.querySelector(`${slot('basemapThumb')} img`)!
          .getAttribute('src')!;
      expect(thumbOf('Night Scout')).toContain('topo-nightScout.jpg');
      expect(thumbOf('Red light')).toContain('topo-redLight.jpg');
    } finally {
      document.documentElement.removeAttribute(THEME_ATTRIBUTE);
    }
  });

  // UAT 2026-12-04: on an iPhone the sheet opened with focus on Topo, its focus ring the same
  // orange as the chosen Aerial's ring, so both looked picked.
  it.each([
    ['the sheet on an upright phone', () => matchMediaOnly(COMPACT_MEDIA)],
    ['the popover on a desktop', desktop],
  ])(
    'opens Layers (%s) with focus on the chosen basemap, ringed apart from it',
    async (_, size) => {
      localStorage.setItem(
        LAYERS_STORAGE_KEY,
        JSON.stringify(chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial')),
      );
      size();
      await renderSignedIn();
      fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
      const panel = screen.getByRole('group', { name: 'Map layers' });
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
    },
  );

  it('closes Layers on a tap on the map and on Esc', async () => {
    await renderSignedIn();
    const open = () => fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const isOpen = () => screen.queryByRole('group', { name: 'Map layers' }) !== null;
    open();
    expect(isOpen()).toBe(true);
    fireEvent.pointerDown(ground(), { clientX: 300, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(ground(), { clientX: 300, clientY: 300, pointerId: 1 });
    expect(isOpen()).toBe(false);
    open();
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
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const popover = document.querySelector(slot('layers'))!;
    expect(popover.getAttribute('class')).toContain(LAYERS_POPOVER);
    expect(LAYERS_POPOVER).toContain('w-[min(var(--container-panel),');
    expect(LAYERS_POPOVER).toContain('75dvh');
    unmount();
    matchMediaOnly(COMPACT_MEDIA);
    await renderSignedIn();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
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

  it('keeps Map data to one line until asked, with no signal badges on the web', async () => {
    const hybrid = chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid');
    localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(hybrid));
    await renderSignedIn();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    localStorage.removeItem(LAYERS_STORAGE_KEY);
    const panel = screen.getByRole('group', { name: 'Map layers' });
    const data = panel.querySelector<HTMLElement>(slot('mapData'))!;
    expect(data.textContent).toContain(`Map data: ${creditLine(mapCredits(hybrid))}`);
    const full = within(data).getByText(layerAttribution(hybrid));
    expect(full.hidden).toBe(true);
    const show = within(data).getByRole('button', { name: MAP_DATA_WORDS.show });
    expect(show.getAttribute('class')).toContain('h-12');
    fireEvent.click(show);
    expect(full.hidden).toBe(false);
    expect(
      within(data).getByRole('button', { name: MAP_DATA_WORDS.hide }).getAttribute('aria-expanded'),
    ).toBe('true');
    // The web is online by nature: no Offline or Needs signal chip anywhere (UI Director,
    // 2026-12-06: a yellow chip on every row read as an error).
    expect(panel.querySelector('[data-slot="badge"]')).toBeNull();
    expect(panel.textContent).not.toMatch(/Needs signal|Offline/);
  });

  it('credits every source drawn on the map, the pack once, every part under Map data', async () => {
    // Hunt Topo, with the club's Topo pack drawn under it (the sample club's ready pack).
    const topo = chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo');
    localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(topo));
    try {
      await renderSignedIn();
      // The whole credit where the map has room (the short one where not: the next test).
      await waitFor(() => expect(shownCredit()).toEqual(creditOf(topo, BASEMAPS.topo, 'full')));
      expect(shownCredit()!.text).toBe(
        'OpenFreeMap © OpenMapTiles © OpenStreetMap, Tilezen, USGS The National Map',
      );
      // One tap away (Layers), Map data credits the pack too, in full.
      fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
      const data = document.querySelector<HTMLElement>(slot('mapData'))!;
      expect(data.textContent).toContain(
        `Map data: ${creditLine(mapCredits(topo, { pack: BASEMAPS.topo }))}`,
      );
      const full = mapAttribution(topo, BASEMAPS.topo);
      expect(full).toContain(BASEMAPS.topo.attribution);
      expect(within(data).getByText(full).hidden).toBe(true);
    } finally {
      localStorage.removeItem(LAYERS_STORAGE_KEY);
    }
  });

  it("measures the footer's own words: the short credit where the whole one does not fit, else the info button", async () => {
    desktop();
    /** The footer's words drawn `px` a character wide. */
    const drawnAt = (px: number) =>
      Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
        configurable: true,
        value(this: SVGElement) {
          return (this.textContent ?? '').length * px;
        },
      });
    try {
      drawnAt(12);
      const { unmount } = await renderSignedIn();
      await waitFor(() =>
        expect(shownCredit(document)).toEqual(creditOf(CLUB_MAP_LAYER_CHOICES, null, 'short')),
      );
      unmount();
      // Too wide even for the short credit on its one line: "©" and an info button listing every credit.
      drawnAt(200);
      await renderSignedIn();
      const info = await screen.findByRole('button', { name: CREDIT_WORDS.button });
      expect(info.closest(slot('credit'))!.getAttribute('data-credit')).toBe('collapsed');
      expect(info.textContent).toContain(CREDIT_WORDS.mark);
      fireEvent.click(info);
      for (const words of creditWords(mapCredits(CLUB_MAP_LAYER_CHOICES), 'full'))
        expect(screen.getByText(words)).toBeTruthy();
    } finally {
      delete (SVGElement.prototype as { getComputedTextLength?: unknown }).getComputedTextLength;
      vi.unstubAllGlobals();
    }
  });

  it('backs the scale bar and its length on the map backing, the credit 8 px clear of it', async () => {
    desktop();
    Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
      configurable: true,
      value(this: SVGElement) {
        return (this.textContent ?? '').length * 7;
      },
    });
    try {
      await renderSignedIn();
      const { pad, radius } = mapChrome.scale.backing;
      const backing = await waitFor(() => document.querySelector(slot('scaleBacking'))!);
      // The map style's picture (`--map-style-backing`), never a raw colour, on a small radius.
      expect(backing.getAttribute('class')).toBe('fill-(--map-style-backing)');
      expect(backing.getAttribute('fill')).toBeNull();
      expect(Number(backing.getAttribute('rx'))).toBe(radius);
      expect(Number(backing.getAttribute('x'))).toBe(-pad);
      const footer = document.querySelector(slot('footer'))!;
      const [label, credit] = [...footer.querySelectorAll('text')];
      // Round the bar and its length, `pad` px past the length's end.
      const labelEnd = Number(label!.getAttribute('x')) + label!.textContent.length * 7;
      const right = -pad + Number(backing.getAttribute('width'));
      expect(right).toBe(labelEnd + pad);
      // The credit starts `footer.gap` (8 px) past the backing.
      expect(Number(credit!.getAttribute('x')) - right).toBe(mapChrome.footer.gap);
      expect(mapChrome.footer.gap).toBeGreaterThanOrEqual(8);
    } finally {
      delete (SVGElement.prototype as { getComputedTextLength?: unknown }).getComputedTextLength;
    }
  });

  // UI Director's review of #367 (2026-12-11): in the daylight theme the footer drew Night Scout's
  // and Red light's scale on the theme's light plate with white halos. Every style, in both page
  // themes: the footer takes the style's picture, dark on a dark style, light on Topo's paper.
  describe.each(['dark', 'light'] as const)('in the %s page theme', (pageTheme) => {
    it.each(MAP_STYLES.map((entry) => [entry.label, entry] as const))(
      "draws the footer and every name on %s in that style's picture, 4.5:1 or better",
      async (_label, entry) => {
        const choices = chooseMapStyle(DEFAULT_LAYER_CHOICES, entry.id);
        localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(choices));
        document.documentElement.setAttribute(THEME_ATTRIBUTE, pageTheme);
        try {
          await renderSignedIn();
          const backing = await waitFor(() => document.querySelector(slot('scaleBacking'))!);
          const style = backing.closest(slot('map'))!.getAttribute(MAP_STYLE_ATTRIBUTE)!;
          expect(style).toBe(mapStyleIdOf(choices, pageTheme));
          // The bar, its length and the credit draw in the style's picture, never the theme's.
          const footer = document.querySelector(slot('footer'))!;
          expect(backing.getAttribute('class')).toBe('fill-(--map-style-backing)');
          const [halo, bar] = [...footer.querySelectorAll('path')];
          expect(halo!.getAttribute('class')).toContain('stroke-(--map-style-halo)');
          expect(bar!.getAttribute('class')).toContain('stroke-(--map-style-text)');
          for (const text of footer.querySelectorAll('text:not([visibility])'))
            for (const name of haloText.split(' '))
              expect(text.getAttribute('class')!.split(' ')).toContain(name);
          expect(footer.innerHTML).not.toMatch(/map-halo|foreground|map-backing/);
          // What those variables are under the box's style (design css.ts `mapStyleCss`).
          const drawn = stylePictureVariables(style as BasemapStyleId);
          const picture = stylePictures[style as BasemapStyleId];
          expect(drawn).toEqual({
            text: picture.text,
            halo: picture.halo,
            quiet: picture.quiet,
            backing: picture.backing,
          });
          expect(contrastRatio(picture.quiet, picture.halo)).toBeGreaterThanOrEqual(
            MIN_TEXT_CONTRAST,
          );
          expect(footerMatchesStyle(drawn, style as BasemapStyleId)).toBe(true);
          expect(footerContrast(drawn, style as BasemapStyleId)).toBeGreaterThanOrEqual(
            MIN_TEXT_CONTRAST,
          );
          // Every word on the map (stand, zone and property names) is the same ink on the same
          // halo (UI Director, 2026-12-11: stand names in Red light by day kept a white halo).
          const box = backing.closest(slot('map'))!;
          const names = [...box.querySelectorAll(`${slot('standLabel')}, ${slot('zoneLabel')}`)];
          expect(names.length).toBeGreaterThan(0);
          for (const name of names) {
            const classes = name.getAttribute('class')!.split(' ');
            // A closed stand's name is the style's quieter ink, on the same halo.
            const closed = !!name.closest('[data-closed]');
            for (const part of haloText.split(' '))
              expect(classes).toContain(
                closed && part.startsWith('fill-') ? 'fill-(--map-style-quiet)' : part,
              );
          }
          expect(box.querySelector('[class*="map-halo"]')).toBeNull();
          expect(wordMatchesStyle(drawn, style as BasemapStyleId)).toBe(true);
          expect(contrastRatio(drawn.text, drawn.halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          // The stands' plates and icons on the ground take the style's theme, which the page's
          // stylesheet declares (red light's too, though never a page theme on the web).
          const theme = mapTheme(choices.styleTheme, pageTheme);
          expect(box.querySelector(slot('ground'))!.getAttribute(THEME_ATTRIBUTE)).toBe(theme);
          expect(uiThemeCss()).toContain(`[${THEME_ATTRIBUTE}="${theme}"] {`);
        } finally {
          localStorage.removeItem(LAYERS_STORAGE_KEY);
          document.documentElement.removeAttribute(THEME_ATTRIBUTE);
        }
      },
    );
  });

  it('remembers the layer choices in this browser across reloads', async () => {
    localStorage.removeItem(LAYERS_STORAGE_KEY);
    const { unmount } = await renderSignedIn();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Topo' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Stands' }));
    const stored = parseLayerChoices(JSON.parse(localStorage.getItem(LAYERS_STORAGE_KEY)!));
    expect([stored.basemap, stored.on.stands]).toEqual(['topo', false]);
    unmount();
    // By day, so Topo is Hunt Topo's light paper.
    document.documentElement.setAttribute(THEME_ATTRIBUTE, 'light');
    await renderSignedIn();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Topo' }).checked).toBe(true);
    localStorage.removeItem(LAYERS_STORAGE_KEY);
  });
});

describe('auto-hide', () => {
  afterEach(() => vi.useRealTimers());

  // Each test fixes the clock (the chrome is pinned near the overdue time, so the wall clock
  // would decide the result) and, once rendered, drives the idle timer with fake timers.
  it('brings the chrome back 1.5 s after the last move, however long the map kept moving', async () => {
    atTime(MIDDAY);
    await renderSignedIn();
    vi.useFakeTimers();
    const { idleMs } = mapChrome.autoHide;
    // A pan, a wheel zoom and another pan, each before the chrome came back.
    fireEvent.keyDown(ground(), { key: 'ArrowLeft' });
    act(() => {
      vi.advanceTimersByTime(idleMs - 200);
    });
    fireEvent.wheel(ground(), { deltaY: -100, clientX: 100, clientY: 100 });
    act(() => {
      vi.advanceTimersByTime(idleMs - 200);
    });
    fireEvent.keyDown(ground(), { key: 'ArrowUp' });
    expect(plan().hasAttribute('data-moving')).toBe(true);
    // Nothing but time since the last move: not back a millisecond early, back right on time.
    act(() => {
      vi.advanceTimersByTime(idleMs - 1);
    });
    expect(plan().hasAttribute('data-moving')).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(plan().hasAttribute('data-moving')).toBe(false);
  });

  it('fades the chrome while the map moves and brings it back after 1.5 s still, or on a tap', async () => {
    atTime(MIDDAY);
    await renderSignedIn();
    vi.useFakeTimers();
    fireEvent.keyDown(ground(), { key: 'ArrowLeft' });
    expect(plan().hasAttribute('data-moving')).toBe(true);
    // The pill, the stack and the footer line fade; the sheet is outside the map and never does.
    for (const piece of [slot('pill'), slot('controls'), slot('footer')])
      expect(
        plan().querySelector(piece)!.classList.contains('group-data-[moving]/map:opacity-0'),
      ).toBe(true);
    expect(sheet().closest(slot('map'))).toBeNull();
    act(() => {
      vi.advanceTimersByTime(mapChrome.autoHide.idleMs - 1);
    });
    expect(plan().hasAttribute('data-moving')).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(plan().hasAttribute('data-moving')).toBe(false);
    // A tap brings it back at once.
    fireEvent.keyDown(ground(), { key: '+' });
    expect(plan().hasAttribute('data-moving')).toBe(true);
    fireEvent.pointerDown(ground(), { clientX: 50, clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(ground(), { clientX: 50, clientY: 50, pointerId: 1 });
    expect(plan().hasAttribute('data-moving')).toBe(false);
  });

  it('keeps the chrome up in the half hour before a hunter is overdue', async () => {
    atTime(NEAR_OVERDUE);
    await renderSignedIn();
    vi.useFakeTimers();
    fireEvent.keyDown(ground(), { key: 'ArrowLeft' });
    expect(plan().hasAttribute('data-moving')).toBe(false);
  });
});

describe('the bottom sheet (phones and tablets)', () => {
  it('peeks with what the admin acts on, and a Needs you chip that opens the list', async () => {
    phone();
    // Sunset at the sample property is 4:35 PM; the club's grace is 30 minutes.
    atTime('2026-11-30T20:36:00Z');
    await renderSignedIn();
    const handle = within(sheet().querySelector(slot('sheetHandle')) as HTMLElement);
    await waitFor(() => expect(handle.getByRole('button', { name: /needs? you$/ })).toBeTruthy());
    expect(handle.getByText('Overdue at 5:05 PM')).toBeTruthy();
    // The stand and zone counts are in the body, not the peek.
    expect(handle.queryByText(/stands/)).toBeNull();
    expect(within(sheet()).getByText(`${SAMPLE_CLUB_ACRES}, 3 stands, 2 zones`)).toBeTruthy();
    const chip = handle.getByRole('button', { name: /needs? you$/ });
    const needs = await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
    expect(chip.textContent).toBe(
      `${needs.textContent.match(/\d+$/)![0]} ${needs.textContent.endsWith(' 1') ? 'needs' : 'need'} you`,
    );
    // Scrolled down the body (a banner or the editor above it): the chip brings Needs you to
    // the body's top, with its heading focused, at half.
    const body = sheet().querySelector(slot('sheetBody')) as HTMLElement;
    // jsdom lays nothing out, so the body's scroll is kept here.
    let scrolled = 0;
    Object.defineProperty(body, 'scrollTop', { get: () => scrolled, set: (v) => (scrolled = v) });
    const placeAt = (el: Element, top: number) =>
      Object.defineProperty(el, 'getBoundingClientRect', { value: () => ({ top }) as DOMRect });
    placeAt(needs, 500);
    placeAt(body, 380);
    fireEvent.click(chip);
    expect(detentOf()).toBe('half');
    expect(document.activeElement).toBe(needs);
    expect(body.scrollTop).toBe(120);
  });

  it('keeps the Needs you chip and the pill small, each with a whole 48 px hit area', async () => {
    // UAT 2026-12-09: the chip's and the Today pill's hit areas measured 45 to 47 px. Their
    // shapes stay small (the chip a badge's 22, the pill 40 on touch); the invisible `hit`
    // area makes the 48 (sizes measured on real layout by scripts/ui-check.ts and shoot.ts).
    phone();
    await renderSignedIn();
    const handle = sheet().querySelector(slot('sheetHandle')) as HTMLElement;
    const chip = await within(handle).findByRole('button', { name: /needs? you$/ });
    const pill = document.querySelector(slot('pill'))!;
    for (const control of [chip, pill]) {
      expect(control.className).toMatch(/(^| )hit( |$)/);
      expect(control.className).not.toContain('min-h-hit');
    }
    expect(chip.className).toContain('h-badge');
    expect(webControlSize('badge', 'touch')).toBe(22);
    expect(pill.className).toContain('h-pill');
    // The row is the 48 px hit area's height, so the chip's hit area fits it whole.
    expect(mapChrome.sheet.handleZone).toBe(sizes.minTapTarget);
    // The sheet's top edge is drawn over it, taking no room, so the 48 px handle row under the
    // grabber fills the peek whole and the frame's clip never cuts its last pixel.
    expect(sheet().className).not.toMatch(/(^| )border-t( |$)/);
    expect(sheet().className).toContain('before:h-px');
    expect(sheetPeek('web', true)).toBe(mapChrome.sheet.handleZone);
  });

  it('keeps the map where it is when the sheet rises (no refit)', async () => {
    phone();
    await renderSignedIn();
    await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
    const zoom = () => ground().getAttribute('data-zoom');
    const at = zoom();
    const more = () => within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more });
    fireEvent.click(more());
    expect(detentOf()).toBe('half');
    expect(zoom()).toBe(at);
    fireEvent.click(more());
    fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.less }));
    expect(zoom()).toBe(at);
  });

  it('moves between peek, half and full; at full it covers the map with its own header', async () => {
    phone();
    await renderSignedIn();
    expect(detentOf()).toBe('peek');
    const more = within(sheet()).getByRole('button', { name: 'Show more' });
    fireEvent.click(more);
    expect(detentOf()).toBe('half');
    expect(plan().hasAttribute('data-covered')).toBe(false);
    fireEvent.click(more);
    expect(detentOf()).toBe('full');
    // The pill, the stack and the footer line hide. Only the grabber and Show less head the
    // sheet: the app bar already names the club, so the sheet never repeats it.
    expect(plan().hasAttribute('data-covered')).toBe(true);
    for (const piece of [slot('pill'), slot('controls'), slot('footer')])
      expect(
        plan().querySelector(piece)!.classList.contains('group-data-[moving]/map:opacity-0'),
      ).toBe(true);
    const handle = sheet().querySelector(slot('sheetHandle')) as HTMLElement;
    const header = within(handle);
    expect(header.queryByRole('heading')).toBeNull();
    expect(handle.textContent).toBe('');
    expect(handle.querySelector(slot('sheetGrabber'))).toBeTruthy();
    expect(header.queryByRole('button', { name: /needs? you$/ })).toBeNull();
    const less = within(sheet()).getByRole('button', { name: 'Show less' });
    fireEvent.keyDown(less, { key: 'ArrowDown' });
    expect(detentOf()).toBe('half');
    expect(plan().hasAttribute('data-covered')).toBe(false);
    fireEvent.keyDown(within(sheet()).getByRole('button', { name: 'Show more' }), {
      key: 'ArrowDown',
    });
    expect(detentOf()).toBe('peek');
  });

  it('Show less at full lowers the sheet to half, as in the app', async () => {
    phone();
    await renderSignedIn();
    const more = () => within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more });
    fireEvent.click(more());
    fireEvent.click(more());
    expect(detentOf()).toBe('full');
    fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.less }));
    expect(detentOf()).toBe('half');
    expect(plan().hasAttribute('data-covered')).toBe(false);
  });

  it('follows a drag of its handle zone and settles on a detent', async () => {
    phone();
    await renderSignedIn();
    const handle = sheet().querySelector(slot('sheetHandle'))!;
    fireEvent.pointerDown(handle, { clientX: 200, clientY: 690, pointerId: 4 });
    fireEvent.pointerMove(handle, { clientX: 200, clientY: 500, pointerId: 4 });
    expect(sheet().hasAttribute('data-dragging')).toBe(true);
    fireEvent.pointerMove(handle, { clientX: 200, clientY: 380, pointerId: 4 });
    fireEvent.pointerUp(handle, { clientX: 200, clientY: 380, pointerId: 4 });
    expect(sheet().hasAttribute('data-dragging')).toBe(false);
    expect(detentOf()).toBe('half');
  });

  it.each(['mouse', 'touch'] as const)(
    'drags down from full with a %s, slowly or with a flick',
    async (pointerType) => {
      phone();
      await renderSignedIn();
      const handle = sheet().querySelector(slot('sheetHandle'))!;
      const press = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', y: number, t: number) =>
        fireEvent[type](handle, {
          clientX: 200,
          clientY: y,
          pointerId: 7,
          pointerType,
          timeStamp: t,
        });
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      expect(detentOf()).toBe('full');
      // Full is 88% of 724 (637), its top at 87; a slow drag to 400 leaves 324 px: half (362).
      press('pointerDown', 100, 0);
      press('pointerMove', 250, 500);
      expect(sheet().hasAttribute('data-dragging')).toBe(true);
      press('pointerMove', 400, 1000);
      press('pointerUp', 400, 1000);
      expect(detentOf()).toBe('half');
      // Back to full, then a quick flick down moves one detent.
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      expect(detentOf()).toBe('full');
      press('pointerDown', 100, 2000);
      press('pointerMove', 160, 2020);
      press('pointerUp', 160, 2020);
      expect(detentOf()).toBe('half');
    },
  );

  it('raised while placing a stand, opens at its top: the stand name and type first', async () => {
    phone();
    await renderSignedIn();
    const body = sheet().querySelector(slot('sheetBody')) as HTMLElement;
    let scrolled = 0;
    Object.defineProperty(body, 'scrollTop', { get: () => scrolled, set: (v) => (scrolled = v) });
    await addToMap('stand');
    expect(detentOf()).toBe('peek');
    // Scrolled down the panel earlier (the list under the editor's fields).
    scrolled = 240;
    fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more }));
    expect(detentOf()).toBe('half');
    expect(scrolled).toBe(0);
    const fields = sheet().querySelector(`${slot('sheetBody')} ${slot('drawFields')}`)!;
    expect(within(fields as HTMLElement).getByText('Stand name')).toBeTruthy();
    expect(within(fields as HTMLElement).getByText('Type')).toBeTruthy();
  });

  it('rises when focus moves into it, so nothing focused is out of sight', async () => {
    phone();
    await renderSignedIn();
    expect(detentOf()).toBe('peek');
    // The "+" menu shows once the club's places have loaded (after the heading): wait for it.
    (await within(sheet()).findByRole('button', { name: ADD_MENU })).focus();
    await waitFor(() => expect(detentOf()).toBe('half'));
  });
});

describe('on a phone on its side (SHORT_MEDIA)', () => {
  /** The sheet's parent's map-chrome variable, in px (MapSheet sets them from sheetLayout). */
  const shifted = (name: string) => parseFloat(sheet().parentElement!.style.getPropertyValue(name));
  const sideWidth = mapChrome.sheet.side.width;

  it('is a side sheet: its footer line beside it, never lifted, the map open at full', async () => {
    onItsSide();
    try {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        width: 852,
        height: 289,
        left: 0,
        top: 0,
      } as DOMRect);
      await renderSignedIn();
      expect(detentOf()).toBe('peek');
      await waitFor(() => expect(shifted('--map-footer-shift')).toBe(sideWidth));
      expect(shifted('--map-footer-lift')).toBe(0);
      expect(shifted('--map-pill-shift')).toBe(0);
      expect(sheetPeek('web', true)).toBeLessThan(sheetPeek('web'));
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      expect(detentOf()).toBe('half');
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      expect(detentOf()).toBe('full');
      // Full stands beside the map, not over it: the chrome stays and the pill moves beside it.
      expect(plan().hasAttribute('data-covered')).toBe(false);
      await waitFor(() => expect(shifted('--map-pill-shift')).toBe(sideWidth));
      expect(plan().querySelector(slot('pill'))).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Layers' })).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // UAT 2026-12-11 (runs 209-215): on its side on Hybrid the whole credit was fitted to the map's
  // whole width, drawn beside the side sheet and cut at the right edge with no info button. It is
  // fitted to the footer line beside the sheet (footerLineWidth): one line inside the map, and
  // wherever it is not whole, the info button with its 48 px target, inside the map too.
  it.each([
    [667, 375],
    [852, 393],
    [734, 343],
  ])(
    'fits the credit on one line beside the side sheet at %i x %i, on Hybrid',
    async (width, height) => {
      onItsSide();
      const charPx = 7;
      Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
        configurable: true,
        value(this: SVGElement) {
          return (this.textContent ?? '').length * charPx;
        },
      });
      const hybrid = chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid');
      localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(hybrid));
      try {
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
          width,
          height,
          left: 0,
          top: 0,
        } as DOMRect);
        await renderSignedIn();
        await waitFor(() => expect(shifted('--map-footer-shift')).toBe(sideWidth));
        const room = footerLineWidth(width, sideWidth);
        await waitFor(() => {
          const credit = shownCredit(document)!;
          expect(credit.form).not.toBe('full');
        });
        const credit = shownCredit(document)!;
        const text = plan().querySelector(`svg ${slot('credit')}`);
        // One line, its end inside the room beside the sheet, the info button after it.
        const left = text ? Number(text.getAttribute('x')) : 0;
        expect(left + credit.text.length * charPx).toBeLessThanOrEqual(room);
        const info = screen.getByRole('button', { name: CREDIT_WORDS.button });
        const box = info.closest<HTMLElement>(slot('credit'))!;
        // Its 48 px target (beside the sheet, --map-footer-shift) inside the map's right edge.
        const infoLeft = parseFloat(box.style.getPropertyValue('--credit-left'));
        expect(sideWidth + infoLeft + sizes.minTapTarget).toBeLessThanOrEqual(width);
        expect(info.className).toContain('size-12');
      } finally {
        localStorage.removeItem(LAYERS_STORAGE_KEY);
        delete (SVGElement.prototype as { getComputedTextLength?: unknown }).getComputedTextLength;
        vi.unstubAllGlobals();
      }
    },
  );

  it('places a stand with the sheet at its peek: Put at the cross in reach, the map open', async () => {
    onItsSide();
    try {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        width: 734,
        height: 239,
        left: 0,
        top: 0,
      } as DOMRect);
      await renderSignedIn();
      await addToMap('stand');
      await waitFor(() => expect(detentOf()).toBe('peek'));
      const handle = sheet().querySelector(slot('sheetHandle')) as HTMLElement;
      expect(within(handle).getByRole('button', { name: 'Put at the cross' })).toBeTruthy();
      // The cross: the middle of the open map, clear of the pill and the sheet's peek.
      const d = plan().querySelector(slot('drawCross'))!.getAttribute('d')!;
      const [, y] = /M[\d.-]+ ([\d.-]+) H/.exec(d)!.map(Number);
      const pillBottom = mapChrome.inset + mapChrome.pill.height;
      expect(y).toBeGreaterThan(pillBottom);
      expect(y).toBeLessThan(239 - sheetPeek('web', true));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('opens an editor with the property filling the open map beside the side sheet', async () => {
    onItsSide();
    try {
      const map = { width: 734, height: 239 };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        ...map,
        left: 0,
        top: 0,
      } as DOMRect);
      // jsdom has no layout: the map is its fallback size unless told (useElementSize).
      await renderSignedIn();
      await openPropertyEditor(sampleData().properties[0]!.name);
      const points = [...document.querySelectorAll(slot('drawCorner'))].map(translateOf);
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      // Beside the sheet's column, top to bottom of the map, touching the padding up and down:
      // below, the padding over the footer line's row, so no corner lands on the scale bar.
      const pad = DRAW_PADDING;
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(sideWidth + pad - 0.5);
      expect(Math.max(...xs)).toBeLessThanOrEqual(map.width - pad + 0.5);
      expect(Math.min(...ys)).toBeCloseTo(pad, 0);
      expect(Math.max(...ys)).toBeCloseTo(map.height - FOOTER_ROW - pad, 0);
      // No two corners' dots touch.
      for (const [i, a] of points.entries())
        for (const b of points.slice(i + 1))
          expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(2 * 12);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fits a saved area itself into the open map when its editor opens, never a speck', async () => {
    onItsSide();
    try {
      const map = { width: 814, height: 276 };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        ...map,
        left: 0,
        top: 0,
      } as DOMRect);
      await renderSignedIn();
      fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more }));
      fireEvent.click(await screen.findByRole('button', { name: 'Edit North 40' }));
      const points = [...document.querySelectorAll(slot('drawCorner'))].map(translateOf);
      const ys = points.map((p) => p[1]);
      const xs = points.map((p) => p[0]);
      // The zone fills the open map's height beside the sheet, corners well apart.
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(
        map.height - FOOTER_ROW - 2 * DRAW_PADDING - 2,
      );
      expect(Math.max(...ys)).toBeLessThanOrEqual(map.height - FOOTER_ROW - DRAW_PADDING + 0.5);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(sideWidth + DRAW_PADDING - 0.5);
      for (const [i, a] of points.entries())
        for (const b of points.slice(i + 1))
          expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(sizes.minTapTarget);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('opens with the property filling most of the open map beside the sheet', async () => {
    onItsSide();
    try {
      const map = { width: 734, height: 239 };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        ...map,
        left: 0,
        top: 0,
      } as DOMRect);
      await renderSignedIn();
      await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
      // Where MapLibre draws the property line: two thirds of the map's height and more (it was
      // 72 px tall in a 239 px map).
      const [, top, , bottom] = ground().getAttribute('data-line')!.split(' ').map(Number);
      expect(bottom! - top!).toBeGreaterThan((map.height * 2) / 3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('styles the short peek from the shared constants, keeping 48 px targets', async () => {
    await renderSignedIn();
    const css = globalCssFor('/font.woff2');
    // Every rule inside a SHORT_MEDIA block, up to the next media rule.
    const short = css
      .split(`@media ${SHORT_MEDIA} {`)
      .slice(1)
      .map((part) => part.split('@media')[0])
      .join('\n');
    expect(short).toContain(`--map-chrome-sheet-peek: ${sheetPeek('web', true)}px;`);
    expect(sheet().querySelector(slot('sheetHandle'))!.classList.contains('short:py-0')).toBe(true);
    // The side sheet: docked bottom left, the side width (never wider than the map).
    for (const c of ['short:right-auto', 'short:w-[min(var(--map-chrome-sheet-side-width),100%)]'])
      expect(sheet().classList.contains(c)).toBe(true);
    // The peek is the 48 px handle zone, never less (the shell's tab bar: shell.test.tsx).
    expect(sheetPeek('web', true)).toBe(mapChrome.sheet.handleZone);
    expect(sheetPeek('web', true)).toBeGreaterThanOrEqual(sizes.minTapTarget);
  });
});

describe('drawing on an iPhone SE (375x667)', () => {
  it("keeps every corner's 48 px target off the footer line (UAT 2026-12-10)", async () => {
    // The SE's map down to Safari's bottom bar (its fold): short, so the line fits by height.
    const map = {
      width: PHONE_VIEWPORTS.sePortrait.width,
      height: PHONE_VIEWPORTS.sePortrait.fold!,
    };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      ...map,
      left: 0,
      top: 0,
    } as DOMRect);
    await renderSignedIn();
    await openPropertyEditor(sampleData().properties[0]!.name);
    const ys = [...document.querySelectorAll(slot('drawCorner'))].map((c) => translateOf(c)[1]);
    expect(ys.length).toBeGreaterThan(2);
    // The footer line (scale bar, backing, credit) rides the editor's peek: its row's top.
    const footerTop = map.height - sheetLayout(map, 'peek', 'webEditor').footer.lift - FOOTER_ROW;
    expect(Math.max(...ys) + sizes.minTapTarget / 2).toBeLessThanOrEqual(footerTop + 0.5);
  });
});

describe('on a desktop', () => {
  it('keeps the conditions in the side panel, always shown, and no pill over the map beside it', async () => {
    desktop();
    await renderSignedIn();
    const panel = within(screen.getByRole('complementary', { name: 'Club panel' }));
    expect(panel.getByRole('heading', { level: 2, name: 'Today' })).toBeTruthy();
    expect(panel.getByRole('list', { name: 'Conditions today' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Club panel' })).toBeNull();
    // While Today shows in the side panel, the map has no sunset pill (UI Director, 2026-12-03).
    expect(plan().querySelector(slot('pill'))).toBeNull();
    expect(screen.queryByRole('button', { name: /^Today at the property/ })).toBeNull();
    // Editing still puts Done and Cancel in the pill.
    await addToMap('stand');
    expect(plan().querySelector(slot('editPill'))).toBeTruthy();
  });

  it('keeps the pill where the panel is a sheet (phones, tablets), at its peek or raised', async () => {
    // No desktop media: the panel is the bottom sheet, folded to its peek.
    await renderSignedIn();
    expect(screen.queryByRole('complementary', { name: 'Club panel' })).toBeNull();
    expect(detentOf()).toBe('peek');
    expect(plan().querySelector(slot('pill'))).toBe(
      screen.getByRole('button', { name: /^Today at the property/ }),
    );
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
    expect(detentOf()).toBe('half');
    expect(plan().querySelector(slot('pill'))).toBeTruthy();
  });

  it('keeps each explainer to one line: Out now with its link, the overdue alert with details', async () => {
    desktop();
    await renderSignedIn();
    const outNow = (await screen.findByRole('heading', { level: 2, name: 'Out now' })).closest(
      'section',
    )!;
    const line = outNow.querySelector('p')!;
    expect(line.classList.contains('truncate')).toBe(true);
    expect(within(line).getByRole('link', { name: 'Get the app' })).toBeTruthy();
    const overdue = screen.getByText(/^Overdue alert at sunset \+ \d+ min\.$/);
    expect(overdue.closest('.truncate')).toBeTruthy();
  });
});

describe('the panel (and the sheet body)', () => {
  it('heads Stands and zones with one row: the title and one "+" menu, Add property in it', async () => {
    desktop();
    await renderSignedIn();
    const title = await screen.findByRole('heading', { level: 2, name: 'Stands and zones' });
    const head = within(title.parentElement!);
    expect(
      head.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent),
    ).toEqual([ADD_MENU]);
    // "+ Add": its word shows, and starts its name.
    expect(head.getByRole('button', { name: ADD_MENU }).textContent).toBe(PLACES_MENU_LABEL);
    expect(ADD_MENU.startsWith(PLACES_MENU_LABEL)).toBe(true);
    const menu = within(await openAddMenu());
    expect(menu.getAllByRole('menuitem').map((b) => b.textContent)).toEqual([
      'Add stand',
      'Add zone',
      'Add property',
    ]);
    // The club summary keeps Members, never the stand and zone counts again.
    const summary = within(screen.getByRole('list', { name: 'Club summary' }));
    expect(summary.queryByText(/^(Stands|Zones)$/)).toBeNull();
    expect(summary.getByText('Members')).toBeTruthy();
    // A row per stand and zone: its icon, its name and a chevron.
    const rows = within(screen.getByRole('list', { name: 'Stands and zones' })).getAllByRole(
      'button',
    );
    expect(rows.map((r) => r.textContent)).toEqual([
      // The club's properties first, each with its acres.
      propertyLabel(sampleData().properties[0]!),
      'Creek Stand',
      'Big Oak Ladder',
      // A closed stand says so on its row.
      'Field BlindClosed',
      'North 40',
      'Creek Bottom',
    ]);
    for (const row of rows) expect(row.querySelectorAll('svg')).toHaveLength(2);
    // A stand's row opens its details, as the map does.
    fireEvent.click(rows[2]!);
    expect(await screen.findByRole('dialog', { name: 'Big Oak Ladder' })).toBeTruthy();
  });

  it('folds the map key away under one line, off the map', async () => {
    desktop();
    await renderSignedIn();
    const key = (await screen.findByText('Map key')).closest('details')!;
    expect(key.open).toBe(false);
    expect(key.closest(slot('map'))).toBeNull();
    expect([...key.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'Property line',
      'Club zone',
      'Stand',
      'Stand you opened',
    ]);
    expect(key.querySelector(slot('propertyLine'))).toBeTruthy();
    expect(key.querySelector(slot('zone'))).toBeTruthy();
  });
});

describe('stands on the map', () => {
  it('are 32 px markers with a 48 px tap target', async () => {
    await renderSignedIn();
    const stands = ground();
    for (const stand of stands.querySelectorAll(slot('stand'))) {
      expect(Number(stand.querySelector(slot('standBox'))!.getAttribute('width'))).toBe(
        mapChrome.labels.marker,
      );
      expect(Number(stand.querySelector(slot('standHit'))!.getAttribute('width'))).toBe(48);
    }
  });
});

// UI Director's ruling (2026-12-11): on the night styles every surface floating over the map
// follows the style, not the page's theme (a white slab on a red-light map ruins night vision):
// Red light's reds and Night Scout's dark in both page themes, the page's on the rest.
describe('the surfaces over the map follow the night styles', () => {
  /** The theme an element is drawn in: its own or its nearest `data-theme`'s. */
  const themeOf = (element: Element | null) =>
    element?.closest(`[${THEME_ATTRIBUTE}]`)?.getAttribute(THEME_ATTRIBUTE) ?? null;
  /** The declarations theme.css makes for `[data-theme="<theme>"]`. */
  const themeBlock = (theme: string) => {
    const css = uiThemeCss();
    const start = css.indexOf(`[${THEME_ATTRIBUTE}="${theme}"] {`);
    return css.slice(start, css.indexOf('}', start));
  };

  describe.each(['light', 'dark'] as const)('in the %s page theme', (pageTheme) => {
    it.each(MAP_STYLES.map((entry) => [entry.label, entry] as const))(
      'draws the stack, the pill and its card, the sheet, Layers, Map data and a legend on %s in its surfaces’ theme',
      async (_label, entry) => {
        const choices = switchOverlay(
          chooseMapStyle(DEFAULT_LAYER_CHOICES, entry.id),
          'publicLand',
          true,
        );
        localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(choices));
        document.documentElement.setAttribute(THEME_ATTRIBUTE, pageTheme);
        try {
          atTime(MIDDAY);
          await renderSignedIn();
          const style = mapStyleIdOf(choices, pageTheme);
          const expected = surfaceTheme(style, pageTheme);
          if (entry.id === 'redLight') expect(expected).toBe('red');
          if (entry.id === 'nightScout') expect(expected).toBe('dark');
          if (entry.theme === null) expect(expected).toBe(pageTheme);
          const box = plan();
          expect(themeOf(box)).toBe(expected);
          for (const part of ['controls', 'pill', 'legend'] as const)
            expect(themeOf(box.querySelector(slot(part)))).toBe(expected);
          // The sheet sits beside the map in the view, not inside its box.
          expect(themeOf(sheet())).toBe(expected);
          // The conditions card and Layers portal out to the page: they carry it with them.
          fireEvent.click(box.querySelector(slot('pill'))!);
          expect(themeOf(document.querySelector(slot('conditions')))).toBe(expected);
          fireEvent.keyDown(box.querySelector(slot('pill'))!, { key: 'Escape' });
          fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
          const layers = document.querySelector(slot('layers'))!;
          expect(themeOf(layers)).toBe(expected);
          expect(themeOf(layers.querySelector(slot('mapData')))).toBe(expected);
          // Every word and icon on them at WCAG AA over the style's grounds.
          const { text, icon } = floatingContrast(themes[expected], style);
          expect(text).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          expect(icon).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
          // The page's stylesheet declares that theme, red light's too.
          expect(themeBlock(expected)).toContain('--card:');
        } finally {
          localStorage.removeItem(LAYERS_STORAGE_KEY);
          document.documentElement.removeAttribute(THEME_ATTRIBUTE);
        }
      },
    );
  });

  it("resolves Red light's surfaces to no near-white or blue colour", () => {
    expect(offRedLight([themeBlock('red')])).toEqual([]);
    // The check catches the daylight theme's white plate and blue.
    expect(offRedLight([themeBlock('light')])).toEqual(
      expect.arrayContaining(['#FFFFFF', '#1B5EA6']),
    );
  });

  it("shows Layers' thumbnails in red light's reds on its surfaces, by day too", async () => {
    localStorage.setItem(
      LAYERS_STORAGE_KEY,
      JSON.stringify(chooseMapStyle(DEFAULT_LAYER_CHOICES, 'redLight')),
    );
    document.documentElement.setAttribute(THEME_ATTRIBUTE, 'light');
    try {
      await renderSignedIn();
      fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
      for (const id of BASEMAP_LAYER_IDS) {
        const radio = screen.getByRole('radio', { name: BASEMAP_LAYERS[id].label });
        const img = radio.parentElement!.querySelector(`${slot('basemapThumb')} img`)!;
        expect(img.getAttribute('src')).toContain(`${basemapThumbName(id, 'red')}.jpg`);
      }
    } finally {
      localStorage.removeItem(LAYERS_STORAGE_KEY);
      document.documentElement.removeAttribute(THEME_ATTRIBUTE);
    }
  });

  // UI Director's review of PR 370 (2026-12-11): the desktop's Today panel beside the map, the
  // frame round it (the inset's corners) and the phone's tab bar under it follow the night styles
  // too; the icon stack's tooltip is the style's dark surface; Red light's search clear icon red.
  describe.each(['light', 'dark'] as const)(
    'beside and round the map, in the %s page theme',
    (pageTheme) => {
      const at = async (id: (typeof MAP_STYLES)[number]['id'], size: () => void) => {
        const choices = chooseMapStyle(DEFAULT_LAYER_CHOICES, id);
        localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(choices));
        document.documentElement.setAttribute(THEME_ATTRIBUTE, pageTheme);
        size();
        atTime(MIDDAY);
        await renderSignedIn();
        return surfaceTheme(mapStyleIdOf(choices, pageTheme), pageTheme);
      };
      afterEach(() => {
        localStorage.removeItem(LAYERS_STORAGE_KEY);
        document.documentElement.removeAttribute(THEME_ATTRIBUTE);
        vi.unstubAllGlobals();
      });

      it.each(MAP_STYLES.map((entry) => [entry.label, entry.id] as const))(
        'draws the desktop’s Today panel and the whole shell round the map on %s in its surfaces’ theme',
        async (_label, id) => {
          const expected = await at(id, desktop);
          const panel = document.querySelector(slot('clubPanel'))!;
          expect(within(panel as HTMLElement).getByText('Today')).toBeTruthy();
          expect(themeOf(panel)).toBe(expected);
          // The shell round the map too (UI Director's review of PR 371): the inset (its edge and
          // corners), the topbar and the sidebar, from one data-theme on the shell, none of their own.
          const topbar = document.querySelector('[data-slot="shell-topbar"]')!;
          const sidebar = screen.getByRole('navigation', { name: ADMIN_NAV_LABEL });
          for (const part of [document.getElementById('main'), topbar, sidebar]) {
            expect(themeOf(part)).toBe(expected);
            expect(part!.hasAttribute(THEME_ATTRIBUTE)).toBe(false);
          }
          // The topbar on the inset's fill, its divider the Today panel's token.
          expect(topbar.className).not.toMatch(/\bbg-/);
          expect(topbar.className).toContain('border-border');
          expect(panel.className).toContain('border-border');
          // Its words and icons at WCAG AA on its fill (the canvas) and every surface in it.
          const style = mapStyleIdOf(chooseMapStyle(DEFAULT_LAYER_CHOICES, id), pageTheme);
          const { text, icon } = floatingContrast(themes[expected], style);
          expect(text).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          expect(icon).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
          if (expected === 'red') expect(offRedLight([themeBlock('red')])).toEqual([]);
        },
      );

      it.each(MAP_STYLES.map((entry) => [entry.label, entry.id] as const))(
        'draws the phone’s tab bar under My club’s map on %s in its surfaces’ theme, the page’s elsewhere',
        async (_label, id) => {
          const expected = await at(id, () => matchMediaOnly(COMPACT_MEDIA));
          const bar = screen.getByRole('navigation', { name: TAB_BAR_LABEL });
          expect(themeOf(bar)).toBe(expected);
          // Off the map page it is the page's again.
          fireEvent.click(within(bar).getByRole('link', { name: /Members/ }));
          await screen.findByRole('heading', { level: 1, name: /Members/ });
          expect(themeOf(bar)).toBe(pageTheme);
        },
      );

      it.each([
        ['Night Scout', 'nightScout'],
        ['Red light', 'redLight'],
      ] as const)(
        'keeps the shell on Stands and zones in the page’s theme on %s',
        async (_label, id) => {
          await at(id, desktop);
          window.location.hash = '#/stands';
          await screen.findByRole('heading', { level: 1, name: /Stands and zones/ });
          const topbar = document.querySelector('[data-slot="shell-topbar"]')!;
          const sidebar = screen.getByRole('navigation', { name: ADMIN_NAV_LABEL });
          for (const part of [document.getElementById('main'), topbar, sidebar])
            expect(themeOf(part)).toBe(pageTheme);
        },
      );

      it.each([
        ['Night Scout', 'nightScout'],
        ['Red light', 'redLight'],
      ] as const)(
        'opens the icon stack’s tooltip on %s on its dark surface, never a light slab',
        async (_label, id) => {
          const expected = await at(id, desktop);
          fireEvent.pointerMove(screen.getByRole('button', { name: 'Layers' }), {
            pointerType: 'mouse',
            movementX: 4,
            movementY: 4,
          });
          const tip = await screen.findByRole('tooltip', {}, { timeout: 2000 });
          const content = tip.closest('[data-slot="tooltip-content"]') ?? tip.parentElement!;
          expect(themeOf(content)).toBe(expected);
          expect(content.className).toContain('bg-tooltip');
          const { tooltip, onTooltip } = themes[expected].colors;
          expect(isNearWhite(tooltip)).toBe(false);
          expect(contrastRatio(onTooltip, tooltip)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
          // The page's stylesheet declares that fill under the theme.
          expect(themeBlock(expected)).toContain(`--tooltip: ${tooltip};`);
        },
      );

      it('draws Red light’s search clear icon, once a place is typed, in its reds', async () => {
        const expected = await at('redLight', desktop);
        fireEvent.click(screen.getByRole('button', { name: SEARCH_CONTROL }));
        const field = screen.getByRole('searchbox', { name: PLACE_SEARCH_WORDS.field });
        fireEvent.change(field, { target: { value: 'Cass County' } });
        expect(themeOf(field)).toBe(expected);
        // The clear icon is the browser's pseudo-element: the kit's stylesheet fills it with a
        // theme variable, which Red light declares in its reds.
        const rule = /input\[type='search'\]::-webkit-search-cancel-button \{([^}]*)\}/.exec(
          uiStylesCss(),
        )![1]!;
        expect(rule).toContain('appearance: none;');
        const variable = /background-color: var\((--[\w-]+)\)/.exec(rule)![1]!;
        const value = new RegExp(`${variable}: ([^;]+);`).exec(themeBlock(expected))![1]!;
        expect(offRedLight(colorsIn(value))).toEqual([]);
        expect(colorsIn(value).some(isNearWhite)).toBe(false);
      });
    },
  );
});
