// The topo mark against Design's approved spec and Legal's trademark notes (2026-12-11): masters per
// size, strokes, gaps, an elongated tilted ridge (never rings), the steep-slope bunch, dot sizes and
// knockouts, orange only for you, colors from the tokens, and the bare header mark.
import {
  darkTheme,
  redTheme,
  LOGO_COLORS,
  LOGO_VIEWBOX,
  logoBareSize,
  logoContoursSvg,
  logoMarkSvg,
  measureLogo,
  type LogoVariant,
} from '../../src';

const px = (pixels: number, canvas: number) => (pixels / canvas) * LOGO_VIEWBOX;

describe('masters', () => {
  it('master: 4 contours, a 40 px stroke at 1024, gaps 1.25x the stroke', () => {
    const m = measureLogo('master');
    expect(m.rings).toBe(4);
    expect(m.stroke).toBeCloseTo(px(40, 1024));
    expect(m.gap).toBeGreaterThanOrEqual(1.25 * m.stroke);
    // A 1.3:1 ridge of 4 contours at this stroke and gap cannot fit Design's 64%: it fills about 86%
    // along its length, and stays inside the plate's safe zone.
    expect(m.fill).toBeGreaterThan(0.8);
    expect(m.fill).toBeLessThan(0.9);
  });

  it('small (87 px and below): 3 contours, stroke 7% of the canvas', () => {
    const m = measureLogo('small');
    expect(m.rings).toBe(3);
    expect(m.stroke).toBeCloseTo(0.07 * LOGO_VIEWBOX);
    expect(m.gap).toBeGreaterThanOrEqual(m.stroke);
  });

  it('favicons: 2 contours with a 2 px stroke at 32 px, 1 ring at 16 px', () => {
    expect(measureLogo('favicon32')).toMatchObject({ rings: 2, stroke: px(2, 32) });
    expect(measureLogo('favicon16').rings).toBe(1);
  });

  it.each(['master', 'small', 'favicon32'] as const)(
    '%s: the contours bunch on the steep side to about half the gap',
    (variant) => {
      const m = measureLogo(variant);
      expect(m.steepGap / m.gap).toBeCloseTo(0.5, 1);
    },
  );
});

describe('a ridge, not rings', () => {
  it.each(['master', 'small', 'favicon32', 'favicon16'] as const)(
    '%s: the outer contour is about 1.3:1 and every contour is longer than it is wide',
    (variant) => {
      const { aspects } = measureLogo(variant);
      expect(aspects.at(-1)).toBeGreaterThanOrEqual(1.25);
      expect(aspects.at(-1)).toBeLessThanOrEqual(1.45);
      for (const aspect of aspects) expect(aspect).toBeGreaterThanOrEqual(1.25);
    },
  );

  it('tilts about 15 degrees, rising to the right', () => {
    expect(measureLogo('master').tilt).toBe(-15);
  });

  it.each(['master', 'small', 'favicon32'] as const)(
    '%s: the gaps vary around the ridge (no two contours share a centre)',
    (variant) => {
      const m = measureLogo(variant);
      expect(m.gap / m.minGap).toBeGreaterThan(1.5);
    },
  );
});

describe('dots', () => {
  it.each(['master', 'small', 'favicon32', 'favicon16'] as const)(
    '%s: orange is only the you dot, never a plate, tile or contour',
    (variant) => {
      const svg = logoMarkSvg({ variant, background: 'square' });
      expect(svg.split(LOGO_COLORS.logoYou)).toHaveLength(2);
      expect(svg).toMatch(new RegExp(`<circle[^>]*fill="${LOGO_COLORS.logoYou}"`));
    },
  );

  it('you is about 10% of the canvas and the party about 7% (master)', () => {
    const m = measureLogo('master');
    expect(m.youDiameter / LOGO_VIEWBOX).toBeCloseTo(0.1, 2);
    expect(m.partyDiameter / LOGO_VIEWBOX).toBeCloseTo(0.07, 2);
  });

  it.each(['master', 'small', 'favicon32', 'favicon16'] as const)(
    '%s: each dot has a knockout of half the stroke',
    (variant: LogoVariant) => {
      const m = measureLogo(variant);
      expect(m.knockout).toBeCloseTo(m.stroke / 2);
      expect(logoMarkSvg({ variant })).toContain('mask=');
    },
  );
});

describe('colors', () => {
  it('names the plate, the lines and you as existing tokens', () => {
    expect(LOGO_COLORS).toEqual({
      logoBg: darkTheme.colors.plate,
      logoBgRaised: darkTheme.colors.raised,
      logoLine: darkTheme.colors.text,
      logoYou: darkTheme.colors.accent,
    });
    expect([LOGO_COLORS.logoBg, LOGO_COLORS.logoLine, LOGO_COLORS.logoYou]).toEqual([
      '#121614',
      '#ECEEEC',
      '#FF7A1F',
    ]);
  });

  it.each(['master', 'small', 'favicon32', 'favicon16'] as const)(
    '%s paints only logo colors',
    (variant) => {
      const used = logoMarkSvg({ variant, background: 'square' }).match(/#[0-9A-Fa-f]{6}/g) ?? [];
      expect(used.length).toBeGreaterThan(0);
      for (const color of used) expect(Object.values(LOGO_COLORS)).toContain(color);
    },
  );
});

describe('bare header mark', () => {
  const bare = logoMarkSvg({ variant: 'small', bare: true });

  it('has no plate, and its lines follow the page text color; you stays BLAZE', () => {
    expect(bare).not.toContain('<rect width');
    expect(bare).not.toContain(LOGO_COLORS.logoBg);
    expect(bare).toContain('stroke="currentColor"');
    expect(bare).toContain(`fill="${LOGO_COLORS.logoYou}"`);
  });

  it('takes a theme’s own accent for you where orange is not allowed (red light)', () => {
    const red = logoMarkSvg({ variant: 'small', bare: true, you: redTheme.colors.accent });
    expect(red).toContain(`fill="${redTheme.colors.accent}"`);
    expect(red).not.toContain(LOGO_COLORS.logoYou);
  });

  it('is cropped to the contours', () => {
    const [, , w, h] = /viewBox="([^"]+)"/.exec(bare)![1]!.split(' ').map(Number);
    expect(Math.max(w!, h!)).toBeCloseTo(measureLogo('small').fill * LOGO_VIEWBOX, 1);
  });
});

describe('the contours alone (the first-run screens\u2019 backdrop)', () => {
  const contours = logoContoursSvg({ stroke: 0.25 });
  const viewBox = (svg: string) => /viewBox="([^"]+)"/.exec(svg)![1];

  it('draws the bare mark\u2019s contours with no dots, so it adds nothing orange', () => {
    expect(contours.match(/<path /g)).toHaveLength(measureLogo('master').rings);
    expect(contours).not.toContain('<circle');
    expect(contours).not.toContain(LOGO_COLORS.logoYou);
    expect(contours).toContain('stroke="currentColor"');
  });

  it('crops to the bare mark and takes the caller\u2019s hairline', () => {
    expect(viewBox(contours)).toBe(viewBox(logoMarkSvg({ bare: true })));
    const [, , w, h] = viewBox(contours)!.split(' ').map(Number);
    expect(logoBareSize()).toEqual([expect.closeTo(w!, 1), expect.closeTo(h!, 1)]);
    expect(contours).toContain('stroke-width="0.25"');
    expect(logoContoursSvg()).toContain(`stroke-width="${measureLogo('master').stroke}"`);
  });
});
