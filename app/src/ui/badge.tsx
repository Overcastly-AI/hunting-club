import { UI_BORDER_WIDTH, type UiColorName } from '@huntclub/design';
import type { LucideIcon } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { makeUiStyles, spacing as space, tabularNums, uiText, useUiTheme } from '../theme';
import { ControlIcon } from './icon';
import { TONES } from './tones';

/**
 * Badge, ported from packages/ui (redesign spec 5): 22 tall, 13/500, radius md. Tone badges
 * (success, warning, info, destructive) always carry their icon (14) and a word: status is never
 * colour alone. `count` is the 20 tall tabular count.
 */
export const BADGE_VARIANTS = [
  'default',
  'secondary',
  'outline',
  'success',
  'warning',
  'info',
  'destructive',
] as const;
export type BadgeVariant = (typeof BADGE_VARIANTS)[number];
export type BadgeSize = 'default' | 'count';

/** Words and icon colour per variant (shadcn variable names). */
const INK: Record<BadgeVariant, UiColorName> = {
  default: 'primary-foreground',
  secondary: 'secondary-foreground',
  outline: 'foreground',
  success: TONES.success.color,
  warning: TONES.warning.color,
  info: TONES.info.color,
  destructive: TONES.destructive.color,
};

/** Each variant's fill (or edge) style; `default` is the orange one. */
const VARIANT_FILL = {
  default: 'primary',
  secondary: 'secondary',
  outline: 'outline',
  success: 'success',
  warning: 'warning',
  info: 'info',
  destructive: 'destructive',
} as const satisfies Record<BadgeVariant, string>;

type Props = {
  label: string;
  variant?: BadgeVariant;
  size?: BadgeSize;
  /** Leading icon; a tone badge has its tone's icon when none is given. */
  icon?: LucideIcon;
};

export function Badge({ label, variant = 'secondary', size = 'default', icon }: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  const Icon = icon ?? (variant in TONES ? TONES[variant as keyof typeof TONES].icon : undefined);
  const ink = ui.colors[INK[variant]];
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[
        styles.badge,
        size === 'count' ? styles.count : styles.regular,
        styles[VARIANT_FILL[variant]],
      ]}
    >
      {Icon && size !== 'count' ? (
        <ControlIcon icon={Icon} size={ui.control.badgeIcon} color={ink} />
      ) : null}
      <Text style={[styles.text, size === 'count' && styles.tabular, { color: ink }]}>{label}</Text>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => {
  const tone = (t: keyof typeof TONES) => ({ backgroundColor: ui.colors[TONES[t].tint] });
  return {
    badge: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space[1],
      borderRadius: ui.radius.md,
      borderWidth: UI_BORDER_WIDTH,
      borderColor: 'transparent',
    },
    regular: { minHeight: ui.control.badge, paddingHorizontal: space[2] },
    count: {
      minHeight: ui.control.count,
      minWidth: ui.control.count,
      paddingHorizontal: space[1] + space[1] / 2,
    },
    text: { ...uiText('badge'), flexShrink: 1 },
    tabular: tabularNums,
    primary: { backgroundColor: ui.colors.primary },
    secondary: { backgroundColor: ui.colors.secondary },
    outline: { borderColor: ui.colors.border },
    success: tone('success'),
    warning: tone('warning'),
    info: tone('info'),
    destructive: tone('destructive'),
  };
});
