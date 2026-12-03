import { UI_BORDER_WIDTH, UI_CHECK_STROKE } from '@huntclub/design';
import { Check } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { makeUiStyles, spacing as space, useUiTheme } from '../theme';
import { hitSlop } from './hit';
import { ControlIcon } from './icon';

type Props = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
  invalid?: boolean;
};

/**
 * Checkbox, ported from packages/ui (redesign spec 3): 20 on touch, radius sm, the `--input`
 * edge; checked is a `--foreground` box with a tick in the page colour. Hit area 48.
 */
export function Checkbox({
  checked,
  onCheckedChange,
  accessibilityLabel,
  disabled,
  invalid,
}: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  const size = ui.control.check;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onCheckedChange(!checked)}
      hitSlop={hitSlop(size, size)}
      style={[
        styles.box,
        invalid && styles.invalid,
        checked && styles.checked,
        disabled && styles.disabled,
      ]}
    >
      {checked ? (
        <View style={styles.tick}>
          <ControlIcon
            icon={Check}
            size={size - space[1]}
            color={disabled ? ui.colors['muted-foreground']! : ui.colors.background!}
            strokeWidth={UI_CHECK_STROKE}
          />
        </View>
      ) : null}
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  box: {
    width: ui.control.check,
    height: ui.control.check,
    borderRadius: ui.radius.sm,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.input,
    backgroundColor: ui.colors.background,
    boxShadow: ui.effects['ui-shadow-xs'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  invalid: { borderColor: ui.colors.destructive },
  checked: { borderColor: ui.colors.foreground, backgroundColor: ui.colors.foreground },
  disabled: { borderColor: ui.colors.border, backgroundColor: ui.colors.muted },
  tick: { alignItems: 'center', justifyContent: 'center' },
}));
