import { AccessibilityInfo, Platform } from 'react-native';
import type { TestInstance } from 'test-renderer';

/**
 * Starts counting what is announced to screen readers (React Native's Jest mock of
 * announceForAccessibility is one jest.fn per file, so it is cleared here). Pass the result to
 * `heardUnasked`.
 */
export function listenForAnnouncements() {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  announce.mockClear();
  return announce;
}

type Announce = ReturnType<typeof listenForAnnouncements>;

/** The words a node shows: its spoken label, else its text (a view's lines as sentences). */
function wordsOf(node: TestInstance | string): string {
  if (typeof node === 'string') return node;
  const label: unknown = node.props.accessibilityLabel;
  if (typeof label === 'string') return label;
  const parts = node.children.map(wordsOf).filter(Boolean);
  return parts.join(node.type === 'Text' ? '' : '. ');
}

/**
 * What a screen reader on this phone (asPhone) says without the hunter moving to it: what was
 * announced and, on Android only (iOS has no live regions), what sits in a polite live region.
 */
export function heardUnasked(container: TestInstance, announce: Announce): string[] {
  const said = announce.mock.calls.map(([words]) => words);
  if (Platform.OS !== 'android') return said;
  const live = container.queryAll((node) => node.props.accessibilityLiveRegion === 'polite');
  return [...said, ...live.map(wordsOf)];
}
