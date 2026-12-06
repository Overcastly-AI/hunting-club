// The map's credit line (the UI Director's review, 2026-12-06): built from the sources the map
// draws now (mapStyle.ts `styleSources`, the same list the style's sources come from), each
// credit once (MAP_CREDITS: USGS once however many USGS services are on), and fitted to the
// map: the whole credit on one line, else the short one, else either over two lines, else
// collapsed to "©". Wherever it is not whole (short or collapsed), an info button beside it lists
// every credit in full (UI Director's re-review, 2026-12-06). Never under 13 px. One builder for
// the app's footer, the web's footer and the Layers' Map data line.

import { basemapText } from '@huntclub/design/basemaps';

import type { LayerChoices } from './mapLayers';
import { styleSources, type ContourSource } from './mapStyle';
import { MAP_CREDITS, TILE_SERVICES, type CreditId, type TileService } from './maps';

/** What else is on the map besides the choices' layers. */
export type MapCreditOptions = {
  /** The club's map pack drawn under the layers (a USGS basemap of its own). */
  pack?: Pick<TileService, 'credits'> | null;
  /** Tilted to 3D: the elevation is read again for the terrain. */
  tilted?: boolean;
  /** The pre-built contours (CONTOUR_SOURCE unless given). */
  contours?: ContourSource | null;
};

/**
 * Who the map credits now, each once, bottom first: the credits of every source the style of
 * `choices` reads (null: a map of the club's pack alone), then the pack's.
 */
export function mapCredits(
  choices: LayerChoices | null,
  options: MapCreditOptions = {},
): CreditId[] {
  const sources = choices
    ? styleSources(choices, { tilted: options.tilted, contours: options.contours })
    : { services: [], contours: null };
  return [
    ...new Set([
      ...sources.services.flatMap((id) => TILE_SERVICES[id].credits),
      ...(sources.contours?.credits ?? []),
      ...(options.pack?.credits ?? []),
    ]),
  ];
}

/** The whole credit, or the short one a narrow map has room for. */
export type CreditForm = 'full' | 'short';

/** Each credit's words in a form (a credit with no short words is left to the full list). */
export const creditWords = (credits: readonly CreditId[], form: CreditForm): string[] =>
  credits.flatMap((id) => {
    const words = form === 'full' ? MAP_CREDITS[id].full : MAP_CREDITS[id].short;
    return words ? [words] : [];
  });

/** The credits as one line ("USDA, USGS The National Map, ..."). */
export const creditLine = (credits: readonly CreditId[], form: CreditForm = 'full'): string =>
  creditWords(credits, form).join(', ');

/**
 * How the credit fits: its text size (the map's smallest, 13 px), at most two lines, and the room
 * a short credit leaves after its last line for the info button's icon and its gap, px (the
 * button's 48 px target is centred on the icon).
 */
export const CREDIT_FIT = { px: basemapText.min, maxLines: 2, info: 24 } as const;

/** The info button's words, beside a short credit or in place of a collapsed one ("©"). */
export const CREDIT_WORDS = {
  mark: '©',
  /** The button's spoken name. */
  button: 'Map credits',
  /** Over the list it shows. */
  title: 'Map data',
} as const;

/** How wide a text is drawn, px. */
export type MeasureText = (text: string) => number;

/**
 * A text's width at the credit's size where it cannot be measured (the app, a test): Archivo's
 * widest common average (0.6 em a character), so the estimate errs wide.
 */
export const estimateCreditWidth: MeasureText = (text) => text.length * CREDIT_FIT.px * 0.6;

/**
 * Words wrapped onto lines no wider than `width`, the last leaving `tail` px after it (null: a
 * word alone is wider).
 */
function wrap(text: string, width: number, measure: MeasureText, tail = 0): string[] | null {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && measure(`${last} ${word}`) <= width) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      if (measure(word) > width) return null;
      lines.push(word);
    }
  }
  // The last line's last word goes on a line of its own where the tail does not fit after it.
  const last = lines[lines.length - 1];
  if (last === undefined || measure(last) + tail <= width) return lines;
  const cut = last.lastIndexOf(' ');
  const word = last.slice(cut + 1);
  if (cut < 0 || measure(word) + tail > width) return null;
  return [...lines.slice(0, -1), last.slice(0, cut), word];
}

/** The credit as it fits: its lines in a form, or collapsed to "©" and the info button. */
export type CreditFit = { form: CreditForm; lines: string[] } | { form: 'collapsed'; lines: [] };

/**
 * Whether the credit shows the info button that lists every credit in full
 * (`creditWords(credits, 'full')`): wherever the line is not the whole credit.
 */
export const creditHasInfo = (fit: CreditFit): boolean => fit.form !== 'full';

/**
 * The credit fitted to `width` px, the first that fits: the whole credit on one line, the short
 * one on one line, the whole over two lines, the short over two; else collapsed ("©"). A short
 * credit's last line leaves room after it for the info button (`CREDIT_FIT.info`,
 * `creditHasInfo`).
 */
export function fitCredit(
  credits: readonly CreditId[],
  width: number,
  measure: MeasureText = estimateCreditWidth,
): CreditFit {
  const tries: [CreditForm, number][] = [
    ['full', 1],
    ['short', 1],
    ['full', CREDIT_FIT.maxLines],
    ['short', CREDIT_FIT.maxLines],
  ];
  for (const [form, maxLines] of tries) {
    const text = creditLine(credits, form);
    if (!text) return { form, lines: [] };
    const lines = wrap(text, width, measure, form === 'short' ? CREDIT_FIT.info : 0);
    if (lines && lines.length <= maxLines) return { form, lines };
  }
  return { form: 'collapsed', lines: [] };
}
