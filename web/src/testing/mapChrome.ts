// My club's map chrome in tests: the viewport (a phone, on its side, a desktop), the sheet, the
// map box, Layers, and the page's and the map style's themes. jsdom lays nothing out, so a test
// picks the size by the boxes and media queries the components read.
import {
  MAP_STYLE_ATTRIBUTE,
  MAP_STYLE_PICTURE_VARIABLES,
  SHORT_MEDIA,
  THEME_ATTRIBUTE,
  mapStyleCss,
  uiThemeCss,
  type BasemapStyleId,
} from '@huntclub/design';
import type { FooterColors } from '@huntclub/design/testing';
import { MAP_LAYER_GROUP_LABELS, type LayerChoices } from '@huntclub/shared';
import { matchMediaOnly } from '@huntclub/ui/testing/media';
import { fireEvent, screen, within } from '@testing-library/react';
import { onTestFinished } from 'vitest';
import { slot } from '../map/slots';
import { LAYERS_STORAGE_KEY } from '../map/storedMapStyle';
import { ground } from './mapPointer';

// At the sample property sunset on 2026-11-30 is 4:35 PM (22:35:55 UTC), and with the club's
// 30-minute grace a hunter is overdue at 5:05 PM.
/** Midday at the sample property: hours before the overdue time pins the chrome. */
export const MIDDAY = '2026-11-30T18:00:00Z';
/** 4:39 PM at the sample property: inside the half hour before overdue, the chrome is pinned. */
export const NEAR_OVERDUE = '2026-11-30T22:39:00Z';

/** Every element laid out `width` by `height` at the page's top left (the map's box). */
export const laidOutAs = (width: number, height: number) =>
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width,
    height,
    left: 0,
    top: 0,
  } as DOMRect);

/** Every element laid out at a phone's map size (the map between the top bar and the tab bar). */
export const phone = () => laidOutAs(390, 724);

/** A phone on its side: only SHORT_MEDIA matches (not the desktop query). */
export const onItsSide = () => matchMediaOnly(SHORT_MEDIA);

/** On a desktop (from the desktop breakpoint): the side panel, not the sheet. */
export const desktop = () =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })),
  );

/** The footer's words drawn `px` a character wide (jsdom measures no SVG text) for this test. */
export function textDrawnAt(px: number) {
  Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
    configurable: true,
    value(this: SVGElement) {
      return (this.textContent ?? '').length * px;
    },
  });
  onTestFinished(() => {
    delete (SVGElement.prototype as { getComputedTextLength?: unknown }).getComputedTextLength;
  });
}

/** Keeps `choices` as this browser's layer choices for this test (as a reload finds them). */
export function storeLayers(choices: LayerChoices) {
  localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(choices));
  onTestFinished(() => localStorage.removeItem(LAYERS_STORAGE_KEY));
}

/** Sets the page's theme for this test. */
export function inPageTheme(theme: string) {
  document.documentElement.setAttribute(THEME_ATTRIBUTE, theme);
  onTestFinished(() => document.documentElement.removeAttribute(THEME_ATTRIBUTE));
}

/** The bottom sheet (phones and tablets), its detent, and the map's box. */
export const sheet = () => screen.getByRole('region', { name: 'Club panel' });
export const detentOf = () => sheet().getAttribute('data-detent');
export const plan = () => ground().closest(slot('map'))!;

/** Opens Layers from the icon stack. */
export const openLayers = () => fireEvent.click(screen.getByRole('button', { name: 'Layers' }));

/** Layers' panel, while it is open. */
export const layersPanel = () => screen.getByRole('group', { name: 'Map layers' });

/** Layers' basemap radios (each overlay's opacity steps are radios too). */
export const basemapRadios = (panel: HTMLElement) =>
  within(within(panel).getByRole('group', { name: MAP_LAYER_GROUP_LABELS.basemap })).getAllByRole(
    'radio',
  );

/** The footer's colours `mapStyleCss` declares under a map box drawing `style`. */
export function stylePictureVariables(style: BasemapStyleId): FooterColors & { quiet: string } {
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

/** The theme an element is drawn in: its own or its nearest `data-theme`'s. */
export const themeOf = (element: Element | null) =>
  element?.closest(`[${THEME_ATTRIBUTE}]`)?.getAttribute(THEME_ATTRIBUTE) ?? null;

/** The declarations theme.css makes for `[data-theme="<theme>"]`. */
export const themeBlock = (theme: string) => {
  const css = uiThemeCss();
  const start = css.indexOf(`[${THEME_ATTRIBUTE}="${theme}"] {`);
  return css.slice(start, css.indexOf('}', start));
};
