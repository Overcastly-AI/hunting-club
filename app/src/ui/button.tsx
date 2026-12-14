import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import type { UiColorName, UiControlName } from '@huntclub/design';
import type { LucideIcon } from 'lucide-react-native';
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  makeUiStyles,
  opacity,
  spacing as space,
  uiText,
  useUiTheme,
  type UiTheme,
} from '../theme';
import { hitSlop } from './hit';
import { ControlIcon } from './icon';

/**
 * Button, ported from packages/ui (redesign spec 3 and 5) with the same variant and size names.
 * `default` is orange: at most one per view. `link` is never orange. Disabled is its own look
 * (muted fill and text), never a fade, so its text keeps 4.5:1.
 */
export const BUTTON_VARIANTS = [
  'default',
  'secondary',
  'outline',
  'ghost',
  'destructive',
  'link',
] as const;
export type ButtonVariant = (typeof BUTTON_VARIANTS)[number];

/** Drawn 36 / 40 / 44 tall (icon 40 and icon-sm 36 square); the hit area is 48 via hitSlop. */
export const BUTTON_SIZES = ['sm', 'default', 'lg', 'icon', 'icon-sm'] as const;
export type ButtonSize = (typeof BUTTON_SIZES)[number];

/**
 * The app's own two sizes, for the Map tab's sheet only (redesign spec 3; not in the web's kit,
 * so not in BUTTON_SIZES): `action`, Check In or Check Out, 48 tall, at least 128 wide, 16/600;
 * `icon-action`, Ask for a Hand, at least a 48 square: a 22 icon over its short word (13 px, the
 * map controls' word under their icon), the name spoken in full (`spoken`).
 */
export const APP_BUTTON_SIZES = ['action', 'icon-action'] as const;
export type AppButtonSize = (typeof APP_BUTTON_SIZES)[number];

/** Each size's drawn height (the web's `h-control-*` / `size-control-icon*`). */
export const BUTTON_SIZE_CONTROL: Record<ButtonSize, UiControlName> = {
  sm: 'controlSm',
  default: 'control',
  lg: 'controlLg',
  icon: 'controlIcon',
  'icon-sm': 'controlIconSm',
};

/** Side padding and icon-to-label gap per size (the web's px-3 / px-4 / px-6, gap-1.5 / gap-2). */
export const BUTTON_PADDING: Record<ButtonSize, number> = {
  sm: space[3],
  default: space[4],
  lg: space[6],
  icon: 0,
  'icon-sm': 0,
};
const GAP: Record<ButtonSize, number> = {
  sm: space[1] + space[1] / 2,
  default: space[2],
  lg: space[2],
  icon: 0,
  'icon-sm': 0,
};

const isIconSize = (size: ButtonSize | AppButtonSize) => size === 'icon' || size === 'icon-sm';

/** Drawn height, side padding and icon-to-label gap of any size, the app's own two included. */
function sizeBox(size: ButtonSize | AppButtonSize, ui: UiTheme) {
  if (size === 'action' || size === 'icon-action') {
    return {
      height: mapChrome.sheet.actionRow,
      padding: size === 'action' ? mapChrome.sheet.checkIn.padding : 0,
      gap: size === 'action' ? space[2] : 0,
    };
  }
  return {
    height: ui.control[BUTTON_SIZE_CONTROL[size]],
    padding: BUTTON_PADDING[size],
    gap: GAP[size],
  };
}

/** Words and icon colour per variant, and when disabled (shadcn variable names). */
const INK: Record<ButtonVariant | 'disabled', UiColorName> = {
  default: 'primary-foreground',
  secondary: 'secondary-foreground',
  outline: 'foreground',
  ghost: 'foreground',
  destructive: 'destructive-foreground',
  link: 'foreground',
  disabled: 'muted-foreground',
};

export type ButtonProps = {
  label: string;
  /** A second line under the label (13 px), spoken after it. */
  detail?: string;
  variant?: ButtonVariant;
  size?: ButtonSize | AppButtonSize;
  /** Leading Lucide icon (20 px). With size `icon` or `icon-sm` it is all that is drawn. */
  icon?: LucideIcon;
  /** The icon's colour when it is not the label's (shadcn variable name), e.g. Ask for a Hand's `warning`. */
  iconColor?: keyof UiTheme['colors'];
  onPress: () => void;
  disabled?: boolean;
  /** A spinner in place of the icon; presses are ignored and screen readers hear "busy". */
  loading?: boolean;
  /** For a pick-one row of buttons: this one is the picked one. */
  selected?: boolean;
  /** For a button that opens and closes something under it (a menu): whether it is open. */
  expanded?: boolean;
  accessibilityHint?: string;
  /**
   * Its spoken name when it is more than the label: a short word that starts it ("Add", spoken
   * "Add or edit on the map"), so voice control still finds it by what it shows.
   */
  spoken?: string;
  /** Layout only (flex, alignSelf, margins); never colours or sizes. */
  style?: StyleProp<ViewStyle>;
};

export function Button({
  label,
  detail,
  variant = 'default',
  size = 'default',
  icon,
  iconColor,
  onPress,
  disabled,
  loading,
  selected,
  expanded,
  accessibilityHint,
  spoken,
  style,
}: ButtonProps) {
  const styles = useStyles();
  const ui = useUiTheme();
  const iconOnly = isIconSize(size);
  // The icon over its word (Ask for a Hand).
  const stacked = size === 'icon-action';
  const link = variant === 'link';
  const box = sizeBox(size, ui);
  const height = link ? ui.text.label.lineHeight : box.height;
  const ink = ui.colors[INK[disabled ? 'disabled' : variant]];
  const name = spoken ?? label;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? `${name}. ${detail}` : name}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        disabled: !!disabled,
        busy: !!loading,
        ...(selected === undefined ? {} : { selected }),
        ...(expanded === undefined ? {} : { expanded }),
      }}
      disabled={!!disabled || !!loading}
      onPress={onPress}
      hitSlop={hitSlop(height, iconOnly ? height : undefined)}
      style={({ pressed }) => [
        styles.base,
        iconOnly
          ? { width: height, height, minHeight: height }
          : stacked
            ? {
                minWidth: height,
                minHeight: height,
                paddingHorizontal: space[1],
                flexDirection: 'column',
              }
            : {
                minHeight: height,
                paddingHorizontal: link ? 0 : box.padding,
                gap: box.gap,
              },
        size === 'action' && styles.action,
        styles[variant],
        pressed && styles[`${variant}Pressed`],
        disabled && (variant === 'ghost' || link ? styles.disabledQuiet : styles.disabled),
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={ink} />
      ) : icon ? (
        <ControlIcon
          icon={icon}
          size={size === 'icon-action' ? mapChrome.sheet.askForHand.icon : ui.control.icon}
          color={iconColor && !disabled ? ui.colors[iconColor] : ink}
        />
      ) : null}
      {iconOnly ? null : stacked ? (
        <Text
          style={[
            styles.stackedLabel,
            { color: iconColor && !disabled ? ui.colors[iconColor] : ink },
          ]}
        >
          {label}
        </Text>
      ) : (
        <View style={styles.texts}>
          <Text
            style={[
              styles.label,
              size === 'action' && styles.actionLabel,
              link && styles.linkLabel,
              { color: ink },
            ]}
          >
            {label}
          </Text>
          {detail ? <Text style={[styles.detail, { color: ink }]}>{detail}</Text> : null}
        </View>
      )}
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: ui.radius.md,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: 'transparent',
  },
  texts: { alignItems: 'center', flexShrink: 1 },
  label: { ...uiText('label'), textAlign: 'center' },
  stackedLabel: { ...uiText('badge'), textAlign: 'center' },
  action: { minWidth: mapChrome.sheet.checkIn.minWidth },
  actionLabel: uiText('title'),
  detail: { ...uiText('small'), textAlign: 'center' },
  linkLabel: {
    textDecorationLine: 'underline',
    textDecorationColor: ui.colors['muted-foreground'],
  },

  default: { backgroundColor: ui.colors.primary, borderColor: ui.colors['primary-edge'] },
  defaultPressed: {
    backgroundColor: ui.colors['primary-hover'],
    borderColor: ui.colors['primary-hover'],
  },
  secondary: { backgroundColor: ui.colors.secondary },
  secondaryPressed: { backgroundColor: ui.colors.accent },
  outline: {
    backgroundColor: ui.colors.card,
    borderColor: ui.colors.border,
    boxShadow: ui.effects['ui-shadow-xs'],
  },
  outlinePressed: { backgroundColor: ui.colors.accent },
  ghost: {},
  ghostPressed: { backgroundColor: ui.colors.accent },
  destructive: { backgroundColor: ui.colors.destructive, borderColor: ui.colors.destructive },
  destructivePressed: { opacity: opacity.pressed },
  link: {},
  linkPressed: {},

  disabled: {
    backgroundColor: ui.colors.muted,
    borderColor: ui.colors.border,
    boxShadow: [],
  },
  disabledQuiet: { backgroundColor: 'transparent', borderColor: 'transparent' },
}));
