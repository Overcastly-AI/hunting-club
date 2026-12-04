import { LADDER_STAND_GLYPH, LADDER_STAND_GLYPH_NAME } from '@huntclub/design';
import { STAND_TYPE_ICON_NAMES, type StandType, type StandTypeIconName } from '@huntclub/shared';
import {
  ArrowUp,
  createLucideIcon,
  Navigation2,
  Tent,
  TreePine,
  type LucideIcon,
} from 'lucide-react-native';

import { sizes, useUiTheme } from '../theme';

/**
 * Icons inside controls and markers, from Lucide (drawn with react-native-svg).
 * Every control that shows one also has a word label, so the icons are hidden
 * from screen readers. Map markers themselves stay custom (they are map symbols).
 */
type IconProps = { color?: string };

const S = sizes.icon;

/** Lucide's draw props shared by every icon here: a fixed size, hidden from screen readers. */
const DRAW = {
  size: S,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

function useIconColor(color: string | undefined): string {
  const ui = useUiTheme();
  return color ?? ui.colors.foreground;
}

/** North-up: a red compass needle (the north arrow is one of only two reds, with the unread badge). */
export function NorthIcon({ color }: IconProps) {
  const ui = useUiTheme();
  return <Navigation2 {...DRAW} color={color ?? ui.colors.alert} fill={ui.colors.alert} />;
}

/** Arrow pointing `towardDeg` clockwise from north (up): where the wind blows toward. */
export function WindArrowIcon({ towardDeg, color }: IconProps & { towardDeg: number }) {
  const ui = useUiTheme();
  return (
    <ArrowUp
      {...DRAW}
      color={color ?? ui.colors.wind}
      style={{ transform: [{ rotate: `${towardDeg}deg` }] }}
    />
  );
}

/**
 * lucide-react-native component for each stand-type icon name. The choice of icon per
 * stand type is STAND_TYPE_ICON_NAMES in @huntclub/shared, shared with the club admin; the
 * ladder stand is the shared glyph (`LADDER_STAND_GLYPH`), drawn as a Lucide icon.
 */
export const STAND_ICON_COMPONENTS = {
  TreePine,
  LadderStand: createLucideIcon(LADDER_STAND_GLYPH_NAME, LADDER_STAND_GLYPH),
  Tent,
} as const satisfies Record<StandTypeIconName, LucideIcon>;

/**
 * Tree stand: a pine. Ladder: a ladder stand's seat on its ladder. Ground blind: a tent. `size` px (a
 * stand marker's 16, redesign spec 3), else the icons' size.
 */
export function StandTypeIcon({
  type,
  color,
  size = S,
}: IconProps & { type: StandType; size?: number }) {
  const Icon = STAND_ICON_COMPONENTS[STAND_TYPE_ICON_NAMES[type]];
  return <Icon {...DRAW} size={size} color={useIconColor(color)} />;
}
