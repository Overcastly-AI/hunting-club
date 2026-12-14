// The shadcn colours from the design tokens: each theme token's own variables, with its value in
// both themes. Type and widths: uiType.test.ts; controls: uiControls.test.ts; media: uiMedia.test.ts.
import { themes, type ThemeColorToken } from '../../src/theme';
import {
  UI_COLOR_VARIABLES,
  UI_EFFECT_COLORS,
  UI_EFFECT_VARIABLES,
  uiColorName,
  uiColors,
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
    for (const [token, name] of Object.entries(first)) {
      expect(UI_COLOR_VARIABLES[token as ThemeColorToken][0]).toBe(name);
      expect(uiColorName(token as ThemeColorToken)).toBe(name);
    }
    expect(UI_COLOR_VARIABLES.plate).toContain('popover');
    expect(UI_COLOR_VARIABLES.raised).toContain('secondary');
  });

  it('gives every shadcn variable its theme value in both themes', () => {
    for (const name of ['dark', 'light'] as const) {
      const colors = uiColors(themes[name]);
      expect(colors.background).toBe(themes[name].colors.canvas);
      expect(colors.popover).toBe(themes[name].colors.plate);
      // The app's colours are those plus the effect colours (the HUD's fill and edge, the scrim),
      // so `ui.colors.hud` is the HUD fill the web's theme.css draws, never undefined.
      const effectColors = Object.fromEntries(
        UI_EFFECT_COLORS.map((k) => [UI_EFFECT_VARIABLES[k], themes[name].effects[k]]),
      );
      expect(uiThemes[name].colors).toEqual({ ...colors, ...effectColors });
      expect(uiThemes[name].colors.hud).toBe(themes[name].effects.hud);
    }
  });
});
