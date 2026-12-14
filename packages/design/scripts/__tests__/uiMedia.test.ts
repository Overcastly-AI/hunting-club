// The shadcn stylesheet's media and layers: touch sizes, the tab bar and sidebar split, Tailwind's
// cleared defaults and the layer order.
import {
  CSS_LAYER_ORDER,
  layerCss,
  SIDEBAR_MEDIA,
  TAB_BAR_MEDIA,
  TOUCH_MEDIA,
  uiThemeCss,
} from '../../src/ui';

describe('shadcn tokens from theme.ts (redesign spec 1 to 3)', () => {
  it('puts touch sizes under the touch media (below desktop width, or any coarse pointer)', () => {
    expect(TOUCH_MEDIA).toBe('(max-width: 1023px), (pointer: coarse)');
    expect(uiThemeCss()).toContain(`@media ${TOUCH_MEDIA} {`);
    // The block form keeps both queries (the one-line form drops all but the first).
    expect(uiThemeCss()).toContain(
      `@custom-variant touch {\n  @media ${TOUCH_MEDIA} {\n    @slot;`,
    );
    expect(uiThemeCss()).toContain('@utility hit {');
  });

  it('splits the admin shell between the tab bar and the sidebar, with no width or height in both or neither', () => {
    expect(TAB_BAR_MEDIA).toBe('(max-width: 639px), (max-width: 1023px) and (max-height: 479px)');
    expect(uiThemeCss()).toContain(`@custom-variant docked {\n  @media ${SIDEBAR_MEDIA} {`);
    // The two queries, read by hand for every width and height that matters.
    const tabBar = (w: number, h: number) => w <= 639 || (w <= 1023 && h <= 479);
    const sidebar = (w: number, h: number) => w >= 1024 || (w >= 640 && h >= 480);
    for (const w of [320, 639, 640, 768, 851, 1023, 1024, 1280])
      for (const h of [393, 479, 480, 667, 1024]) expect(tabBar(w, h)).toBe(!sidebar(w, h));
    expect(SIDEBAR_MEDIA).toBe('(min-width: 1024px), (min-width: 640px) and (min-height: 480px)');
  });

  it('clears Tailwind palette, type, radius and shadow defaults, so only tokens exist', () => {
    const css = uiThemeCss();
    for (const ns of ['color', 'text', 'radius', 'shadow', 'font-weight'])
      expect(css).toContain(`--${ns}-*: initial;`);
    expect(css).not.toMatch(/wdth|font-stretch: (?!100%)/);
  });

  it('layers the base between preflight and the utilities, with no old stylesheet layer', () => {
    expect(CSS_LAYER_ORDER).toBe('@layer theme, base, components, utilities;');
    expect(layerCss('base', 'a{}')).toBe(`${CSS_LAYER_ORDER}\n@layer base {\na{}\n}\n`);
  });
});
