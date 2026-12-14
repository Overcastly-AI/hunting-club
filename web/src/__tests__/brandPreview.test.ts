// @vitest-environment node
// The brand's preview sheet (scripts/brand/preview.ts): every committed logo asset on one page,
// in Archivo, its colors the theme's and the logo's own tokens only.
import {
  ANDROID_SMALL_FOREGROUNDS,
  darkTheme,
  FAVICON_ICO,
  lightTheme,
  LOGO_COLORS,
} from '@huntclub/design';
import { APP_NAME } from '@huntclub/shared/app';
import { previewHtml } from '../../scripts/brand/preview';

const html = previewHtml();

it('is one page in Archivo, inlined', () => {
  expect(html.startsWith('<!doctype html>')).toBe(true);
  expect(html.endsWith('</body></html>')).toBe(true);
  expect(html).toContain('@font-face{font-family:Archivo;src:url(data:font/woff2;base64,');
  expect(html).toContain(`<h1>${APP_NAME} logo: full set</h1>`);
});

it('draws every size of the strip on both wallpapers', () => {
  for (const size of [180, 120, 87, 58, 40])
    expect(html.split(`width="${size}" height="${size}"`).length - 1).toBeGreaterThanOrEqual(2);
  expect(html.match(/class="strip"/g)).toHaveLength(2);
});

it('shows every favicon at actual size and 8x, and each small Android foreground', () => {
  for (const { size } of FAVICON_ICO.images) {
    expect(html).toContain(`<figcaption>${size} px at 8x</figcaption>`);
    expect(html).toContain(`<figcaption>${size}</figcaption>`);
  }
  for (const { density } of ANDROID_SMALL_FOREGROUNDS)
    expect(html).toContain(`Android ${density} (`);
});

it('uses only the theme and logo tokens for its colors', () => {
  const tokens = new Set(
    [
      ...Object.values(lightTheme.colors),
      ...Object.values(darkTheme.colors),
      ...Object.values(LOGO_COLORS),
    ].map((value) => String(value).toLowerCase()),
  );
  // Colors written into the sheet's own markup and rules (not inside the inlined pictures).
  const sheet = html.replace(/data:[^"')]+/g, '');
  const colors = sheet.match(/#[0-9a-f]{6}\b/gi) ?? [];
  expect(colors.length).toBeGreaterThan(0);
  for (const color of colors) expect(tokens, color).toContain(color.toLowerCase());
});
