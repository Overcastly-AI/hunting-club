import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import { Layers, LocateFixed, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { NorthIcon } from '../../components/icons';
import { makeUiStyles, useUiTheme } from '../../theme';
import { hitSlop } from '../../ui';
import { ControlIcon } from '../../ui/icon';

/** Each control's spoken name. */
export const CONTROL_LABELS = {
  layers: 'Map layers',
  findMe: 'Find me',
  northUp: 'Turn the map north up',
} as const;

/** The map counts as turned once its bearing is this many degrees off north. */
const ROTATED_DEG = 0.5;

/** Whether the map is turned away from north up (the compass shows only then). */
export const isRotated = (bearing: number) => {
  const off = ((bearing % 360) + 360) % 360;
  return Math.min(off, 360 - off) >= ROTATED_DEG;
};

/** The group's cells on touch: 40 wide, 48 tall (`mapChrome.iconGroup`). */
export const GROUP_CELL = {
  width: mapChrome.iconGroup.width.touch,
  height: mapChrome.iconGroup.cell.touch,
} as const;

type Props = {
  onLayers: () => void;
  onCenterOnMe: () => void;
  /** The map's bearing: a compass shows only while it is turned. */
  bearing: number;
  onNorthUp: () => void;
};

/**
 * The right-edge icon group (redesign spec 6.8, MapIconGroup): one HUD surface, radius lg, its
 * cells 40 wide and 48 tall divided by 1 px hairlines: Layers and Find me, each with a spoken
 * name. No zoom buttons (pinch and double-tap zoom); a compass, its needle on north, joins the
 * group only while the map is turned, and a tap turns it north up.
 */
export function MapControls({ onLayers, onCenterOnMe, bearing, onNorthUp }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <Cell label={CONTROL_LABELS.layers} onPress={onLayers} icon={Layers} />
      <Cell label={CONTROL_LABELS.findMe} onPress={onCenterOnMe} icon={LocateFixed} divided />
      {isRotated(bearing) ? (
        <Cell label={CONTROL_LABELS.northUp} onPress={onNorthUp} divided>
          <View style={{ transform: [{ rotate: `${-bearing}deg` }] }}>
            <NorthIcon />
          </View>
        </Cell>
      ) : null}
    </View>
  );
}

function Cell({
  label,
  onPress,
  icon,
  divided,
  children,
}: {
  label: string;
  onPress: () => void;
  icon?: LucideIcon;
  /** A hairline above it, between it and the cell before. */
  divided?: boolean;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={hitSlop(GROUP_CELL.height, GROUP_CELL.width)}
      style={({ pressed }) => [styles.cell, divided && styles.divided, pressed && styles.pressed]}
    >
      {icon ? (
        <ControlIcon icon={icon} size={ui.control.icon} color={ui.colors.foreground!} />
      ) : (
        children
      )}
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  group: {
    width: GROUP_CELL.width,
    borderRadius: ui.radius.lg,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors['hud-border'],
    backgroundColor: ui.colors.hud,
    boxShadow: ui.effects['ui-shadow-lg'],
    overflow: 'hidden',
  },
  cell: {
    height: GROUP_CELL.height,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divided: { borderTopWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  pressed: { backgroundColor: ui.colors.accent },
}));
