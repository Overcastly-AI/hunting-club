// The shadcn type and widths from the design tokens: no text under 13 px, the phone headline,
// Tailwind's container widths, and no one-off size in the web admin, the site or the kit.
import { matchesInSources } from './helpers/sources';
import { PHONE_MEDIA } from '../../src/cssTokens';
import { fontSize } from '../../src/type';
import { uiContainer } from '../../src/containers';
import { LOGO_LOCKUP, UI_BRAND_WEIGHT } from '../../src/logo';
import { UI_MIN_TEXT, uiFontWeight, uiTextScale, uiThemeCss } from '../../src/ui';

describe('shadcn tokens from theme.ts (redesign spec 1 to 3)', () => {
  it('sets no text under 13 px, body 16, and words at 400, 500 and 600 only', () => {
    for (const [name, style] of Object.entries(uiTextScale)) {
      expect(style.size.desktop).toBeGreaterThanOrEqual(UI_MIN_TEXT);
      expect(style.size.touch).toBeGreaterThanOrEqual(UI_MIN_TEXT);
      if (name !== 'brand') expect(Object.values(uiFontWeight)).toContain(style.weight);
    }
    expect(UI_MIN_TEXT).toBe(13);
    expect(uiTextScale.body.size).toEqual({ desktop: 16, touch: 16 });
    expect(uiTextScale.field.size.touch).toBe(16);
  });

  it('sets the wordmark, and only it, at the brand weight the web lockup uses (800)', () => {
    // Design and UI Director, review of #556: the app's wordmark matches the web brand's weight.
    expect(uiTextScale.brand.weight).toBe(UI_BRAND_WEIGHT);
    expect(LOGO_LOCKUP.weight).toBe(UI_BRAND_WEIGHT);
    expect(UI_BRAND_WEIGHT).toBe(800);
    expect(uiThemeCss()).toContain('--text-brand--font-weight: 800;');
  });

  it('sets the site headline about 30 on a phone, from the one phone step, in theme.css', () => {
    // Regression (UAT 12-03): the kit's display token had only desktop and touch sizes (36).
    expect(uiTextScale.display.phone).toEqual({ size: fontSize.displayPhone, lineHeight: 36 });
    expect(fontSize.displayPhone).toBe(30);
    expect(uiThemeCss()).toContain(
      `@media ${PHONE_MEDIA} {\n  :root {\n    --ui-text-display: 1.875rem;\n    --ui-text-display-lh: 2.25rem;\n  }\n}`,
    );
  });

  it('gives Tailwind one set of container widths, ours, with its own scale cleared', () => {
    const css = uiThemeCss();
    expect(css).toContain('--container-*: initial;');
    for (const [name, width] of Object.entries(uiContainer))
      expect(css).toContain(`--container-${name}: ${width};`);
    // Every width a rem or a measure in characters: never a px one-off.
    for (const width of Object.values(uiContainer)) expect(width).toMatch(/^[\d.]+(rem|ch)$/);
  });

  it('leaves the web admin, the site and the kit no one-off type size, radius or width', () => {
    // A literal size in a class (`text-[15px]`, `rounded-[10px]`, `max-w-[480px]`, `w-[min(22rem,`)
    // or Tailwind's cleared container names: each has a token (uiTextScale, uiRadius, uiContainer).
    const ONE_OFF =
      /\b(?:text|rounded(?:-[trbl]{1,2})?|tracking|leading|max-w|min-w|w)-\[(?:min\()?[\d.]+(?:px|rem|em|ch)\b|\bmax-w-(?:xs|sm|md|lg|xl|[2-7]xl)\b/g;
    const found = matchesInSources(['web/src', 'site/src', 'packages/ui/src'], ONE_OFF);
    expect(found).toEqual([]);
  });
});
