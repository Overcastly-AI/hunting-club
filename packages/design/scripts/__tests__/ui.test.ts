import { sizes } from '../../src/sizes';
import { themes, type ThemeColorToken } from '../../src/theme';
import {
  CSS_LAYER_ORDER,
  legacyLayerCss,
  TOUCH_MEDIA,
  UI_COLOR_VARIABLES,
  UI_MIN_TEXT,
  uiColors,
  uiControl,
  uiFontWeight,
  uiRadius,
  uiTextScale,
  uiThemeCss,
  uiThemes,
} from '../../src/ui';

describe('shadcn tokens from theme.ts (redesign spec 1 to 3)', () => {
  it('maps every theme token to its own shadcn variables, one to one', () => {
    expect(Object.keys(UI_COLOR_VARIABLES).sort()).toEqual(Object.keys(themes.dark.colors).sort());
    const names = Object.values(UI_COLOR_VARIABLES).flat();
    expect(new Set(names).size).toBe(names.length);
    const first: Partial<Record<ThemeColorToken, string>> = {
      canvas: 'background',
      plate: 'card',
      raised: 'muted',
      pressed: 'accent',
      borderSubtle: 'border',
      borderControl: 'input',
      text: 'foreground',
      textSecondary: 'muted-foreground',
      accent: 'primary',
      onAccent: 'primary-foreground',
      focusRing: 'ring',
      danger: 'destructive',
    };
    for (const [token, name] of Object.entries(first))
      expect(UI_COLOR_VARIABLES[token as ThemeColorToken][0]).toBe(name);
    expect(UI_COLOR_VARIABLES.plate).toContain('popover');
    expect(UI_COLOR_VARIABLES.raised).toContain('secondary');
  });

  it('gives every shadcn variable its theme value in both themes', () => {
    for (const name of ['dark', 'light'] as const) {
      const colors = uiColors(themes[name]);
      expect(colors.background).toBe(themes[name].colors.canvas);
      expect(colors.popover).toBe(themes[name].colors.plate);
      expect(uiThemes[name].colors).toEqual(colors);
    }
  });

  it('sets no text under 13 px, body 16, and weights 400, 500 and 600 only', () => {
    for (const style of Object.values(uiTextScale)) {
      expect(style.size.desktop).toBeGreaterThanOrEqual(UI_MIN_TEXT);
      expect(style.size.touch).toBeGreaterThanOrEqual(UI_MIN_TEXT);
      expect(Object.values(uiFontWeight)).toContain(style.weight);
    }
    expect(UI_MIN_TEXT).toBe(13);
    expect(uiTextScale.body.size).toEqual({ desktop: 16, touch: 16 });
    expect(uiTextScale.field.size.touch).toBe(16);
  });

  it('draws controls to the spec: Button 36 desktop and 40 touch, hit area 48', () => {
    expect(uiControl.control).toEqual({ desktop: 36, touch: 40 });
    expect(uiControl.controlSm).toEqual({ desktop: 32, touch: 36 });
    expect(uiControl.controlLg).toEqual({ desktop: 40, touch: 44 });
    expect(uiControl.controlIcon).toEqual({ desktop: 36, touch: 40 });
    expect(uiControl.field).toEqual({ desktop: 36, touch: 44 });
    expect(uiControl.hit).toEqual({ desktop: 48, touch: 48 });
    expect(sizes.minTapTarget).toBe(48);
    // The hit area is never less than any touch control it surrounds.
    for (const [name, size] of Object.entries(uiControl))
      if (!['tableRow', 'listRow', 'sidebar', 'sidebarRail', 'tabBar'].includes(name))
        expect(size.touch).toBeLessThanOrEqual(uiControl.hit.touch);
  });

  it('uses the spec radii: 8 base, 4, 6, 8, 12', () => {
    expect(uiRadius).toEqual({ base: 8, sm: 4, md: 6, lg: 8, xl: 12, full: 999 });
  });

  it('puts touch sizes under the touch media (below desktop width, or any coarse pointer)', () => {
    expect(TOUCH_MEDIA).toBe('(max-width: 1023px), (pointer: coarse)');
    expect(uiThemeCss()).toContain(`@media ${TOUCH_MEDIA} {`);
    expect(uiThemeCss()).toContain('@utility hit {');
  });

  it('clears Tailwind palette, type, radius and shadow defaults, so only tokens exist', () => {
    const css = uiThemeCss();
    for (const ns of ['color', 'text', 'radius', 'shadow', 'font-weight'])
      expect(css).toContain(`--${ns}-*: initial;`);
    expect(css).not.toMatch(/wdth|font-stretch: (?!100%)/);
  });

  it('layers the old stylesheet between preflight and the utilities', () => {
    expect(CSS_LAYER_ORDER).toBe('@layer theme, base, legacy, components, utilities;');
    expect(legacyLayerCss('a{}')).toBe(`${CSS_LAYER_ORDER}\n@layer legacy {\na{}\n}\n`);
  });
});
