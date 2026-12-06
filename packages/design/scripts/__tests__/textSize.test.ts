import {
  DEFAULT_TEXT_SIZE_PREFERENCE,
  MAX_TEXT_SCALE,
  TEXT_SIZE_PREFERENCES,
  textScaleFor,
  textSizeChoiceLabel,
} from '../../src/textSize';
import { fontSize } from '../../src/type';
import { scaleUiText, uiThemes, UI_MIN_TEXT } from '../../src/ui';

/** Phone text sizes: Android's smallest, normal, iOS and Android steps, iOS's largest. */
const PHONE = [0.85, 1, 1.3, 1.5, 2, 3.1];

/** What React Native draws: the app's size, times the phone's, up to a Text's cap if it has one. */
const drawn = (factor: number, system: number, cap?: number) =>
  factor * (cap === undefined ? system : Math.min(system, cap));

describe('Text size', () => {
  it('offers the phone’s own size, then 100% to 200%', () => {
    expect(TEXT_SIZE_PREFERENCES).toEqual(['phone', '100', '125', '150', '175', '200']);
    expect(DEFAULT_TEXT_SIZE_PREFERENCE).toBe('phone');
    expect(MAX_TEXT_SCALE).toBe(2);
    expect(TEXT_SIZE_PREFERENCES.map(textSizeChoiceLabel)).toEqual([
      'Same as my phone',
      '100%',
      '125%',
      '150%',
      '175%',
      '200%',
    ]);
  });

  it('changes nothing while it follows a phone at 100% or more', () => {
    for (const system of PHONE.filter((s) => s >= 1)) {
      expect(textScaleFor('phone', system)).toEqual({
        scale: Math.min(system, MAX_TEXT_SCALE),
        factor: 1,
        maxMultiplier: MAX_TEXT_SCALE,
      });
    }
  });

  it.each(TEXT_SIZE_PREFERENCES.flatMap((p) => PHONE.map((s) => [p, s] as const)))(
    '%s at a phone size of %s: text comes out at its scale, 100% to 200%, never under its size',
    (preference, system) => {
      const { scale, factor, maxMultiplier } = textScaleFor(preference, system);
      expect(scale).toBeGreaterThanOrEqual(1);
      expect(scale).toBeLessThanOrEqual(MAX_TEXT_SCALE);
      if (preference !== 'phone') expect(scale).toBeCloseTo(Number(preference) / 100);
      // Capped text (map words, the tab bar) comes out exactly at the scale.
      expect(drawn(factor, system, maxMultiplier)).toBeCloseTo(scale);
      expect(maxMultiplier).toBeGreaterThanOrEqual(1);
      // Map words never under 13 px; body text never under 16 px.
      expect(fontSize.mapLabelMin * drawn(factor, system, maxMultiplier)).toBeGreaterThanOrEqual(
        UI_MIN_TEXT - 1e-9,
      );
      expect(uiThemes.dark.text.body.size * drawn(factor, system)).toBeGreaterThanOrEqual(
        16 - 1e-9,
      );
    },
  );

  it('sets the app’s own size whatever the phone’s, up to 200%', () => {
    expect(textScaleFor('200', 1)).toEqual({ scale: 2, factor: 2, maxMultiplier: 1 });
    expect(textScaleFor('150', 2).scale).toBeCloseTo(1.5);
    expect(drawn(textScaleFor('200', 1).factor, 1)).toBe(2);
  });
});

describe('scaleUiText', () => {
  it('scales every type size and line height, and nothing else', () => {
    const base = uiThemes.dark;
    const big = scaleUiText(base, 2);
    expect(big.textScale).toBe(2);
    for (const [name, style] of Object.entries(base.text)) {
      const scaled = big.text[name as keyof typeof base.text];
      expect(scaled.size).toBe(style.size * 2);
      expect(scaled.lineHeight).toBe(style.lineHeight * 2);
      expect(scaled.tracking).toBe(style.tracking);
    }
    expect(big.colors).toBe(base.colors);
    expect(big.control).toBe(base.control);
  });

  it('returns the theme itself at its own scale, and scales from a scaled one', () => {
    expect(scaleUiText(uiThemes.red, 1)).toBe(uiThemes.red);
    const twice = scaleUiText(scaleUiText(uiThemes.light, 1.5), 2);
    expect(twice.text.body.size).toBe(uiThemes.light.text.body.size * 2);
  });

  it('keeps every map style at 13 px and body at 16 px or more at 100%', () => {
    expect(uiThemes.dark.text.mapLabel.size).toBeGreaterThanOrEqual(UI_MIN_TEXT);
    expect(uiThemes.dark.text.body.size).toBeGreaterThanOrEqual(16);
  });
});
