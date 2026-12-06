import { BASEMAP_STYLE_IDS, basemapPalettes, basemapText } from '../../src/basemaps';
import { contrastRatio, MIN_TEXT_CONTRAST } from '../../src/contrast';

describe('basemap palettes', () => {
  it.each(BASEMAP_STYLE_IDS)('%s names read at 4.5:1 on their halo', (id) => {
    const { label, water } = basemapPalettes[id];
    expect(contrastRatio(label.text, label.halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect(contrastRatio(water.label, label.halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });

  it('only Topo is light paper (the property line takes its stronger stroke there)', () => {
    expect(BASEMAP_STYLE_IDS.filter((id) => basemapPalettes[id].light)).toEqual(['topo']);
  });

  it('only Hybrid paints the aerial; the others draw cover on their own paper', () => {
    for (const id of BASEMAP_STYLE_IDS) {
      expect(basemapPalettes[id].imagery === null).toBe(id !== 'hybrid');
      expect(basemapPalettes[id].cover === null).toBe(id === 'hybrid');
    }
  });

  it('never draws a name under the map minimum of 13 px', () => {
    expect(Math.min(basemapText.min, basemapText.town, basemapText.city)).toBeGreaterThanOrEqual(
      13,
    );
  });
});
