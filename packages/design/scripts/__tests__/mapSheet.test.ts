// The map's sheet: its detents and peeks, a peek measured taller, and how it snaps.
import { textScale } from '../../src/type';
import {
  mapChrome,
  FOOTER_ROW,
  openMapInsets,
  sheetCovers,
  sheetDetentHeights,
  sheetLayout,
  sheetPeek,
  snapDetent,
} from '../../src/mapChrome';
import { uiControl } from '../../src/ui';
import { sizes } from '../../src/sizes';

const heights = sheetDetentHeights(700);

describe('the sheet', () => {
  it('has a fixed peek and half and full of the map', () => {
    expect(heights).toEqual({ peek: mapChrome.sheet.detents.peek, half: 350, full: 616 });
    expect(sheetDetentHeights(50).half).toBe(mapChrome.sheet.detents.peek);
  });

  it("has one peek per surface: the app's is the grabber band over its one 48 px row (88)", () => {
    const { peekBySurface, handleZone, grabber, actionRow, editorToolRow, detents } =
      mapChrome.sheet;
    expect(detents.peek).toBe(sheetPeek('web'));
    expect(sheetPeek('web')).toBe(peekBySurface.web.tall);
    // Redesign spec 6.8: grabber 6 from the top, 10 to the row, the 48 row, 20 under it.
    expect(sheetPeek('app')).toBe(88);
    expect(grabber.top + sizes.grabberHeight + grabber.gap + actionRow).toBeLessThan(88);
    expect(actionRow).toBe(sizes.minTapTarget);
    // The club map editor keeps its grabber zone over its tool row.
    expect(sheetPeek('editor')).toBe(handleZone + editorToolRow);
    // The web's editors: the draw bar's count line over its tools, the touch Show more beside them.
    const { drawBar, drawTool } = mapChrome;
    expect(sheetPeek('webEditor')).toBe(drawBar.pad + drawBar.count + drawTool.height);
    // The count's one label line, at the row's foot, clears the grabber.
    expect(drawBar.pad + drawBar.count - textScale.label.lineHeight).toBeGreaterThan(
      grabber.top + sizes.grabberHeight,
    );
    // Show more is in the peek, every target 48 px or more.
    expect(drawBar.pad + uiControl.controlIconSm.touch).toBeLessThanOrEqual(sheetPeek('webEditor'));
    expect(drawTool.height).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(sheetDetentHeights(700, 'app')).toEqual({
      peek: sheetPeek('app'),
      half: 350,
      full: 616,
    });
  });
});

describe('a peek measured taller (UAT 2026-12-11: checked in, the status on two lines)', () => {
  const grown = sheetPeek('app') + 36;

  it('takes the measured peek, never cut, and never less than the spec', () => {
    const heights = sheetDetentHeights(700, 'app', false, grown);
    expect(heights.peek).toBe(grown);
    expect(heights.half).toBe(350);
    expect(sheetDetentHeights(700, 'app', false, 40).peek).toBe(sheetPeek('app'));
    // Above a short map's half the peek still wins.
    expect(sheetDetentHeights(150, 'app', false, grown).half).toBe(grown);
  });

  it('lifts the footer line and the open map by the measured peek (sheetLayout, openMapInsets)', () => {
    const map = { width: 390, height: 701 };
    const heights = sheetDetentHeights(map.height, 'app', false, grown);
    const layout = sheetLayout(map, 'peek', 'app', false, heights.peek);
    expect(layout.footer.lift).toBe(grown);
    expect(layout.rect.y).toBe(map.height - grown);
    const room = openMapInsets(layout, { top: 0, pad: 0 });
    expect(room.bottom).toBe(grown + FOOTER_ROW);
    // The footer line's row sits wholly above the sheet's top edge.
    const [, row] = sheetCovers(layout, map);
    expect(row!.y + row!.height).toBe(layout.rect.y);
  });
});

describe('the sheet, snapping', () => {
  const heights = sheetDetentHeights(700);

  it('snaps a slow release to the nearest detent', () => {
    expect(snapDetent(heights, 'peek', 100, 0)).toBe('peek');
    expect(snapDetent(heights, 'peek', 300, 0.1)).toBe('half');
    expect(snapDetent(heights, 'half', 560, -0.2)).toBe('full');
  });

  it('moves a flick one detent its way, never past the ends', () => {
    const flick = mapChrome.sheet.flickVelocity + 0.1;
    expect(snapDetent(heights, 'peek', 90, -flick)).toBe('half');
    expect(snapDetent(heights, 'half', 340, -flick)).toBe('full');
    expect(snapDetent(heights, 'full', 600, flick)).toBe('half');
    expect(snapDetent(heights, 'peek', 64, flick)).toBe('peek');
    expect(snapDetent(heights, 'full', 616, -flick)).toBe('full');
  });
});
