// Every colour the app hands React Native is one React Native can parse, and every colour name the
// app's components read exists. A colour RN cannot parse (a CSS-only syntax such as color-mix() or
// oklch()) or a missing one (undefined) draws nothing, silently: the map HUD drew with no fill on
// Android because it read `ui.colors.hud`, which the theme did not have.
import {
  zoneOutline,
  boundary,
  mapPictures,
  mapPlanColors,
  themes,
  UI_EFFECT_COLORS,
  type ThemeName,
} from '@huntclub/design';
import { processColor } from 'react-native';

import { basemapSwatch, colors, mapTextHalo, uiThemes } from '..';

/** Every string leaf of an object whose key or path names a colour, as [path, value]. */
function colourLeaves(name: string, value: unknown): [string, string][] {
  if (typeof value === 'string') return [[name, value]];
  if (Array.isArray(value) || typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([k, v]) => colourLeaves(`${name}.${k}`, v));
}

const SCHEMES = Object.keys(themes) as ThemeName[];

/** React Native's own boxShadow parser (untyped; the one the renderer runs on both platforms). */
const processBoxShadow = jest.requireActual<{
  default: (value: string) => { color?: unknown }[];
}>('react-native/Libraries/StyleSheet/processBoxShadow').default;

const APP_COLOURS: [string, string][] = [
  ...SCHEMES.flatMap((s) => colourLeaves(`uiThemes.${s}.colors`, uiThemes[s].colors)),
  ...SCHEMES.flatMap((s) => colourLeaves(`themes.${s}.colors`, themes[s].colors)),
  ...colourLeaves('colors', colors),
  ...colourLeaves('basemapSwatch', basemapSwatch),
  ...colourLeaves('mapPlanColors', mapPlanColors),
  ['boundary.stroke', boundary.stroke],
  ['boundary.innerLine', boundary.innerLine],
  ['boundary.onLight.stroke', boundary.onLight.stroke],
  ['boundary.onLight.halo', boundary.onLight.halo],
  ['zoneOutline.color', zoneOutline.color],
  ['zoneOutline.halo.color', zoneOutline.halo.color],
  ...SCHEMES.flatMap((s) => colourLeaves(`mapPictures.${s}`, mapPictures[s])),
  ...SCHEMES.map(
    (s) =>
      [`mapTextHalo(${s}).textShadowColor`, mapTextHalo(mapPictures[s]).textShadowColor] as [
        string,
        string,
      ],
  ),
];

describe('React Native colour formats', () => {
  it.each(APP_COLOURS)('%s (%s) is a colour React Native parses', (_path, value) => {
    const parsed = processColor(value);
    expect(typeof parsed).toBe('number');
  });

  it('rejects what React Native cannot draw (the check is not a pass-through)', () => {
    for (const bad of ['color-mix(in srgb, #121614 92%, transparent)', 'oklch(0.2 0 0)', 'nope'])
      expect(typeof processColor(bad)).not.toBe('number');
  });

  it.each(SCHEMES)(
    'the %s theme has the HUD fill and edge, the scrim and the map backing as colours',
    (s) => {
      const ui = uiThemes[s];
      for (const key of ['hud', 'hud-border', 'scrim', 'map-backing'] as const) {
        expect(typeof processColor(ui.colors[key])).toBe('number');
      }
      expect(UI_EFFECT_COLORS).toEqual(['hud', 'hudBorder', 'scrim', 'mapBacking']);
      // The same values as the effects the web's theme.css draws.
      expect(ui.colors.hud).toBe(ui.effects.hud);
      expect(ui.colors['hud-border']).toBe(ui.effects['hud-border']);
      expect(ui.colors['map-backing']).toBe(ui.effects['map-backing']);
    },
  );

  it.each(SCHEMES)('the %s HUD fill is the card at 92 to 94%% opacity', (s) => {
    const argb = processColor(uiThemes[s].colors.hud) as number;
    const alpha = ((argb >>> 24) & 0xff) / 255;
    expect(alpha).toBeGreaterThanOrEqual(0.92);
    expect(alpha).toBeLessThanOrEqual(0.94);
    expect((argb & 0xffffff) >>> 0).toBe(
      (processColor(uiThemes[s].colors.card) as number) & 0xffffff,
    );
  });

  it.each(SCHEMES)('every shadow in the %s theme parses as a React Native boxShadow', (s) => {
    const effects = uiThemes[s].effects;
    for (const key of [
      'ui-shadow-xs',
      'ui-shadow-md',
      'ui-shadow-lg',
      'ui-shadow-sheet',
    ] as const) {
      const shadows = processBoxShadow(effects[key]);
      expect(shadows.length).toBeGreaterThan(0);
      for (const shadow of shadows) expect(typeof shadow.color).toBe('number');
    }
  });
});
