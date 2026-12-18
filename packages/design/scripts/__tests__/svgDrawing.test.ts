// The deterministic drawings' helpers (svgDrawing.ts): the same numbers from the same seed on
// every build, and coordinates to a tenth of a px.
import { n, random } from '../../src/svgDrawing';

describe('random', () => {
  it('draws the same numbers from the same seed, and others from another', () => {
    const draw = (seed: number) => {
      const next = random(seed);
      return [next(), next(), next()];
    };
    expect(draw(7)).toEqual(draw(7));
    expect(draw(8)).not.toEqual(draw(7));
  });

  it('draws numbers in [0, 1)', () => {
    const next = random(11);
    const drawn = Array.from({ length: 500 }, next);
    expect(Math.min(...drawn)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...drawn)).toBeLessThan(1);
  });
});

describe('n', () => {
  it('writes a coordinate to a tenth of a px', () => {
    expect(n(12.34)).toBe('12.3');
    expect(n(12.35)).toBe('12.4');
    expect(n(-0.04)).toBe('0');
    expect(n(40)).toBe('40');
  });
});
