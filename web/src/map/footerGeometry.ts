// The footer line's geometry: the scale bar, its length and the credit share one line.
import { mapChrome } from '@huntclub/design';
import { CREDIT_FIT } from '@huntclub/shared';
import { LABEL } from './mapLabels';

/** The scale bar (mapChrome.scale): it shares the footer line with its length and the credit. */
export const SCALE = mapChrome.scale;
/**
 * Gaps on the footer line, px: bar to its length, and its length to the credit (past the scale's
 * backing, `mapChrome.footer.gap` clear of it).
 */
export const FOOTER_GAP = { label: 6, credit: SCALE.backing.pad + mapChrome.footer.gap };
/**
 * The scale's backing round the bar and its length (mapChrome.scale.backing), px from the
 * footer's baseline: up past the ticks and the length's capitals, down past its descenders.
 */
export const SCALE_BACKING = {
  top: Math.max(SCALE.tick, Math.ceil(CREDIT_FIT.px * 0.75)) + SCALE.backing.pad,
  bottom: Math.ceil(CREDIT_FIT.px * 0.25) + SCALE.backing.pad,
};

/**
 * Where the footer line's baseline sits above the map's bottom (or the sheet's top), in px: the
 * clearance, then room for the text's descenders and its halo.
 */
export const FOOTER_BASELINE =
  mapChrome.footer.clearance + Math.ceil(LABEL.text.size * 0.25 + LABEL.text.halo);

/** A credit line's height, px: the 13 px text and its halo. */
export const CREDIT_LINE_HEIGHT = Math.round(CREDIT_FIT.px * 1.25);
