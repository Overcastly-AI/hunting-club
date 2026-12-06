import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import { APP_LABELS, SEARCH_CONTROL } from '@huntclub/shared';
import { Fullscreen, Layers, LocateFixed, Search, type LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { makeUiStyles, useUiTheme, type UiTheme } from '../../theme';
import { hitSlop } from '../../ui';
import { ControlIcon } from '../../ui/icon';

/** Each control's spoken name; Map layers and Fit property are the shared APP_LABELS the web's. */
export const CONTROL_LABELS = {
  layers: APP_LABELS.layers,
  reset: 'Reset the map',
  fitProperty: APP_LABELS.fitProperty,
  search: SEARCH_CONTROL,
} as const;

/** What Reset the map does (the shared `mapResetTarget` order), said after its name. */
export const RESET_HINT =
  "Turns the map north up and flat and centres it on you, else on your club's ground or the map you saved last";

/** The group's cells: a full tap target square (`mapChrome.iconGroup`). */
export const GROUP_CELL = {
  width: mapChrome.iconGroup.cell,
  height: mapChrome.iconGroup.cell,
} as const;

/** The group's width: its cells inside its 1 px edge. */
export const GROUP_WIDTH = GROUP_CELL.width + 2 * UI_BORDER_WIDTH;

/**
 * The group's HUD surface: its width, edge, fill, radius and shadow. The compass (MapCompass) is
 * one more cell on the same surface.
 */
export const groupSurface = (ui: UiTheme) =>
  ({
    width: GROUP_WIDTH,
    borderRadius: ui.radius.lg,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors['hud-border'],
    backgroundColor: ui.colors.hud,
    boxShadow: ui.effects['ui-shadow-lg'],
    overflow: 'hidden',
  }) as const;

/** The group's height with this many cells, inside its 1 px edge: the compass sits under it. */
export const groupHeight = (cells: number) => cells * GROUP_CELL.height + 2 * UI_BORDER_WIDTH;

type Props = {
  onLayers: () => void;
  /** Reset the map: north up, flat, and back on you or your ground (MapScreen). */
  onReset: () => void;
  /** Frames the club's ground (`propertyBounds`): a cell under Reset; unset with nothing to frame. */
  onFitProperty?: (() => void) | undefined;
  /**
   * Search for a place (the club map editor only: the Map tab has no search, docs/SPEC.md): the
   * last cell.
   */
  onSearch?: () => void;
};

/** How many cells the group shows (for what sits under it). */
export const controlCells = (shown: { fitProperty: boolean; search: boolean }) =>
  2 + (shown.fitProperty ? 1 : 0) + (shown.search ? 1 : 0);

/**
 * The right-edge icon group (redesign spec 6.8, MapIconGroup): one HUD surface, radius lg, its
 * cells 48 px square divided by 1 px hairlines: Layers and Reset the map, each with a
 * spoken name. No zoom buttons (pinch and double-tap zoom). Reset the map is what Find me was,
 * grown into the one way back: it keeps Find me's place and crosshair (it finds you first), and
 * also turns the map north up and flat. Fit property frames the club's ground (as the web's map
 * controls do), where there is one. The compass (MapCompass) sits under the group. The club map
 * editor adds Search for a place under them.
 */
export function MapControls({ onLayers, onReset, onFitProperty, onSearch }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <Cell label={CONTROL_LABELS.layers} onPress={onLayers} icon={Layers} />
      <Cell
        label={CONTROL_LABELS.reset}
        hint={RESET_HINT}
        onPress={onReset}
        icon={LocateFixed}
        divided
      />
      {onFitProperty ? (
        <Cell
          label={CONTROL_LABELS.fitProperty}
          onPress={onFitProperty}
          icon={Fullscreen}
          divided
        />
      ) : null}
      {onSearch ? (
        <Cell label={CONTROL_LABELS.search} onPress={onSearch} icon={Search} divided />
      ) : null}
    </View>
  );
}

function Cell({
  label,
  hint,
  onPress,
  icon,
  divided,
}: {
  label: string;
  hint?: string;
  onPress: () => void;
  icon: LucideIcon;
  /** A hairline above it, between it and the cell before. */
  divided?: boolean;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      hitSlop={hitSlop(GROUP_CELL.height, GROUP_CELL.width)}
      style={({ pressed }) => [styles.cell, divided && styles.divided, pressed && styles.pressed]}
    >
      <ControlIcon icon={icon} size={ui.control.icon} color={ui.colors.foreground} />
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  group: groupSurface(ui),
  cell: {
    height: GROUP_CELL.height,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divided: { borderTopWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  pressed: { backgroundColor: ui.colors.accent },
}));
