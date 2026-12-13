// The map chrome spec (mapChrome.ts) as CSS variables for the web surfaces, part of every
// page's root variables (css.ts tokenVariables).
import { mapChrome, sheetPeek } from './mapChrome';
import { sizes } from './sizes';

/** px, as the map chrome variables give sizes. */
const px = (n: number) => `${n}px`;

/** The map legend's, the chrome's fade and the map labels' `--map-chrome-*` variables. */
function mapLegendAndLabelVariables(): Record<string, string> {
  const { footer, legend, autoHide, labels } = mapChrome;
  return {
    '--map-chrome-legend-width': px(legend.width),
    '--map-chrome-legend-list-height': px(legend.listHeight),
    '--map-chrome-legend-swatch': px(legend.swatch),
    '--map-chrome-legend-strip': px(legend.strip),
    '--map-chrome-legend-line': px(legend.line),
    '--map-chrome-legend-dismiss': px(legend.dismiss),
    '--map-chrome-legend-head-pad': px(legend.head.pad),
    // Above the footer line: its clearance and its height, then the gap.
    '--map-chrome-legend-bottom': px(footer.clearance + footer.height + legend.gap),
    '--map-chrome-fade': `${autoHide.fadeMs}ms`,
    '--map-chrome-label-max-width': px(labels.maxWidth),
    '--map-chrome-label-max-height': px(labels.maxHeight),
    '--map-chrome-label-size': px(labels.text.size),
    '--map-chrome-label-weight': String(labels.text.weight),
    '--map-chrome-label-halo': px(labels.text.halo),
  };
}

/** The map chrome spec as `--map-chrome-*` variables (px and ms), e.g. `--map-chrome-pill-height`. */
export function mapChromeVariables(): Record<string, string> {
  const { inset, pill, stack, iconGroup, drawTool, drawBar, sheet, footer } = mapChrome;
  return {
    '--map-chrome-inset': px(inset),
    '--map-chrome-pill-height': px(pill.height),
    '--map-chrome-pill-max-width': px(pill.maxWidth),
    '--map-chrome-pill-width': px(pill.width),
    '--map-chrome-pill-card-width': px(pill.cardWidth),
    '--map-chrome-stack-button': px(stack.button),
    '--map-chrome-stack-gap': px(stack.gap),
    '--map-chrome-zoom-width': px(stack.zoomWidth),
    '--map-chrome-zoom-height': px(stack.zoomHeight),
    '--map-chrome-icon-cell': px(iconGroup.cell),
    '--map-chrome-sheet-handle': px(sheet.handleZone),
    '--map-chrome-grabber-width': px(sizes.grabberWidth),
    '--map-chrome-grabber-height': px(sizes.grabberHeight),
    '--map-chrome-grabber-top': px(sheet.grabber.top),
    '--map-chrome-sheet-peek': px(sheetPeek('web')),
    '--map-chrome-sheet-peek-editor': px(sheetPeek('webEditor')),
    '--map-chrome-draw-tool-width': px(drawTool.width),
    '--map-chrome-draw-tool-height': px(drawTool.height),
    '--map-chrome-draw-bar-pad': px(drawBar.pad),
    '--map-chrome-draw-bar-count': px(drawBar.count),
    '--map-chrome-sheet-half': `${sheet.detents.half * 100}%`,
    '--map-chrome-sheet-full': `${sheet.detents.full * 100}%`,
    '--map-chrome-sheet-side-width': px(sheet.side.width),
    // The tallest any phone sheet gets (dialogs, menus), as a share of the window.
    '--map-chrome-sheet-max': `${sheet.detents.full * 100}dvh`,
    '--map-chrome-footer-height': px(footer.height),
    ...mapLegendAndLabelVariables(),
  };
}
