// The open map: the footer line beside a side sheet, and the insets openMapInsets keeps clear.
import { mapChrome, footerLineWidth, openMapInsets, sheetLayout } from '../../src/mapChrome';
import { row, top } from './helpers/openMap';

describe('the footer line beside a side sheet (footerLineWidth)', () => {
  it("runs inside the inset, less the side sheet's column (UAT 2026-12-11, landscape)", () => {
    expect(footerLineWidth(390)).toBe(390 - 2 * mapChrome.inset);
    for (const [width, height] of [
      [667, 375],
      [852, 393],
      [734, 343],
    ] as const) {
      const { footer } = sheetLayout({ width, height }, 'peek', 'web', true);
      expect(footer.shift).toBe(mapChrome.sheet.side.width);
      expect(footerLineWidth(width, footer.shift)).toBe(
        width - mapChrome.sheet.side.width - 2 * mapChrome.inset,
      );
      // Inside the map from where the line starts beside the sheet.
      expect(mapChrome.inset + footer.shift + footerLineWidth(width, footer.shift)).toBe(
        width - mapChrome.inset,
      );
    }
    expect(footerLineWidth(100, 360)).toBe(0);
  });
});

describe('the open map (openMapInsets)', () => {
  it("over a bottom sheet keeps the footer line's row clear above it, and pad from the rest", () => {
    const peek = sheetLayout({ width: 390, height: 724 }, 'peek');
    expect(openMapInsets(peek, { top, pad: 36 })).toEqual({
      top: top + 36,
      right: 36,
      bottom: peek.rect.height + row,
      left: 36,
    });
  });

  it('beside a desktop panel (no sheet) keeps only the footer line clear, and pad', () => {
    expect(openMapInsets(null, { top: 0, pad: 48 })).toEqual({
      top: 48,
      right: 48,
      bottom: 48,
      left: 48,
    });
    expect(openMapInsets(null, { top: 0, pad: 12 }).bottom).toBe(row);
  });

  it('keeps sheetGap beside a side sheet, pad elsewhere', () => {
    const layout = sheetLayout({ width: 734, height: 239 }, 'peek', 'web', true);
    expect(openMapInsets(layout, { top, pad: 48, sheetGap: 12 }).left).toBe(
      mapChrome.sheet.side.width + 12,
    );
  });
});
