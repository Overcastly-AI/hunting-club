// The lines on the map: the property line, a club zone's outline and a shape shared in a direct
// message, each readable on every ground and never another mark.
import {
  zoneOutline,
  boundary,
  colors,
  mapPictures,
  publicLand,
  sharedMark,
} from '../../src/colors';
import { DARK_GROUNDS, TOPO_GROUNDS } from '../../src/testing';
import { contrastRatio } from '../../src/contrast';
import { mapChrome } from '../../src/mapChrome';

describe('the property line', () => {
  const line = mapPictures.dark.line;

  const { width, casing } = mapChrome.lines.property;

  it('is heavy, over a casing at least 1.5 px wider each side', () => {
    expect(width).toBeGreaterThanOrEqual(4);
    expect(casing).toBeGreaterThanOrEqual(width + 2 * 1.5);
  });

  it('reads on its casing, and the casing on the paper and the aerial alike', () => {
    expect(contrastRatio(line.stroke, line.casing)).toBeGreaterThanOrEqual(7);
    for (const ground of [...TOPO_GROUNDS, ...DARK_GROUNDS])
      expect(
        Math.max(contrastRatio(line.casing, ground), contrastRatio(line.stroke, ground)),
      ).toBeGreaterThanOrEqual(3);
  });

  it('is its own bright colour: never white like a road, nor any other mark', () => {
    for (const other of [
      '#FFFFFF',
      boundary.stroke,
      zoneOutline.color,
      sharedMark.color,
      colors.accent,
      colors.alert,
      colors.help,
      colors.wind,
      ...Object.values(publicLand.colors),
    ])
      expect(line.stroke.toUpperCase()).not.toBe(other.toUpperCase());
    // Bright: far from white yet as light as a highlight.
    expect(contrastRatio(line.stroke, '#000000')).toBeGreaterThanOrEqual(15);
    expect(mapPictures.light.line).toEqual(line);
  });
});

describe('a club zone outline', () => {
  it('is one 2 px dashed line over a wider light halo, with a 10 to 15% wash', () => {
    expect(zoneOutline.width).toBe(2);
    expect(zoneOutline.dash).toBeGreaterThan(zoneOutline.width);
    expect(zoneOutline.gap).toBeGreaterThan(0);
    expect(zoneOutline.halo.width).toBeGreaterThan(zoneOutline.width);
    expect(zoneOutline.fillOpacity).toBeGreaterThanOrEqual(0.1);
    expect(zoneOutline.fillOpacity).toBeLessThanOrEqual(0.15);
  });

  it('reads against its halo, and on Topo paper where the halo vanishes', () => {
    expect(contrastRatio(zoneOutline.color, zoneOutline.halo.color)).toBeGreaterThanOrEqual(3);
    for (const ground of TOPO_GROUNDS)
      expect(contrastRatio(zoneOutline.color, ground)).toBeGreaterThanOrEqual(3);
  });

  it('is not the property line', () => {
    expect(zoneOutline.color).not.toBe(mapPictures.dark.line.stroke);
    expect(zoneOutline.color).not.toBe(boundary.stroke);
  });

  it('lays its dashes over the zooms a club is framed and named at', () => {
    const { min, max } = zoneOutline.dashZooms;
    expect(Number.isInteger(min) && Number.isInteger(max)).toBe(true);
    // A club's whole ground is framed at zoom 13.5 to 14.5, and names show from labels.minZoom.
    expect(min).toBeLessThan(mapChrome.labels.minZoom);
    expect(max).toBeGreaterThan(14.5);
  });
});

describe('a shape shared in a direct message', () => {
  it('reads against its dark halo and on Topo paper', () => {
    expect(contrastRatio(sharedMark.color, sharedMark.halo.color)).toBeGreaterThanOrEqual(3);
    for (const ground of TOPO_GROUNDS)
      expect(contrastRatio(sharedMark.color, ground)).toBeGreaterThanOrEqual(3);
    expect(sharedMark.halo.width).toBeGreaterThan(sharedMark.width);
  });

  it('is never a club symbol: not the zone violet, the property line, you or an alert', () => {
    for (const club of [
      zoneOutline.color,
      mapPictures.dark.line.stroke,
      colors.accent,
      colors.alert,
      colors.help,
    ])
      expect(sharedMark.color).not.toBe(club);
    // Solid over a dark halo, where a club zone is dashed over a light one.
    expect(sharedMark.halo.color).not.toBe(zoneOutline.halo.color);
    expect(sharedMark.width).not.toBe(zoneOutline.width);
  });
});
