// Width, spacing and motion: normal-width words with condensed figures, the spacing aliases, and
// motion that is instant under reduced motion. Type sizes: themeType.test.ts.
import { rootVariablesCss, textClasses } from '../../src/css';
import { radii, space, spacing } from '../../src/sizes';
import { fontWidth, textScale } from '../../src/type';

describe('type, spacing, radii and motion', () => {
  it('sets words at normal width and anything measured condensed with tabular figures', () => {
    for (const name of ['body', 'bodyLarge', 'label', 'caption'] as const) {
      expect(textScale[name]).not.toHaveProperty('width');
    }
    for (const name of ['readout', 'readoutInline', 'codeField'] as const) {
      expect(textScale[name]).toMatchObject({ width: fontWidth.readout, tabularNums: true });
    }
    expect(textClasses()).toMatch(
      /\.text-readout \{[^}]*font-stretch: 76%[^}]*font-variant-numeric: tabular-nums/,
    );
  });

  it('keeps the old spacing names as aliases of the new scale', () => {
    expect(spacing).toMatchObject({ xs: 4, sm: 8, md: 16, lg: 24, xl: 32 });
    expect(Object.values(space)).toEqual([4, 8, 12, 16, 20, 24, 32, 40, 48, 64]);
    // Three radii with jobs: 6 a marker plate, 10 to 12 controls and plates, 16 a sheet's top.
    expect(radii).toMatchObject({ sm: 6, md: 10, lg: 12, xl: 16, full: 999, sheetTop: 16 });
  });

  it('declares spacing and motion variables, instant under reduced motion', () => {
    const root = rootVariablesCss();
    expect(root).toContain('--space-1: 4px;');
    expect(root).toContain('--space-xs: 4px;');
    expect(root).toContain('--radius-lg: 12px;');
    expect(root).toContain('--control-border: 1.5px;');
    expect(root).toContain('--motion-fast: 120ms;');
    expect(root).toContain(
      '@media (prefers-reduced-motion: reduce) { :root { --motion-fast: 0ms; --motion-base: 0ms; --map-chrome-fade: 0ms; } }',
    );
  });
});
