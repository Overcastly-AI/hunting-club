import { UI_BORDER_WIDTH } from '@huntclub/design';
import type { LucideIcon } from 'lucide-react-native';
import { createContext, useContext, type ReactNode } from 'react';
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { makeUiStyles, spacing as space, uiText, useUiTheme } from '../theme';
import { ControlIcon } from './icon';

type Value = string | number;
type Group = { value: Value | undefined; onValueChange: (value: never) => void };
const RadioGroupContext = createContext<Group | null>(null);

/** RadioGroup, ported from packages/ui: a pick-one group, its items 12 apart. */
export function RadioGroup<T extends Value>({
  value,
  onValueChange,
  children,
  style,
}: {
  value: T | undefined;
  onValueChange: (value: T) => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <RadioGroupContext.Provider value={{ value, onValueChange }}>
      <View accessibilityRole="radiogroup" style={[styles.group, style]}>
        {children}
      </View>
    </RadioGroupContext.Provider>
  );
}

/**
 * The radio itself (redesign spec 3): 20 on touch, the `--input` edge, a `--foreground` dot when
 * checked. Decorative: the row around it is the control and says "selected".
 */
export function RadioGroupIndicator({
  checked,
  disabled,
}: {
  checked: boolean;
  disabled?: boolean;
}) {
  const styles = useStyles();
  return (
    <View
      importantForAccessibility="no"
      accessibilityElementsHidden
      style={[styles.radio, checked && styles.radioChecked, disabled && styles.radioDisabled]}
    >
      {checked ? <View style={styles.dot} /> : null}
    </View>
  );
}

type ItemProps = {
  value: Value;
  label: string;
  /** A second line (13 px, muted), spoken after the label. */
  detail?: string;
  /** The spoken name when it says more than the words drawn (a distance, say). */
  accessibilityLabel?: string;
  icon?: LucideIcon;
  /** Drawn before the words (a stand's type tile). */
  leading?: ReactNode;
  /** Drawn after the words, before the radio (a distance). */
  trailing?: ReactNode;
  disabled?: boolean;
};

/**
 * One option as a 48 row (the whole row is the radio and its 48 hit area): icon or leading
 * content, the label over its detail, and the radio at the end. Pressed is the `--accent` fill;
 * disabled is muted words, never a fade.
 */
export function RadioGroupItem({
  value,
  label,
  detail,
  accessibilityLabel,
  icon,
  leading,
  trailing,
  disabled,
}: ItemProps) {
  const styles = useStyles();
  const ui = useUiTheme();
  const group = useContext(RadioGroupContext);
  if (!group) throw new Error('RadioGroupItem must be inside a RadioGroup');
  const checked = group.value === value;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel ?? (detail ? `${label}. ${detail}` : label)}
      accessibilityState={{ selected: checked, checked, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => (group.onValueChange as (v: Value) => void)(value)}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
    >
      {icon ? (
        <ControlIcon
          icon={icon}
          size={ui.control.icon}
          color={disabled ? ui.colors['muted-foreground']! : ui.colors.foreground!}
        />
      ) : null}
      {leading}
      <View style={styles.texts}>
        <Text style={[styles.label, disabled && styles.disabledText]}>{label}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      {trailing}
      <RadioGroupIndicator checked={checked} disabled={disabled} />
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  group: { gap: space[3] },
  item: {
    minHeight: ui.control.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[1],
    borderRadius: ui.radius.md,
  },
  pressed: { backgroundColor: ui.colors.accent },
  texts: { flex: 1 },
  label: { ...uiText('body'), color: ui.colors.foreground },
  detail: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  disabledText: { color: ui.colors['muted-foreground'] },
  radio: {
    width: ui.control.check,
    height: ui.control.check,
    borderRadius: ui.radius.full,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.input,
    backgroundColor: ui.colors.background,
    boxShadow: ui.effects['ui-shadow-xs'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioChecked: { borderColor: ui.colors.foreground },
  radioDisabled: { borderColor: ui.colors.border, backgroundColor: ui.colors.muted },
  dot: {
    width: ui.control.check / 2,
    height: ui.control.check / 2,
    borderRadius: ui.radius.full,
    backgroundColor: ui.colors.foreground,
  },
}));
