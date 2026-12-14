import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fontFamily, UI_FONT_FACES, type UiTextStyleName } from '@huntclub/design';

import { readFontFile } from '../../test-utils/fontFile';
import {
  boundary,
  colors,
  fontAxisLimits,
  fontSize,
  fontSources,
  sizes,
  uiText,
  uiThemes,
} from '..';

describe('color tokens', () => {
  it('match the map-first values in docs/SPEC.md exactly', () => {
    expect(colors).toEqual({
      surface: '#121614',
      surfaceRaised: '#1A1F1C',
      border: '#252B28',
      controlBorder: '#6F7A74',
      text: '#ECEEEC',
      textSecondary: '#9CA6A0',
      accent: '#FF7A1F',
      help: '#F5C04E',
      fresh: '#4ADE80',
      alert: '#FF5A4E',
      wind: '#8EC5FF',
      waterLabel: '#C9DCDD',
      mapHalo: '#0B0D0E',
    });
  });

  it('draws the club boundary in white at 85% with a 1 px accent inner line', () => {
    expect(boundary).toMatchObject({
      stroke: 'rgba(255, 255, 255, 0.85)',
      width: 4,
      innerLine: colors.accent,
      innerLineWidth: 1,
    });
  });
});

const styles = Object.entries(uiThemes.dark.text);

describe('type tokens', () => {
  it('use the spec sizes', () => {
    expect(fontSize).toEqual({
      mapLabelMin: 13,
      tabLabel: 14,
      markerName: 15,
      body: 16,
      bodyLarge: 17,
      sheetTitle: 25,
      boardDetail: 24,
      boardName: 32,
      boardTitle: 40,
      display: 50,
      displayCompact: 36,
      displayPhone: 30,
      title1: 32,
      title1Compact: 28,
      title2: 23,
      title3: 19,
      readout: 23,
      readoutInline: 17,
      readoutCompact: 15,
      caption: 14,
      code: 16,
      codeField: 24,
    });
  });

  it('keep map text at 13 px or more and body text at 16 px or more', () => {
    expect(uiText('mapLabel').fontSize).toBeGreaterThanOrEqual(13);
    expect(uiText('mapDetail').fontSize).toBeGreaterThanOrEqual(13);
    expect(uiText('body').fontSize).toBeGreaterThanOrEqual(16);
    expect(uiText('field').fontSize).toBeGreaterThanOrEqual(16);
    expect(uiText('label').fontSize).toBeGreaterThanOrEqual(16);
  });

  it('use the spec axis limits: weight 400–800, width 75–100', () => {
    expect(fontAxisLimits).toEqual({
      weight: { min: 400, max: 800 },
      width: { min: 75, max: 100 },
    });
  });

  it.each(styles)('%s uses a static Archivo cut at a weight inside the limits', (name, style) => {
    expect(uiText(name as keyof typeof uiThemes.dark.text).fontWeight).toBe('normal');
    expect(style.weight).toBeGreaterThanOrEqual(fontAxisLimits.weight.min);
    expect(style.weight).toBeLessThanOrEqual(fontAxisLimits.weight.max);
  });
});

describe('type tokens', () => {
  it('draws map names and the sheet title semibold (600)', () => {
    expect(uiText('mapLabel').fontFamily).toBe(UI_FONT_FACES[600]);
    expect(uiText('sheetTitle').fontFamily).toBe(UI_FONT_FACES[600]);
  });

  it('uiText() is the static cut at normal weight, with tracking in px and tabular figures', () => {
    expect(uiText('title')).toMatchObject({
      fontFamily: UI_FONT_FACES[600],
      fontWeight: 'normal',
      fontSize: 16,
      lineHeight: 24,
    });
    expect(uiText('title').letterSpacing).toBeCloseTo(-0.16);
    expect(uiText('title')).not.toHaveProperty('fontVariant');
    expect(uiText('stat').fontVariant).toEqual(['tabular-nums']);
  });
});

describe('the variable Archivo file (source of the static cuts, not loaded by the app)', () => {
  const font = readFontFile(join(__dirname, '../../../assets/fonts/Archivo-Variable.ttf'));

  it('is the Archivo family', () => {
    expect(font.family).toBe(fontFamily);
  });

  it('has weight and width axes covering the design system limits', () => {
    const axis = (tag: string) => font.axes.find((a) => a.tag === tag);
    expect(axis('wght')?.min).toBeLessThanOrEqual(fontAxisLimits.weight.min);
    expect(axis('wght')?.max).toBeGreaterThanOrEqual(fontAxisLimits.weight.max);
    expect(axis('wdth')?.min).toBeLessThanOrEqual(fontAxisLimits.width.min);
    expect(axis('wdth')?.max).toBeGreaterThanOrEqual(fontAxisLimits.width.max);
  });

  it('ships with its OFL license', () => {
    const license = readFileSync(join(__dirname, '../../../assets/fonts/Archivo-OFL.txt'), 'utf8');
    expect(license).toContain('SIL Open Font License, Version 1.1');
  });
});

describe('the static Archivo cuts the shadcn port draws with (UI_FONT_FACES)', () => {
  it.each(Object.entries(UI_FONT_FACES))(
    '%s is %s: a static cut at that weight',
    (weight, face) => {
      const path = join(__dirname, '../../../assets/fonts', `${face}.ttf`);
      const font = readFontFile(path);
      expect(font.axes).toEqual([]);
      expect(font.weightClass).toBe(Number(weight));
      expect(fontSources[face]).toBeDefined();
    },
  );

  it.each(Object.entries(UI_FONT_FACES))(
    '%s (%s) fits in every line height of the type scale at that weight, so glyphs are never clipped',
    (weight, face) => {
      const font = readFontFile(join(__dirname, '../../../assets/fonts', `${face}.ttf`));
      const tooTight = Object.entries(uiThemes.dark.text)
        .filter(([, style]) => style.weight === Number(weight))
        .filter(([, style]) => style.lineHeight < Math.ceil(font.lineHeightEm * style.size))
        .map(([name]) => name);
      expect(tooTight).toEqual([]);
    },
  );
});

describe('loaded fonts (fontSources)', () => {
  const usedFamilies = (Object.keys(uiThemes.dark.text) as UiTextStyleName[]).map(
    (name) => uiText(name).fontFamily,
  );

  it('loads exactly the families the type scale draws with: none unused, none missing', () => {
    expect(Object.keys(fontSources).sort()).toEqual([...new Set(usedFamilies)].sort());
  });
});

describe('shape and size tokens', () => {
  it('use the spec sizes and corners', () => {
    expect(sizes.control).toBe(52);
    expect(uiThemes.dark.radius).toEqual({
      base: 8,
      sm: 4,
      md: 6,
      lg: 8,
      xl: 12,
      device: 48,
      board: 28,
      full: 999,
    });
    expect(uiThemes.light.radius).toBe(uiThemes.dark.radius);
    expect(sizes.mapHaloWidth).toBe(3);
  });

  it('never go below the 48 px minimum tap target', () => {
    expect(sizes.minTapTarget).toBe(48);
    expect(sizes.control).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(uiThemes.dark.control.hit).toBe(sizes.minTapTarget);
  });
});
