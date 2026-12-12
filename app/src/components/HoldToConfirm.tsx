import { UI_BORDER_WIDTH } from '@huntclub/design';
import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  Text,
  View,
  type AccessibilityActionEvent,
} from 'react-native';

import { ICON_SIZE, makeUiStyles, sizes, spacing, uiText, useUiTheme } from '../theme';
import { DOUBLE_TAP_TO_CONFIRM, HOLD_COPY, HOLD_TO_CONFIRM_MS } from './confirm';

type Props = {
  /** What it does, for example "Leave board". */
  label: string;
  icon: LucideIcon;
  onConfirm: () => void;
  /** How long it must be held (ms). */
  holdMs?: number;
};

/**
 * Press and hold to confirm, so a bump or a brush against a wall tablet can't do it: the track
 * fills while it is held, and letting go early empties it again. Screen-reader users confirm with
 * the standard activate gesture (double-tap), as on SlideToConfirm; holding isn't possible for them.
 */
export function HoldToConfirm({
  label,
  icon: Icon,
  onConfirm,
  holdMs = HOLD_TO_CONFIRM_MS,
}: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  const [progress] = useState(() => new Animated.Value(0));
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmRef = useRef(onConfirm);
  useEffect(() => {
    confirmRef.current = onConfirm;
  }, [onConfirm]);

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

  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'activate') onConfirm();
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={DOUBLE_TAP_TO_CONFIRM}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={onAccessibilityAction}
      onPressIn={start}
      onPressOut={release}
      style={styles.track}
    >
      <Animated.View
        testID="hold-progress"
        pointerEvents="none"
        style={[
          styles.fill,
          { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
        ]}
      />
      <Icon
        size={ICON_SIZE.lg}
        color={ui.colors.foreground}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <View style={styles.words}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.how}>{holding ? HOLD_COPY.holding : HOLD_COPY.how}</Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  // The same deep track and control edge as SlideToConfirm; the fill is the pressed tone.
  track: {
    minHeight: sizes.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: ui.radius.lg,
    backgroundColor: ui.colors.background,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.input,
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: ui.colors.accent,
  },
  words: { flexShrink: 1 },
  label: { ...uiText('title'), color: ui.colors.foreground },
  how: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
