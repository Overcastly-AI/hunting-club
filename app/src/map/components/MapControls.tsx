import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import { APP_LABELS, SEARCH_CONTROL } from '@huntclub/shared';
import { Fullscreen, Layers, LocateFixed, Search, type LucideIcon } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';

import { makeUiStyles, uiText, useUiTheme, type UiTheme } from '../../theme';
import { hitSlop } from '../../ui';
import { ControlIcon } from '../../ui/icon';

/** Each control's spoken name: the shared APP_LABELS and SEARCH_CONTROL, the web's too. */
export const CONTROL_LABELS = {
  layers: APP_LABELS.layers,
  reset: APP_LABELS.findMe,
  /** Find me alone, where a map has no reset (drawing: FindMeControl). */
  findMe: APP_LABELS.findMe,
  fitProperty: APP_LABELS.fitProperty,
  search: SEARCH_CONTROL,
} as const;

/**
 * Each control's short name, drawn under its icon (owner, 2026-12-08: icons alone were not
 * understood). Each is part of its spoken name, so what is seen is what is said.
 */
export const CONTROL_SHORT_LABELS = {
  layers: 'Layers',
  reset: APP_LABELS.findMe,
  findMe: APP_LABELS.findMe,
  fitProperty: 'Property',
  search: 'Search',
} as const satisfies Record<keyof typeof CONTROL_LABELS, string>;

/**
 * What Find me (the map's reset) does, said after its name: the shared `mapResetTarget` order,
 * and the map back north up and flat.
 */
export const RESET_HINT =
  "Centres the map on you, else on your club's ground or the map you saved last, and turns it north up and flat";

/** The group's cells: a full tap target, wide enough for its short name (`mapChrome.iconGroup`). */
export const GROUP_CELL = {
  width: mapChrome.iconGroup.labelledWidth,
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
 * cells a full tap target divided by 1 px hairlines, each icon with its short name under it and a
 * spoken name: Layers and Find me. No zoom buttons (pinch and double-tap zoom). Find me is the
 * map's one way back (the reset): it centres the map on you (finding you first), else on the
 * club's ground, and turns it north up and flat. Fit property frames the club's ground (as the
 * web's map controls do), where there is one. The compass (MapCompass) sits under the group. The
 * club map editor adds Search for a place under them.
 */
export function MapControls({ onLayers, onReset, onFitProperty, onSearch }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <ControlCell control="layers" onPress={onLayers} icon={Layers} />
      <ControlCell control="reset" hint={RESET_HINT} onPress={onReset} icon={LocateFixed} divided />
      {onFitProperty ? (
        <ControlCell control="fitProperty" onPress={onFitProperty} icon={Fullscreen} divided />
      ) : null}
      {onSearch ? <ControlCell control="search" onPress={onSearch} icon={Search} divided /> : null}
    </View>
  );
}

/**
 * One cell of the group: its icon over its short name (13 px, fixed like the compass's N, as the
 * group is fixed chrome; the spoken name follows the phone's text size), on the HUD.
 */
export function ControlCell({
  control,
  hint,
  onPress,
  icon,
  divided,
  busy,
}: {
  control: keyof typeof CONTROL_LABELS;
  hint?: string;
  onPress: () => void;
  icon: LucideIcon;
  /** A hairline above it, between it and the cell before. */
  divided?: boolean;
  /** Working on it (Find me looking for a GPS fix): dimmed, and said as busy. */
  busy?: boolean;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={CONTROL_LABELS[control]}
      accessibilityHint={hint}
      accessibilityState={busy ? { busy } : undefined}
      onPress={onPress}
      hitSlop={hitSlop(GROUP_CELL.height, GROUP_CELL.width)}
      style={({ pressed }) => [
        styles.cell,
        divided && styles.divided,
        (pressed || busy) && styles.pressed,
      ]}
    >
      <ControlIcon icon={icon} size={ui.control.icon} color={ui.colors.foreground} />
      <Text
        testID="control-short-label"
        maxFontSizeMultiplier={1}
        numberOfLines={1}
        style={styles.short}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {CONTROL_SHORT_LABELS[control]}
      </Text>
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  group: groupSurface(ui),
  cell: {
    minHeight: GROUP_CELL.height,
    alignItems: 'center',
    justifyContent: 'center',
  },
  short: { ...uiText('badge'), color: ui.colors.foreground },
  divided: { borderTopWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  pressed: { backgroundColor: ui.colors.accent },
}));
