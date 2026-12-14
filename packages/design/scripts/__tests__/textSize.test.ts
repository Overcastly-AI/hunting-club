// The text size choices and scaleUiText. What a phone draws at each: textSizeDrawn.test.ts.
import {
  DEFAULT_TEXT_SIZE_PREFERENCE,
  MAX_TEXT_SCALE,
  TEXT_SIZE_PREFERENCES,
  textScaleFor,
  textSizeChoiceLabel,
} from '../../src/textSize';
import { scaleUiText, uiThemes, UI_MIN_TEXT } from '../../src/ui';
import { PHONE } from './helpers/textSize';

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
