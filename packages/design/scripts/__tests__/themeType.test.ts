// Type sizes and weights: 14 px or more (map text 13), the weights, and the headline steps on a
// phone. Width, spacing and motion: themeSpacing.test.ts.
import { textClasses, textRulesCss } from '../../src/css';
import { PHONE_MEDIA } from '../../src/cssTokens';
import { fontAxisLimits, fontSize, textScale } from '../../src/type';

describe('type, spacing, radii and motion', () => {
  it('keeps every text style at 14 px or more, except map text at 13 px', () => {
    for (const [name, entry] of Object.entries(textScale)) {
      const min = ['mapLabel', 'markerDetail'].includes(name) ? fontSize.mapLabelMin : 14;
      expect(entry.size).toBeGreaterThanOrEqual(min);
      if ('compact' in entry) expect(entry.compact.size).toBeGreaterThanOrEqual(min);
    }
  });

  it('uses weights 450–800 only', () => {
    for (const entry of Object.values(textScale)) {
      expect(entry.weight).toBeGreaterThanOrEqual(fontAxisLimits.weight.min);
      expect(entry.weight).toBeLessThanOrEqual(fontAxisLimits.weight.max);
    }
  });

  it('shrinks the headline and page title on phones', () => {
    const classes = textClasses();
    expect(classes).toContain(
      '@media (max-width: 639px) { .text-title-1 { font-size: 1.75rem; line-height: 2.125rem; } }',
    );
    expect(classes).toContain(
      '@media (max-width: 639px) { .text-display { font-size: 2.25rem; line-height: 2.625rem; } }',
    );
    expect(classes).not.toMatch(/text-transform:\s*uppercase|letter-spacing|monospace/);
  });

  it('steps the headline down to 30 px on a phone held either way, after the compact step', () => {
    expect(PHONE_MEDIA).toBe('(max-width: 479px), (max-width: 1023px) and (max-height: 479px)');
    const rules = textRulesCss('h1', textScale.display).split('\n');
    expect(rules).toEqual([
      expect.stringMatching(/^h1 \{ font-family: 'Archivo'.*font-size: 3\.125rem/),
      '@media (max-width: 639px) { h1 { font-size: 2.25rem; line-height: 2.625rem; } }',
      `@media ${PHONE_MEDIA} { h1 { font-size: 1.875rem; line-height: 2.25rem; } }`,
    ]);
    expect(textClasses()).toContain(
      `@media ${PHONE_MEDIA} { .text-display { font-size: 1.875rem; line-height: 2.25rem; } }`,
    );
  });
});
