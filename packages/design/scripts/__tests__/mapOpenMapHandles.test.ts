// The open map keeps an editor's corner handles off the footer line at every layout (UAT
// 2026-12-10, iPhone SE). The insets themselves: mapOpenMap.test.ts.
import { mapChrome, EDIT_PADDING, openMapInsets, sheetLayout } from '../../src/mapChrome';
import { PHONE_VIEWPORTS } from '../../src/phones';
import { sizes } from '../../src/sizes';
import { row, top } from './helpers/openMap';

describe('the open map (openMapInsets)', () => {
  it("keeps an editor's corner handles off the footer line at every layout (UAT 2026-12-10, SE)", () => {
    const se = PHONE_VIEWPORTS.sePortrait;
    const pad = EDIT_PADDING;
    const layouts = [
      null,
      ...(['peek', 'half'] as const).map((d) => sheetLayout(se, d, 'webEditor')),
      ...(['peek', 'half'] as const).map((d) => sheetLayout(se, d, 'editor')),
      sheetLayout({ width: 734, height: 239 }, 'peek', 'webEditor', true),
    ];
    for (const layout of layouts) {
      const lift = layout?.footer.lift ?? 0;
      const bottom = openMapInsets(layout, { top, pad, handles: true }).bottom;
      // The fitted bottom keeps the footer's whole height (scale bar, backing, credit) and pad.
      expect(bottom).toBeGreaterThanOrEqual(lift + row + pad);
      expect(bottom - lift).toBeGreaterThanOrEqual(mapChrome.footer.height);
      // A bottom corner's 48 px target ends above the footer line's row.
      expect(bottom - sizes.minTapTarget / 2).toBeGreaterThanOrEqual(lift + row);
    }
    // Pad above the footer row as below the pill: the fit centres on the cross (pad 0).
    const peek = sheetLayout(se, 'peek', 'webEditor');
    const fit = openMapInsets(peek, { top, pad, handles: true });
    const cross = openMapInsets(peek, { top, pad: 0 });
    expect(fit.bottom - cross.bottom).toBe(fit.top - cross.top);
  });
});
