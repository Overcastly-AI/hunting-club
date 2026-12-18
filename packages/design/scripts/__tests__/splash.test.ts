// The cold-start splash (Design ruling, 2026-12-18): one muted dark-field mark for every theme,
// rendered from the logo master like every other icon. icons.test.ts keeps the committed PNG in
// sync with the generator; this checks what the phone shows: only the splash tokens, blended by
// antialiasing, and never the near-white line or full blaze.
import { Resvg } from '@resvg/resvg-js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rgbChannels } from '../../src/contrast';
import { APP_ICONS, LOGO_COLORS, logoMarkSvg, SPLASH_COLORS } from '../../src/logo';
import { darkTheme } from '../../src/theme';
import { renderAppIcon } from '../icons';

const SPLASH = APP_ICONS.find((icon) => icon.file === 'splash-icon.png')!;
const COMMITTED = readFileSync(
  join(__dirname, '..', '..', '..', '..', 'app', 'assets', SPLASH.file),
);

/** The committed PNG as the phone shows it: over the splash background, decoded by resvg. */
function shownPixels(): Uint8Array {
  const { size } = SPLASH;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="${SPLASH_COLORS.splashBg}"/><image width="${size}" height="${size}" image-rendering="optimizeSpeed" href="data:image/png;base64,${COMMITTED.toString('base64')}"/></svg>`;
  return new Resvg(svg).render().pixels;
}

/** A token's channels as bytes, as the PNG holds them. */
const bytes = (hex: string) => rgbChannels(hex).map((c) => Math.round(c * 255));

/** Whether `pixel` lies on the blend from the background to `ink` (antialiased edges). */
function isBlendOf(pixel: readonly number[], ink: string, tolerance = 2): boolean {
  const bg = bytes(SPLASH_COLORS.splashBg);
  const to = bytes(ink);
  const span = to.map((c, i) => c - bg[i]!);
  const share =
    span.reduce((sum, d, i) => sum + d * (pixel[i]! - bg[i]!), 0) /
    span.reduce((sum, d) => sum + d * d, 0);
  const t = Math.min(1, Math.max(0, share));
  return pixel.every((c, i) => Math.abs(c - (bg[i]! + t * span[i]!)) <= tolerance);
}

describe('splash colors', () => {
  it('are the plate, a dim line and a dim you', () => {
    expect(SPLASH_COLORS).toEqual({
      splashBg: darkTheme.colors.plate,
      splashLine: '#5C6660',
      splashYou: '#B85214',
    });
    expect(SPLASH_COLORS.splashBg).toBe('#121614');
  });

  it('draw the splash mark: the 4-contour master, no plate, the dim line and you', () => {
    expect(SPLASH.mark).toMatchObject({
      background: 'none',
      line: SPLASH_COLORS.splashLine,
      you: SPLASH_COLORS.splashYou,
    });
    const svg = logoMarkSvg(SPLASH.mark);
    expect(svg).toContain('mask=');
    expect(new Set(svg.match(/#[0-9A-Fa-f]{6}/g))).toEqual(
      new Set([SPLASH_COLORS.splashLine, SPLASH_COLORS.splashYou]),
    );
  });
});

describe(SPLASH.file, () => {
  // icons.test.ts checks the committed file is byte for byte the generator's output.
  it('is generated deterministically, 1024 square as before', () => {
    expect(renderAppIcon(SPLASH).equals(renderAppIcon(SPLASH))).toBe(true);
    expect(SPLASH.size).toBe(1024);
  });

  it('shows only the splash tokens and their antialiased blends', () => {
    const pixels = shownPixels();
    const inks = [SPLASH_COLORS.splashLine, SPLASH_COLORS.splashYou];
    const seen = new Set<string>();
    const stray: number[][] = [];
    for (let i = 0; i < pixels.length; i += 4) {
      const pixel = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
      if (pixels[i + 3] !== 255 || !inks.some((ink) => isBlendOf(pixel, ink))) stray.push(pixel);
      for (const ink of inks) if (bytes(ink).every((c, k) => c === pixel[k])) seen.add(ink);
    }
    expect(stray).toEqual([]);
    // Both inks appear at full strength; the near-white line and full blaze never do.
    expect(seen).toEqual(new Set(inks));
    expect(inks).not.toContain(LOGO_COLORS.logoLine);
    expect(inks).not.toContain(LOGO_COLORS.logoYou);
  });
});
