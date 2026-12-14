// Red light (night) on the map: the legend swatch drawn as the map draws the imagery, dark and
// daylight unchanged, and a dark theme to the platform.
import { colors, imageryColor, imageryVeil, mapPictures } from '../../src/colors';
import { blendOver } from '../../src/contrast';
import { HUD_WORST_GROUND } from '../../src/theme';
import { lum, red, rgb } from './helpers/theme';

describe('red light (night)', () => {
  it('draws a legend swatch of the imagery the way the map draws that imagery', () => {
    expect(imageryColor('#3D80D6', mapPictures.dark)).toBe('#3D80D6');
    expect(imageryColor('#FFFFFF', mapPictures.red)).toBe(HUD_WORST_GROUND.red);
    for (const swatch of ['#3D80D6', '#F2D21B', '#8FD8CE', '#000000']) {
      const [r, g, b] = rgb(imageryColor(swatch, mapPictures.red)) as [number, number, number];
      expect(b).toBeLessThanOrEqual(g);
      expect(r).toBeGreaterThan(g);
      expect(lum(imageryColor(swatch, mapPictures.red))).toBeLessThanOrEqual(0.35);
    }
    expect(imageryVeil(mapPictures.dark)).toBeNull();
    // A white thumbnail under the veil comes out no brighter than the map's brightest ground.
    const veil = imageryVeil(mapPictures.red)!;
    expect(lum(blendOver(veil.color, '#FFFFFF', veil.opacity))).toBeLessThanOrEqual(
      lum(HUD_WORST_GROUND.red) + 0.01,
    );
  });

  it('draws dark and daylight maps the same picture, as before', () => {
    expect(mapPictures.light).toBe(mapPictures.dark);
    expect(mapPictures.dark).toMatchObject({
      text: colors.text,
      halo: colors.mapHalo,
      you: colors.accent,
      imagery: null,
    });
  });

  it('is a dark theme to the platform (status bar, keyboards)', () => {
    expect(red.colorScheme).toBe('dark');
  });
});
