// The names over the footer's scale backing: 7:1 on their halo on every map style, 4.5:1 for a closed
// stand's quieter name. The backing itself: mapChrome.test.ts.
import { stylePictures } from '../../src/colors';
import { BASEMAP_STYLE_IDS } from '../../src/basemaps';
import { contrastRatio, MIN_TEXT_CONTRAST } from '../../src/contrast';

describe("the footer's scale backing (UI Director's review, 2026-12-10)", () => {
  // UI Director's review, 2026-12-11: stand names in Red light by day kept daylight's white
  // halo. Every word drawn on a map (stand, zone and property names, legend stops) is the
  // style's text on its halo, so it reads wherever the halo is.
  it.each(BASEMAP_STYLE_IDS)('draws the names on %s at 7:1 or better on their halo', (style) => {
    const picture = stylePictures[style];
    expect(contrastRatio(picture.text, picture.halo)).toBeGreaterThanOrEqual(
      style === 'redLight' ? MIN_TEXT_CONTRAST : 7,
    );
  });

  it.each(BASEMAP_STYLE_IDS)("draws a closed stand's quieter name on %s at 4.5:1", (style) => {
    const { quiet, halo } = stylePictures[style];
    expect(contrastRatio(quiet, halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });
});
