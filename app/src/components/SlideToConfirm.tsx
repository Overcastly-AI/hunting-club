import { UI_BORDER_WIDTH } from '@huntclub/design';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Text,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from 'react-native';

import { ChevronRight } from 'lucide-react-native';

import { ICON_SIZE, makeUiStyles, sizes, spacing, uiText, useUiTheme } from '../theme';
import { DOUBLE_TAP_TO_CONFIRM } from './confirm';
import { clampSlide, slideConfirms } from './slide';

type Props = {
  /** For example "Slide to check in". */
  label: string;
  onConfirm: () => void;
  disabled?: boolean;
  /** Why it's disabled, read and shown under the control. */
  disabledReason?: string;
  /** Orange for the main action; gold for Ask for a Hand. */
  tone?: 'primary' | 'help';
};

/**
 * Drag the thumb across to confirm, so a pocket tap can't check you in or
 * out. Screen-reader users confirm with the standard activate gesture
 * (double-tap); dragging isn't possible for them.
 */
export function SlideToConfirm({
  label,
  onConfirm,
  disabled,
  disabledReason,
  tone = 'primary',
}: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  const [travel, setTravel] = useState(0);
  const [x] = useState(() => new Animated.Value(0));
  // The pan responder is created once; it reads the latest props and track size from these refs.
  const disabledRef = useRef(disabled);
  const confirmRef = useRef(onConfirm);
  const travelRef = useRef(0);
  useEffect(() => {
    disabledRef.current = disabled;
    confirmRef.current = onConfirm;
  }, [disabled, onConfirm]);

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
    const t = e.nativeEvent.layout.width - THUMB - 2 * INSET;
    travelRef.current = t;
    setTravel(t);
  };

  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'activate' && !disabled) onConfirm();
  };

  return (
    <View style={styles.wrap}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={disabled ? disabledReason : DOUBLE_TAP_TO_CONFIRM}
        accessibilityState={{ disabled: !!disabled }}
        accessibilityActions={[{ name: 'activate', label }]}
        onAccessibilityAction={onAccessibilityAction}
        onLayout={onLayout}
        style={[styles.track, disabled && styles.disabledTrack]}
      >
        {/* Wraps instead of cutting off at large text sizes; the track grows with it. */}
        <Text style={[styles.label, disabled && styles.disabledText]}>{label}</Text>
        <Animated.View
          {...pan.panHandlers}
          testID="slide-thumb"
          style={[
            styles.thumb,
            tone === 'help' && styles.helpThumb,
            disabled && styles.disabledThumb,
            { transform: [{ translateX: travel > 0 ? x : 0 }] },
          ]}
        >
          <ChevronRight
            size={ICON_SIZE.lg}
            color={
              ui.colors[disabled ? 'placeholder' : tone === 'help' ? 'card' : 'primary-foreground']
            }
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </Animated.View>
      </View>
      {disabled && disabledReason ? <Text style={styles.reason}>{disabledReason}</Text> : null}
    </View>
  );
}

const INSET = spacing.xs;
const THUMB = sizes.slideTrack - 2 * INSET;

const useStyles = makeUiStyles((ui) => ({
  wrap: { gap: spacing.sm },
  // The track sits in the deepest tone with a control edge; the thumb is the main action.
  track: {
    minHeight: sizes.slideTrack,
    borderRadius: ui.radius.lg,
    backgroundColor: ui.colors.background,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.input,
    justifyContent: 'center',
  },
  label: {
    ...uiText('title'),
    color: ui.colors.foreground,
    textAlign: 'center',
    paddingLeft: THUMB + spacing.md,
    paddingRight: spacing.md,
    paddingVertical: spacing.sm,
  },
  thumb: {
    position: 'absolute',
    left: INSET,
    width: THUMB,
    height: THUMB,
    borderRadius: ui.radius.lg - INSET / 2,
    backgroundColor: ui.colors.primary,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors['primary-edge'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Gold thumb (Ask for a Hand), its chevron in the plate colour: dark ink in the dark theme,
  // white on the light theme's deep gold.
  helpThumb: { backgroundColor: ui.colors.warning, borderColor: ui.colors.warning },
  // Disabled is its own look, not a fade: tertiary text and a grey thumb, 4.5:1 in both themes.
  disabledTrack: { backgroundColor: ui.colors.card },
  disabledText: { color: ui.colors.placeholder },
  disabledThumb: { backgroundColor: ui.colors.accent, borderColor: ui.colors.border },
  reason: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
