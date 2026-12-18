// Names moved off the sheet: to the side clear of it, a zone's up off the footer line's row, and a
// hunter's plate only while their marker is clear. Hidden on it: mapSheetNames.test.ts.
import {
  placeMapLabels,
  plateClear,
  rectsOverlap,
  sheetCovers,
  sheetLayout,
  standLabelCandidate,
  standLabelLayout,
} from '../../src/mapChrome';
import { deep, side } from './helpers/mapChrome';
import { covered, footerRow, map, peek } from './helpers/sheetNames';

describe('names give way to the sheet (sheetCovers)', () => {
  it('puts a name on the side clear of the sheet', () => {
    // Just right of the sheet, where the right would run off a narrow map: right, clear of it.
    const narrow = { width: side.width + 120, height: 345 };
    const besideSheet = sheetCovers(sheetLayout(narrow, 'full', 'app', true), narrow);
    const east = { id: 'east', name: 'Big Oak Ladder', x: side.width + 40, y: 200 };
    expect(standLabelLayout({ name: east.name, x: east.x, mapWidth: narrow.width }).side).toBe(
      'left',
    );
    expect(standLabelLayout({ ...east, mapWidth: narrow.width, covered: besideSheet }).side).toBe(
      'right',
    );
    const label = standLabelCandidate({
      ...east,
      mapWidth: narrow.width,
      covered: besideSheet,
    }).label;
    expect(besideSheet.some((r) => rectsOverlap(r, label))).toBe(false);
  });

  it("moves a zone's name up off the footer line's row, or hides it on the sheet", () => {
    const low = { id: 'low', name: 'Bottom Field', x: 600, y: map.height - footerRow - 30 };
    // Its name in the middle of the peek: no move within one tap target clears it.
    const under = { id: 'under', name: 'North 40', x: 150, y: map.height - peek / 2 - 20 };
    const { zones } = placeMapLabels({
      stands: [],
      zones: [low, under],
      mapWidth: map.width,
      zoom: deep,
      covered,
    });
    expect(zones.has('under')).toBe(false);
    expect(covered.some((r) => rectsOverlap(r, zones.get('low')!.rect))).toBe(false);
  });

  it("keeps a hunter's plate only while the hunter's marker is clear of the sheet", () => {
    expect(plateClear(side.width + 30, 200, covered)).toBe(true);
    expect(plateClear(side.width - 30, map.height - 40, covered)).toBe(false);
    expect(plateClear(600, map.height - 10, covered)).toBe(false);
    expect(plateClear(600, map.height - 10, [])).toBe(true);
  });
});
