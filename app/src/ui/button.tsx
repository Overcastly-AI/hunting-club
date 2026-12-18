import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import type { UiColorName } from '@huntclub/design';
import type { LucideIcon } from 'lucide-react-native';
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { makeUiStyles, opacity, uiText, useUiTheme, type UiTheme } from '../theme';
import { isIconSize, shapeOf, sizeBox, type AppButtonSize, type ButtonSize } from './buttonSizes';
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

export function Button(props: ButtonProps) {
  const { label, detail, icon, iconColor, disabled, loading } = props;
  const variant = props.variant ?? 'default';
  const size = props.size ?? 'default';
  const styles = useStyles();
  const ui = useUiTheme();
  const iconOnly = isIconSize(size);
  // The icon over its word (Ask for a Hand).
  const stacked = size === 'icon-action';
  const link = variant === 'link';
  const box = sizeBox(size, ui);
  const height = link ? ui.text.label.lineHeight : box.height;
  const ink = ui.colors[INK[disabled ? 'disabled' : variant]];
  // The icon's own colour (and, stacked, its word's), unless disabled.
  const accent = iconColor && !disabled ? ui.colors[iconColor] : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spokenName(props)}
      accessibilityHint={props.accessibilityHint}
      accessibilityState={stateOf(props)}
      disabled={!!disabled || !!loading}
      onPress={props.onPress}
      // An icon-only or stacked button may be drawn only `height` wide (shapeOf), so it is grown
      // sideways too; a row's label and padding make it wider than the floor.
      hitSlop={hitSlop(height, iconOnly || stacked ? height : undefined)}
      style={({ pressed }) => [
        styles.base,
        shapeOf({ iconOnly, stacked, link, height, box }),
        size === 'action' && styles.action,
        size === 'cta' && styles.cta,
        styles[variant],
        pressed && styles[`${variant}Pressed`],
        disabled && (variant === 'ghost' || link ? styles.disabledQuiet : styles.disabled),
        props.style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={ink} />
      ) : icon ? (
        <ControlIcon
          icon={icon}
          size={stacked ? mapChrome.sheet.askForHand.icon : ui.control.icon}
          color={accent ?? ink}
        />
      ) : null}
      {iconOnly ? null : (
        <ButtonLabel {...{ label, detail, size, variant, stacked, ink, accent }} />
      )}
    </Pressable>
  );
}

/** A button's spoken name: what it shows (or `spoken`), then its detail line. */
function spokenName({ label, detail, spoken }: ButtonProps): string {
  const name = spoken ?? label;
  return detail ? `${name}. ${detail}` : name;
}

/** What a screen reader knows of a button: disabled, busy, and picked or open where it can be. */
function stateOf({ disabled, loading, selected, expanded }: ButtonProps) {
  return {
    disabled: !!disabled,
    busy: !!loading,
    ...(selected === undefined ? {} : { selected }),
    ...(expanded === undefined ? {} : { expanded }),
  };
}

/** The label (and its detail line), or, stacked, the word under the icon in the icon's colour. */
function ButtonLabel({
  label,
  detail,
  size,
  variant,
  stacked,
  ink,
  accent,
}: {
  label: string;
  detail: string | undefined;
  size: ButtonSize | AppButtonSize;
  variant: ButtonVariant;
  stacked: boolean;
  ink: string;
  /** The icon's own colour, when it has one (iconColor). */
  accent: string | undefined;
}) {
  const styles = useStyles();
  const link = variant === 'link';
  if (stacked) return <Text style={[styles.stackedLabel, { color: accent ?? ink }]}>{label}</Text>;
  return (
    <View style={styles.texts}>
      <Text
        style={[
          styles.label,
          (size === 'action' || size === 'cta') && styles.actionLabel,
          link && styles.linkLabel,
          { color: ink },
        ]}
      >
        {label}
      </Text>
      {detail ? <Text style={[styles.detail, { color: ink }]}>{detail}</Text> : null}
    </View>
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
  cta: { alignSelf: 'stretch' },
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
