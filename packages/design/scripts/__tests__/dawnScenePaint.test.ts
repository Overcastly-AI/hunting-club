// The dawn scene's paint: design tokens only, nothing a strict CSP blocks, readable text over it,
// and the accent for light only. Motion: dawnSceneMotion.test.ts; size and paths: dawnScene.test.ts.
import { colors } from '../../src/colors';
import { blendOver, contrastRatio, MIN_TEXT_CONTRAST } from '../../src/contrast';
import { DAWN_PAINTS, DAWN_TEXT_BACKDROPS } from '../../src/dawnScene';
import { css, svg } from './helpers/dawn';

describe('dawn scene', () => {
  it('paints with design tokens only', () => {
    const tokens = new Set<string>(Object.values(colors));
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/);
    const used = new Set(svg.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []);
    expect(used.size).toBeGreaterThan(0);
    for (const color of used) expect(tokens).toContain(color);
    expect(svg).not.toMatch(/rgb\(|hsl\(/);
  });

  it('has no gradients, images, scripts or outside requests', () => {
    expect(svg).not.toMatch(/Gradient|<image|<script|<use|href|url\((?!#dawn-)/);
    expect(css).not.toMatch(/Gradient|url\(|@import/);
  });

  it('keeps its CSS out of the markup, so a strict CSP (no inline styles) allows it', () => {
    expect(svg).not.toMatch(/<style|\sstyle=/);
    expect(css).toContain('.dawn{position:absolute;inset:0;width:100%;height:100%}');
  });

  it('keeps both text tokens readable on everything text can sit on', () => {
    for (const { base, over } of DAWN_TEXT_BACKDROPS) {
      const backdrop = over.reduce<string>(
        (under, paint) => blendOver(colors[paint.token], under, paint.opacity),
        colors[base],
      );
      expect(contrastRatio(colors.text, backdrop)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(colors.textSecondary, backdrop)).toBeGreaterThanOrEqual(
        MIN_TEXT_CONTRAST,
      );
    }
  });

  it('uses the accent for light only, never as a solid block outside the sun', () => {
    const accentPaints = Object.entries(DAWN_PAINTS).filter(([, p]) => p.token === 'accent');
    expect(accentPaints.map(([name]) => name).sort()).toEqual(['glow', 'sun']);
    expect(svg.match(new RegExp(`fill="${colors.accent}"`, 'g'))).toHaveLength(4);
  });
});
