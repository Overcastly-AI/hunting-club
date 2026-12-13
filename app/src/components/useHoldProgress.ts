import { useLatest } from '@huntclub/shared/useLatest';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';

/**
 * The hold behind HoldToConfirm: `start` fills `progress` over `holdMs` and confirms when it is
 * full; `release` before then empties it again. `holding` is true while it fills.
 */
export function useHoldProgress(onConfirm: () => void, holdMs: number) {
  const [progress] = useState(() => new Animated.Value(0));
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmRef = useLatest(onConfirm);

  const stopTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stopTimer, []);

  const start = () => {
    stopTimer();
    setHolding(true);
    progress.setValue(0);
    // Width is a layout prop, so the fill runs on the JS driver; it is 2 s of one bar.
    Animated.timing(progress, {
      toValue: 1,
      duration: holdMs,
      // React Native types Easing's curves as methods: called through Easing, not passed bare.
      easing: (t) => Easing.linear(t),
      useNativeDriver: false,
    }).start();
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      progress.setValue(0);
      confirmRef.current();
    }, holdMs);
  };

  const release = () => {
    if (!timer.current) return;
    stopTimer();
    setHolding(false);
    progress.stopAnimation();
    progress.setValue(0);
  };

  return { progress, holding, start, release };
}
