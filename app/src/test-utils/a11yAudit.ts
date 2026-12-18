import { Dimensions, PixelRatio } from 'react-native';
import type { TestInstance } from 'test-renderer';

import { UI_MIN_TEXT } from '@huntclub/design';

import { sizes } from '../theme';
import { nodeStyle as styleOf } from './styles';

/**
 * Rendered-screen accessibility checks (docs/SPEC.md, Accessibility), used by
 * the screen tests at the largest text size we support. Jest has no layout, so
 * this checks what decides whether a screen survives 200 % text: nothing that
 * can be tapped is smaller than 48 px or unlabelled, and no text is clipped,
 * cut short or kept from growing.
 */

/** The largest system text size the screens must handle (iOS and Android "200 %"). */
export const LARGE_FONT_SCALE = 2;

/** Renders as if the phone's text size were set to LARGE_FONT_SCALE. */
export function setLargeText(): void {
  jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(LARGE_FONT_SCALE);
}

/**
 * Renders as if the phone's text size were left at 100 %, so only the app's own Text size
 * (Settings → Text size) enlarges the type.
 */
export function setPhoneTextAt100(): void {
  jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(1);
  const window = Dimensions.get('window');
  jest
    .spyOn(Dimensions, 'get')
    .mockImplementation((dim) => (dim === 'window' ? { ...window, fontScale: 1 } : window));
}

const TAPPABLE_ROLES = new Set(['button', 'link', 'radio', 'tab', 'checkbox', 'switch']);

/** Hidden from screen readers (decorative, or a second way to do something labelled elsewhere). */
const hidden = (node: TestInstance) =>
  node.props.importantForAccessibility === 'no' || node.props.accessibilityElementsHidden === true;

const describeNode = (node: TestInstance) =>
  `${node.type}${node.props.accessibilityLabel ? ` "${node.props.accessibilityLabel}"` : ''}`;

/**
 * A fixed height or max height above this text: enlarged text would be clipped. A scroll view
 * stops the search: what is in it scrolls, whatever its own height.
 */
function fixedHeightAbove(node: TestInstance): TestInstance | undefined {
  for (let up = node.parent; up; up = up.parent) {
    if (up.type === 'RCTScrollView') return undefined;
    const style = styleOf(up);
    if (typeof style.height === 'number' || typeof style.maxHeight === 'number') return up;
  }
  return undefined;
}

/**
 * The control this text sits in speaks the whole text: a line cut short there (the map pill's
 * club name, one line with an ellipsis) still reaches a screen reader whole.
 */
function spokenWholeAbove(node: TestInstance, words: string): boolean {
  for (let up = node.parent; up; up = up.parent) {
    const label = up.props.accessibilityLabel;
    if (TAPPABLE_ROLES.has(up.props.accessibilityRole) && typeof label === 'string')
      return words.length > 0 && label.includes(words);
  }
  return false;
}

/**
 * The app's own Text size on top of the phone's (Settings → Text size): `textFactor` is what
 * the app multiplies its type by (`useTextScale().factor`). A Text capped at
 * `maxFontSizeMultiplier` then still reaches 200% when the cap times the factor does, and every
 * word drawn must be at least 13 px times the factor, or it is not following the setting.
 */
export type TextSizeOptions = { textFactor?: number };

function textProblems(node: TestInstance, { textFactor = 1 }: TextSizeOptions): string[] {
  const { props } = node;
  const words = [props.children].flat().join('');
  const text = `Text "${words}"`;
  const problems: string[] = [];
  if (props.numberOfLines !== undefined && !spokenWholeAbove(node, words))
    problems.push(`${text} is cut to ${props.numberOfLines} line(s)`);
  if (props.adjustsFontSizeToFit) problems.push(`${text} shrinks to fit`);
  if (props.allowFontScaling === false) problems.push(`${text} ignores the text size setting`);
  if (
    typeof props.maxFontSizeMultiplier === 'number' &&
    props.maxFontSizeMultiplier * textFactor < LARGE_FONT_SCALE
  ) {
    problems.push(`${text} stops growing at ${props.maxFontSizeMultiplier}×`);
  }
  const { fontSize } = styleOf(node);
  if (textFactor > 1 && typeof fontSize === 'number' && fontSize < UI_MIN_TEXT * textFactor)
    problems.push(`${text} is ${fontSize} px: it does not follow the Text size`);
  const box = fixedHeightAbove(node);
  if (box) problems.push(`${text} sits in a fixed-height ${box.type}`);
  return problems;
}

/** How far the hit area reaches past the drawn box (hitSlop), across and down. */
export function slopOf(node: TestInstance): { across: number; down: number } {
  const slop = node.props.hitSlop as number | Partial<Record<string, number>> | undefined;
  if (typeof slop === 'number') return { across: 2 * slop, down: 2 * slop };
  return {
    across: (slop?.left ?? 0) + (slop?.right ?? 0),
    down: (slop?.top ?? 0) + (slop?.bottom ?? 0),
  };
}

/** A control's hit area height: its drawn box (min height or height) plus its hitSlop. */
export function hitHeight(node: TestInstance): number {
  const style = styleOf(node);
  return Math.max(Number(style.minHeight ?? 0), Number(style.height ?? 0)) + slopOf(node).down;
}

/**
 * A control's effective tap target: its drawn box plus its hitSlop, each way. `width` is undefined
 * when its width is not set in its style (a row sized by its label: Jest has no layout).
 */
export function tapTargetOf(node: TestInstance): { height: number; width: number | undefined } {
  const style = styleOf(node);
  const width = style.width ?? style.minWidth;
  return {
    height: hitHeight(node),
    width: typeof width === 'number' ? width + slopOf(node).across : undefined,
  };
}

/** Where a control's tap target falls under `sizes.minTapTarget`; empty when it does not. */
function tapTargetProblems(node: TestInstance): string[] {
  const { height, width } = tapTargetOf(node);
  const problems: string[] = [];
  if (height < sizes.minTapTarget) {
    problems.push(`${describeNode(node)} hits ${height} px tall (min ${sizes.minTapTarget})`);
  }
  if (width !== undefined && width < sizes.minTapTarget) {
    problems.push(`${describeNode(node)} hits ${width} px wide (min ${sizes.minTapTarget})`);
  }
  return problems;
}

/**
 * Asserts `node`'s effective tap target (height plus vertical hitSlop, and width plus horizontal
 * hitSlop where its width is set) is at least `sizes.minTapTarget` each way.
 */
export function expectTapTarget(node: TestInstance): void {
  expect(tapTargetProblems(node)).toEqual([]);
}

/** The hit area (drawn box plus hitSlop) must be 48 x 48; the box itself may be drawn smaller. */
function tappableProblems(node: TestInstance): string[] {
  const label = node.props.accessibilityLabel ? [] : [`${describeNode(node)} has no spoken label`];
  return [...label, ...tapTargetProblems(node)];
}

/** Everything on the rendered screen that breaks the accessibility rules; empty when it passes. */
export function a11yProblems(container: TestInstance, options: TextSizeOptions = {}): string[] {
  return container
    .queryAll(() => true)
    .filter((node) => !hidden(node))
    .flatMap((node) => {
      if (node.type === 'Text') return textProblems(node, options);
      if (node.type === 'TextInput' && !node.props.accessibilityLabel) {
        return [`TextInput "${node.props.placeholder ?? ''}" has no spoken label`];
      }
      if (TAPPABLE_ROLES.has(node.props.accessibilityRole)) return tappableProblems(node);
      return [];
    });
}

/**
 * The controls on a full-screen alert that would end up off screen when its words grow: every one
 * must sit in a scroll view (Jest has no layout, so this is what decides that at 200 % text on a
 * small phone, every action can still be reached). Empty when all can.
 */
export function unreachableActions(container: TestInstance): string[] {
  const inScroll = (node: TestInstance) => {
    for (let up = node.parent; up; up = up.parent) if (up.type === 'RCTScrollView') return true;
    return false;
  };
  return container
    .queryAll((node) => TAPPABLE_ROLES.has(node.props.accessibilityRole) && !hidden(node))
    .filter((node) => !inScroll(node))
    .map((node) => `${describeNode(node)} is outside any scroll view`);
}
