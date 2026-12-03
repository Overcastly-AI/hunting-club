import { motion } from '@huntclub/design';
import { useEffect, useState } from 'react';
import { Animated, type DimensionValue } from 'react-native';

import { useReduceMotion } from '../hooks/useReduceMotion';
import { makeUiStyles, opacity } from '../theme';

/**
 * Skeleton, ported from packages/ui: a loading placeholder in `--muted`, radius md, pulsing
 * (still under Reduce motion). Hidden from screen readers; say "Loading" elsewhere.
 */
export function Skeleton({ width, height }: { width?: DimensionValue; height: number }) {
  const styles = useStyles();
  const reduce = useReduceMotion();
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduce) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: opacity.faded,
          duration: motion.pulse,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, { toValue: 1, duration: motion.pulse, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduce]);
  return (
    <Animated.View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.skeleton, { width, height, opacity: pulse }]}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  skeleton: { borderRadius: ui.radius.md, backgroundColor: ui.colors.muted },
}));
