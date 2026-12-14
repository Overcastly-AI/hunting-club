import { StyleSheet } from 'react-native';

/** A style (an array, a registered style or none) as one plain object. */
export const flat = (style: unknown) =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, number | string | undefined>;
