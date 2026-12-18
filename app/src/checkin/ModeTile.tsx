import { UI_BORDER_WIDTH, UI_RING } from '@huntclub/design';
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
 * radius lg, the icon beside the label, 54 tall for a gloved thumb (`sizes.modeButton`). Picked: the 2 px `--primary` ring (`UI_RING`), as a selected
 * stand and basemap have it; its contents keep their place. A radio in a radiogroup.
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
      style={({ pressed }) => [styles.tile, pressed && styles.pressed, selected && styles.picked]}
    >
      <ControlIcon icon={icon} size={ui.control.icon} color={ui.colors.foreground} />
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  tile: {
    minHeight: sizes.modeButton,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: ui.radius.lg,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    backgroundColor: ui.colors.card,
  },
  pressed: { backgroundColor: ui.colors.accent },
  // The ring is thicker than the edge: the padding gives back the difference.
  picked: {
    borderWidth: UI_RING.width,
    borderColor: ui.colors.primary,
    padding: spacing.sm - (UI_RING.width - UI_BORDER_WIDTH),
  },
  label: { ...uiText('label'), color: ui.colors.foreground, textAlign: 'center', flexShrink: 1 },
}));
