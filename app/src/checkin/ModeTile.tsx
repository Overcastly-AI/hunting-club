import { UI_BORDER_WIDTH } from '@huntclub/design';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, Text } from 'react-native';

import { makeUiStyles, sizes, spacing, uiText, useUiTheme } from '../theme';
import { ControlIcon } from '../ui/icon';

type Props = {
  label: string;
  /** Spoken after the label (shown once, under the grid, for the picked mode). */
  detail: string;
  icon: LucideIcon;
  selected: boolean;
  onPress: () => void;
};

/**
 * One check-in mode in the 2 x 2 grid (redesign spec 6.8): a tile with the `--border` edge,
 * radius lg, icon over the label. Picked: the `--accent` fill and a `--foreground` edge, not
 * orange (the one orange thing is the action below). A radio in a radiogroup.
 */
export function ModeTile({ label, detail, icon, selected, onPress }: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${label}. ${detail}`}
      accessibilityState={{ selected, checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        (pressed || selected) && styles.on,
        selected && styles.picked,
      ]}
    >
      <ControlIcon icon={icon} size={ui.control.icon} color={ui.colors.foreground!} />
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  tile: {
    minHeight: sizes.modeButton,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: ui.radius.lg,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    backgroundColor: ui.colors.card,
  },
  on: { backgroundColor: ui.colors.accent },
  picked: { borderColor: ui.colors.foreground },
  label: { ...uiText('label'), color: ui.colors.foreground, textAlign: 'center' },
}));
