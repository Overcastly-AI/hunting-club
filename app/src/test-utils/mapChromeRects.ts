// The Map tab's chrome as boxes on the held phone, for its coverage budget (docs/DESIGN.md "Map
// chrome"). Jest has no layout, so each piece's rect comes from what it rendered: its position and
// size styles, and for the pieces sized by their words (the pill, the footer) the shared
// text-width estimate of the words it drew.
import {
  fontSize,
  fontWidth,
  isShortWindow,
  mapChrome,
  measureCoverage,
  sharedMark,
  textWidth,
  UI_BORDER_WIDTH,
  uiThemes,
  type CoverageReport,
  type Rect,
} from '@huntclub/design';
import { screen, within } from '@testing-library/react-native';
import type { TestInstance } from 'test-renderer';

import { shapeCopy } from '../chat/shapes';
import { COMPASS_HEIGHT, COMPASS_WIDTH } from '../map/components/MapCompass';
import { GROUP_CELL, GROUP_WIDTH } from '../map/components/MapControls';
import { DOWNLOAD_THIS_AREA } from '../map/components/DownloadAreaSheet';
import { FOOTER_GAP } from '../map/components/MapFooter';
import { NOT_SAVED } from '../map/components/NotSavedHint';
import { SCALE_BACKING, SCALE_LABEL_GAP } from '../map/components/ScaleBar';
import { tabBarHeight } from '../navigation/tabBarLayout';
import { sizes, spacing } from '../theme';
import { turnPhone, UPRIGHT, type Phone } from './mapScreenModules';
import { nodeStyle as flat } from './styles';

/**
 * The held phone: its screen, the tab scene (the screen down to the top of the tab bar) and the
 * map, for the budget (between the status bar and the tab bar).
 */
function layoutOf(phone: Phone) {
  const size = { width: phone.width, height: phone.height };
  // On its side the tab bar is the short one (the web's rule): one tap target over the inset.
  const short = isShortWindow(phone.width, phone.height);
  const bottomInset = phone.insets.bottom;
  const scene = {
    width: size.width,
    height: size.height - tabBarHeight({ fontScale: 1, bottomInset, short }),
  };
  const map: Rect = {
    x: 0,
    y: phone.insets.top,
    width: scene.width,
    height: scene.height - phone.insets.top,
  };
  return { screen: size, scene, map };
}
export const layout = layoutOf(UPRIGHT);

/** Holds the phone one way up: its window, safe-area insets, tab scene and map. */
export function hold(phone: Phone) {
  turnPhone(phone);
  Object.assign(layout, layoutOf(phone));
}

export const num = (value: unknown) => (typeof value === 'number' ? value : 0);
/** The words a Text drew, its nested Texts included. */
const textOf = (node: TestInstance): string =>
  [node.props.children]
    .flat()
    .map((child: unknown) =>
      typeof child === 'string' || typeof child === 'number'
        ? String(child)
        : child && typeof child === 'object' && 'props' in child
          ? textOf(child as TestInstance)
          : '',
    )
    .join('');
export const byId = (id: string) => screen.getByTestId(id, { includeHiddenElements: true });
/** Map text's width: 13 px, as the footer and the legend draw it. */
const mapWords = (text: string) => textWidth(text, fontSize.mapLabelMin, fontWidth.markerDetail);

/** The pill's words (the touch column's 14/500). */
const PILL_TEXT = uiThemes.dark.text.pill;

/**
 * The pill: at its wrapper's corner, as wide as what it shows (at most 300), 40 tall (redesign
 * spec 6.8; its 48 px hit area reaches past the drawn box and covers nothing). The emulator's
 * shoot measures the wrapper's own box, so at rest the wrapper hugs the pill (no fixed width):
 * a fixed width there counted 767 px of empty wrapper on a phone on its side (31% at rest).
 */
export function pillRect(): Rect {
  const wrapper = flat(byId('map-chrome-pill'));
  const pill = byId('map-pill');
  const { paddingHorizontal, gap, borderWidth, minHeight, maxWidth } = flat(pill);
  const height = num(minHeight);
  if (typeof wrapper.width === 'number')
    return { x: num(wrapper.left), y: num(wrapper.top), width: wrapper.width, height };
  const [name, next] = pill.queryAll((n) => n.type === 'Text').map((n) => textOf(n));
  const words = (text: string) => textWidth(text, PILL_TEXT.size, fontWidth.normal);
  const { dot, nameMax, icon } = mapChrome.pill;
  // The dot, the name (at most nameMax), the 1 px divider, the icon and the time, 4 gaps apart.
  const parts = dot + Math.min(nameMax, words(name!)) + num(borderWidth) + icon + words(next!);
  const width = 2 * num(paddingHorizontal) + 2 * num(borderWidth) + 4 * num(gap) + parts;
  return {
    x: num(wrapper.left),
    y: num(wrapper.top),
    width: Math.min(num(maxWidth), num(wrapper.maxWidth), width),
    height,
  };
}

/** The compass: one group cell on its own, at its wrapper's corner. */
export function compassRect(): Rect {
  const wrapper = flat(byId('map-chrome-compass'));
  return {
    x: layout.scene.width - num(wrapper.right) - COMPASS_WIDTH,
    y: num(wrapper.top),
    width: COMPASS_WIDTH,
    height: COMPASS_HEIGHT,
  };
}

/** The icon group: its 48 px cells, hairlines inside, from the right edge. */
export function stackRect(): Rect {
  const wrapper = flat(byId('map-chrome-stack'));
  const cells = byId('map-chrome-stack').queryAll(
    (n) => n.props.accessibilityRole === 'button' && typeof n.type === 'string',
  ).length;
  return {
    x: layout.scene.width - num(wrapper.right) - GROUP_WIDTH,
    y: num(wrapper.top),
    width: GROUP_WIDTH,
    height: cells * GROUP_CELL.height + 2 * UI_BORDER_WIDTH,
  };
}

/**
 * The footer: the scale bar and its length on their backing, and the credit on one 24 px line,
 * above the peek. Its wrapper hugs the line (no right edge), so the emulator's shoot measures
 * just the line.
 */
export function footerRect(): Rect {
  const wrapper = flat(byId('map-chrome-footer'));
  expect(wrapper.right).toBeUndefined();
  const footer = byId('map-chrome-footer');
  const bar = footer.queryAll((n) => n.type === 'View' && typeof flat(n).width === 'number')[0]!;
  const [label, credit] = footer.queryAll((n) => n.type === 'Text').map((n) => textOf(n));
  const height = mapChrome.footer.height;
  // The scale's backing reaches `pad` px left of the bar and past its length.
  const { pad } = SCALE_BACKING;
  const scale = pad + num(flat(bar).width) + SCALE_LABEL_GAP + mapWords(label!) + pad;
  return {
    x: num(wrapper.left) - pad,
    y: layout.scene.height - num(wrapper.bottom) - height,
    width: scale + FOOTER_GAP + mapWords(credit!),
    height,
  };
}

/**
 * The sheet: from its top, moved down by its detent, to its `bottom` (the tab bar's top on the
 * Map tab); the width it was given.
 */
export function sheetRect(id = 'map-chrome-sheet', bottom = layout.scene.height): Rect {
  const style = flat(byId(id));
  const translate = (style.transform as { translateY: number }[])[0]!.translateY;
  const y = num(style.top) + translate;
  const x = num(style.left);
  const width =
    typeof style.width === 'number' ? style.width : layout.scene.width - x - num(style.right);
  return { x, y, width, height: bottom - y };
}

/** The legend chip's size: open (its header over the stops, which scroll) or folded (its line). */
function legendSize(chip: TestInstance) {
  const { strip, width: openWidth, listHeight } = mapChrome.legend;
  const stops = chip.queryAll(
    (n) => n.props.testID === 'legend-stop' && typeof n.type !== 'string',
  );
  if (stops.length) {
    const lineHeight = num(flat(within(stops[0]!).getAllByText(/./)[0]!).lineHeight);
    const list = stops.length * lineHeight + (stops.length - 1) * spacing.xs;
    return {
      width: openWidth,
      height: sizes.minTapTarget + spacing.xs + Math.min(listHeight, list),
    };
  }
  // Folded, the chip is its line: the strip's squares and its words.
  const texts = chip.queryAll((n) => n.type === 'Text').map((n) => textOf(n));
  const swatches = within(chip).getAllByTestId('legend-swatch', { includeHiddenElements: true });
  const width =
    swatches.length * strip +
    2 * sizes.hairline +
    texts.reduce((sum, text) => sum + mapWords(text), 0) +
    uiThemes.dark.control.badgeIcon +
    (texts.length + 1) * spacing.sm +
    2 * (mapChrome.legend.head.pad + UI_BORDER_WIDTH);
  return { width, height: mapChrome.legend.line };
}

/**
 * The legend chip, bottom left over the footer line, from its wrapper's corner. Folded, one 48 px
 * line as wide as its strip, its name, its note and its chevron (gaps between); open, `width`
 * wide, its 48 px header over the stops, which scroll past `listHeight`.
 */
function legendRect(): Rect {
  const wrapper = flat(byId('map-chrome-legend'));
  const { width, height } = legendSize(byId('map-chrome-legend'));
  return {
    x: num(wrapper.left),
    y: layout.scene.height - num(wrapper.bottom) - height,
    width: Math.min(width, num(wrapper.maxWidth)),
    height,
  };
}

/**
 * The "From chat with" plate under the pill: as tall as the pill, as wide as its diamond, its
 * words (at most the room beside the stack) and its Hide button, with the plate's padding and gaps.
 */
function bannerRect(): Rect {
  const plate = byId('shape-overlay');
  const at = flat(plate);
  const words = (text: string) => textWidth(text, PILL_TEXT.size, fontWidth.normal);
  const [text] = plate.queryAll((n) => n.type === 'Text').map((n) => textOf(n));
  const hide = within(plate).getByRole('button');
  const button = 2 * num(flat(hide).paddingHorizontal) + words(shapeCopy.hide);
  const inner =
    sharedMark.pin + Math.min(words(text!), num(at.maxWidth)) + button + 2 * num(at.gap);
  return {
    x: num(at.left),
    y: num(at.top),
    width: Math.min(num(at.maxWidth), num(at.paddingLeft) + inner + num(at.paddingRight)),
    height: num(at.minHeight),
  };
}

/**
 * The "Not saved for no-signal use" line, in the legend's slot over the footer line: its two
 * phrases in 13 px map text, a footer gap apart, one footer line tall.
 */
function notSavedRect(): Rect {
  const wrapper = flat(byId('map-chrome-offline'));
  const height = mapChrome.footer.height;
  return {
    x: num(wrapper.left),
    y: layout.scene.height - num(wrapper.bottom) - height,
    width: Math.min(
      num(wrapper.maxWidth),
      mapWords(NOT_SAVED) + FOOTER_GAP + mapWords(DOWNLOAD_THIS_AREA),
    ),
    height,
  };
}

/** Every piece of chrome on the map: the faded ones count only while they show. */
export function coverage(): CoverageReport {
  const shown = (id: string) => num(flat(byId(id)).opacity ?? 1) > 0;
  const there = (id: string) => !!screen.queryByTestId(id, { includeHiddenElements: true });
  const rects = [
    shown('map-chrome-pill') ? pillRect() : null,
    shown('map-chrome-stack') ? stackRect() : null,
    shown('map-chrome-compass') ? compassRect() : null,
    shown('map-chrome-footer') ? footerRect() : null,
    there('map-chrome-legend') && shown('map-chrome-legend') ? legendRect() : null,
    there('map-chrome-offline') && shown('map-chrome-offline') ? notSavedRect() : null,
    screen.queryByTestId('shape-overlay') ? bannerRect() : null,
    sheetRect(),
  ].filter((r): r is Rect => r !== null);
  return measureCoverage(layout.map, rects, layout.screen.width);
}

/**
 * The coverage measured in each state, for the PR's coverage table: a test file records its
 * states in the returned record, and the table prints after the file's last test. Jest gives each
 * test file its own module registry (and often its own worker), so each file prints its own rows.
 */
export function coverageTable(): Record<string, string> {
  const measured: Record<string, string> = {};
  afterAll(() => {
    console.log(
      `Map chrome coverage (map between the status bar and the tab bar):\n` +
        Object.entries(measured)
          .map(([state, value]) => `  ${state}: ${value}`)
          .join('\n'),
    );
  });
  return measured;
}
