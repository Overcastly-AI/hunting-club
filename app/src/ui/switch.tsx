import { UI_BORDER_WIDTH } from '@huntclub/design';
import { Pressable, View } from 'react-native';

import { makeUiStyles, spacing as space, useUiTheme } from '../theme';
import { hitSlop } from './hit';

type Props = {
  checked: boolean;
  /** Without it the switch only draws the state, for a row that is the control (a 48 row). */
  onCheckedChange?: (checked: boolean) => void;
  accessibilityLabel?: string;
  disabled?: boolean;
};

/**
 * Switch, ported from packages/ui (redesign spec 3): 40 x 24 with an 18 knob on touch. Off: the
 * `--input` edge on the page fill and a muted knob at the start. On: a `--foreground` track and
 * a `--card` knob at the end (not orange: orange stays for the main action). The knob's side
 * says it as well as the fill.
 */
export function Switch({ checked, onCheckedChange, accessibilityLabel, disabled }: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  const track = [styles.track, checked && styles.trackOn, disabled && styles.trackDisabled];
  const knob = <View style={[styles.knob, checked && styles.knobOn]} />;
  if (!onCheckedChange) {
    return (
      <View
        style={track}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {knob}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onCheckedChange(!checked)}
      hitSlop={hitSlop(ui.control.switchHeight, ui.control.switchWidth)}
      style={track}
    >
      {knob}
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  track: {
    width: ui.control.switchWidth,
    height: ui.control.switchHeight,
    borderRadius: ui.radius.full,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.input,
    backgroundColor: ui.colors.background,
    paddingHorizontal: space[1] / 2,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  trackOn: {
    borderColor: ui.colors.foreground,
    backgroundColor: ui.colors.foreground,
    alignItems: 'flex-end',
  },
  trackDisabled: { borderColor: ui.colors.border, backgroundColor: ui.colors.muted },
  knob: {
    width: ui.control.switchKnob,
    height: ui.control.switchKnob,
    borderRadius: ui.radius.full,
    backgroundColor: ui.colors['muted-foreground'],
  },
  knobOn: { backgroundColor: ui.colors.card },
}));
