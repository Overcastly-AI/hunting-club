import type { Animated } from 'react-native';

/**
 * How the auto-hiding chrome (the pill, the icon stack, the footer line and the slot over it)
 * draws: faded with the map's moves (useAutoHide), gone under a full sheet. The faded or hidden
 * pieces take no taps and are hidden from screen readers.
 */
export function chromeFade(opacity: Animated.Value, hidden: boolean, sheetFull: boolean) {
  return {
    style: { opacity: sheetFull ? 0 : opacity },
    pointerEvents: hidden ? ('none' as const) : ('box-none' as const),
    accessibilityElementsHidden: hidden,
    importantForAccessibility: hidden ? ('no-hide-descendants' as const) : ('auto' as const),
  };
}

export type ChromeFade = ReturnType<typeof chromeFade>;
