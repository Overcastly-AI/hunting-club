// Red light (night): every drawn colour a dim red, the imagery greyed under its veil, and words
// and lines readable on the map. Its map pictures: themeRedLightMap.test.ts.
import { mapPictures } from '../../src/colors';
import { blendOver, contrastRatio, MIN_TEXT_CONTRAST, MIN_UI_CONTRAST } from '../../src/contrast';
import { RED_LIGHT_IMAGERY, HUD_ALPHA, HUD_TEXT_TOKENS, HUD_WORST_GROUND } from '../../src/theme';
import { lum, red, rgb } from './helpers/theme';

/** Everything red light draws: its tokens, the HUD fill and the map's picture. */
const drawn = [
  ...Object.entries(red.colors),
  ['hud', red.effects.hud.slice(0, 7)],
  ...Object.entries({
    text: mapPictures.red.text,
    halo: mapPictures.red.halo,
    backing: mapPictures.red.backing.slice(0, 7),
    you: mapPictures.red.you,
    ground: mapPictures.red.ground,
    line: mapPictures.red.line.stroke,
    lineCasing: mapPictures.red.line.casing,
    zone: mapPictures.red.zone.color,
    zoneHalo: mapPictures.red.zone.halo,
    shared: mapPictures.red.shared.color,
    sharedHalo: mapPictures.red.shared.halo,
    veil: RED_LIGHT_IMAGERY.veil,
    worstGround: HUD_WORST_GROUND.red,
  }),
] as [string, string][];

describe('red light (night)', () => {
  it.each(drawn)('draws %s (%s) as a red: never blue, never green, never grey-white', (_, hex) => {
    const [r, g, b] = rgb(hex) as [number, number, number];
    expect(b).toBeLessThanOrEqual(g);
    // A red leads; the near-black surfaces may lead only a little (they are almost black).
    expect(g).toBeLessThanOrEqual(Math.max(0.45 * r, 50));
    if (r > 50) expect(r).toBeGreaterThan(g);
  });

  it.each(drawn)('draws %s (%s) dim: nothing bright on the screen before dawn', (_, hex) => {
    // About a third of white at most (dark's text is 0.85, daylight's page 0.93).
    expect(lum(hex)).toBeLessThanOrEqual(0.35);
  });

  it('greys and dims the imagery under a red veil, and the HUD stays readable over it', () => {
    expect(RED_LIGHT_IMAGERY.saturation).toBe(-1);
    expect(RED_LIGHT_IMAGERY.brightnessMax).toBeLessThan(0.5);
    const hud = blendOver(red.colors.plate, HUD_WORST_GROUND.red, HUD_ALPHA);
    for (const fg of HUD_TEXT_TOKENS)
      expect(contrastRatio(red.colors[fg], hud)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });

  it('keeps words on the map readable on their halo, and the lines on their casing', () => {
    const p = mapPictures.red;
    expect(contrastRatio(p.text, p.halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    for (const mark of [p.line.stroke, p.zone.color, p.shared.color, p.you])
      expect(contrastRatio(mark, p.halo)).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
  });
});
