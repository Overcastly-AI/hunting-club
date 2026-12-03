import { mapChrome, mapLabelText } from '@huntclub/design';
import { Pressable, View } from 'react-native';

import { StandSquare } from '../../components/StandSquare';
import { makeUiStyles, sizes } from '../../theme';
import { OPEN_STAND, openStandAccessibilityLabel } from '../labels';
import type { LabelSide } from '../mapLabels';
import type { OpenStandOnMap } from '../types';
import { MapLabel } from './MapLabel';
import { MarkerHitArea, labelFromBox } from './MarkerHitArea';

/** From the 48 px box's edge to the label: the 6 px gap from the 28 px marker, past the box. */
const LABEL_FROM_BOX = labelFromBox(mapChrome.labels.marker);

type Props = {
  stand: OpenStandOnMap;
  /**
   * The Map tab (docs/DESIGN.md "Map chrome" 8) draws its name beside it on this side, or `none`
   * for the icon only. Elsewhere (the clubhouse board), `full`: its name over "Available".
   */
  label?: 'full' | 'none' | LabelSide;
  /** The stand the hunter tapped: the 2 px primary ring. */
  selected?: boolean;
  /** A tap on the stand: shows its name when it is an icon only. */
  onPress?: () => void;
};

/**
 * A club stand nobody is in (redesign spec 3, StandMarker): the 28 px square with its type's
 * icon, in a box padded to 48 px, and its name beside it with no box, on the map's halo. The
 * whole row, name included, is one tap target at least 48 px tall.
 */
export function OpenStandMarker({ stand, label = 'full', selected = false, onPress }: Props) {
  const styles = useStyles();
  const body = (
    <>
      <MarkerHitArea testID="stand-hit-area">
        <StandSquare testID="stand-square" type={stand.type} selected={selected} />
      </MarkerHitArea>
      {label === 'none' ? null : (
        <MapLabel
          testID="stand-label"
          text={mapLabelText(stand.name).text}
          {...(label === 'full' ? { detail: OPEN_STAND, detailTone: 'fresh' as const } : {})}
          style={label === 'left' ? styles.labelLeft : styles.labelRight}
        />
      )}
    </>
  );
  const row = [styles.row, label === 'left' && styles.reversed];
  const spoken = openStandAccessibilityLabel(stand);
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={spoken} style={row}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[row, styles.tappable]}
    >
      {body}
    </Pressable>
  );
}

const useStyles = makeUiStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center' },
  reversed: { flexDirection: 'row-reverse' },
  tappable: { minHeight: sizes.minTapTarget },
  // The label's box (its halo inside it) starts 6 px past the marker's edge, as the shared rect.
  labelRight: { marginLeft: LABEL_FROM_BOX },
  labelLeft: { marginRight: LABEL_FROM_BOX },
}));
