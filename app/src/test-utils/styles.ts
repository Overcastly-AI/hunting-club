import { StyleSheet } from 'react-native';
import type { TestInstance } from 'test-renderer';

/** A style (an array, a registered style or none) as one plain object. */
export const flat = (style: unknown) =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, number | string | undefined>;

/** A drawn node's style as one plain object. */
export const nodeStyle = (node: TestInstance): Record<string, unknown> => flat(node.props.style);
