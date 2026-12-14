// The dawn scene's motion: the sun behind the far ridge, reduced motion and the pause button, and
// the turkeys' stride.
import { colors } from '../../src/colors';
import { DAWN_PAUSED_CLASS } from '../../src/dawnScene';
import { DAWN_PAUSE_BUTTON_CLASS } from '../../src/dawnControl';
import { dawnSprites } from '../../src/dawnSprites.generated';
import { css, svg } from './helpers/dawn';

describe('dawn scene', () => {
  it('keeps the sun behind the far ridge, drifting with it', () => {
    const layer = svg.indexOf('<g class="dawn-layer-far">');
    const clip = svg.indexOf('<g clip-path="url(#dawn-sky)">');
    const ridge = svg.indexOf('class="dawn-ridge-far"');
    expect(layer).toBeGreaterThan(-1);
    expect(clip).toBeGreaterThan(layer);
    expect(ridge).toBeGreaterThan(clip);
    expect(svg.slice(layer, ridge)).not.toMatch(/dawn-layer-(?!far)/);
    for (const match of svg.matchAll(new RegExp(`fill="${colors.accent}"`, 'g'))) {
      expect(match.index).toBeGreaterThan(clip);
      expect(match.index).toBeLessThan(ridge);
    }
    expect(svg).toMatch(/<clipPath id="dawn-sky"><path d="M[^"]+L-?\d+ 0Z"\/><\/clipPath>/);
  });

  it('is decorative, stops for reduced motion and can be paused', () => {
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('focusable="false"');
    expect(css).toContain(
      '@media (prefers-reduced-motion:reduce){.dawn *{animation:none!important}}',
    );
    expect(css).toContain(`.${DAWN_PAUSED_CLASS} *{animation-play-state:paused!important}`);
    expect(css).toContain(
      `@media (prefers-reduced-motion:reduce){.${DAWN_PAUSE_BUTTON_CLASS}{display:none}}`,
    );
  });

  it('walks the turkeys at the speed of their stride, so feet do not slide', () => {
    const walk = dawnSprites.turkeyWalk;
    const cycleSeconds = walk.frames.length / walk.fps;
    for (const [, id, seconds, from, to] of css.matchAll(
      /\.dawn-go-(jake-[a-z]+)\{[^}]*?animation:dawn-go-\1 (\d+)s linear[^}]*\}@keyframes dawn-go-\1\{from\{transform:translateX\((-?[\d.]+)px\)\}to\{transform:translateX\((-?[\d.]+)px\)\}\}/g,
    )) {
      const scale = Number(
        new RegExp(`dawn-go-${id}"><g transform="[^"]*scale\\(([\\d.]+) `).exec(svg)?.[1],
      );
      const perCycle = ((Number(to) - Number(from)) / Number(seconds)) * cycleSeconds;
      expect(perCycle).toBeCloseTo((walk.stride ?? 0) * scale, 0);
    }
    expect(css.match(/\.dawn-go-jake-[a-z]+\{/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
