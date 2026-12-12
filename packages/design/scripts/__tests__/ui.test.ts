import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PHONE_MEDIA } from '../../src/cssTokens';
import { fontSize } from '../../src/type';
import { sizes } from '../../src/sizes';
import { uiContainer } from '../../src/containers';
import { themes, type ThemeColorToken } from '../../src/theme';
import {
  CSS_LAYER_ORDER,
  layerCss,
  SIDEBAR_MEDIA,
  TAB_BAR_MEDIA,
  TOUCH_MEDIA,
  UI_COLOR_VARIABLES,
  UI_EFFECT_COLORS,
  UI_EFFECT_VARIABLES,
  UI_MIN_TEXT,
  uiColorName,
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

  it('sets the site headline about 30 on a phone, from the one phone step, in theme.css', () => {
    // Regression (UAT 12-03): the kit's display token had only desktop and touch sizes (36).
    expect(uiTextScale.display.phone).toEqual({ size: fontSize.displayPhone, lineHeight: 36 });
    expect(fontSize.displayPhone).toBe(30);
    expect(uiThemeCss()).toContain(
      `@media ${PHONE_MEDIA} {\n  :root {\n    --ui-text-display: 1.875rem;\n    --ui-text-display-lh: 2.25rem;\n  }\n}`,
    );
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
      if (
        ![
          'tableRow',
          'listRow',
          'sidebar',
          'sidebarRail',
          'settingsColumn',
          'tabBar',
          'basemapThumbWidth',
          'basemapThumbHeight',
        ].includes(name)
      )
        expect(size.touch).toBeLessThanOrEqual(uiControl.hit.touch);
  });

  it('uses the spec radii: 8 base, 4, 6, 8, 12, and the drawn device frames', () => {
    expect(uiRadius).toEqual({
      base: 8,
      sm: 4,
      md: 6,
      lg: 8,
      xl: 12,
      device: 48,
      board: 28,
      full: 999,
    });
  });

  it('gives Tailwind one set of container widths, ours, with its own scale cleared', () => {
    const css = uiThemeCss();
    expect(css).toContain('--container-*: initial;');
    for (const [name, width] of Object.entries(uiContainer))
      expect(css).toContain(`--container-${name}: ${width};`);
    // Every width a rem or a measure in characters: never a px one-off.
    for (const width of Object.values(uiContainer)) expect(width).toMatch(/^[\d.]+(rem|ch)$/);
  });

  it('leaves the web admin, the site and the kit no one-off type size, radius or width', () => {
    const root = join(__dirname, '../../../..');
    const sources = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
        return /\.(tsx?|css)$/.test(entry.name) ? [path] : [];
      });
    // A literal size in a class (`text-[15px]`, `rounded-[10px]`, `max-w-[480px]`, `w-[min(22rem,`)
    // or Tailwind's cleared container names: each has a token (uiTextScale, uiRadius, uiContainer).
    const ONE_OFF =
      /\b(?:text|rounded(?:-[trbl]{1,2})?|tracking|leading|max-w|min-w|w)-\[(?:min\()?[\d.]+(?:px|rem|em|ch)\b|\bmax-w-(?:xs|sm|md|lg|xl|[2-7]xl)\b/g;
    const found = ['web/src', 'site/src', 'packages/ui/src'].flatMap((dir) =>
      sources(join(root, dir)).flatMap((file) =>
        [...readFileSync(file, 'utf8').matchAll(ONE_OFF)].map(
          (m) => `${file.slice(root.length)}: ${m[0]}`,
        ),
      ),
    );
    expect(found).toEqual([]);
  });

  it('puts touch sizes under the touch media (below desktop width, or any coarse pointer)', () => {
    expect(TOUCH_MEDIA).toBe('(max-width: 1023px), (pointer: coarse)');
    expect(uiThemeCss()).toContain(`@media ${TOUCH_MEDIA} {`);
    // The block form keeps both queries (the one-line form drops all but the first).
    expect(uiThemeCss()).toContain(
      `@custom-variant touch {\n  @media ${TOUCH_MEDIA} {\n    @slot;`,
    );
    expect(uiThemeCss()).toContain('@utility hit {');
  });

  it('splits the admin shell between the tab bar and the sidebar, with no width or height in both or neither', () => {
    expect(TAB_BAR_MEDIA).toBe('(max-width: 639px), (max-width: 1023px) and (max-height: 479px)');
    expect(uiThemeCss()).toContain(`@custom-variant docked {\n  @media ${SIDEBAR_MEDIA} {`);
    // The two queries, read by hand for every width and height that matters.
    const tabBar = (w: number, h: number) => w <= 639 || (w <= 1023 && h <= 479);
    const sidebar = (w: number, h: number) => w >= 1024 || (w >= 640 && h >= 480);
    for (const w of [320, 639, 640, 768, 851, 1023, 1024, 1280])
      for (const h of [393, 479, 480, 667, 1024]) expect(tabBar(w, h)).toBe(!sidebar(w, h));
    expect(SIDEBAR_MEDIA).toBe('(min-width: 1024px), (min-width: 640px) and (min-height: 480px)');
  });

  it('clears Tailwind palette, type, radius and shadow defaults, so only tokens exist', () => {
    const css = uiThemeCss();
    for (const ns of ['color', 'text', 'radius', 'shadow', 'font-weight'])
      expect(css).toContain(`--${ns}-*: initial;`);
    expect(css).not.toMatch(/wdth|font-stretch: (?!100%)/);
  });

  it('layers the base between preflight and the utilities, with no old stylesheet layer', () => {
    expect(CSS_LAYER_ORDER).toBe('@layer theme, base, components, utilities;');
    expect(layerCss('base', 'a{}')).toBe(`${CSS_LAYER_ORDER}\n@layer base {\na{}\n}\n`);
  });
});
