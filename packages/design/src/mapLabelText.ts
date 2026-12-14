// A map label's text as drawn: its lines, width and height over the halo, which labels show where
// two would overlap, and which side of its marker a plate goes (mapChrome.ts).
import { fitText, textWidth } from './textFit';
import { fontWidth } from './type';
import { mapChrome } from './mapChromeSpec';
import { type Rect, rectsOverlap } from './mapCoverage';

/** A marker and the label it would show, in map px. */
export interface LabelCandidate {
  id: string;
  marker: Rect;
  label: Rect;
}

/**
 * Which markers show their label: none below `labels.minZoom` but the `selected` one; above it,
 * each in turn (the selected one first) unless its label would overlap a label already shown (or
 * one of `taken`) or another marker. None shows over `covered` (what the sheet takes of the map: `sheetCovers`),
 * the selected one neither: a name never sits under the sheet. The rest are icons only, and
 * show their name on a tap.
 */
export function visibleLabels(
  candidates: readonly LabelCandidate[],
  zoom: number,
  selected?: string | null,
  covered: readonly Rect[] = [],
  taken: readonly Rect[] = [],
): Set<string> {
  const shown = new Set<string>();
  const ordered = [...candidates].sort(
    (a, b) => Number(b.id === selected) - Number(a.id === selected),
  );
  // `taken`: what is already on the map (the hunters' markers and labels) counts as shown.
  const placed: Rect[] = [...taken];
  for (const c of ordered) {
    const chosen = c.id === selected;
    if (!chosen && zoom < mapChrome.labels.minZoom) continue;
    if (covered.some((r) => rectsOverlap(r, c.label))) continue;
    const blocked =
      placed.some((r) => rectsOverlap(r, c.label)) ||
      candidates.some((o) => o.id !== c.id && rectsOverlap(o.marker, c.label));
    if (blocked && !chosen) continue;
    shown.add(c.id);
    placed.push(c.label);
  }
  return shown;
}

/** Room kept between a marker's label (or plate) and the map's edge, px. */
export const PLATE_EDGE_ROOM = 8;

/**
 * Which side of its marker a plate goes: the right, unless it would cross the map's right edge
 * there and fits on the left (a stand on the property's east side).
 */
export function plateSide(
  markerX: number,
  offset: number,
  plateWidth: number,
  mapWidth: number,
): 'right' | 'left' {
  const fitsRight = markerX + offset + plateWidth <= mapWidth - PLATE_EDGE_ROOM;
  if (fitsRight) return 'right';
  const fitsLeft = markerX - offset - plateWidth >= PLATE_EDGE_ROOM;
  if (fitsLeft) return 'left';
  // Neither fits (a very narrow map): the side with more room.
  return markerX > mapWidth / 2 ? 'left' : 'right';
}

/** One line of map label text at `scale` times its size, px (13/16, the 1.25 leading rounded up). */
const labelLineHeight = (scale: number) => Math.ceil(mapChrome.labels.text.size * scale * 1.25);

/** A map label's height, px: `lines` lines of its text at `scale` times its size, over its halo. */
export const labelBlockHeight = (lines: number, scale = 1) =>
  lines * labelLineHeight(scale) + 2 * mapChrome.labels.text.halo;

/** A map label's height: one line of its text over its halo, within `labels.maxHeight`. */
export const LABEL_HEIGHT = labelBlockHeight(1);

/** From a stand marker's centre to its label's near edge: half the marker, then its gap. */
export const LABEL_FROM_CENTRE = mapChrome.labels.marker / 2 + mapChrome.labels.standGap;

/** A zone name's letter spacing, px (`labels.zone.letterSpacing` em of the label's size). */
export const ZONE_LABEL_SPACING = mapChrome.labels.zone.letterSpacing * mapChrome.labels.text.size;

/**
 * How many lines `text` takes drawn `scale` times its size with `spacing` px between letters at
 * that size, in a box `maxPx` wide (by the `textWidth` estimate): word by word, a word wider than
 * a line breaking inside it, as React Native and the browser wrap.
 */
export function wrappedLines(text: string, maxPx: number, scale = 1, spacing = 0): number {
  const { size } = mapChrome.labels.text;
  const wide = (s: string) => (textWidth(s, size, fontWidth.normal) + s.length * spacing) * scale;
  const space = wide(' ');
  let lines = 1;
  // How much of the current line is taken, px.
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = wide(word);
    const next = used ? used + space + w : w;
    if (next <= maxPx) {
      used = next;
      continue;
    }
    if (used) lines += 1;
    // A word wider than a whole line breaks across as many lines as it needs.
    const parts = Math.max(1, Math.ceil(w / maxPx));
    lines += parts - 1;
    used = w - (parts - 1) * maxPx;
  }
  return lines;
}

/** A map label as drawn: its text, its width and height with the halo, and its line count. */
export interface MapLabelBox {
  text: string;
  width: number;
  height: number;
  lines: number;
  /** Its text as drawn at its own size, line by line (one line, or up to `maxLines`). */
  rows: readonly string[];
}

/**
 * A map label's text as drawn (cut to fit `labels.maxWidth` on one line at its 13 px size, or
 * wrapped word by word onto up to `maxLines` lines, the last cut) and its box with the halo, with
 * `spacing` px between letters (a zone's name: `ZONE_LABEL_SPACING`). At `scale` (the app follows
 * the system text size, up to 200%: `scale` 2) the text is drawn larger in the same
 * `labels.maxWidth` and can wrap: the box is as many lines tall as it takes (`wrappedLines`), so
 * placement keeps every line clear of other names and markers.
 */
export function mapLabelText(name: string, spacing = 0, scale = 1, maxLines = 1): MapLabelBox {
  const { maxWidth, text: spec } = mapChrome.labels;
  const wide = (s: string) => textWidth(s, spec.size, fontWidth.normal) + s.length * spacing;
  // Spacing widens each letter by the same share of an average letter.
  const share = 1 + spacing / textWidth('m', spec.size, fontWidth.normal);
  const room = maxWidth - 2 * spec.halo;
  const cut = (s: string) => fitText(s, room / share, spec.size, fontWidth.normal);
  const rows = maxLines > 1 ? wrapRows(name, room, maxLines, wide, cut) : [cut(name)];
  const text = rows.join(' ');
  const width = Math.min(maxWidth, 2 * spec.halo + Math.max(...rows.map(wide)) * scale);
  const lines = Math.max(rows.length, wrappedLines(text, room, scale, spacing));
  return { text, width, height: labelBlockHeight(lines, scale), lines, rows };
}

/**
 * `name` word by word onto at most `maxLines` lines `room` px wide (by `wide`), as
 * `wrappedLines` counts them; what does not fit the last line is cut there (`cut`).
 */
function wrapRows(
  name: string,
  room: number,
  maxLines: number,
  wide: (s: string) => number,
  cut: (s: string) => string,
): string[] {
  const words = name.split(/\s+/).filter(Boolean);
  const rows: string[] = [];
  let row = '';
  for (const [i, word] of words.entries()) {
    const next = row ? `${row} ${word}` : word;
    if (wide(next) <= room) {
      row = next;
      continue;
    }
    // The last line takes the rest, cut to fit.
    if (rows.length === maxLines - 1)
      return [...rows, cut([row, ...words.slice(i)].join(' ').trim())];
    // A word wider than a whole line is cut on its own line.
    rows.push(row || cut(word));
    row = row ? word : '';
  }
  return row ? [...rows, cut(row)] : rows;
}
