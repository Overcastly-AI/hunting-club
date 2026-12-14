// The shadcn controls and radii from the design tokens: Button and its touch hit area, the radii.
import { sizes } from '../../src/sizes';
import { uiControl, uiRadius } from '../../src/ui';

describe('shadcn tokens from theme.ts (redesign spec 1 to 3)', () => {
  it('draws controls to the spec: Button 36 desktop and 40 touch, hit area 48', () => {
    expect(uiControl.control).toEqual({ desktop: 36, touch: 40 });
    expect(uiControl.controlSm).toEqual({ desktop: 32, touch: 36 });
    expect(uiControl.controlLg).toEqual({ desktop: 40, touch: 44 });
    expect(uiControl.controlIcon).toEqual({ desktop: 36, touch: 40 });
    expect(uiControl.field).toEqual({ desktop: 36, touch: 44 });
    expect(uiControl.hit).toEqual({ desktop: 48, touch: 48 });
    expect(sizes.minTapTarget).toBe(48);
    // The hit area is never less than any touch control it surrounds.
    for (const [name, size] of Object.entries(uiControl))
      if (
        ![
          'tableRow',
          'listRow',
          'sidebar',
          'sidebarRail',
          'settingsColumn',
          'tabBar',
          'basemapThumbWidth',
          'basemapThumbHeight',
        ].includes(name)
      )
        expect(size.touch).toBeLessThanOrEqual(uiControl.hit.touch);
  });

  it('uses the spec radii: 8 base, 4, 6, 8, 12, and the drawn device frames', () => {
    expect(uiRadius).toEqual({
      base: 8,
      sm: 4,
      md: 6,
      lg: 8,
      xl: 12,
      device: 48,
      board: 28,
      full: 999,
    });
  });
});
