import { zoneOutline, basemapSwatch, colors, mapPlanColors, sharedMark } from '../../src/colors';
import { blendOver, contrastRatio, MIN_TEXT_CONTRAST } from '../../src/contrast';
import { PUBLIC_LAND_CLASSES, publicLand } from '../../src/publicLand';
import { themes } from '../../src/theme';
import { deltaE2000, seenDifference, VISIONS } from '../colorVision';

/** The least CIEDE2000 between any two classes, for every kind of colour vision. */
const MIN_CLASS_DIFFERENCE = 15;
/** The CIEDE2000 difference most eyes just notice (Sharma 2003). */
const JUST_NOTICEABLE = 2.3;

const pairs = PUBLIC_LAND_CLASSES.flatMap((a, i) =>
  PUBLIC_LAND_CLASSES.slice(i + 1).map((b) => [a, b] as const),
);

describe('the colour-vision helper', () => {
  it('measures CIEDE2000 as its published test pairs do', () => {
    // Sharma, Wu and Dalal (2005), pairs 1 and 17.
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(deltaE2000([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 3);
  });

  it("finds what PAD-US's own colours lose under deuteranopia", () => {
    // Forest Service and private conservation, as the service fills them.
    expect(seenDifference('#89BD2A', '#E68D45', 'normal')).toBeGreaterThan(MIN_CLASS_DIFFERENCE);
    expect(seenDifference('#89BD2A', '#E68D45', 'deutan')).toBeLessThan(5);
  });
});

describe('public land palette', () => {
  it.each(VISIONS)('keeps every two classes %s at least 15 apart', (vision) => {
    const close = pairs
      .map(([a, b]) => ({
        pair: `${a}/${b}`,
        difference: seenDifference(publicLand.colors[a], publicLand.colors[b], vision),
      }))
      .filter(({ difference }) => difference < MIN_CLASS_DIFFERENCE);
    expect(close).toEqual([]);
  });

  it("is none of the map's own marks: blaze orange, the area violet or the shared pink", () => {
    for (const id of PUBLIC_LAND_CLASSES)
      for (const mark of [colors.accent, zoneOutline.color, sharedMark.color])
        expect(seenDifference(publicLand.colors[id], mark, 'normal')).toBeGreaterThan(
          MIN_CLASS_DIFFERENCE,
        );
  });

  // The wash is only a tint (UI review 2026-12-08: the imagery must read through it), never under
  // the just-noticeable difference on any ground; the whole-colour edge carries the boundary.
  it('shows over the ground (fields, timber, water): its edge clearly, its fill as a wash', () => {
    for (const id of PUBLIC_LAND_CLASSES)
      for (const ground of [basemapSwatch.field, mapPlanColors.mapGround, basemapSwatch.water]) {
        const color = publicLand.colors[id];
        expect(seenDifference(color, ground, 'normal')).toBeGreaterThan(MIN_CLASS_DIFFERENCE);
        const filled = blendOver(color, ground, publicLand.fillOpacity);
        expect(seenDifference(filled, ground, 'normal')).toBeGreaterThan(JUST_NOTICEABLE);
      }
  });

  it('draws a crisp 1.5 px edge and a 15 to 20% wash, so the aerial shows (UI review 2026-12-08)', () => {
    expect(publicLand.edgeWidth).toBe(1.5);
    expect(publicLand.fillOpacity).toBeGreaterThanOrEqual(0.15);
    expect(publicLand.fillOpacity).toBeLessThanOrEqual(0.2);
  });

  it("names the colours in map text that reads at 4.5:1 on its halo, in both themes' maps", () => {
    // The legend's words are map text (the same picture in both themes).
    expect(contrastRatio(colors.text, colors.mapHalo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    for (const theme of Object.values(themes))
      expect(contrastRatio(theme.colors.text, theme.colors.plate)).toBeGreaterThanOrEqual(
        MIN_TEXT_CONTRAST,
      );
  });
});
