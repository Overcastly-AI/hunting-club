// The map beside a side sheet: the same room however tall the sheet, the open map beside it, and
// the cross over most of the map. The sheet's own layout: mapSideSheet.test.ts.
import { mapChrome, openMapInsets, sheetLayout } from '../../src/mapChrome';
import { PHONE_VIEWPORTS } from '../../src/phones';
import { side } from './helpers/mapChrome';
import { map } from './helpers/sideSheet';

describe('the sheet on a short window: a side sheet', () => {
  it('taller than its peek, the map keeps the same room (it never refits) and the pill moves once it reaches it', () => {
    const half = sheetLayout(map, 'half', 'web', true);
    // Three quarters of the map at half (half of 239 px showed two rows), the whole map at full.
    expect(half.rect.height).toBe(Math.round(239 * side.half));
    expect(side.half).toBe(0.75);
    expect(half.room).toEqual(sheetLayout(map, 'peek', 'web', true).room);
    // It reaches the pill's row, so the pill moves beside it.
    expect(half.pillShift).toBe(side.width);
    const full = sheetLayout(map, 'full', 'web', true);
    expect(full.rect).toEqual({ x: 0, y: 0, width: side.width, height: map.height });
    expect(full).toMatchObject({ covers: false, pillShift: side.width });
    // While dragged: the pill moves as soon as the sheet's top passes the pill's bottom.
    const pillRoom = 2 * mapChrome.inset + mapChrome.pill.height;
    expect(sheetLayout(map, 'half', 'web', true, map.height - pillRoom).pillShift).toBe(0);
    expect(sheetLayout(map, 'half', 'web', true, map.height - pillRoom + 1).pillShift).toBe(
      side.width,
    );
  });

  it('leaves the open map beside it, the whole height, the pill over its column (openMapInsets)', () => {
    const top = mapChrome.inset + mapChrome.pill.height;
    const pad = 36;
    // The pill fits in the sheet's column, so the open map beside it runs from the top.
    expect(mapChrome.inset + mapChrome.pill.maxWidth).toBeLessThan(side.width);
    expect(openMapInsets(sheetLayout(map, 'peek', 'web', true), { top, pad })).toEqual({
      top: pad,
      right: pad,
      bottom: pad,
      left: side.width + pad,
    });
    // A pill as wide as the map (the app editor's) keeps the top clear at the peek too.
    expect(
      openMapInsets(sheetLayout(map, 'peek', 'web', true), { top, pad, pillWidth: map.width }).top,
    ).toBe(top + pad);
    // Raised, it reaches the pill, which moves beside it: the map keeps clear under the pill.
    for (const detent of ['half', 'full'] as const)
      expect(openMapInsets(sheetLayout(map, detent, 'web', true), { top, pad }).top).toBe(
        top + pad,
      );
    // A 239 px map keeps 167 px open for the property, not the 59 above the peek row.
    const open = openMapInsets(sheetLayout(map, 'peek', 'web', true), { top, pad });
    expect(map.height - open.top - open.bottom).toBe(167);
  });

  it('leaves the cross most of the map beside it', () => {
    for (const phone of [PHONE_VIEWPORTS.iphone15Landscape, PHONE_VIEWPORTS.proMaxLandscape])
      expect(side.width).toBeLessThan(phone.width / 2);
  });
});
