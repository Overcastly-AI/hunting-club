import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import type { StandType } from '@huntclub/shared';
import { MapPin } from 'lucide-react-native';
import { View } from 'react-native';

import { makeUiStyles, useUiTheme } from '../theme';
import { StandTypeIcon } from './icons';

const { stand: STAND, selectedRing: SELECTED_RING } = mapChrome.markers;

/**
 * A stand (redesign spec 3, StandMarker): its type's 16 px icon in a square, radius md, `--card`
 * fill and a 1 px `--border` edge; on the map 28 px (`mapChrome.markers.stand`), in a list row the
 * avatar's 32 (`size`). The selected one has a 2 px `--primary` ring. A pin when the type isn't
 * known.
 */
export function StandSquare({
  type,
  testID,
  size = STAND.size,
  selected = false,
}: {
  type?: StandType;
  testID?: string;
  size?: number;
  selected?: boolean;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  const ink = ui.colors.foreground!;
  // The ring is drawn outside the square: the box grows by it and keeps its centre.
  const grow = selected ? SELECTED_RING - UI_BORDER_WIDTH : 0;
  return (
    <View
      testID={testID}
      style={[
        styles.square,
        { width: size + 2 * grow, height: size + 2 * grow, margin: -grow },
        selected && styles.selected,
      ]}
    >
      {type ? (
        <StandTypeIcon type={type} size={STAND.icon} color={ink} />
      ) : (
        <MapPin
          size={STAND.icon}
          color={ink}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      )}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  square: {
    borderRadius: ui.radius.md,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    backgroundColor: ui.colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    // Markers float: the map's own shadow (redesign spec 1.4).
    boxShadow: ui.effects['ui-shadow-lg'],
  },
  selected: { borderWidth: SELECTED_RING, borderColor: ui.colors.primary },
}));
