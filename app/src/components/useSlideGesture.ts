import { useLatest } from '@huntclub/shared/useLatest';
import { useRef, useState } from 'react';
import { Animated, PanResponder, type LayoutChangeEvent } from 'react-native';

import { clampSlide, slideConfirms } from './slide';

/**
 * The drag behind SlideToConfirm: the thumb's offset, the track's travel, the pan handlers and
 * the track's layout handler. `reserved` is the track width the thumb itself takes up.
 */
export function useSlideGesture({
  onConfirm,
  disabled,
  reserved,
}: {
  onConfirm: () => void;
  disabled: boolean | undefined;
  reserved: number;
}) {
  const [travel, setTravel] = useState(0);
  const [x] = useState(() => new Animated.Value(0));
  // The pan responder is created once; it reads the latest props and track size from these refs.
  const disabledRef = useLatest(disabled);
  const confirmRef = useLatest(onConfirm);
  const travelRef = useRef(0);

  // eslint-disable-next-line react-hooks/refs -- the handlers read refs during gestures, never during render
  const [pan] = useState(() => {
    const springBack = () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
    const claim = () => !disabledRef.current;
    // A touch that starts on the thumb is the slider's from the first contact: it claims the
    // responder in both phases, keeps a parent ScrollView or sheet from taking it over (on
    // Android that also blocks native parents from intercepting), and refuses to hand it on.
    // The stack's own swipe-back is a native iOS gesture no responder can refuse: the screen
    // that hosts the slider turns it off (app/src/app/_layout.tsx).
    return PanResponder.create({
      onStartShouldSetPanResponder: claim,
      onStartShouldSetPanResponderCapture: claim,
      onMoveShouldSetPanResponder: claim,
      onMoveShouldSetPanResponderCapture: claim,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderMove: (_e, g) => x.setValue(clampSlide(g.dx, travelRef.current)),
      onPanResponderRelease: (_e, g) => {
        springBack();
        if (slideConfirms(g.dx, travelRef.current)) confirmRef.current();
      },
      onPanResponderTerminate: springBack,
    });
  });

  const onLayout = (e: LayoutChangeEvent) => {
    const t = e.nativeEvent.layout.width - reserved;
    travelRef.current = t;
    setTravel(t);
  };

  return { x, travel, pan, onLayout };
}
