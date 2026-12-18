// Names give way to the sheet (sheetCovers): hidden on it, moved off it, or to the side clear of it.
import { placeMapLabels, sheetCovers, sheetLayout, sheetPeek } from '../../src/mapChrome';
import { deep, side } from './helpers/mapChrome';
import { covered, footerRow, map, peek } from './helpers/sheetNames';

describe('names give way to the sheet (sheetCovers)', () => {
  it("is the sheet and the footer line's row, as openMapInsets keeps them clear", () => {
    expect(covered).toEqual([
      { x: 0, y: map.height - peek, width: side.width, height: peek },
      {
        x: side.width,
        y: map.height - footerRow,
        width: map.width - side.width,
        height: footerRow,
      },
    ]);
    // Upright, over a bottom sheet: the sheet and the footer line's row above it.
    const upright = { width: 390, height: 701 };
    const bottom = sheetCovers(sheetLayout(upright, 'peek', 'app'), upright, { x: 0, y: 47 });
    expect(bottom).toEqual([
      { x: 0, y: 47 + 701 - sheetPeek('app'), width: 390, height: sheetPeek('app') },
      { x: 0, y: 47 + 701 - sheetPeek('app') - footerRow, width: 390, height: footerRow },
    ]);
  });

  it("hides a stand's name that would sit on the sheet, the selected one too", () => {
    // Creek Stand under the sheet's edge: its name, either side, is on the sheet.
    const creek = { id: 'creek', name: 'Creek Stand', x: side.width - 30, y: map.height - 40 };
    const onMap = { zones: [], mapWidth: map.width, zoom: deep };
    expect(placeMapLabels({ ...onMap, stands: [creek] }).stands.has('creek')).toBe(true);
    expect(placeMapLabels({ ...onMap, stands: [creek], covered }).stands.size).toBe(0);
    expect(
      placeMapLabels({ ...onMap, stands: [creek], selected: 'creek', covered }).stands.size,
    ).toBe(0);
    // Its target still joins a picker with a stand close to it.
    const near = { ...creek, id: 'near', x: creek.x + 10 };
    expect(placeMapLabels({ ...onMap, stands: [creek, near], covered }).groups.size).toBe(2);
    // Above the peek the map is open beside nothing: the name shows there.
    const above = { ...creek, id: 'above', y: 100 };
    expect(placeMapLabels({ ...onMap, stands: [above], covered }).stands.has('above')).toBe(true);
  });
});
