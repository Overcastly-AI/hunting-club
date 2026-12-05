import { readFileSync } from 'node:fs';

import { colors, opacity } from '..';
import {
  MIN_TEXT_CONTRAST,
  MIN_UI_CONTRAST,
  blendOver,
  contrastRatio,
  themes,
  type Theme,
  type ThemeColorToken,
  type ThemeName,
  UI_COLOR_VARIABLES,
} from '@huntclub/design';
import { SRC, sourceFiles } from '../../test-utils/sourceFiles';

describe('contrastRatio', () => {
  it('matches the WCAG reference values', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });

  it('blends a colour over a background', () => {
    expect(blendOver('#FFFFFF', '#000000', 0.5)).toBe('#808080');
  });
});

/** Every text colour drawn on the map sits on the map-halo outline. */
const MAP_TEXT = ['text', 'textSecondary', 'fresh', 'help', 'waterLabel'] as const;

describe('map text contrast (spec: at least 4.5:1)', () => {
  it.each(MAP_TEXT)('map label in %s on its halo', (token) => {
    expect(contrastRatio(colors[token], colors.mapHalo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });

  it('would fail if faded markers dimmed their labels, which is why only the circle fades', () => {
    const dimmed = blendOver(colors.textSecondary, colors.mapHalo, opacity.faded);
    expect(contrastRatio(dimmed, colors.mapHalo)).toBeLessThan(MIN_TEXT_CONTRAST);
  });
});

/** Backgrounds every screen, sheet and card is drawn on (the app's plate and raised). */
const SCREEN_BACKGROUNDS = ['plate', 'raised'] as const satisfies readonly ThemeColorToken[];
const THEMES = Object.entries(themes) as [ThemeName, Theme][];

/** The theme token behind each shadcn colour name (`muted-foreground` is `textSecondary`). */
const TOKEN_OF = Object.fromEntries(
  (Object.entries(UI_COLOR_VARIABLES) as [ThemeColorToken, readonly string[]][]).flatMap(
    ([token, names]) => names.map((name) => [name, token]),
  ),
) as Record<string, ThemeColorToken>;

/**
 * Every theme token the app's source uses as a text colour (`color: ui.colors.x` or
 * `color: ui.colors['x-y']`), by the token behind its shadcn name.
 */
function textColorTokens(): ThemeColorToken[] {
  const used = sourceFiles(SRC, /\.tsx?$/).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/\bcolor: ui\.colors(?:\.(\w+)|\['([\w-]+)'\])/g)].map(
      (m) => TOKEN_OF[(m[1] ?? m[2])!]!,
    ),
  );
  return [...new Set(used)].sort();
}

describe.each(THEMES)('%s theme: app text contrast (at least 4.5:1)', (_name, theme) => {
  const c = theme.colors;
  const tokens = textColorTokens();

  it('finds the text colours it checks', () => {
    // The primary label (onAccent) is the kit Button's ink, checked on its fill below.
    expect(tokens).toEqual(expect.arrayContaining(['text', 'textSecondary', 'warning', 'danger']));
  });

  // Text that only ever sits on one fill is checked on that fill, below: the primary button
  // label on the accent, the selected segment (plate on ink), "Open" (fresh, on a plate) and the
  // unread count (onAlert, on the unread badge's red).
  const ON_ONE_FILL: readonly ThemeColorToken[] = ['onAccent', 'plate', 'fresh', 'onAlert'];
  it.each(tokens.filter((t) => !ON_ONE_FILL.includes(t)))('%s on every screen background', (fg) => {
    for (const bg of SCREEN_BACKGROUNDS) {
      expect({ fg, bg, ratio: contrastRatio(c[fg], c[bg]) >= MIN_TEXT_CONTRAST }).toEqual({
        fg,
        bg,
        ratio: true,
      });
    }
  });

  it('primary button label on the accent', () => {
    expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });

  it('the selected segment (plate on ink) and "Open" on a marker plate', () => {
    expect(contrastRatio(c.plate, c.text)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect(contrastRatio(c.fresh, c.plate)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });

  it('the unread count on its badge', () => {
    expect(contrastRatio(c.onAlert, c.alert)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });

  it('slide-to-confirm chevrons on their thumbs (3:1 for graphics)', () => {
    expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
    expect(contrastRatio(c.plate, c.warning)).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
  });

  it('keeps disabled controls readable: tertiary text on every disabled fill', () => {
    // Button, Choice, OptionButtons and SlideToConfirm draw disabled with their own colours
    // (no fading), so the label keeps 4.5:1 in both themes.
    for (const fill of ['plate', 'raised', 'pressed'] as const) {
      expect(contrastRatio(c.textTertiary, c[fill])).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    }
  });
});
