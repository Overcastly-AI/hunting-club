// The text size a phone draws: the app's own size, or the phone's, capped at 200%. The choices:
// textSize.test.ts.
import { MAX_TEXT_SCALE, TEXT_SIZE_PREFERENCES, textScaleFor } from '../../src/textSize';
import { fontSize } from '../../src/type';
import { uiThemes, UI_MIN_TEXT } from '../../src/ui';
import { PHONE } from './helpers/textSize';

/** What React Native draws: the app's size, times the phone's, up to a Text's cap if it has one. */
const drawn = (factor: number, system: number, cap?: number) =>
  factor * (cap === undefined ? system : Math.min(system, cap));

describe('Text size', () => {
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
