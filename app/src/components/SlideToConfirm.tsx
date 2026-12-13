import { UI_BORDER_WIDTH } from '@huntclub/design';
import { Animated, Text, View, type GestureResponderHandlers } from 'react-native';

import { ChevronRight } from 'lucide-react-native';

import { ICON_SIZE, makeUiStyles, sizes, spacing, uiText, useUiTheme } from '../theme';
import { confirmA11yProps } from './confirm';
import { useSlideGesture } from './useSlideGesture';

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
  const { x, travel, pan, onLayout } = useSlideGesture({
    onConfirm,
    disabled,
    reserved: TRACK_INSETS,
  });

  return (
    <View style={styles.wrap}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        {...confirmA11yProps({ label, onConfirm, disabled, disabledReason })}
        accessibilityState={{ disabled: !!disabled }}
        onLayout={onLayout}
        style={[styles.track, disabled && styles.disabledTrack]}
      >
        {/* Wraps instead of cutting off at large text sizes; the track grows with it. */}
        <Text style={[styles.label, disabled && styles.disabledText]}>{label}</Text>
        <Thumb
          panHandlers={pan.panHandlers}
          offset={travel > 0 ? x : 0}
          tone={tone}
          disabled={disabled}
        />
      </View>
      {disabled && disabledReason ? <Text style={styles.reason}>{disabledReason}</Text> : null}
    </View>
  );
}

/** The thumb you drag: orange, gold for Ask for a Hand, grey while disabled. */
function Thumb({
  panHandlers,
  offset,
  tone,
  disabled,
}: {
  panHandlers: GestureResponderHandlers;
  offset: Animated.Value | 0;
  tone: NonNullable<Props['tone']>;
  disabled: boolean | undefined;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  const chevron = disabled ? 'placeholder' : tone === 'help' ? 'card' : 'primary-foreground';
  return (
    <Animated.View
      {...panHandlers}
      testID="slide-thumb"
      style={[
        styles.thumb,
        tone === 'help' && styles.helpThumb,
        disabled && styles.disabledThumb,
        { transform: [{ translateX: offset }] },
      ]}
    >
      <ChevronRight
        size={ICON_SIZE.lg}
        color={ui.colors[chevron]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </Animated.View>
  );
}

const INSET = spacing.xs;
const THUMB = sizes.slideTrack - 2 * INSET;
/** The track width the thumb and its insets take up: what is left is the drag's travel. */
const TRACK_INSETS = THUMB + 2 * INSET;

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
