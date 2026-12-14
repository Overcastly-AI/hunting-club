// The sheet's peek on a short window: shorter on the web, the same one row in the app. The detents
// and snapping: mapSheet.test.ts.
import { mapChrome, sheetDetentHeights, sheetPeek } from '../../src/mapChrome';
import { sizes } from '../../src/sizes';

describe('the sheet', () => {
  it('on a short window: the web takes a shorter peek, the app the same one row', () => {
    const { handleZone, side } = mapChrome.sheet;
    // The web: just the grabber zone with its one line.
    expect(sheetPeek('web', true)).toBe(handleZone);
    expect(sheetPeek('web', true)).toBeLessThan(sheetPeek('web'));
    // The app: the same 88 px peek, its row in the 360 px side sheet.
    expect(sheetPeek('app', true)).toBe(sheetPeek('app'));
    expect(sheetPeek('editor', true)).toBe(sheetPeek('editor'));
    // Still under a tenth of an iPhone 15 on its side's map (851 by 345 above a 48 px tab bar).
    expect((side.width * sheetPeek('app', true)) / (851 * 345)).toBeLessThan(0.15);
    expect(sheetPeek('webEditor', true)).toBe(sheetPeek('webEditor'));
    for (const surface of ['web', 'app', 'editor', 'webEditor'] as const) {
      expect(sheetPeek(surface, true)).toBeGreaterThanOrEqual(sizes.minTapTarget);
      // Half is three quarters of the map, full the whole of it, beside the open map.
      expect(sheetDetentHeights(289, surface, true)).toEqual({
        peek: sheetPeek(surface, true),
        half: 217,
        full: 289,
      });
    }
  });
});
