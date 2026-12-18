import { basemapPalettes } from '@huntclub/design/basemaps';
import { mapPictures } from '@huntclub/design/colors';
import { mapChrome } from '@huntclub/design/mapChrome';

import { mapStylePicture, propertyLineLayers } from '../clubLayers';

const { width, casing } = mapChrome.lines.property;

describe('the property line paint (web and app alike)', () => {
  it('draws a whole dark casing, then the heavy stroke in the theme colour, round-joined', () => {
    const line = mapPictures.dark.line;
    expect(propertyLineLayers('club-line', line)).toEqual([
      {
        id: 'club-line-casing',
        type: 'line',
        source: 'club-line',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': line.casing, 'line-width': casing },
      },
      {
        id: 'club-line-stroke',
        type: 'line',
        source: 'club-line',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': line.stroke, 'line-width': width },
      },
    ]);
  });

  it('is never faded in a theme of its own, and never white, so it cannot read as a road on Hybrid', () => {
    for (const theme of ['dark', 'light', 'red'] as const) {
      const layers = propertyLineLayers('l', mapPictures[theme].line);
      for (const layer of layers) expect(layer.paint).not.toHaveProperty('line-opacity');
      expect(String(layers[1]!.paint!['line-color']).toUpperCase()).not.toMatch(
        /^#F{6}$|^#F4F2EA$|RGBA\(255, 255, 255/,
      );
    }
  });

  it("draws red light's reds in red light", () => {
    const [cased, stroke] = propertyLineLayers('l', mapPictures.red.line);
    expect(cased!.paint!['line-color']).toBe(mapPictures.red.line.casing);
    expect(stroke!.paint!['line-color']).toBe(mapPictures.red.line.stroke);
  });
});

describe('the property line paint (web and app alike)', () => {
  it("is dimmed on Night Scout by the style's own token (UI review 2026-12-09), on no other", () => {
    const dim = basemapPalettes.nightScout.propertyLine.opacity;
    expect(dim).toBeCloseTo(0.6);
    const night = propertyLineLayers('l', mapStylePicture('paper', 'dark').line);
    for (const layer of night) expect(layer.paint!['line-opacity']).toBe(dim);
    for (const [base, theme] of [
      ['imagery', 'dark'],
      ['paper', 'light'],
      ['paper', 'red'],
    ] as const)
      for (const layer of propertyLineLayers('l', mapStylePicture(base, theme).line))
        expect(layer.paint).not.toHaveProperty('line-opacity');
  });
});
