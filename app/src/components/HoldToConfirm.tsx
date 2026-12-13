import { UI_BORDER_WIDTH } from '@huntclub/design';
import type { LucideIcon } from 'lucide-react-native';
import { Animated, Pressable, Text, View } from 'react-native';

import { ICON_SIZE, makeUiStyles, sizes, spacing, uiText, useUiTheme } from '../theme';
import { confirmA11yProps, HOLD_COPY, HOLD_TO_CONFIRM_MS } from './confirm';
import { useHoldProgress } from './useHoldProgress';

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
  const { progress, holding, start, release } = useHoldProgress(onConfirm, holdMs);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...confirmA11yProps({ label, onConfirm })}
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
